import { parseAbap } from './parser.js';
import { validateAbapCloudCompliance, RELEASED_API_REGISTRY } from './cloudValidator.js';

export const ELEMENTARY_TYPES = new Set([
  'I', 'INT4', 'INT8', 'F', 'P', 'C', 'N', 'STRING', 'X', 'XSTRING',
  'D', 'T', 'UTCLONG', 'DECFLOAT16', 'DECFLOAT34', 'ABAP_BOOL', 'ANY', 'CHAR', 'NUMC', 'DEC', 'CURR', 'QUAN', 'DATS', 'TIMS',
]);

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

  // Run ABAP Cloud compliance validator when in ABAP_CLOUD mode
  if (languageMode === 'ABAP_CLOUD') {
    const cloudCheck = validateAbapCloudCompliance(source, languageMode);
    diagnostics.push(...cloudCheck.findings);
  }

  let ast;
  try {
    ast = parseAbap(source);
  } catch (err) {
    diagnostics.push({
      severity: 'ERROR',
      line: err.line || 1,
      column: err.column || 1,
      code: err.code || 'SYN000',
      message: err.message,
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
        checkExpr(expr.receiver, scopeVars, allowUncheckedFields);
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

  function walkBlock(stmts, scopeVars) {
    for (const stmt of stmts) {
      switch (stmt.type) {
        case 'TypesStructDecl': {
          const fields = new Set(stmt.fields.map((f) => f.name));
          declaredTypes.set(stmt.name, { kind: 'STRUCT', fields, fieldSpecs: stmt.fields });
          break;
        }
        case 'TypesDecl': {
          declaredTypes.set(stmt.name, { kind: stmt.isTable ? 'TTYP' : 'ELEM', baseType: stmt.typeName });
          break;
        }
        case 'VarDecl': {
          if (scopeVars.has(stmt.name)) {
            diagnostics.push({
              severity: 'ERROR',
              line: stmt.line,
              column: stmt.col,
              code: 'SEM102',
              message: `Duplicate declaration of "${stmt.name}" (already declared on line ${scopeVars.get(stmt.name).line})`,
            });
          } else {
            if (!isKnownType(stmt.typeName, scopeVars)) {
              diagnostics.push({
                severity: 'ERROR',
                line: stmt.line,
                column: stmt.col,
                code: 'SEM103',
                message: `Unknown data type "${stmt.typeName}" in declaration of "${stmt.name}"`,
              });
            }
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
