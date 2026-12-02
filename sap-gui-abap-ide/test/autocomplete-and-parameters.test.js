import test from 'node:test';
import assert from 'node:assert/strict';
import { computeAbapCompletions } from '../js/abapLanguage.js';
import { extractSelectionParameters, validateSelectionInputs } from '../js/engine/selectionScreen.js';
import { AbapExecutionController } from '../js/engine/runtime.js';
import { semanticAnalyze } from '../js/engine/semanticAnalyzer.js';

const SAMPLE_REPORT_WITH_CONTEXT = `REPORT z_test.

TYPES: BEGIN OF ty_item,
         id   TYPE i,
         name TYPE string,
       END OF ty_item.

DATA lt_items TYPE STANDARD TABLE OF ty_item WITH DEFAULT KEY.
DATA ls_item TYPE ty_item.
DATA lv_count TYPE i VALUE 1.
PARAMETERS p_name TYPE string OBLIGATORY DEFAULT 'User'.
`;

test('Priority 1 — Autocomplete never pops up on empty line, trailing whitespace, after dot, or after REPORT', () => {
  // 1. Empty line (automatic)
  assert.deepEqual(
    computeAbapCompletions({ source: SAMPLE_REPORT_WITH_CONTEXT, lineText: '', column: 1, isManual: false }),
    []
  );

  // 2. The exact reported bug: "PARAMETERS p_value TYPE " (after trailing space, automatic)
  assert.deepEqual(
    computeAbapCompletions({
      source: 'REPORT z_test.\n\nPARAMETERS p_value TYPE ',
      lineText: 'PARAMETERS p_value TYPE ',
      column: 25,
      isManual: false,
    }),
    []
  );

  // 3. After REPORT <space> or while typing report name
  assert.deepEqual(
    computeAbapCompletions({ source: 'REPORT ', lineText: 'REPORT ', column: 8, isManual: false }),
    []
  );
  assert.deepEqual(
    computeAbapCompletions({ source: 'REPORT z_my', lineText: 'REPORT z_my', column: 12, isManual: false }),
    []
  );

  // 4. After period "."
  assert.deepEqual(
    computeAbapCompletions({ source: 'REPORT z_test.', lineText: 'REPORT z_test.', column: 15, isManual: false }),
    []
  );

  // 5. Inside comments and string literals
  assert.deepEqual(
    computeAbapCompletions({ source: '* PARA', lineText: '* PARA', column: 7, isManual: false }),
    []
  );
  assert.deepEqual(
    computeAbapCompletions({ source: 'WRITE " PARA', lineText: 'WRITE " PARA', column: 13, isManual: false }),
    []
  );
  assert.deepEqual(
    computeAbapCompletions({ source: "WRITE 'PARA", lineText: "WRITE 'PARA", column: 12, isManual: false }),
    []
  );
});

