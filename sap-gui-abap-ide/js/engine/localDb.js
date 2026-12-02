/**
 * Local Learning Database & Open SQL Executor.
 * Clearly separated from SAP's production DB layer — runs locally in-memory
 * (with optional persistence callback to local SQLite server).
 *
 * Supports:
 * - SELECT, SELECT SINGLE, FROM, INNER JOIN, LEFT OUTER JOIN
 * - WHERE (=, <>, <, <=, >, >=, LIKE, AND, OR), GROUP BY, HAVING, ORDER BY, UP TO n ROWS
 * - Aggregates: COUNT(*), COUNT(col), SUM(col), AVG(col), MIN(col), MAX(col)
 * - INTO @wa, INTO TABLE @itab, APPENDING TABLE @itab
 * - INSERT, UPDATE (FROM wa or SET col = val WHERE ...), MODIFY, DELETE
 */

export const DEFAULT_LOCAL_TABLES = {
  SCARR: {
    description: 'Local Learning Table: Airlines (SCARR)',
    columns: [
      { name: 'CARRID', type: 'C', length: 3, key: true },
      { name: 'CARRNAME', type: 'STRING', length: 30, key: false },
      { name: 'CURRCODE', type: 'C', length: 5, key: false },
    ],
    rows: [
      { CARRID: 'LH', CARRNAME: 'Lufthansa', CURRCODE: 'EUR' },
      { CARRID: 'AA', CARRNAME: 'American Airlines', CURRCODE: 'USD' },
      { CARRID: 'SQ', CARRNAME: 'Singapore Airlines', CURRCODE: 'SGD' },
      { CARRID: 'BA', CARRNAME: 'British Airways', CURRCODE: 'GBP' },
    ],
  },
  SFLIGHT: {
    description: 'Local Learning Table: Flight Schedule (SFLIGHT)',
    columns: [
      { name: 'CARRID', type: 'C', length: 3, key: true },
      { name: 'CONNID', type: 'N', length: 4, key: true },
      { name: 'FLDATE', type: 'D', length: 8, key: true },
      { name: 'PRICE', type: 'P', length: 10, key: false },
      { name: 'CURRENCY', type: 'C', length: 5, key: false },
      { name: 'SEATSMAX', type: 'I', length: 4, key: false },
      { name: 'SEATSOCC', type: 'I', length: 4, key: false },
    ],
    rows: [
      { CARRID: 'LH', CONNID: '0400', FLDATE: '20261210', PRICE: 650.0, CURRENCY: 'EUR', SEATSMAX: 330, SEATSOCC: 280 },
      { CARRID: 'LH', CONNID: '0402', FLDATE: '20261212', PRICE: 720.5, CURRENCY: 'EUR', SEATSMAX: 330, SEATSOCC: 310 },
      { CARRID: 'AA', CONNID: '0017', FLDATE: '20261211', PRICE: 540.0, CURRENCY: 'USD', SEATSMAX: 260, SEATSOCC: 215 },
      { CARRID: 'AA', CONNID: '0064', FLDATE: '20261215', PRICE: 495.0, CURRENCY: 'USD', SEATSMAX: 260, SEATSOCC: 190 },
      { CARRID: 'SQ', CONNID: '0026', FLDATE: '20261218', PRICE: 890.0, CURRENCY: 'SGD', SEATSMAX: 380, SEATSOCC: 340 },
    ],
  },
  ZEMPLOYEES: {
    description: 'Local Learning Table: Employees',
    columns: [
      { name: 'EMP_ID', type: 'N', length: 6, key: true },
      { name: 'NAME', type: 'STRING', length: 40, key: false },
      { name: 'DEPT', type: 'C', length: 10, key: false },
      { name: 'SALARY', type: 'P', length: 10, key: false },
    ],
    rows: [
      { EMP_ID: '001001', NAME: 'Clara Richter', DEPT: 'ENG', SALARY: 92000 },
      { EMP_ID: '001002', NAME: 'Max Mustermann', DEPT: 'ENG', SALARY: 86000 },
      { EMP_ID: '001003', NAME: 'Priya Nair', DEPT: 'FIN', SALARY: 98000 },
      { EMP_ID: '001004', NAME: 'Kenji Sato', DEPT: 'OPS', SALARY: 79000 },
    ],
  },
  '/DMO/CARRIER': {
    description: 'Local ABAP Cloud Dataset: /DMO/CARRIER (Airlines)',
    columns: [
      { name: 'CARRIER_ID', type: 'C', length: 3, key: true },
      { name: 'NAME', type: 'STRING', length: 40, key: false },
      { name: 'CURRENCY_CODE', type: 'C', length: 5, key: false },
    ],
    rows: [
      { CARRIER_ID: 'LH', NAME: 'Lufthansa', CURRENCY_CODE: 'EUR' },
      { CARRIER_ID: 'AA', NAME: 'American Airlines', CURRENCY_CODE: 'USD' },
      { CARRIER_ID: 'SQ', NAME: 'Singapore Airlines', CURRENCY_CODE: 'SGD' },
      { CARRIER_ID: 'UA', NAME: 'United Airlines', CURRENCY_CODE: 'USD' },
    ],
  },
  '/DMO/FLIGHT': {
    description: 'Local ABAP Cloud Dataset: /DMO/FLIGHT',
    columns: [
      { name: 'CARRIER_ID', type: 'C', length: 3, key: true },
      { name: 'CONNECTION_ID', type: 'N', length: 4, key: true },
      { name: 'FLIGHT_DATE', type: 'D', length: 8, key: true },
      { name: 'PRICE', type: 'P', length: 10, key: false },
      { name: 'CURRENCY_CODE', type: 'C', length: 5, key: false },
      { name: 'SEATS_MAX', type: 'I', length: 4, key: false },
      { name: 'SEATS_OCCUPIED', type: 'I', length: 4, key: false },
    ],
    rows: [
      { CARRIER_ID: 'LH', CONNECTION_ID: '0400', FLIGHT_DATE: '20261210', PRICE: 650, CURRENCY_CODE: 'EUR', SEATS_MAX: 330, SEATS_OCCUPIED: 290 },
      { CARRIER_ID: 'LH', CONNECTION_ID: '0402', FLIGHT_DATE: '20261214', PRICE: 710, CURRENCY_CODE: 'EUR', SEATS_MAX: 330, SEATS_OCCUPIED: 315 },
      { CARRIER_ID: 'AA', CONNECTION_ID: '0017', FLIGHT_DATE: '20261211', PRICE: 520, CURRENCY_CODE: 'USD', SEATS_MAX: 260, SEATS_OCCUPIED: 220 },
      { CARRIER_ID: 'SQ', CONNECTION_ID: '0026', FLIGHT_DATE: '20261218', PRICE: 890, CURRENCY_CODE: 'SGD', SEATS_MAX: 380, SEATS_OCCUPIED: 345 },
    ],
  },
  '/DMO/TRAVEL': {
    description: 'Local ABAP Cloud RAP Dataset: /DMO/TRAVEL',
    columns: [
      { name: 'TRAVEL_ID', type: 'N', length: 8, key: true },
      { name: 'AGENCY_ID', type: 'N', length: 6, key: false },
      { name: 'CUSTOMER_ID', type: 'N', length: 6, key: false },
      { name: 'BEGIN_DATE', type: 'D', length: 8, key: false },
      { name: 'END_DATE', type: 'D', length: 8, key: false },
      { name: 'BOOKING_FEE', type: 'P', length: 10, key: false },
      { name: 'TOTAL_PRICE', type: 'P', length: 10, key: false },
      { name: 'CURRENCY_CODE', type: 'C', length: 5, key: false },
      { name: 'DESCRIPTION', type: 'STRING', length: 60, key: false },
      { name: 'STATUS', type: 'C', length: 1, key: false },
    ],
    rows: [
      { TRAVEL_ID: '00000001', AGENCY_ID: '070001', CUSTOMER_ID: '000010', BEGIN_DATE: '20261210', END_DATE: '20261220', BOOKING_FEE: 25, TOTAL_PRICE: 1450, CURRENCY_CODE: 'EUR', DESCRIPTION: 'Winter Conference Berlin', STATUS: 'O' },
      { TRAVEL_ID: '00000002', AGENCY_ID: '070002', CUSTOMER_ID: '000022', BEGIN_DATE: '20261215', END_DATE: '20261222', BOOKING_FEE: 30, TOTAL_PRICE: 2100, CURRENCY_CODE: 'USD', DESCRIPTION: 'SAP TechEd Trip', STATUS: 'A' },
    ],
  },
};

