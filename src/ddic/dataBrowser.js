import { physicalSqlName, sanitizeIdentifier } from '../db/database.js';
import { validateAndCoerceValue } from './types.js';

/**
 * SE16 Data Browser & Real Persistence CRUD Service.
 * Operates exclusively on real SQLite transparent tables and compiled CDS views.
 */
export class DataBrowserService {
  constructor({ db, repository, ddic, locks, cdsCompiler = null }) {
    this.db = db;
    this.repository = repository;
    this.ddic = ddic;
    this.locks = locks;
    this.cdsCompiler = cdsCompiler;
  }

  setCdsCompiler(cdsCompiler) {
    this.cdsCompiler = cdsCompiler;
  }

  /**
   * Browse rows from any active Transparent Table (TABL) or CDS View (DDLS).
   */
  browse(objectName, { filters = {}, orderBy = null, orderDir = 'ASC', limit = 200, offset = 0, parameters = {} } = {}) {
    const cleanName = sanitizeIdentifier(objectName);
    const obj = this.repository.findByName(cleanName, ['TABL', 'DDLS']);
    if (!obj || obj.status !== 'ACTIVE') {
      throw new Error(`Object ${cleanName} does not exist or is not ACTIVE`);
    }

    if (obj.objType === 'DDLS') {
      return this._browseCds(obj, { filters, orderBy, orderDir, limit, offset, parameters });
    }

    const sqlTable = physicalSqlName(cleanName);
    const fields = this.ddic.resolveTableFields(cleanName);
    const fieldMap = new Map(fields.map((f) => [f.name, f]));

    const whereClauses = [];
    const params = [];

    for (const [k, v] of Object.entries(filters || {})) {
      if (v === '' || v === null || v === undefined) continue;
      const fname = sanitizeIdentifier(k);
      if (!fieldMap.has(fname)) continue;
      const col = `"${fname.toLowerCase()}"`;
      if (typeof v === 'string' && v.includes('*')) {
        whereClauses.push(`${col} LIKE ?`);
        params.push(v.replace(/\*/g, '%'));
      } else {
        whereClauses.push(`${col} = ?`);
        params.push(v);
      }
    }

    const whereSql = whereClauses.length ? `WHERE ${whereClauses.join(' AND ')}` : '';
    let orderSql = '';
    if (orderBy && fieldMap.has(sanitizeIdentifier(orderBy))) {
      const dir = String(orderDir).toUpperCase() === 'DESC' ? 'DESC' : 'ASC';
      orderSql = `ORDER BY "${sanitizeIdentifier(orderBy).toLowerCase()}" ${dir}`;
    }

    const sql = `SELECT * FROM "${sqlTable}" ${whereSql} ${orderSql} LIMIT ? OFFSET ?`;
    const rawRows = this.db.prepare(sql).all(...params, Number(limit), Number(offset));
    const countRow = this.db.prepare(`SELECT COUNT(*) AS cnt FROM "${sqlTable}" ${whereSql}`).get(...params);

    const rows = rawRows.map((r) => this._uppercaseRowKeys(r));
    return {
      objType: 'TABL',
      objName: cleanName,
      sqlTable,
      sql,
      totalCount: countRow.cnt,
      fields,
      foreignKeys: obj.activeDefinition.foreignKeys || [],
      rows,
    };
  }

  _browseCds(cdsObj, { filters = {}, orderBy = null, orderDir = 'ASC', limit = 200, offset = 0, parameters = {} } = {}) {
    if (!this.cdsCompiler) {
      throw new Error('CDS compiler is not attached to DataBrowserService');
    }
    const { sql: baseSql, params: baseParams, columns, metadata } = this.cdsCompiler.buildExecutableQuery(
      cdsObj.objName,
      parameters
    );

    const colNames = new Set(columns.map((c) => c.name.toUpperCase()));
    const whereClauses = [];
    const params = [...baseParams];

    for (const [k, v] of Object.entries(filters || {})) {
      if (v === '' || v === null || v === undefined) continue;
      const fname = sanitizeIdentifier(k);
      if (!colNames.has(fname)) continue;
      const col = `"${fname.toLowerCase()}"`;
      if (typeof v === 'string' && v.includes('*')) {
        whereClauses.push(`${col} LIKE ?`);
        params.push(v.replace(/\*/g, '%'));
      } else {
        whereClauses.push(`${col} = ?`);
        params.push(v);
      }
    }

    const whereSql = whereClauses.length ? `WHERE ${whereClauses.join(' AND ')}` : '';
    let orderSql = '';
    if (orderBy && colNames.has(sanitizeIdentifier(orderBy))) {
      const dir = String(orderDir).toUpperCase() === 'DESC' ? 'DESC' : 'ASC';
      orderSql = `ORDER BY "${sanitizeIdentifier(orderBy).toLowerCase()}" ${dir}`;
    }

    const wrappedSql = `SELECT * FROM (${baseSql}) AS _cds_q ${whereSql} ${orderSql} LIMIT ? OFFSET ?`;
    const countSql = `SELECT COUNT(*) AS cnt FROM (${baseSql}) AS _cds_q ${whereSql}`;

    const rawRows = this.db.prepare(wrappedSql).all(...params, Number(limit), Number(offset));
    const countRow = this.db.prepare(countSql).get(...params);

    return {
      objType: 'DDLS',
      objName: cdsObj.objName,
      sql: wrappedSql,
      totalCount: countRow.cnt,
      fields: columns,
      parameters: cdsObj.activeDefinition?.ast?.parameters || [],
      metadata,
      rows: rawRows.map((r) => this._uppercaseRowKeys(r)),
    };
  }

