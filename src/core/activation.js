import crypto from 'node:crypto';
import { sanitizeIdentifier } from '../db/database.js';

/**
 * Activation Log & Lifecycle Store (powers the Activation Error Viewer).
 */
export class ActivationLogService {
  constructor(db) {
    this.db = db;
  }

  createRunId() {
    return `ACT-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  }

  recordEntries(runId, objType, objName, messages) {
    const insert = this.db.prepare(
      `INSERT INTO _sys_activation_logs (run_id, obj_type, obj_name, severity, code, message, location)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    for (const m of messages) {
      insert.run(
        runId,
        objType,
        objName,
        m.severity || 'INFO',
        m.code || 'ACT000',
        m.message,
        m.location || ''
      );
    }
  }

  listLogs({ objType = null, objName = null, severity = null, limit = 200 } = {}) {
    const clauses = [];
    const params = [];
    if (objType) {
      clauses.push('obj_type = ?');
      params.push(objType.toUpperCase());
    }
    if (objName) {
      clauses.push('obj_name = ?');
      params.push(sanitizeIdentifier(objName));
    }
    if (severity) {
      clauses.push('severity = ?');
      params.push(severity.toUpperCase());
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    return this.db
      .prepare(
        `SELECT id, run_id AS runId, obj_type AS objType, obj_name AS objName,
                severity, code, message, location, created_at AS createdAt
         FROM _sys_activation_logs
         ${where}
         ORDER BY id DESC
         LIMIT ?`
      )
      .all(...params, limit);
  }

  clearLogs() {
    this.db.prepare(`DELETE FROM _sys_activation_logs`).run();
  }
}
