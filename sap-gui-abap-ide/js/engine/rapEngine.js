/**
 * Course 1 (Units 7–8) & Course 4 — Local RAP Behavior Definition & EML Transactional Simulator.
 * Clearly labeled as a local learning simulation of SAP RAP (not a production ABAP RAP runtime).
 *
 * Supports:
 * - Parsing Managed/Unmanaged BDEF (define behavior for <ENTITY> persistent table <TAB> { create; update; delete; validation ...; determination ...; action ...; })
 * - Local Transactional Buffer (LUW)
 * - EML: MODIFY ENTITIES (CREATE / UPDATE / DELETE), READ ENTITIES, COMMIT ENTITIES, ROLLBACK ENTITIES
 * - FAILED, REPORTED, MAPPED output tables
 */

export const DEFAULT_BDEF = {
  ZI_TRAVEL: {
    name: 'ZI_TRAVEL',
    description: 'Managed Behavior Definition for Travel BO',
    source: `managed implementation in class zbp_i_travel unique;
strict ( 2 );

define behavior for ZI_TRAVEL alias Travel
persistent table /dmo/travel
lock master
authorization master ( instance )
{
  create;
  update;
  delete;
  field ( readonly ) travel_id;
  validation validateDates on save { field begin_date, end_date; }
  determination setDefaultStatus on modify { create; }
  action acceptTravel result [1] $self;
}`,
  },
};

export class LocalRapEngine {
  constructor(localDb, initialBdefs = null) {
    this.localDb = localDb;
    this.bdefs = initialBdefs ? structuredClone(initialBdefs) : structuredClone(DEFAULT_BDEF);
    this.txBuffer = []; // pending { op: 'CREATE'|'UPDATE'|'DELETE', table, row }
    this.log = [];
  }

  parseBdef(source) {
    const isManaged = /^\s*managed\b/im.test(source);
    const implMatch = source.match(/implementation\s+in\s+class\s+([A-Za-z0-9_/]+)/i);
    const defMatch = source.match(/define\s+behavior\s+for\s+([A-Za-z0-9_/]+)(?:\s+alias\s+([A-Za-z0-9_]+))?/i);
    const tabMatch = source.match(/persistent\s+table\s+([A-Za-z0-9_/]+)/i);

    if (!defMatch) return { ok: false, error: 'BDEF must contain "define behavior for <ENTITY>"' };

    const entity = defMatch[1].toUpperCase();
    const alias = (defMatch[2] || entity).toUpperCase();
    const persistentTable = tabMatch ? tabMatch[1].toUpperCase() : '/DMO/TRAVEL';
    const capabilities = {
      create: /\bcreate\s*;/i.test(source),
      update: /\bupdate\s*;/i.test(source),
      delete: /\bdelete\s*;/i.test(source),
    };
    const validations = [...source.matchAll(/\bvalidation\s+([A-Za-z0-9_]+)/gi)].map((m) => m[1]);
    const determinations = [...source.matchAll(/\bdetermination\s+([A-Za-z0-9_]+)/gi)].map((m) => m[1]);
    const actions = [...source.matchAll(/\baction\s+([A-Za-z0-9_]+)/gi)].map((m) => m[1]);

    return {
      ok: true,
      mode: isManaged ? 'MANAGED' : 'UNMANAGED',
      implClass: implMatch ? implMatch[1].toUpperCase() : null,
      entity,
      alias,
      persistentTable,
      capabilities,
      validations,
      determinations,
      actions,
    };
  }

