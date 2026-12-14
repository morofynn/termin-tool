import { useState } from 'react';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from './ui/dialog';
import { createBerlinDate, toISODateString } from '../lib/date-utils';
import { baseUrl } from '../lib/base-url';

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

export function TeamOverview({ open, onOpenChange, appointments, refresh }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  appointments: TeamAppointment[];
  refresh: () => Promise<void>;
}) {
  const today = toISODateString(new Date());
  const [day, setDay] = useState(today);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState<string>();
  const [message, setMessage] = useState('');
  const active = appointments.filter(item => item.status === 'pending' || item.status === 'confirmed');
  const days = [...new Set([today, ...active.map(item => toISODateString(new Date(item.appointmentDate)))])].sort();
  const matches = active.filter(item =>
    toISODateString(new Date(item.appointmentDate)) === day &&
    `${item.name} ${item.company ?? ''}`.toLocaleLowerCase('de').includes(query.trim().toLocaleLowerCase('de'))
  ).sort((a, b) => a.time.localeCompare(b.time));
  const next = matches.find(item => item.status === 'confirmed' && !item.checkedInAt &&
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

  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="max-w-3xl max-h-[85vh] overflow-auto">
      <DialogHeader><DialogTitle>Team-Übersicht</DialogTitle></DialogHeader>
      <div className="flex flex-wrap gap-3">
        <select aria-label="Messetag" className="rounded-md border p-2" value={day} onChange={event => setDay(event.target.value)}>
          {days.map(date => <option key={date} value={date}>
            {date === today ? 'Heute' : new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeZone: 'Europe/Berlin' }).format(createBerlinDate(date))}
          </option>)}
        </select>
        <Input aria-label="Name oder Betrieb suchen" className="flex-1" placeholder="Name oder Betrieb" value={query} onChange={event => setQuery(event.target.value)} />
      </div>
      {message && <p role="status" className="text-sm">{message}</p>}
      {next && <p className="rounded-md bg-blue-50 p-3">Nächster bestätigter Termin um {next.time} Uhr · {next.name}</p>}
      {matches.length === 0 && <p>Keine Termine für diese Auswahl.</p>}
      <ul className="divide-y">
        {matches.map(item => <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
          <div>
            <p className="font-medium">{item.time} Uhr · {item.name}{item.company ? ` · ${item.company}` : ''}</p>
            <p className="text-sm text-gray-600">{item.status === 'pending' ? 'Offene Anfrage' : item.checkedInAt ? 'Eingecheckt' : 'Bestätigt'}</p>
            {item.message && <p className="whitespace-pre-wrap text-sm text-gray-600">{item.message}</p>}
          </div>
          {item.status === 'confirmed' && !item.checkedInAt && <Button variant="outline" disabled={Boolean(busy)}
            onClick={() => checkIn(item)}>Einchecken</Button>}
        </li>)}
      </ul>
    </DialogContent>
  </Dialog>;
}
