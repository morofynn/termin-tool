import { useState } from 'react';
import { CalendarClock, X } from 'lucide-react';
import { Button } from './ui/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from './ui/dialog';
import { baseUrl } from '../lib/base-url';
import { formatScheduleDay, type ScheduleDay } from '../lib/event-schedule';

export function RescheduleAppointment({ id, currentKey, onChanged }: {
  id: string;
  currentKey: string;
  onChanged: () => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [availability, setAvailability] = useState<Record<string, { available?: boolean }>>({});
  const currentDay = currentKey.slice(0, -6);
  const [day, setDay] = useState(currentDay);
  const [schedule, setSchedule] = useState<ScheduleDay[]>([]);
  const [selected, setSelected] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');

  async function load() {
    setLoading(true);
    try {
      const response = await fetch(`${baseUrl}/api/availability`, { cache: 'no-store' });
      if (!response.ok) throw new Error();
      const { days, ...slots } = await response.json() as { days: ScheduleDay[] };
      const usable = days.filter(day => day.enabled);
      setSchedule(usable);
      setDay(current => usable.some(item => item.id === current) ? current : usable[0]?.id ?? '');
      setAvailability(slots as Record<string, { available?: boolean }>);
    } catch {
      setAvailability({});
      setMessage('Die freien Zeiten konnten nicht geladen werden.');
    } finally {
      setLoading(false);
    }
  }

  async function change() {
    const time = selected;
    setSaving(true);
    setMessage('');
    try {
      const response = await fetch(`${baseUrl}/api/appointment/reschedule`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ appointmentId: id, day, time }),
      });
      const result = await response.json() as { message: string };
      setMessage(result.message);
      if (!response.ok) {
        setSelected('');
        await load();
        return;
      }
      await onChanged();
      setOpen(false);
    } catch {
      setMessage('Die Umbuchung konnte nicht bestätigt werden. Bitte laden Sie die Seite neu.');
    } finally {
      setSaving(false);
    }
  }

  const daysWithTimes = schedule.map(date => ({
    date,
    times: date.slots.map(slot => slot.time).filter(time =>
      `${date.id}-${time}` !== currentKey && availability[`${date.id}-${time}`]?.available
    ),
  }));
  const times = daysWithTimes.find(item => item.date.id === day)?.times ?? [];
  const canConfirm = Boolean(selected && times.includes(selected) && !loading && !saving);

  return <>
    <Dialog open={open} onOpenChange={next => {
      if (saving) return;
      setOpen(next);
      if (next) {
        setDay(currentDay);
        setSelected('');
        setMessage('');
        void load();
      }
    }}>
      <DialogTrigger asChild>
        <Button className="min-h-11 rounded-xl bg-indigo-700 font-semibold text-white! hover:bg-indigo-800">
          <CalendarClock className="size-4" aria-hidden="true" /> Termin umbuchen
        </Button>
      </DialogTrigger>
      <DialogContent
        showCloseButton={false}
        className="isolate right-0 left-0 mx-auto max-h-[calc(100dvh-2rem)] translate-x-0 gap-4 overflow-y-auto rounded-2xl border-slate-200 bg-white p-5 text-slate-900 shadow-2xl [color-scheme:light] sm:max-w-md sm:p-6"
      >
        <DialogClose aria-label="Schließen" disabled={saving}
          className="absolute right-4 top-4 inline-flex size-10 items-center justify-center rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200 focus-visible:outline-2 focus-visible:outline-blue-600">
          <X className="size-5" aria-hidden="true" />
        </DialogClose>
        <DialogHeader className="gap-2.5 pr-10 text-left">
          <span className="inline-flex size-10 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
            <CalendarClock className="size-5" aria-hidden="true" />
          </span>
          <DialogTitle className="text-xl! leading-tight! text-slate-900">Termin umbuchen</DialogTitle>
          <DialogDescription className="leading-relaxed text-slate-600">
            Ihr bisheriger Termin bleibt bestehen, bis der neue Platz gesichert ist.
          </DialogDescription>
        </DialogHeader>
        {message && <p role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{message}</p>}
        <fieldset disabled={loading || saving} className="min-w-0">
          <legend className="mb-2 text-sm font-semibold text-slate-900">Messetag</legend>
          <div className="grid grid-cols-[repeat(3,minmax(0,1fr))] gap-2">
            {daysWithTimes.map(({ date, times: slots }) => (
              <label key={date.id} className="relative min-w-0">
                <input type="radio" name={`reschedule-day-${id}`} checked={day === date.id}
                  onChange={() => { setDay(date.id); setSelected(''); }} className="peer sr-only" />
                <span className="flex min-h-14 cursor-pointer flex-col items-center justify-center rounded-lg border border-slate-200 bg-white px-1 text-xs font-semibold text-slate-800 hover:border-blue-400 peer-checked:border-blue-600 peer-checked:bg-blue-50 peer-checked:text-blue-800 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-blue-600 sm:text-sm">
                  {formatScheduleDay(date.date)}
                  {!loading && !slots.length && <span className="text-xs font-normal text-slate-600">Keine frei</span>}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset disabled={loading || saving} className="min-w-0">
          <legend className="mb-2 text-sm font-semibold text-slate-900">Uhrzeit in München</legend>
          <div className="grid grid-cols-[repeat(3,minmax(0,1fr))] gap-2 sm:grid-cols-4">
            {loading && <p role="status" className="col-span-full text-sm text-slate-600">Freie Zeiten werden geladen …</p>}
            {!loading && !times.length && <p className="col-span-full text-sm text-slate-600">An diesem Tag sind keine anderen Termine frei.</p>}
            {times.map(time => (
              <label key={time} className="relative">
                <input type="radio" name={`reschedule-time-${id}`} value={time} checked={selected === time}
                  onChange={() => setSelected(time)} className="peer sr-only" />
                <span className="flex min-h-11 cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-white text-sm font-semibold tabular-nums text-slate-800 hover:border-blue-400 peer-checked:border-blue-600 peer-checked:bg-blue-50 peer-checked:text-blue-800 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-blue-600">
                  {time}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-2 border-t border-slate-100 pt-3 sm:flex sm:justify-end">
          <DialogClose asChild>
            <Button disabled={saving} variant="outline" className="min-h-11 rounded-xl border-slate-300! bg-white text-slate-800 shadow-none hover:bg-slate-100 hover:text-slate-900">Abbrechen</Button>
          </DialogClose>
          <Button variant="outline" onClick={change} disabled={!canConfirm}
            className={`min-h-11 rounded-xl font-semibold shadow-none ${canConfirm ? 'border-indigo-700 bg-indigo-700! text-white! hover:bg-indigo-800!' : 'border-slate-200! bg-slate-100! text-slate-500! disabled:opacity-100'}`}>
            {saving ? 'Wird umgebucht …' : 'Umbuchung bestätigen'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
    {!open && message && <p role="status" className="basis-full text-sm">{message}</p>}
  </>;
}
