import type { D1Database } from '@cloudflare/workers-types';
import type { Appointment } from '../types/appointments';
import { generateSlotKey } from './slot-utils';
import { toISODateString } from './date-utils';

export async function legacyBookingCount(kv: KVNamespace, slot: string): Promise<number> {
  const ids = await kv.get<string[]>(slot, 'json') ?? [];
  const appointments = await Promise.all(
    [...new Set(ids)].map(id => kv.get<Appointment>(`appointment:${id}`, 'json'))
  );
  return appointments.filter(appointment =>
    appointment && appointment.status !== 'cancelled' && appointment.status !== 'rejected' &&
    generateSlotKey(appointment.day, appointment.time, toISODateString(new Date(appointment.appointmentDate))) === slot
  ).length;
}

export async function reserveBooking(
  db: D1Database, slot: string, id: string, remainingCapacity: number, revision: number
): Promise<boolean> {
  // D1 executes the capacity check and insert as one SQLite write statement.
  const result = await db.prepare(`
    INSERT OR IGNORE INTO booking_reservations (appointment_id, slot)
    SELECT ?1, ?2
    WHERE (SELECT COUNT(*) FROM booking_reservations WHERE slot = ?2) < ?3
      AND (SELECT revision FROM event_schedule WHERE id = 1) = ?4
  `).bind(id, slot, remainingCapacity, revision).run();
  return result.meta.changes === 1;
}

export async function releaseBooking(db: D1Database, id: string): Promise<void> {
  await db.prepare('DELETE FROM booking_reservations WHERE appointment_id IN (?1, ?2)')
    .bind(id, `reschedule:${id}`).run();
}

export async function getReservationCounts(db: D1Database, dates: string[]) {
  const { results } = await db.prepare(`
    SELECT slot, COUNT(*) AS count FROM booking_reservations
    WHERE substr(slot, -10) IN (SELECT value FROM json_each(?1)) GROUP BY slot
  `).bind(JSON.stringify(dates)).all<{ slot: string; count: number }>();
  return new Map(results.map(row => [row.slot, row.count]));
}

export async function finishReschedule(db: D1Database, id: string, hold: string): Promise<void> {
  await db.batch([
    db.prepare(`DELETE FROM booking_reservations WHERE appointment_id = ?1
      AND EXISTS (SELECT 1 FROM booking_reservations WHERE appointment_id = ?2)`).bind(id, hold),
    db.prepare('UPDATE booking_reservations SET appointment_id = ?1 WHERE appointment_id = ?2')
      .bind(id, hold),
  ]);
}

export async function lockAppointment(db: D1Database, id: string) {
  const token = crypto.randomUUID();
  const now = Date.now();
  const result = await db.prepare(`
    INSERT INTO appointment_mutations (appointment_id, token, expires_at) VALUES (?1, ?2, ?3)
    ON CONFLICT(appointment_id) DO UPDATE SET token = excluded.token, expires_at = excluded.expires_at
    WHERE appointment_mutations.expires_at < ?4
  `).bind(id, token, now + 5 * 60_000, now).run();
  if (result.meta.changes !== 1) return null;
  return async () => {
    await db.prepare('DELETE FROM appointment_mutations WHERE appointment_id = ?1 AND token = ?2')
      .bind(id, token).run();
  };
}
