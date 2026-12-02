import { parseAbap, parseExpression } from './parser.js';
import { tokenizeAbap } from './lexer.js';
import { semanticAnalyze } from './semanticAnalyzer.js';
import { LocalOpenSqlEngine } from './localDb.js';

export class AbapRuntimeError extends Error {
  constructor(message, line = 1, code = 'RUNTIME_ERROR', exceptionClass = 'CX_SY_DYNAMIC_OSQL_ERROR') {
    super(message);
    this.name = 'AbapRuntimeError';
    this.line = line;
    this.code = code;
    this.exceptionClass = exceptionClass;
  }
}

class ControlSignal {
  constructor(kind, payload = null) {
    this.kind = kind; // EXIT | CONTINUE | RETURN | EXCEPTION
    this.payload = payload;
  }
}

export function defaultValueForType(typeName, length = null) {
  const u = String(typeName || 'C').toUpperCase();
  if (['I', 'INT4', 'INT8', 'F', 'P', 'DEC', 'CURR', 'QUAN', 'DECFLOAT16', 'DECFLOAT34'].includes(u)) return 0;
  if (u === 'N' || u === 'NUMC') return '0'.repeat(length || 1);
  if (u === 'D' || u === 'DATS') return '00000000';
  if (u === 'T' || u === 'TIMS') return '000000';
  if (u === 'ABAP_BOOL') return '';
  if (u === 'X' || u === 'XSTRING') return '';
  return '';
}

export function coerceForType(val, spec) {
  if (!spec) return val;
  if (spec.isTable || spec.isRefTo || (typeof val === 'object' && val !== null)) return val;
  const u = String(spec.typeName || 'STRING').toUpperCase();
  if (u === 'ABAP_BOOL' || spec.isCheckbox) {
    if (val === true || val === 1) return 'X';
    if (val === false || val === 0 || val === null || val === undefined) return '';
    const s = String(val).trim().toUpperCase();
    return s === 'X' || s === 'TRUE' || s === '1' || s === 'ABAP_TRUE' ? 'X' : '';
  }
  if (['I', 'INT1', 'INT2', 'INT4', 'INT8'].includes(u)) {
    const n = Math.trunc(Number(val));
    if (Number.isNaN(n)) throw new AbapRuntimeError(`Cannot convert "${val}" to integer (${u})`, spec.line || 1, 'CONVT_NO_NUMBER', 'CX_SY_CONVERSION_NO_NUMBER');
    return n;
  }
  if (['F', 'P', 'DEC', 'CURR', 'QUAN', 'DECFLOAT16', 'DECFLOAT34'].includes(u)) {
    const n = Number(val);
    if (Number.isNaN(n)) throw new AbapRuntimeError(`Cannot convert "${val}" to numeric type (${u})`, spec.line || 1, 'CONVT_NO_NUMBER', 'CX_SY_CONVERSION_NO_NUMBER');
    return spec.decimals !== null && spec.decimals !== undefined ? Number(n.toFixed(spec.decimals)) : n;
  }
  if (u === 'N' || u === 'NUMC') {
    const s = String(val ?? '').replace(/\D/g, '');
    return spec.length ? s.padStart(spec.length, '0').slice(-spec.length) : s;
  }
  if (u === 'C' || u === 'CHAR') {
    const s = String(val ?? '');
    return spec.length ? s.slice(0, spec.length) : s;
  }
  return String(val ?? '');
}

/**
 * Step-Capable ABAP Execution Controller & Interactive Debugger.
 */
export class AbapExecutionController {
  constructor({
    source,
    programName = 'Z_PROGRAM',
    languageMode = 'CLASSIC_ABAP',
    localDb = null,
    dictionary = null,
    functionModules = {},
    programs = {},
    parameters = {},
    breakpoints = [],
    conditionalBreakpoints = {},
    authContext = null,
    rapEngine = null,
    cdsEngine = null,
    maxSteps = 50000,
  }) {
    this.source = source;
    this.programName = programName;
    this.languageMode = languageMode;
    this.localDb = localDb || new LocalOpenSqlEngine();
    this.dictionary = dictionary || {};
    this.functionModules = functionModules;
    this.programs = programs;
    this.inputParameters = parameters;
    this.breakpoints = new Set(breakpoints.map(Number));
    this.conditionalBreakpoints = { ...conditionalBreakpoints };
    this.authContext = authContext || { user: 'DEVELOPER', roles: ['Z_ALL_DEV'], objects: {} };
    this.rapEngine = rapEngine;
    this.cdsEngine = cdsEngine;
    this.maxSteps = maxSteps;
    this.profiler = { methodCalls: {}, sqlTraces: [] };

    this.status = 'IDLE'; // IDLE | PAUSED | RUNNING | FINISHED | ERROR | TERMINATED
    this.currentLine = null;
    this.stepCount = 0;
    this.startTime = null;
    this.durationMs = 0;
    this.error = null;
    this.outputLines = [];
    this.currentOutputBuffer = '';
    this.currentFormat = { color: null, intensified: false };

    const now = new Date();
    const pad2 = (n) => String(n).padStart(2, '0');
    this.sy = {
      SUBRC: 0,
      TABIX: 0,
      INDEX: 0,
      DBCNT: 0,
      UNAME: 'DEVELOPER',
      DATUM: `${now.getFullYear()}${pad2(now.getMonth() + 1)}${pad2(now.getDate())}`,
      UZEIT: `${pad2(now.getHours())}${pad2(now.getMinutes())}${pad2(now.getSeconds())}`,
    };

    // Runtime environments
    this.types = new Map();
    this.classes = new Map(); // name -> { def, impl, staticData }
    this.forms = new Map();
    this.globalScope = new Map(); // name -> { value, spec }
    this.fieldSymbols = new Map(); // <FS> -> { get(), set(v) }
    this.callStack = [{ name: programName, line: 1, scope: this.globalScope, self: null }];
    this._gen = null;
    this._ast = null;
  }

  /**
   * Parse & semantically validate before execution.
   */
  compile() {
    const expandedSource = this._expandIncludes(this.source, new Set([this.programName]));
    const analysis = semanticAnalyze(expandedSource, {
      dictionary: this.dictionary,
      dbTables: this.localDb.getTables(),
      languageMode: this.languageMode,
    });
    this._ast = analysis.ast;
    return analysis;
  }

  _expandIncludes(src, visited) {
    return src.replace(/^\s*INCLUDE\s+([A-Za-z_][A-Za-z0-9_]*)\s*\.\s*$/gim, (match, incName) => {
      const upper = incName.toUpperCase();
      if (visited.has(upper) || !this.programs[upper]) return match;
      visited.add(upper);
      return this._expandIncludes(this.programs[upper].code || '', visited);
    });
  }

  /**
   * Initialize execution generator and pause at the first executable statement.
   */
  start() {
    const analysis = this.compile();
    if (!analysis.ok) {
      this.status = 'ERROR';
      const first = analysis.diagnostics.find((d) => d.severity === 'ERROR') || analysis.diagnostics[0];
      this.error = {
        code: first.code,
        line: first.line,
        message: first.message,
        diagnostics: analysis.diagnostics,
      };
      return this.getSnapshot();
    }

    this.startTime = Date.now();
    this.status = 'PAUSED';
    this._gen = this._runProgram(this._ast);
    const firstYield = this._advanceOne();
    if (!firstYield.done && firstYield.value) {
      this.currentLine = firstYield.value.line;
    }
    return this.getSnapshot();
  }

  /**
   * Execute entire program to completion (non-debugging Run).
   */
  runToCompletion() {
    if (this.status === 'IDLE') this.start();
    while (this.status === 'PAUSED') {
      const res = this._advanceOne();
      if (res.done) break;
    }
    return this.getSnapshot();
  }

  /**
   * Debugger: Step Into (execute 1 statement).
   */
  stepInto() {
    if (this.status === 'IDLE') return this.start();
    if (this.status !== 'PAUSED') return this.getSnapshot();
    const res = this._advanceOne();
    if (!res.done && res.value) this.currentLine = res.value.line;
    return this.getSnapshot();
  }

  /**
   * Debugger: Step Over (stay at or above current call stack depth).
   */
  stepOver() {
    if (this.status === 'IDLE') return this.start();
    if (this.status !== 'PAUSED') return this.getSnapshot();
    const startDepth = this.callStack.length;
    while (this.status === 'PAUSED') {
      const res = this._advanceOne();
      if (res.done) break;
      if (res.value) this.currentLine = res.value.line;
      if (this.callStack.length <= startDepth) break;
    }
    return this.getSnapshot();
  }

  /**
   * Debugger: Step Out (run until returning from current FORM/METHOD frame).
   */
  stepOut() {
    if (this.status !== 'PAUSED') return this.getSnapshot();
    const startDepth = this.callStack.length;
    while (this.status === 'PAUSED') {
      const res = this._advanceOne();
      if (res.done) break;
      if (res.value) this.currentLine = res.value.line;
      if (this.callStack.length < startDepth) break;
    }
    return this.getSnapshot();
  }

