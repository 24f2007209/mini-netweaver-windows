import crypto from 'node:crypto';
import { sanitizeIdentifier } from '../db/database.js';
import { getInitialValue } from '../ddic/types.js';

/**
 * ABAP Program Service, Interpreter & Interactive Step Debugger.
 * Integrates directly with DDIC types, CDS views, Open SQL, Lock Objects, Repository, and Dependencies.
 */
export class AbapRuntimeService {
  constructor({ repository, dependencies, activationLogs, ddic, openSql, locks }) {
    this.repository = repository;
    this.dependencies = dependencies;
    this.activationLogs = activationLogs;
    this.ddic = ddic;
    this.openSql = openSql;
    this.locks = locks;
    this.debugSessions = new Map();
  }

  saveProgram({ objName, packageName = '$TMP', description = '', source, createdBy = 'DEVELOPER' }) {
    const name = sanitizeIdentifier(objName);
    const saved = this.repository.saveObject({
      objType: 'PROG',
      objName: name,
      packageName,
      description,
      definition: { source },
      createdBy,
    });
    const deps = this.extractDependencies(source);
    this.dependencies.setDependencies('PROG', name, deps);
    return saved;
  }

  validateProgram(objName, source) {
    const messages = [];
    const statements = this._parseStatements(source);
    const deps = this.extractDependencies(source);

    // Check balanced LOOP/ENDLOOP and IF/ENDIF
    const stack = [];
    for (const st of statements) {
      const upper = st.text.toUpperCase();
      if (upper.startsWith('LOOP ')) stack.push({ kind: 'LOOP', line: st.line });
      else if (upper === 'ENDLOOP') {
        const top = stack.pop();
        if (!top || top.kind !== 'LOOP') {
          messages.push({ severity: 'ERROR', code: 'ABAP001', message: 'Unexpected ENDLOOP', location: `Line ${st.line}` });
        }
      } else if (upper.startsWith('IF ')) stack.push({ kind: 'IF', line: st.line });
      else if (upper === 'ENDIF') {
        const top = stack.pop();
        if (!top || top.kind !== 'IF') {
          messages.push({ severity: 'ERROR', code: 'ABAP002', message: 'Unexpected ENDIF', location: `Line ${st.line}` });
        }
      }
    }
    for (const unclosed of stack) {
      messages.push({
        severity: 'ERROR',
        code: 'ABAP003',
        message: `Unclosed ${unclosed.kind} block`,
        location: `Line ${unclosed.line}`,
      });
    }

    // Validate all referenced DDIC/CDS/Lock objects exist and are ACTIVE
    for (const dep of deps) {
      const target = this.repository.getObject(dep.targetType, dep.targetName);
      if (!target) {
        messages.push({
          severity: 'ERROR',
          code: 'ABAP004',
          message: `Referenced ${dep.targetType} ${dep.targetName} does not exist`,
          location: dep.targetName,
        });
      } else if (target.status !== 'ACTIVE') {
        messages.push({
          severity: 'ERROR',
          code: 'ABAP005',
          message: `Referenced ${dep.targetType} ${dep.targetName} is ${target.status} (must be ACTIVE)`,
          location: dep.targetName,
        });
      }
    }

    return { ok: !messages.some((m) => m.severity === 'ERROR'), messages, dependencies: deps };
  }

  activateProgram(objName) {
    const name = sanitizeIdentifier(objName);
    const obj = this.repository.getObject('PROG', name);
    const runId = this.activationLogs.createRunId();
    if (!obj) {
      const msg = { severity: 'ERROR', code: 'ACT404', message: `PROG ${name} not found` };
      this.activationLogs.recordEntries(runId, 'PROG', name, [msg]);
      return { ok: false, runId, messages: [msg] };
    }

    const source = obj.definition?.source || '';
    const check = this.validateProgram(name, source);
    if (!check.ok) {
      this.repository.markError('PROG', name);
      this.activationLogs.recordEntries(runId, 'PROG', name, check.messages);
      return { ok: false, runId, messages: check.messages, object: this.repository.getObject('PROG', name) };
    }

    this.dependencies.setDependencies('PROG', name, check.dependencies);
    const messages = [
      ...check.messages,
      { severity: 'INFO', code: 'ABAP200', message: `Program ${name} activated successfully` },
    ];
    const activated = this.repository.markActivated('PROG', name, {
      activeDefinition: { source },
      compiledSql: null,
    });
    this.activationLogs.recordEntries(runId, 'PROG', name, messages);
    return { ok: true, runId, messages, object: activated };
  }

