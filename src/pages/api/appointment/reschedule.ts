import type { APIRoute } from 'astro';
import { getAppointment, getSettings, updateAppointment } from '../../../lib/kv-utils';
import { finishReschedule, legacyBookingCount, lockAppointment, releaseBooking, reserveBooking } from '../../../lib/booking-capacity';
import { createBerlinDate, toISODateString } from '../../../lib/date-utils';
import { getEventDateISO } from '../../../lib/event-config';
import { generateSlotKey } from '../../../lib/slot-utils';
import { TIME_SLOTS, type DayKey } from '../../../lib/time-slots';
import { getAppointmentUrl } from '../../../lib/url-utils';
import { sendCustomerNotification } from '../../../lib/email';

export const POST: APIRoute = async ({ request, locals, url }) => {
  const env = locals.runtime?.env;
  const kv = env?.APPOINTMENTS_KV;
  const db = env?.BOOKINGS_DB;
  const reply = (message: string, status = 200) =>
    Response.json({ message }, { status, headers: { 'Cache-Control': 'no-store' } });
  if (!kv || !db) return reply('Umbuchungen sind vorübergehend nicht verfügbar.', 503);

  const body = await request.json().catch(() => null);
  const { appointmentId, day, time } = body ?? {};
  if (typeof appointmentId !== 'string' || typeof day !== 'string' ||
      !Object.hasOwn(TIME_SLOTS, day) || !TIME_SLOTS[day as DayKey].includes(time)) {
    return reply('Bitte wählen Sie einen gültigen Termin.', 400);
  }

  let unlock: (() => Promise<void>) | null = null;
  const hold = `reschedule:${appointmentId}`;
  let held = false;
  let saved = false;
  let calendarChanged = false;
  let rollbackCalendar: (() => Promise<void>) | undefined;
  try {
    unlock = await lockAppointment(db, appointmentId);
    if (!unlock) return reply('Dieser Termin wird gerade bearbeitet.', 409);

    const appointment = await getAppointment(kv, appointmentId);
    if (!appointment) return reply('Termin nicht gefunden.', 404);
    const oldStart = new Date(appointment.appointmentDate);
    if (!['confirmed', 'pending'].includes(appointment.status) || oldStart.getTime() <= Date.now()) {
      return reply('Dieser Termin kann nicht umgebucht werden.', 409);
    }

    const settings = await getSettings(kv);
    const nextDay = day as DayKey;
    const date = getEventDateISO(nextDay, settings);
    const start = createBerlinDate(date, time);
    if (settings.maintenanceMode || settings.eventEnded ||
        settings.availableDays?.[nextDay] === false || start.getTime() <= Date.now()) {
      return reply('Dieser Termin ist nicht buchbar.', 409);
    }
    if (appointment.time === time && toISODateString(oldStart) === date) {
      // A retry can finish an already persisted move if the previous D1 commit failed.
      const pending = await db.prepare('SELECT slot FROM booking_reservations WHERE appointment_id = ?')
        .bind(hold).first<{ slot: string }>();
      if (pending?.slot === generateSlotKey(nextDay, time, date)) {
        await finishReschedule(db, appointmentId, hold);
      }
      return reply('Ihr Termin ist bereits für diese Uhrzeit eingetragen.');
    }

    const slot = generateSlotKey(nextDay, time, date);
    const legacy = await legacyBookingCount(kv, slot);
    held = await reserveBooking(db, slot, hold, settings.maxAppointmentsPerSlot - legacy);
    if (!held) return reply('Dieser Zeitslot ist nicht mehr frei. Bitte wählen Sie einen anderen.', 409);

    if (appointment.googleEventId) {
      const clientId = env.GOOGLE_CLIENT_ID || import.meta.env.GOOGLE_CLIENT_ID;
      const secret = env.GOOGLE_CLIENT_SECRET || import.meta.env.GOOGLE_CLIENT_SECRET;
      const refreshToken = env.GOOGLE_REFRESH_TOKEN || import.meta.env.GOOGLE_REFRESH_TOKEN;
      if (!clientId || !secret || !refreshToken) throw new Error('Calendar configuration unavailable');
      const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        body: new URLSearchParams({
          grant_type: 'refresh_token', client_id: clientId, client_secret: secret, refresh_token: refreshToken,
        }),
      });
      if (!tokenResponse.ok) throw new Error('Calendar authorization failed');
      const { access_token } = await tokenResponse.json() as { access_token: string };
      const calendar = encodeURIComponent(env.GOOGLE_CALENDAR_ID || import.meta.env.GOOGLE_CALENDAR_ID || 'primary');
      const endpoint = `https://www.googleapis.com/calendar/v3/calendars/${calendar}/events/${encodeURIComponent(appointment.googleEventId)}?sendUpdates=none`;
      const duration = (settings.appointmentDurationMinutes ?? 30) * 60_000;
      const patchCalendar = async (date: Date) => {
        const response = await fetch(endpoint, {
          method: 'PATCH',
          headers: { Authorization: `Bearer ${access_token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            start: { dateTime: date.toISOString(), timeZone: 'Europe/Berlin' },
            end: { dateTime: new Date(date.getTime() + duration).toISOString(), timeZone: 'Europe/Berlin' },
          }),
        });
        if (!response.ok) throw new Error('Calendar update failed');
      };
      rollbackCalendar = () => patchCalendar(oldStart);
      await patchCalendar(start);
      calendarChanged = true;
    }

    const updated = {
      ...appointment, day: nextDay, time, appointmentDate: start.toISOString(),
      updatedAt: new Date().toISOString(),
    };
    saved = await updateAppointment(kv, updated);
    if (!saved) throw new Error('Appointment update failed');
    await finishReschedule(db, appointmentId, hold);

    if (settings.emailNotifications !== false) {
      await sendCustomerNotification({
        ...updated, day: date, phone: updated.phone,
        appointmentUrl: getAppointmentUrl(appointmentId, env, url.origin),
        action: appointment.status === 'confirmed' ? 'confirmed' : 'requested',
        status: appointment.status === 'confirmed' ? 'confirmed' : 'pending',
      }, env).catch(error => console.error('Reschedule email failed:', error));
    }
    return reply('Ihr Termin wurde umgebucht.');
  } catch (error) {
    console.error('Reschedule failed:', error);
    if (!saved) {
      if (calendarChanged) await rollbackCalendar?.().catch(error => console.error('Calendar rollback failed:', error));
      if (held) await releaseBooking(db, hold).catch(error => console.error('Reservation rollback failed:', error));
    }
    return reply(saved ? 'Ihr Termin wurde aktualisiert. Bitte laden Sie die Seite neu.' : 'Der Termin konnte nicht umgebucht werden.', saved ? 200 : 503);
  } finally {
    await unlock?.().catch(error => console.error('Appointment lock release failed:', error));
  }
};