  /**
   * Debugger: Continue until next breakpoint (or conditional breakpoint) or completion.
   */
  continueRun() {
    if (this.status === 'IDLE') this.start();
    if (this.status !== 'PAUSED') return this.getSnapshot();
    let first = true;
    while (this.status === 'PAUSED') {
      if (!first && this._shouldBreakAt(this.currentLine)) break;
      first = false;
      const res = this._advanceOne();
      if (res.done) break;
      if (res.value) this.currentLine = res.value.line;
      if (this._shouldBreakAt(this.currentLine)) break;
    }
    return this.getSnapshot();
  }

  pause() {
    if (this.status === 'RUNNING') this.status = 'PAUSED';
    return this.getSnapshot();
  }

  stop() {
    this.status = 'TERMINATED';
    this.durationMs = this.startTime ? Date.now() - this.startTime : 0;
    this._flushOutput();
    return this.getSnapshot();
  }

  evaluateWatch(exprText) {
    try {
      const toks = tokenizeAbap(exprText).filter((t) => t.type !== 'EOF');
      if (toks.length === 0) return { ok: true, value: '' };
      const expr = parseExpression(toks);
      return { ok: true, value: this._evalExpr(expr) };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  getSnapshot() {
    const frame = this.callStack[this.callStack.length - 1];
    const vars = [];
    const seen = new Set();

    const collectScope = (scope, scopeLabel) => {
      for (const [name, entry] of scope.entries()) {
        if (seen.has(name)) continue;
        seen.add(name);
        vars.push({
          name,
          scope: scopeLabel,
          typeName: entry.spec?.typeName || (Array.isArray(entry.value) ? 'TABLE' : typeof entry.value),
          isTable: Boolean(entry.spec?.isTable || Array.isArray(entry.value)),
          isStruct: Boolean(entry.value && typeof entry.value === 'object' && !Array.isArray(entry.value) && !entry.value.__className),
          isObject: Boolean(entry.value && entry.value.__className),
          value: entry.value,
        });
      }
    };

    if (frame && frame.scope !== this.globalScope) collectScope(frame.scope, 'LOCAL');
    collectScope(this.globalScope, 'GLOBAL');

    return {
      programName: this.programName,
      status: this.status,
      currentLine: this.currentLine,
      stepCount: this.stepCount,
      durationMs: this.startTime ? Date.now() - this.startTime : this.durationMs,
      sy: { ...this.sy },
      variables: vars,
      callStack: this.callStack.map((f) => ({ name: f.name, line: f.line })),
      outputLines: [...this.outputLines, ...(this.currentOutputBuffer ? [{ text: this.currentOutputBuffer, format: { ...this.currentFormat } }] : [])],
      profiler: {
        durationMs: this.startTime ? Date.now() - this.startTime : this.durationMs,
        stepCount: this.stepCount,
        methodCalls: { ...this.profiler.methodCalls },
        sqlTraces: [...this.profiler.sqlTraces],
      },
      error: this.error,
    };
  }

  _shouldBreakAt(line) {
    if (!line) return false;
    if (this.conditionalBreakpoints[line]) {
      const res = this.evaluateWatch(this.conditionalBreakpoints[line]);
      return res.ok && Boolean(res.value);
    }
    return this.breakpoints.has(line);
  }

  _advanceOne() {
    try {
      this.stepCount++;
      if (this.stepCount > this.maxSteps) {
        throw new AbapRuntimeError(`Execution terminated: exceeded ${this.maxSteps} steps (possible infinite loop)`, this.currentLine || 1, 'TIME_OUT');
      }
      const res = this._gen.next();
      if (res.done) {
        this._flushOutput();
        this.status = 'FINISHED';
        this.currentLine = null;
        this.durationMs = Date.now() - this.startTime;
      }
      return res;
    } catch (err) {
      this._flushOutput();
      this.status = 'ERROR';
      this.durationMs = Date.now() - this.startTime;
      this.error = {
        code: err.code || 'RUNTIME_ERROR',
        line: err.line || this.currentLine || 1,
        message: err.message,
        exceptionClass: err.exceptionClass || 'CX_ROOT',
        callStack: this.callStack.map((f) => ({ name: f.name, line: f.line })),
      };
      return { done: true };
    }
  }

  *_runProgram(ast) {
    // Hoist TYPES, CLASS DEFINITION/IMPLEMENTATION, and FORM definitions
    for (const stmt of ast.statements) {
      if (stmt.type === 'TypesStructDecl') {
        this.types.set(stmt.name, { kind: 'STRUCT', fields: stmt.fields });
      } else if (stmt.type === 'TypesDecl') {
        this.types.set(stmt.name, { kind: stmt.isTable ? 'TTYP' : 'ELEM', spec: stmt });
      } else if (stmt.type === 'ClassDef') {
        const staticData = new Map();
        for (const sec of ['PUBLIC', 'PROTECTED', 'PRIVATE']) {
          for (const m of stmt.sections[sec] || []) {
            if (m.type === 'VarDecl' && (m.kind === 'CLASS-DATA' || m.kind === 'CONSTANTS')) {
              staticData.set(m.name, { value: this._initialValueForSpec(m), spec: m });
            }
          }
        }
        this.classes.set(stmt.name, { def: stmt, impl: new Map(), staticData });
      } else if (stmt.type === 'ClassImpl') {
        const cls = this.classes.get(stmt.name) || { def: null, impl: new Map(), staticData: new Map() };
        for (const m of stmt.methods) cls.impl.set(m.name, m);
        this.classes.set(stmt.name, cls);
      } else if (stmt.type === 'FormDecl') {
        this.forms.set(stmt.name, stmt);
      }
    }

    // Execute top-level statements (skipping hoisted declarations & FORM/CLASS bodies)
    const executable = ast.statements.filter(
      (s) => !['TypesStructDecl', 'TypesDecl', 'ClassDef', 'ClassImpl', 'InterfaceDef', 'FormDecl'].includes(s.type)
    );
    yield* this._execBlock(executable);

    // ABAP Cloud Console Execution: if a class implements IF_OO_ADT_CLASSRUN, execute its main( out )
    for (const [clsName, cls] of this.classes.entries()) {
      if (cls.def?.interfaces?.includes('IF_OO_ADT_CLASSRUN') && cls.impl.has('IF_OO_ADT_CLASSRUN~MAIN')) {
        const instance = this._instantiateClass(clsName, {}, cls.def.line);
        const mainMethod = cls.impl.get('IF_OO_ADT_CLASSRUN~MAIN');
        const outObj = {
          __className: 'IF_OO_ADT_CLASSRUN_OUT',
          WRITE: (data) => {
            this._flushOutput();
            const text =
              typeof data === 'object' && data !== null ? JSON.stringify(data, null, 2) : String(data ?? '');
            for (const ln of text.split('\n')) {
              this.outputLines.push({ text: ln, format: {} });
            }
            return outObj;
          },
        };
        const mScope = new Map();
        mScope.set('OUT', { value: outObj, spec: { typeName: 'IF_OO_ADT_CLASSRUN_OUT' } });
        this.callStack.push({ name: `${clsName}=>IF_OO_ADT_CLASSRUN~MAIN`, line: mainMethod.line, scope: mScope, self: instance });
        yield* this._execBlock(mainMethod.body);
        this.callStack.pop();
        break;
      }
    }
  }

  *_execBlock(stmts) {
    for (const stmt of stmts) {
      this.callStack[this.callStack.length - 1].line = stmt.line;
      yield { line: stmt.line, col: stmt.col, stmt };

      const signal = yield* this._execStmt(stmt);
      if (signal instanceof ControlSignal) {
        return signal;
      }
    }
    return null;
  }

  *_execStmt(stmt) {
    const scope = this.callStack[this.callStack.length - 1].scope;

    switch (stmt.type) {
      case 'ProgramHeader':
      case 'IncludeStmt':
      case 'EventBlockStmt':
        return null;

      case 'TypesStructDecl':
        this.types.set(stmt.name, { kind: 'STRUCT', fields: stmt.fields });
        return null;

      case 'TypesDecl':
        this.types.set(stmt.name, { kind: stmt.isTable ? 'TTYP' : 'ELEM', spec: stmt });
        return null;

      case 'VarDecl': {
        let val = this._initialValueForSpec(stmt);
        if (stmt.kind === 'PARAMETERS') {
          const override = this.inputParameters[stmt.name] ?? this.inputParameters[stmt.name.toLowerCase()];
          if (override !== undefined) val = coerceForType(override, stmt);
        }
        scope.set(stmt.name, { value: val, spec: stmt });
        return null;
      }

      case 'DataStructDecl': {
        const obj = {};
        for (const f of stmt.fields) obj[f.name] = this._initialValueForSpec(f);
        scope.set(stmt.name, { value: stmt.isTable ? [] : obj, spec: { ...stmt, typeName: 'STRUCT' } });
        return null;
      }

      case 'SelectOptionsDecl': {
        scope.set(stmt.name, { value: [], spec: { typeName: 'RANGE', isTable: true } });
        return null;
      }

      case 'FieldSymbolDecl':
        this.fieldSymbols.set(stmt.name, null);
        return null;

      case 'InlineDataAssign': {
        const val = this._evalExpr(stmt.expr);
        scope.set(stmt.name, { value: val, spec: { typeName: 'ANY' } });
        return null;
      }

      case 'AssignValueStmt': {
        const val = this._evalExpr(stmt.rhs);
        this._assignTarget(stmt.lhs, val, stmt.line);
        return null;
      }

      case 'WriteStmt': {
        for (const item of stmt.items) {
          if (item.newLine) this._flushOutput();
          const v = this._evalExpr(item.expr);
          const str = v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
          const needsSpace = this.currentOutputBuffer && str && !/^[),.;:!?]/.test(str);
          this.currentOutputBuffer += (needsSpace ? ' ' : '') + str;
        }
        return null;
      }

      case 'UlineStmt':
        this._flushOutput();
        this.outputLines.push({ text: '─'.repeat(72), format: { ...this.currentFormat }, isUline: true });
        return null;

      case 'SkipStmt': {
        this._flushOutput();
        const n = Math.max(1, Number(this._evalExpr(stmt.countExpr) || 1));
        for (let k = 0; k < n; k++) this.outputLines.push({ text: '', format: {} });
        return null;
      }

      case 'NewLineStmt':
        this._flushOutput();
        return null;

      case 'FormatStmt': {
        if (stmt.tokens.includes('RESET')) {
          this.currentFormat = { color: null, intensified: false };
        } else {
          const cIdx = stmt.tokens.indexOf('COLOR');
          if (cIdx !== -1 && stmt.tokens[cIdx + 1]) this.currentFormat.color = stmt.tokens[cIdx + 1];
          if (stmt.tokens.includes('INTENSIFIED')) {
            const iIdx = stmt.tokens.indexOf('INTENSIFIED');
            this.currentFormat.intensified = stmt.tokens[iIdx + 1] !== 'OFF';
          }
        }
        return null;
      }

      case 'IfStmt': {
        if (this._isTruthy(this._evalExpr(stmt.cond))) {
          return yield* this._execBlock(stmt.consequent);
        }
        for (const ei of stmt.elseIfs) {
          if (this._isTruthy(this._evalExpr(ei.cond))) {
            return yield* this._execBlock(ei.body);
          }
        }
        if (stmt.alternate.length > 0) {
          return yield* this._execBlock(stmt.alternate);
        }
        return null;
      }

      case 'CaseStmt': {
        const val = this._evalExpr(stmt.discriminant);
        for (const c of stmt.cases) {
          if (c.values.some((vExpr) => this._evalExpr(vExpr) == val)) {
            return yield* this._execBlock(c.body);
          }
        }
        if (stmt.others.length > 0) return yield* this._execBlock(stmt.others);
        return null;
      }

      case 'DoStmt': {
        const limit = stmt.timesExpr ? Number(this._evalExpr(stmt.timesExpr)) : Infinity;
        const prevIndex = this.sy.INDEX;
        for (let i = 1; i <= limit; i++) {
          this.sy.INDEX = i;
          const sig = yield* this._execBlock(stmt.body);
          if (sig?.kind === 'EXIT') break;
          if (sig?.kind === 'CONTINUE') continue;
          if (sig?.kind === 'RETURN' || sig?.kind === 'EXCEPTION') {
            this.sy.INDEX = prevIndex;
            return sig;
          }
        }
        this.sy.INDEX = prevIndex;
        return null;
      }

      case 'WhileStmt': {
        const prevIndex = this.sy.INDEX;
        let i = 0;
        while (this._isTruthy(this._evalExpr(stmt.cond))) {
          this.sy.INDEX = ++i;
          const sig = yield* this._execBlock(stmt.body);
          if (sig?.kind === 'EXIT') break;
          if (sig?.kind === 'CONTINUE') continue;
          if (sig?.kind === 'RETURN' || sig?.kind === 'EXCEPTION') {
            this.sy.INDEX = prevIndex;
            return sig;
          }
        }
        this.sy.INDEX = prevIndex;
        return null;
      }

      case 'LoopStmt': {
        const tableEntry = this._lookupVar(stmt.tableName, stmt.line);
        if (!Array.isArray(tableEntry.value)) {
          throw new AbapRuntimeError(`"${stmt.tableName}" is not an internal table`, stmt.line, 'ITAB_ERROR');
        }
        const prevTabix = this.sy.TABIX;
        for (let i = 0; i < tableEntry.value.length; i++) {
          const row = tableEntry.value[i];
          if (stmt.whereExpr && !this._evalRowWhere(stmt.whereExpr, row)) continue;
          this.sy.TABIX = i + 1;
          if (stmt.targetKind === 'ASSIGNING') {
            this.fieldSymbols.set(stmt.target, {
              get: () => tableEntry.value[i],
              set: (v) => { tableEntry.value[i] = v; },
            });
          } else if (stmt.target) {
            const copy = typeof row === 'object' && row !== null ? structuredClone(row) : row;
            if (stmt.targetKind === 'INTO_INLINE' || !scope.has(stmt.target)) {
              scope.set(stmt.target, { value: copy, spec: { typeName: 'ANY' } });
            } else {
              scope.get(stmt.target).value = copy;
            }
          }
          const sig = yield* this._execBlock(stmt.body);
          if (sig?.kind === 'EXIT') break;
          if (sig?.kind === 'CONTINUE') continue;
          if (sig?.kind === 'RETURN' || sig?.kind === 'EXCEPTION') {
            this.sy.TABIX = prevTabix;
            return sig;
          }
        }
        this.sy.TABIX = prevTabix;
        return null;
      }

      case 'ControlStmt':
        return new ControlSignal(stmt.keyword);

      case 'CheckStmt':
        if (!this._isTruthy(this._evalExpr(stmt.cond))) {
          return new ControlSignal('CONTINUE');
        }
        return null;

      case 'AppendStmt': {
        const tab = this._lookupVar(stmt.tableName, stmt.line);
        const val = this._evalExpr(stmt.valueExpr);
        const copy = typeof val === 'object' && val !== null ? structuredClone(val) : val;
        tab.value.push(copy);
        if (tab.spec?.tableCategory === 'SORTED') this._sortBySpec(tab);
        this.sy.TABIX = tab.value.length;
        return null;
      }

      case 'InsertItabStmt': {
        const tab = this._lookupVar(stmt.tableName, stmt.line);
        const val = structuredClone(this._evalExpr(stmt.valueExpr));
        if (tab.spec?.tableCategory === 'HASHED' && tab.spec.keyFields?.length) {
          const dup = tab.value.some((r) => tab.spec.keyFields.every((k) => r[k] == val[k]));
          if (dup) {
            this.sy.SUBRC = 4;
            return null;
          }
        }
        if (stmt.indexExpr) {
          const idx = Math.max(0, Number(this._evalExpr(stmt.indexExpr)) - 1);
          tab.value.splice(idx, 0, val);
        } else {
          tab.value.push(val);
        }
        if (tab.spec?.tableCategory === 'SORTED') this._sortBySpec(tab);
        this.sy.SUBRC = 0;
        return null;
      }

      case 'ModifyItabStmt': {
        const tab = this._lookupVar(stmt.tableName, stmt.line);
        const val = structuredClone(this._evalExpr(stmt.fromExpr));
        const idx = stmt.indexExpr ? Number(this._evalExpr(stmt.indexExpr)) - 1 : this.sy.TABIX - 1;
        if (idx >= 0 && idx < tab.value.length) {
          tab.value[idx] = val;
          this.sy.SUBRC = 0;
        } else {
          this.sy.SUBRC = 4;
        }
        return null;
      }

      case 'DeleteItabStmt': {
        const tab = this._lookupVar(stmt.tableName, stmt.line);
        if (stmt.indexExpr) {
          const idx = Number(this._evalExpr(stmt.indexExpr)) - 1;
          if (idx >= 0 && idx < tab.value.length) {
            tab.value.splice(idx, 1);
            this.sy.SUBRC = 0;
          } else {
            this.sy.SUBRC = 4;
          }
        } else if (stmt.whereExpr) {
          const before = tab.value.length;
          tab.value = tab.value.filter((row) => !this._evalRowWhere(stmt.whereExpr, row));
          this.sy.SUBRC = tab.value.length < before ? 0 : 4;
        }
        return null;
      }

      case 'ReadTableStmt': {
        const tab = this._lookupVar(stmt.tableName, stmt.line);
        let foundIdx = -1;
        if (stmt.indexExpr) {
          const idx = Number(this._evalExpr(stmt.indexExpr)) - 1;
          if (idx >= 0 && idx < tab.value.length) foundIdx = idx;
        } else if (stmt.withKey.length > 0) {
          foundIdx = tab.value.findIndex((row) =>
            stmt.withKey.every((k) => row && row[k.field] == this._evalExpr(k.expr))
          );
        }
        if (foundIdx !== -1) {
          this.sy.SUBRC = 0;
          this.sy.TABIX = foundIdx + 1;
          const row = tab.value[foundIdx];
          if (stmt.targetKind === 'ASSIGNING') {
            this.fieldSymbols.set(stmt.target, {
              get: () => tab.value[foundIdx],
              set: (v) => { tab.value[foundIdx] = v; },
            });
          } else if (stmt.target) {
            const tgt = this._lookupVar(stmt.target, stmt.line);
            tgt.value = typeof row === 'object' && row !== null ? structuredClone(row) : row;
          }
        } else {
          this.sy.SUBRC = 4;
        }
        return null;
      }

      case 'SortStmt': {
        const tab = this._lookupVar(stmt.tableName, stmt.line);
        tab.value.sort((a, b) => {
          if (stmt.keys.length === 0) return a < b ? -1 : a > b ? 1 : 0;
          for (const k of stmt.keys) {
            const va = a?.[k.field] ?? '';
            const vb = b?.[k.field] ?? '';
            if (va < vb) return k.dir === 'DESCENDING' ? 1 : -1;
            if (va > vb) return k.dir === 'DESCENDING' ? -1 : 1;
          }
          return 0;
        });
        return null;
      }

      case 'CollectStmt': {
        const tab = this._lookupVar(stmt.tableName, stmt.line);
        const val = structuredClone(this._evalExpr(stmt.valueExpr));
        const strKeys = Object.keys(val).filter((k) => typeof val[k] === 'string');
        const numKeys = Object.keys(val).filter((k) => typeof val[k] === 'number');
        const existing = tab.value.find((r) => strKeys.every((k) => r[k] === val[k]));
        if (existing) {
          for (const nk of numKeys) existing[nk] = Number(existing[nk] || 0) + Number(val[nk] || 0);
        } else {
          tab.value.push(val);
        }
        return null;
      }

      case 'DescribeTableStmt': {
        const tab = this._lookupVar(stmt.tableName, stmt.line);
        if (stmt.targetVar) {
          const tgt = this._lookupVar(stmt.targetVar, stmt.line);
          tgt.value = tab.value.length;
        }
        return null;
      }

      case 'ClearStmt': {
        const entry = this._lookupVar(stmt.target, stmt.line);
        entry.value = entry.spec?.isTable || Array.isArray(entry.value) ? [] : this._initialValueForSpec(entry.spec);
        return null;
      }

      case 'MoveCorrespondingStmt': {
        const src = this._lookupVar(stmt.source, stmt.line).value;
        const tgt = this._lookupVar(stmt.target, stmt.line).value;
        if (src && tgt && typeof src === 'object' && typeof tgt === 'object') {
          for (const k of Object.keys(tgt)) {
            if (src[k] !== undefined) tgt[k] = structuredClone(src[k]);
          }
        }
        return null;
      }

      case 'AssignStmt': {
        const srcName = stmt.sourceExpr.type === 'IdentifierExpr' ? stmt.sourceExpr.name : null;
        if (srcName) {
          this.fieldSymbols.set(stmt.fieldSymbol, {
            get: () => this._getIdentifierValue(srcName, stmt.line),
            set: (v) => this._setIdentifierValue(srcName, v, stmt.line),
          });
          this.sy.SUBRC = 0;
        } else {
          this.sy.SUBRC = 4;
        }
        return null;
      }

      case 'ConcatenateStmt': {
        const sep = stmt.sepExpr ? String(this._evalExpr(stmt.sepExpr)) : '';
        const joined = stmt.parts.map((p) => String(this._evalExpr(p) ?? '')).join(sep);
        this._setIdentifierValue(stmt.target, joined, stmt.line);
        return null;
      }

      case 'CondenseStmt': {
        let s = String(this._getIdentifierValue(stmt.target, stmt.line) ?? '').trim();
        s = stmt.noGaps ? s.replace(/\s+/g, '') : s.replace(/\s+/g, ' ');
        this._setIdentifierValue(stmt.target, s, stmt.line);
        return null;
      }

      case 'TranslateStmt': {
        const s = String(this._getIdentifierValue(stmt.target, stmt.line) ?? '');
        this._setIdentifierValue(stmt.target, stmt.mode === 'LOWER' ? s.toLowerCase() : s.toUpperCase(), stmt.line);
        return null;
      }

      case 'SplitStmt': {
        const src = String(this._evalExpr(stmt.sourceExpr) ?? '');
        const delim = String(this._evalExpr(stmt.delimExpr) ?? '');
        const parts = src.split(delim);
        if (stmt.intoTable) {
          this._lookupVar(stmt.targets[0], stmt.line).value = parts;
        } else {
          stmt.targets.forEach((t, i) => this._setIdentifierValue(t, parts[i] ?? '', stmt.line));
        }
        return null;
      }

      case 'FindStmt': {
        const pat = String(this._evalExpr(stmt.patternExpr) ?? '');
        const tgt = String(this._evalExpr(stmt.targetExpr) ?? '');
        let idx = -1;
        if (stmt.isRegex) {
          const m = new RegExp(pat).exec(tgt);
          idx = m ? m.index : -1;
        } else {
          idx = tgt.indexOf(pat);
        }
        if (idx !== -1) {
          this.sy.SUBRC = 0;
          if (stmt.offsetVar) this._setIdentifierValue(stmt.offsetVar, idx, stmt.line);
        } else {
          this.sy.SUBRC = 4;
        }
        return null;
      }

      case 'ReplaceStmt': {
        const pat = String(this._evalExpr(stmt.patternExpr) ?? '');
        const rep = String(this._evalExpr(stmt.replacementExpr) ?? '');
        const cur = String(this._getIdentifierValue(stmt.target, stmt.line) ?? '');
        let next;
        if (stmt.isRegex) {
          const rx = new RegExp(pat, stmt.all ? 'g' : '');
          next = cur.replace(rx, rep);
        } else {
          next = stmt.all ? cur.split(pat).join(rep) : cur.replace(pat, rep);
        }
        this.sy.SUBRC = next !== cur ? 0 : 4;
        this._setIdentifierValue(stmt.target, next, stmt.line);
        return null;
      }

      case 'AuthorityCheckStmt': {
        const objName = String(this._evalExpr(stmt.objectExpr) ?? '').toUpperCase();
        const userAuth = this.authContext?.objects?.[objName];
        if (!userAuth) {
          // If user has wildcard Z_ALL_DEV role and no explicit deny, allow; else deny (sy-subrc = 4)
          this.sy.SUBRC = this.authContext?.strict ? 4 : 0;
          return null;
        }
        let allowed = true;
        for (const chk of stmt.checks || []) {
          if (chk.isDummy) continue;
          const field = String(this._evalExpr(chk.fieldNameExpr) ?? '').toUpperCase();
          const val = String(this._evalExpr(chk.valueExpr) ?? '');
          const permitted = userAuth[field];
          if (permitted && !permitted.includes('*') && !permitted.includes(val)) {
            allowed = false;
            break;
          }
        }
        this.sy.SUBRC = allowed ? 0 : 4;
        return null;
      }

      case 'RapEmlStmt': {
        if (!this.rapEngine) {
          throw new AbapRuntimeError('Local RAP EML simulator is not attached', stmt.line, 'RAP_NOT_ATTACHED');
        }
        const res = this.rapEngine.executeEml(stmt, {
          resolveVar: (n) => this._getIdentifierValue(n, stmt.line),
          assignVar: (n, v) => {
            if (!scope.has(n) && !this.globalScope.has(n)) {
              scope.set(n, { value: v, spec: { typeName: 'ANY', isTable: Array.isArray(v) } });
            } else {
              this._setIdentifierValue(n, v, stmt.line);
            }
          },
        });
        this.sy.SUBRC = res.sySubrc ?? 0;
        return null;
      }

      case 'ShiftStmt': {
        const cur = String(this._getIdentifierValue(stmt.target, stmt.line) ?? '');
        const n = Number(this._evalExpr(stmt.placesExpr) || 1);
        const next = stmt.dir === 'RIGHT' ? ' '.repeat(n) + cur.slice(0, Math.max(0, cur.length - n)) : cur.slice(n);
        this._setIdentifierValue(stmt.target, next, stmt.line);
        return null;
      }

      case 'PerformStmt': {
        const form = this.forms.get(stmt.name);
        if (!form) throw new AbapRuntimeError(`FORM "${stmt.name}" not found`, stmt.line, 'PERFORM_NOT_FOUND');
        const formScope = new Map();
        const writeBacks = [];

        form.params.using.forEach((p, i) => {
          const val = stmt.args.using[i] ? this._evalExpr(stmt.args.using[i]) : '';
          formScope.set(p.name, { value: structuredClone(val), spec: { typeName: p.typeName } });
        });
        form.params.changing.forEach((p, i) => {
          const argExpr = stmt.args.changing[i];
          const val = argExpr ? this._evalExpr(argExpr) : '';
          formScope.set(p.name, { value: structuredClone(val), spec: { typeName: p.typeName } });
          if (argExpr) writeBacks.push({ argExpr, paramName: p.name });
        });
        form.params.tables.forEach((p, i) => {
          const argExpr = stmt.args.tables[i];
          const tabEntry = argExpr?.type === 'IdentifierExpr' ? this._lookupVar(argExpr.name, stmt.line) : { value: [] };
          formScope.set(p.name, tabEntry); // pass by reference
        });

        this.callStack.push({ name: `FORM ${stmt.name}`, line: form.line, scope: formScope, self: null });
        const sig = yield* this._execBlock(form.body);
        this.callStack.pop();

        for (const wb of writeBacks) {
          this._assignTarget(wb.argExpr, formScope.get(wb.paramName).value, stmt.line);
        }
        if (sig?.kind === 'EXCEPTION') return sig;
        return null;
      }

      case 'CallFunctionStmt': {
        const fm = this.functionModules[stmt.fnName];
        if (!fm) {
          throw new AbapRuntimeError(
            `Local Function Module "${stmt.fnName}" not found in SE37 Function Module Explorer`,
            stmt.line,
            'CALL_FUNCTION_NOT_FOUND'
          );
        }
        const fmScope = new Map();
        for (const [k, expr] of Object.entries(stmt.exporting || {})) {
          fmScope.set(k, { value: this._evalExpr(expr), spec: { typeName: 'ANY' } });
        }
        for (const [k, expr] of Object.entries(stmt.changing || {})) {
          fmScope.set(k, { value: this._evalExpr(expr), spec: { typeName: 'ANY' } });
        }
        for (const [k, expr] of Object.entries(stmt.importing || {})) {
          if (!fmScope.has(k)) fmScope.set(k, { value: '', spec: { typeName: 'ANY' } });
        }
        const fmAst = parseAbap(fm.code || '');

        this.callStack.push({ name: `FM ${stmt.fnName}`, line: 1, scope: fmScope, self: null });
        yield* this._execBlock(fmAst.statements);
        this.callStack.pop();

        for (const [k, targetExpr] of Object.entries(stmt.importing || {})) {
          if (fmScope.has(k)) this._assignTarget(targetExpr, fmScope.get(k).value, stmt.line);
        }
        for (const [k, targetExpr] of Object.entries(stmt.changing || {})) {
          if (fmScope.has(k)) this._assignTarget(targetExpr, fmScope.get(k).value, stmt.line);
        }
        this.sy.SUBRC = 0;
        return null;
      }

      case 'CreateObjectStmt': {
        const targetEntry = this._lookupVar(stmt.target, stmt.line);
        const clsName = stmt.className || targetEntry.spec?.typeName;
        const instance = this._instantiateClass(clsName, stmt.exporting, stmt.line);
        targetEntry.value = instance;
        return null;
      }

      case 'TryStmt': {
        try {
          const sig = yield* this._execBlock(stmt.tryBody);
          if (sig?.kind === 'EXCEPTION') {
            return yield* this._handleCaughtException(stmt, sig.payload);
          }
          return sig;
        } catch (err) {
          if (err instanceof AbapRuntimeError) {
            return yield* this._handleCaughtException(stmt, err);
          }
          throw err;
        } finally {
          if (stmt.cleanup.length > 0) {
            yield* this._execBlock(stmt.cleanup);
          }
        }
      }

      case 'RaiseExceptionStmt': {
        return new ControlSignal(
          'EXCEPTION',
          new AbapRuntimeError(`Raised exception ${stmt.exceptionClass}`, stmt.line, stmt.exceptionClass, stmt.exceptionClass)
        );
      }

      case 'OpenSqlSelectStmt': {
        const t0 = Date.now();
        const res = this.localDb.executeSelect(stmt.tokens, (name) => this._getIdentifierValue(name, stmt.line));
        this.profiler.sqlTraces.push({
          line: stmt.line,
          kind: 'SELECT',
          rows: res.syDbcnt,
          durationMs: Date.now() - t0,
        });
        this.sy.SUBRC = res.sySubrc;
        this.sy.DBCNT = res.syDbcnt;
        if (res.intoTarget) {
          if (!scope.has(res.intoTarget) && !this.globalScope.has(res.intoTarget)) {
            scope.set(res.intoTarget, { value: res.intoMode === 'WORKAREA' ? {} : [], spec: { typeName: 'ANY', isTable: res.intoMode !== 'WORKAREA' } });
          }
          const targetEntry = this._lookupVar(res.intoTarget, stmt.line);
          if (res.intoMode === 'TABLE') targetEntry.value = res.rows;
          else if (res.intoMode === 'APPEND_TABLE') targetEntry.value = [...(targetEntry.value || []), ...res.rows];
          else targetEntry.value = res.rows[0] || {};
        }
        return null;
      }

      case 'OpenSqlDmlStmt': {
        const res = this.localDb.executeDml(stmt.kind, stmt.tokens, (name) => this._getIdentifierValue(name, stmt.line));
        this.sy.SUBRC = res.sySubrc;
        this.sy.DBCNT = res.syDbcnt;
        return null;
      }

      case 'ExprStmt': {
        this._evalExpr(stmt.expr);
        return null;
      }

      default:
        throw new AbapRuntimeError(`Unimplemented AST statement "${stmt.type}"`, stmt.line, 'UNSUPPORTED_STMT');
    }
  }

  *_handleCaughtException(tryStmt, err) {
    const scope = this.callStack[this.callStack.length - 1].scope;
    for (const c of tryStmt.catches) {
      if (c.exceptionClass === 'CX_ROOT' || c.exceptionClass === 'CX_STATIC_CHECK' || c.exceptionClass === err.exceptionClass || c.exceptionClass === err.code) {
        if (c.intoVar) {
          scope.set(c.intoVar, {
            value: { __className: err.exceptionClass, TEXT: err.message, GET_TEXT: () => err.message },
            spec: { typeName: c.exceptionClass },
          });
        }
        return yield* this._execBlock(c.body);
      }
    }
    throw err;
  }

  // ==================== EXPRESSION EVALUATION ====================
  _evalExpr(expr) {
    if (!expr) return null;
    switch (expr.type) {
      case 'LiteralExpr':
        return expr.value;

      case 'TemplateExpr':
        return expr.raw.replace(/\{([^}]+)\}/g, (_, inner) => {
          // Support ABAP string template format options: { lv_val WIDTH = 10 ALIGN = RIGHT PAD = '0' CASE = UPPER }
          const fmtMatch = inner.match(/^(.+?)\s+(WIDTH|ALIGN|PAD|CASE|SIGN|DATE|TIME)\s*=/i);
          const exprPart = fmtMatch ? fmtMatch[1].trim() : inner.trim();
          const optsPart = fmtMatch ? inner.slice(fmtMatch[1].length) : '';
          const toks = tokenizeAbap(exprPart).filter((t) => t.type !== 'EOF');
          const v = this._evalExpr(parseExpression(toks));
          let out = v === null || v === undefined ? '' : String(v);
          if (optsPart) {
            const caseM = optsPart.match(/\bCASE\s*=\s*(UPPER|LOWER)\b/i);
            if (caseM) out = caseM[1].toUpperCase() === 'UPPER' ? out.toUpperCase() : out.toLowerCase();
            const widthM = optsPart.match(/\bWIDTH\s*=\s*(\d+)/i);
            const alignM = optsPart.match(/\bALIGN\s*=\s*(LEFT|RIGHT|CENTER)\b/i);
            const padM = optsPart.match(/\bPAD\s*=\s*'([^']*)'/i);
            if (widthM) {
              const w = Number(widthM[1]);
              const pad = padM ? padM[1] || ' ' : ' ';
              const align = alignM ? alignM[1].toUpperCase() : 'LEFT';
              if (align === 'RIGHT') out = out.padStart(w, pad);
              else if (align === 'CENTER') {
                const total = Math.max(0, w - out.length);
                const left = Math.floor(total / 2);
                out = pad.repeat(left) + out + pad.repeat(total - left);
              } else out = out.padEnd(w, pad);
            }
          }
          return out;
        });

      case 'IdentifierExpr':
        return this._getIdentifierValue(expr.name, expr.line);

      case 'FieldSymbolExpr': {
        const [fsRoot, ...parts] = expr.name.split('-');
        const fs = this.fieldSymbols.get(fsRoot);
        if (!fs) throw new AbapRuntimeError(`Field symbol ${fsRoot} is not assigned`, expr.line, 'GETWA_NOT_ASSIGNED');
        let cur = fs.get();
        for (const p of parts) cur = cur?.[p];
        return cur;
      }

      case 'UnaryExpr': {
        const v = this._evalExpr(expr.operand);
        if (expr.op === '-') return -Number(v);
        if (expr.op === '+') return +Number(v);
        if (expr.op === 'NOT') return !this._isTruthy(v);
        return v;
      }

      case 'BinaryExpr': {
        const l = this._evalExpr(expr.left);
        const r = this._evalExpr(expr.right);
        switch (expr.op) {
          case '+': return Number(l) + Number(r);
          case '-': return Number(l) - Number(r);
          case '*': return Number(l) * Number(r);
          case '/':
            if (Number(r) === 0) throw new AbapRuntimeError('Division by zero', expr.line, 'COMPUTE_INT_ZERODIVIDE', 'CX_SY_ZERODIVIDE');
            return Number(l) / Number(r);
          case 'DIV':
            if (Number(r) === 0) throw new AbapRuntimeError('Division by zero', expr.line, 'COMPUTE_INT_ZERODIVIDE', 'CX_SY_ZERODIVIDE');
            return Math.trunc(Number(l) / Number(r));
          case 'MOD': return Number(l) % Number(r);
          case '**': return Math.pow(Number(l), Number(r));
          case '&&': return String(l ?? '') + String(r ?? '');
          case '=': return l == r;
          case '<>': return l != r;
          case '<': return Number(l) < Number(r);
          case '<=': return Number(l) <= Number(r);
          case '>': return Number(l) > Number(r);
          case '>=': return Number(l) >= Number(r);
          case 'CS': return String(l ?? '').toUpperCase().includes(String(r ?? '').toUpperCase());
          case 'AND': return this._isTruthy(l) && this._isTruthy(r);
          case 'OR': return this._isTruthy(l) || this._isTruthy(r);
        }
        return false;
      }

      case 'IsCheckExpr': {
        let res = false;
        if (expr.predicate === 'ASSIGNED') {
          res = expr.target.type === 'FieldSymbolExpr' && Boolean(this.fieldSymbols.get(expr.target.name));
        } else if (expr.predicate === 'BOUND') {
          const v = this._evalExpr(expr.target);
          res = Boolean(v && typeof v === 'object' && v.__className);
        } else if (expr.predicate === 'INITIAL') {
          const v = this._evalExpr(expr.target);
          res = v === '' || v === 0 || v === null || v === undefined || (Array.isArray(v) && v.length === 0);
        }
        return expr.negated ? !res : res;
      }

      case 'BetweenExpr': {
        const v = Number(this._evalExpr(expr.target));
        return v >= Number(this._evalExpr(expr.low)) && v <= Number(this._evalExpr(expr.high));
      }

      case 'FuncCallExpr': {
        const args = expr.args.positional.map((a) => this._evalExpr(a));
        const named = {};
        for (const [k, vExpr] of Object.entries(expr.args.named || {})) named[k] = this._evalExpr(vExpr);
        const fn = expr.name;
        if (fn === 'STRLEN') return String(args[0] ?? named.VAL ?? '').length;
        if (fn === 'NUMOFCHAR') return String(args[0] ?? named.VAL ?? '').trimEnd().length;
        if (fn === 'LINES') return Array.isArray(args[0]) ? args[0].length : 0;
        if (fn === 'TO_UPPER') return String(args[0] ?? named.VAL ?? '').toUpperCase();
        if (fn === 'TO_LOWER') return String(args[0] ?? named.VAL ?? '').toLowerCase();
        if (fn === 'ABS') return Math.abs(Number(args[0] ?? 0));
        if (fn === 'ROUND') return Number(Number(args[0] ?? named.VAL ?? 0).toFixed(Number(args[1] ?? named.DEC ?? 0)));
        if (fn === 'CONDENSE') return String(args[0] ?? named.VAL ?? '').trim().replace(/\s+/g, ' ');
        if (fn === 'SUBSTRING') {
          const s = String(named.VAL ?? args[0] ?? '');
          const off = Number(named.OFF ?? args[1] ?? 0);
          const len = named.LEN !== undefined ? Number(named.LEN) : args[2] !== undefined ? Number(args[2]) : undefined;
          return len !== undefined ? s.slice(off, off + len) : s.slice(off);
        }
        if (fn === 'CONCAT_LINES_OF') {
          const tab = named.TABLE ?? args[0] ?? [];
          const sep = String(named.SEP ?? args[1] ?? '');
          return Array.isArray(tab) ? tab.join(sep) : '';
        }
        if (fn === 'MATCHES') {
          const val = String(named.VAL ?? args[0] ?? '');
          const pcre = String(named.PCRE ?? named.REGEX ?? args[1] ?? '');
          return new RegExp(`^(?:${pcre})$`).test(val);
        }
        if (fn === 'COUNT') {
          const val = String(named.VAL ?? args[0] ?? '');
          const sub = String(named.SUB ?? named.REGEX ?? args[1] ?? '');
          if (!sub) return 0;
          return named.REGEX ? (val.match(new RegExp(sub, 'g')) || []).length : val.split(sub).length - 1;
        }
        throw new AbapRuntimeError(`Unknown built-in function "${fn}"`, expr.line, 'FUNC_UNKNOWN');
      }

      case 'TableExpr': {
        const tab = this._evalExpr(expr.table);
        if (!Array.isArray(tab)) throw new AbapRuntimeError('Table expression target is not an internal table', expr.line);
        const toks = expr.selectorTokens;
        const eqIdx = toks.findIndex((t) => t.value === '=');
        let row;
        if (eqIdx === -1) {
          const idx = Number(this._evalExpr(parseExpression(toks))) - 1;
          row = tab[idx];
        } else {
          const field = toks[0].upper;
          const val = this._evalExpr(parseExpression(toks.slice(eqIdx + 1)));
          row = tab.find((r) => r && r[field] == val);
        }
        if (row === undefined) throw new AbapRuntimeError('Table line not found in table expression', expr.line, 'ITAB_LINE_NOT_FOUND', 'CX_SY_ITAB_LINE_NOT_FOUND');
        return row;
      }

      case 'ConstructorExpr': {
        const op = expr.operator;
        if (op === 'CONV' || op === 'CAST') {
          const innerVal = this._evalExpr(parseExpression(expr.innerTokens));
          return coerceForType(innerVal, { typeName: expr.typeName });
        }
        if (op === 'NEW') {
          const named = {};
          const toks = expr.innerTokens;
          let i = 0;
          while (i < toks.length) {
            if (toks[i].type === 'IDENT' && toks[i + 1]?.value === '=') {
              const k = toks[i].upper;
              i += 2;
              const vToks = [];
              while (i < toks.length && !(toks[i].type === 'IDENT' && toks[i + 1]?.value === '=')) vToks.push(toks[i++]);
              named[k] = parseExpression(vToks);
            } else {
              i++;
            }
          }
          return this._instantiateClass(expr.typeName, named, expr.line);
        }
        if (op === 'COND') {
          // COND #( WHEN cond THEN val ... ELSE val )
          const toks = expr.innerTokens;
          let i = 0;
          while (i < toks.length) {
            if (toks[i].upper === 'WHEN') {
              const thenIdx = toks.findIndex((t, idx) => idx > i && t.upper === 'THEN');
              const nextKw = toks.findIndex((t, idx) => idx > thenIdx && (t.upper === 'WHEN' || t.upper === 'ELSE'));
              const condVal = this._evalExpr(parseExpression(toks.slice(i + 1, thenIdx)));
              const endIdx = nextKw === -1 ? toks.length : nextKw;
              if (this._isTruthy(condVal)) return this._evalExpr(parseExpression(toks.slice(thenIdx + 1, endIdx)));
              i = endIdx;
            } else if (toks[i].upper === 'ELSE') {
              return this._evalExpr(parseExpression(toks.slice(i + 1)));
            } else {
              i++;
            }
          }
          return '';
        }
        if (op === 'SWITCH') {
          const toks = expr.innerTokens;
          const firstWhen = toks.findIndex((t) => t.upper === 'WHEN');
          const disc = this._evalExpr(parseExpression(toks.slice(0, firstWhen)));
          let i = firstWhen;
          while (i < toks.length) {
            if (toks[i].upper === 'WHEN') {
              const thenIdx = toks.findIndex((t, idx) => idx > i && t.upper === 'THEN');
              const nextKw = toks.findIndex((t, idx) => idx > thenIdx && (t.upper === 'WHEN' || t.upper === 'ELSE'));
              const wVal = this._evalExpr(parseExpression(toks.slice(i + 1, thenIdx)));
              const endIdx = nextKw === -1 ? toks.length : nextKw;
              if (disc == wVal) return this._evalExpr(parseExpression(toks.slice(thenIdx + 1, endIdx)));
              i = endIdx;
            } else if (toks[i].upper === 'ELSE') {
              return this._evalExpr(parseExpression(toks.slice(i + 1)));
            } else {
              i++;
            }
          }
          return '';
        }
        if (op === 'VALUE') {
          const obj = {};
          const toks = expr.innerTokens;
          let i = 0;
          while (i < toks.length) {
            if (toks[i].type === 'IDENT' && toks[i + 1]?.value === '=') {
              const k = toks[i].upper;
              i += 2;
              const vToks = [];
              while (i < toks.length && !(toks[i].type === 'IDENT' && toks[i + 1]?.value === '=')) vToks.push(toks[i++]);
              obj[k] = this._evalExpr(parseExpression(vToks));
            } else {
              i++;
            }
          }
          return obj;
        }
        if (op === 'CORRESPONDING') {
          const src = this._evalExpr(parseExpression(expr.innerTokens));
          return src && typeof src === 'object' ? structuredClone(src) : src;
        }
        if (op === 'REDUCE') {
          // REDUCE i( INIT s = 0 FOR x IN itab NEXT s = s + x )
          const toks = expr.innerTokens;
          const initIdx = toks.findIndex((t) => t.upper === 'INIT');
          const forIdx = toks.findIndex((t) => t.upper === 'FOR');
          const inIdx = toks.findIndex((t, idx) => idx > forIdx && t.upper === 'IN');
          const nextIdx = toks.findIndex((t, idx) => idx > inIdx && t.upper === 'NEXT');
          if (initIdx === -1 || forIdx === -1 || inIdx === -1 || nextIdx === -1) return 0;
          const accName = toks[initIdx + 1].upper;
          const accEq = toks.findIndex((t, idx) => idx > initIdx && t.value === '=');
          let accVal = this._evalExpr(parseExpression(toks.slice(accEq + 1, forIdx)));
          const iterName = toks[forIdx + 1].upper;
          const itabVal = this._evalExpr(parseExpression(toks.slice(inIdx + 1, nextIdx)));
          const nextEq = toks.findIndex((t, idx) => idx > nextIdx && t.value === '=');
          const nextExpr = parseExpression(toks.slice(nextEq + 1));

          const redScope = new Map(this.callStack[this.callStack.length - 1].scope);
          this.callStack.push({ name: 'REDUCE', line: expr.line, scope: redScope, self: null });
          try {
            for (const row of Array.isArray(itabVal) ? itabVal : []) {
              redScope.set(accName, { value: accVal, spec: { typeName: 'ANY' } });
              redScope.set(iterName, { value: row, spec: { typeName: 'ANY' } });
              accVal = this._evalExpr(nextExpr);
            }
          } finally {
            this.callStack.pop();
          }
          return accVal;
        }
        if (op === 'FILTER') {
          // FILTER #( itab WHERE col = val )
          const toks = expr.innerTokens;
          const whereIdx = toks.findIndex((t) => t.upper === 'WHERE');
          const itab = this._evalExpr(parseExpression(whereIdx !== -1 ? toks.slice(0, whereIdx) : toks));
          if (!Array.isArray(itab) || whereIdx === -1) return itab || [];
          const condExpr = parseExpression(toks.slice(whereIdx + 1));
          return itab.filter((row) => this._evalRowWhere(condExpr, row));
        }
        return null;
      }

      case 'MemberAccessExpr': {
        if (expr.op === '=>') {
          const cls = this.classes.get(expr.receiver.name);
          return cls?.staticData.get(expr.member)?.value;
        }
        const obj = this._evalExpr(expr.receiver);
        if (!obj || typeof obj !== 'object') throw new AbapRuntimeError(`Null object reference accessing ${expr.member}`, expr.line, 'OBJECTS_OBJREF_NOT_ASSIGNED');
        return obj[expr.member];
      }

      case 'MethodCallExpr': {
        return this._invokeMethodSync(expr);
      }
    }
    return null;
  }

  _instantiateClass(className, exportingNamed, line) {
    const cls = this.classes.get(className);
    if (!cls) throw new AbapRuntimeError(`Class "${className}" not found`, line, 'CLASS_NOT_FOUND');

    const instance = { __className: className };
    // Initialize attributes from inheritance chain (root -> child)
    const chain = this._getClassChain(className);
    for (const c of chain) {
      for (const sec of ['PUBLIC', 'PROTECTED', 'PRIVATE']) {
        for (const m of c.def?.sections[sec] || []) {
          if (m.type === 'VarDecl' && m.kind === 'DATA') {
            instance[m.name] = this._initialValueForSpec(m);
          }
        }
      }
    }

    // Run constructor if defined
    const ctor = this._findMethodInHierarchy(className, 'CONSTRUCTOR');
    if (ctor) {
      this._executeMethodBodySync(ctor.className, ctor.method, ctor.sig, instance, { positional: [], named: exportingNamed || {} }, line);
    }
    return instance;
  }

  _invokeMethodSync(expr) {
    if (expr.op === '=>') {
      const clsName = expr.receiver.name;
      // Built-in Released ABAP Cloud APIs: CL_ABAP_CONTEXT_INFO & CL_ABAP_UNIT_ASSERT
      if (clsName === 'CL_ABAP_CONTEXT_INFO') {
        if (expr.method === 'GET_USER_TECHNICAL_NAME') return this.authContext?.user || this.sy.UNAME;
        if (expr.method === 'GET_SYSTEM_DATE') return this.sy.DATUM;
        if (expr.method === 'GET_SYSTEM_TIME') return this.sy.UZEIT;
        if (expr.method === 'GET_USER_TIME_ZONE') return 'UTC';
      }
      if (clsName === 'CL_ABAP_UNIT_ASSERT') {
        const named = {};
        for (const [k, v] of Object.entries(expr.args.named || {})) named[k] = this._evalExpr(v);
        const pos = (expr.args.positional || []).map((a) => this._evalExpr(a));
        const act = named.ACT !== undefined ? named.ACT : pos[0];
        const exp = named.EXP !== undefined ? named.EXP : pos[1];
        const msg = named.MSG || '';
        if (expr.method === 'ASSERT_EQUALS' && act != exp) {
          throw new AbapRuntimeError(`Assertion failed: expected "${exp}" but got "${act}"${msg ? ' — ' + msg : ''}`, expr.line, 'AUNIT_ASSERT_FAIL');
        }
        if (expr.method === 'ASSERT_TRUE' && !this._isTruthy(act)) {
          throw new AbapRuntimeError(`ASSERT_TRUE failed${msg ? ' — ' + msg : ''}`, expr.line, 'AUNIT_ASSERT_FAIL');
        }
        if (expr.method === 'ASSERT_FALSE' && this._isTruthy(act)) {
          throw new AbapRuntimeError(`ASSERT_FALSE failed${msg ? ' — ' + msg : ''}`, expr.line, 'AUNIT_ASSERT_FAIL');
        }
        if (expr.method === 'ASSERT_INITIAL' && this._isTruthy(act)) {
          throw new AbapRuntimeError(`ASSERT_INITIAL failed: got "${act}"`, expr.line, 'AUNIT_ASSERT_FAIL');
        }
        if (expr.method === 'ASSERT_NOT_INITIAL' && !this._isTruthy(act)) {
          throw new AbapRuntimeError(`ASSERT_NOT_INITIAL failed`, expr.line, 'AUNIT_ASSERT_FAIL');
        }
        if (expr.method === 'ASSERT_BOUND' && !(act && typeof act === 'object' && act.__className)) {
          throw new AbapRuntimeError(`ASSERT_BOUND failed`, expr.line, 'AUNIT_ASSERT_FAIL');
        }
        if (expr.method === 'FAIL') {
          throw new AbapRuntimeError(`Test failed: ${msg || 'Explicit FAIL'}`, expr.line, 'AUNIT_ASSERT_FAIL');
        }
        return null;
      }

      const found = this._findMethodInHierarchy(clsName, expr.method);
      if (!found) throw new AbapRuntimeError(`Static method ${clsName}=>${expr.method} not found`, expr.line);
      return this._executeMethodBodySync(found.className, found.method, found.sig, null, expr.args, expr.line);
    }

    const receiver = this._evalExpr(expr.receiver);
    if (!receiver || typeof receiver !== 'object') {
      throw new AbapRuntimeError(`Null object reference calling ->${expr.method}`, expr.line, 'OBJECTS_OBJREF_NOT_ASSIGNED');
    }
    // Built-in host objects (e.g. out->write( data ), lx_err->get_text( ))
    if (typeof receiver[expr.method] === 'function') {
      const posArgs = (expr.args.positional || []).map((a) => this._evalExpr(a));
      const namedArgs = {};
      for (const [k, v] of Object.entries(expr.args.named || {})) namedArgs[k] = this._evalExpr(v);
      const firstVal = posArgs.length > 0 ? posArgs[0] : namedArgs.DATA ?? Object.values(namedArgs)[0];
      return receiver[expr.method](firstVal, namedArgs);
    }

    let searchClass = receiver.__className;
    if (expr.receiver.type === 'IdentifierExpr' && expr.receiver.name === 'SUPER') {
      const curCls = this.classes.get(receiver.__className);
      searchClass = curCls?.def?.superClass || receiver.__className;
    }

    const found = this._findMethodInHierarchy(searchClass, expr.method);
    if (!found) throw new AbapRuntimeError(`Method ${searchClass}->${expr.method} not found`, expr.line, 'METHOD_NOT_FOUND');
    return this._executeMethodBodySync(found.className, found.method, found.sig, receiver, expr.args, expr.line);
  }

  _executeMethodBodySync(className, methodAst, sig, instance, callArgs, line) {
    const methodScope = new Map();
    const importing = sig?.params?.importing || [];
    importing.forEach((p, idx) => {
      let val;
      if (callArgs.named && callArgs.named[p.name]) val = this._evalExpr(callArgs.named[p.name]);
      else if (callArgs.positional && callArgs.positional[idx]) val = this._evalExpr(callArgs.positional[idx]);
      else if (p.defaultExpr) val = this._evalExpr(p.defaultExpr);
      else val = defaultValueForType(p.typeName);
      methodScope.set(p.name, { value: val, spec: { typeName: p.typeName } });
    });

    if (sig?.params?.returning) {
      const r = sig.params.returning;
      methodScope.set(r.name, { value: defaultValueForType(r.typeName), spec: { typeName: r.typeName } });
    }

    const key = `${className}=>${methodAst.name}`;
    this.profiler.methodCalls[key] = (this.profiler.methodCalls[key] || 0) + 1;

    this.callStack.push({ name: key, line: methodAst.line, scope: methodScope, self: instance });
    const gen = this._execBlock(methodAst.body);
    let step = gen.next();
    while (!step.done) {
      step = gen.next();
    }
    this.callStack.pop();

    if (sig?.params?.returning) {
      return methodScope.get(sig.params.returning.name)?.value;
    }
    return null;
  }

  _getClassChain(className) {
    const chain = [];
    let cur = this.classes.get(className);
    const seen = new Set();
    while (cur && !seen.has(cur.def?.name)) {
      seen.add(cur.def?.name);
      chain.unshift(cur);
      cur = cur.def?.superClass ? this.classes.get(cur.def.superClass) : null;
    }
    return chain;
  }

  _findMethodInHierarchy(className, methodName) {
    let curName = className;
    const seen = new Set();
    let foundMethod = null;
    let foundClassName = null;
    let foundSig = null;
    while (curName && !seen.has(curName)) {
      seen.add(curName);
      const cls = this.classes.get(curName);
      if (!cls) break;
      if (!foundMethod && cls.impl.has(methodName)) {
        foundMethod = cls.impl.get(methodName);
        foundClassName = curName;
      }
      for (const sec of ['PUBLIC', 'PROTECTED', 'PRIVATE']) {
        const s = (cls.def?.sections[sec] || []).find((m) => m.type === 'MethodSig' && m.name === methodName);
        if (s) {
          const hasParams = s.params.importing.length || s.params.exporting.length || s.params.changing.length || s.params.returning;
          if (hasParams) foundSig = s;
          else if (!foundSig) foundSig = s;
        }
      }
      curName = cls.def?.superClass;
    }
    return foundMethod ? { className: foundClassName, method: foundMethod, sig: foundSig } : null;
  }

  // ==================== VARIABLE & SCOPE HELPERS ====================
  _lookupVar(name, line) {
    const frame = this.callStack[this.callStack.length - 1];
    if (frame.scope.has(name)) return frame.scope.get(name);
    if (frame.self && name in frame.self) {
      return {
        get value() { return frame.self[name]; },
        set value(v) { frame.self[name] = v; },
        spec: { typeName: 'ANY' },
      };
    }
    if (this.globalScope.has(name)) return this.globalScope.get(name);
    throw new AbapRuntimeError(`Undeclared variable "${name}"`, line, 'UNDECLARED_VAR');
  }

  _getIdentifierValue(name, line) {
    if (name.startsWith('SY-')) return this.sy[name.slice(3)];
    const frame = this.callStack[this.callStack.length - 1];
    if (name === 'ME' || name === 'THIS' || name === 'SUPER') return frame.self;

    if (name.includes('-')) {
      const parts = name.split('-');
      let cur = this._lookupVar(parts[0], line).value;
      for (let i = 1; i < parts.length; i++) {
        if (cur === null || cur === undefined || typeof cur !== 'object') {
          throw new AbapRuntimeError(`Cannot read component "${parts[i]}" of "${parts[0]}"`, line, 'STRUCT_COMP_ERROR');
        }
        cur = cur[parts[i]];
      }
      return cur;
    }

    return this._lookupVar(name, line).value;
  }

  _setIdentifierValue(name, value, line) {
    const frame = this.callStack[this.callStack.length - 1];
    if (name.includes('-')) {
      const parts = name.split('-');
      const rootEntry = this._lookupVar(parts[0], line);
      let cur = rootEntry.value;
      if (!cur || typeof cur !== 'object') {
        cur = {};
        rootEntry.value = cur;
      }
      for (let i = 1; i < parts.length - 1; i++) {
        if (!cur[parts[i]] || typeof cur[parts[i]] !== 'object') cur[parts[i]] = {};
        cur = cur[parts[i]];
      }
      cur[parts[parts.length - 1]] = value;
      return;
    }

    if (frame.self && name in frame.self && !frame.scope.has(name)) {
      frame.self[name] = value;
      return;
    }
    const entry = this._lookupVar(name, line);
    entry.value = coerceForType(value, entry.spec);
  }

  _assignTarget(lhsExpr, val, line) {
    if (lhsExpr.type === 'IdentifierExpr') {
      this._setIdentifierValue(lhsExpr.name, val, line);
    } else if (lhsExpr.type === 'FieldSymbolExpr') {
      const [fsRoot, ...parts] = lhsExpr.name.split('-');
      const fs = this.fieldSymbols.get(fsRoot);
      if (!fs) throw new AbapRuntimeError(`Field symbol ${fsRoot} is not assigned`, line, 'GETWA_NOT_ASSIGNED');
      if (parts.length === 0) {
        fs.set(val);
      } else {
        let cur = fs.get();
        for (let i = 0; i < parts.length - 1; i++) cur = cur[parts[i]];
        cur[parts[parts.length - 1]] = val;
      }
    } else if (lhsExpr.type === 'MemberAccessExpr') {
      if (lhsExpr.op === '=>') {
        const cls = this.classes.get(lhsExpr.receiver.name);
        if (cls?.staticData.has(lhsExpr.member)) cls.staticData.get(lhsExpr.member).value = val;
      } else {
        const obj = this._evalExpr(lhsExpr.receiver);
        if (obj && typeof obj === 'object') obj[lhsExpr.member] = val;
      }
    } else {
      throw new AbapRuntimeError('Invalid assignment target', line, 'INVALID_ASSIGNMENT');
    }
  }

  _initialValueForSpec(spec) {
    if (!spec) return '';
    if (spec.isTable) return [];
    if (spec.isRefTo) return null;
    if (spec.valueExpr) return coerceForType(this._evalExpr(spec.valueExpr), spec);

    const tDef = this.types.get(spec.typeName);
    if (tDef?.kind === 'STRUCT') {
      const obj = {};
      for (const f of tDef.fields) obj[f.name] = this._initialValueForSpec(f);
      return obj;
    }
    if (tDef?.kind === 'TTYP') return [];
    if (this.dictionary[spec.typeName]?.fields) {
      const obj = {};
      for (const f of this.dictionary[spec.typeName].fields) obj[f.name] = defaultValueForType(f.type, f.length);
      return obj;
    }
    if (this.localDb.getTables()[spec.typeName]) {
      const obj = {};
      for (const c of this.localDb.getTables()[spec.typeName].columns) obj[c.name] = defaultValueForType(c.type, c.length);
      return obj;
    }
    return defaultValueForType(spec.typeName, spec.length);
  }

  _evalRowWhere(expr, row) {
    // Temporarily expose row columns in a child scope for LOOP AT ... WHERE col = val
    const rowScope = new Map(this.callStack[this.callStack.length - 1].scope);
    if (row && typeof row === 'object') {
      for (const [k, v] of Object.entries(row)) {
        rowScope.set(k.toUpperCase(), { value: v, spec: { typeName: 'ANY' } });
      }
    }
    this.callStack.push({ name: 'WHERE', line: expr.line, scope: rowScope, self: null });
    try {
      return this._isTruthy(this._evalExpr(expr));
    } finally {
      this.callStack.pop();
    }
  }

  _sortBySpec(tabEntry) {
    const keys = tabEntry.spec?.keyFields || [];
    if (keys.length === 0) return;
    tabEntry.value.sort((a, b) => {
      for (const k of keys) {
        if ((a?.[k] ?? '') < (b?.[k] ?? '')) return -1;
        if ((a?.[k] ?? '') > (b?.[k] ?? '')) return 1;
      }
      return 0;
    });
  }

  _isTruthy(v) {
    return Boolean(v) && v !== '' && v !== 0 && v !== false;
  }

  _flushOutput() {
    if (this.currentOutputBuffer !== '') {
      this.outputLines.push({ text: this.currentOutputBuffer, format: { ...this.currentFormat } });
      this.currentOutputBuffer = '';
    }
  }
}
