import { parseAbap } from './parser.js';
import { validateAbapCloudCompliance, RELEASED_API_REGISTRY } from './cloudValidator.js';

export const ELEMENTARY_TYPES = new Set([
  'I', 'INT1', 'INT2', 'INT4', 'INT8', 'F', 'P', 'C', 'N', 'STRING', 'X', 'XSTRING',
  'D', 'T', 'UTCLONG', 'DECFLOAT16', 'DECFLOAT34', 'ABAP_BOOL', 'ANY', 'CHAR', 'NUMC', 'DEC', 'CURR', 'QUAN', 'DATS', 'TIMS',
]);

/**
 * ABAP Elementary Type Addition Rules (Type-Aware Semantic Matrix).
 * Drives validation for DECIMALS, LENGTH, and VALUE/DEFAULT compatibility without hardcoding single examples.
 */
export const ELEMENTARY_TYPE_RULES = {
  I: { allowLength: false, allowDecimals: false, numeric: 'INT', desc: '4-byte signed integer' },
  INT1: { allowLength: false, allowDecimals: false, numeric: 'INT', desc: '1-byte integer' },
  INT2: { allowLength: false, allowDecimals: false, numeric: 'INT', desc: '2-byte integer' },
  INT4: { allowLength: false, allowDecimals: false, numeric: 'INT', desc: '4-byte signed integer' },
  INT8: { allowLength: false, allowDecimals: false, numeric: 'INT', desc: '8-byte signed integer' },
  F: { allowLength: false, allowDecimals: false, numeric: 'FLOAT', desc: '8-byte binary floating point' },
  DECFLOAT16: { allowLength: false, allowDecimals: false, numeric: 'FLOAT', desc: '16-digit decimal floating point' },
  DECFLOAT34: { allowLength: false, allowDecimals: false, numeric: 'FLOAT', desc: '34-digit decimal floating point' },
  P: { allowLength: true, maxLength: 16, allowDecimals: true, maxDecimals: 14, numeric: 'DEC', desc: 'packed decimal number' },
  DEC: { allowLength: true, maxLength: 16, allowDecimals: true, maxDecimals: 14, numeric: 'DEC', desc: 'packed decimal number' },
  CURR: { allowLength: true, maxLength: 16, allowDecimals: true, maxDecimals: 14, numeric: 'DEC', desc: 'currency amount' },
  QUAN: { allowLength: true, maxLength: 16, allowDecimals: true, maxDecimals: 14, numeric: 'DEC', desc: 'quantity field' },
  C: { allowLength: true, maxLength: 65535, allowDecimals: false, numeric: null, desc: 'fixed-length character field' },
  CHAR: { allowLength: true, maxLength: 65535, allowDecimals: false, numeric: null, desc: 'fixed-length character field' },
  N: { allowLength: true, maxLength: 65535, allowDecimals: false, numeric: null, desc: 'numeric text field' },
  NUMC: { allowLength: true, maxLength: 65535, allowDecimals: false, numeric: null, desc: 'numeric text field' },
  X: { allowLength: true, maxLength: 65535, allowDecimals: false, numeric: null, desc: 'fixed-length byte field' },
  STRING: { allowLength: false, allowDecimals: false, numeric: null, desc: 'dynamic-length character string' },
  XSTRING: { allowLength: false, allowDecimals: false, numeric: null, desc: 'dynamic-length byte string' },
  D: { allowLength: false, allowDecimals: false, numeric: null, desc: 'fixed 8-char date (YYYYMMDD)' },
  DATS: { allowLength: false, allowDecimals: false, numeric: null, desc: 'fixed 8-char date (YYYYMMDD)' },
  T: { allowLength: false, allowDecimals: false, numeric: null, desc: 'fixed 6-char time (HHMMSS)' },
  TIMS: { allowLength: false, allowDecimals: false, numeric: null, desc: 'fixed 6-char time (HHMMSS)' },
  UTCLONG: { allowLength: false, allowDecimals: false, numeric: null, desc: 'UTC timestamp' },
  ABAP_BOOL: { allowLength: false, allowDecimals: false, numeric: null, desc: 'boolean flag (CHAR 1)' },
};