  deleteProgram(objName) {
    const name = sanitizeIdentifier(objName);
    const check = this.dependencies.validateDeletion('PROG', name);
    if (!check.canDelete) return { ok: false, error: check.message, dependents: check.dependents };
    this.repository.deleteObject('PROG', name);
    return { ok: true };
  }

  extractDependencies(source) {
    const deps = [];
    const seen = new Set();
    const add = (targetType, targetName, relation) => {
      const k = `${targetType}:${targetName}:${relation}`;
      if (!seen.has(k)) {
        seen.add(k);
        deps.push({ targetType, targetName, relation });
      }
    };

    const statements = this._parseStatements(source);
    const builtins = new Set(['I', 'C', 'N', 'P', 'F', 'D', 'T', 'STRING', 'CHAR', 'NUMC', 'INT4', 'DEC', 'DATS', 'TIMS', 'CURR', 'QUAN']);

    for (const st of statements) {
      const text = st.text;

      // DATA/PARAMETERS ... TYPE [TABLE OF] <typeName>
      const typeMatch = text.match(/^(?:DATA|PARAMETERS)\s+[A-Za-z_][A-Za-z0-9_]*\s+TYPE\s+(?:STANDARD\s+|SORTED\s+|HASHED\s+)?(?:TABLE\s+OF\s+)?([A-Za-z_][A-Za-z0-9_]*)/i);
      if (typeMatch) {
        const tName = typeMatch[1].toUpperCase();
        if (!builtins.has(tName)) {
          const obj = this.repository.findByName(tName, ['TABL', 'STRU', 'TTYP', 'DTEL', 'DOMA', 'DDLS']);
          if (obj) add(obj.objType, obj.objName, 'REFERENCES');
        }
      }

      // SELECT ... FROM <table_or_cds>
      const selMatch = text.match(/^SELECT\b[\s\S]*?\bFROM\s+([A-Za-z_][A-Za-z0-9_]*)/i);
      if (selMatch) {
        const sName = selMatch[1].toUpperCase();
        const obj = this.repository.findByName(sName, ['TABL', 'DDLS']);
        if (obj) add(obj.objType, obj.objName, 'QUERIES');
      }

      // INSERT / UPDATE / MODIFY / DELETE FROM <tabl>
      const dmlMatch = text.match(/^(?:INSERT|UPDATE|MODIFY)\s+([A-Za-z_][A-Za-z0-9_]*)\s+FROM\b/i) ||
        text.match(/^DELETE\s+FROM\s+([A-Za-z_][A-Za-z0-9_]*)/i);
      if (dmlMatch) {
        const tName = dmlMatch[1].toUpperCase();
        const obj = this.repository.getObject('TABL', tName);
        if (obj) add('TABL', obj.objName, 'MODIFIES');
      }

      // CALL FUNCTION 'ENQUEUE_...' / 'DEQUEUE_...'
      const fnMatch = text.match(/^CALL\s+FUNCTION\s+'((?:ENQUEUE|DEQUEUE)_([A-Za-z0-9_]+))'/i);
      if (fnMatch) {
        const enquName = fnMatch[2].toUpperCase();
        add('ENQU', enquName, 'LOCKS');
      }
    }

    return deps;
  }

  /**
   * Run a program to completion (non-debugging mode).
   */
  runProgram(objName, { parameters = {}, owner = 'DEVELOPER', sourceOverride = null } = {}) {
    const session = this.startDebugSession(objName, {
      breakpoints: [],
      parameters,
      owner,
      sourceOverride,
    });
    const state = this.continueDebugSession(session.sessionId);
    this.debugSessions.delete(session.sessionId);
    return state;
  }

