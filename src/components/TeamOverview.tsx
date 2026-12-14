import { useEffect, useState } from 'react';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { CalendarDays, CheckCircle2, Clock3, Search } from 'lucide-react';
import { createBerlinDate, toISODateString } from '../lib/date-utils';
import { baseUrl } from '../lib/base-url';
import type { ScheduleDay } from '../lib/event-schedule';

interface TeamAppointment {
  id: string;
  appointmentDate: string;
  time: string;
  name: string;
  company?: string;
  message?: string;
  status: string;
  checkedInAt?: string;
}

const displayDate = new Intl.DateTimeFormat('de-DE', {
  weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Europe/Berlin',
});

export function TeamOverview({ appointments, refresh, loading, error }: {
  appointments: TeamAppointment[];
  refresh: () => Promise<void>;
  loading: boolean;
  error: string | null;
}) {
  const today = toISODateString(new Date());
  const [configuredDays, setConfiguredDays] = useState<ScheduleDay[]>([]);
  useEffect(() => {
    fetch(`${baseUrl}/api/admin/schedule`).then(response => response.ok ? response.json() as Promise<{ days: ScheduleDay[] }> : null)
      .then(data => { if (data?.days) setConfiguredDays(data.days); }).catch(() => undefined);
  }, []);
  const [selectedDay, setSelectedDay] = useState<string>();
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState<string>();
  const [message, setMessage] = useState('');
  const active = appointments.filter(item => item.status === 'pending' || item.status === 'confirmed')
    .map(item => ({ ...item, date: toISODateString(new Date(item.appointmentDate)) }));
  const eventDays = [...new Set([...active.map(item => item.date), ...configuredDays.map(day => day.date)])].sort();
  const day = selectedDay ?? eventDays.find(date => date >= today) ?? eventDays.at(-1) ?? today;
  const days = [...new Set([today, day, ...eventDays])].sort();
  const agenda = active.filter(item => item.date === day).sort((a, b) => a.time.localeCompare(b.time));
  const matches = agenda.filter(item =>
    `${item.name} ${item.company ?? ''}`.toLocaleLowerCase('de').includes(query.trim().toLocaleLowerCase('de'))
  );
  const next = agenda.find(item => item.status === 'confirmed' && !item.checkedInAt &&
    createBerlinDate(day, item.time).getTime() >= Date.now());

  async function checkIn(item: TeamAppointment) {
    setBusy(item.id);
    setMessage('');
    try {
      const response = await fetch(`${baseUrl}/api/admin/appointments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ appointmentId: item.id, action: 'check-in' }),
      });
      if (!response.ok) throw new Error();
      await refresh();
      setMessage(`${item.name} ist eingecheckt.`);
    } catch {
      setMessage('Der Check-in konnte nicht gespeichert werden.');
    } finally {
      setBusy(undefined);
    }
  }

  return <section aria-labelledby="team-overview-heading" className="space-y-4 rounded-2xl bg-slate-50 p-3 text-slate-900 sm:p-5">
    <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-end sm:justify-between sm:p-5">
      <div>
        <h2 id="team-overview-heading" className="text-xl! font-semibold leading-tight text-slate-900">Team-Übersicht</h2>
        <p className="mt-1 text-sm text-slate-600">Tagesplan und Check-in für das Messeteam</p>
      </div>
      <fieldset className="min-w-0">
        <legend className="mb-1.5 text-xs font-semibold text-slate-600">Messetag</legend>
        <div className="flex flex-wrap gap-1.5">
          {days.map(date => (
            <label key={date} className="relative">
              <input type="radio" name="team-date" className="peer sr-only" checked={date === day}
                onChange={() => setSelectedDay(date)} />
              <span className="inline-flex min-h-10 cursor-pointer items-center rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800 peer-checked:border-indigo-500 peer-checked:bg-indigo-50 peer-checked:font-semibold peer-checked:text-indigo-950 peer-focus-visible:outline-2 peer-focus-visible:outline-indigo-600">
                {date === today ? 'Heute' : displayDate.format(createBerlinDate(date))}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
    </div>

    <dl className="grid grid-cols-[repeat(3,minmax(0,1fr))] gap-2 sm:gap-4">
      {[
        { label: 'Termine', count: agenda.length, Icon: CalendarDays },
        { label: 'Offene Anfragen', count: agenda.filter(item => item.status === 'pending').length, Icon: Clock3 },
        { label: 'Eingecheckt', count: agenda.filter(item => item.checkedInAt).length, Icon: CheckCircle2 },
      ].map(({ label, count, Icon }) => (
        <div key={label} className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-white p-3 sm:flex-row sm:items-center sm:gap-4 sm:p-4">
          <Icon className="size-5 shrink-0 text-blue-700" aria-hidden="true" />
          <div>
            <dt className="text-xs text-slate-600 sm:text-sm">{label}</dt>
            <dd className="text-xl font-semibold tabular-nums text-slate-900">{count}</dd>
          </div>
        </div>
      ))}
    </dl>

    {next && <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 rounded-xl border border-blue-100 bg-blue-50 p-4 text-blue-950">
      <span className="text-sm font-medium">Nächster bestätigter Termin</span>
      <span className="text-sm font-semibold tabular-nums">{next.time} Uhr · {next.name}</span>
    </div>}

    <div className="rounded-xl border border-slate-200 bg-white">
      <div className="border-b border-slate-100 p-4">
        <div className="flex max-w-sm items-center gap-2">
          <Search className="size-4 shrink-0 text-slate-500" aria-hidden="true" />
          <Input aria-label="Name oder Betrieb suchen" className="min-h-11 min-w-0 flex-1 rounded-lg border-slate-300 bg-white text-slate-900 placeholder:text-slate-500"
            placeholder="Name oder Betrieb suchen" value={query} onChange={event => setQuery(event.target.value)} />
        </div>
        {message && <p role="status" className="mt-2 text-sm text-slate-700">{message}</p>}
      </div>
      {error && <p role="alert" className="p-4 text-sm text-red-800">Die Termine konnten nicht geladen werden.</p>}
      {loading && !agenda.length && !error && <p role="status" className="p-4 text-sm text-slate-600">Termine werden geladen …</p>}
      {!loading && !error && !matches.length && <p className="p-4 text-sm text-slate-600">
        {query ? 'Keine passenden Termine.' : 'Keine Termine an diesem Tag.'}
      </p>}
      <ul className="divide-y divide-slate-100">
        {matches.map(item => <li key={item.id} className="flex flex-wrap items-start gap-3 p-4 sm:items-center">
          <time className="shrink-0 rounded-lg bg-slate-100 px-2.5 py-1.5 text-sm font-semibold tabular-nums text-slate-900">{item.time} Uhr</time>
          <div className="min-w-36 flex-1">
            <p className="break-words font-semibold text-slate-900">{item.name}</p>
            {item.company && <p className="break-words text-sm text-slate-600">{item.company}</p>}
            {item.message && <p className="mt-1 whitespace-pre-wrap break-words text-sm text-slate-700">{item.message}</p>}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${item.status === 'pending' ? 'bg-amber-50 text-amber-900' : item.checkedInAt ? 'bg-emerald-50 text-emerald-800' : 'bg-blue-50 text-blue-900'}`}>
              {item.status === 'pending' ? 'Offene Anfrage' : item.checkedInAt ? 'Eingecheckt' : 'Bestätigt'}
            </span>
            {item.status === 'confirmed' && !item.checkedInAt && <Button variant="outline" disabled={Boolean(busy)}
              className="min-h-10 rounded-lg border-slate-300 bg-white text-slate-900 hover:bg-slate-100 hover:text-slate-950"
              onClick={() => checkIn(item)}>Einchecken</Button>}
          </div>
        </li>)}
      </ul>
    </div>
  </section>;
}
