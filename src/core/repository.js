import { sanitizeIdentifier } from '../db/database.js';

export const OBJECT_TYPES = [
  'DOMA', // Domain
  'DTEL', // Data Element
  'STRU', // Structure
  'TTYP', // Table Type
  'TABL', // Transparent Database Table
  'SHLP', // Search Help
  'ENQU', // Lock Object
  'DDLS', // CDS View Entity / Projection View
  'DDLX', // CDS Metadata Extension
  'PROG', // ABAP Program
];

export class ObjectRepository {
  constructor(db) {
    this.db = db;
  }

  validateType(objType) {
    const upper = String(objType || '').toUpperCase();
    if (!OBJECT_TYPES.includes(upper)) {
      throw new Error(`Unsupported repository object type: ${objType}`);
    }
    return upper;
  }

  getObject(objType, objName) {
    const type = this.validateType(objType);
    const name = sanitizeIdentifier(objName);
    const row = this.db
      .prepare(`SELECT * FROM _sys_objects WHERE obj_type = ? AND obj_name = ?`)
      .get(type, name);
    return row ? this._hydrate(row) : null;
  }

  findByName(objName, preferredTypes = null) {
    const name = sanitizeIdentifier(objName);
    const rows = this.db
      .prepare(`SELECT * FROM _sys_objects WHERE obj_name = ?`)
      .all(name)
      .map((r) => this._hydrate(r));
    if (preferredTypes && preferredTypes.length > 0) {
      for (const t of preferredTypes) {
        const match = rows.find((r) => r.objType === t);
        if (match) return match;
      }
    }
    return rows[0] || null;
  }

  listObjects({ objType = null, search = null, status = null } = {}) {
    const clauses = [];
    const params = [];
    if (objType) {
      clauses.push('obj_type = ?');
      params.push(this.validateType(objType));
    }
    if (status) {
      clauses.push('status = ?');
      params.push(status.toUpperCase());
    }
    if (search) {
      clauses.push('(obj_name LIKE ? OR description LIKE ?)');
      const pat = `%${search.toUpperCase()}%`;
      params.push(pat, `%${search}%`);
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = this.db
      .prepare(`SELECT * FROM _sys_objects ${where} ORDER BY obj_type, obj_name`)
      .all(...params);
    return rows.map((r) => this._hydrate(r));
  }

  saveObject({ objType, objName, packageName = '$TMP', description = '', definition, createdBy = 'DEVELOPER' }) {
    const type = this.validateType(objType);
    const name = sanitizeIdentifier(objName);
    const existing = this.getObject(type, name);
    const defJson = JSON.stringify(definition);

    if (!existing) {
      this.db
        .prepare(
          `INSERT INTO _sys_objects
            (obj_type, obj_name, package_name, description, status, version, definition_json, created_by)
           VALUES (?, ?, ?, ?, 'INACTIVE', 1, ?, ?)`
        )
        .run(type, name, packageName, description, defJson, createdBy);
    } else {
      const nextStatus = existing.activeDefinition ? 'MODIFIED' : 'INACTIVE';
      this.db
        .prepare(
          `UPDATE _sys_objects
           SET package_name = ?, description = ?, status = ?, version = version + 1,
               definition_json = ?, updated_at = datetime('now')
           WHERE obj_type = ? AND obj_name = ?`
        )
        .run(packageName || existing.packageName, description ?? existing.description, nextStatus, defJson, type, name);
    }

    return this.getObject(type, name);
  }

  markActivated(objType, objName, { activeDefinition, compiledSql = null }) {
    const type = this.validateType(objType);
    const name = sanitizeIdentifier(objName);
    this.db
      .prepare(
        `UPDATE _sys_objects
         SET status = 'ACTIVE',
             active_json = ?,
             compiled_sql = ?,
             activated_at = datetime('now'),
             updated_at = datetime('now')
         WHERE obj_type = ? AND obj_name = ?`
      )
      .run(JSON.stringify(activeDefinition), compiledSql, type, name);
    return this.getObject(type, name);
  }

  markError(objType, objName) {
    const type = this.validateType(objType);
    const name = sanitizeIdentifier(objName);
    this.db
      .prepare(
        `UPDATE _sys_objects
         SET status = 'ERROR', updated_at = datetime('now')
         WHERE obj_type = ? AND obj_name = ?`
      )
      .run(type, name);
    return this.getObject(type, name);
  }

  deleteObject(objType, objName) {
    const type = this.validateType(objType);
    const name = sanitizeIdentifier(objName);
    this.db.prepare(`DELETE FROM _sys_objects WHERE obj_type = ? AND obj_name = ?`).run(type, name);
    this.db
      .prepare(`DELETE FROM _sys_dependencies WHERE (source_type = ? AND source_name = ?) OR (target_type = ? AND target_name = ?)`)
      .run(type, name, type, name);
  }

  _hydrate(row) {
    return {
      objType: row.obj_type,
      objName: row.obj_name,
      packageName: row.package_name,
      description: row.description,
      status: row.status,
      version: row.version,
      definition: JSON.parse(row.definition_json),
      activeDefinition: row.active_json ? JSON.parse(row.active_json) : null,
      compiledSql: row.compiled_sql || null,
      createdBy: row.created_by,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      activatedAt: row.activated_at,
    };
  }
}
