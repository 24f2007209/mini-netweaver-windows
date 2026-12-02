import { physicalSqlName, sanitizeIdentifier } from '../db/database.js';

/**
 * ABAP Open SQL Executor.
 * Translates Open SQL (SELECT, INSERT, UPDATE, MODIFY, DELETE) against
 * active DDIC Transparent Tables (TABL) and CDS Views (DDLS, including parameterized views),
 * executing directly on real SQLite persistence with full DDIC/FK/Lock enforcement.
 */
export class OpenSqlExecutor {
  constructor({ db, repository, ddic, dataBrowser, cdsCompiler }) {
    this.db = db;
    this.repository = repository;
    this.ddic = ddic;
    this.dataBrowser = dataBrowser;
    this.cdsCompiler = cdsCompiler;
  }

  /**
   * Execute Open SQL SELECT.
   */
  executeSelect(stmt, resolveHostVar) {
    const start = Date.now();
    // Parse: SELECT [SINGLE] <cols> FROM <source>[(params)] [INTO TABLE @itab | INTO @wa] [WHERE ...] [ORDER BY ...] [UP TO n ROWS]
    const singleMatch = /^SELECT\s+SINGLE\s+/i.test(stmt);
    let body = stmt.replace(/^SELECT\s+(?:SINGLE\s+)?/i, '').trim();

    // Extract UP TO n ROWS
    let upToRows = singleMatch ? 1 : null;
    body = body.replace(/\bUP\s+TO\s+(\d+)\s+ROWS\b/i, (_, n) => {
      upToRows = Number(n);
      return '';
    });

    // Extract ORDER BY
    let orderByClause = '';
    const orderIdx = body.search(/\bORDER\s+BY\b/i);
    if (orderIdx !== -1) {
      orderByClause = body.slice(orderIdx).replace(/^ORDER\s+BY\s+/i, '').trim();
      body = body.slice(0, orderIdx).trim();
    }

    // Extract WHERE
    let whereClause = '';
    const whereIdx = body.search(/\bWHERE\b/i);
    if (whereIdx !== -1) {
      whereClause = body.slice(whereIdx).replace(/^WHERE\s+/i, '').trim();
      body = body.slice(0, whereIdx).trim();
    }

    // Extract INTO [CORRESPONDING FIELDS OF] [TABLE] @var
    let intoMode = 'TABLE';
    let intoVar = null;
    const intoMatch = body.match(/\bINTO\s+(?:CORRESPONDING\s+FIELDS\s+OF\s+)?(TABLE\s+)?@?([A-Za-z_][A-Za-z0-9_]*)/i);
    if (intoMatch) {
      intoMode = intoMatch[1] ? 'TABLE' : 'WORKAREA';
      intoVar = intoMatch[2].toUpperCase();
      body = body.replace(intoMatch[0], '').trim();
    }

    // Split <cols> FROM <source>[(params)]
    const fromMatch = body.match(/^([\s\S]+?)\s+FROM\s+([A-Za-z_][A-Za-z0-9_]*)(\s*\([^)]*\))?$/i);
    if (!fromMatch) {
      throw new Error(`Invalid Open SQL SELECT syntax: ${stmt}`);
    }

    const colSpec = fromMatch[1].trim();
    const sourceName = sanitizeIdentifier(fromMatch[2]);
    const paramText = fromMatch[3] ? fromMatch[3].trim().slice(1, -1).trim() : '';

    const sourceObj = this.repository.findByName(sourceName, ['TABL', 'DDLS']);
    if (!sourceObj || sourceObj.status !== 'ACTIVE') {
      throw new Error(`Open SQL error: ${sourceName} does not exist or is not ACTIVE`);
    }

    let baseSql;
    const boundParams = [];

