import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { APIContext } from 'astro';
import { POST as book } from '../../src/pages/api/book-appointment';
import { POST as publish } from '../../src/pages/api/admin/schedule';
import { GET as details } from '../../src/pages/api/appointment/[id]';
import { GET as calendar } from '../../src/pages/api/appointment/[id]/download-ics';
import { POST as reschedule } from '../../src/pages/api/appointment/reschedule';
import { createMockKV } from '../mocks/kv-mock';

vi.mock('../../src/lib/email', () => ({
  sendCustomerNotification: vi.fn(),
  sendAdminNotification: vi.fn(),
}));

describe('booking capacity through the booking API', () => {
  let sqlite: DatabaseSync;
  let kv: ReturnType<typeof createMockKV>;

  beforeEach(async () => {
    sqlite = new DatabaseSync(':memory:');
    sqlite.exec(readFileSync('migrations/0001_booking_reservations.sql', 'utf8'));
    sqlite.exec(readFileSync('migrations/0002_event_schedule.sql', 'utf8'));
    kv = createMockKV();
    await kv.put('settings', JSON.stringify({
      eventYear: 2099, eventDateFriday: '2099-01-02', maxAppointmentsPerSlot: 1,
      rateLimitingEnabled: false, emailNotifications: false, preventDuplicateEmail: false,
    }));
  });
  afterEach(() => sqlite.close());

  function context(body: object, id?: string): APIContext {
    const url = new URL('https://example.test/moro');
    const kvBinding = {
      ...kv,
      get: async (key: string, type?: string) => {
        const value = await kv.get(key);
        return value && type === 'json' ? JSON.parse(value) : value;
      },
    };
    const db = {
      prepare: (sql: string) => {
        const statement = (values: Record<string, string | number>) => ({
          run: async () => ({ meta: sqlite.prepare(sql).run(values) }),
          first: async () => sqlite.prepare(sql).get(values),
          all: async () => ({ results: sqlite.prepare(sql).all(values) }),
        });
        return { ...statement({}), bind: (...params: Array<string | number>) =>
          statement(Object.fromEntries(params.map((value, i) => [String(i + 1), value]))) };
      },
      batch: async (statements: Array<{ run: () => Promise<unknown> }>) => {
        sqlite.exec('BEGIN');
        try {
          const results = [];
          for (const statement of statements) results.push(await statement.run());
          sqlite.exec('COMMIT');
          return results;
        } catch (error) {
          sqlite.exec('ROLLBACK');
          throw error;
        }
      },
    };
    return {
      url,
      params: { id },
      request: new Request(url, { method: 'POST', body: JSON.stringify(body) }),
      locals: { runtime: { env: { APPOINTMENTS_KV: kvBinding, BOOKINGS_DB: db } } },
    } as unknown as APIContext;
  }

  function booking(i: number, day = 'friday', time = '10:00') {
    return book(context({
      day, time, name: 'Testperson', company: 'Testbetrieb',
      phone: '+492211234567', email: `test${i}@example.test`,
    }));
  }

  it('accepts one of eight parallel requests for the last place', async () => {
    const responses = await Promise.all(Array.from({ length: 8 }, (_, i) => booking(i)));
    expect(responses.map(response => response.status).sort()).toEqual([200, 409, 409, 409, 409, 409, 409, 409]);
    expect((await kv.list({ prefix: 'appointment:' })).keys).toHaveLength(1);
  });

  it('counts an existing KV booking against capacity', async () => {
    await kv.put('slot:friday:10:00:2099-01-02', JSON.stringify(['existing']));
    await kv.put('appointment:existing', JSON.stringify({
      status: 'confirmed', appointmentDate: '2099-01-02T10:00:00+01:00', day: 'friday', time: '10:00',
    }));
    expect((await booking(0)).status).toBe(409);
  });
  it('keeps the existing booking when the requested replacement is full', async () => {
    const booked = await booking(0);
    const { appointmentId } = await booked.json();
    sqlite.prepare('INSERT INTO booking_reservations VALUES (?, ?)').run('occupied', 'slot:friday:10:30:2099-01-02');
    const response = await reschedule(context({ appointmentId, day: 'friday', time: '10:30' }));
    expect(response.status).toBe(409);
    expect(JSON.parse((await kv.get(`appointment:${appointmentId}`))!).time).toBe('10:00');
    expect((await booking(1)).status).toBe(409);
  });

  it('moves one existing booking and makes the old slot available again', async () => {
    const booked = await booking(0);
    const { appointmentId } = await booked.json();
    const results = await Promise.all(['10:30', '11:00'].map(time =>
      reschedule(context({ appointmentId, day: 'friday', time }))
    ));
    expect(results.map(response => response.status).sort()).toEqual([200, 409]);
    expect(sqlite.prepare('SELECT COUNT(*) AS count FROM booking_reservations').get()?.count).toBe(1);
    expect((await booking(1)).status).toBe(200);
  });

  it('migrates a legacy booking with its existing URL and blocks deleting its slot', async () => {
    const id = 'apt_legacy';
    await kv.put(`appointment:${id}`, JSON.stringify({
      id, status: 'confirmed', appointmentDate: '2099-01-02T10:00:00+01:00',
      day: 'friday', time: '10:00', name: 'Bestand', email: 'legacy@example.test',
    }));
    const friday = { date: '2099-01-02', enabled: true, slots: [{ time: '10:00', duration: 30, capacity: 1 }] };
    const tuesday = { date: '2099-01-06', enabled: true, slots: [{ time: '09:15', duration: 45, capacity: 2 }] };
    expect((await publish(context({ revision: 0, days: [tuesday] }))).status).toBe(409);
    expect((await publish(context({ revision: 0, days: [tuesday, friday] }))).status).toBe(200);
    expect((await booking(0)).status).toBe(409);
    expect(await (await details(context({}, id))).json()).toMatchObject({ id, time: '10:00' });
    expect(await (await calendar(context({}, id))).text()).toContain('DTSTART:20990102T090000Z');
    const responses = await Promise.all([booking(1, tuesday.date, '09:15'), booking(2, tuesday.date, '09:15'), booking(3, tuesday.date, '09:15')]);
    expect(responses.map(response => response.status).sort()).toEqual([200, 200, 409]);
    const created = await responses.find(response => response.ok)!.json();
    expect(await (await details(context({}, created.appointmentId))).json()).toMatchObject({ durationMinutes: 45 });
    expect(await (await calendar(context({}, created.appointmentId))).text()).toContain('DTEND:20990106T090000Z');
  });

});
