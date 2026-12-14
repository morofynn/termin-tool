import { useState } from 'react';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from './ui/dialog';
import { baseUrl } from '../lib/base-url';
import { TIME_SLOTS, type DayKey } from '../lib/time-slots';

const days: Record<DayKey, string> = { friday: 'Freitag', saturday: 'Samstag', sunday: 'Sonntag' };

export function RescheduleAppointment({ id, currentKey, onChanged }: {
  id: string;
  currentKey: string;
  onChanged: () => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [availability, setAvailability] = useState<Record<string, { available?: boolean }>>({});
  const [selected, setSelected] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');

  async function load() {
    setLoading(true);
    try {
      const response = await fetch(`${baseUrl}/api/availability`, { cache: 'no-store' });
      if (!response.ok) throw new Error();
      setAvailability(await response.json());
    } catch {
      setAvailability({});
      setMessage('Die freien Zeiten konnten nicht geladen werden.');
    } finally {
      setLoading(false);
    }
  }

  async function change() {
    const [day, time] = selected.split('|');
    setSaving(true);
    setMessage('');
    try {
      const response = await fetch(`${baseUrl}/api/appointment/reschedule`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ appointmentId: id, day, time }),
      });
      const result = await response.json();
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

  return <>
    <Dialog open={open} onOpenChange={next => {
      if (saving) return;
      setOpen(next);
      if (next) {
        setSelected('');
        setMessage('');
        void load();
      }
    }}>
      <DialogTrigger asChild><Button>Termin umbuchen</Button></DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Termin umbuchen</DialogTitle>
          <DialogDescription>Ihr bisheriger Termin bleibt bestehen, bis der neue Platz gesichert ist.</DialogDescription>
        </DialogHeader>
        {message && <p role="status">{message}</p>}
        <label className="grid gap-2">
          Neue Uhrzeit in München
          <select className="rounded-md border p-2" disabled={loading || saving} value={selected}
            onChange={event => setSelected(event.target.value)}>
            <option value="">{loading ? 'Freie Zeiten werden geladen …' : 'Tag und Uhrzeit auswählen'}</option>
            {(Object.keys(days) as DayKey[]).map(day => {
              const slots = TIME_SLOTS[day].filter(time =>
                `${day}-${time}` !== currentKey && availability[`${day}-${time}`]?.available
              );
              return slots.length > 0 && <optgroup key={day} label={days[day]}>
                {slots.map(time => <option key={time} value={`${day}|${time}`}>{time} Uhr</option>)}
              </optgroup>;
            })}
          </select>
        </label>
        {!loading && !Object.values(availability).some(slot => slot?.available) && !message && <p>Aktuell sind keine Zeiten für eine Umbuchung frei.</p>}
        <Button onClick={change} disabled={!selected || loading || saving}>
          {saving ? 'Wird umgebucht …' : 'Umbuchung bestätigen'}
        </Button>
      </DialogContent>
    </Dialog>
    {!open && message && <p role="status" className="basis-full text-sm">{message}</p>}
  </>;
}