  /**
   * Execute RAP EML statement from ABAP Cloud runtime:
   * - MODIFY ENTITIES OF <bo> ENTITY <ent> CREATE|UPDATE|DELETE FROM <itab> [FAILED <f>] [REPORTED <r>] [MAPPED <m>]
   * - READ ENTITIES OF <bo> ENTITY <ent> ALL FIELDS WITH <keys> RESULT <res> [FAILED <f>]
   * - COMMIT ENTITIES
   * - ROLLBACK ENTITIES
   */
  executeEml(stmt, { resolveVar, assignVar }) {
    const kind = stmt.kind;
    const tokens = stmt.tokens;

    if (kind === 'COMMIT') {
      const committed = this.txBuffer.length;
      for (const item of this.txBuffer) {
        if (item.op === 'CREATE') this.localDb.insertRecord(item.table, item.row);
        else if (item.op === 'UPDATE') this.localDb.updateRecord(item.table, item.row);
        else if (item.op === 'DELETE') {
          this.localDb.deleteRecords(item.table, (r) =>
            Object.entries(item.row).every(([k, v]) => String(r[k]) === String(v))
          );
        }
      }
      this.log.unshift({ time: new Date().toLocaleTimeString(), action: 'COMMIT ENTITIES', count: committed });
      this.txBuffer = [];
      return { sySubrc: 0, committed };
    }

    if (kind === 'ROLLBACK') {
      const discarded = this.txBuffer.length;
      this.txBuffer = [];
      this.log.unshift({ time: new Date().toLocaleTimeString(), action: 'ROLLBACK ENTITIES', count: discarded });
      return { sySubrc: 0, discarded };
    }

    const ofIdx = tokens.findIndex((t) => t.upper === 'OF');
    const boName = ofIdx !== -1 ? tokens[ofIdx + 1]?.upper : 'ZI_TRAVEL';
    const bdefObj = this.bdefs[boName];
    const parsedBdef = bdefObj ? this.parseBdef(bdefObj.source) : { ok: true, persistentTable: '/DMO/TRAVEL', capabilities: { create: true, update: true, delete: true } };
    const table = parsedBdef.persistentTable;

    const getClauseVar = (kw) => {
      const idx = tokens.findIndex((t) => t.upper === kw);
      if (idx === -1) return null;
      if (tokens[idx + 1]?.upper === 'DATA' && tokens[idx + 2]?.value === '(') return tokens[idx + 3]?.upper;
      return tokens[idx + 1]?.upper;
    };

    if (kind === 'READ') {
      const withVar = getClauseVar('WITH');
      const resVar = getClauseVar('RESULT');
      const failedVar = getClauseVar('FAILED');
      const keys = withVar ? resolveVar(withVar) : [];
      const tableRows = this.localDb.getTables()[table]?.rows || [];
      const result = [];
      const failed = [];

      for (const kObj of Array.isArray(keys) ? keys : []) {
        const match = tableRows.find((r) => Object.entries(kObj).every(([k, v]) => String(r[k.toUpperCase()]) === String(v)));
        if (match) result.push({ ...match });
        else failed.push({ ...kObj, REASON: 'NOT_FOUND' });
      }
      if (resVar) assignVar(resVar, result);
      if (failedVar) assignVar(failedVar, failed);
      return { sySubrc: failed.length === 0 ? 0 : 4 };
    }

    if (kind === 'MODIFY') {
      const op = tokens.some((t) => t.upper === 'CREATE')
        ? 'CREATE'
        : tokens.some((t) => t.upper === 'UPDATE')
        ? 'UPDATE'
        : 'DELETE';
      const fromVar = getClauseVar('FROM');
      const failedVar = getClauseVar('FAILED');
      const reportedVar = getClauseVar('REPORTED');
      const mappedVar = getClauseVar('MAPPED');

      const payload = fromVar ? resolveVar(fromVar) : [];
      const rows = Array.isArray(payload) ? payload : [payload];
      const failed = [];
      const reported = [];
      const mapped = [];

      for (const rawRow of rows) {
        const row = {};
        for (const [k, v] of Object.entries(rawRow || {})) row[k.toUpperCase()] = v;

        // Simulated Determination: setDefaultStatus on CREATE
        if (op === 'CREATE' && !row.STATUS) row.STATUS = 'O';

        // Simulated Validation: begin_date <= end_date
        if (row.BEGIN_DATE && row.END_DATE && String(row.BEGIN_DATE) > String(row.END_DATE)) {
          failed.push({ ...row, FAIL_CAUSE: 'UNPROCESSABLE_ENTITY' });
          reported.push({ ENTITY: boName, MESSAGE: 'Validation failed: BEGIN_DATE cannot be after END_DATE' });
          continue;
        }

        this.txBuffer.push({ op, table, row });
        mapped.push({ ENTITY: boName, KEY: row.TRAVEL_ID || row.ID || 'GENERATED' });
      }

      this.log.unshift({ time: new Date().toLocaleTimeString(), action: `MODIFY ENTITIES (${op})`, entity: boName, buffered: mapped.length, failed: failed.length });
      if (failedVar) assignVar(failedVar, failed);
      if (reportedVar) assignVar(reportedVar, reported);
      if (mappedVar) assignVar(mappedVar, mapped);
      return { sySubrc: failed.length === 0 ? 0 : 4 };
    }

    return { sySubrc: 0 };
  }
}
