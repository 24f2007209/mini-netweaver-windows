/**
 * Custom ABAP Language Definition, Classic SAP GUI Theme, Folding,
 * Auto-Indentation, Completion Provider, F1 Help Docs, and F4 Patterns for Monaco Editor.
 */

export const ABAP_KEYWORDS = [
  'REPORT', 'PROGRAM', 'INCLUDE', 'DATA', 'FINAL', 'TYPES', 'CONSTANTS', 'PARAMETERS', 'PARAMETER', 'SELECT-OPTIONS',
  'TABLES', 'FIELD-SYMBOLS', 'TYPE', 'LIKE', 'REF', 'TO', 'TABLE', 'OF', 'STANDARD', 'SORTED',
  'HASHED', 'WITH', 'UNIQUE', 'NON-UNIQUE', 'DEFAULT', 'OBLIGATORY', 'CHECKBOX', 'LOWER', 'CASE', 'KEY', 'INITIAL', 'SIZE', 'VALUE',
  'BEGIN', 'END', 'STRUCTURE', 'LINE', 'LENGTH', 'DECIMALS', 'AS',
  'IF', 'ELSEIF', 'ELSE', 'ENDIF', 'WHEN', 'OTHERS', 'ENDCASE',
  'DO', 'TIMES', 'ENDDO', 'WHILE', 'ENDWHILE', 'LOOP', 'AT', 'INTO', 'ASSIGNING', 'WHERE', 'ENDLOOP',
  'EXIT', 'CONTINUE', 'CHECK', 'RETURN',
  'SELECT', 'SINGLE', 'DISTINCT', 'FROM', 'INNER', 'LEFT', 'OUTER', 'JOIN', 'ON', 'UP', 'ROWS',
  'ORDER', 'BY', 'ASCENDING', 'DESCENDING', 'GROUP', 'HAVING', 'FOR', 'ALL', 'ENTRIES', 'IN',
  'INSERT', 'UPDATE', 'MODIFY', 'DELETE', 'APPEND', 'SORT', 'READ', 'CLEAR', 'REFRESH', 'FREE',
  'MOVE', 'CORRESPONDING', 'DESCRIBE', 'LINES', 'COLLECT',
  'WRITE', 'NEW-LINE', 'ULINE', 'SKIP', 'MESSAGE', 'CONCATENATE', 'SPLIT', 'CONDENSE', 'TRANSLATE',
  'REPLACE', 'FIND', 'STRLEN', 'SHIFT', 'OVERLAY',
  'FORM', 'ENDFORM', 'PERFORM', 'USING', 'CHANGING', 'CALL', 'FUNCTION', 'EXPORTING', 'IMPORTING',
  'EXCEPTIONS', 'METHOD', 'ENDMETHOD', 'CLASS', 'ENDCLASS', 'DEFINITION', 'IMPLEMENTATION',
  'PUBLIC', 'PROTECTED', 'PRIVATE', 'SECTION', 'METHODS', 'CLASS-METHODS', 'CLASS-DATA',
  'CREATE', 'OBJECT', 'NEW', 'ME', 'SUPER', 'INHERITING', 'INTERFACES', 'ALIASES', 'CONSTRUCTOR',
  'TRY', 'CATCH', 'CLEANUP', 'ENDTRY', 'RAISE', 'EXCEPTION',
  'START-OF-SELECTION', 'END-OF-SELECTION', 'INITIALIZATION', 'SELECTION-SCREEN',
  'AND', 'OR', 'NOT', 'EQ', 'NE', 'LT', 'LE', 'GT', 'GE', 'IS', 'BOUND', 'ASSIGNED', 'BETWEEN',
  'ABAP_TRUE', 'ABAP_FALSE', 'SPACE', 'SY-SUBRC', 'SY-TABIX', 'SY-INDEX', 'SY-DATUM', 'SY-UZEIT', 'SY-UNAME', 'SY-DBCNT',
];

export const ABAP_ELEMENTARY_TYPES = [
  { name: 'string', detail: 'Variable-length character string' },
  { name: 'i', detail: '4-byte signed integer (INT4)' },
  { name: 'c', detail: 'Fixed-length character field (CHAR)' },
  { name: 'n', detail: 'Numeric text field (NUMC)' },
  { name: 'p', detail: 'Packed decimal number (DEC)' },
  { name: 'f', detail: '8-byte binary floating point' },
  { name: 'd', detail: 'Date field YYYYMMDD (DATS)' },
  { name: 't', detail: 'Time field HHMMSS (TIMS)' },
  { name: 'abap_bool', detail: 'Boolean flag (abap_true / abap_false)' },
  { name: 'int8', detail: '8-byte signed integer' },
  { name: 'decfloat34', detail: 'Decimal floating point (34 digits)' },
  { name: 'x', detail: 'Fixed-length byte field (RAW)' },
  { name: 'xstring', detail: 'Variable-length byte string' },
];

export const ABAP_BUILTIN_FUNCTIONS = [
  { name: 'lines( )', insertText: 'lines( ${1:itab} )', detail: 'Returns number of rows in an internal table', isSnippet: true },
  { name: 'strlen( )', insertText: 'strlen( ${1:str} )', detail: 'Returns length of a character string', isSnippet: true },
  { name: 'condense( )', insertText: 'condense( ${1:str} )', detail: 'Removes leading/trailing and redundant spaces', isSnippet: true },
  { name: 'to_upper( )', insertText: 'to_upper( ${1:str} )', detail: 'Converts string to uppercase', isSnippet: true },
  { name: 'to_lower( )', insertText: 'to_lower( ${1:str} )', detail: 'Converts string to lowercase', isSnippet: true },
  { name: 'abs( )', insertText: 'abs( ${1:num} )', detail: 'Returns absolute numeric value', isSnippet: true },
  { name: 'round( )', insertText: 'round( val = ${1:num} dec = ${2:2} )', detail: 'Rounds numeric value to specified decimals', isSnippet: true },
  { name: 'substring( )', insertText: 'substring( val = ${1:str} off = ${2:0} len = ${3:5} )', detail: 'Extracts substring by offset and length', isSnippet: true },
  { name: 'CONV', insertText: 'CONV ${1:string}( ${2:val} )', detail: 'Type conversion constructor operator', isSnippet: true },
  { name: 'COND', insertText: 'COND ${1:string}( WHEN ${2:cond} THEN ${3:val1} ELSE ${4:val2} )', detail: 'Conditional expression operator', isSnippet: true },
  { name: 'SWITCH', insertText: 'SWITCH ${1:string}( ${2:var} WHEN ${3:val} THEN ${4:res} ELSE ${5:other} )', detail: 'Switch expression operator', isSnippet: true },
  { name: 'VALUE', insertText: 'VALUE #( ${1} )', detail: 'Structure/table value constructor', isSnippet: true },
];