test('Priority 1 — Context-aware suggestions for PARA, TYPE, DATA, WRITE, LOOP AT, INTO, sy-, struct-', () => {
  // 1. Typing "PARA" at statement start -> PARAMETERS, PARAMETER
  const para = computeAbapCompletions({
    source: 'REPORT z_test.\nPARA',
    lineText: 'PARA',
    column: 5,
    isManual: false,
    languageMode: 'CLASSIC_ABAP',
  });
  const paraLabels = para.map((s) => s.label);
  assert.ok(paraLabels.includes('PARAMETERS'), `Expected PARAMETERS, got ${JSON.stringify(paraLabels)}`);
  assert.ok(paraLabels.includes('PARAMETER'), `Expected PARAMETER, got ${JSON.stringify(paraLabels)}`);
  assert.ok(!paraLabels.includes('APPEND'), 'Must not include unrelated keywords');

  // 2. After TYPE <space> with Ctrl+Space (isManual: true) -> ABAP types only, NO ABAP_FALSE/ALIASES/APPEND
  const afterType = computeAbapCompletions({
    source: SAMPLE_REPORT_WITH_CONTEXT,
    lineText: 'PARAMETERS p_value TYPE ',
    column: 25,
    isManual: true,
  });
  const typeLabels = afterType.map((s) => s.label);
  assert.ok(typeLabels.includes('string'));
  assert.ok(typeLabels.includes('i'));
  assert.ok(typeLabels.includes('abap_bool'));
  assert.ok(typeLabels.includes('ty_item'));
  assert.ok(!typeLabels.includes('ABAP_FALSE'), 'Must not dump ABAP_FALSE after TYPE');
  assert.ok(!typeLabels.includes('APPEND'), 'Must not dump APPEND after TYPE');
  assert.ok(!typeLabels.includes('ASCENDING'), 'Must not dump ASCENDING after TYPE');

  // 3. Typing "st" after TYPE -> prioritizes "string"
  const typeStr = computeAbapCompletions({
    source: SAMPLE_REPORT_WITH_CONTEXT,
    lineText: 'PARAMETERS p_value TYPE st',
    column: 27,
    isManual: false,
  });
  assert.ok(typeStr.some((s) => s.label === 'string'));

  // 4. After DATA <space> (Ctrl+Space) -> declaration syntax
  const afterData = computeAbapCompletions({
    source: SAMPLE_REPORT_WITH_CONTEXT,
    lineText: 'DATA ',
    column: 6,
    isManual: true,
  });
  assert.ok(afterData.some((s) => s.label === 'BEGIN OF'));
  assert.ok(afterData.some((s) => s.label.startsWith('DATA(')));

  // 5. After WRITE <space> (Ctrl+Space) -> declared variables, parameters, sy-*, built-ins
  const afterWrite = computeAbapCompletions({
    source: SAMPLE_REPORT_WITH_CONTEXT,
    lineText: 'WRITE: / ',
    column: 10,
    isManual: true,
  });
  const writeLabels = afterWrite.map((s) => s.label);
  assert.ok(writeLabels.includes('p_name'));
  assert.ok(writeLabels.includes('lv_count'));
  assert.ok(writeLabels.includes('sy-index'));
  assert.ok(writeLabels.includes('strlen( )'));

  // 6. After LOOP AT <space> (Ctrl+Space) -> internal table identifiers only
  const afterLoop = computeAbapCompletions({
    source: SAMPLE_REPORT_WITH_CONTEXT,
    lineText: 'LOOP AT ',
    column: 9,
    isManual: true,
  });
  const loopLabels = afterLoop.map((s) => s.label);
  assert.ok(loopLabels.includes('lt_items'), `Expected lt_items in ${JSON.stringify(loopLabels)}`);
  assert.ok(!loopLabels.includes('lv_count'), 'Scalar lv_count should not be suggested for LOOP AT');

  // 7. After INTO <space> (Ctrl+Space) -> work area / inline DATA(...)
  const afterInto = computeAbapCompletions({
    source: SAMPLE_REPORT_WITH_CONTEXT,
    lineText: 'LOOP AT lt_items INTO ',
    column: 23,
    isManual: true,
  });
  const intoLabels = afterInto.map((s) => s.label);
  assert.ok(intoLabels.includes('ls_item'));
  assert.ok(intoLabels.some((l) => l.startsWith('DATA(')));

  // 8. System fields "sy-" and structure components "ls_item-"
  const syItems = computeAbapCompletions({
    source: SAMPLE_REPORT_WITH_CONTEXT,
    lineText: 'WRITE sy-',
    column: 10,
    isManual: false,
  });
  assert.ok(syItems.some((s) => s.label === 'sy-subrc'));
  assert.ok(syItems.some((s) => s.label === 'sy-index'));

  const structItems = computeAbapCompletions({
    source: SAMPLE_REPORT_WITH_CONTEXT,
    lineText: 'WRITE ls_item-',
    column: 15,
    isManual: false,
  });
  assert.ok(structItems.some((s) => s.label === 'ls_item-id'));
  assert.ok(structItems.some((s) => s.label === 'ls_item-name'));
});

