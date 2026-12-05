import { DatabaseSync } from 'node:sqlite';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS parents (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  pin_hash TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS devices (
  id INTEGER PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL CHECK (role IN ('parent', 'child')),
  parent_id INTEGER REFERENCES parents(id),
  name TEXT NOT NULL,
  created_at TEXT NOT NULL,
  last_seen TEXT,
  pin_fails INTEGER NOT NULL DEFAULT 0,
  pin_total_fails INTEGER NOT NULL DEFAULT 0,
  pin_lock_until TEXT,
  pin_blocked INTEGER NOT NULL DEFAULT 0,
  push_sub TEXT,
  revoked_at TEXT
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  device_id INTEGER NOT NULL REFERENCES devices(id),
  parent_id INTEGER NOT NULL REFERENCES parents(id),
  expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS pairing_codes (
  code_hash TEXT PRIMARY KEY,
  role TEXT NOT NULL,
  parent_id INTEGER,
  parent_name TEXT,
  device_name TEXT,
  created_by INTEGER,
  expires_at TEXT NOT NULL,
  used_at TEXT
);
CREATE TABLE IF NOT EXISTS allowance_history (
  effective_day TEXT PRIMARY KEY,
  amount INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS tx (
  id INTEGER PRIMARY KEY,
  at TEXT NOT NULL,
  day TEXT NOT NULL,
  kind TEXT NOT NULL,
  label TEXT NOT NULL,
  word_id TEXT,
  amount INTEGER NOT NULL,
  base_amount INTEGER,
  actor TEXT NOT NULL,
  parent_id INTEGER,
  undone_at TEXT,
  objection_status TEXT,
  objection_reason TEXT,
  objection_at TEXT,
  resolved_at TEXT,
  resolved_by INTEGER,
  uniq TEXT UNIQUE
);
CREATE INDEX IF NOT EXISTS tx_day ON tx(day);
CREATE INDEX IF NOT EXISTS tx_at ON tx(at);
CREATE TABLE IF NOT EXISTS days (
  day TEXT PRIMARY KEY,
  clean INTEGER NOT NULL,
  streak INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS goals (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  price INTEGER NOT NULL,
  photo TEXT,
  created_at TEXT NOT NULL,
  celebrated INTEGER NOT NULL DEFAULT 0,
  reached_notified INTEGER NOT NULL DEFAULT 0,
  purchased_at TEXT,
  purchased_by INTEGER
);
`;

export function openDb(file) {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000;');
  db.exec(SCHEMA);
  return db;
}

const depth = new WeakMap();

/** fn'i tek bir veritabanı işlemi içinde çalıştırır (iç içe çağrılar dıştaki işleme katılır) */
export function transaction(db, fn) {
  if (depth.get(db)) return fn();
  depth.set(db, 1);
  db.exec('BEGIN IMMEDIATE');
  try {
    const out = fn();
    db.exec('COMMIT');
    return out;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  } finally {
    depth.set(db, 0);
  }
}