export const ABAP_SYSTEM_FIELDS = [
  { name: 'sy-subrc', detail: 'Return code of last ABAP statement (0 = success)' },
  { name: 'sy-index', detail: 'Current loop pass counter (DO / WHILE)' },
  { name: 'sy-tabix', detail: 'Current internal table row index (LOOP AT / READ TABLE)' },
  { name: 'sy-dbcnt', detail: 'Number of database rows processed by Open SQL' },
  { name: 'sy-datum', detail: 'Current system date (YYYYMMDD)' },
  { name: 'sy-uzeit', detail: 'Current system time (HHMMSS)' },
  { name: 'sy-uname', detail: 'Current user name' },
  { name: 'sy-mandt', detail: 'Current client number' },
  { name: 'sy-langu', detail: 'Current logon language' },
];

const CLASSIC_ONLY_KEYWORDS = new Set([
  'REPORT', 'PROGRAM', 'WRITE', 'PARAMETERS', 'PARAMETER', 'SELECT-OPTIONS',
  'FORM', 'ENDFORM', 'PERFORM', 'TABLES', 'OCCURS', 'ULINE', 'NEW-LINE', 'SKIP',
  'START-OF-SELECTION', 'END-OF-SELECTION', 'INITIALIZATION', 'SELECTION-SCREEN',
  'CREATE', 'MOVE-CORRESPONDING',
]);

const STATEMENT_START_KEYWORDS = [
  'REPORT', 'PROGRAM', 'DATA', 'FINAL', 'TYPES', 'CONSTANTS', 'PARAMETERS', 'PARAMETER',
  'SELECT-OPTIONS', 'FIELD-SYMBOLS', 'START-OF-SELECTION', 'END-OF-SELECTION', 'INITIALIZATION',
  'WRITE', 'ULINE', 'SKIP', 'NEW-LINE', 'IF', 'ELSEIF', 'ELSE', 'ENDIF',
  'CASE', 'WHEN', 'ENDCASE', 'DO', 'ENDDO', 'WHILE', 'ENDWHILE',
  'LOOP', 'ENDLOOP', 'EXIT', 'CONTINUE', 'CHECK', 'RETURN',
  'SELECT', 'INSERT', 'UPDATE', 'MODIFY', 'DELETE', 'APPEND', 'SORT', 'READ',
  'CLEAR', 'REFRESH', 'FREE', 'COLLECT', 'DESCRIBE',
  'CONCATENATE', 'SPLIT', 'CONDENSE', 'TRANSLATE', 'REPLACE', 'FIND', 'SHIFT',
  'FORM', 'ENDFORM', 'PERFORM', 'CLASS', 'ENDCLASS', 'METHOD', 'ENDMETHOD',
  'METHODS', 'CLASS-METHODS', 'CLASS-DATA', 'INTERFACES', 'PUBLIC', 'PROTECTED', 'PRIVATE',
  'TRY', 'CATCH', 'CLEANUP', 'ENDTRY', 'RAISE', 'MESSAGE', 'CALL',
];

const CLOUD_API_SUGGESTIONS = [
  { name: 'IF_OO_ADT_CLASSRUN', detail: 'Released C1 Interface — Console Runner (main( out ))' },
  { name: 'CL_ABAP_CONTEXT_INFO', detail: 'Released C1 Class — Cloud-safe user/date/time info' },
  { name: 'CL_ABAP_UNIT_ASSERT', detail: 'Released C1 Class — ABAP Unit assertions' },
  { name: 'CX_SY_ZERODIVIDE', detail: 'Released C1 Exception — Division by zero' },
  { name: 'CX_SY_ITAB_LINE_NOT_FOUND', detail: 'Released C1 Exception — Table line not found' },
  { name: 'CX_ROOT', detail: 'Released C1 Exception — Root exception class' },
];

