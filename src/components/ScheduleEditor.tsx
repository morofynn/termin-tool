import { useEffect, useState } from 'react';
import { CalendarDays, Copy, Plus, Trash2 } from 'lucide-react';
import { Button } from './ui/button';
import { baseUrl } from '../lib/base-url';
import { addDays, toISODateString } from '../lib/date-utils';
import { formatScheduleDay, scheduleDraftSchema, scheduleIssue, type ScheduleDay, type ScheduleDayDraft, type ScheduleSlot } from '../lib/event-schedule';

const fieldClass = 'block min-h-11 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600';
const secondary = 'min-h-11 rounded-lg border-slate-300 bg-white text-slate-900 hover:bg-slate-100';
const defaultSlot = { time: '10:00', duration: 30, capacity: 1 };

export function ScheduleEditor({ onDirtyChange }: { onDirtyChange: (dirty: boolean) => void }) {
  const [revision, setRevision] = useState<number>();
  const [days, setDays] = useState<ScheduleDayDraft[]>([]);
  const [expanded, setExpanded] = useState<number | null>(null);
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [published, setPublished] = useState(false);

  async function load() {
    setBusy(true);
    setFeedback('');
    try {
      const response = await fetch(`${baseUrl}/api/admin/schedule`, { cache: 'no-store' });
      if (!response.ok) throw new Error();
      const data = await response.json() as { revision: number; days: ScheduleDay[]; message?: string };
      setRevision(data.revision);
      setDays(data.days);
    } catch {
      setFeedback('Der Kalender konnte nicht geladen werden.');
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => { void load(); }, []);

  function updateDay(index: number, patch: Partial<ScheduleDayDraft>) {
    setDays(current => current.map((day, i) => i === index ? { ...day, ...patch } : day));
    setPublished(false);
    onDirtyChange(true);
  }

  function updateSlot(day: number, index: number, patch: Partial<ScheduleSlot>) {
    updateDay(day, { slots: days[day].slots.map((slot, i) => i === index ? { ...slot, ...patch } : slot) });
  }

  function addDay(source?: ScheduleDayDraft) {
    const dates = days.map(day => day.date).filter(Boolean).sort();
    const date = dates.length ? addDays(dates.at(-1)!, 1) : toISODateString(new Date());
    setExpanded(days.length);
    setDays([...days, { date, enabled: true, slots: source?.slots.map(slot => ({ ...slot })) ?? [{ ...defaultSlot }] }]);
    setPublished(false);
    onDirtyChange(true);
  }

  function showPreview() {
    const checked = scheduleDraftSchema.safeParse(days);
    const issue = checked.success ? scheduleIssue(checked.data) : 'Bitte prüfen Sie die Eingaben für Datum, Uhrzeit, Dauer und Plätze.';
    setFeedback(issue ?? '');
    if (!issue) setPreview(true);
  }

  async function publish() {
    setBusy(true);
    setFeedback('');
    try {
      const response = await fetch(`${baseUrl}/api/admin/schedule`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ revision, days }),
      });
      const data = await response.json() as { revision: number; days: ScheduleDay[]; message?: string };
      if (!response.ok) {
        setFeedback(data.message ?? 'Der Kalender konnte nicht veröffentlicht werden.');
        return;
      }
      setRevision(data.revision);
      setDays(data.days);
      setPreview(false);
      setPublished(true);
      onDirtyChange(false);
    } catch {
      setFeedback('Der Kalender konnte nicht veröffentlicht werden.');
    } finally {
      setBusy(false);
    }
  }

  return <section aria-labelledby="schedule-heading" className="space-y-3 text-slate-900">
    <div>
      <h3 id="schedule-heading" className="text-base! font-semibold text-slate-900">Messetage und Zeitfenster</h3>
      <p className="mt-1 text-sm text-slate-600">Uhrzeit, Dauer und Anzahl der Plätze je Zeitfenster. Kalenderänderungen werden über die Vorschau veröffentlicht.</p>
    </div>
    {feedback && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-900">{feedback}</p>}
    {published && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">Der Messekalender ist veröffentlicht.</p>}
    {revision === undefined
      ? busy ? <p role="status" className="text-sm text-slate-600">Messekalender wird geladen …</p>
        : <Button variant="outline" className={secondary} onClick={load}>Erneut laden</Button>
      : <>
        {preview ? <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
          <h3 className="text-base! font-semibold">Vorschau</h3>
          {[...days].sort((a, b) => a.date.localeCompare(b.date)).map(day => (
            <div key={day.date} className="rounded-lg border border-slate-200 p-3">
              <p className="font-semibold">{formatScheduleDay(day.date, 'long')} · {day.enabled ? 'Buchbar' : 'Geschlossen'}</p>
              <ul className="mt-2 flex flex-wrap gap-2">
                {[...day.slots].sort((a, b) => a.time.localeCompare(b.time)).map(slot => (
                  <li key={slot.time} className="rounded-md bg-slate-100 px-2.5 py-1 text-sm">
                    {slot.time} Uhr · {slot.duration} Min. · {slot.capacity} {slot.capacity === 1 ? 'Platz' : 'Plätze'}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div> : days.map((day, index) => (
          <section key={index} aria-labelledby={`schedule-day-${index}`} className="min-w-0 rounded-xl border border-slate-200 bg-white p-4">
            <h4 id={`schedule-day-${index}`} className="text-sm! font-semibold">Messetag {index + 1}</h4>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-slate-700">{day.slots.length} Zeitfenster</p>
              <Button variant="outline" className={secondary} aria-expanded={expanded === index}
                aria-controls={`schedule-slots-${index}`} onClick={() => setExpanded(expanded === index ? null : index)}>
                {expanded === index ? 'Zeiten einklappen' : 'Zeiten bearbeiten'}
              </Button>
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <label className="block text-sm font-medium">Datum
                <input type="date" className={fieldClass} value={day.date}
                  onChange={event => updateDay(index, { date: event.target.value })} />
              </label>
              <label className="flex! min-h-11 items-center gap-2 text-sm font-medium">
                <input type="checkbox" checked={day.enabled} onChange={event => updateDay(index, { enabled: event.target.checked })} />
                Buchbar
              </label>
              <Button variant="outline" className={secondary} onClick={() => addDay(day)}><Copy /> Tag kopieren</Button>
              <Button variant="outline" className={secondary} disabled={days.length === 1}
                onClick={() => { setDays(days.filter((_, i) => i !== index)); setPublished(false); onDirtyChange(true); }}>
                <Trash2 /> Tag entfernen
              </Button>
            </div>
            <div id={`schedule-slots-${index}`} hidden={expanded !== index}>
            <div className="mt-4 divide-y divide-slate-100 border-t border-slate-100">
              {day.slots.map((slot, n) => (
                <div key={n} className="grid grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)_auto] items-end gap-2 py-2 sm:max-w-xl">
                  <label className="block text-xs font-medium text-slate-700">Beginn
                    <input type="time" className={fieldClass} value={slot.time}
                      onChange={event => updateSlot(index, n, { time: event.target.value })} />
                  </label>
                  <label className="block text-xs font-medium text-slate-700">Dauer (Min.)
                    <input type="number" min="1" max="720" className={fieldClass} value={slot.duration || ''}
                      onChange={event => updateSlot(index, n, { duration: Number(event.target.value) })} />
                  </label>
                  <label className="block text-xs font-medium text-slate-700">Plätze
                    <input type="number" min="1" max="100" className={fieldClass} value={slot.capacity || ''}
                      onChange={event => updateSlot(index, n, { capacity: Number(event.target.value) })} />
                  </label>
                  <Button variant="outline" size="icon" className={secondary} disabled={day.slots.length === 1}
                    aria-label={`Zeitfenster ${slot.time} entfernen`}
                    onClick={() => updateDay(index, { slots: day.slots.filter((_, i) => i !== n) })}><Trash2 /></Button>
                </div>
              ))}
            </div>
            <Button variant="outline" className={`mt-2 ${secondary}`} onClick={() => {
              const last = day.slots.at(-1) ?? defaultSlot;
              const [h, m] = last.time.split(':').map(Number);
              const minute = (h * 60 + m + last.duration) % 1440;
              const time = Number.isFinite(minute)
                ? `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}` : '10:00';
              updateDay(index, { slots: [...day.slots, { ...last, time }] });
            }}><Plus /> Zeitfenster hinzufügen</Button>
            </div>
          </section>
        ))}
        <div className="flex flex-wrap gap-2">
          {preview ? <>
            <Button variant="outline" className={secondary} disabled={busy} onClick={() => setPreview(false)}>Weiter bearbeiten</Button>
            <Button className="min-h-11 rounded-xl bg-indigo-700 text-white! hover:bg-indigo-800" disabled={busy} onClick={publish}>
              {busy ? 'Wird veröffentlicht …' : 'Kalender veröffentlichen'}
            </Button>
          </> : <>
            <Button variant="outline" className={secondary} onClick={() => addDay()}><Plus /> Messetag hinzufügen</Button>
            <Button className="min-h-11 rounded-xl bg-indigo-700 text-white! hover:bg-indigo-800" onClick={showPreview}><CalendarDays /> Vorschau prüfen</Button>
          </>}
        </div>
      </>}
  </section>;
}