  /**
   * Insert a new row into a physical Transparent Table with full DDIC, value-range, FK, and Lock validation.
   */
  insertRow(tableName, rowData, { owner = 'DEVELOPER' } = {}) {
    const cleanName = sanitizeIdentifier(tableName);
    const obj = this.repository.getObject('TABL', cleanName);
    if (!obj || obj.status !== 'ACTIVE') {
      throw new Error(`Table ${cleanName} does not exist or is not ACTIVE`);
    }

    const fields = this.ddic.resolveTableFields(cleanName);
    const validated = {};
    const keyValues = {};

    for (const f of fields) {
      const rawVal = rowData[f.name] ?? rowData[f.name.toLowerCase()];
      const res = validateAndCoerceValue(rawVal, f);
      if (!res.ok) throw new Error(res.error);
      validated[f.name] = res.value;
      if (f.isKey) keyValues[f.name] = res.value;
    }

    const lockCheck = this.locks.checkWriteConflict(cleanName, keyValues, owner);
    if (lockCheck.blocked) throw new Error(lockCheck.message);

    this._validateForeignKeys(cleanName, obj.activeDefinition.foreignKeys || [], validated);

    const sqlTable = physicalSqlName(cleanName);
    const cols = fields.map((f) => `"${f.name.toLowerCase()}"`).join(', ');
    const placeholders = fields.map(() => '?').join(', ');
    const values = fields.map((f) => validated[f.name]);

    try {
      this.db.prepare(`INSERT INTO "${sqlTable}" (${cols}) VALUES (${placeholders})`).run(...values);
    } catch (err) {
      if (String(err.message).includes('UNIQUE') || String(err.message).includes('PRIMARY KEY')) {
        throw new Error(`Duplicate primary key in ${cleanName}: ${JSON.stringify(keyValues)}`);
      }
      throw new Error(`Database insert failed on ${cleanName}: ${err.message}`);
    }

    return validated;
  }

  /**
   * Update an existing row by primary key (supports composite keys).
   */
  updateRow(tableName, keyValues, changes, { owner = 'DEVELOPER' } = {}) {
    const cleanName = sanitizeIdentifier(tableName);
    const obj = this.repository.getObject('TABL', cleanName);
    if (!obj || obj.status !== 'ACTIVE') {
      throw new Error(`Table ${cleanName} does not exist or is not ACTIVE`);
    }

    const fields = this.ddic.resolveTableFields(cleanName);
    const keyFields = fields.filter((f) => f.isKey);
    const normalizedKeys = {};
    for (const kf of keyFields) {
      const val = keyValues[kf.name] ?? keyValues[kf.name.toLowerCase()];
      if (val === undefined || val === null || val === '') {
        throw new Error(`Missing primary key field ${kf.name}`);
      }
      normalizedKeys[kf.name] = val;
    }

    const lockCheck = this.locks.checkWriteConflict(cleanName, normalizedKeys, owner);
    if (lockCheck.blocked) throw new Error(lockCheck.message);

    const sqlTable = physicalSqlName(cleanName);
    const whereClause = keyFields.map((kf) => `"${kf.name.toLowerCase()}" = ?`).join(' AND ');
    const keyParams = keyFields.map((kf) => normalizedKeys[kf.name]);

    const existing = this.db.prepare(`SELECT * FROM "${sqlTable}" WHERE ${whereClause}`).get(...keyParams);
    if (!existing) {
      throw new Error(`Record not found in ${cleanName} for key ${JSON.stringify(normalizedKeys)}`);
    }

    const merged = this._uppercaseRowKeys(existing);
    const updateCols = [];
    const updateVals = [];

    for (const f of fields) {
      if (f.isKey) continue;
      if (changes[f.name] === undefined && changes[f.name.toLowerCase()] === undefined) continue;
      const rawVal = changes[f.name] !== undefined ? changes[f.name] : changes[f.name.toLowerCase()];
      const res = validateAndCoerceValue(rawVal, f);
      if (!res.ok) throw new Error(res.error);
      merged[f.name] = res.value;
      updateCols.push(`"${f.name.toLowerCase()}" = ?`);
      updateVals.push(res.value);
    }

    if (updateCols.length === 0) return merged;

    this._validateForeignKeys(cleanName, obj.activeDefinition.foreignKeys || [], merged);

    this.db
      .prepare(`UPDATE "${sqlTable}" SET ${updateCols.join(', ')} WHERE ${whereClause}`)
      .run(...updateVals, ...keyParams);

    return merged;
  }

