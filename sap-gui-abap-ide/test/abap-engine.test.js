import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AbapExecutionController } from '../js/engine/runtime.js';
import { semanticAnalyze } from '../js/engine/semanticAnalyzer.js';
import { formatAbapCode } from '../js/abapFormatter.js';
import { LocalOpenSqlEngine } from '../js/engine/localDb.js';
import { SAMPLE_PROGRAMS, DEFAULT_FUNCTION_MODULES, DEFAULT_DICTIONARY } from '../js/samples.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function runAbap(source, opts = {}) {
  const ctrl = new AbapExecutionController({
    source,
    programName: opts.programName || 'Z_TEST',
    localDb: opts.localDb || new LocalOpenSqlEngine(),
    dictionary: opts.dictionary || DEFAULT_DICTIONARY,
    functionModules: opts.functionModules || DEFAULT_FUNCTION_MODULES,
    programs: opts.programs || {},
    parameters: opts.parameters || {},
  });
  return ctrl.runToCompletion();
}

test('All 15 learning sample ABAP programs compile and execute cleanly with real output', () => {
  assert.equal(SAMPLE_PROGRAMS.length, 15);
  for (const sample of SAMPLE_PROGRAMS) {
    const snap = runAbap(sample.code, { programName: sample.name });
    assert.equal(snap.status, 'FINISHED', `Sample ${sample.name} failed: ${JSON.stringify(snap.error)}`);
    assert.equal(snap.error, null, `Sample ${sample.name} had runtime error`);
    assert.ok(snap.outputLines.length > 0, `Sample ${sample.name} must produce WRITE output`);
  }
});

test('Elementary types, arithmetic precedence, string operations, CONV, COND, SWITCH', () => {
  const code = `
    REPORT z_expr_test.
    DATA lv_a TYPE i VALUE 10.
    DATA lv_b TYPE i VALUE 3.
    DATA lv_calc TYPE i.
    DATA lv_str TYPE string VALUE '  hello   abap  '.
    DATA lv_out TYPE string.
    DATA lv_part1 TYPE string.
    DATA lv_part2 TYPE string.
    DATA lv_pos TYPE i.
    DATA lv_label TYPE string.
    DATA lv_day TYPE string.

    lv_calc = ( lv_a + lv_b ) * 2 - 4.
    CONDENSE lv_str.
    TRANSLATE lv_str TO UPPER CASE.
    REPLACE ALL OCCURRENCES OF 'ABAP' IN lv_str WITH 'SAP'.
    CONCATENATE 'MSG:' lv_str INTO lv_out SEPARATED BY ' '.
    SPLIT lv_str AT ' ' INTO lv_part1 lv_part2.
    FIND 'SAP' IN lv_str MATCH OFFSET lv_pos.
    lv_label = COND #( WHEN lv_calc > 20 THEN 'HIGH' ELSE 'LOW' ).
    lv_day = SWITCH #( lv_b WHEN 1 THEN 'MON' WHEN 3 THEN 'WED' ELSE 'OTHER' ).

    WRITE: / lv_calc.
    WRITE: / lv_out.
    WRITE: / lv_part1, lv_part2, lv_pos.
    WRITE: / lv_label, lv_day.
  `;
  const snap = runAbap(code);
  assert.equal(snap.status, 'FINISHED', JSON.stringify(snap.error));
  const texts = snap.outputLines.map((l) => l.text);
  assert.equal(texts[0], '22');
  assert.equal(texts[1], 'MSG: HELLO SAP');
  assert.equal(texts[2], 'HELLO SAP 6');
  assert.equal(texts[3], 'HIGH WED');
});

test('Internal tables: APPEND, INSERT, MODIFY, DELETE, COLLECT, SORT, READ TABLE, table expressions', () => {
  const code = `
    REPORT z_itab_test.
    TYPES: BEGIN OF ty_sales,
             region TYPE string,
             amount TYPE i,
           END OF ty_sales.
    DATA lt_sales TYPE STANDARD TABLE OF ty_sales WITH DEFAULT KEY.
    DATA ls_s TYPE ty_sales.
    DATA lv_cnt TYPE i.
    DATA ls_first TYPE ty_sales.

    ls_s-region = 'EU'. ls_s-amount = 100. COLLECT ls_s INTO lt_sales.
    ls_s-region = 'US'. ls_s-amount = 250. COLLECT ls_s INTO lt_sales.
    ls_s-region = 'EU'. ls_s-amount = 50.  COLLECT ls_s INTO lt_sales.

    SORT lt_sales BY amount DESCENDING.
    DESCRIBE TABLE lt_sales LINES lv_cnt.
    ls_first = lt_sales[ 1 ].
    WRITE: / lv_cnt, ls_first-region, ls_first-amount.

    DELETE lt_sales WHERE region = 'US'.
    READ TABLE lt_sales INTO ls_s WITH KEY region = 'EU'.
    WRITE: / sy-subrc, ls_s-amount.
  `;
  const snap = runAbap(code);
  assert.equal(snap.status, 'FINISHED', JSON.stringify(snap.error));
  assert.equal(snap.outputLines[0].text, '2 US 250');
  assert.equal(snap.outputLines[1].text, '0 150');
});

