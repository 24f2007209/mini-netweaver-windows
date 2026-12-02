import { parseAbap } from './parser.js';
import { defaultValueForType, coerceForType } from './runtime.js';

const INTEGER_TYPES = new Set(['I', 'INT1', 'INT2', 'INT4', 'INT8']);
const DECIMAL_TYPES = new Set(['P', 'F', 'DEC', 'CURR', 'QUAN', 'DECFLOAT16', 'DECFLOAT34']);

function evaluateStaticDefault(expr) {
  if (!expr) return undefined;
  if (expr.type === 'LiteralExpr') return expr.value;
  if (expr.type === 'UnaryExpr' && expr.operator === '-' && expr.operand?.type === 'LiteralExpr') {
    const n = Number(expr.operand.value);
    return Number.isNaN(n) ? undefined : -n;
  }
  if (expr.type === 'UnaryExpr' && expr.operator === '+' && expr.operand?.type === 'LiteralExpr') {
    const n = Number(expr.operand.value);
    return Number.isNaN(n) ? undefined : n;
  }
  if (expr.type === 'IdentifierExpr') {
    if (expr.name === 'ABAP_TRUE') return 'X';
    if (expr.name === 'ABAP_FALSE') return '';
    if (expr.name === 'SPACE') return ' ';
  }
  return undefined;
}

export function classifyParameterInputKind(spec) {
  const u = String(spec.typeName || 'C').toUpperCase();
  if (spec.isCheckbox || u === 'ABAP_BOOL') return 'boolean';
  if (INTEGER_TYPES.has(u)) return 'integer';
  if (DECIMAL_TYPES.has(u)) return 'decimal';
  if (u === 'N' || u === 'NUMC') return 'numeric_text';
  if (u === 'D' || u === 'DATS') return 'date';
  if (u === 'T' || u === 'TIMS') return 'time';
  return 'text';
}

/**
 * Extracts all visible PARAMETERS declarations from ABAP source code
 * without modifying the source code.
 */
export function extractSelectionParameters(source) {
  if (!source || !String(source).trim()) return [];
  let ast;
  try {
    ast = parseAbap(source);
  } catch {
    return [];
  }

  const params = [];
  for (const stmt of ast.statements || []) {
    if (stmt.type === 'VarDecl' && stmt.kind === 'PARAMETERS' && !stmt.noDisplay) {
      const inputKind = classifyParameterInputKind(stmt);
      const staticVal = evaluateStaticDefault(stmt.valueExpr);
      const fallback = defaultValueForType(stmt.typeName, stmt.length);
      const rawDefault = staticVal !== undefined ? staticVal : fallback;
      let defaultValue;
      try {
        defaultValue = coerceForType(rawDefault, stmt);
      } catch {
        defaultValue = fallback;
      }

      params.push({
        name: stmt.name,
        rawName: stmt.rawName || stmt.name.toLowerCase(),
        typeName: String(stmt.typeName || 'C').toUpperCase(),
        inputKind,
        length: stmt.length ?? null,
        decimals: stmt.decimals ?? null,
        obligatory: Boolean(stmt.obligatory),
        isCheckbox: Boolean(stmt.isCheckbox || String(stmt.typeName || '').toUpperCase() === 'ABAP_BOOL'),
        lowerCase: Boolean(stmt.lowerCase),
        hasDeclaredDefault: stmt.valueExpr !== null && stmt.valueExpr !== undefined,
        defaultValue,
        line: stmt.line || 1,
      });
    }
  }
  return params;
}

/**
 * Validates and coerces raw selection screen inputs against declared PARAMETERS definitions.
 * Returns { ok, errors: [{ name, message }], values: { [UPPER_NAME]: coercedVal } }.
 */
export function validateSelectionInputs(paramDefs, rawValues = {}) {
  const errors = [];
  const values = {};

  for (const p of paramDefs) {
    const raw =
      rawValues[p.name] !== undefined
        ? rawValues[p.name]
        : rawValues[p.rawName] !== undefined
          ? rawValues[p.rawName]
          : rawValues[p.name.toLowerCase()];

    if (p.inputKind === 'boolean') {
      const coerced = coerceForType(raw ?? false, p);
      if (p.obligatory && coerced !== 'X') {
        errors.push({ name: p.name, message: `Parameter ${p.rawName} is obligatory and must be checked.` });
      } else {
        values[p.name] = coerced;
      }
      continue;
    }

    const str = raw === undefined || raw === null ? '' : String(raw);
    const trimmed = str.trim();

    if (p.obligatory && trimmed.length === 0) {
      errors.push({ name: p.name, message: `Fill in all required entry fields: ${p.rawName} is obligatory.` });
      continue;
    }

    if (p.inputKind === 'integer') {
      if (trimmed.length === 0) {
        values[p.name] = 0;
      } else if (!/^[+-]?\d+$/.test(trimmed)) {
        errors.push({ name: p.name, message: `Parameter ${p.rawName} (${p.typeName}) must be a valid integer.` });
      } else {
        values[p.name] = Number(trimmed);
      }
      continue;
    }

    if (p.inputKind === 'decimal') {
      if (trimmed.length === 0) {
        values[p.name] = 0;
      } else if (!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(trimmed)) {
        errors.push({ name: p.name, message: `Parameter ${p.rawName} (${p.typeName}) must be a valid numeric value.` });
      } else {
        const num = Number(trimmed);
        values[p.name] = p.decimals !== null && p.decimals !== undefined ? Number(num.toFixed(p.decimals)) : num;
      }
      continue;
    }

    if (p.inputKind === 'numeric_text') {
      if (trimmed.length > 0 && !/^\d+$/.test(trimmed)) {
        errors.push({ name: p.name, message: `Parameter ${p.rawName} (${p.typeName}) must contain digits only.` });
      } else {
        values[p.name] = p.length ? trimmed.padStart(p.length, '0').slice(-p.length) : trimmed;
      }
      continue;
    }

    if (p.inputKind === 'date') {
      const normalized = trimmed.replace(/-/g, '');
      if (normalized.length > 0 && !/^\d{8}$/.test(normalized)) {
        errors.push({ name: p.name, message: `Parameter ${p.rawName} (${p.typeName}) must be a valid date (YYYYMMDD).` });
      } else {
        values[p.name] = normalized || '00000000';
      }
      continue;
    }

    if (p.inputKind === 'time') {
      const normalized = trimmed.replace(/:/g, '');
      if (normalized.length > 0 && !/^\d{6}$/.test(normalized)) {
        errors.push({ name: p.name, message: `Parameter ${p.rawName} (${p.typeName}) must be a valid time (HHMMSS).` });
      } else {
        values[p.name] = normalized || '000000';
      }
      continue;
    }

    // Text / String / C
    values[p.name] = p.length && (p.typeName === 'C' || p.typeName === 'CHAR') ? str.slice(0, p.length) : str;
  }

  return {
    ok: errors.length === 0,
    errors,
    values,
  };
}
