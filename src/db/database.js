import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Real SQLite database wrapper for Mini-NetWeaver.
 * Stores BOTH system repository metadata AND physical transparent tables / compiled CDS views.
 */
export class NetWeaverDB {
  constructor(dbPath = path.resolve(process.cwd(), 'data', 'mini-netweaver.db')) {
    this.dbPath = dbPath;
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.initSystemTables();
  }

  initSystemTables() {
    this.db.exec(`
      -- TADIR-like Object Repository Catalog
      CREATE TABLE IF NOT EXISTS _sys_objects (
        obj_type TEXT NOT NULL,          -- DOMA, DTEL, STRU, TTYP, TABL, SHLP, ENQU, DDLS, DDLX, PROG
        obj_name TEXT NOT NULL,          -- Uppercase SAP-style name (e.g. ZDEMO_MATNR)
        package_name TEXT NOT NULL DEFAULT '$TMP',
        description TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'INACTIVE', -- INACTIVE, ACTIVE, MODIFIED, ERROR
        version INTEGER NOT NULL DEFAULT 1,
        definition_json TEXT NOT NULL,   -- Working (inactive/latest) definition or source
        active_json TEXT,                -- Last successfully activated definition
        compiled_sql TEXT,               -- Generated DDL or CDS SQL view definition
        created_by TEXT NOT NULL DEFAULT 'DEVELOPER',
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        activated_at TEXT,
        PRIMARY KEY (obj_type, obj_name)
      );

      -- Object Dependencies (Where-Used / Upstream-Downstream)
      CREATE TABLE IF NOT EXISTS _sys_dependencies (
        source_type TEXT NOT NULL,
        source_name TEXT NOT NULL,
        target_type TEXT NOT NULL,
        target_name TEXT NOT NULL,
        relation TEXT NOT NULL DEFAULT 'REFERENCES', -- REFERENCES, INCLUDES, FOREIGN_KEY, EXTENDS, QUERIES, LOCKS
        PRIMARY KEY (source_type, source_name, target_type, target_name, relation)
      );

      -- Activation Log Runs & Diagnostics (Activation Error Viewer)
      CREATE TABLE IF NOT EXISTS _sys_activation_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        run_id TEXT NOT NULL,
        obj_type TEXT NOT NULL,
        obj_name TEXT NOT NULL,
        severity TEXT NOT NULL,          -- INFO, WARNING, ERROR
        code TEXT NOT NULL,
        message TEXT NOT NULL,
        location TEXT DEFAULT '',        -- e.g. "Line 4, Col 12" or "Field MATNR"
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      -- Live Enqueue Lock Table (SM12 / Lock Objects)
      CREATE TABLE IF NOT EXISTS _sys_locks (
        lock_id TEXT PRIMARY KEY,
        enqu_name TEXT NOT NULL,
        table_name TEXT NOT NULL,
        lock_key TEXT NOT NULL,          -- Serialized primary key values or '*'
        lock_mode TEXT NOT NULL,         -- E (Exclusive), S (Shared), X (Exclusive non-cumulative)
        owner TEXT NOT NULL,             -- User/session/program ID
        acquired_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      -- Physical Table Registry (tracks generated SQLite tables & schema hash)
      CREATE TABLE IF NOT EXISTS _sys_physical_tables (
        table_name TEXT PRIMARY KEY,
        sql_table_name TEXT NOT NULL UNIQUE,
        schema_json TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE INDEX IF NOT EXISTS idx_dep_target ON _sys_dependencies(target_type, target_name);
      CREATE INDEX IF NOT EXISTS idx_dep_source ON _sys_dependencies(source_type, source_name);
      CREATE INDEX IF NOT EXISTS idx_act_obj ON _sys_activation_logs(obj_type, obj_name);
      CREATE INDEX IF NOT EXISTS idx_locks_table ON _sys_locks(table_name, lock_key);
    `);
  }

  prepare(sql) {
    return this.db.prepare(sql);
  }

  exec(sql) {
    return this.db.exec(sql);
  }

  transaction(fn) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (err) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // ignore rollback error if already rolled back
      }
      throw err;
    }
  }

  physicalTableExists(sqlName) {
    const row = this.prepare(
      `SELECT name FROM sqlite_master WHERE type IN ('table', 'view') AND lower(name) = lower(?)`
    ).get(sqlName);
    return Boolean(row);
  }

  listPhysicalTables() {
    return this.prepare(
      `SELECT type, name, sql FROM sqlite_master WHERE name NOT LIKE '_sys_%' AND name NOT LIKE 'sqlite_%' ORDER BY type, name`
    ).all();
  }

  close() {
    this.db.close();
  }
}

export function sanitizeIdentifier(name) {
  if (!name || typeof name !== 'string') {
    throw new Error('Identifier must be a non-empty string');
  }
  const clean = name.trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9_]{0,62}$/.test(clean)) {
    throw new Error(`Invalid SAP identifier "${name}". Must start with a letter and contain only A-Z, 0-9, _.`);
  }
  return clean;
}

export function physicalSqlName(sapName) {
  return `sap_${sanitizeIdentifier(sapName).toLowerCase()}`;
}
