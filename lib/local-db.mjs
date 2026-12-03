import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

const key = Symbol.for('pars.local.database');
export function getSqlite() {
  if (globalThis[key]) return globalThis[key];
  const folder = path.resolve(process.env.PARS_DATA_DIR || path.join(process.cwd(), 'data'));
  mkdirSync(folder, { recursive: true });
  const db = new DatabaseSync(path.join(folder, 'pars.sqlite'));
  db.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=10000;');
  db.exec('CREATE TABLE IF NOT EXISTS local_migrations (tag TEXT PRIMARY KEY, checksum TEXT NOT NULL)');
  const migrationRoot = path.join(process.cwd(), 'drizzle');
  const journal = JSON.parse(readFileSync(path.join(migrationRoot, 'meta/_journal.json'), 'utf8'));
  db.exec('BEGIN IMMEDIATE');
  try {
    for (const migration of journal.entries) {
      const sql = readFileSync(path.join(migrationRoot, migration.tag + '.sql'), 'utf8');
      const checksum = createHash('sha256').update(sql).digest('hex');
      const applied = db.prepare('SELECT checksum FROM local_migrations WHERE tag=?').get(migration.tag);
      if (applied) { if (applied.checksum !== checksum) throw new Error('Uygulanmış veritabanı göçü değiştirilmiş: ' + migration.tag); continue; }
      db.exec(sql);
      db.prepare('INSERT INTO local_migrations(tag,checksum) VALUES (?,?)').run(migration.tag, checksum);
    }
    db.exec(`CREATE TABLE IF NOT EXISTS local_admin (id INTEGER PRIMARY KEY CHECK(id=1), username TEXT NOT NULL, salt TEXT NOT NULL, password_hash TEXT NOT NULL, failed_attempts INTEGER NOT NULL DEFAULT 0, locked_until INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS local_sessions (token_hash TEXT PRIMARY KEY, expires_at INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS local_sessions_expiry ON local_sessions(expires_at);`);
    db.exec('COMMIT');
  } catch (error) { db.exec('ROLLBACK'); db.close(); throw error; }
  globalThis[key] = db;
  return db;
}

// Preserve the original application's prepared-query and atomic-batch contract.
export function getLocalDb() {
  const db = getSqlite();
  function prepared(sql, values = []) {
    const execute = () => {
      const statement = db.prepare(sql);
      if (statement.columns().length) return { success: true, results: statement.all(...values), meta: { changes: 0 } };
      const result = statement.run(...values);
      return { success: true, results: [], meta: { changes: Number(result.changes), last_row_id: Number(result.lastInsertRowid) } };
    };
    return {
      bind(...args) { return prepared(sql, args); },
      async first(column) { const row = db.prepare(sql).get(...values); return row ? (column ? row[column] : row) : null; },
      async all() { return execute(); },
      async run() { return execute(); },
      execute,
    };
  }
  return {
    prepare: prepared,
    async batch(statements) {
      db.exec('BEGIN IMMEDIATE');
      try { const results = statements.map(statement => statement.execute()); db.exec('COMMIT'); return results; }
      catch (error) { db.exec('ROLLBACK'); throw error; }
    },
  };
}
