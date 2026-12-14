import { useEffect, useState } from 'react';
import { CalendarDays, ChevronDown, Copy, Plus, Trash2 } from 'lucide-react';
import { Button } from './ui/button';
import { Switch } from './ui/switch';
import { baseUrl } from '../lib/base-url';
import { addDays, toISODateString } from '../lib/date-utils';
import { formatScheduleDay, scheduleDraftSchema, scheduleIssue, type ScheduleDay, type ScheduleDayDraft, type ScheduleSlot } from '../lib/event-schedule';

const fieldClass = 'block h-10 w-full min-w-0 rounded-lg border border-gray-300 bg-white px-2 py-0 text-sm tabular-nums text-gray-900 outline-offset-2 focus-visible:outline-2 focus-visible:outline-indigo-600 [&::-webkit-date-and-time-value]:text-left [&::-webkit-datetime-edit]:p-0';
const slotGrid = 'grid grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,0.8fr)_2.5rem] items-center gap-2 px-2.5 sm:gap-3 sm:px-3';
const secondary = 'min-h-10 rounded-lg border border-gray-200 bg-white text-gray-800 shadow-none hover:bg-gray-50';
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
      <p className="mt-1 text-sm text-slate-600">Beginn, Dauer und Plätze pro Zeitfenster festlegen.</p>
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
        </div> : <div className="divide-y divide-gray-200 overflow-hidden rounded-xl border border-gray-200 bg-white">
          {days.map((day, index) => {
            const isExpanded = expanded === index;
            const dateLabel = day.date ? `${formatScheduleDay(day.date, 'long')} ${day.date.slice(0, 4)}` : 'Datum auswählen';
            return (
              <section key={index} aria-label={dateLabel}>
                <div className="flex items-center gap-2 bg-gray-50 px-3 py-1.5 sm:px-4">
                  <button type="button" className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-lg text-left outline-offset-2 focus-visible:outline-2 focus-visible:outline-indigo-600"
                    aria-expanded={isExpanded} aria-controls={`schedule-slots-${index}`}
                    onClick={() => setExpanded(isExpanded ? null : index)}>
                    <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-indigo-600">
                      <CalendarDays className="size-4" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold text-gray-900">{dateLabel}</span>
                      <span className="block text-xs text-gray-600">{day.slots.length} Zeitfenster</span>
                    </span>
                    <ChevronDown className={`size-4 shrink-0 text-gray-500 transition-transform ${isExpanded ? 'rotate-180' : ''}`} aria-hidden="true" />
                  </button>
                  <div className="flex shrink-0 items-center gap-2 border-l border-gray-200 pl-2 sm:pl-3">
                    <label htmlFor={`schedule-enabled-${index}`} className="mb-0! hidden text-xs font-medium text-gray-700 sm:inline">Buchbar</label>
                    <Switch id={`schedule-enabled-${index}`} aria-label={`Buchbar am ${dateLabel}`} checked={day.enabled}
                      onCheckedChange={enabled => updateDay(index, { enabled })} />
                  </div>
                </div>
                <div id={`schedule-slots-${index}`} hidden={!isExpanded}>
                  <div className="p-3 sm:p-4">
                    <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-2">
                      <label className="block text-xs font-medium text-gray-700">Datum
                        <input type="date" className={`mt-1 max-w-40 ${fieldClass}`} value={day.date}
                          onChange={event => updateDay(index, { date: event.target.value })} />
                      </label>
                      <div className="flex items-center gap-1">
                        <Button variant="ghost" size="sm" className="rounded-lg text-gray-700 hover:bg-gray-100"
                          onClick={() => addDay(day)}><Copy /> Tag kopieren</Button>
                        <Button variant="ghost" size="sm" className="rounded-lg text-gray-700! hover:bg-red-50"
                          disabled={days.length === 1}
                          onClick={() => {
                            setDays(days.filter((_, i) => i !== index));
                            setExpanded(null);
                            setPublished(false);
                            onDirtyChange(true);
                          }}><Trash2 /> Tag entfernen</Button>
                      </div>
                    </div>
                    <div className="mt-3 overflow-hidden rounded-xl border border-gray-200">
                      <div className={`${slotGrid} bg-gray-50 py-2 text-xs font-semibold text-gray-700`} aria-hidden="true">
                        <span>Beginn</span>
                        <span>Dauer (Min.)</span>
                        <span>Plätze</span>
                        <span />
                      </div>
                      <div className="divide-y divide-gray-100 border-t border-gray-200">
                        {day.slots.map((slot, n) => (
                          <div key={n} className={`${slotGrid} py-1.5`}>
                            <input type="time" aria-label={`Beginn des Zeitfensters ${n + 1}`}
                              className={fieldClass} value={slot.time}
                              onChange={event => updateSlot(index, n, { time: event.target.value })} />
                            <input type="number" min="1" max="720" aria-label={`Dauer in Minuten für Zeitfenster ${n + 1}`}
                              className={fieldClass} value={slot.duration || ''}
                              onChange={event => updateSlot(index, n, { duration: Number(event.target.value) })} />
                            <input type="number" min="1" max="100" aria-label={`Plätze für Zeitfenster ${n + 1}`}
                              className={fieldClass} value={slot.capacity || ''}
                              onChange={event => updateSlot(index, n, { capacity: Number(event.target.value) })} />
                            <Button variant="ghost" size="icon" className="size-10 rounded-lg text-gray-600! hover:bg-red-50"
                              disabled={day.slots.length === 1} aria-label={`Zeitfenster ${slot.time} entfernen`}
                              onClick={() => updateDay(index, { slots: day.slots.filter((_, i) => i !== n) })}><Trash2 /></Button>
                          </div>
                        ))}
                      </div>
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
                </div>
              </section>
            );
          })}
        </div>}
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
