import type { D1Database } from '@cloudflare/workers-types';
import type { Settings } from '../types/appointments';
import { legacySchedule, type ScheduleDay, type ScheduleDayDraft } from './event-schedule';

export async function readSchedule(db: D1Database, settings: Settings) {
  const snapshot = await db.prepare('SELECT revision, days_json FROM event_schedule WHERE id = 1')
    .first<{ revision: number; days_json: string }>();
  if (!snapshot) throw new Error('Missing schedule storage');
  return {
    revision: snapshot.revision,
    days: snapshot.revision === 0 ? legacySchedule(settings) : JSON.parse(snapshot.days_json) as ScheduleDay[],
  };
}

export function assignScheduleIds(days: ScheduleDayDraft[], previous: ScheduleDay[]): ScheduleDay[] {
  const original = new Map(previous.map(day => [day.date, day.id]));
  return days.map(day => ({
    ...day,
    id: original.get(day.date) ?? day.date,
    slots: [...day.slots].sort((a, b) => a.time.localeCompare(b.time)),
  })).sort((a, b) => a.date.localeCompare(b.date));
}