export class LocalOpenSqlEngine {
  constructor(tables = null, onMutate = null) {
    this.tables = tables ? structuredClone(tables) : structuredClone(DEFAULT_LOCAL_TABLES);
    this.onMutate = onMutate;
  }

  getTables() {
    return this.tables;
  }

  createTable(name, description, columns, rows = []) {
    const upper = name.toUpperCase();
    this.tables[upper] = {
      description: description || `Local Table ${upper}`,
      columns: columns.map((c) => ({ ...c, name: c.name.toUpperCase() })),
      rows: rows.map((r) => uppercaseKeys(r)),
    };
    this._notify();
    return this.tables[upper];
  }

  insertRecord(tableName, row) {
    const t = this._getTable(tableName);
    const clean = uppercaseKeys(row);
    const keys = t.columns.filter((c) => c.key).map((c) => c.name);
    if (keys.length > 0) {
      const dup = t.rows.some((r) => keys.every((k) => String(r[k]) === String(clean[k])));
      if (dup) throw new Error(`Duplicate primary key in local table ${tableName}`);
    }
    t.rows.push(clean);
    this._notify();
    return clean;
  }

  updateRecord(tableName, row) {
    const t = this._getTable(tableName);
    const clean = uppercaseKeys(row);
    const keys = t.columns.filter((c) => c.key).map((c) => c.name);
    const idx = t.rows.findIndex((r) => keys.every((k) => String(r[k]) === String(clean[k])));
    if (idx === -1) return 0;
    t.rows[idx] = { ...t.rows[idx], ...clean };
    this._notify();
    return 1;
  }

