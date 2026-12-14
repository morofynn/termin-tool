import type { APIRoute } from 'astro';
import { getAllAppointments, getSettings } from '../../../lib/kv-utils';
import { assignScheduleIds, readSchedule } from '../../../lib/schedule-store';
import { scheduleDraftSchema, scheduleIssue } from '../../../lib/event-schedule';
import { generateSlotKey } from '../../../lib/slot-utils';
import { toISODateString } from '../../../lib/date-utils';

const reply = (data: object, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });

export const GET: APIRoute = async ({ locals }) => {
  const env = locals.runtime?.env;
  if (!env?.APPOINTMENTS_KV || !env?.BOOKINGS_DB) return reply({ message: 'Der Messekalender ist vorübergehend nicht verfügbar.' }, 503);
  return reply(await readSchedule(env.BOOKINGS_DB, await getSettings(env.APPOINTMENTS_KV)));
};

export const POST: APIRoute = async ({ request, locals }) => {
  const env = locals.runtime?.env;
  if (!env?.APPOINTMENTS_KV || !env?.BOOKINGS_DB) return reply({ message: 'Der Messekalender ist vorübergehend nicht verfügbar.' }, 503);
  const input = await request.json().catch(() => null) as { days?: unknown; revision?: unknown } | null;
  const parsed = scheduleDraftSchema.safeParse(input?.days);
  if (!parsed.success || typeof input?.revision !== 'number' || !Number.isInteger(input.revision)) {
    return reply({ message: 'Bitte geben Sie pro Messetag ein gültiges Datum und mindestens eine vollständige Uhrzeit an.' }, 400);
  }
  const issue = scheduleIssue(parsed.data);
  if (issue) return reply({ message: issue }, 400);
  const kv = env.APPOINTMENTS_KV;
  const db = env.BOOKINGS_DB;
  const settings = await getSettings(kv);
  const previous = await readSchedule(db, settings);
  if (input.revision !== previous.revision) {
    return reply({ message: 'Der Kalender wurde inzwischen geändert. Bitte laden Sie ihn neu.' }, 409);
  }
  const days = assignScheduleIds(parsed.data, previous.days);
  const today = toISODateString(new Date());
  const capacities = Object.fromEntries(days.flatMap(day => day.slots.map(slot => [
    generateSlotKey(day.id, slot.time, day.date), slot.capacity,
  ])));
  const existing = await getAllAppointments(kv, true);
  const legacyCounts: Record<string, number> = {};
  const legacyReservations: { id: string; slot: string }[] = [];
  for (const appointment of existing) {
    if (appointment.status !== 'pending' && appointment.status !== 'confirmed') continue;
    const date = toISODateString(new Date(appointment.appointmentDate));
    if (date < today) continue;
    const day = days.find(day => day.date === date && day.id === appointment.day);
    const slot = day?.slots.find(slot => slot.time === appointment.time);
    if (!day || !slot || (appointment.durationMinutes ?? settings.appointmentDurationMinutes ?? 30) !== slot.duration) {
      return reply({ message: `Der Termin am ${date} um ${appointment.time} Uhr belegt einen geänderten oder entfernten Slot.` }, 409);
    }
    const key = generateSlotKey(day.id, slot.time, date);
    const tracked = await db.prepare('SELECT 1 FROM booking_reservations WHERE appointment_id = ?1')
      .bind(appointment.id).first();
    if (!tracked) {
      legacyCounts[key] = (legacyCounts[key] ?? 0) + 1;
      legacyReservations.push({ id: appointment.id, slot: key });
    }
  }
  for (const [key, count] of Object.entries(legacyCounts)) capacities[key] -= count;
  if (Object.values(capacities).some(capacity => capacity < 0)) {
    return reply({ message: 'Die eingestellte Kapazität liegt unter der Anzahl bestehender Termine.' }, 409);
  }

  // An in-flight reservation can appear before its appointment has reached KV.
  // Such reservations may keep their current duration and must fit the new capacity.
  const comparable = Object.fromEntries(previous.days.flatMap(day => day.slots.map(slot => {
    const next = days.find(candidate => candidate.id === day.id && candidate.date === day.date)
      ?.slots.find(candidate => candidate.time === slot.time && candidate.duration === slot.duration);
    const key = generateSlotKey(day.id, slot.time, day.date);
    return [key, next ? capacities[key] : 0];
  })));
  const token = crypto.randomUUID();
  const [saved] = await db.batch([db.prepare(`
    UPDATE event_schedule SET revision = revision + 1, days_json = ?1, publish_token = ?5
    WHERE id = 1 AND revision = ?2 AND NOT EXISTS (
      SELECT slot FROM booking_reservations WHERE substr(slot, -10) >= ?3
      GROUP BY slot HAVING COUNT(*) > COALESCE(
        (SELECT value FROM json_each(?4) WHERE key = booking_reservations.slot), 0
      )
    )
  `).bind(JSON.stringify(days), previous.revision, today, JSON.stringify(comparable), token),
    db.prepare(`
      INSERT OR IGNORE INTO booking_reservations (appointment_id, slot)
      SELECT json_extract(value, '$.id'), json_extract(value, '$.slot')
      FROM json_each(?1)
      WHERE (SELECT publish_token FROM event_schedule WHERE id = 1) = ?2
    `).bind(JSON.stringify(legacyReservations), token),
  ]);
  if (saved.meta.changes !== 1) return reply({
    message: 'Der Zeitplan wurde inzwischen geändert oder ein betroffener Slot ist belegt. Bitte laden Sie den Kalender neu.',
  }, 409);
  return reply({ revision: previous.revision + 1, days });
};
