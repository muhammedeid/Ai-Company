import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const schemaPath = new URL('./schema.sql', import.meta.url);

/** Apply schema version 1 atomically; safe to call repeatedly. */
export function migrate(db) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const version = db.prepare('PRAGMA user_version').get().user_version;
    if (version > 1) throw new Error(`Database schema version ${version} is newer than supported version 1`);
    if (version < 1) db.exec(readFileSync(fileURLToPath(schemaPath), 'utf8'));
    db.exec('COMMIT');
    return db;
  } catch (error) {
    try { db.exec('ROLLBACK'); } catch {}
    throw error;
  }
}

/** Open a synchronous SQLite store with foreign-key enforcement enabled. */
export function openStore(filename = ':memory:') {
  const db = new DatabaseSync(filename);
  db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  try {
    return migrate(db);
  } catch (error) {
    db.close();
    throw error;
  }
}