/**
 * Extract ABAP Doc ("!) comments mapped to the line immediately following them.
 */
export function extractAbapDocs(source) {
  const docs = {};
  const lines = String(source || '').split(/\r?\n/);
  let buf = [];
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (trimmed.startsWith('"!')) {
      buf.push(trimmed.slice(2).trim());
    } else if (trimmed && buf.length > 0) {
      docs[i + 1] = buf.join('\n');
      buf = [];
    } else if (!trimmed) {
      buf = [];
    }
  }
  return docs;
}

/**
 * AST-Based ABAP Semantic Analyzer.
 * Supports MODE A (CLASSIC_ABAP) and MODE B (ABAP_CLOUD).
 */
export function semanticAnalyze(source, { dictionary = null, dbTables = null, languageMode = 'CLASSIC_ABAP' } = {}) {
  const diagnostics = [];
  const abapDocs = extractAbapDocs(source);
  const symbols = {
    report: null,
    variables: [],
    types: [],
    forms: [],
    classes: [],
    methods: [],
    abapDocs,
  };

  // Run profile compliance validator for ABAP_CLOUD and STANDARD_ABAP modes
  if (languageMode === 'ABAP_CLOUD' || languageMode === 'STANDARD_ABAP') {
    const cloudCheck = validateAbapCloudCompliance(source, languageMode);
    diagnostics.push(...cloudCheck.findings);
  }

  let ast;
  try {
    ast = parseAbap(source);
  } catch (err) {
    const col = err.column || 1;
    diagnostics.push({
      severity: 'ERROR',
      line: err.line || 1,
      column: col,
      endColumn: col + 12,
      code: err.code || 'SYN000',
      message: err.message,
      explanation: 'Syntax or lexical error detected by the ABAP parser.',
      suggestion: err.code === 'SYN001'
        ? 'Terminate the statement with a period ".".'
        : err.code === 'SYN002'
          ? 'Ensure every opening "(" or "[" has a matching closing ")" or "]".'
          : err.code === 'BLK010'
            ? 'Remove the stray closing keyword or add the matching opening block (IF, LOOP, DO, CASE, FORM, CLASS, METHOD, TRY).'
            : 'Check statement syntax, keywords, quotes, and punctuation.',
    });
    return { ok: false, errors: 1, warnings: 0, diagnostics, ast: null, symbols };
  }

  const declaredTypes = new Map(); // name -> { kind, fields? }
  const declaredClasses = new Map(); // name -> ClassDef
  const declaredForms = new Map(); // name -> FormDecl
  const globalVars = new Map(); // name -> { kind, typeName, isTable, isRefTo, line, fields? }
  const declaredFS = new Set();

  // Register released SAP standard classes & interfaces
  for (const apiName of Object.keys(RELEASED_API_REGISTRY)) {
    declaredTypes.set(apiName.toUpperCase(), { kind: RELEASED_API_REGISTRY[apiName].kind });
  }

  // Register DDIC types & local DB tables as known types
  if (dictionary) {
    for (const [k, v] of Object.entries(dictionary)) {
      declaredTypes.set(k.toUpperCase(), v);
    }
  }
  if (dbTables) {
    for (const [tName, tDef] of Object.entries(dbTables)) {
      declaredTypes.set(tName.toUpperCase(), {
        kind: 'TABL',
        fields: new Set((tDef.columns || []).map((c) => c.name.toUpperCase())),
      });
    }
  }

  let hasHeader = false;

  // Pass 1: collect types, classes, forms, global declarations
  for (const stmt of ast.statements) {
    if (stmt.type === 'ProgramHeader') {
      hasHeader = true;
      symbols.report = { name: stmt.name, line: stmt.line };
    } else if (stmt.type === 'TypesStructDecl') {
      const fields = new Set(stmt.fields.map((f) => f.name));
      declaredTypes.set(stmt.name, { kind: 'STRUCT', fields, fieldSpecs: stmt.fields });
      symbols.types.push({ name: stmt.name, line: stmt.line });
    } else if (stmt.type === 'TypesDecl') {
      declaredTypes.set(stmt.name, { kind: stmt.isTable ? 'TTYP' : 'ELEM', baseType: stmt.typeName });
      symbols.types.push({ name: stmt.name, line: stmt.line });
    } else if (stmt.type === 'ClassDef') {
      hasHeader = true;
      declaredClasses.set(stmt.name, stmt);
      declaredTypes.set(stmt.name, { kind: 'CLASS' });
      symbols.classes.push({ name: stmt.name, kind: 'DEFINITION', line: stmt.line });
    } else if (stmt.type === 'InterfaceDef') {
      declaredTypes.set(stmt.name, { kind: 'INTERFACE' });
    } else if (stmt.type === 'ClassImpl') {
      symbols.classes.push({ name: stmt.name, kind: 'IMPLEMENTATION', line: stmt.line });
      for (const m of stmt.methods) symbols.methods.push({ name: `${stmt.name}=>${m.name}`, line: m.line });
    } else if (stmt.type === 'FormDecl') {
      declaredForms.set(stmt.name, stmt);
      symbols.forms.push({ name: stmt.name, line: stmt.line });
    }
  }

  if (!hasHeader && source.trim().length > 0) {
    diagnostics.push({
      severity: 'WARNING',
      line: 1,
      column: 1,
      code: 'SEM001',
      message: 'Program does not start with a REPORT or PROGRAM statement',
    });
  }

  function isKnownType(tName, scopeVars) {
    if (!tName) return false;
    const u = tName.toUpperCase();
    return (
      ELEMENTARY_TYPES.has(u) ||
      declaredTypes.has(u) ||
      declaredClasses.has(u) ||
      u.startsWith('CX_') ||
      scopeVars.has(u)
    );
  }

  function getStructFields(varInfo) {
    if (!varInfo) return null;
    if (varInfo.fields) return varInfo.fields;
    const t = declaredTypes.get(varInfo.typeName);
    return t?.fields || null;
  }

  function checkExpr(expr, scopeVars, allowUncheckedFields = false) {
    if (!expr) return;
    switch (expr.type) {
      case 'IdentifierExpr': {
        const name = expr.name;
        if (name.startsWith('SY-') || name === 'ME' || name === 'SUPER' || name === 'THIS' || name === 'ABAP_TRUE' || name === 'ABAP_FALSE') {
          return;
        }
        // Component access: ls_emp-address-city
        if (name.includes('-')) {
          const parts = name.split('-');
          const root = parts[0];
          if (!scopeVars.has(root) && !declaredClasses.has(root)) {
            if (!allowUncheckedFields) {
              diagnostics.push({
                severity: 'ERROR',
                line: expr.line,
                column: 1,
                code: 'SEM101',
                message: `Undeclared structure variable "${root}" in "${name}"`,
              });
            }
            return;
          }
          const rootInfo = scopeVars.get(root);
          const fields = getStructFields(rootInfo);
          if (fields && !fields.has(parts[1])) {
            diagnostics.push({
              severity: 'ERROR',
              line: expr.line,
              column: 1,
              code: 'SEM104',
              message: `Undefined structure component "${parts[1]}" on "${root}" (type ${rootInfo.typeName})`,
            });
          }
          return;
        }
        if (!scopeVars.has(name) && !declaredClasses.has(name) && !declaredTypes.has(name)) {
          if (!allowUncheckedFields) {
            diagnostics.push({
              severity: 'ERROR',
              line: expr.line,
              column: 1,
              code: 'SEM101',
              message: `Undeclared variable "${name}"`,
            });
          }
        }
        break;
      }
      case 'FieldSymbolExpr': {
        const fsRoot = expr.name.split('-')[0];
        if (!declaredFS.has(fsRoot) && !scopeVars.has(fsRoot)) {
          diagnostics.push({
            severity: 'ERROR',
            line: expr.line,
            column: 1,
            code: 'SEM105',
            message: `Undeclared field symbol "${fsRoot}"`,
          });
        }
        break;
      }
      case 'BinaryExpr':
        checkExpr(expr.left, scopeVars, allowUncheckedFields);
        checkExpr(expr.right, scopeVars, allowUncheckedFields);
        break;
      case 'UnaryExpr':
        checkExpr(expr.operand, scopeVars, allowUncheckedFields);
        break;
      case 'IsCheckExpr':
        checkExpr(expr.target, scopeVars, allowUncheckedFields);
        break;
      case 'BetweenExpr':
        checkExpr(expr.target, scopeVars, allowUncheckedFields);
        checkExpr(expr.low, scopeVars, allowUncheckedFields);
        checkExpr(expr.high, scopeVars, allowUncheckedFields);
        break;
      case 'FuncCallExpr':
        for (const a of expr.args.positional) checkExpr(a, scopeVars, allowUncheckedFields);
        for (const a of Object.values(expr.args.named)) checkExpr(a, scopeVars, allowUncheckedFields);
        break;
      case 'MethodCallExpr':
        if (
          expr.receiver?.type === 'IdentifierExpr' &&
          expr.receiver.name === 'OUT' &&
          !scopeVars.has('OUT') &&
          !declaredClasses.has('OUT')
        ) {
          diagnostics.push({
            severity: 'ERROR',
            line: expr.line,
            column: 1,
            endColumn: 12,
            code: 'SEM107',
            message: '"OUT->WRITE( )" is not available in this execution context (variable "OUT" is not declared).',
            explanation: 'In ABAP, "out" is only provided inside METHOD if_oo_adt_classrun~main of a class implementing IF_OO_ADT_CLASSRUN. It is not a global variable in Classic ABAP reports.',
            suggestion: languageMode === 'ABAP_CLOUD'
              ? 'Move this call inside METHOD if_oo_adt_classrun~main. of a class implementing IF_OO_ADT_CLASSRUN.'
              : 'In a Classic ABAP report, use WRITE: / ... instead of out->write( ).',
          });
        } else {
          checkExpr(expr.receiver, scopeVars, allowUncheckedFields);
        }
        for (const a of expr.args.positional) checkExpr(a, scopeVars, allowUncheckedFields);
        for (const a of Object.values(expr.args.named)) checkExpr(a, scopeVars, allowUncheckedFields);
        break;
      case 'MemberAccessExpr':
        checkExpr(expr.receiver, scopeVars, allowUncheckedFields);
        break;
      case 'TableExpr':
        checkExpr(expr.table, scopeVars, allowUncheckedFields);
        break;
    }
  }

  function validateTypeAdditions(stmt, declKind = 'DATA') {
    if (stmt.isTable || stmt.isRefTo) return;
    const tUpper = String(stmt.typeName || '').toUpperCase();
    const rule = ELEMENTARY_TYPE_RULES[tUpper];
    const col = stmt.col || 1;
    const endCol = col + Math.max(8, (stmt.name || '').length + 12);

    if (rule) {
      // 1. Validate DECIMALS addition
      if (stmt.decimals !== null && stmt.decimals !== undefined) {
        if (!rule.allowDecimals) {
          diagnostics.push({
            severity: 'ERROR',
            line: stmt.line,
            column: col,
            endColumn: endCol,
            code: 'SEM201',
            message: `DECIMALS is not valid for type "${tUpper}" in declaration of "${stmt.name}".`,
            explanation: `Type "${tUpper}" (${rule.desc}) cannot have a DECIMALS addition. In ABAP, DECIMALS is only valid for packed decimal types (P, DEC, CURR, QUAN).`,
            suggestion: `Use packed type P instead, e.g.: ${declKind} ${stmt.rawName || stmt.name.toLowerCase()} TYPE p LENGTH 8 DECIMALS ${stmt.decimals}.`,
          });
        } else if (!Number.isInteger(stmt.decimals) || stmt.decimals < 0 || stmt.decimals > (rule.maxDecimals ?? 14)) {
          diagnostics.push({
            severity: 'ERROR',
            line: stmt.line,
            column: col,
            endColumn: endCol,
            code: 'SEM203',
            message: `DECIMALS ${stmt.decimals} is out of valid range (0..${rule.maxDecimals ?? 14}) for type "${tUpper}" in "${stmt.name}".`,
            explanation: `Packed decimal types support between 0 and ${rule.maxDecimals ?? 14} decimal places.`,
            suggestion: `Specify DECIMALS between 0 and ${rule.maxDecimals ?? 14}.`,
          });
        } else if (stmt.length !== null && stmt.length !== undefined && stmt.decimals > 2 * stmt.length - 1) {
          diagnostics.push({
            severity: 'ERROR',
            line: stmt.line,
            column: col,
            endColumn: endCol,
            code: 'SEM203',
            message: `DECIMALS ${stmt.decimals} exceeds maximum digits (${2 * stmt.length - 1}) for TYPE ${tUpper} LENGTH ${stmt.length}.`,
            explanation: `A packed field of LENGTH ${stmt.length} bytes holds at most ${2 * stmt.length - 1} digits.`,
            suggestion: `Increase LENGTH or reduce DECIMALS.`,
          });
        }
      }

      // 2. Validate LENGTH addition
      if (stmt.length !== null && stmt.length !== undefined) {
        if (!rule.allowLength) {
          diagnostics.push({
            severity: 'ERROR',
            line: stmt.line,
            column: col,
            endColumn: endCol,
            code: 'SEM202',
            message: `LENGTH is not valid for type "${tUpper}" in declaration of "${stmt.name}".`,
            explanation: `Type "${tUpper}" (${rule.desc}) has a fixed or dynamically managed length and does not accept a LENGTH addition.`,
            suggestion: `Remove LENGTH ${stmt.length} from the declaration of "${stmt.rawName || stmt.name.toLowerCase()}".`,
          });
        } else if (!Number.isInteger(stmt.length) || stmt.length <= 0 || (rule.maxLength && stmt.length > rule.maxLength)) {
          diagnostics.push({
            severity: 'ERROR',
            line: stmt.line,
            column: col,
            endColumn: endCol,
            code: 'SEM203',
            message: `LENGTH ${stmt.length} is out of valid range (1..${rule.maxLength}) for type "${tUpper}" in "${stmt.name}".`,
            explanation: `Type "${tUpper}" requires a positive length up to ${rule.maxLength}.`,
            suggestion: `Use a LENGTH between 1 and ${rule.maxLength}.`,
          });
        }
      }

      // 3. Validate static VALUE / DEFAULT literal compatibility for numeric types
      if (rule.numeric && stmt.valueExpr?.type === 'LiteralExpr' && stmt.valueExpr.valueType === 'STRING') {
        const s = String(stmt.valueExpr.value).trim();
        const valid = rule.numeric === 'INT' ? /^[+-]?\d+$/.test(s) : /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(s);
        if (!valid) {
          diagnostics.push({
            severity: 'ERROR',
            line: stmt.line,
            column: col,
            endColumn: endCol,
            code: 'SEM206',
            message: `Initial value '${stmt.valueExpr.value}' is not a valid ${rule.numeric === 'INT' ? 'integer' : 'numeric'} literal for type "${tUpper}" in "${stmt.name}".`,
            explanation: `Numeric type "${tUpper}" requires a valid numeric literal in VALUE/DEFAULT.`,
            suggestion: rule.numeric === 'INT' ? `Use an integer literal (e.g. VALUE 0).` : `Use a numeric literal (e.g. VALUE '0.00').`,
          });
        }
      }
    }
  }

  function walkBlock(stmts, scopeVars) {
    for (const stmt of stmts) {
      switch (stmt.type) {
        case 'TypesStructDecl': {
          const fields = new Set(stmt.fields.map((f) => f.name));
          declaredTypes.set(stmt.name, { kind: 'STRUCT', fields, fieldSpecs: stmt.fields });
          for (const f of stmt.fields) validateTypeAdditions({ ...f, line: stmt.line, col: stmt.col }, 'TYPES');
          break;
        }
        case 'TypesDecl': {
          validateTypeAdditions(stmt, 'TYPES');
          declaredTypes.set(stmt.name, { kind: stmt.isTable ? 'TTYP' : 'ELEM', baseType: stmt.typeName });
          break;
        }
        case 'VarDecl': {
          if (scopeVars.has(stmt.name)) {
            diagnostics.push({
              severity: 'ERROR',
              line: stmt.line,
              column: stmt.col,
              endColumn: (stmt.col || 1) + stmt.name.length + 6,
              code: 'SEM102',
              message: `Duplicate declaration of "${stmt.name}" (already declared on line ${scopeVars.get(stmt.name).line})`,
              explanation: 'Identifiers must be unique within the same ABAP scope.',
              suggestion: `Rename "${stmt.rawName || stmt.name.toLowerCase()}" or remove the duplicate declaration.`,
            });
          } else {
            if (!isKnownType(stmt.typeName, scopeVars)) {
              diagnostics.push({
                severity: 'ERROR',
                line: stmt.line,
                column: stmt.col,
                endColumn: (stmt.col || 1) + stmt.typeName.length + 10,
                code: 'SEM103',
                message: `Unknown data type "${stmt.typeName}" in declaration of "${stmt.name}"`,
                explanation: `"${stmt.typeName}" is not a built-in ABAP elementary type, local TYPES definition, DDIC object, or declared class.`,
                suggestion: 'Check spelling or declare the type with TYPES before using it.',
              });
            }
            if (stmt.kind === 'CONSTANTS' && !stmt.valueExpr) {
              diagnostics.push({
                severity: 'ERROR',
                line: stmt.line,
                column: stmt.col,
                endColumn: (stmt.col || 1) + stmt.name.length + 12,
                code: 'SEM204',
                message: `CONSTANTS declaration "${stmt.name}" requires a VALUE addition.`,
                explanation: 'In ABAP, every constant must be initialized at declaration time with VALUE <literal>.',
                suggestion: `Add a VALUE clause, e.g.: CONSTANTS ${stmt.rawName || stmt.name.toLowerCase()} TYPE ${stmt.typeName.toLowerCase()} VALUE '...'.`,
              });
            }
            if (stmt.kind === 'PARAMETERS' && stmt.isTable) {
              diagnostics.push({
                severity: 'ERROR',
                line: stmt.line,
                column: stmt.col,
                endColumn: (stmt.col || 1) + stmt.name.length + 14,
                code: 'SEM205',
                message: `PARAMETERS "${stmt.name}" cannot be declared as an internal table.`,
                explanation: 'Selection screen PARAMETERS accept only elementary single values.',
                suggestion: 'Use an elementary type (e.g. TYPE string, TYPE i) or use SELECT-OPTIONS for range tables.',
              });
            }
            validateTypeAdditions(stmt, stmt.kind);
            const info = {
              kind: stmt.kind,
              typeName: stmt.typeName,
              isTable: stmt.isTable,
              isRefTo: stmt.isRefTo,
              line: stmt.line,
            };
            scopeVars.set(stmt.name, info);
            if (scopeVars === globalVars) {
              symbols.variables.push({ name: stmt.name, line: stmt.line, type: stmt.typeName });
            }
          }
          if (stmt.valueExpr) checkExpr(stmt.valueExpr, scopeVars);
          break;
        }
        case 'DataStructDecl': {
          const fields = new Set(stmt.fields.map((f) => f.name));
          scopeVars.set(stmt.name, { kind: 'DATA', typeName: 'STRUCT', isTable: stmt.isTable, fields, line: stmt.line });
          if (scopeVars === globalVars) symbols.variables.push({ name: stmt.name, line: stmt.line, type: 'STRUCTURE' });
          break;
        }
        case 'SelectOptionsDecl': {
          scopeVars.set(stmt.name, { kind: 'SELECT-OPTIONS', typeName: 'RANGE', isTable: true, line: stmt.line });
          break;
        }
        case 'FieldSymbolDecl': {
          declaredFS.add(stmt.name);
          scopeVars.set(stmt.name, { kind: 'FIELD-SYMBOL', typeName: stmt.typeName, line: stmt.line });
          break;
        }
        case 'InlineDataAssign': {
          checkExpr(stmt.expr, scopeVars);
          scopeVars.set(stmt.name, { kind: stmt.isFinal ? 'FINAL' : 'DATA', typeName: 'ANY', line: stmt.line });
          if (scopeVars === globalVars) symbols.variables.push({ name: stmt.name, line: stmt.line, type: stmt.isFinal ? 'FINAL' : 'INLINE' });
          break;
        }
        case 'AssignValueStmt': {
          if (stmt.lhs.type === 'IdentifierExpr') {
            const root = stmt.lhs.name.split('-')[0];
            const info = scopeVars.get(root);
            if (info?.kind === 'CONSTANTS' || info?.kind === 'FINAL') {
              diagnostics.push({
                severity: 'ERROR',
                line: stmt.line,
                column: stmt.col,
                code: 'SEM106',
                message: `Cannot assign to immutable ${info.kind === 'FINAL' ? 'FINAL variable' : 'constant'} "${root}"`,
              });
            }
          }
          checkExpr(stmt.lhs, scopeVars);
          checkExpr(stmt.rhs, scopeVars);
          break;
        }
        case 'WriteStmt':
          for (const item of stmt.items) checkExpr(item.expr, scopeVars);
          break;
        case 'IfStmt':
          checkExpr(stmt.cond, scopeVars);
          walkBlock(stmt.consequent, scopeVars);
          for (const ei of stmt.elseIfs) {
            checkExpr(ei.cond, scopeVars);
            walkBlock(ei.body, scopeVars);
          }
          walkBlock(stmt.alternate, scopeVars);
          break;
        case 'CaseStmt':
          checkExpr(stmt.discriminant, scopeVars);
          for (const c of stmt.cases) {
            for (const v of c.values) checkExpr(v, scopeVars);
            walkBlock(c.body, scopeVars);
          }
          walkBlock(stmt.others, scopeVars);
          break;
        case 'DoStmt':
          if (stmt.timesExpr) checkExpr(stmt.timesExpr, scopeVars);
          walkBlock(stmt.body, scopeVars);
          break;
        case 'WhileStmt':
          checkExpr(stmt.cond, scopeVars);
          walkBlock(stmt.body, scopeVars);
          break;
        case 'LoopStmt': {
          if (!scopeVars.has(stmt.tableName)) {
            diagnostics.push({ severity: 'ERROR', line: stmt.line, column: stmt.col, code: 'SEM101', message: `Undeclared internal table "${stmt.tableName}"` });
          }
          const loopScope = new Map(scopeVars);
          if (stmt.targetKind === 'INTO_INLINE' && stmt.target) {
            loopScope.set(stmt.target, { kind: 'DATA', typeName: 'ANY', line: stmt.line });
          } else if (stmt.targetKind === 'ASSIGNING' && stmt.target) {
            loopScope.set(stmt.target, { kind: 'FIELD-SYMBOL', typeName: 'ANY', line: stmt.line });
          }
          walkBlock(stmt.body, loopScope);
          break;
        }
        case 'FormDecl': {
          const formScope = new Map(globalVars);
          for (const p of [...stmt.params.using, ...stmt.params.changing, ...stmt.params.tables]) {
            formScope.set(p.name, { kind: 'PARAM', typeName: p.typeName, line: stmt.line });
          }
          walkBlock(stmt.body, formScope);
          break;
        }
        case 'ClassImpl': {
          const clsAttrs = new Map(globalVars);
          // Inherit attributes from entire superclass chain
          let curCls = declaredClasses.get(stmt.name);
          const seenCls = new Set();
          while (curCls && !seenCls.has(curCls.name)) {
            seenCls.add(curCls.name);
            for (const sec of ['PUBLIC', 'PROTECTED', 'PRIVATE']) {
              for (const member of curCls.sections[sec] || []) {
                if (member.type === 'VarDecl') {
                  clsAttrs.set(member.name, { kind: member.kind, typeName: member.typeName, line: member.line });
                }
              }
            }
            curCls = curCls.superClass ? declaredClasses.get(curCls.superClass) : null;
          }
          for (const m of stmt.methods) {
            const mScope = new Map(clsAttrs);
            if (m.name === 'IF_OO_ADT_CLASSRUN~MAIN') {
              mScope.set('OUT', { kind: 'PARAM', typeName: 'IF_OO_ADT_CLASSRUN_OUT', line: m.line });
            }
            // Register method signature parameters
            const sig = findMethodSigInHierarchy(stmt.name, m.name, declaredClasses);
            if (sig) {
              for (const p of [...sig.params.importing, ...sig.params.exporting, ...sig.params.changing]) {
                mScope.set(p.name, { kind: 'PARAM', typeName: p.typeName, line: m.line });
              }
              if (sig.params.returning) {
                mScope.set(sig.params.returning.name, { kind: 'PARAM', typeName: sig.params.returning.typeName, line: m.line });
              }
            }
            walkBlock(m.body, mScope);
          }
          break;
        }
        case 'TryStmt':
          walkBlock(stmt.tryBody, scopeVars);
          for (const c of stmt.catches) {
            const cScope = new Map(scopeVars);
            if (c.intoVar) cScope.set(c.intoVar, { kind: 'DATA', typeName: c.exceptionClass, line: c.line });
            walkBlock(c.body, cScope);
          }
          walkBlock(stmt.cleanup, scopeVars);
          break;
        case 'ExprStmt':
          checkExpr(stmt.expr, scopeVars);
          break;
      }
    }
  }

  walkBlock(ast.statements, globalVars);

  diagnostics.sort((a, b) => a.line - b.line);
  const errors = diagnostics.filter((d) => d.severity === 'ERROR').length;
  const warnings = diagnostics.filter((d) => d.severity === 'WARNING').length;

  return { ok: errors === 0, errors, warnings, diagnostics, ast, symbols };
}

function findMethodSigInHierarchy(className, methodName, declaredClasses) {
  let cur = declaredClasses.get(className);
  const seen = new Set();
  let fallback = null;
  while (cur && !seen.has(cur.name)) {
    seen.add(cur.name);
    for (const sec of ['PUBLIC', 'PROTECTED', 'PRIVATE']) {
      const found = (cur.sections[sec] || []).find((m) => m.type === 'MethodSig' && m.name === methodName);
      if (found) {
        const hasParams = found.params.importing.length || found.params.exporting.length || found.params.changing.length || found.params.returning;
        if (hasParams) return found;
        if (!fallback) fallback = found;
      }
    }
    cur = cur.superClass ? declaredClasses.get(cur.superClass) : null;
  }
  return fallback;
}
