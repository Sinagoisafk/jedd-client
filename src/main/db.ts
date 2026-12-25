import Database from 'better-sqlite3'
import type { Database as Db } from 'better-sqlite3'

let db: Db | null = null

export function initDb(dbPath: string): Db {
  if (db) return db
  db = new Database(dbPath)
  db.pragma('journal_mode = WAL')
  db.exec(`
    CREATE TABLE IF NOT EXISTS accounts (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      uuid TEXT NOT NULL,
      xuid TEXT NOT NULL DEFAULT '',
      access_token BLOB,
      refresh_token BLOB,
      expires_at INTEGER NOT NULL DEFAULT 0,
      encrypted INTEGER NOT NULL DEFAULT 0,
      type TEXT NOT NULL DEFAULT 'msa',
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS profiles (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      version_id TEXT NOT NULL,
      game_dir TEXT NOT NULL DEFAULT '',
      java_path TEXT NOT NULL DEFAULT '',
      jvm_args TEXT NOT NULL DEFAULT '',
      min_ram INTEGER NOT NULL DEFAULT 1024,
      max_ram INTEGER NOT NULL DEFAULT 4096,
      created_at INTEGER NOT NULL,
      last_played INTEGER
    );
    CREATE TABLE IF NOT EXISTS installed_versions (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      release_time TEXT NOT NULL,
      installed_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `)

  // Migration for databases created before offline accounts existed.
  const accountColumns = db.prepare('PRAGMA table_info(accounts)').all() as { name: string }[]
  if (!accountColumns.some((c) => c.name === 'type')) {
    db.exec("ALTER TABLE accounts ADD COLUMN type TEXT NOT NULL DEFAULT 'msa'")
  }

  return db
}

export function getDb(): Db {
  if (!db) throw new Error('Database not initialized')
  return db
}

export function closeDb(): void {
  if (db) {
    db.close()
    db = null
  }
}