test('Priority 1 — Autocomplete respects Classic ABAP vs ABAP Cloud mode', () => {
  const cloudStart = computeAbapCompletions({
    source: '',
    lineText: '',
    column: 1,
    isManual: true,
    languageMode: 'ABAP_CLOUD',
  });
  const labels = cloudStart.map((s) => s.label);
  assert.ok(!labels.includes('WRITE'), 'WRITE must not be suggested in ABAP Cloud mode');
  assert.ok(!labels.includes('PARAMETERS'), 'PARAMETERS must not be suggested in ABAP Cloud mode');
  assert.ok(!labels.includes('REPORT'), 'REPORT must not be suggested in ABAP Cloud mode');
  assert.ok(!labels.includes('FORM'), 'FORM must not be suggested in ABAP Cloud mode');
  assert.ok(labels.includes('CLASS'), 'CLASS must be suggested in ABAP Cloud mode');
  assert.ok(labels.includes('IF_OO_ADT_CLASSRUN'), 'Released C1 APIs must be suggested in ABAP Cloud mode');
});

test('Priority 2 — Selection screen extraction, defaults, obligatory & numeric validation', () => {
  // 1. No PARAMETERS declaration -> empty array (immediate execution)
  assert.deepEqual(extractSelectionParameters("REPORT z_no_params.\nWRITE 'Hi'."), []);

  // 2. Single string parameter
  const p1 = extractSelectionParameters('REPORT z_p1.\nPARAMETERS p_name TYPE string.');
  assert.equal(p1.length, 1);
  assert.equal(p1[0].name, 'P_NAME');
  assert.equal(p1[0].inputKind, 'text');
  assert.equal(p1[0].obligatory, false);

  // 3. Single integer parameter
  const p2 = extractSelectionParameters('REPORT z_p2.\nPARAMETERS p_count TYPE i DEFAULT 5.');
  assert.equal(p2.length, 1);
  assert.equal(p2[0].inputKind, 'integer');
  assert.equal(p2[0].defaultValue, 5);

  // 4. Multiple parameters (chained + singular + boolean + DEFAULT before OBLIGATORY)
  const multiSource = `REPORT z_multi.
PARAMETERS:
  p_name TYPE string OBLIGATORY DEFAULT 'User',
  p_count TYPE i DEFAULT 1,
  p_flag TYPE abap_bool DEFAULT abap_true.
PARAMETER p_code(4) TYPE c DEFAULT 'AB' OBLIGATORY.
PARAMETERS p_chk AS CHECKBOX DEFAULT 'X'.
PARAMETERS p_amt TYPE p DECIMALS 2 DEFAULT '12.50'.`;

  const defs = extractSelectionParameters(multiSource);
  assert.equal(defs.length, 6);
  assert.equal(defs[0].name, 'P_NAME');
  assert.equal(defs[0].obligatory, true);
  assert.equal(defs[0].defaultValue, 'User');
  assert.equal(defs[1].name, 'P_COUNT');
  assert.equal(defs[1].defaultValue, 1);
  assert.equal(defs[2].name, 'P_FLAG');
  assert.equal(defs[2].inputKind, 'boolean');
  assert.equal(defs[2].defaultValue, 'X');
  assert.equal(defs[3].name, 'P_CODE');
  assert.equal(defs[3].length, 4);
  assert.equal(defs[3].obligatory, true);
  assert.equal(defs[3].defaultValue, 'AB');
  assert.equal(defs[4].name, 'P_CHK');
  assert.equal(defs[4].isCheckbox, true);
  assert.equal(defs[4].defaultValue, 'X');
  assert.equal(defs[5].name, 'P_AMT');
  assert.equal(defs[5].inputKind, 'decimal');
  assert.equal(defs[5].decimals, 2);

  // 5. Validation: OBLIGATORY rejects empty, numeric rejects non-integer / invalid decimal
  const bad = validateSelectionInputs(defs, {
    P_NAME: '   ',
    P_COUNT: 'abc',
    P_FLAG: false,
    P_CODE: '',
    P_CHK: false,
    P_AMT: 'not_a_num',
  });
  assert.equal(bad.ok, false);
  const badNames = bad.errors.map((e) => e.name);
  assert.ok(badNames.includes('P_NAME'));
  assert.ok(badNames.includes('P_COUNT'));
  assert.ok(badNames.includes('P_CODE'));
  assert.ok(badNames.includes('P_AMT'));

  // Float rejected for TYPE i
  const badInt = validateSelectionInputs([defs[1]], { P_COUNT: '3.5' });
  assert.equal(badInt.ok, false);

  // 6. Valid inputs pass & coerce properly
  const good = validateSelectionInputs(defs, {
    P_NAME: 'Animesh',
    P_COUNT: '3',
    P_FLAG: true,
    P_CODE: 'SAP123', // truncated to length 4 for TYPE c(4)
    P_CHK: false,
    P_AMT: '19.996',
  });
  assert.equal(good.ok, true);
  assert.equal(good.values.P_NAME, 'Animesh');
  assert.equal(good.values.P_COUNT, 3);
  assert.equal(good.values.P_FLAG, 'X');
  assert.equal(good.values.P_CODE, 'SAP1');
  assert.equal(good.values.P_CHK, '');
  assert.equal(good.values.P_AMT, 20);
});

