-- Smart Home - PostgreSQL
CREATE TABLE IF NOT EXISTS devices (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, last_seen TIMESTAMPTZ, online BOOLEAN NOT NULL DEFAULT FALSE,
  state JSONB NOT NULL DEFAULT '{}');
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY, username TEXT UNIQUE NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin','resident','invite')), password_hash TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE);
CREATE TABLE IF NOT EXISTS measurements (
  id BIGSERIAL PRIMARY KEY, device_id TEXT NOT NULL REFERENCES devices(id),
  sensor TEXT NOT NULL, value DOUBLE PRECISION, unit TEXT NOT NULL,
  "timestamp" TIMESTAMPTZ NOT NULL, msg_id TEXT NOT NULL,
  UNIQUE (msg_id, sensor));                       -- deduplication
CREATE INDEX IF NOT EXISTS ix_meas ON measurements (device_id, sensor, "timestamp");
CREATE TABLE IF NOT EXISTS cards (
  id SERIAL PRIMARY KEY, uid TEXT UNIQUE NOT NULL, user_id INTEGER NOT NULL REFERENCES users(id),
  active BOOLEAN NOT NULL DEFAULT TRUE, location TEXT NOT NULL DEFAULT 'Entrée');
CREATE TABLE IF NOT EXISTS events (
  id BIGSERIAL PRIMARY KEY, device_id TEXT REFERENCES devices(id), type TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '', "timestamp" TIMESTAMPTZ NOT NULL DEFAULT now(), msg_id TEXT UNIQUE);
CREATE INDEX IF NOT EXISTS ix_events ON events ("timestamp" DESC);
CREATE TABLE IF NOT EXISTS commands (
  id TEXT PRIMARY KEY, device_id TEXT NOT NULL REFERENCES devices(id), user_id INTEGER NOT NULL REFERENCES users(id),
  actuator TEXT NOT NULL, value TEXT NOT NULL, status TEXT NOT NULL, reason TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), acked_at TIMESTAMPTZ);
CREATE TABLE IF NOT EXISTS predictions (
  id BIGSERIAL PRIMARY KEY, device_id TEXT NOT NULL REFERENCES devices(id), model_version TEXT NOT NULL,
  value DOUBLE PRECISION NOT NULL, label INTEGER NOT NULL, horizon_min INTEGER NOT NULL,
  latency_ms DOUBLE PRECISION, missing_ratio DOUBLE PRECISION, "timestamp" TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS ix_pred ON predictions (device_id, "timestamp" DESC);

-- Extensions compatibles avec les bases existantes.
ALTER TABLE users ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE cards ADD COLUMN IF NOT EXISTS location TEXT NOT NULL DEFAULT 'Entrée';
CREATE TABLE IF NOT EXISTS user_features (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  feature TEXT NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (user_id, feature)
);
