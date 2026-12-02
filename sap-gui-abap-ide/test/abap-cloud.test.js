import test from 'node:test';
import assert from 'node:assert/strict';
import { AbapExecutionController } from '../js/engine/runtime.js';
import { semanticAnalyze } from '../js/engine/semanticAnalyzer.js';
import { LocalOpenSqlEngine } from '../js/engine/localDb.js';
import { runAbapUnitTests } from '../js/engine/abapUnit.js';
import { runAtcChecks } from '../js/engine/atcProfiler.js';
import { LocalCdsEngine } from '../js/engine/cdsEngine.js';
import { LocalRapEngine } from '../js/engine/rapEngine.js';
import { COURSES, CODING_EXERCISES, QUESTION_BANK, SYNTAX_REFERENCE } from '../js/cert/curriculum.js';

test('Phase 1: ABAP Cloud Mode executes IF_OO_ADT_CLASSRUN, out->write, FINAL, CL_ABAP_CONTEXT_INFO & rejects classic REPORT/WRITE', () => {
  const cloudCode = `
    "! Demo ABAP Cloud console class
    CLASS zcl_cloud_hello DEFINITION PUBLIC FINAL CREATE PUBLIC.
      PUBLIC SECTION.
        INTERFACES if_oo_adt_classrun.
    ENDCLASS.

    CLASS zcl_cloud_hello IMPLEMENTATION.
      METHOD if_oo_adt_classrun~main.
        FINAL(lv_user) = cl_abap_context_info=>get_user_technical_name( ).
        FINAL(lv_msg) = |Hello { lv_user CASE = UPPER }|.
        out->write( lv_msg ).
      ENDMETHOD.
    ENDCLASS.
  `;
  const ctrl = new AbapExecutionController({ source: cloudCode, languageMode: 'ABAP_CLOUD' });
  const snap = ctrl.runToCompletion();
  assert.equal(snap.status, 'FINISHED', JSON.stringify(snap.error));
  assert.equal(snap.outputLines[0].text, 'Hello DEVELOPER');

  // Strict ABAP Cloud compliance MUST reject classic REPORT & WRITE
  const classicInCloud = semanticAnalyze("REPORT z_old.\nWRITE: / 'Hi'.", { languageMode: 'ABAP_CLOUD' });
  assert.equal(classicInCloud.ok, false);
  assert.ok(classicInCloud.diagnostics.some((d) => d.code === 'CLOUD001'));
  assert.ok(classicInCloud.diagnostics.some((d) => d.code === 'CLOUD002'));

  // Reassigning FINAL variable must fail semantic check
  const mutFinal = semanticAnalyze(
    `CLASS zcl_f DEFINITION PUBLIC FINAL CREATE PUBLIC.
      PUBLIC SECTION. INTERFACES if_oo_adt_classrun.
    ENDCLASS.
    CLASS zcl_f IMPLEMENTATION.
      METHOD if_oo_adt_classrun~main.
        FINAL(lv_x) = 5.
        lv_x = 10.
      ENDMETHOD.
    ENDCLASS.`,
    { languageMode: 'ABAP_CLOUD' }
  );
  assert.equal(mutFinal.ok, false);
  assert.ok(mutFinal.diagnostics.some((d) => d.code === 'SEM106'));
});

test('Phase 2: ABAP Unit Runner, ATC Checks, Regex, String Templates, REDUCE/FILTER & AUTHORITY-CHECK', () => {
  // 1. ABAP Unit test execution
  const unitCode = `
    CLASS ltc_math DEFINITION FINAL FOR TESTING.
      PRIVATE SECTION.
        DATA mv_seed TYPE i.
        METHODS setup.
        METHODS test_pass FOR TESTING.
        METHODS test_fail FOR TESTING.
    ENDCLASS.
    CLASS ltc_math IMPLEMENTATION.
      METHOD setup.
        mv_seed = 20.
      ENDMETHOD.
      METHOD test_pass.
        cl_abap_unit_assert=>assert_equals( act = mv_seed + 5 exp = 25 ).
      ENDMETHOD.
      METHOD test_fail.
        cl_abap_unit_assert=>assert_equals( act = mv_seed exp = 99 msg = 'intentional mismatch' ).
      ENDMETHOD.
    ENDCLASS.
  `;
  const unitRep = runAbapUnitTests({ source: unitCode, languageMode: 'ABAP_CLOUD' });
  assert.equal(unitRep.total, 2);
  assert.equal(unitRep.passed, 1);
  assert.equal(unitRep.failed, 1);

  // 2. ATC detects SELECT * and SELECT inside LOOP (N+1)
  const atcRep = runAtcChecks({
    source: `REPORT z_atc.\nDATA lt_c TYPE TABLE OF /dmo/carrier.\nDATA ls_c TYPE /dmo/carrier.\nLOOP AT lt_c INTO ls_c.\n  SELECT * FROM /dmo/flight INTO TABLE @lt_c.\nENDLOOP.`,
    languageMode: 'CLASSIC_ABAP',
  });
  assert.ok(atcRep.findings.some((f) => f.code === 'ATC-PERF01'));
  assert.ok(atcRep.findings.some((f) => f.code === 'ATC-PERF02'));

  // 3. Regex, String Template formatting, REDUCE, and AUTHORITY-CHECK
  const advCode = `
    CLASS zcl_adv DEFINITION PUBLIC FINAL CREATE PUBLIC.
      PUBLIC SECTION. INTERFACES if_oo_adt_classrun.
    ENDCLASS.
    CLASS zcl_adv IMPLEMENTATION.
      METHOD if_oo_adt_classrun~main.
        DATA lv_txt TYPE string VALUE 'Order-2026-99'.
        REPLACE ALL OCCURRENCES OF REGEX '[0-9]+' IN lv_txt WITH 'X'.
        DATA lt_n TYPE STANDARD TABLE OF i WITH DEFAULT KEY.
        APPEND 4 TO lt_n. APPEND 6 TO lt_n.
        FINAL(lv_sum) = REDUCE i( INIT s = 0 FOR x IN lt_n NEXT s = s + x ).
        AUTHORITY-CHECK OBJECT 'S_CARRID' ID 'CARRID' FIELD 'LH'.
        out->write( |{ lv_txt } SUM={ lv_sum WIDTH = 4 ALIGN = RIGHT PAD = '0' } AUTH={ sy-subrc }| ).
      ENDMETHOD.
    ENDCLASS.
  `;
  const snap = new AbapExecutionController({
    source: advCode,
    languageMode: 'ABAP_CLOUD',
    authContext: { user: 'DEV', strict: true, objects: { S_CARRID: { CARRID: ['LH'] } } },
  }).runToCompletion();
  assert.equal(snap.status, 'FINISHED', JSON.stringify(snap.error));
  assert.equal(snap.outputLines[0].text, 'Order-X-X SUM=0010 AUTH=0');
});