    if (sourceObj.objType === 'DDLS') {
      const cdsParams = {};
      if (paramText) {
        for (const pair of paramText.split(',')) {
          const m = pair.trim().match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.+)$/);
          if (m) {
            cdsParams[m[1].trim()] = this._evalOperand(m[2].trim(), resolveHostVar);
          }
        }
      }
      const compiled = this.cdsCompiler.buildExecutableQuery(sourceName, cdsParams);
      baseSql = `(${compiled.sql}) AS _src`;
      boundParams.push(...compiled.params);
    } else {
      baseSql = `"${physicalSqlName(sourceName)}"`;
    }

    // Columns
    const selectColsSql =
      colSpec === '*'
        ? '*'
        : colSpec
            .split(/[,\s]+/)
            .filter(Boolean)
            .map((c) => `"${sanitizeIdentifier(c).toLowerCase()}"`)
            .join(', ');

    // WHERE translation (supports =, <>, !=, <, <=, >, >=, LIKE, AND, OR, host vars @lv_x)
    let whereSql = '';
    if (whereClause) {
      const translated = this._translateWhere(whereClause, resolveHostVar);
      whereSql = `WHERE ${translated.sql}`;
      boundParams.push(...translated.params);
    }

    let orderSql = '';
    if (orderByClause) {
      const parts = orderByClause.split(',').map((p) => {
        const toks = p.trim().split(/\s+/);
        const col = `"${sanitizeIdentifier(toks[0]).toLowerCase()}"`;
        const dir = toks[1] && toks[1].toUpperCase() === 'DESCENDING' ? 'DESC' : 'ASC';
        return `${col} ${dir}`;
      });
      orderSql = `ORDER BY ${parts.join(', ')}`;
    }

    const limitSql = upToRows !== null ? `LIMIT ${upToRows}` : '';
    const finalSql = `SELECT ${selectColsSql} FROM ${baseSql} ${whereSql} ${orderSql} ${limitSql}`.trim();

    const rawRows = this.db.prepare(finalSql).all(...boundParams);
    const rows = rawRows.map((r) => {
      const out = {};
      for (const [k, v] of Object.entries(r)) out[k.toUpperCase()] = v;
      return out;
    });

    return {
      rows,
      intoMode,
      intoVar,
      rowCount: rows.length,
      sySubrc: rows.length > 0 ? 0 : 4,
      trace: {
        kind: 'SELECT',
        source: `${sourceObj.objType}:${sourceName}`,
        sql: finalSql,
        params: boundParams,
        rowCount: rows.length,
        durationMs: Date.now() - start,
      },
    };
  }

  executeInsert(tableName, rowData, owner) {
    const start = Date.now();
    const inserted = this.dataBrowser.insertRow(tableName, rowData, { owner });
    return {
      sySubrc: 0,
      rowCount: 1,
      row: inserted,
      trace: {
        kind: 'INSERT',
        source: `TABL:${sanitizeIdentifier(tableName)}`,
        sql: `INSERT INTO "${physicalSqlName(tableName)}" (...)`,
        params: Object.values(inserted),
        rowCount: 1,
        durationMs: Date.now() - start,
      },
    };
  }

  executeUpdate(tableName, rowData, owner) {
    const start = Date.now();
    const clean = sanitizeIdentifier(tableName);
    const fields = this.ddic.resolveTableFields(clean);
    const keyValues = {};
    for (const f of fields) {
      if (f.isKey) keyValues[f.name] = rowData[f.name] ?? rowData[f.name.toLowerCase()];
    }
    const updated = this.dataBrowser.updateRow(clean, keyValues, rowData, { owner });
    return {
      sySubrc: 0,
      rowCount: 1,
      row: updated,
      trace: {
        kind: 'UPDATE',
        source: `TABL:${clean}`,
        sql: `UPDATE "${physicalSqlName(clean)}" SET ... WHERE PK`,
        params: Object.values(keyValues),
        rowCount: 1,
        durationMs: Date.now() - start,
      },
    };
  }

  executeModify(tableName, rowData, owner) {
    try {
      return this.executeUpdate(tableName, rowData, owner);
    } catch (err) {
      if (String(err.message).includes('Record not found')) {
        return this.executeInsert(tableName, rowData, owner);
      }
      throw err;
    }
  }

  executeDelete(tableName, whereClause, resolveHostVar, owner) {
    const start = Date.now();
    const clean = sanitizeIdentifier(tableName);
    const fields = this.ddic.resolveTableFields(clean);
    const keyFields = fields.filter((f) => f.isKey);

    // Find matching rows first so we delete through DataBrowserService (enforcing locks & FKs)
    const translated = whereClause ? this._translateWhere(whereClause, resolveHostVar) : { sql: '1=1', params: [] };
    const sqlTable = physicalSqlName(clean);
    const matching = this.db
      .prepare(`SELECT * FROM "${sqlTable}" WHERE ${translated.sql}`)
      .all(...translated.params);

    let deleted = 0;
    for (const row of matching) {
      const keyValues = {};
      for (const kf of keyFields) {
        keyValues[kf.name] = row[kf.name.toLowerCase()];
      }
      const res = this.dataBrowser.deleteRow(clean, keyValues, { owner });
      deleted += res.deleted;
    }

    return {
      sySubrc: deleted > 0 ? 0 : 4,
      rowCount: deleted,
      trace: {
        kind: 'DELETE',
        source: `TABL:${clean}`,
        sql: `DELETE FROM "${sqlTable}" WHERE ${translated.sql}`,
        params: translated.params,
        rowCount: deleted,
        durationMs: Date.now() - start,
      },
    };
  }

  _translateWhere(whereClause, resolveHostVar) {
    const params = [];
    // Split on AND / OR preserving operators
    const tokens = whereClause.split(/(\bAND\b|\bOR\b)/i);
    const sqlParts = [];

    for (const part of tokens) {
      const trimmed = part.trim();
      if (!trimmed) continue;
      if (/^(AND|OR)$/i.test(trimmed)) {
        sqlParts.push(trimmed.toUpperCase());
        continue;
      }
      const m = trimmed.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*(=|<>|!=|<=|>=|<|>|\bLIKE\b|\bEQ\b|\bNE\b|\bGT\b|\bLT\b|\bGE\b|\bLE\b)\s*(.+)$/i);
      if (!m) {
        throw new Error(`Unsupported WHERE condition: "${trimmed}"`);
      }
      const col = `"${sanitizeIdentifier(m[1]).toLowerCase()}"`;
      const opMap = { EQ: '=', NE: '<>', GT: '>', LT: '<', GE: '>=', LE: '<=', '!=': '<>' };
      const rawOp = m[2].toUpperCase();
      const op = opMap[rawOp] || rawOp;
      const val = this._evalOperand(m[3].trim(), resolveHostVar);
      params.push(val);
      sqlParts.push(`${col} ${op} ?`);
    }

    return { sql: sqlParts.join(' '), params };
  }

  _evalOperand(raw, resolveHostVar) {
    if ((raw.startsWith("'") && raw.endsWith("'")) || (raw.startsWith('"') && raw.endsWith('"'))) {
      return raw.slice(1, -1);
    }
    if (/^-?\d+(\.\d+)?$/.test(raw)) {
      return Number(raw);
    }
    const varName = raw.startsWith('@') ? raw.slice(1) : raw;
    return resolveHostVar(varName);
  }
}