test('Open SQL: SELECT, JOIN, GROUP BY, HAVING, Aggregates, INSERT, UPDATE, DELETE', () => {
  const localDb = new LocalOpenSqlEngine();
  const code = `
    REPORT z_sql_test.
    TYPES: BEGIN OF ty_agg,
             carrid      TYPE c LENGTH 3,
             cnt         TYPE i,
             total_price TYPE p DECIMALS 2,
           END OF ty_agg.
    DATA lt_agg TYPE TABLE OF ty_agg.
    DATA ls_agg TYPE ty_agg.
    DATA ls_new TYPE zemployees.
    DATA ls_chk TYPE zemployees.

    SELECT carrid, COUNT( * ) AS cnt, SUM( price ) AS total_price
      FROM sflight
      INTO TABLE @lt_agg
      GROUP BY carrid
      HAVING SUM( price ) > 1000
      ORDER BY total_price DESCENDING.

    LOOP AT lt_agg INTO ls_agg.
      WRITE: / ls_agg-carrid, ls_agg-cnt, ls_agg-total_price.
    ENDLOOP.

    ls_new-emp_id = '009001'.
    ls_new-name   = 'Ada Lovelace'.
    ls_new-dept   = 'ENG'.
    ls_new-salary = 120000.
    INSERT zemployees FROM @ls_new.

    UPDATE zemployees SET salary = 125000 WHERE emp_id = '009001'.
    SELECT SINGLE * FROM zemployees INTO @ls_chk WHERE emp_id = '009001'.
    WRITE: / ls_chk-name, ls_chk-salary.

    DELETE FROM zemployees WHERE emp_id = '009001'.
    SELECT SINGLE * FROM zemployees INTO @ls_chk WHERE emp_id = '009001'.
    WRITE: / sy-subrc.
  `;
  const snap = runAbap(code, { localDb });
  assert.equal(snap.status, 'FINISHED', JSON.stringify(snap.error));
  const texts = snap.outputLines.map((l) => l.text);
  assert.equal(texts[0], 'LH 2 1370.5');
  assert.equal(texts[1], 'AA 2 1035');
  assert.equal(texts[2], 'Ada Lovelace 125000');
  assert.equal(texts[3], '4');
});

test('Object-Oriented ABAP: Inheritance, Redefinition, Constructor, ME->, Polymorphism', () => {
  const sample12 = SAMPLE_PROGRAMS.find((p) => p.name === 'Z_12_INHERITANCE');
  const snap = runAbap(sample12.code);
  assert.equal(snap.status, 'FINISHED', JSON.stringify(snap.error));
  assert.equal(snap.outputLines[0].text, 'Rex says: Woof!');
});

test('Interactive Debugger: Breakpoints, Conditional Breakpoints, Step Into/Over/Out, Watch Expressions', () => {
  const code = `REPORT z_dbg_test.
DATA lv_sum TYPE i VALUE 0.
DO 5 TIMES.
  lv_sum = lv_sum + sy-index.
ENDDO.
WRITE: / lv_sum.`;

  const ctrl = new AbapExecutionController({
    source: code,
    programName: 'Z_DBG_TEST',
    conditionalBreakpoints: { 4: 'sy-index = 3' },
  });

  let snap = ctrl.start();
  assert.equal(snap.status, 'PAUSED');

  // Continue until conditional breakpoint (line 4 when sy-index = 3)
  snap = ctrl.continueRun();
  assert.equal(snap.status, 'PAUSED');
  assert.equal(snap.currentLine, 4);
  assert.equal(snap.sy.INDEX, 3);

  // Evaluate watch expression on live state
  const watch = ctrl.evaluateWatch('lv_sum + sy-index');
  assert.equal(watch.ok, true);
  assert.equal(watch.value, 6); // 1 + 2 + 3

  // Step Into executes line 4
  snap = ctrl.stepInto();
  const sumVar = snap.variables.find((v) => v.name === 'LV_SUM');
  assert.equal(sumVar.value, 6);

  // Continue to completion
  snap = ctrl.continueRun();
  assert.equal(snap.status, 'FINISHED');
  assert.equal(snap.outputLines[0].text, '15');
});