  /**
   * Delete a row by primary key (enforces locks and SQLite RESTRICT foreign keys).
   */
  deleteRow(tableName, keyValues, { owner = 'DEVELOPER' } = {}) {
    const cleanName = sanitizeIdentifier(tableName);
    const obj = this.repository.getObject('TABL', cleanName);
    if (!obj || obj.status !== 'ACTIVE') {
      throw new Error(`Table ${cleanName} does not exist or is not ACTIVE`);
    }

    const fields = this.ddic.resolveTableFields(cleanName);
    const keyFields = fields.filter((f) => f.isKey);
    const normalizedKeys = {};
    for (const kf of keyFields) {
      const val = keyValues[kf.name] ?? keyValues[kf.name.toLowerCase()];
      if (val === undefined || val === null || val === '') {
        throw new Error(`Missing primary key field ${kf.name}`);
      }
      normalizedKeys[kf.name] = val;
    }

    const lockCheck = this.locks.checkWriteConflict(cleanName, normalizedKeys, owner);
    if (lockCheck.blocked) throw new Error(lockCheck.message);

    const sqlTable = physicalSqlName(cleanName);
    const whereClause = keyFields.map((kf) => `"${kf.name.toLowerCase()}" = ?`).join(' AND ');
    const keyParams = keyFields.map((kf) => normalizedKeys[kf.name]);

    try {
      const res = this.db.prepare(`DELETE FROM "${sqlTable}" WHERE ${whereClause}`).run(...keyParams);
      return { deleted: res.changes };
    } catch (err) {
      if (String(err.message).includes('FOREIGN KEY')) {
        throw new Error(`Cannot delete record from ${cleanName}: referenced by dependent foreign key records`);
      }
      throw err;
    }
  }

  /**
   * Execute a Search Help (SHLP) live against its selection method physical table or CDS view.
   */
  executeSearchHelp(shlpName, filters = {}) {
    const clean = sanitizeIdentifier(shlpName);
    const shlp = this.repository.getObject('SHLP', clean);
    if (!shlp || shlp.status !== 'ACTIVE') {
      throw new Error(`Search help ${clean} does not exist or is not ACTIVE`);
    }
    const def = shlp.activeDefinition;
    const result = this.browse(def.selectionMethod, { filters, limit: 100 });
    const paramFields = def.parameters.map((p) => p.field);
    const projectedRows = result.rows.map((r) => {
      const out = {};
      for (const pf of paramFields) out[pf] = r[pf];
      return out;
    });
    return {
      shlpName: clean,
      selectionMethod: def.selectionMethod,
      parameters: def.parameters,
      rows: projectedRows,
    };
  }

  _validateForeignKeys(tableName, foreignKeys, row) {
    for (const fk of foreignKeys) {
      const mappings = fk.mappings || [];
      if (mappings.length === 0) continue;
      // If all FK source values are null, allow (optional FK)
      const allNull = mappings.every((m) => row[m.field] === null || row[m.field] === undefined);
      if (allNull) continue;

      const checkSqlTable = physicalSqlName(fk.checkTable);
      const where = mappings.map((m) => `"${m.checkField.toLowerCase()}" = ?`).join(' AND ');
      const vals = mappings.map((m) => row[m.field]);
      const match = this.db.prepare(`SELECT 1 FROM "${checkSqlTable}" WHERE ${where} LIMIT 1`).get(...vals);
      if (!match) {
        const desc = mappings.map((m) => `${m.field}=${row[m.field]}`).join(', ');
        throw new Error(
          `Foreign key violation on ${tableName}: (${desc}) does not exist in check table ${fk.checkTable}`
        );
      }
    }
  }

  _uppercaseRowKeys(row) {
    const out = {};
    for (const [k, v] of Object.entries(row)) {
      out[k.toUpperCase()] = v;
    }
    return out;
  }
}
