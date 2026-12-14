import { TIME_SLOTS } from '../../lib/time-slots';
import type { APIRoute } from 'astro';
import { EVENT_CONFIG, type EventDay, getEventDateISO } from '../../lib/event-config';

// ✅ MIGRATION: Import Utils
import { getSettings } from '../../lib/kv-utils';
import { generateSlotKey } from '../../lib/slot-utils';
import { getReservationCounts, legacyBookingCount } from '../../lib/booking-capacity';

type DayKey = EventDay;

interface SlotAvailability {
  [key: string]: {
    booked: number;
    available: boolean;
  };
}

// ✅ FIX: Default auf 1 setzen (entspricht DEFAULT_SETTINGS in constants.ts)
const DEFAULT_MAX_BOOKINGS = 1;

const DEFAULT_AVAILABLE_DAYS = {
  friday: true,
  saturday: true,
  sunday: true,
};

export const GET: APIRoute = async ({ locals }) => {
  try {
    // KV Store aus Cloudflare Runtime holen
    const kv = locals.runtime?.env?.APPOINTMENTS_KV;
    if (!kv) {
      console.error('KV namespace not available');
      return new Response(
        JSON.stringify({}),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // ✅ MIGRATION: Verwende getSettings() Utility
    const settings = await getSettings(kv);
    
    const maxAppointmentsPerSlot = settings.maxAppointmentsPerSlot || DEFAULT_MAX_BOOKINGS;
    const availableDays = settings.availableDays || DEFAULT_AVAILABLE_DAYS;
    const maintenanceMode = settings.maintenanceMode || false;

    console.log(`Settings - maxAppointmentsPerSlot: ${maxAppointmentsPerSlot}, availableDays:`, availableDays, `maintenanceMode: ${maintenanceMode}`);

    // Wenn Wartungsmodus aktiv, alle Slots als nicht verfügbar zurückgeben
    if (maintenanceMode) {
      console.log('Maintenance mode is active - all slots unavailable');
      return new Response(
        JSON.stringify({ 
          maintenanceMode: true,
          maxBookingsPerSlot: maxAppointmentsPerSlot // ✅ FIX: Sende maxBookingsPerSlot auch im Wartungsmodus
        }),
        {
          status: 200,
          headers: { 
            'Content-Type': 'application/json',
            'Cache-Control': 'no-cache, no-store, must-revalidate',
          },
        }
      );
    }

    const db = locals.runtime?.env?.BOOKINGS_DB;
    if (!db) throw new Error('Booking database unavailable');

    const allDays: DayKey[] = ['friday', 'saturday', 'sunday'];
    const dates = {
      friday: getEventDateISO('friday', settings),
      saturday: getEventDateISO('saturday', settings),
      sunday: getEventDateISO('sunday', settings),
    };
    const reservations = await getReservationCounts(db, dates);
    const availability: SlotAvailability = {};
    for (const day of allDays) {
      for (const time of TIME_SLOTS[day]) {
        const slot = generateSlotKey(day, time, dates[day]);
        const booked = await legacyBookingCount(kv, slot) + (reservations.get(slot) ?? 0);
        availability[`${day}-${time}`] = {
          booked,
          available: availableDays[day] === true && booked < maxAppointmentsPerSlot,
        };
      }
    }

    // ✅ FIX: Sende maxBookingsPerSlot mit in der Response
    return new Response(
      JSON.stringify({
        ...availability,
        maxBookingsPerSlot: maxAppointmentsPerSlot // ✅ Füge maxBookingsPerSlot hinzu
      }),
      {
        status: 200,
        headers: { 
          'Content-Type': 'application/json',
          'Cache-Control': 'no-cache, no-store, must-revalidate',
        },
      }
    );
  } catch (error) {
    console.error('Availability check error:', error);
    return new Response(
      JSON.stringify({ message: 'Verfügbarkeit konnte nicht geladen werden.' }),
      { status: 503, headers: { 'Content-Type': 'application/json' } }
    );
  }
};
