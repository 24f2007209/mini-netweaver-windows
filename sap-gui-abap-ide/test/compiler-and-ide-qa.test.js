import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { semanticAnalyze } from '../js/engine/semanticAnalyzer.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..', '..');
const IDE_DIR = path.resolve(__dirname, '..');

test('Phase 2 — Type-aware declaration validation (DECIMALS, LENGTH, CONSTANTS, PARAMETERS, VALUE)', () => {
  // Exact regression requirement: DATA lv_amount TYPE i DECIMALS 2. MUST be rejected!
  const r1 = semanticAnalyze('REPORT z_t.\nDATA lv_amount TYPE i DECIMALS 2.');
  assert.equal(r1.ok, false, 'DATA lv_amount TYPE i DECIMALS 2 must be rejected');
  const d1 = r1.diagnostics.find((d) => d.code === 'SEM201');
  assert.ok(d1, `Expected SEM201 diagnostic, got ${JSON.stringify(r1.diagnostics)}`);
  assert.match(d1.message, /DECIMALS.*not valid.*I/i);
  assert.ok(d1.explanation && d1.suggestion, 'Diagnostic must include explanation and suggestion');

  // Valid alternative MUST be accepted!
  const r2 = semanticAnalyze('REPORT z_t.\nDATA lv_amount TYPE p LENGTH 8 DECIMALS 2.');
  assert.equal(r2.ok, true, `Expected valid TYPE p LENGTH 8 DECIMALS 2 to pass, got ${JSON.stringify(r2.diagnostics)}`);

  // Generalized type matrix: DECIMALS rejected on string, f, c, d, abap_bool
  for (const badType of ['string', 'f', 'c', 'd', 'abap_bool', 'int8', 'decfloat34']) {
    const res = semanticAnalyze(`REPORT z_t.\nDATA lv_x TYPE ${badType} DECIMALS 2.`);
    assert.equal(res.ok, false, `DECIMALS must be rejected for TYPE ${badType}`);
    assert.ok(res.diagnostics.some((d) => d.code === 'SEM201'));
  }

  // Generalized type matrix: LENGTH rejected on i, string, d, t, f, abap_bool
  for (const fixedType of ['i', 'string', 'd', 't', 'f', 'abap_bool']) {
    const res = semanticAnalyze(`REPORT z_t.\nDATA lv_x TYPE ${fixedType} LENGTH 10.`);
    assert.equal(res.ok, false, `LENGTH must be rejected for TYPE ${fixedType}`);
    assert.ok(res.diagnostics.some((d) => d.code === 'SEM202'));
  }

  // LENGTH & DECIMALS range checks for packed type P
  const badLen = semanticAnalyze('REPORT z_t.\nDATA lv_p TYPE p LENGTH 20 DECIMALS 2.');
  assert.equal(badLen.ok, false);
  assert.ok(badLen.diagnostics.some((d) => d.code === 'SEM203'));

  const badDec = semanticAnalyze('REPORT z_t.\nDATA lv_p TYPE p LENGTH 2 DECIMALS 5.');
  assert.equal(badDec.ok, false);
  assert.ok(badDec.diagnostics.some((d) => d.code === 'SEM203'));

  // CONSTANTS without VALUE rejected
  const badConst = semanticAnalyze('REPORT z_t.\nCONSTANTS c_tax TYPE p LENGTH 4 DECIMALS 2.');
  assert.equal(badConst.ok, false);
  assert.ok(badConst.diagnostics.some((d) => d.code === 'SEM204'));

  // PARAMETERS as internal table rejected
  const badParam = semanticAnalyze('REPORT z_t.\nPARAMETERS p_list TYPE STANDARD TABLE OF string.');
  assert.equal(badParam.ok, false);
  assert.ok(badParam.diagnostics.some((d) => d.code === 'SEM205'));

  // Non-numeric literal VALUE on integer type rejected
  const badVal = semanticAnalyze("REPORT z_t.\nDATA lv_n TYPE i VALUE 'abc'.");
  assert.equal(badVal.ok, false);
  assert.ok(badVal.diagnostics.some((d) => d.code === 'SEM206'));
});

test('Phase 2 — Execution contexts: out->write() rejected in Classic reports, allowed in IF_OO_ADT_CLASSRUN', () => {
  const classicOut = semanticAnalyze("REPORT z_bad.\nout->write( 'Hello' ).", { languageMode: 'CLASSIC_ABAP' });
  assert.equal(classicOut.ok, false, 'out->write() must not be treated as a global in Classic reports');
  const d = classicOut.diagnostics.find((x) => x.code === 'SEM107');
  assert.ok(d, `Expected SEM107, got ${JSON.stringify(classicOut.diagnostics)}`);
  assert.match(d.suggestion, /WRITE/i);

  const cloudOut = semanticAnalyze(
    `CLASS zcl_demo DEFINITION PUBLIC FINAL CREATE PUBLIC.
      PUBLIC SECTION.
        INTERFACES if_oo_adt_classrun.
    ENDCLASS.
    CLASS zcl_demo IMPLEMENTATION.
      METHOD if_oo_adt_classrun~main.
        out->write( 'Hello Cloud' ).
      ENDMETHOD.
    ENDCLASS.`,
    { languageMode: 'ABAP_CLOUD' }
  );
  assert.equal(cloudOut.ok, true, `Valid IF_OO_ADT_CLASSRUN must pass: ${JSON.stringify(cloudOut.diagnostics)}`);
});