  deleteRecords(tableName, predicate) {
    const t = this._getTable(tableName);
    const before = t.rows.length;
    t.rows = t.rows.filter((r) => !predicate(r));
    const removed = before - t.rows.length;
    if (removed > 0) this._notify();
    return removed;
  }

  /**
   * Execute parsed Open SQL SELECT statement tokens.
   */
  executeSelect(tokens, resolveVar) {
    let i = 1; // skip SELECT
    let single = false;
    if (tokens[i]?.upper === 'SINGLE') {
      single = true;
      i++;
    }

    const fromIdx = tokens.findIndex((t, idx) => idx >= i && t.upper === 'FROM');
    if (fromIdx === -1) throw new Error('Open SQL SELECT missing FROM clause');
    const selectTokens = tokens.slice(i, fromIdx);

    // Parse clause boundaries after FROM
    const clauses = splitSqlClauses(tokens.slice(fromIdx + 1));

    // Parse FROM table [+ alias] and optional INNER / LEFT OUTER JOIN
    const fromSpec = parseFromAndJoins(clauses.from);
    const baseTable = this._getTable(fromSpec.table);
    const baseAlias = fromSpec.alias || fromSpec.table;

    // Build initial combined row set: each row carries { _aliases: { ALIAS: rowObj }, ...flat }
    let workingRows = baseTable.rows.map((r) => ({
      _aliases: { [baseAlias]: r, [fromSpec.table]: r },
      ...r,
    }));

    for (const join of fromSpec.joins) {
      const jTable = this._getTable(join.table);
      const jAlias = join.alias || join.table;
      const nextRows = [];
      for (const leftRow of workingRows) {
        let matched = false;
        for (const rightRow of jTable.rows) {
          const candidate = {
            ...leftRow,
            ...rightRow,
            _aliases: { ...leftRow._aliases, [jAlias]: rightRow, [join.table]: rightRow },
          };
          if (evalSqlCondition(join.onTokens, candidate, resolveVar)) {
            nextRows.push(candidate);
            matched = true;
          }
        }
        if (!matched && join.kind === 'LEFT') {
          nextRows.push({
            ...leftRow,
            _aliases: { ...leftRow._aliases, [jAlias]: {}, [join.table]: {} },
          });
        }
      }
      workingRows = nextRows;
    }

    // WHERE filter
    if (clauses.where.length > 0) {
      workingRows = workingRows.filter((row) => evalSqlCondition(clauses.where, row, resolveVar));
    }

    // Parse projection columns & aggregates
    const projections = parseSelectProjections(selectTokens);
    const hasAgg = projections.some((p) => p.agg);

    let outputRows;
    if (hasAgg || clauses.groupBy.length > 0) {
      const groupCols = clauses.groupBy
        .filter((t) => t.type === 'IDENT')
        .map((t) => t.upper);
      const groups = new Map();
      for (const row of workingRows) {
        const key = groupCols.map((g) => String(readRowCol(row, g) ?? '')).join('\u0001');
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(row);
      }
      if (groups.size === 0 && groupCols.length === 0 && hasAgg) {
        groups.set('', []);
      }

      outputRows = [];
      for (const grpRows of groups.values()) {
        const projected = {};
        for (const p of projections) {
          if (p.agg) {
            projected[p.alias] = computeAggregate(p.agg, p.col, grpRows);
          } else {
            projected[p.alias] = grpRows[0] ? readRowCol(grpRows[0], p.col) : null;
          }
        }
        if (clauses.having.length > 0) {
          const fakeRow = { ...projected, _aliases: {}, _groupRows: grpRows };
          if (!evalSqlCondition(clauses.having, fakeRow, resolveVar)) continue;
        }
        outputRows.push(projected);
      }
    } else {
      outputRows = workingRows.map((row) => {
        if (projections.length === 1 && projections[0].col === '*') {
          const copy = { ...row };
          delete copy._aliases;
          return copy;
        }
        const out = {};
        for (const p of projections) {
          out[p.alias] = readRowCol(row, p.col);
        }
        return out;
      });
    }

    // ORDER BY
    if (clauses.orderBy.length > 0) {
      const sortSpecs = [];
      for (let k = 0; k < clauses.orderBy.length; k++) {
        const t = clauses.orderBy[k];
        if (t.type !== 'IDENT') continue;
        if (t.upper === 'ASCENDING' || t.upper === 'DESCENDING') continue;
        const nextDir = clauses.orderBy[k + 1]?.upper;
        sortSpecs.push({ col: t.upper, desc: nextDir === 'DESCENDING' });
      }
      outputRows.sort((a, b) => {
        for (const s of sortSpecs) {
          const va = a[s.col] ?? '';
          const vb = b[s.col] ?? '';
          if (va < vb) return s.desc ? 1 : -1;
          if (va > vb) return s.desc ? -1 : 1;
        }
        return 0;
      });
    }

    // UP TO n ROWS / SINGLE
    let limit = single ? 1 : null;
    if (clauses.upTo !== null) limit = clauses.upTo;
    if (limit !== null) outputRows = outputRows.slice(0, limit);

    return {
      rows: outputRows,
      intoMode: clauses.intoMode,
      intoTarget: clauses.intoTarget,
      sySubrc: outputRows.length > 0 ? 0 : 4,
      syDbcnt: outputRows.length,
    };
  }

