/**
 * SAP ABAP Dictionary (DDIC) Data Type System.
 * Maps ABAP DDIC types to SQLite storage affinities and enforces SAP value semantics.
 */

export const DDIC_TYPES = {
  CHAR: { sqlite: 'TEXT', defaultLength: 10, hasDecimals: false, initial: '' },
  NUMC: { sqlite: 'TEXT', defaultLength: 10, hasDecimals: false, initial: '0' },
  CLNT: { sqlite: 'TEXT', defaultLength: 3, hasDecimals: false, initial: '100' },
  CUKY: { sqlite: 'TEXT', defaultLength: 5, hasDecimals: false, initial: '' },
  UNIT: { sqlite: 'TEXT', defaultLength: 3, hasDecimals: false, initial: '' },
  LANG: { sqlite: 'TEXT', defaultLength: 1, hasDecimals: false, initial: 'E' },
  STRING: { sqlite: 'TEXT', defaultLength: 0, hasDecimals: false, initial: '' },
  DATS: { sqlite: 'TEXT', defaultLength: 8, hasDecimals: false, initial: '00000000' },
  TIMS: { sqlite: 'TEXT', defaultLength: 6, hasDecimals: false, initial: '000000' },
  INT1: { sqlite: 'INTEGER', defaultLength: 3, hasDecimals: false, initial: 0 },
  INT2: { sqlite: 'INTEGER', defaultLength: 5, hasDecimals: false, initial: 0 },
  INT4: { sqlite: 'INTEGER', defaultLength: 10, hasDecimals: false, initial: 0 },
  INT8: { sqlite: 'INTEGER', defaultLength: 19, hasDecimals: false, initial: 0 },
  DEC: { sqlite: 'REAL', defaultLength: 13, hasDecimals: true, initial: 0 },
  CURR: { sqlite: 'REAL', defaultLength: 13, hasDecimals: true, initial: 0 },
  QUAN: { sqlite: 'REAL', defaultLength: 13, hasDecimals: true, initial: 0 },
  FLTP: { sqlite: 'REAL', defaultLength: 16, hasDecimals: true, initial: 0 },
  RAW: { sqlite: 'BLOB', defaultLength: 16, hasDecimals: false, initial: '' },
};

export function isValidDdicType(dataType) {
  return Boolean(dataType && DDIC_TYPES[String(dataType).toUpperCase()]);
}

export function getSqliteType(dataType) {
  const spec = DDIC_TYPES[String(dataType || 'CHAR').toUpperCase()];
  return spec ? spec.sqlite : 'TEXT';
}

export function getInitialValue(dataType) {
  const spec = DDIC_TYPES[String(dataType || 'CHAR').toUpperCase()];
  return spec ? spec.initial : '';
}

/**
 * Coerce and validate a value against a resolved DDIC field specification
 * (including dataType, length, decimals, lowercase, sign, and domain value ranges).
 */
export function validateAndCoerceValue(value, fieldSpec) {
  const dataType = String(fieldSpec.dataType || 'CHAR').toUpperCase();
  const spec = DDIC_TYPES[dataType];
  if (!spec) {
    return { ok: false, error: `Unknown DDIC type ${dataType} on field ${fieldSpec.name}` };
  }

  if (value === null || value === undefined || value === '') {
    if (fieldSpec.isKey || fieldSpec.notNull) {
      if (fieldSpec.isKey) {
        return { ok: false, error: `Primary key field ${fieldSpec.name} cannot be empty` };
      }
      return { ok: true, value: getInitialValue(dataType) };
    }
    return { ok: true, value: null };
  }

  let coerced = value;

  if (spec.sqlite === 'INTEGER') {
    const num = Number(value);
    if (!Number.isInteger(num)) {
      return { ok: false, error: `Field ${fieldSpec.name} (${dataType}) expects an integer, got "${value}"` };
    }
    if (!fieldSpec.sign && num < 0 && dataType === 'INT1') {
      return { ok: false, error: `Field ${fieldSpec.name} (INT1) cannot be negative` };
    }
    coerced = num;
  } else if (spec.sqlite === 'REAL') {
    const num = Number(value);
    if (Number.isNaN(num)) {
      return { ok: false, error: `Field ${fieldSpec.name} (${dataType}) expects a number, got "${value}"` };
    }
    if (fieldSpec.sign === false && num < 0) {
      return { ok: false, error: `Field ${fieldSpec.name} (${dataType}) does not allow negative values` };
    }
    const decimals = Number(fieldSpec.decimals || 0);
    coerced = decimals > 0 ? Number(num.toFixed(decimals)) : num;
  } else if (spec.sqlite === 'TEXT') {
    let str = String(value);
    if (!fieldSpec.lowercase && ['CHAR', 'CLNT', 'CUKY', 'UNIT', 'LANG'].includes(dataType)) {
      str = str.toUpperCase();
    }
    if (dataType === 'NUMC') {
      if (!/^\d+$/.test(str)) {
        return { ok: false, error: `Field ${fieldSpec.name} (NUMC) must contain only digits, got "${str}"` };
      }
      if (fieldSpec.length > 0 && str.length < fieldSpec.length) {
        str = str.padStart(fieldSpec.length, '0');
      }
    }
    if (dataType === 'DATS' && !/^\d{8}$/.test(str)) {
      return { ok: false, error: `Field ${fieldSpec.name} (DATS) must be YYYYMMDD, got "${str}"` };
    }
    if (dataType === 'TIMS' && !/^\d{6}$/.test(str)) {
      return { ok: false, error: `Field ${fieldSpec.name} (TIMS) must be HHMMSS, got "${str}"` };
    }
    if (fieldSpec.length > 0 && dataType !== 'STRING' && str.length > fieldSpec.length) {
      return {
        ok: false,
        error: `Field ${fieldSpec.name} (${dataType}(${fieldSpec.length})) value "${str}" exceeds max length ${fieldSpec.length}`,
      };
    }
    coerced = str;
  }

  // Domain Value Ranges validation (fixedValues and intervals)
  const vr = fieldSpec.valueRange;
  if (vr) {
    const hasFixed = Array.isArray(vr.fixedValues) && vr.fixedValues.length > 0;
    const hasIntervals = Array.isArray(vr.intervals) && vr.intervals.length > 0;
    if (hasFixed || hasIntervals) {
      let matched = false;
      const cmpVal = String(coerced);
      if (hasFixed) {
        matched = vr.fixedValues.some((fv) => String(fv.value) === cmpVal);
      }
      if (!matched && hasIntervals) {
        matched = vr.intervals.some((iv) => {
          if (spec.sqlite === 'INTEGER' || spec.sqlite === 'REAL') {
            return Number(coerced) >= Number(iv.low) && Number(coerced) <= Number(iv.high);
          }
          return cmpVal >= String(iv.low) && cmpVal <= String(iv.high);
        });
      }
      if (!matched) {
        const allowed = [
          ...(vr.fixedValues || []).map((f) => f.value),
          ...(vr.intervals || []).map((i) => `${i.low}..${i.high}`),
        ].join(', ');
        return {
          ok: false,
          error: `Value "${coerced}" for field ${fieldSpec.name} violates domain ${fieldSpec.domain || ''} value range [${allowed}]`,
        };
      }
    }
  }

  return { ok: true, value: coerced };
}
