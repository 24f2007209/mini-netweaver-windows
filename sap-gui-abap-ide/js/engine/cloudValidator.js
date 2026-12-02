/**
 * ABAP Cloud Language Version & Clean Core Compliance Validator
 * + Local Release Contract Registry (C0, C1, C2, C3, C4).
 *
 * Strictly enforces MODE A (CLASSIC_ABAP) vs MODE B (ABAP_CLOUD).
 * Never silently converts classic code into cloud code.
 */

export const RELEASE_CONTRACTS = {
  C0: 'Extend (Key User & Developer Extensibility — e.g. CDS/BDEF extension points)',
  C1: 'Use System-Internally (Released APIs for ABAP Cloud development — classes, interfaces, CDS views)',
  C2: 'Use as Remote API (Released OData / SOAP / RFC / Business Events for side-by-side apps)',
  C3: 'Manage Configuration (Released for Business Configuration)',
  C4: 'Use in Cloud Development (System-internal framework contracts)',
};

export const RELEASED_API_REGISTRY = {
  IF_OO_ADT_CLASSRUN: { contract: 'C1', kind: 'INTERFACE', status: 'RELEASED', note: 'Executable console class interface (main( out ))' },
  CL_ABAP_UNIT_ASSERT: { contract: 'C1', kind: 'CLASS', status: 'RELEASED', note: 'ABAP Unit test assertions' },
  CL_ABAP_CONTEXT_INFO: { contract: 'C1', kind: 'CLASS', status: 'RELEASED', note: 'Cloud-safe replacement for sy-uname/sy-datum/sy-uzeit' },
  IF_T100_MESSAGE: { contract: 'C1', kind: 'INTERFACE', status: 'RELEASED', note: 'T100 message integration for exception classes' },
  CX_ROOT: { contract: 'C1', kind: 'EXCEPTION', status: 'RELEASED', note: 'Root of all class-based exceptions' },
  CX_STATIC_CHECK: { contract: 'C1', kind: 'EXCEPTION', status: 'RELEASED', note: 'Statically checked exception superclass' },
  CX_DYNAMIC_CHECK: { contract: 'C1', kind: 'EXCEPTION', status: 'RELEASED', note: 'Dynamically checked exception superclass' },
  CX_NO_CHECK: { contract: 'C1', kind: 'EXCEPTION', status: 'RELEASED', note: 'Unchecked system exception superclass' },
  CX_SY_ZERODIVIDE: { contract: 'C1', kind: 'EXCEPTION', status: 'RELEASED', note: 'Division by zero exception' },
  CX_SY_CONVERSION_OVERFLOW: { contract: 'C1', kind: 'EXCEPTION', status: 'RELEASED', note: 'Numeric overflow during conversion' },
  CX_SY_CONVERSION_NO_NUMBER: { contract: 'C1', kind: 'EXCEPTION', status: 'RELEASED', note: 'Non-numeric string conversion error' },
  CX_SY_ITAB_LINE_NOT_FOUND: { contract: 'C1', kind: 'EXCEPTION', status: 'RELEASED', note: 'Table expression line not found' },
  '/DMO/FLIGHT': { contract: 'C1', kind: 'TABL', status: 'RELEASED', note: 'ABAP Flight Reference Scenario — Flights' },
  '/DMO/CARRIER': { contract: 'C1', kind: 'TABL', status: 'RELEASED', note: 'ABAP Flight Reference Scenario — Carriers' },
  '/DMO/TRAVEL': { contract: 'C1', kind: 'TABL', status: 'RELEASED', note: 'ABAP Flight Reference Scenario — Travel BO' },
};

