import { z } from 'zod';
import type { Settings } from '../types/appointments';
import { createBerlinDate, isValidISODate } from './date-utils';
import { getEventDateISO } from './event-config';
import { TIME_SLOTS } from './time-slots';

export const scheduleSlotSchema = z.object({
  time: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),
  duration: z.number().int().min(1).max(720),
  capacity: z.number().int().min(1).max(100),
});

export const scheduleDaySchema = z.object({
  date: z.string().refine(isValidISODate),
  enabled: z.boolean(),
  slots: z.array(scheduleSlotSchema).min(1).max(1440),
});

export const scheduleDraftSchema = z.array(scheduleDaySchema).min(1).max(60);
export type ScheduleSlot = z.infer<typeof scheduleSlotSchema>;
export type ScheduleDayDraft = z.infer<typeof scheduleDaySchema>;
export type ScheduleDay = ScheduleDayDraft & { id: string };

export function legacySchedule(settings: Settings): ScheduleDay[] {
  return (['friday', 'saturday', 'sunday'] as const).map(id => ({
    id,
    date: getEventDateISO(id, settings),
    enabled: settings.availableDays?.[id] !== false,
    slots: TIME_SLOTS[id].map(time => ({
      time, duration: settings.appointmentDurationMinutes ?? 30, capacity: settings.maxAppointmentsPerSlot,
    })),
  }));
}

export function formatScheduleDay(date: string, style: 'short' | 'long' = 'short') {
  return new Intl.DateTimeFormat('de-DE', {
    weekday: style, day: 'numeric', month: style, timeZone: 'Europe/Berlin',
  }).format(createBerlinDate(date));
}

export function scheduleIssue(days: ScheduleDayDraft[]): string | null {
  if (days.reduce((count, day) => count + day.slots.length, 0) > 600) return 'Bitte verwenden Sie höchstens 600 Zeitfenster pro Messekalender.';
  if (new Set(days.map(day => day.date)).size !== days.length) return 'Jeder Messetag darf nur einmal vorkommen.';
  for (const day of days) {
    const times = day.slots.map(slot => slot.time);
    if (new Set(times).size !== times.length) return `Am ${formatScheduleDay(day.date)} gibt es doppelte Startzeiten.`;
    let previousEnd = 0;
    for (const slot of [...day.slots].sort((a, b) => a.time.localeCompare(b.time))) {
      const start = createBerlinDate(day.date, slot.time);
      const timeFormatter = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
      });
      const [hour, minute] = slot.time.split(':').map(Number);
      const minuteOfDay = hour * 60 + minute;
      if (timeFormatter.format(start) !== slot.time ||
          [-3600_000, 3600_000].some(offset => timeFormatter.format(start.getTime() + offset) === slot.time) ||
          minuteOfDay + slot.duration > 1440) {
        return `Die Zeit ${slot.time} am ${formatScheduleDay(day.date)} liegt außerhalb des Messetags oder in der Zeitumstellung.`;
      }
      if (minuteOfDay < previousEnd) return `Am ${formatScheduleDay(day.date)} überschneidet sich das Zeitfenster um ${slot.time} Uhr.`;
      previousEnd = minuteOfDay + slot.duration;
    }
  }
  return null;
}