export const ABAP_HELP_DOCS = {
  REPORT: {
    syntax: 'REPORT prog_name [NO STANDARD PAGE HEADING] [LINE-SIZE n].',
    summary: 'Introduces an executable ABAP program (type 1 report). Executable statements can follow directly — explicit START-OF-SELECTION is optional for simple reports.',
    example: 'REPORT z_hello_world.\n\nWRITE \'Hello, ABAP!\'.',
  },
  DATA: {
    syntax: 'DATA var_name TYPE type_name [LENGTH n] [DECIMALS d] [VALUE val].',
    summary: 'Declares a variable, structure, or internal table in the current scope. Inline declarations DATA(lv_x) = ... are also supported in modern ABAP.',
    example: 'DATA lv_name TYPE string VALUE \'SAP GUI\'.\nDATA lt_items TYPE STANDARD TABLE OF ty_item WITH DEFAULT KEY.',
  },
  TYPES: {
    syntax: 'TYPES ty_name TYPE ... / TYPES: BEGIN OF ty_struct, ... END OF ty_struct.',
    summary: 'Defines a local data type (elementary, structured, or table type) without allocating runtime memory.',
    example: 'TYPES: BEGIN OF ty_emp,\n         id   TYPE i,\n         name TYPE string,\n       END OF ty_emp.',
  },
  IF: {
    syntax: 'IF log_exp. ... [ELSEIF log_exp. ...] [ELSE. ...] ENDIF.',
    summary: 'Conditional control structure. Evaluates logical expressions using =, <>, <, <=, >, >=, EQ, NE, LT, GT, AND, OR, NOT, IS INITIAL.',
    example: 'IF lv_score >= 90.\n  WRITE: / \'Grade A\'.\nELSE.\n  WRITE: / \'Keep practicing\'.\nENDIF.',
  },
  DO: {
    syntax: 'DO [n TIMES]. ... ENDDO.',
    summary: 'Unconditional loop executed n times (or until EXIT). System field sy-index holds the current 1-based iteration count.',
    example: 'DO 5 TIMES.\n  WRITE: / \'Iteration:\', sy-index.\nENDDO.',
  },
  WHILE: {
    syntax: 'WHILE log_exp. ... ENDWHILE.',
    summary: 'Conditional loop executed as long as the logical expression evaluates to true. System field sy-index tracks iterations.',
    example: 'WHILE lv_count < 10.\n  lv_count = lv_count + 1.\nENDWHILE.',
  },
  LOOP: {
    syntax: 'LOOP AT itab INTO wa [WHERE cond]. ... ENDLOOP.',
    summary: 'Iterates over rows of an internal table. System field sy-tabix contains the current row index (1-based).',
    example: 'LOOP AT lt_orders INTO ls_order WHERE status = \'O\'.\n  WRITE: / ls_order-id, ls_order-amount.\nENDLOOP.',
  },
  SELECT: {
    syntax: 'SELECT [SINGLE] fields FROM dbtable INTO [TABLE] @target [WHERE cond] [ORDER BY ...].',
    summary: 'Open SQL query statement to read rows from database tables or CDS views into a work area or internal table. Sets sy-subrc (0 = found, 4 = not found) and sy-dbcnt.',
    example: 'SELECT carrid, connid, price\n  FROM sflight\n  INTO TABLE @lt_flights\n  WHERE carrid = \'LH\'.',
  },
  FORM: {
    syntax: 'FORM form_name [USING p1] [CHANGING p2]. ... ENDFORM.',
    summary: 'Defines a classic ABAP subroutine modularisation unit, invoked via PERFORM.',
    example: 'FORM calc_total USING iv_a TYPE i iv_b TYPE i CHANGING ev_sum TYPE i.\n  ev_sum = iv_a + iv_b.\nENDFORM.',
  },
  PERFORM: {
    syntax: 'PERFORM form_name [USING a1] [CHANGING a2].',
    summary: 'Calls a FORM subroutine defined in the program or an external program.',
    example: 'PERFORM calc_total USING 10 25 CHANGING lv_result.',
  },
  CLASS: {
    syntax: 'CLASS lcl_name DEFINITION. ... ENDCLASS. / CLASS lcl_name IMPLEMENTATION. ... ENDCLASS.',
    summary: 'Declares and implements an ABAP Objects class with PUBLIC, PROTECTED, and PRIVATE sections.',
    example: 'CLASS lcl_greeter DEFINITION.\n  PUBLIC SECTION.\n    METHODS greet IMPORTING iv_name TYPE string.\nENDCLASS.',
  },
  WRITE: {
    syntax: 'WRITE[:] [/] expr1 [, expr2 ...].',
    summary: 'Outputs formatted text or variable values to the classic ABAP list buffer. Leading slash "/" starts a new line.',
    example: 'WRITE: / \'Total:\', lv_total.',
  },
  APPEND: {
    syntax: 'APPEND wa TO itab. / APPEND VALUE #( ... ) TO itab.',
    summary: 'Appends a new row to the end of a standard internal table.',
    example: 'APPEND ls_item TO lt_items.',
  },
  READ: {
    syntax: 'READ TABLE itab INTO wa [INDEX idx | WITH KEY f = v].',
    summary: 'Reads a single line from an internal table by index or key. Sets sy-subrc = 0 if found, 4 otherwise.',
    example: 'READ TABLE lt_items INTO ls_item WITH KEY id = 10.',
  },
};

export const ABAP_PATTERNS = [
  {
    name: 'IF ... ELSE ... ENDIF',
    category: 'Control Flow',
    code: "IF lv_flag = abap_true.\n  WRITE: / 'Condition met'.\nELSE.\n  WRITE: / 'Condition not met'.\nENDIF.",
  },
  {
    name: 'CASE ... WHEN ... ENDCASE',
    category: 'Control Flow',
    code: "CASE lv_code.\n  WHEN 'A'.\n    WRITE: / 'Option A'.\n  WHEN 'B'.\n    WRITE: / 'Option B'.\n  WHEN OTHERS.\n    WRITE: / 'Other'.\nENDCASE.",
  },
  {
    name: 'LOOP AT itab INTO wa',
    category: 'Internal Tables',
    code: 'LOOP AT lt_table INTO ls_row.\n  WRITE: / sy-tabix, ls_row-field.\nENDLOOP.',
  },
  {
    name: 'DO n TIMES ... ENDDO',
    category: 'Loops',
    code: "DO 5 TIMES.\n  WRITE: / 'Step:', sy-index.\nENDDO.",
  },
  {
    name: 'WHILE ... ENDWHILE',
    category: 'Loops',
    code: 'WHILE lv_counter < 10.\n  lv_counter = lv_counter + 1.\nENDWHILE.',
  },
  {
    name: 'TYPES Structure & Table Type',
    category: 'Data Types',
    code: 'TYPES: BEGIN OF ty_record,\n         id   TYPE i,\n         name TYPE string,\n       END OF ty_record.\nTYPES tt_records TYPE STANDARD TABLE OF ty_record WITH DEFAULT KEY.',
  },
  {
    name: 'SELECT ... INTO TABLE',
    category: 'Open SQL',
    code: "SELECT field1, field2\n  FROM ztable\n  INTO TABLE @lt_result\n  WHERE field1 = @lv_key.\nIF sy-subrc = 0.\n  WRITE: / 'Rows found:', sy-dbcnt.\nENDIF.",
  },
  {
    name: 'FORM ... ENDFORM Subroutine',
    category: 'Modularisation',
    code: 'FORM my_routine USING    iv_input  TYPE string\n                CHANGING ev_output TYPE string.\n  ev_output = iv_input.\nENDFORM.',
  },
  {
    name: 'Local CLASS Definition & Implementation',
    category: 'OO ABAP',
    code: "CLASS lcl_helper DEFINITION.\n  PUBLIC SECTION.\n    METHODS run IMPORTING iv_text TYPE string.\nENDCLASS.\n\nCLASS lcl_helper IMPLEMENTATION.\n  METHOD run.\n    WRITE: / iv_text.\n  ENDMETHOD.\nENDCLASS.",
  },
  {
    name: 'TRY ... CATCH ... ENDTRY',
    category: 'Exceptions',
    code: "TRY.\n    lv_res = lv_a / lv_b.\n  CATCH cx_sy_zerodivide.\n    WRITE: / 'Division by zero'.\nENDTRY.",
  },
];

