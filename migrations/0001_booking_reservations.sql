CREATE TABLE IF NOT EXISTS booking_reservations (
  appointment_id TEXT PRIMARY KEY NOT NULL,
  slot TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS booking_reservations_slot ON booking_reservations (slot);
CREATE TABLE IF NOT EXISTS appointment_mutations (
  appointment_id TEXT PRIMARY KEY NOT NULL,
  token TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