test('Priority 2 — End-to-end execution & debugging with supplied PARAMETERS values (preserves defaults)', () => {
  const reportSource = `REPORT z_test.

PARAMETERS:
  p_name TYPE string OBLIGATORY DEFAULT 'User',
  p_count TYPE i DEFAULT 1.

START-OF-SELECTION.
  DO p_count TIMES.
    WRITE: / 'Hello,', p_name, '(Iteration:', sy-index, ')'.
  ENDDO.`;

  // Run 1: User enters Animesh & 3
  const defs = extractSelectionParameters(reportSource);
  const validated1 = validateSelectionInputs(defs, { P_NAME: 'Animesh', P_COUNT: '3' });
  assert.equal(validated1.ok, true);

  const ctrl1 = new AbapExecutionController({ source: reportSource, parameters: validated1.values });
  const snap1 = ctrl1.runToCompletion();
  assert.equal(snap1.error, null);
  assert.deepEqual(
    snap1.outputLines.map((l) => l.text),
    [
      'Hello, Animesh (Iteration: 1)',
      'Hello, Animesh (Iteration: 2)',
      'Hello, Animesh (Iteration: 3)',
    ]
  );

  // Run 2: Repeated execution with different values works, and defaults in source remain intact
  const validated2 = validateSelectionInputs(defs, { P_NAME: 'ABAP', P_COUNT: '2' });
  const ctrl2 = new AbapExecutionController({ source: reportSource, parameters: validated2.values });
  const snap2 = ctrl2.runToCompletion();
  assert.deepEqual(
    snap2.outputLines.map((l) => l.text),
    [
      'Hello, ABAP (Iteration: 1)',
      'Hello, ABAP (Iteration: 2)',
    ]
  );

  const defsAfter = extractSelectionParameters(reportSource);
  assert.equal(defsAfter[0].defaultValue, 'User');
  assert.equal(defsAfter[1].defaultValue, 1);

  // Run 3: Debugger uses the supplied parameter values
  const dbg = new AbapExecutionController({ source: reportSource, parameters: { P_NAME: 'DebugUser', P_COUNT: 1 } });
  dbg.start();
  const dbgSnap = dbg.runToCompletion();
  assert.equal(dbgSnap.error, null);
  assert.deepEqual(dbgSnap.outputLines.map((l) => l.text), ['Hello, DebugUser (Iteration: 1)']);

  // Run 4: ABAP Cloud mode rejects classic PARAMETERS
  const cloudCheck = semanticAnalyze('PARAMETERS p_x TYPE i.', { languageMode: 'ABAP_CLOUD' });
  assert.ok(cloudCheck.diagnostics.some((d) => d.code === 'CLOUD010'));
});