  /**
   * Execute Open SQL INSERT / UPDATE / MODIFY / DELETE.
   */
  executeDml(kind, tokens, resolveVar) {
    if (kind === 'INSERT') {
      const tableName = tokens[1]?.upper;
      const fromIdx = tokens.findIndex((t) => t.upper === 'FROM');
      if (fromIdx === -1) throw new Error('Open SQL INSERT requires FROM <wa>');
      const waTok = tokens[fromIdx + 1]?.value === '@' ? tokens[fromIdx + 2] : tokens[fromIdx + 1];
      const wa = resolveVar(waTok.upper);
      this.insertRecord(tableName, wa);
      return { sySubrc: 0, syDbcnt: 1 };
    }

    if (kind === 'UPDATE') {
      const tableName = tokens[1]?.upper;
      const fromIdx = tokens.findIndex((t) => t.upper === 'FROM');
      if (fromIdx !== -1) {
        const waTok = tokens[fromIdx + 1]?.value === '@' ? tokens[fromIdx + 2] : tokens[fromIdx + 1];
        const wa = resolveVar(waTok.upper);
        const cnt = this.updateRecord(tableName, wa);
        return { sySubrc: cnt > 0 ? 0 : 4, syDbcnt: cnt };
      }
      const setIdx = tokens.findIndex((t) => t.upper === 'SET');
      const whereIdx = tokens.findIndex((t) => t.upper === 'WHERE');
      if (setIdx === -1) throw new Error('Open SQL UPDATE requires FROM or SET');
      const setTokens = tokens.slice(setIdx + 1, whereIdx !== -1 ? whereIdx : tokens.length);
      const whereTokens = whereIdx !== -1 ? tokens.slice(whereIdx + 1) : [];
      const t = this._getTable(tableName);
      let updated = 0;
      for (const r of t.rows) {
        const rowWrap = { ...r, _aliases: { [tableName]: r } };
        if (whereTokens.length === 0 || evalSqlCondition(whereTokens, rowWrap, resolveVar)) {
          // Apply simple col = val pairs
          for (let k = 0; k < setTokens.length; k++) {
            if (setTokens[k].type === 'IDENT' && setTokens[k + 1]?.value === '=') {
              const col = setTokens[k].upper;
              const valTok = setTokens[k + 2]?.value === '@' ? setTokens[k + 3] : setTokens[k + 2];
              r[col] = evalSqlAtom(valTok, rowWrap, resolveVar);
              k += setTokens[k + 2]?.value === '@' ? 3 : 2;
            }
          }
          updated++;
        }
      }
      if (updated > 0) this._notify();
      return { sySubrc: updated > 0 ? 0 : 4, syDbcnt: updated };
    }

    if (kind === 'MODIFY') {
      const tableName = tokens[1]?.upper;
      const fromIdx = tokens.findIndex((t) => t.upper === 'FROM');
      const waTok = tokens[fromIdx + 1]?.value === '@' ? tokens[fromIdx + 2] : tokens[fromIdx + 1];
      const wa = resolveVar(waTok.upper);
      const cnt = this.updateRecord(tableName, wa);
      if (cnt === 0) {
        this.insertRecord(tableName, wa);
      }
      return { sySubrc: 0, syDbcnt: 1 };
    }

    if (kind === 'DELETE') {
      const tableName = tokens[2]?.upper;
      const whereIdx = tokens.findIndex((t) => t.upper === 'WHERE');
      const whereTokens = whereIdx !== -1 ? tokens.slice(whereIdx + 1) : [];
      const removed = this.deleteRecords(tableName, (r) =>
        whereTokens.length === 0 ? true : evalSqlCondition(whereTokens, { ...r, _aliases: { [tableName]: r } }, resolveVar)
      );
      return { sySubrc: removed > 0 ? 0 : 4, syDbcnt: removed };
    }

    throw new Error(`Unsupported Open SQL DML: ${kind}`);
  }