const RESTRICTED_IN_CLOUD = [
  {
    regex: /^\s*(REPORT|PROGRAM)\b/i,
    code: 'CLOUD001',
    severity: 'ERROR',
    message: 'Classic REPORT/PROGRAM statements are not allowed in ABAP Cloud. Use a CLASS implementing IF_OO_ADT_CLASSRUN.',
  },
  {
    regex: /^\s*WRITE\b/i,
    code: 'CLOUD002',
    severity: 'ERROR',
    message: 'Classic list statement WRITE is forbidden in ABAP Cloud. Use out->write( ... ) inside IF_OO_ADT_CLASSRUN~MAIN.',
  },
  {
    regex: /^\s*(FORM|ENDFORM|PERFORM)\b/i,
    code: 'CLOUD003',
    severity: 'ERROR',
    message: 'Subroutines (FORM / PERFORM) are obsolete and forbidden in ABAP Cloud. Use CLASS methods instead.',
  },
  {
    regex: /^\s*TABLES\b/i,
    code: 'CLOUD004',
    severity: 'ERROR',
    message: 'TABLES statement (table work areas) is forbidden in ABAP Cloud. Declare explicit DATA structures.',
  },
  {
    regex: /\bOCCURS\s+\d+/i,
    code: 'CLOUD005',
    severity: 'ERROR',
    message: 'OCCURS (header-line internal tables) is forbidden in ABAP Cloud. Use TYPE STANDARD/SORTED/HASHED TABLE OF.',
  },
  {
    regex: /^\s*CREATE\s+OBJECT\b/i,
    code: 'CLOUD006',
    severity: 'WARNING',
    message: 'Prefer modern constructor operator NEW #( ... ) over legacy CREATE OBJECT in ABAP Cloud.',
  },
  {
    regex: /^\s*MOVE-CORRESPONDING\b/i,
    code: 'CLOUD007',
    severity: 'WARNING',
    message: 'Prefer modern CORRESPONDING #( ... ) expression over MOVE-CORRESPONDING in ABAP Cloud.',
  },
  {
    regex: /\bSY-(UNAME|DATUM|UZEIT)\b/i,
    code: 'CLOUD008',
    severity: 'WARNING',
    message: 'In ABAP Cloud, prefer released API cl_abap_context_info=>get_user_technical_name( ) / get_system_date( ) over direct SY-UNAME/SY-DATUM access.',
  },
  {
    regex: /^\s*CALL\s+FUNCTION\s+'([^']+)'/i,
    code: 'CLOUD009',
    severity: 'ERROR',
    message: 'Legacy CALL FUNCTION to unreleased function modules is restricted in ABAP Cloud (Clean Core C1 contract violation).',
  },
  {
    regex: /^\s*(PARAMETERS?|SELECT-OPTIONS)\b/i,
    code: 'CLOUD012',
    severity: 'ERROR',
    message: 'Classic selection screen statements (PARAMETERS / SELECT-OPTIONS) are not allowed in ABAP Cloud. Use RAP/OData parameters or class methods.',
  },
];

const STANDARD_ABAP_WARNINGS = [
  {
    regex: /\bOCCURS\s+\d+/i,
    code: 'STD001',
    severity: 'WARNING',
    message: 'OCCURS (header-line internal tables) is obsolete in Standard ABAP.',
    explanation: 'Internal tables with header lines are deprecated since ABAP 7.0+ and forbidden in OO contexts.',
    suggestion: 'Use TYPE STANDARD TABLE OF <type> WITH DEFAULT KEY.',
  },
  {
    regex: /^\s*TABLES\b/i,
    code: 'STD002',
    severity: 'WARNING',
    message: 'TABLES statement creates an obsolete global table work area.',
    explanation: 'Explicit DATA structures are clearer, safer, and compatible with OO ABAP.',
    suggestion: 'Declare an explicit DATA ls_row TYPE <table_name>.',
  },
  {
    regex: /^\s*MOVE-CORRESPONDING\b/i,
    code: 'STD003',
    severity: 'WARNING',
    message: 'Prefer modern CORRESPONDING #( ... ) expression over MOVE-CORRESPONDING.',
    explanation: 'CORRESPONDING #( ) is expression-based and supports inline declarations and MAPPING.',
    suggestion: 'Use ls_target = CORRESPONDING #( ls_source ).',
  },
  {
    regex: /^\s*CREATE\s+OBJECT\b/i,
    code: 'STD004',
    severity: 'WARNING',
    message: 'Prefer modern NEW #( ... ) constructor operator over CREATE OBJECT.',
    explanation: 'NEW #( ) is concise and works directly with inline DATA(lo_obj) declarations.',
    suggestion: 'Use DATA(lo_obj) = NEW lcl_class( ).',
  },
];

