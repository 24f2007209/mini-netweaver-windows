import crypto from 'node:crypto';
import { sanitizeIdentifier } from '../db/database.js';

/**
 * SAP Enqueue / Dequeue Lock Manager (SM12 / ENQU).
 * Supports Exclusive (E), Shared (S), and Exclusive Non-Cumulative (X) lock modes.
 */
export class LockManager {
  constructor(db, repository) {
    this.db = db;
    this.repository = repository;
  }

  /**
   * Acquire a lock via a registered, active Lock Object (ENQU).
   */
  enqueue({ enquName, keyValues = {}, mode = null, owner = 'DEVELOPER' }) {
    const name = sanitizeIdentifier(enquName);
    const lockObj = this.repository.getObject('ENQU', name);
    if (!lockObj || lockObj.status !== 'ACTIVE') {
      return {
        ok: false,
        rc: 2,
        error: `Lock object ${name} does not exist or is not active`,
      };
    }

    const def = lockObj.activeDefinition;
    const tableName = sanitizeIdentifier(def.primaryTable);
    const lockMode = (mode || def.lockMode || 'E').toUpperCase();
    if (!['E', 'S', 'X'].includes(lockMode)) {
      return { ok: false, rc: 3, error: `Invalid lock mode: ${lockMode}` };
    }

    const lockKey = this._serializeKey(keyValues);
    const existing = this.db
      .prepare(`SELECT * FROM _sys_locks WHERE table_name = ?`)
      .all(tableName);

    for (const lock of existing) {
      if (!this._keysOverlap(lock.lock_key, lockKey)) continue;

      const sameOwner = lock.owner === owner;
      // Compatibility matrix:
      // S + S -> compatible
      // E + E (same owner) -> compatible (cumulative)
      // X + anything (even same owner) -> conflict
      // E + anything (different owner) -> conflict
      // S + E or S + X -> conflict
      if (lock.lock_mode === 'S' && lockMode === 'S') continue;
      if (lock.lock_mode === 'E' && lockMode === 'E' && sameOwner) continue;

      return {
        ok: false,
        rc: 1, // FOREIGN_LOCK
        error: `FOREIGN_LOCK: Table ${tableName} key ${lockKey} is locked by ${lock.owner} (mode ${lock.lock_mode})`,
        conflictingLock: this._hydrate(lock),
      };
    }

    const lockId = `LCK-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
    this.db
      .prepare(
        `INSERT INTO _sys_locks (lock_id, enqu_name, table_name, lock_key, lock_mode, owner)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(lockId, name, tableName, lockKey, lockMode, owner);

    return {
      ok: true,
      rc: 0,
      lock: this._hydrate(this.db.prepare(`SELECT * FROM _sys_locks WHERE lock_id = ?`).get(lockId)),
    };
  }

  /**
   * Release matching locks for an owner & lock object (or specific lockId).
   */
  dequeue({ enquName = null, keyValues = null, owner = null, lockId = null } = {}) {
    if (lockId) {
      const res = this.db.prepare(`DELETE FROM _sys_locks WHERE lock_id = ?`).run(lockId);
      return { ok: true, released: res.changes };
    }
    const clauses = [];
    const params = [];
    if (enquName) {
      clauses.push('enqu_name = ?');
      params.push(sanitizeIdentifier(enquName));
    }
    if (keyValues) {
      clauses.push('lock_key = ?');
      params.push(this._serializeKey(keyValues));
    }
    if (owner) {
      clauses.push('owner = ?');
      params.push(owner);
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const res = this.db.prepare(`DELETE FROM _sys_locks ${where}`).run(...params);
    return { ok: true, released: res.changes };
  }

  /**
   * Check whether a write to (tableName, keyValues) by `owner` is blocked by another owner's lock.
   */
  checkWriteConflict(tableName, keyValues, owner = 'DEVELOPER') {
    const tName = sanitizeIdentifier(tableName);
    const lockKey = this._serializeKey(keyValues);
    const locks = this.db.prepare(`SELECT * FROM _sys_locks WHERE table_name = ?`).all(tName);
    for (const lock of locks) {
      if (lock.owner === owner) continue;
      if (this._keysOverlap(lock.lock_key, lockKey)) {
        return {
          blocked: true,
          lock: this._hydrate(lock),
          message: `Record locked by ${lock.owner} via ${lock.enqu_name} (mode ${lock.lock_mode}, key ${lock.lock_key})`,
        };
      }
    }
    return { blocked: false };
  }

  listLocks(tableName = null) {
    if (tableName) {
      return this.db
        .prepare(`SELECT * FROM _sys_locks WHERE table_name = ? ORDER BY acquired_at DESC`)
        .all(sanitizeIdentifier(tableName))
        .map((r) => this._hydrate(r));
    }
    return this.db
      .prepare(`SELECT * FROM _sys_locks ORDER BY acquired_at DESC`)
      .all()
      .map((r) => this._hydrate(r));
  }

  _serializeKey(keyValues) {
    if (!keyValues || Object.keys(keyValues).length === 0) return '*';
    const sorted = Object.keys(keyValues)
      .sort()
      .map((k) => `${k.toUpperCase()}=${keyValues[k] ?? ''}`);
    return sorted.join('&');
  }

  _keysOverlap(k1, k2) {
    if (k1 === '*' || k2 === '*') return true;
    return k1 === k2;
  }

  _hydrate(row) {
    return {
      lockId: row.lock_id,
      enquName: row.enqu_name,
      tableName: row.table_name,
      lockKey: row.lock_key,
      lockMode: row.lock_mode,
      owner: row.owner,
      acquiredAt: row.acquired_at,
    };
  }
}
