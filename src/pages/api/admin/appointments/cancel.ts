import type { APIRoute } from 'astro';
import { createAuditLog } from '../audit-log';
import { sendCustomerNotification, sendAdminNotification } from '../../../../lib/email';
import { getShortLabel, getLongLabel } from '../../../../lib/event-config';
import { DAY_NAMES } from '../../../../lib/constants';
import type { Appointment, Settings, DayKey } from '../../../../types/appointments';
import { getAppointmentUrl } from '../../../../lib/url-utils';
import { getSettings, getAppointment, updateAppointment } from '../../../../lib/kv-utils';
import { lockAppointment, releaseBooking } from '../../../../lib/booking-capacity';
import { toISODateString, validateAndParseBerlinDate } from '../../../../lib/date-utils';

// Helper-Funktionen für Full Day-Labels
const DAY_NAMES_FULL: Record<DayKey, string> = {
  friday: getLongLabel('friday'),
  saturday: getLongLabel('saturday'),
  sunday: getLongLabel('sunday'),
};

export const POST: APIRoute = async ({ request, locals, url }) => {
  let unlock: (() => Promise<void>) | null = null;
  try {
    const body = await request.json() as { id?: string };
    const { id } = body;

    if (!id) {
      return new Response(
        JSON.stringify({ message: 'Termin-ID fehlt' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // KV Store aus Cloudflare Runtime holen
    const kv = locals.runtime?.env?.APPOINTMENTS_KV;
    if (!kv) {
      console.error('KV namespace not available');
      return new Response(
        JSON.stringify({ message: 'Datenspeicher nicht verfügbar' }),
        { status: 500, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // ✅ Verwende getAppointment() aus kv-utils
    const bookingsDb = locals.runtime?.env?.BOOKINGS_DB;
    if (!bookingsDb) return Response.json({ message: 'Buchungen sind vorübergehend nicht verfügbar.' }, { status: 503 });
    unlock = await lockAppointment(bookingsDb, id);
    if (!unlock) return Response.json({ message: 'Dieser Termin wird gerade bearbeitet.' }, { status: 409 });

    const appointment = await getAppointment(kv, id);
    if (!appointment) {
      return new Response(
        JSON.stringify({ message: 'Termin nicht gefunden' }),
        { status: 404, headers: { 'Content-Type': 'application/json' } }
      );
    }
    
    // ✅ Validiere appointmentDate mit date-utils
    const appointmentDate = validateAndParseBerlinDate(appointment.appointmentDate);
    if (!appointmentDate) {
      console.error(`Invalid appointmentDate for appointment ${id}: ${appointment.appointmentDate}`);
      return new Response(
        JSON.stringify({ message: 'Ungültiges Termin-Datum' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // ✅ FIX v1.1.2: Google Calendar Event nur löschen wenn Status NICHT cancelled ist
    if (appointment.googleEventId && appointment.status !== 'cancelled') {
      const googleClientId = locals?.runtime?.env?.GOOGLE_CLIENT_ID || import.meta.env.GOOGLE_CLIENT_ID;
      const googleClientSecret = locals?.runtime?.env?.GOOGLE_CLIENT_SECRET || import.meta.env.GOOGLE_CLIENT_SECRET;
      const googleRefreshToken = locals?.runtime?.env?.GOOGLE_REFRESH_TOKEN || import.meta.env.GOOGLE_REFRESH_TOKEN;

      if (googleClientId && googleClientSecret && googleRefreshToken) {
        try {
          // Access Token holen
          const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({
              client_id: googleClientId,
              client_secret: googleClientSecret,
              refresh_token: googleRefreshToken,
              grant_type: 'refresh_token',
            }),
          });

          if (tokenResponse.ok) {
            const tokenData = await tokenResponse.json() as { access_token: string };
            const calendarId = locals?.runtime?.env?.GOOGLE_CALENDAR_ID || import.meta.env.GOOGLE_CALENDAR_ID || 'primary';

            // Event löschen
            await fetch(
              `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${appointment.googleEventId}?sendUpdates=none`,
              {
                method: 'DELETE',
                headers: { Authorization: `Bearer ${tokenData.access_token}` },
              }
            );

            console.log('✅ Google Calendar event deleted:', appointment.googleEventId);
          }
        } catch (error) {
          console.error('Failed to delete Google Calendar event:', error);
          // Weiter machen, auch wenn Google Calendar fehlschlägt
        }
      }
    } else if (appointment.status === 'cancelled') {
      console.log('⏭️ Skipping Google Calendar deletion - appointment already cancelled');
    }

    // ✅ Verwende getSettings() für normalisierte Settings
    const settings = await getSettings(kv);

    try {
      // Status auf cancelled setzen
      appointment.status = 'cancelled';
      appointment.updatedAt = new Date().toISOString();
      
      // ✅ Verwende updateAppointment() aus kv-utils
      if (!await updateAppointment(kv, appointment)) throw new Error('Failed to save cancellation');
      const db = locals.runtime?.env?.BOOKINGS_DB;
      if (!db) throw new Error('Booking database unavailable');
      await releaseBooking(db, id);

      // ✅ Zentrale URL-Generierung
      const appointmentUrl = getAppointmentUrl(id, locals?.runtime?.env, url.origin);

      // E-Mail-Daten vorbereiten (ISO-Format für Datum)
      const emailData = {
        name: appointment.name,
        company: appointment.company,
        phone: appointment.phone,
        email: appointment.email,
        day: toISODateString(appointmentDate), // ISO-Format: "2025-01-17"
        time: appointment.time,
        message: appointment.message,
        appointmentUrl,
        status: 'cancelled' as const,
        action: 'cancelled' as const,
      };

      // ✅ FIX v1.1: E-Mail-Funktionen erstellen bereits Audit-Logs
      // Keine doppelten Logs mehr hier

      // E-Mails versenden (Kunde + Admin)
      try {
        // E-Mail an Kunden
        await sendCustomerNotification(
          emailData,
          locals?.runtime?.env
        );
        console.log(`✅ Customer cancellation notification sent to ${appointment.email}`);
      } catch (emailError) {
        console.error('Error sending customer cancellation notification:', emailError);
      }

      try {
        // E-Mail an Admin
        if (settings.emailNotifications && settings.adminEmail) {
          await sendAdminNotification(
            emailData,
            settings.adminEmail,
            locals?.runtime?.env
          );
          console.log(`✅ Admin cancellation notification sent to ${settings.adminEmail}`);
        }
      } catch (emailError) {
        console.error('Error sending admin cancellation notification:', emailError);
      }

      // Audit Log erstellen (nur EINE für die Stornierung selbst)
      await createAuditLog(
        kv,
        'Termin storniert (Admin)',
        `Termin für ${appointment.name} (${appointment.email}) am ${toISODateString(appointmentDate)}, ${appointment.time} Uhr wurde vom Admin storniert. Zeitslot wurde freigegeben.`,
        appointment.id,
        'Admin'
      );

      return new Response(
        JSON.stringify({
          message: 'Termin wurde storniert',
          appointment: {
            name: appointment.name,
            email: appointment.email,
            day: DAY_NAMES_FULL[appointment.day],
            time: appointment.time,
          },
        }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }
      );
    } catch (error) {
      console.error('KV Store error during cancellation:', error);
      return new Response(
        JSON.stringify({ 
          message: 'Fehler beim Stornieren des Termins',
          error: error instanceof Error ? error.message : 'Unknown error'
        }),
        { status: 500, headers: { 'Content-Type': 'application/json' } }
      );
    }
  } catch (error) {
    console.error('Cancellation error:', error);
    return new Response(
      JSON.stringify({ 
        message: 'Ein unerwarteter Fehler ist aufgetreten',
        error: error instanceof Error ? error.message : 'Unknown error'
      }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
  } finally {
    await unlock?.().catch(error => console.error('Appointment lock release failed:', error));
  }
};