test('Phase 3: Source-Based Table DDL & CDS View Entity with Associations and DCL Filtering', () => {
  const localDb = new LocalOpenSqlEngine();
  const cds = new LocalCdsEngine(localDb);

  // Source-based table DDL creation
  const ddlRes = cds.activateTableDdl(`
    @EndUserText.label : 'Cert Test Table'
    define table zcert_emp {
      key client : abap.clnt not null;
      key emp_id : abap.char(10);
      emp_name : abap.char(40);
    }
  `);
  assert.equal(ddlRes.ok, true);
  assert.ok(localDb.getTables().ZCERT_EMP);

  // CDS View Entity with Association to /DMO/CARRIER
  const flightPreview = cds.previewView('ZI_FLIGHT_ASSOC');
  assert.equal(flightPreview.rows.length, 4);
  assert.equal(flightPreview.rows[0].CARRIERNAME, 'Lufthansa');

  // CDS View Entity with DCL role filtering (ZDCL_TRAVEL allows EUR/USD)
  const travelPreview = cds.previewView('ZI_TRAVEL');
  assert.equal(travelPreview.rows.length, 2);
  assert.equal(travelPreview.rows[0].STATUSTEXT, 'Open');
});

test('Phase 4: RAP BDEF Parser & Local EML Transactional Buffer (MODIFY ENTITIES + COMMIT ENTITIES)', () => {
  const localDb = new LocalOpenSqlEngine();
  const rap = new LocalRapEngine(localDb);
  const parsed = rap.parseBdef(rap.bdefs.ZI_TRAVEL.source);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.mode, 'MANAGED');
  assert.equal(parsed.persistentTable, '/DMO/TRAVEL');

  const emlProg = COURSES[0].units.find((u) => u.id === 'C1U7').exampleCode;
  const ctrl = new AbapExecutionController({
    source: emlProg,
    languageMode: 'ABAP_CLOUD',
    localDb,
    rapEngine: rap,
  });
  const snap = ctrl.runToCompletion();
  assert.equal(snap.status, 'FINISHED', JSON.stringify(snap.error));
  assert.ok(snap.outputLines[0].text.includes('EML Create Mapped: 1, Failed: 0'));
  assert.ok(localDb.getTables()['/DMO/TRAVEL'].rows.some((r) => r.TRAVEL_ID === '00000099'));
});

test('Phase 5: Complete 4-Course 29-Unit Curriculum & All Hands-on Exercise Solutions Pass Auto-Grading', () => {
  assert.equal(COURSES.length, 4);
  const totalUnits = COURSES.reduce((acc, c) => acc + c.units.length, 0);
  assert.equal(totalUnits, 29, 'Curriculum must cover all 29 units across 4 courses');
  assert.ok(SYNTAX_REFERENCE.length >= 10);
  assert.ok(QUESTION_BANK.length >= 15);

  const localDb = new LocalOpenSqlEngine();
  for (const ex of CODING_EXERCISES) {
    const snap = new AbapExecutionController({
      source: ex.solution,
      programName: ex.id,
      languageMode: ex.languageMode,
      localDb,
    }).runToCompletion();
    assert.equal(snap.status, 'FINISHED', `Exercise ${ex.id} solution failed: ${JSON.stringify(snap.error)}`);
    const out = snap.outputLines.map((l) => l.text).join('\n');
    assert.ok(out.includes(ex.expectedSubstring), `Exercise ${ex.id} expected "${ex.expectedSubstring}", got "${out}"`);
  }
});