  _getTable(name) {
    const u = String(name || '').toUpperCase();
    const t = this.tables[u];
    if (!t) throw new Error(`Local database table "${u}" does not exist. Create it in SE16/SE11 or use SFLIGHT/SCARR/ZEMPLOYEES.`);
    return t;
  }

  _notify() {
    if (this.onMutate) this.onMutate(this.tables);
  }
}

function uppercaseKeys(obj) {
  const out = {};
  for (const [k, v] of Object.entries(obj || {})) out[k.toUpperCase()] = v;
  return out;
}

function splitSqlClauses(tokens) {
  const res = { from: [], where: [], groupBy: [], having: [], orderBy: [], intoMode: 'WORKAREA', intoTarget: null, upTo: null };
  let mode = 'from';
  let i = 0;

  while (i < tokens.length) {
    const u = tokens[i].upper;
    if (u === 'INTO' || u === 'APPENDING') {
      const isAppend = u === 'APPENDING';
      i++;
      if (tokens[i]?.upper === 'CORRESPONDING') {
        i += 3; // CORRESPONDING FIELDS OF
      }
      let isTable = false;
      if (tokens[i]?.upper === 'TABLE') {
        isTable = true;
        i++;
      }
      if (tokens[i]?.value === '@') i++;
      if (tokens[i]?.upper === 'DATA' && tokens[i + 1]?.value === '(') {
        res.intoTarget = tokens[i + 2].upper;
        i += 4;
      } else {
        res.intoTarget = tokens[i]?.upper || null;
        i++;
      }
      res.intoMode = isAppend ? 'APPEND_TABLE' : isTable ? 'TABLE' : 'WORKAREA';
      continue;
    }
    if (u === 'WHERE') { mode = 'where'; i++; continue; }
    if (u === 'GROUP' && tokens[i + 1]?.upper === 'BY') { mode = 'groupBy'; i += 2; continue; }
    if (u === 'HAVING') { mode = 'having'; i++; continue; }
    if (u === 'ORDER' && tokens[i + 1]?.upper === 'BY') { mode = 'orderBy'; i += 2; continue; }
    if (u === 'UP' && tokens[i + 1]?.upper === 'TO') {
      res.upTo = Number(tokens[i + 2]?.value || 0);
      i += 4; // UP TO n ROWS
      continue;
    }
    res[mode].push(tokens[i]);
    i++;
  }
  return res;
}