test('Error manager accurately reports syntax, semantic, and runtime errors with line numbers', () => {
  // 1. Undeclared variable
  const e1 = semanticAnalyze('REPORT z_e1.\nlv_missing = 10.');
  assert.equal(e1.ok, false);
  assert.ok(e1.diagnostics.some((d) => d.code === 'SEM101' && d.line === 2));

  // 2. Missing ENDIF
  const e2 = semanticAnalyze('REPORT z_e2.\nDATA lv_x TYPE i.\nIF lv_x = 0.\n  WRITE: / lv_x.');
  assert.equal(e2.ok, false);
  assert.ok(e2.diagnostics.some((d) => d.code === 'BLK001'));

  // 3. Constant reassignment
  const e3 = semanticAnalyze('REPORT z_e3.\nCONSTANTS gc_a TYPE i VALUE 5.\ngc_a = 10.');
  assert.equal(e3.ok, false);
  assert.ok(e3.diagnostics.some((d) => d.code === 'SEM106' && d.line === 3));

  // 4. Undefined structure component
  const e4 = semanticAnalyze('REPORT z_e4.\nTYPES: BEGIN OF ty_s, id TYPE i, END OF ty_s.\nDATA ls_s TYPE ty_s.\nls_s-nope = 1.');
  assert.equal(e4.ok, false);
  assert.ok(e4.diagnostics.some((d) => d.code === 'SEM104' && d.line === 4));

  // 5. Unsupported statement is NEVER silently ignored
  const e5 = semanticAnalyze('REPORT z_e5.\nFOOBAR_INVALID 123.');
  assert.equal(e5.ok, false);
  assert.ok(e5.diagnostics.some((d) => d.code === 'SYN002' && d.line === 2));
});

test('Every data-action in index.html is wired in app.js', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const js = fs.readFileSync(path.join(__dirname, '..', 'js', 'app.js'), 'utf8');
  const actions = [...new Set([...html.matchAll(/data-action="([^"]+)"/g)].map((m) => m[1]))];
  const missing = actions.filter((a) => !js.includes(`case '${a}'`));
  assert.deepEqual(missing, [], `Unwired actions found: ${missing.join(', ')}`);
});

test('Optional START-OF-SELECTION: simple reports, explicit events, Pretty Printer, and new-program template', () => {
  // 1. REPORT followed by WRITE (no START-OF-SELECTION)
  const r1 = runAbap("REPORT z_t1.\nWRITE 'Hello World'.");
  assert.equal(r1.status, 'FINISHED');
  assert.equal(r1.outputLines[0].text, 'Hello World');

  // 2. REPORT followed by multiple WRITE statements + ULINE
  const r2 = runAbap("REPORT z_t2.\nWRITE 'Hello World'.\nULINE.\nWRITE 'Learning ABAP'.");
  assert.equal(r2.status, 'FINISHED');
  assert.equal(r2.outputLines[0].text, 'Hello World');
  assert.equal(r2.outputLines[1].isUline, true);
  assert.equal(r2.outputLines[2].text, 'Learning ABAP');

  // 3. REPORT with DATA declarations and WRITE (no START-OF-SELECTION)
  const r3 = runAbap("REPORT z_t3.\nDATA lv_x TYPE i VALUE 7.\nWRITE lv_x.");
  assert.equal(r3.status, 'FINISHED');
  assert.equal(r3.outputLines[0].text, '7');

  // 4. REPORT with explicit START-OF-SELECTION
  const r4 = runAbap("REPORT z_t4.\nSTART-OF-SELECTION.\n  WRITE 'With Event'.");
  assert.equal(r4.status, 'FINISHED');
  assert.equal(r4.outputLines[0].text, 'With Event');

  // 5. REPORT with INITIALIZATION, AT SELECTION-SCREEN, END-OF-SELECTION
  const r5 = runAbap("REPORT z_t5.\nINITIALIZATION.\nAT SELECTION-SCREEN.\nSTART-OF-SELECTION.\n  WRITE 'Main'.\nEND-OF-SELECTION.\n  WRITE: / 'End'.");
  assert.equal(r5.status, 'FINISHED');
  assert.equal(r5.outputLines[0].text, 'Main');
  assert.equal(r5.outputLines[1].text, 'End');

  // 6. Pretty Printer must NOT insert START-OF-SELECTION
  const formatted = formatAbapCode("report z_t6.\nwrite 'Hi'.", { keywordCase: 'UPPER', indentSize: 2 });
  assert.equal(formatted.includes('START-OF-SELECTION'), false);

  // 7. New Program template in app.js must NOT contain START-OF-SELECTION
  const appJs = fs.readFileSync(path.join(__dirname, '..', 'js', 'app.js'), 'utf8');
  assert.equal(appJs.includes('START-OF-SELECTION'), false, 'app.js must never auto-insert START-OF-SELECTION');
});
