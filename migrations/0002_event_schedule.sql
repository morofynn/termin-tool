CREATE TABLE IF NOT EXISTS event_schedule (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  revision INTEGER NOT NULL,
  days_json TEXT NOT NULL,
  publish_token TEXT
);
INSERT OR IGNORE INTO event_schedule (id, revision, days_json) VALUES (1, 0, '[]');