function parseFromAndJoins(tokens) {
  const table = tokens[0]?.upper;
  let alias = null;
  let i = 1;
  if (tokens[i]?.upper === 'AS') {
    alias = tokens[i + 1]?.upper;
    i += 2;
  }
  const joins = [];
  while (i < tokens.length) {
    let kind = 'INNER';
    if (tokens[i]?.upper === 'INNER') { kind = 'INNER'; i++; }
    else if (tokens[i]?.upper === 'LEFT') { kind = 'LEFT'; i++; if (tokens[i]?.upper === 'OUTER') i++; }
    if (tokens[i]?.upper === 'JOIN') {
      i++;
      const jTable = tokens[i++]?.upper;
      let jAlias = null;
      if (tokens[i]?.upper === 'AS') {
        jAlias = tokens[i + 1]?.upper;
        i += 2;
      }
      if (tokens[i]?.upper === 'ON') i++;
      const onTokens = [];
      while (i < tokens.length && !['INNER', 'LEFT', 'JOIN'].includes(tokens[i].upper)) {
        onTokens.push(tokens[i++]);
      }
      joins.push({ kind, table: jTable, alias: jAlias, onTokens });
    } else {
      i++;
    }
  }
  return { table, alias, joins };
}

function parseSelectProjections(tokens) {
  const items = [];
  let i = 0;
  while (i < tokens.length) {
    const t = tokens[i];
    if (t.value === ',') { i++; continue; }
    if (t.value === '*') {
      items.push({ col: '*', alias: '*' });
      i++;
      continue;
    }
    // Aggregate: COUNT(*), SUM(price) AS total
    if (['COUNT', 'SUM', 'AVG', 'MIN', 'MAX'].includes(t.upper) && tokens[i + 1]?.value === '(') {
      const agg = t.upper;
      const col = tokens[i + 2]?.value === '*' ? '*' : tokens[i + 2]?.upper;
      i += 4; // AGG ( col )
      let alias = `${agg}_${col === '*' ? 'ALL' : col}`;
      if (tokens[i]?.upper === 'AS') {
        alias = tokens[i + 1]?.upper;
        i += 2;
      }
      items.push({ agg, col, alias });
      continue;
    }
    if (t.type === 'IDENT') {
      let col = t.upper;
      i++;
      // Handle alias~field syntax in ABAP Open SQL JOINs (e.g. a~carrid)
      if (tokens[i]?.value === '~' && tokens[i + 1]) {
        col = `${col}~${tokens[i + 1].upper}`;
        i += 2;
      }
      let alias = col.includes('~') ? col.split('~')[1] : col;
      if (tokens[i]?.upper === 'AS') {
        alias = tokens[i + 1]?.upper;
        i += 2;
      }
      items.push({ col, alias });
      continue;
    }
    i++;
  }
  return items;
}

function readRowCol(row, col) {
  if (col.includes('~')) {
    const [alias, field] = col.split('~');
    return row._aliases?.[alias]?.[field];
  }
  return row[col];
}