test('Phase 2 — Lexer & parser structural validation (quotes, periods, parens, stray closers)', () => {
  assert.equal(semanticAnalyze("REPORT z_t.\nWRITE 'unclosed.").diagnostics[0].code, 'LEX001');
  assert.equal(semanticAnalyze('REPORT z_t.\nDATA lv_s TYPE string VALUE |unclosed.').diagnostics[0].code, 'LEX001');
  assert.equal(semanticAnalyze('REPORT z_t.\nDATA lv_x TYPE i').diagnostics[0].code, 'SYN001');
  assert.equal(semanticAnalyze('REPORT z_t.\nDATA lv_x TYPE i.\nlv_x = (1 + 2.').diagnostics[0].code, 'SYN002');
  assert.equal(semanticAnalyze('REPORT z_t.\nENDIF.').diagnostics[0].code, 'BLK010');
  assert.equal(semanticAnalyze('REPORT z_t.\nELSE.').diagnostics[0].code, 'BLK010');
});

test('Phase 2 — Three distinct ABAP language profiles (CLASSIC_ABAP, STANDARD_ABAP, ABAP_CLOUD)', () => {
  const reportWithOccurs = `REPORT z_std.
DATA lt_x TYPE string OCCURS 0.
WRITE 'Ok'.`;

  const classic = semanticAnalyze(reportWithOccurs, { languageMode: 'CLASSIC_ABAP' });
  assert.equal(classic.ok, true);
  assert.equal(classic.warnings, 0);

  const standard = semanticAnalyze(reportWithOccurs, { languageMode: 'STANDARD_ABAP' });
  assert.equal(standard.ok, true, 'STANDARD_ABAP allows reports with modernization warnings');
  assert.ok(standard.diagnostics.some((d) => d.code === 'STD001' && d.severity === 'WARNING'));

  const cloud = semanticAnalyze(reportWithOccurs, { languageMode: 'ABAP_CLOUD' });
  assert.equal(cloud.ok, false, 'ABAP_CLOUD must reject REPORT, WRITE, and OCCURS');
  assert.ok(cloud.diagnostics.some((d) => d.code === 'CLOUD001'));
  assert.ok(cloud.diagnostics.some((d) => d.code === 'CLOUD002'));
  assert.ok(cloud.diagnostics.some((d) => d.code === 'CLOUD005'));
});

test('Phase 3 & 4 — Complete IDE button/menu wiring audit & Windows packaging verification', () => {
  const html = fs.readFileSync(path.join(IDE_DIR, 'index.html'), 'utf8');
  const appJs = fs.readFileSync(path.join(IDE_DIR, 'js', 'app.js'), 'utf8');

  // Verify all 3 language profiles exist in UI selector
  assert.ok(html.includes('value="CLASSIC_ABAP"'));
  assert.ok(html.includes('value="STANDARD_ABAP"'));
  assert.ok(html.includes('value="ABAP_CLOUD"'));

  // Verify every single data-action in index.html has a case handler in app.js
  const actions = [...html.matchAll(/data-action="([^"]+)"/g)].map((m) => m[1]);
  const uniqueActions = [...new Set(actions)];
  assert.ok(uniqueActions.length >= 40, `Expected 40+ wired IDE actions, found ${uniqueActions.length}`);
  for (const act of uniqueActions) {
    assert.ok(appJs.includes(`case '${act}':`), `Inert UI control detected: data-action="${act}" has no handler in app.js`);
  }

  // Verify Windows packaging files exist and .bat/.ps1 use CRLF
  for (const script of ['install.bat', 'start.bat', 'setup-windows.bat', 'setup-windows.ps1', 'start-ide.bat', 'start-workbench.bat']) {
    const p = path.join(ROOT_DIR, script);
    assert.ok(fs.existsSync(p), `Missing Windows script: ${script}`);
    const content = fs.readFileSync(p, 'utf8');
    assert.ok(content.includes('\r\n'), `${script} must use Windows CRLF line endings`);
  }
  assert.ok(fs.existsSync(path.join(ROOT_DIR, 'requirements.txt')));
  assert.ok(fs.existsSync(path.join(ROOT_DIR, '.env.example')));
  assert.ok(fs.existsSync(path.join(ROOT_DIR, '.gitattributes')));
  assert.ok(fs.existsSync(path.join(IDE_DIR, 'test', 'chromeHelper.js')));
});
