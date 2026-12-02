import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createNetWeaverContext } from '../src/appContext.js';
import { seedDemoEcosystem } from '../src/db/seed.js';

function makeTempDbPath() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mini-nw-test-'));
  return { dir, dbPath: path.join(dir, 'test.db') };
}

test('Full Data Dictionary, Physical SQLite Persistence, and Schema Migration', () => {
  const { dir, dbPath } = makeTempDbPath();
  try {
    const ctx = createNetWeaverContext(dbPath);
    seedDemoEcosystem(ctx);

    // 1. Verify physical SQLite tables and views were actually created
    const phys = ctx.db.listPhysicalTables();
    const names = phys.map((p) => p.name);
    assert.ok(names.includes('sap_zdemo_customer'), 'Physical table sap_zdemo_customer must exist');
    assert.ok(names.includes('sap_zdemo_so_hdr'), 'Physical table sap_zdemo_so_hdr must exist');
    assert.ok(names.includes('sap_zdemo_so_item'), 'Physical table sap_zdemo_so_item must exist');
    assert.ok(names.includes('sap_zi_sales_order'), 'Physical SQLite view sap_zi_sales_order must exist');
    assert.ok(names.includes('sap_zc_sales_order'), 'Physical SQLite view sap_zc_sales_order must exist');

    // 2. Domain value range enforcement
    assert.throws(
      () =>
        ctx.dataBrowser.insertRow('ZDEMO_CUSTOMER', {
          KUNNR: '0000009999',
          NAME1: 'Bad Currency Corp',
          COUNTRY: 'US',
          WAERK: 'ZZZ', // Not in ZD_WAERK fixed values!
          ERDAT: '20260401',
          ERNAM: 'TEST',
        }),
      /violates domain ZD_WAERK value range/
    );

    // 3. Foreign key enforcement on insert
    assert.throws(
      () =>
        ctx.dataBrowser.insertRow('ZDEMO_SO_HDR', {
          VBELN: '0000099999',
          KUNNR: '0000008888', // Non-existent customer!
          STATUS: 'O',
          WAERK: 'USD',
          NETWR: 100,
          ERDAT: '20260401',
          ERNAM: 'TEST',
        }),
      /Foreign key violation/
    );

    // 4. Composite primary key enforcement on ZDEMO_SO_ITEM
    assert.throws(
      () =>
        ctx.dataBrowser.insertRow('ZDEMO_SO_ITEM', {
          VBELN: '0000050001',
          POSNR: '000010', // Duplicate composite PK (VBELN, POSNR)!
          MATNR: 'MAT-TURB-01',
          MENGE: 1,
          NETWR: 1250,
        }),
      /Duplicate primary key/
    );

    // 5. Safe table schema migration (add a column & re-activate without losing persisted rows!)
    const custObj = ctx.repository.getObject('TABL', 'ZDEMO_CUSTOMER');
    const updatedDef = structuredClone(custObj.definition);
    updatedDef.fields.push({ name: 'TIER', dataType: 'CHAR', length: 10, description: 'Customer Tier' });
    ctx.ddic.saveDdicObject({
      objType: 'TABL',
      objName: 'ZDEMO_CUSTOMER',
      description: custObj.description,
      definition: updatedDef,
    });
    const actRes = ctx.ddic.activate('TABL', 'ZDEMO_CUSTOMER');
    assert.equal(actRes.ok, true, 'Re-activation with new column must succeed');

    // Insert a row using the new column and verify old rows survived migration
    ctx.dataBrowser.insertRow('ZDEMO_CUSTOMER', {
      KUNNR: '0000002001',
      NAME1: 'Migrated Corp',
      COUNTRY: 'US',
      WAERK: 'USD',
      ERDAT: '20260402',
      ERNAM: 'TEST',
      TIER: 'GOLD',
    });
    const browsed = ctx.dataBrowser.browse('ZDEMO_CUSTOMER');
    assert.equal(browsed.totalCount, 5, 'All 4 original rows + 1 new row must be persisted');
    assert.ok(browsed.rows.some((r) => r.KUNNR === '0000002001' && r.TIER === 'GOLD'));

    ctx.close();

    // 6. Restart from disk and verify genuine persistence (no mock records)
    const ctx2 = createNetWeaverContext(dbPath);
    const reloaded = ctx2.dataBrowser.browse('ZDEMO_CUSTOMER');
    assert.equal(reloaded.totalCount, 5, 'Persisted rows must survive full DB reopen');
    ctx2.close();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Dependency Protection, Search Helps, Lock Objects & Activation Error Logs', () => {
  const ctx = createNetWeaverContext(':memory:');
  seedDemoEcosystem(ctx);

  // 1. Cannot delete a Domain referenced by active Data Elements
  const delDom = ctx.ddic.deleteDdicObject('DOMA', 'ZD_WAERK');
  assert.equal(delDom.ok, false, 'Deleting referenced domain must be blocked');
  assert.ok(delDom.dependents.length > 0);

  // 2. Search Help F4 execution against live SQLite table
  const f4 = ctx.dataBrowser.executeSearchHelp('ZSH_CUSTOMER', { COUNTRY: 'DE' });
  assert.equal(f4.rows.length, 1);
  assert.equal(f4.rows[0].KUNNR, '0000001002');

  // 3. Lock Object Enqueue/Dequeue conflict enforcement
  const l1 = ctx.locks.enqueue({ enquName: 'EZ_SO_HDR', keyValues: { VBELN: '0000050001' }, mode: 'E', owner: 'USER_A' });
  assert.equal(l1.ok, true);

  // USER_B cannot acquire E lock on same key
  const l2 = ctx.locks.enqueue({ enquName: 'EZ_SO_HDR', keyValues: { VBELN: '0000050001' }, mode: 'E', owner: 'USER_B' });
  assert.equal(l2.ok, false);
  assert.equal(l2.rc, 1);

  // USER_B cannot update locked record via SE16/DataBrowser
  assert.throws(
    () => ctx.dataBrowser.updateRow('ZDEMO_SO_HDR', { VBELN: '0000050001' }, { STATUS: 'C' }, { owner: 'USER_B' }),
    /Record locked by USER_A/
  );

  // Release lock -> USER_B can update
  ctx.locks.dequeue({ enquName: 'EZ_SO_HDR', keyValues: { VBELN: '0000050001' }, owner: 'USER_A' });
  const updated = ctx.dataBrowser.updateRow('ZDEMO_SO_HDR', { VBELN: '0000050001' }, { STATUS: 'P' }, { owner: 'USER_B' });
  assert.equal(updated.STATUS, 'P');

  // 4. Activation error logging for invalid DDIC object
  ctx.ddic.saveDdicObject({
    objType: 'DTEL',
    objName: 'ZDE_BROKEN',
    description: 'Broken Data Element',
    definition: { domain: 'ZD_DOES_NOT_EXIST' },
  });
  const badAct = ctx.ddic.activate('DTEL', 'ZDE_BROKEN');
  assert.equal(badAct.ok, false);
  const errLogs = ctx.activationLogs.listLogs({ objName: 'ZDE_BROKEN', severity: 'ERROR' });
  assert.ok(errLogs.length > 0, 'Activation error must be recorded in Activation Error Viewer logs');

  ctx.close();
});

test('CDS View Entities, Projection Views, Associations, Parameters, Aggregations & Metadata Extensions', () => {
  const ctx = createNetWeaverContext(':memory:');
  seedDemoEcosystem(ctx);

  // 1. CDS Projection View with Associations, CASE WHEN, concat, and merged DDLX Metadata Extension
  const proj = ctx.dataBrowser.browse('ZC_SALES_ORDER');
  assert.equal(proj.objType, 'DDLS');
  assert.equal(proj.totalCount, 3);
  const order1 = proj.rows.find((r) => r.ORDERID === '0000050001');
  assert.equal(order1.CUSTOMERNAME, 'Acme Industrial Corp');
  assert.equal(order1.STATUSTEXT, 'Open');
  assert.equal(order1.DISPLAYTITLE, '0000050001 - Acme Industrial Corp');
  assert.ok(proj.metadata.extensions.includes('ZME_SALES_ORDER'), 'Metadata extension ZME_SALES_ORDER must be merged');

  // 2. Parameterized + Aggregated CDS View
  const usdAgg = ctx.dataBrowser.browse('ZC_SO_BY_CURRENCY', { parameters: { p_currency: 'USD' } });
  assert.equal(usdAgg.rows.length, 1);
  assert.equal(usdAgg.rows[0].CUSTOMERNAME, 'Acme Industrial Corp');
  assert.equal(usdAgg.rows[0].ITEMCOUNT, 3);
  assert.equal(usdAgg.rows[0].TOTALITEMVALUE, 5641);
  assert.equal(usdAgg.rows[0].FILTERCURRENCY, 'USD');

  const eurAgg = ctx.dataBrowser.browse('ZC_SO_BY_CURRENCY', { parameters: { p_currency: 'EUR' } });
  assert.equal(eurAgg.rows.length, 1);
  assert.equal(eurAgg.rows[0].CUSTOMERNAME, 'Rheinwerk Precision GmbH');
  assert.equal(eurAgg.rows[0].TOTALITEMVALUE, 1780);

  // 3. CDS Syntax & Semantic Validation catches undeclared parameters
  ctx.cds.saveCdsObject({
    objType: 'DDLS',
    objName: 'ZI_BAD_CDS',
    source: `define view entity ZI_BAD_CDS as select from ZDEMO_SO_HDR { key VBELN as OrderId } where WAERK = $parameters.p_missing`,
  });
  const badCds = ctx.cds.activate('DDLS', 'ZI_BAD_CDS');
  assert.equal(badCds.ok, false);
  assert.ok(badCds.messages.some((m) => m.code === 'CDS009'));

  ctx.close();
});

test('ABAP Runtime, Open SQL, Lock Integration & Step-by-Step Debugger', () => {
  const ctx = createNetWeaverContext(':memory:');
  seedDemoEcosystem(ctx);

  // 1. Run ZDEMO_ORDER_REPORT (uses DDIC types, CDS Projection View, and Parameterized CDS View!)
  const run1 = ctx.abap.runProgram('ZDEMO_ORDER_REPORT', { parameters: { P_CURR: 'USD' } });
  assert.equal(run1.status, 'FINISHED');
  assert.equal(run1.error, null);
  assert.ok(run1.output.some((line) => line.includes('Total Net Value: 5641')));
  assert.ok(run1.output.some((line) => line.includes('Acme Industrial Corp Items: 3 Sum: 5641')));
  assert.equal(run1.sqlTrace.length, 2, 'Two Open SQL queries must be traced');

  // 2. Interactive Step-by-Step Debugger on ZDEMO_LOCK_AND_UPDATE
  const dbg = ctx.abap.startDebugSession('ZDEMO_LOCK_AND_UPDATE', { breakpoints: [7] });
  assert.equal(dbg.status, 'PAUSED');

  // Step through REPORT, DATA, CALL FUNCTION 'ENQUEUE_EZ_SO_HDR'
  let state = ctx.abap.stepDebugSession(dbg.sessionId); // REPORT
  state = ctx.abap.stepDebugSession(dbg.sessionId); // DATA ls_hdr
  state = ctx.abap.stepDebugSession(dbg.sessionId); // ENQUEUE_EZ_SO_HDR
  assert.equal(state.sy.SUBRC, 0);
  assert.equal(state.activeLocks.length, 1, 'Lock must be visible live in Debugger after ENQUEUE');

  // Continue to completion -> updates ZDEMO_SO_HDR in real SQLite and releases lock!
  state = ctx.abap.continueDebugSession(dbg.sessionId);
  if (state.status === 'PAUSED') {
    state = ctx.abap.continueDebugSession(dbg.sessionId);
  }
  assert.equal(state.status, 'FINISHED');
  assert.equal(state.activeLocks.length, 0, 'Lock must be released after DEQUEUE');

  // Verify the ABAP Open SQL UPDATE persisted to the physical SQLite table
  const checkRow = ctx.dataBrowser.browse('ZDEMO_SO_HDR', { filters: { VBELN: '0000050001' } });
  assert.equal(checkRow.rows[0].STATUS, 'P', 'Open SQL UPDATE from ABAP must persist in SQLite');

  ctx.close();
});