function computeAggregate(agg, col, rows) {
  if (agg === 'COUNT') {
    if (col === '*') return rows.length;
    return rows.filter((r) => readRowCol(r, col) !== null && readRowCol(r, col) !== undefined).length;
  }
  const nums = rows.map((r) => Number(readRowCol(r, col) ?? 0));
  if (nums.length === 0) return 0;
  if (agg === 'SUM') return Number(nums.reduce((a, b) => a + b, 0).toFixed(4));
  if (agg === 'AVG') return Number((nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(4));
  if (agg === 'MIN') return Math.min(...nums);
  if (agg === 'MAX') return Math.max(...nums);
  return 0;
}

function evalSqlCondition(tokens, row, resolveVar) {
  // Split by OR, then AND
  const orGroups = splitByKw(tokens, 'OR');
  return orGroups.some((andToks) => {
    const andGroups = splitByKw(andToks, 'AND');
    return andGroups.every((cond) => evalSingleComparison(cond, row, resolveVar));
  });
}

function evalSingleComparison(tokens, row, resolveVar) {
  if (tokens.length < 3) return true;
  // Support alias~col = alias2~col2 or col = @var or SUM(col) > 100
  const opIdx = tokens.findIndex(
    (t) => ['=', '<>', '!=', '<', '<=', '>', '>='].includes(t.value) || ['EQ', 'NE', 'LT', 'LE', 'GT', 'GE', 'LIKE'].includes(t.upper)
  );
  if (opIdx === -1) return true;
  const leftVal = evalSqlSide(tokens.slice(0, opIdx), row, resolveVar);
  const rightVal = evalSqlSide(tokens.slice(opIdx + 1), row, resolveVar);
  const op = tokens[opIdx].upper || tokens[opIdx].value;

  if (op === '=' || op === 'EQ') return leftVal == rightVal;
  if (op === '<>' || op === '!=' || op === 'NE') return leftVal != rightVal;
  if (op === '<' || op === 'LT') return Number(leftVal) < Number(rightVal);
  if (op === '<=' || op === 'LE') return Number(leftVal) <= Number(rightVal);
  if (op === '>' || op === 'GT') return Number(leftVal) > Number(rightVal);
  if (op === '>=' || op === 'GE') return Number(leftVal) >= Number(rightVal);
  if (op === 'LIKE') {
    const regex = new RegExp('^' + String(rightVal).replace(/%/g, '.*').replace(/_/g, '.') + '$', 'i');
    return regex.test(String(leftVal ?? ''));
  }
  return false;
}

function evalSqlSide(tokens, row, resolveVar) {
  if (tokens.length === 0) return null;
  if (tokens[0].value === '@') {
    return resolveVar(tokens[1]?.upper);
  }
  if (['COUNT', 'SUM', 'AVG', 'MIN', 'MAX'].includes(tokens[0].upper) && tokens[1]?.value === '(' && row._groupRows) {
    const col = tokens[2]?.value === '*' ? '*' : tokens[2]?.upper;
    return computeAggregate(tokens[0].upper, col, row._groupRows);
  }
  if (tokens.length === 3 && tokens[1].value === '~') {
    return readRowCol(row, `${tokens[0].upper}~${tokens[2].upper}`);
  }
  return evalSqlAtom(tokens[0], row, resolveVar);
}

function evalSqlAtom(tok, row, resolveVar) {
  if (!tok) return null;
  if (tok.type === 'NUMBER' || tok.type === 'STRING') return tok.value;
  if (tok.type === 'IDENT') {
    if (tok.upper.includes('~')) return readRowCol(row, tok.upper);
    if (row[tok.upper] !== undefined) return row[tok.upper];
    return resolveVar(tok.upper);
  }
  return tok.value;
}

function splitByKw(tokens, kw) {
  const out = [];
  let cur = [];
  for (const t of tokens) {
    if (t.type === 'IDENT' && t.upper === kw) {
      if (cur.length) out.push(cur);
      cur = [];
    } else {
      cur.push(t);
    }
  }
  if (cur.length) out.push(cur);
  return out;
}