/**
 * Validate ABAP source code against the selected ABAP Language Profile:
 * - CLASSIC_ABAP: Classic ABAP workbench & report programs
 * - STANDARD_ABAP: Standard ABAP (S/4HANA On-Premise) with modernization warnings
 * - ABAP_CLOUD: Strict ABAP Cloud (Clean Core C1 contracts)
 */
export function validateAbapCloudCompliance(source, languageMode = 'CLASSIC_ABAP') {
  if (languageMode === 'CLASSIC_ABAP') {
    return { ok: true, mode: 'CLASSIC_ABAP', findings: [] };
  }

  const rules = languageMode === 'STANDARD_ABAP' ? STANDARD_ABAP_WARNINGS : RESTRICTED_IN_CLOUD;
  const findings = [];
  const lines = String(source || '').split(/\r?\n/);

  let hasClassDef = false;
  let hasClassRun = false;

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    if (raw.startsWith('*') || raw.trim().startsWith('"')) continue;
    const code = raw.replace(/".*$/, '');
    const lineNo = i + 1;

    if (/\bCLASS\s+[A-Za-z0-9_]+\s+DEFINITION\b/i.test(code)) hasClassDef = true;
    if (/\bINTERFACES\s+if_oo_adt_classrun\b/i.test(code)) hasClassRun = true;

    for (const rule of rules) {
      const m = code.match(rule.regex);
      if (m) {
        const col = (m.index ?? 0) + 1;
        findings.push({
          severity: rule.severity,
          line: lineNo,
          column: col,
          endColumn: col + m[0].trim().length,
          code: rule.code,
          message: rule.message,
          explanation: rule.explanation || `Disallowed or restricted under the ${languageMode} language profile.`,
          suggestion: rule.suggestion || '',
        });
      }
    }
  }

  if (languageMode === 'ABAP_CLOUD') {
    if (!hasClassDef && source.trim().length > 0) {
      findings.push({
        severity: 'ERROR',
        line: 1,
        column: 1,
        endColumn: 20,
        code: 'CLOUD010',
        message: 'ABAP Cloud executable source must define a CLASS (e.g. CLASS zcl_demo DEFINITION PUBLIC FINAL CREATE PUBLIC).',
        explanation: 'ABAP Cloud only executes object-oriented classes implementing released interfaces such as IF_OO_ADT_CLASSRUN.',
        suggestion: 'Wrap your logic inside CLASS zcl_demo DEFINITION ... INTERFACES if_oo_adt_classrun. ENDCLASS.',
      });
    } else if (hasClassDef && !hasClassRun && !/\bFOR\s+TESTING\b/i.test(source)) {
      findings.push({
        severity: 'WARNING',
        line: 1,
        column: 1,
        endColumn: 20,
        code: 'CLOUD011',
        message: 'Class does not implement IF_OO_ADT_CLASSRUN (required for console execution via main( out )) or FOR TESTING.',
        explanation: 'Without IF_OO_ADT_CLASSRUN or FOR TESTING, the class cannot be executed directly from the IDE.',
        suggestion: 'Add INTERFACES if_oo_adt_classrun. in the PUBLIC SECTION and implement METHOD if_oo_adt_classrun~main.',
      });
    }
  }

  const hasError = findings.some((f) => f.severity === 'ERROR');
  return { ok: !hasError, mode: languageMode, findings };
}