/**
 * Lightweight symbol extractor for context-aware autocomplete.
 */
export function extractSymbolsForCompletion(source) {
  const variables = new Map(); // UPPER -> { name, kind, typeName, isTable, isStruct }
  const types = new Map(); // UPPER -> { name, isTable, fields: [] }
  const fieldSymbols = new Set();
  const classes = new Map(); // UPPER -> { name, methods: [] }
  const forms = new Set();

  const lines = String(source || '').split(/\r?\n/);
  let currentStruct = null;
  let currentClass = null;
  let activeChain = null; // 'DATA' | 'PARAMETERS' | 'CONSTANTS' | 'TYPES'

  for (const raw of lines) {
    if (raw.startsWith('*')) continue;
    const line = raw.replace(/".*$/, '').trim();
    if (!line) continue;

    // Struct BEGIN OF / END OF
    const beginM = line.match(/^(?:(TYPES|DATA)\s*:?\s*)?BEGIN\s+OF\s+([a-zA-Z_][a-zA-Z0-9_]*)/i);
    if (beginM) {
      const kind = (beginM[1] || activeChain || 'TYPES').toUpperCase();
      currentStruct = { name: beginM[2], kind, fields: [] };
      if (kind === 'TYPES') types.set(beginM[2].toUpperCase(), { name: beginM[2], isTable: false, fields: currentStruct.fields });
      else variables.set(beginM[2].toUpperCase(), { name: beginM[2], kind: 'DATA', typeName: 'STRUCT', isTable: false, isStruct: true, fields: currentStruct.fields });
      continue;
    }
    if (/^END\s+OF\b/i.test(line)) {
      currentStruct = null;
      if (line.endsWith('.')) activeChain = null;
      continue;
    }
    if (currentStruct) {
      const fldM = line.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s+(?:TYPE|LIKE)\s+([a-zA-Z_][a-zA-Z0-9_]*)/i);
      if (fldM) currentStruct.fields.push({ name: fldM[1], typeName: fldM[2].toUpperCase() });
      continue;
    }

    // CLASS / METHODS / FORM
    const clsM = line.match(/^CLASS\s+([a-zA-Z_][a-zA-Z0-9_]*)\s+DEFINITION/i);
    if (clsM) {
      currentClass = clsM[1].toUpperCase();
      if (!classes.has(currentClass)) classes.set(currentClass, { name: clsM[1], methods: [] });
      continue;
    }
    if (/^ENDCLASS\b/i.test(line)) {
      currentClass = null;
      continue;
    }
    if (currentClass) {
      const methM = line.match(/^(?:CLASS-)?METHODS\s*:?\s*([a-zA-Z_][a-zA-Z0-9_]*)/i);
      if (methM) classes.get(currentClass).methods.push(methM[1]);
    }
    const formM = line.match(/^FORM\s+([a-zA-Z_][a-zA-Z0-9_]*)/i);
    if (formM) {
      forms.add(formM[1]);
      continue;
    }

    // Inline DATA(lv_x) / FINAL(lv_x)
    const inlineRe = /\b(?:DATA|FINAL)\(\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\)/gi;
    let im;
    while ((im = inlineRe.exec(line)) !== null) {
      variables.set(im[1].toUpperCase(), { name: im[1], kind: 'DATA', typeName: 'ANY', isTable: false, isStruct: false });
    }

    // FIELD-SYMBOLS <fs>
    const fsRe = /<([a-zA-Z_][a-zA-Z0-9_]*)>/g;
    let fm;
    if (/\bFIELD-SYMBOLS\b|\bFIELD-SYMBOL\(/i.test(line)) {
      while ((fm = fsRe.exec(line)) !== null) fieldSymbols.add(`<${fm[1]}>`);
    }

    // Chain start detection: DATA:, PARAMETERS:, CONSTANTS:, TYPES:
    const chainStart = line.match(/^(DATA|FINAL|PARAMETERS|PARAMETER|CONSTANTS|TYPES)\s*:(.*)$/i);
    if (chainStart) {
      activeChain = chainStart[1].toUpperCase();
      const rest = chainStart[2].trim();
      if (rest) parseDeclFragment(activeChain, rest);
      if (line.endsWith('.')) activeChain = null;
      continue;
    }

    if (activeChain) {
      parseDeclFragment(activeChain, line);
      if (line.endsWith('.')) activeChain = null;
      continue;
    }

    // Single-line declarations
    const singleM = line.match(/^(DATA|FINAL|PARAMETERS|PARAMETER|CONSTANTS|TYPES|SELECT-OPTIONS)\s+(.*)$/i);
    if (singleM) {
      parseDeclFragment(singleM[1].toUpperCase(), singleM[2]);
    }
  }

  function parseDeclFragment(kind, fragment) {
    const clean = fragment.replace(/[.,]\s*$/, '').trim();
    if (!clean) return;
    const m = clean.match(/^([a-zA-Z_][a-zA-Z0-9_]*)(?:\(\d+\))?(?:\s+(?:TYPE|LIKE)\s+(?:(STANDARD|SORTED|HASHED)\s+)?(?:(TABLE\s+OF)\s+)?(?:(REF\s+TO)\s+)?([a-zA-Z_][a-zA-Z0-9_/]*))?/i);
    if (!m) return;
    const name = m[1];
    const isTable = Boolean(m[3]) || kind === 'SELECT-OPTIONS' || /^tt_/i.test(name);
    const typeName = (m[5] || (/\bAS\s+CHECKBOX\b/i.test(clean) ? 'ABAP_BOOL' : 'C')).toUpperCase();
    const typeInfo = types.get(typeName);
    const resolvedIsTable = isTable || Boolean(typeInfo?.isTable);
    if (kind === 'TYPES') {
      types.set(name.toUpperCase(), { name, isTable: resolvedIsTable, fields: typeInfo?.fields || [] });
    } else {
      variables.set(name.toUpperCase(), {
        name,
        kind: kind === 'PARAMETER' ? 'PARAMETERS' : kind,
        typeName,
        isTable: resolvedIsTable,
        isStruct: Boolean(typeInfo?.fields?.length),
        fields: typeInfo?.fields || [],
      });
    }
  }

  return { variables, types, fieldSymbols, classes, forms };
}

function isInsideCommentOrString(linePrefix) {
  if (/^\s*\*/.test(linePrefix)) return true;
  let inSingle = false;
  for (let i = 0; i < linePrefix.length; i++) {
    const ch = linePrefix[i];
    if (ch === "'") {
      if (inSingle && linePrefix[i + 1] === "'") {
        i++;
        continue;
      }
      inSingle = !inSingle;
    } else if (ch === '"' && !inSingle) {
      return true;
    }
  }
  return inSingle;
}

/**
 * Pure, context-aware ABAP completion engine.
 * - Never fires on empty line, after ".", after "REPORT ", or after generic whitespace unless isManual (Ctrl+Space).
 * - Uses syntactic context (TYPE, LOOP AT, INTO, WRITE, DATA, PARAMETERS, sy-, struct-, obj->).
 * - Respects CLASSIC_ABAP vs ABAP_CLOUD mode.
 */
export function computeAbapCompletions({
  source = '',
  lineText = '',
  column = 1,
  isManual = false,
  languageMode = 'CLASSIC_ABAP',
  dictionary = null,
  dbTables = null,
}) {
  const beforeCursor = lineText.slice(0, Math.max(0, column - 1));
  if (isInsideCommentOrString(beforeCursor)) return [];

  const isCloud = languageMode === 'ABAP_CLOUD';

  // Extract the current token prefix immediately before cursor (supports hyphenated tokens like sy-subrc or SELECT-OPTIONS)
  const tokenMatch = beforeCursor.match(/([a-zA-Z_<>][a-zA-Z0-9_<>-]*)$/);
  const currentToken = tokenMatch ? tokenMatch[1] : '';
  const beforeToken = currentToken ? beforeCursor.slice(0, beforeCursor.length - currentToken.length) : beforeCursor;
  const trimmedBeforeCursor = beforeCursor.trimEnd();

  // Check explicit member/system-field access triggers: sy-, ls_row-, lo_obj->, lcl=>
  const memberArrowMatch = beforeCursor.match(/([a-zA-Z_][a-zA-Z0-9_]*)(->|=>)([a-zA-Z0-9_]*)$/);
  const hyphenPrefixMatch = currentToken.match(/^([a-zA-Z_][a-zA-Z0-9_]*)-([a-zA-Z0-9_]*)$/);

  // Suppress automatic popup when cursor is on empty line, after '.', or after trailing whitespace with no typed prefix
  if (!isManual && !memberArrowMatch && !hyphenPrefixMatch) {
    if (!currentToken) return [];
    if (/\.\s*$/.test(trimmedBeforeCursor)) return [];
  }

  // Suppress unnecessary popup right after REPORT / PROGRAM <name>
  if (/^\s*(?:REPORT|PROGRAM)\s+[a-zA-Z0-9_]*$/i.test(beforeCursor)) {
    return [];
  }

  // On automatic typing, require at least 1 character (or 2+ for generic statement start? 1 char is fine when strictly filtered by prefix!)
  const symbols = extractSymbolsForCompletion(source);
  const items = [];
  const seen = new Set();

  const addItem = (label, { kind = 'Keyword', insertText = label, detail = '', priority = 1, isSnippet = false } = {}) => {
    const key = `${kind}:${label.toUpperCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    items.push({ label, kind, insertText, detail, priority, isSnippet });
  };

  // 1. Member access: obj->method or class=>method
  if (memberArrowMatch) {
    const targetName = memberArrowMatch[1].toUpperCase();
    const memberPrefix = memberArrowMatch[3].toUpperCase();
    if (targetName === 'OUT') {
      addItem('write', { kind: 'Method', insertText: 'write( ${1:expr} )', detail: 'IF_OO_ADT_CLASSRUN~OUT->WRITE', priority: 0, isSnippet: true });
    }
    if (targetName === 'CL_ABAP_CONTEXT_INFO') {
      addItem('get_user_technical_name', { kind: 'Method', insertText: 'get_user_technical_name( )', detail: 'Released C1 method', priority: 0 });
      addItem('get_system_date', { kind: 'Method', insertText: 'get_system_date( )', detail: 'Released C1 method', priority: 0 });
      addItem('get_system_time', { kind: 'Method', insertText: 'get_system_time( )', detail: 'Released C1 method', priority: 0 });
    }
    const varInfo = symbols.variables.get(targetName);
    const clsName = varInfo ? varInfo.typeName : targetName;
    const cls = symbols.classes.get(clsName);
    if (cls) {
      for (const m of cls.methods) {
        addItem(m, { kind: 'Method', insertText: `${m}( )`, detail: `Method of ${cls.name}`, priority: 0 });
      }
    }
    return filterAndRank(items, memberPrefix, isManual);
  }

  // 2. System field (sy-*) or structure component (ls_row-field)
  if (hyphenPrefixMatch) {
    const root = hyphenPrefixMatch[1].toUpperCase();
    if (root === 'SY') {
      for (const sf of ABAP_SYSTEM_FIELDS) {
        addItem(sf.name, { kind: 'Constant', insertText: sf.name, detail: sf.detail, priority: 0 });
      }
      return filterAndRank(items, currentToken.toUpperCase(), true);
    }
    const v = symbols.variables.get(root);
    if (v?.fields?.length) {
      for (const f of v.fields) {
        addItem(`${v.name}-${f.name}`, { kind: 'Field', insertText: `${v.name}-${f.name}`, detail: `Component (${f.typeName})`, priority: 0 });
      }
      return filterAndRank(items, currentToken.toUpperCase(), true);
    }
  }

  // Analyze syntactic context from text before current token (strip leading chain commas if any)
  const stmtBefore = beforeToken.replace(/^\s*/, '');

  // Context A: After TYPE / TYPE [STANDARD|SORTED|HASHED] TABLE OF / TYPE REF TO / LIKE
  if (/\b(?:TYPE|LIKE)(?:\s+(?:STANDARD|SORTED|HASHED))?(?:\s+TABLE\s+OF)?(?:\s+REF\s+TO)?\s+$/i.test(beforeToken)) {
    const isRefTo = /\bREF\s+TO\s+$/i.test(beforeToken);
    if (isRefTo) {
      for (const cls of symbols.classes.values()) {
        addItem(cls.name, { kind: 'Class', detail: 'Local ABAP Class', priority: 0 });
      }
      for (const api of CLOUD_API_SUGGESTIONS) {
        addItem(api.name, { kind: 'Class', detail: api.detail, priority: 1 });
      }
    } else {
      for (const t of ABAP_ELEMENTARY_TYPES) {
        addItem(t.name, { kind: 'Type', detail: t.detail, priority: 0 });
      }
      for (const t of symbols.types.values()) {
        addItem(t.name, { kind: 'Type', detail: t.isTable ? 'Local Table Type' : 'Local ABAP Type', priority: 0 });
      }
      if (dictionary) {
        for (const k of Object.keys(dictionary)) {
          addItem(k, { kind: 'Type', detail: 'DDIC Type', priority: 1 });
        }
      }
      if (dbTables) {
        for (const tName of Object.keys(dbTables)) {
          addItem(tName, { kind: 'Type', detail: 'Database Table', priority: 1 });
        }
      }
      if (!/\bTABLE\s+OF\s+$/i.test(beforeToken)) {
        addItem('STANDARD TABLE OF', { kind: 'Keyword', detail: 'Standard internal table type', priority: 1 });
        addItem('SORTED TABLE OF', { kind: 'Keyword', detail: 'Sorted internal table type', priority: 1 });
        addItem('HASHED TABLE OF', { kind: 'Keyword', detail: 'Hashed internal table type', priority: 1 });
        addItem('REF TO', { kind: 'Keyword', detail: 'Object / data reference type', priority: 1 });
      }
    }
    return filterAndRank(items, currentToken.toUpperCase(), isManual);
  }

  // Context B: After LOOP AT
  if (/\bLOOP\s+AT\s+$/i.test(beforeToken)) {
    for (const v of symbols.variables.values()) {
      if (v.isTable) {
        addItem(v.name, { kind: 'Variable', detail: `Internal Table (${v.typeName})`, priority: 0 });
      }
    }
    // Fallback: if no explicit table was detected, still show variables on manual Ctrl+Space
    if (items.length === 0) {
      for (const v of symbols.variables.values()) {
        addItem(v.name, { kind: 'Variable', detail: `Local Variable (${v.typeName})`, priority: 1 });
      }
    }
    return filterAndRank(items, currentToken.toUpperCase(), isManual);
  }

  // Context C: After INTO TABLE / INTO / ASSIGNING
  if (/\bINTO\s+TABLE\s+@?$/i.test(beforeToken)) {
    for (const v of symbols.variables.values()) {
      if (v.isTable) addItem(v.name, { kind: 'Variable', detail: `Internal Table (${v.typeName})`, priority: 0 });
    }
    addItem('DATA(lt_result)', { kind: 'Snippet', insertText: 'DATA(${1:lt_result})', detail: 'Inline internal table declaration', priority: 1, isSnippet: true });
    return filterAndRank(items, currentToken.toUpperCase(), isManual);
  }
  if (/\bINTO\s+@?$/i.test(beforeToken)) {
    for (const v of symbols.variables.values()) {
      if (!v.isTable) addItem(v.name, { kind: 'Variable', detail: `Work Area / Variable (${v.typeName})`, priority: 0 });
    }
    addItem('DATA(ls_row)', { kind: 'Snippet', insertText: 'DATA(${1:ls_row})', detail: 'Inline work area declaration', priority: 0, isSnippet: true });
    addItem('TABLE', { kind: 'Keyword', detail: 'Read rows into internal table', priority: 1 });
    return filterAndRank(items, currentToken.toUpperCase(), isManual);
  }
  if (/\bASSIGNING\s+$/i.test(beforeToken)) {
    for (const fs of symbols.fieldSymbols) {
      addItem(fs, { kind: 'Variable', detail: 'Field Symbol', priority: 0 });
    }
    addItem('FIELD-SYMBOL(<ls_row>)', { kind: 'Snippet', insertText: 'FIELD-SYMBOL(<${1:ls_row}>)', detail: 'Inline field-symbol declaration', priority: 0, isSnippet: true });
    return filterAndRank(items, currentToken.toUpperCase(), isManual);
  }

  // Context D: After WRITE / WRITE:
  if (/^\s*WRITE\s*:?\s*(?:\/|\s|,)*$/i.test(beforeToken) || /^\s*WRITE\s*:?.*,\s*$/i.test(beforeToken)) {
    for (const v of symbols.variables.values()) {
      addItem(v.name, { kind: 'Variable', detail: `${v.kind} (${v.typeName})`, priority: 0 });
    }
    for (const sf of ABAP_SYSTEM_FIELDS) {
      addItem(sf.name, { kind: 'Constant', detail: sf.detail, priority: 1 });
    }
    for (const fn of ABAP_BUILTIN_FUNCTIONS) {
      addItem(fn.name, { kind: 'Function', insertText: fn.insertText, detail: fn.detail, priority: 1, isSnippet: fn.isSnippet });
    }
    return filterAndRank(items, currentToken.toUpperCase(), isManual);
  }

  // Context E: After DATA / DATA:
  if (/^\s*DATA\s*:?\s+$/i.test(beforeToken)) {
    addItem('BEGIN OF', { kind: 'Keyword', detail: 'Declare local structure', priority: 0 });
    addItem('END OF', { kind: 'Keyword', detail: 'Close local structure', priority: 1 });
    addItem('DATA(lv_var) = ', { kind: 'Snippet', insertText: 'DATA(${1:lv_var}) = ${2:value}.', detail: 'Inline variable declaration', priority: 0, isSnippet: true });
    return filterAndRank(items, currentToken.toUpperCase(), isManual);
  }

  // Context F: Parameter clauses after PARAMETERS <name> ...
  if (/^\s*PARAMETERS?\s*:?\s+[a-zA-Z_][a-zA-Z0-9_]*(?:\(\d+\))?\s+/i.test(beforeToken)) {
    for (const kw of ['TYPE', 'LIKE', 'DEFAULT', 'OBLIGATORY', 'AS CHECKBOX', 'LOWER CASE', 'LENGTH', 'DECIMALS']) {
      addItem(kw, { kind: 'Keyword', detail: 'PARAMETERS clause', priority: 0 });
    }
    return filterAndRank(items, currentToken.toUpperCase(), isManual);
  }

  // Context G: DATA / CONSTANTS clauses after variable name
  if (/^\s*(?:DATA|CONSTANTS)\s*:?\s+[a-zA-Z_][a-zA-Z0-9_]*(?:\(\d+\))?\s+/i.test(beforeToken)) {
    for (const kw of ['TYPE', 'LIKE', 'VALUE', 'LENGTH', 'DECIMALS', 'WITH DEFAULT KEY', 'WITH EMPTY KEY']) {
      addItem(kw, { kind: 'Keyword', detail: 'Declaration clause', priority: 0 });
    }
    return filterAndRank(items, currentToken.toUpperCase(), isManual);
  }

  // Context H: Statement start (empty line or beginning of a statement)
  const isStatementStart = stmtBefore === '' || /\.\s*$/.test(stmtBefore);
  if (isStatementStart) {
    for (const kw of STATEMENT_START_KEYWORDS) {
      if (isCloud && CLASSIC_ONLY_KEYWORDS.has(kw)) continue;
      addItem(kw, {
        kind: 'Keyword',
        detail: ABAP_HELP_DOCS[kw]?.summary?.slice(0, 65) || 'ABAP Statement',
        priority: 0,
      });
    }
    if (isCloud) {
      for (const api of CLOUD_API_SUGGESTIONS) {
        addItem(api.name, { kind: 'Class', detail: api.detail, priority: 1 });
      }
    }
    for (const v of symbols.variables.values()) {
      addItem(v.name, { kind: 'Variable', detail: `${v.kind} (${v.typeName})`, priority: 1 });
    }
    return filterAndRank(items, currentToken.toUpperCase(), isManual);
  }

  // Context I: General expression / mid-statement (only relevant identifiers, functions, and mode-safe keywords)
  for (const v of symbols.variables.values()) {
    addItem(v.name, { kind: 'Variable', detail: `${v.kind} (${v.typeName})`, priority: 0 });
  }
  for (const sf of ABAP_SYSTEM_FIELDS) {
    addItem(sf.name, { kind: 'Constant', detail: sf.detail, priority: 1 });
  }
  for (const fn of ABAP_BUILTIN_FUNCTIONS) {
    addItem(fn.name, { kind: 'Function', insertText: fn.insertText, detail: fn.detail, priority: 1, isSnippet: fn.isSnippet });
  }
  for (const kw of ABAP_KEYWORDS) {
    if (isCloud && CLASSIC_ONLY_KEYWORDS.has(kw)) continue;
    addItem(kw, {
      kind: kw.startsWith('SY-') ? 'Constant' : 'Keyword',
      detail: ABAP_HELP_DOCS[kw]?.summary?.slice(0, 65) || 'ABAP Keyword',
      priority: 2,
    });
  }
  if (isCloud) {
    for (const api of CLOUD_API_SUGGESTIONS) {
      addItem(api.name, { kind: 'Class', detail: api.detail, priority: 1 });
    }
  }

  return filterAndRank(items, currentToken.toUpperCase(), isManual);
}

function filterAndRank(items, prefixUpper, isManual) {
  let matched = items;
  if (prefixUpper) {
    matched = items.filter((it) => it.label.toUpperCase().startsWith(prefixUpper));
    // If no exact prefix matches and invoked manually, allow substring match
    if (matched.length === 0 && isManual) {
      matched = items.filter((it) => it.label.toUpperCase().includes(prefixUpper));
    }
  }
  return matched
    .map((it) => {
      const upper = it.label.toUpperCase();
      const exactPrefix = prefixUpper && upper.startsWith(prefixUpper) ? 0 : 1;
      return {
        ...it,
        sortText: `${exactPrefix}_${it.priority}_${upper}`,
      };
    })
    .sort((a, b) => a.sortText.localeCompare(b.sortText));
}

export function registerAbapLanguage(monaco, options = {}) {
  const getLanguageMode = options.getLanguageMode || (() => 'CLASSIC_ABAP');
  const getDictionary = options.getDictionary || (() => null);
  const getDbTables = options.getDbTables || (() => null);
  monaco.languages.register({ id: 'abap', aliases: ['ABAP', 'abap'], extensions: ['.abap'] });

  // Monarch Tokenizer for Classic ABAP Syntax Highlighting
  monaco.languages.setMonarchTokensProvider('abap', {
    ignoreCase: true,
    keywords: ABAP_KEYWORDS,
    systemFields: ['sy-subrc', 'sy-tabix', 'sy-index', 'sy-datum', 'sy-uzeit', 'sy-uname', 'sy-dbcnt', 'sy-mandt', 'sy-langu'],
    operators: ['=', '<>', '!=', '<=', '>=', '<', '>', '+', '-', '*', '/', '->', '=>', '~'],
    tokenizer: {
      root: [
        // Column-1 star comment
        [/^\*.*$/, 'comment'],
        // Inline double-quote comment
        [/".*$/, 'comment'],
        // Single-quoted string literal
        [/'([^']|'')*'/, 'string'],
        // String template |...|
        [/\|[^|]*\|/, 'string'],
        // System fields sy-*
        [/\bsy-[a-z0-9_]+\b/i, 'variable.predefined'],
        // Numbers
        [/\b\d+(\.\d+)?\b/, 'number'],
        // Identifiers & keywords
        [
          /[a-zA-Z_][a-zA-Z0-9_-]*/,
          {
            cases: {
              '@keywords': 'keyword',
              '@default': 'identifier',
            },
          },
        ],
        // Brackets & punctuation
        [/[()[\]{}]/, '@brackets'],
        [/[.,:]/, 'delimiter'],
        [/[=<>!+\-*/~]+/, 'operator'],
      ],
    },
  });

  // Language Configuration: Brackets, Auto-Closing, Indentation
  monaco.languages.setLanguageConfiguration('abap', {
    comments: {
      lineComment: '"',
    },
    brackets: [
      ['(', ')'],
      ['[', ']'],
      ['{', '}'],
    ],
    autoClosingPairs: [
      { open: '(', close: ')' },
      { open: '[', close: ']' },
      { open: "'", close: "'", notIn: ['string', 'comment'] },
      { open: '|', close: '|', notIn: ['string', 'comment'] },
    ],
    surroundingPairs: [
      { open: '(', close: ')' },
      { open: '[', close: ']' },
      { open: "'", close: "'" },
    ],
    indentationRules: {
      increaseIndentPattern: /^\s*(IF|ELSEIF|ELSE|CASE|WHEN|LOOP|DO|WHILE|FORM|CLASS|METHOD|TRY|CATCH|CLEANUP|TYPES:\s*BEGIN\s+OF|DATA:\s*BEGIN\s+OF|BEGIN\s+OF)\b/i,
      decreaseIndentPattern: /^\s*(ENDIF|ELSEIF|ELSE|ENDCASE|WHEN|ENDLOOP|ENDDO|ENDWHILE|ENDFORM|ENDCLASS|ENDMETHOD|ENDTRY|CATCH|CLEANUP|END\s+OF)\b/i,
    },
  });

  // Classic SAP GUI ABAP Editor Theme (NOT VS Code)
  monaco.editor.defineTheme('sap-gui-classic', {
    base: 'vs',
    inherit: false,
    rules: [
      { token: '', foreground: '000000', background: 'FFFFFF' },
      { token: 'keyword', foreground: '0000FF', fontStyle: 'bold' },
      { token: 'comment', foreground: '808080', fontStyle: 'italic' },
      { token: 'string', foreground: '008000' },
      { token: 'number', foreground: '800080' },
      { token: 'variable.predefined', foreground: '8B0000', fontStyle: 'bold' },
      { token: 'operator', foreground: '000080' },
      { token: 'delimiter', foreground: '000000' },
      { token: 'identifier', foreground: '000000' },
    ],
    colors: {
      'editor.background': '#FFFFFF',
      'editor.foreground': '#000000',
      'editor.lineHighlightBackground': '#FFF8D6',
      'editor.lineHighlightBorder': '#F0DFA0',
      'editor.selectionBackground': '#B7D5F6',
      'editorLineNumber.foreground': '#4A6382',
      'editorLineNumber.activeForeground': '#000080',
      'editorGutter.background': '#E8F0F8',
      'editorCursor.foreground': '#000000',
      'editorBracketMatch.background': '#D8EBFF',
      'editorBracketMatch.border': '#004B93',
      'editorIndentGuide.background1': '#E2EAF3',
      'editorWidget.background': '#EDF3FA',
      'editorWidget.border': '#6C829B',
      'editorSuggestWidget.background': '#F5F8FC',
      'editorSuggestWidget.border': '#6C829B',
      'editorSuggestWidget.selectedBackground': '#F5D07A',
      'editorSuggestWidget.foreground': '#000000',
    },
  });

  // Code Folding Provider for ABAP Blocks
  monaco.languages.registerFoldingRangeProvider('abap', {
    provideFoldingRanges(model) {
      const ranges = [];
      const stack = [];
      const pairs = {
        IF: 'ENDIF',
        CASE: 'ENDCASE',
        LOOP: 'ENDLOOP',
        DO: 'ENDDO',
        WHILE: 'ENDWHILE',
        FORM: 'ENDFORM',
        CLASS: 'ENDCLASS',
        METHOD: 'ENDMETHOD',
        TRY: 'ENDTRY',
        BEGIN: 'END',
      };
      const closers = new Set(Object.values(pairs));

      for (let i = 1; i <= model.getLineCount(); i++) {
        const raw = model.getLineContent(i);
        if (raw.startsWith('*')) continue;
        const line = raw.replace(/".*$/, '').trim();
        if (!line) continue;

        if (/^(?:TYPES|DATA)\s*:?\s*BEGIN\s+OF\b/i.test(line) || /^BEGIN\s+OF\b/i.test(line)) {
          stack.push({ kw: 'BEGIN', line: i });
          continue;
        }
        if (/^END\s+OF\b/i.test(line)) {
          for (let s = stack.length - 1; s >= 0; s--) {
            if (stack[s].kw === 'BEGIN') {
              const open = stack.splice(s, 1)[0];
              if (i > open.line) ranges.push({ start: open.line, end: i, kind: monaco.languages.FoldingRangeKind.Region });
              break;
            }
          }
          continue;
        }

        const firstWord = line.split(/[\s.:,]+/)[0].toUpperCase();
        if (pairs[firstWord]) {
          stack.push({ kw: firstWord, line: i });
        } else if (closers.has(firstWord)) {
          for (let s = stack.length - 1; s >= 0; s--) {
            if (pairs[stack[s].kw] === firstWord) {
              const open = stack.splice(s, 1)[0];
              if (i > open.line) ranges.push({ start: open.line, end: i, kind: monaco.languages.FoldingRangeKind.Region });
              break;
            }
          }
        }
      }
      return ranges;
    },
  });

  // Context-Aware Auto-Completion Provider (No spurious whitespace/empty-line popups)
  monaco.languages.registerCompletionItemProvider('abap', {
    triggerCharacters: ['-', '>'],
    provideCompletionItems(model, position, context) {
      const lineText = model.getLineContent(position.lineNumber);
      const isManual = context?.triggerKind === monaco.languages.CompletionTriggerKind.Invoke;
      const beforeCursor = lineText.slice(0, position.column - 1);
      const tokenMatch = beforeCursor.match(/([a-zA-Z_<>][a-zA-Z0-9_<>-]*)$/);
      const tokenLen = tokenMatch ? tokenMatch[1].length : 0;

      const range = {
        startLineNumber: position.lineNumber,
        endLineNumber: position.lineNumber,
        startColumn: position.column - tokenLen,
        endColumn: position.column,
      };

      const rawItems = computeAbapCompletions({
        source: model.getValue(),
        lineText,
        column: position.column,
        isManual,
        languageMode: getLanguageMode(),
        dictionary: getDictionary(),
        dbTables: getDbTables(),
      });

      const kindMap = {
        Keyword: monaco.languages.CompletionItemKind.Keyword,
        Variable: monaco.languages.CompletionItemKind.Variable,
        Type: monaco.languages.CompletionItemKind.TypeParameter,
        Class: monaco.languages.CompletionItemKind.Class,
        Method: monaco.languages.CompletionItemKind.Method,
        Field: monaco.languages.CompletionItemKind.Field,
        Function: monaco.languages.CompletionItemKind.Function,
        Constant: monaco.languages.CompletionItemKind.Constant,
        Snippet: monaco.languages.CompletionItemKind.Snippet,
      };

      const suggestions = rawItems.map((it) => ({
        label: it.label,
        kind: kindMap[it.kind] ?? monaco.languages.CompletionItemKind.Keyword,
        insertText: it.insertText,
        insertTextRules: it.isSnippet ? monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet : undefined,
        detail: it.detail,
        sortText: it.sortText,
        range,
      }));

      return { suggestions };
    },
  });
}