  /**
   * Start an interactive step-by-step Debugger session.
   */
  startDebugSession(objName, { breakpoints = [], parameters = {}, owner = 'DEVELOPER', sourceOverride = null } = {}) {
    const cleanName = sanitizeIdentifier(objName);
    let source = sourceOverride;
    if (source === null || source === undefined) {
      const obj = this.repository.getObject('PROG', cleanName);
      if (!obj) throw new Error(`Program ${cleanName} not found`);
      source = obj.activeDefinition?.source || obj.definition?.source || '';
    }

    const statements = this._parseStatements(source);
    const sessionId = `DBG-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
    const today = new Date().toISOString().slice(0, 10).replace(/-/g, '');

    const session = {
      sessionId,
      programName: cleanName,
      owner,
      statements,
      pc: 0,
      status: statements.length > 0 ? 'PAUSED' : 'FINISHED',
      breakpoints: new Set(breakpoints.map(Number)),
      inputParameters: parameters,
      vars: {},
      varMeta: {},
      sy: {
        SUBRC: 0,
        DBCNT: 0,
        TABIX: 0,
        UNAME: owner,
        DATUM: today,
      },
      loopStack: [],
      output: [],
      sqlTrace: [],
      error: null,
      stepCount: 0,
    };

    this.debugSessions.set(sessionId, session);
    return this._serializeSession(session);
  }

  stepDebugSession(sessionId) {
    const session = this.debugSessions.get(sessionId);
    if (!session) throw new Error(`Debug session ${sessionId} not found`);
    if (session.status !== 'PAUSED') return this._serializeSession(session);

    try {
      this._executeSingleStatement(session);
    } catch (err) {
      session.status = 'ERROR';
      session.error = `Line ${session.statements[session.pc]?.line || '?'}: ${err.message}`;
    }

    return this._serializeSession(session);
  }

  continueDebugSession(sessionId, { breakpoints = null } = {}) {
    const session = this.debugSessions.get(sessionId);
    if (!session) throw new Error(`Debug session ${sessionId} not found`);
    if (Array.isArray(breakpoints)) {
      session.breakpoints = new Set(breakpoints.map(Number));
    }

    const maxSteps = 5000;
    let firstStep = true;
    while (session.status === 'PAUSED' && session.stepCount < maxSteps) {
      const currStmt = session.statements[session.pc];
      if (!firstStep && currStmt && session.breakpoints.has(currStmt.line)) {
        break;
      }
      firstStep = false;
      try {
        this._executeSingleStatement(session);
      } catch (err) {
        session.status = 'ERROR';
        session.error = `Line ${currStmt?.line || '?'}: ${err.message}`;
        break;
      }
    }

    if (session.stepCount >= maxSteps && session.status === 'PAUSED') {
      session.status = 'ERROR';
      session.error = 'Execution aborted: maximum step limit (5000) exceeded';
    }

    return this._serializeSession(session);
  }

  stopDebugSession(sessionId) {
    this.debugSessions.delete(sessionId);
    return { ok: true };
  }

  getDebugSession(sessionId) {
    const session = this.debugSessions.get(sessionId);
    if (!session) throw new Error(`Debug session ${sessionId} not found`);
    return this._serializeSession(session);
  }

  _executeSingleStatement(session) {
    if (session.pc >= session.statements.length) {
      session.status = 'FINISHED';
      return;
    }

    const stmt = session.statements[session.pc];
    const text = stmt.text;
    const upper = text.toUpperCase();
    session.stepCount++;

    // REPORT <name>
    if (upper.startsWith('REPORT ')) {
      session.pc++;
    }
    // DATA / PARAMETERS declaration
    else if (upper.startsWith('DATA ') || upper.startsWith('PARAMETERS ')) {
      this._execDeclaration(session, text);
      session.pc++;
    }
    // SELECT ... (Open SQL)
    else if (upper.startsWith('SELECT ')) {
      const res = this.openSql.executeSelect(text, (v) => this._resolveValue(session, v));
      session.sy.SUBRC = res.sySubrc;
      session.sy.DBCNT = res.rowCount;
      session.sqlTrace.push({ line: stmt.line, ...res.trace });
      if (res.intoVar) {
        if (res.intoMode === 'TABLE') {
          session.vars[res.intoVar] = res.rows;
        } else {
          session.vars[res.intoVar] = res.rows[0] || this._createInitialForMeta(session.varMeta[res.intoVar]);
        }
      }
      session.pc++;
    }
    // INSERT <tabl> FROM <wa>
    else if (upper.startsWith('INSERT ')) {
      const m = text.match(/^INSERT\s+([A-Za-z_][A-Za-z0-9_]*)\s+FROM\s+@?([A-Za-z_][A-Za-z0-9_]*)/i);
      if (!m) throw new Error(`Invalid INSERT statement: ${text}`);
      const wa = this._resolveValue(session, m[2]);
      const res = this.openSql.executeInsert(m[1], wa, session.owner);
      session.sy.SUBRC = res.sySubrc;
      session.sy.DBCNT = res.rowCount;
      session.sqlTrace.push({ line: stmt.line, ...res.trace });
      session.pc++;
    }
    // UPDATE <tabl> FROM <wa>
    else if (upper.startsWith('UPDATE ')) {
      const m = text.match(/^UPDATE\s+([A-Za-z_][A-Za-z0-9_]*)\s+FROM\s+@?([A-Za-z_][A-Za-z0-9_]*)/i);
      if (!m) throw new Error(`Invalid UPDATE statement: ${text}`);
      const wa = this._resolveValue(session, m[2]);
      const res = this.openSql.executeUpdate(m[1], wa, session.owner);
      session.sy.SUBRC = res.sySubrc;
      session.sy.DBCNT = res.rowCount;
      session.sqlTrace.push({ line: stmt.line, ...res.trace });
      session.pc++;
    }
    // MODIFY <tabl> FROM <wa>
    else if (upper.startsWith('MODIFY ')) {
      const m = text.match(/^MODIFY\s+([A-Za-z_][A-Za-z0-9_]*)\s+FROM\s+@?([A-Za-z_][A-Za-z0-9_]*)/i);
      if (!m) throw new Error(`Invalid MODIFY statement: ${text}`);
      const wa = this._resolveValue(session, m[2]);
      const res = this.openSql.executeModify(m[1], wa, session.owner);
      session.sy.SUBRC = res.sySubrc;
      session.sy.DBCNT = res.rowCount;
      session.sqlTrace.push({ line: stmt.line, ...res.trace });
      session.pc++;
    }
    // DELETE FROM <tabl> [WHERE ...]
    else if (upper.startsWith('DELETE ')) {
      const m = text.match(/^DELETE\s+FROM\s+([A-Za-z_][A-Za-z0-9_]*)(?:\s+WHERE\s+([\s\S]+))?$/i);
      if (!m) throw new Error(`Invalid DELETE statement: ${text}`);
      const res = this.openSql.executeDelete(m[1], m[2] || '', (v) => this._resolveValue(session, v), session.owner);
      session.sy.SUBRC = res.sySubrc;
      session.sy.DBCNT = res.rowCount;
      session.sqlTrace.push({ line: stmt.line, ...res.trace });
      session.pc++;
    }
    // CALL FUNCTION 'ENQUEUE_...' / 'DEQUEUE_...'
    else if (upper.startsWith('CALL FUNCTION ')) {
      this._execCallFunction(session, text);
      session.pc++;
    }
    // LOOP AT <itab> INTO <wa>
    else if (upper.startsWith('LOOP AT ')) {
      const m = text.match(/^LOOP\s+AT\s+([A-Za-z_][A-Za-z0-9_]*)\s+INTO\s+([A-Za-z_][A-Za-z0-9_]*)/i);
      if (!m) throw new Error(`Invalid LOOP AT syntax: ${text}`);
      const itabName = m[1].toUpperCase();
      const waName = m[2].toUpperCase();
      const itab = Array.isArray(session.vars[itabName]) ? session.vars[itabName] : [];
      if (itab.length === 0) {
        session.pc = this._findMatchingEnd(session.statements, session.pc, 'LOOP', 'ENDLOOP') + 1;
      } else {
        session.loopStack.push({ startPc: session.pc, itabName, waName, index: 0 });
        session.vars[waName] = { ...itab[0] };
        session.sy.TABIX = 1;
        session.pc++;
      }
    }
    // ENDLOOP
    else if (upper === 'ENDLOOP') {
      const frame = session.loopStack[session.loopStack.length - 1];
      if (!frame) throw new Error('ENDLOOP without matching LOOP');
      const itab = session.vars[frame.itabName] || [];
      frame.index++;
      if (frame.index < itab.length) {
        session.vars[frame.waName] = { ...itab[frame.index] };
        session.sy.TABIX = frame.index + 1;
        session.pc = frame.startPc + 1;
      } else {
        session.loopStack.pop();
        session.pc++;
      }
    }
    // IF <cond>
    else if (upper.startsWith('IF ')) {
      const condText = text.slice(3).trim();
      if (this._evalCondition(session, condText)) {
        session.pc++;
      } else {
        session.pc = this._findNextIfBranch(session.statements, session.pc);
      }
    }
    // ELSEIF / ELSE -> skip to ENDIF when reached from a true branch
    else if (upper.startsWith('ELSEIF ') || upper === 'ELSE') {
      session.pc = this._findMatchingEnd(session.statements, session.pc, 'IF', 'ENDIF') + 1;
    }
    else if (upper === 'ENDIF') {
      session.pc++;
    }
    // APPEND <wa> TO <itab>
    else if (upper.startsWith('APPEND ')) {
      const m = text.match(/^APPEND\s+([A-Za-z_][A-Za-z0-9_]*)\s+TO\s+([A-Za-z_][A-Za-z0-9_]*)/i);
      if (!m) throw new Error(`Invalid APPEND statement: ${text}`);
      const val = this._resolveValue(session, m[1]);
      const itabName = m[2].toUpperCase();
      if (!Array.isArray(session.vars[itabName])) session.vars[itabName] = [];
      session.vars[itabName].push(typeof val === 'object' && val !== null ? { ...val } : val);
      session.pc++;
    }
    // CLEAR <var>
    else if (upper.startsWith('CLEAR ')) {
      const vName = text.slice(6).trim().toUpperCase();
      session.vars[vName] = this._createInitialForMeta(session.varMeta[vName]);
      session.pc++;
    }
    // WRITE[:] ...
    else if (upper.startsWith('WRITE')) {
      const body = text.replace(/^WRITE\s*:?\s*/i, '').trim();
      const parts = this._splitCommaTopLevel(body).map((p) => {
        const cleaned = p.trim().replace(/^\/\s*/, '');
        return String(this._evalExpression(session, cleaned) ?? '');
      });
      session.output.push(parts.join(' '));
      session.pc++;
    }
    // Assignment: target = expr
    else if (text.includes('=')) {
      const eqIdx = text.indexOf('=');
      const lhs = text.slice(0, eqIdx).trim().toUpperCase();
      const rhs = text.slice(eqIdx + 1).trim();
      const val = this._evalExpression(session, rhs);
      this._assignValue(session, lhs, val);
      session.pc++;
    } else {
      throw new Error(`Unsupported ABAP statement: ${text}`);
    }

    if (session.pc >= session.statements.length) {
      session.status = 'FINISHED';
    }
  }

  _execDeclaration(session, text) {
    const isParam = /^PARAMETERS\b/i.test(text);
    const m = text.match(
      /^(?:DATA|PARAMETERS)\s+([A-Za-z_][A-Za-z0-9_]*)\s+TYPE\s+(?:(STANDARD|SORTED|HASHED)\s+)?(TABLE\s+OF\s+)?([A-Za-z_][A-Za-z0-9_]*)(?:\s+(?:VALUE|DEFAULT)\s+(.+))?$/i
    );
    if (!m) throw new Error(`Invalid DATA/PARAMETERS declaration: ${text}`);

    const varName = m[1].toUpperCase();
    const isTableOf = Boolean(m[3]);
    const typeName = m[4].toUpperCase();
    const defaultExpr = m[5] ? m[5].trim() : null;

    const resolved = this.ddic.resolveType(typeName);
    let meta = { typeName, isTable: isTableOf, resolved };
    let initialVal;

    if (isTableOf || resolved?.kind === 'TABLE_TYPE') {
      meta.isTable = true;
      initialVal = [];
    } else if (resolved?.kind === 'STRUCTURE' || resolved?.kind === 'CDS_VIEW') {
      initialVal = {};
      for (const f of resolved.fields || []) {
        initialVal[f.name] = getInitialValue(f.dataType || 'CHAR');
      }
    } else {
      const dt = resolved?.field?.dataType || (typeName === 'I' ? 'INT4' : typeName === 'P' ? 'DEC' : 'CHAR');
      initialVal = getInitialValue(dt);
    }

    if (defaultExpr) {
      initialVal = this._evalExpression(session, defaultExpr);
    }
    if (isParam) {
      const override =
        session.inputParameters[varName] ??
        session.inputParameters[varName.toLowerCase()];
      if (override !== undefined) {
        initialVal = override;
      }
    }

    session.varMeta[varName] = meta;
    session.vars[varName] = initialVal;
  }

  _execCallFunction(session, text) {
    const m = text.match(/^CALL\s+FUNCTION\s+'([A-Za-z0-9_]+)'([\s\S]*)$/i);
    if (!m) throw new Error(`Invalid CALL FUNCTION syntax: ${text}`);
    const fnName = m[1].toUpperCase();
    const rest = m[2] || '';

    const exporting = {};
    const expMatch = rest.match(/\bEXPORTING\s+([\s\S]+)$/i);
    if (expMatch) {
      const pairs = expMatch[1].matchAll(/([A-Za-z_][A-Za-z0-9_]*)\s*=\s*('[^']*'|-?\d+(?:\.\d+)?|[A-Za-z_][A-Za-z0-9_-]*)/g);
      for (const p of pairs) {
        exporting[p[1].toUpperCase()] = this._evalExpression(session, p[2]);
      }
    }

    if (fnName.startsWith('ENQUEUE_')) {
      const enquName = fnName.slice('ENQUEUE_'.length);
      const mode = exporting.MODE || exporting._SCOPE ? exporting.MODE : null;
      const keyValues = { ...exporting };
      delete keyValues.MODE;
      delete keyValues._SCOPE;
      const res = this.locks.enqueue({ enquName, keyValues, mode, owner: session.owner });
      session.sy.SUBRC = res.rc;
    } else if (fnName.startsWith('DEQUEUE_')) {
      const enquName = fnName.slice('DEQUEUE_'.length);
      const keyValues = Object.keys(exporting).length > 0 ? exporting : null;
      this.locks.dequeue({ enquName, keyValues, owner: session.owner });
      session.sy.SUBRC = 0;
    } else {
      throw new Error(`Unknown function module "${fnName}" (supported: ENQUEUE_<lockobj>, DEQUEUE_<lockobj>)`);
    }
  }

  _resolveValue(session, name) {
    const upper = name.trim().toUpperCase();
    if (upper.startsWith('SY-')) {
      return session.sy[upper.slice(3)];
    }
    if (upper.includes('-')) {
      const [structName, fieldName] = upper.split('-');
      const obj = session.vars[structName];
      return obj && typeof obj === 'object' ? obj[fieldName] : undefined;
    }
    return session.vars[upper];
  }

  _assignValue(session, lhs, value) {
    if (lhs.includes('-')) {
      const [structName, fieldName] = lhs.split('-');
      if (!session.vars[structName] || typeof session.vars[structName] !== 'object') {
        session.vars[structName] = {};
      }
      session.vars[structName][fieldName] = value;
    } else {
      session.vars[lhs] = value;
    }
  }

  _evalExpression(session, raw) {
    const expr = raw.trim();
    if ((expr.startsWith("'") && expr.endsWith("'")) || (expr.startsWith('"') && expr.endsWith('"'))) {
      return expr.slice(1, -1);
    }
    if (/^-?\d+(\.\d+)?$/.test(expr)) {
      return Number(expr);
    }
    // Simple binary arithmetic: a + b, a - b, a * b, a / b
    const arith = expr.match(/^(.+?)\s*(\+|-|\*|\/)\s*(.+)$/);
    if (arith && !expr.startsWith("'") && !/^[A-Za-z_][A-Za-z0-9_]*-[A-Za-z_][A-Za-z0-9_]*$/.test(expr)) {
      const left = this._evalExpression(session, arith[1]);
      const right = this._evalExpression(session, arith[3]);
      if (arith[2] === '+') return Number(left) + Number(right);
      if (arith[2] === '-') return Number(left) - Number(right);
      if (arith[2] === '*') return Number(left) * Number(right);
      if (arith[2] === '/') return Number(right) === 0 ? 0 : Number(left) / Number(right);
    }
    return this._resolveValue(session, expr);
  }

  _evalCondition(session, condText) {
    const m = condText.match(/^(.+?)\s*(=|<>|!=|<=|>=|<|>|\bEQ\b|\bNE\b|\bGT\b|\bLT\b|\bGE\b|\bLE\b)\s*(.+)$/i);
    if (!m) {
      return Boolean(this._evalExpression(session, condText));
    }
    const left = this._evalExpression(session, m[1]);
    const right = this._evalExpression(session, m[3]);
    const op = m[2].toUpperCase();
    if (op === '=' || op === 'EQ') return left == right;
    if (op === '<>' || op === '!=' || op === 'NE') return left != right;
    if (op === '>' || op === 'GT') return Number(left) > Number(right);
    if (op === '<' || op === 'LT') return Number(left) < Number(right);
    if (op === '>=' || op === 'GE') return Number(left) >= Number(right);
    if (op === '<=' || op === 'LE') return Number(left) <= Number(right);
    return false;
  }

  _findMatchingEnd(statements, startPc, openKw, closeKw) {
    let depth = 0;
    for (let i = startPc; i < statements.length; i++) {
      const u = statements[i].text.toUpperCase();
      if (u.startsWith(`${openKw} `)) depth++;
      else if (u === closeKw) {
        depth--;
        if (depth <= 0) return i;
      }
    }
    return statements.length - 1;
  }

  _findNextIfBranch(statements, ifPc) {
    let depth = 0;
    for (let i = ifPc + 1; i < statements.length; i++) {
      const u = statements[i].text.toUpperCase();
      if (u.startsWith('IF ')) depth++;
      else if (u === 'ENDIF') {
        if (depth === 0) return i + 1;
        depth--;
      } else if (depth === 0 && u === 'ELSE') {
        return i + 1;
      } else if (depth === 0 && u.startsWith('ELSEIF ')) {
        return i; // will be re-evaluated if we want, or jump cleanly
      }
    }
    return statements.length;
  }

  _createInitialForMeta(meta) {
    if (!meta) return '';
    if (meta.isTable) return [];
    if (meta.resolved?.kind === 'STRUCTURE' || meta.resolved?.kind === 'CDS_VIEW') {
      const obj = {};
      for (const f of meta.resolved.fields || []) obj[f.name] = getInitialValue(f.dataType || 'CHAR');
      return obj;
    }
    return '';
  }

  _parseStatements(source) {
    const lines = String(source || '').split(/\r?\n/);
    const statements = [];
    let buffer = '';
    let startLine = 1;

    for (let i = 0; i < lines.length; i++) {
      let line = lines[i];
      // ABAP full-line comment (* in col 1) or inline comment (")
      if (line.startsWith('*')) continue;
      const quoteIdx = this._findCommentQuote(line);
      if (quoteIdx !== -1) line = line.slice(0, quoteIdx);
      const trimmed = line.trim();
      if (!trimmed) continue;

      if (!buffer) startLine = i + 1;
      buffer += (buffer ? ' ' : '') + trimmed;

      // Split on statement-ending periods outside single quotes
      let seg = '';
      let inStr = false;
      for (let c = 0; c < buffer.length; c++) {
        const ch = buffer[c];
        if (ch === "'") inStr = !inStr;
        if (ch === '.' && !inStr) {
          const clean = seg.trim();
          if (clean) statements.push({ line: startLine, text: clean });
          seg = '';
          startLine = i + 1;
        } else {
          seg += ch;
        }
      }
      buffer = seg.trim();
    }
    if (buffer) {
      statements.push({ line: startLine, text: buffer });
    }
    return statements;
  }

  _findCommentQuote(line) {
    let inSingle = false;
    for (let i = 0; i < line.length; i++) {
      if (line[i] === "'") inSingle = !inSingle;
      if (line[i] === '"' && !inSingle) return i;
    }
    return -1;
  }

  _splitCommaTopLevel(str) {
    const out = [];
    let curr = '';
    let inStr = false;
    for (let i = 0; i < str.length; i++) {
      const ch = str[i];
      if (ch === "'") inStr = !inStr;
      if (ch === ',' && !inStr) {
        out.push(curr);
        curr = '';
      } else {
        curr += ch;
      }
    }
    if (curr.trim()) out.push(curr);
    return out;
  }

  _serializeSession(session) {
    const curr = session.statements[session.pc];
    return {
      sessionId: session.sessionId,
      programName: session.programName,
      status: session.status,
      currentLine: curr ? curr.line : null,
      currentStatement: curr ? curr.text : null,
      pc: session.pc,
      totalStatements: session.statements.length,
      breakpoints: Array.from(session.breakpoints),
      sy: { ...session.sy },
      variables: Object.entries(session.vars).map(([name, value]) => ({
        name,
        typeName: session.varMeta[name]?.typeName || typeof value,
        isTable: Boolean(session.varMeta[name]?.isTable || Array.isArray(value)),
        value,
      })),
      output: [...session.output],
      sqlTrace: [...session.sqlTrace],
      activeLocks: this.locks.listLocks(),
      error: session.error,
    };
  }
}
