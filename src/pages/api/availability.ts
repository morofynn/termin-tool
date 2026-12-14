import type { APIRoute } from 'astro';
import { getSettings } from '../../lib/kv-utils';
import { generateSlotKey } from '../../lib/slot-utils';
import { getReservationCounts, legacyBookingCount } from '../../lib/booking-capacity';
import { createBerlinDate } from '../../lib/date-utils';
import { readSchedule } from '../../lib/schedule-store';

const headers = { 'Cache-Control': 'no-store' };

export const GET: APIRoute = async ({ locals }) => {
  try {
    const env = locals.runtime?.env;
    if (!env?.APPOINTMENTS_KV || !env?.BOOKINGS_DB) throw new Error('Booking storage unavailable');
    const kv = env.APPOINTMENTS_KV;
    const db = env.BOOKINGS_DB;
    const settings = await getSettings(kv);
    const { days, revision } = await readSchedule(db, settings);
    const reservations = await getReservationCounts(db, days.map(day => day.date));
    const entries = [];
    for (const day of days) {
      for (const slot of day.slots) {
        const key = generateSlotKey(day.id, slot.time, day.date);
        const booked = (revision === 0 ? await legacyBookingCount(kv, key) : 0) + (reservations.get(key) ?? 0);
        entries.push([`${day.id}-${slot.time}`, {
          booked,
          capacity: slot.capacity,
          available: day.enabled && !settings.maintenanceMode && !settings.eventEnded &&
            createBerlinDate(day.date, slot.time).getTime() > Date.now() && booked < slot.capacity,
        }] as const);
      }
    }
    return Response.json({
      ...Object.fromEntries(entries), days, maintenanceMode: Boolean(settings.maintenanceMode),
      maxBookingsPerSlot: settings.maxAppointmentsPerSlot,
    }, { headers });
  } catch (error) {
    console.error('Availability check failed:', error);
    return Response.json({ message: 'Verfügbarkeit konnte nicht geladen werden.' }, { status: 503, headers });
  }
};
