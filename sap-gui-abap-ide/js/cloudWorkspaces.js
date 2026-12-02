import { runAbapUnitTests } from './engine/abapUnit.js';
import { runAtcChecks } from './engine/atcProfiler.js';
import { RELEASE_CONTRACTS, RELEASED_API_REGISTRY } from './engine/cloudValidator.js';

/**
 * Local ABAP Cloud Workspaces:
 * - ABAP Unit Runner (UNIT)
 * - ATC Static Analyzer & Release Contracts (ATC)
 * - Source-Based Dictionary DDL & CDS Workbench (CDS)
 * - RAP BDEF & EML Transactional Simulator (RAP)
 * - Local Authorization & PFCG Simulator (PFCG)
 */
export function createCloudWorkspaces({ state, localDb, cdsEngine, rapEngine, getActiveProgram, getLanguageMode, saveWorkspace, openSapDialog, closeDialog, setStatus, escapeHtml }) {
  function openUnitRunner() {
    const prog = getActiveProgram();
    if (!prog) return;
    const rep = runAbapUnitTests({
      source: prog.code,
      programName: prog.name,
      languageMode: getLanguageMode(),
      localDb,
      dictionary: state.dictionary,
      functionModules: state.functionModules,
      programs: state.programs,
    });

    const html = `
      <p style="margin:0 0 8px"><strong>Local ABAP Unit Runner</strong> — ${prog.name} (${rep.passed}/${rep.total} passed, ${rep.failed} failed, ${rep.durationMs} ms)</p>
      <table class="sap-table">
        <thead><tr><th>Status</th><th>Test Class</th><th>Method</th><th>Details</th></tr></thead>
        <tbody>
          ${
            rep.results.length === 0
              ? '<tr><td colspan="4">No FOR TESTING classes found in active program. Open C2 Unit 1 example (ZCL_C2U1_ABAP_UNIT) to try ABAP Unit!</td></tr>'
              : rep.results
                  .map(
                    (r) => `<tr>
                <td style="font-weight:700; color:${r.status === 'PASS' ? '#11662c' : '#c61a1a'}">${r.status}</td>
                <td style="font-family:var(--sap-mono)">${escapeHtml(r.className)}</td>
                <td style="font-family:var(--sap-mono)">${escapeHtml(r.methodName)}</td>
                <td>${escapeHtml(r.message)}</td>
              </tr>`
                  )
                  .join('')
          }
        </tbody>
      </table>
    `;
    openSapDialog('ABAP Unit — Local Test Execution Report', html);
    setStatus(`ABAP Unit: ${rep.passed}/${rep.total} test(s) passed.`, rep.failed ? 'err' : 'ok');
  }

  function openAtcWorkspace() {
    const prog = getActiveProgram();
    if (!prog) return;
    const mode = getLanguageMode();
    const rep = runAtcChecks({
      source: prog.code,
      languageMode: mode,
      dictionary: state.dictionary,
      dbTables: localDb.getTables(),
    });

    const html = `
      <p style="margin:0 0 8px"><strong>Local ATC Static Analysis</strong> (Mode: <strong>${mode}</strong>) — P1 Errors: ${rep.p1Count} | P2 Warnings: ${rep.p2Count} | P3 Info: ${rep.p3Count}</p>
      <table class="sap-table" style="margin-bottom:10px">
        <thead><tr><th>Prio</th><th>Category</th><th>Line</th><th>Code</th><th>Finding</th></tr></thead>
        <tbody>
          ${
            rep.findings.length === 0
              ? '<tr><td colspan="5" style="color:#11662c">✔ Zero ATC findings — Clean Core compliant!</td></tr>'
              : rep.findings
                  .map(
                    (f) => `<tr>
                <td style="font-weight:700; color:${f.priority === 1 ? '#c61a1a' : f.priority === 2 ? '#b87c00' : '#004b93'}">P${f.priority}</td>
                <td>${escapeHtml(f.category)}</td>
                <td>${f.line}</td>
                <td style="font-family:var(--sap-mono)">${escapeHtml(f.code)}</td>
                <td>${escapeHtml(f.message)}</td>
              </tr>`
                  )
                  .join('')
          }
        </tbody>
      </table>
      <div style="font-weight:700; margin-bottom:4px">SAP Release Contracts Reference (C0–C4)</div>
      <table class="sap-table">
        <tbody>
          ${Object.entries(RELEASE_CONTRACTS)
            .map(([k, v]) => `<tr><td><strong>${k}</strong></td><td>${escapeHtml(v)}</td></tr>`)
            .join('')}
        </tbody>
      </table>
    `;
    openSapDialog('ATC — Local Static Code Check & Clean Core Contracts', html);
  }

  function openCdsWorkbench(selectedName = null) {
    const names = Object.keys(cdsEngine.objects).sort();
    const cur = selectedName && cdsEngine.objects[selectedName] ? selectedName : names[0];
    const obj = cdsEngine.objects[cur];

    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <p style="margin:0 0 6px; color:#3b4d61"><strong>Local CDS &amp; Source-Based Dictionary DDL Workbench</strong> (SQLite/JS Local Substitute — Not SAP HANA)</p>
      <div style="display:flex; gap:6px; margin-bottom:8px">
        <select id="cds-sel" style="flex:1; height:22px">
          ${names.map((n) => `<option value="${n}" ${n === cur ? 'selected' : ''}>[${cdsEngine.objects[n].kind}] ${n} — ${escapeHtml(cdsEngine.objects[n].description || '')}</option>`).join('')}
        </select>
        <button type="button" class="sap-btn" id="cds-new-ddl">+ Table DDL</button>
      </div>
      <textarea id="cds-src" rows="10" style="width:100%; font-family:var(--sap-mono); font-size:11.5px">${escapeHtml(obj?.source || '')}</textarea>
      <div style="display:flex; gap:6px; margin-top:6px">
        <button type="button" class="sap-btn sap-btn-primary" id="cds-val">Validate &amp; Save</button>
        ${obj?.kind === 'DDLS' ? '<button type="button" class="sap-btn" id="cds-prev">▶ Data Preview (with DCL)</button>' : ''}
      </div>
      <div id="cds-out" style="margin-top:8px"></div>
    `;

    wrap.querySelector('#cds-sel').addEventListener('change', (e) => openCdsWorkbench(e.target.value));
    wrap.querySelector('#cds-val').addEventListener('click', () => {
      const src = wrap.querySelector('#cds-src').value;
      const res = cdsEngine.parseAndValidate(src);
      if (!res.ok) {
        wrap.querySelector('#cds-out').innerHTML = `<div style="color:#c61a1a">✖ ${escapeHtml(res.error)}</div>`;
        return;
      }
      obj.source = src;
      state.cdsObjects = cdsEngine.objects;
      saveWorkspace(state);
      wrap.querySelector('#cds-out').innerHTML = `<div style="color:#11662c">✔ Validated ${res.kind} (${res.annotations.length} annotation(s)) and saved locally.</div>`;
    });

    wrap.querySelector('#cds-prev')?.addEventListener('click', () => {
      try {
        const prev = cdsEngine.previewView(cur);
        wrap.querySelector('#cds-out').innerHTML = `
          <div style="font-weight:700; margin-bottom:4px">CDS Data Preview — ${prev.viewName} (${prev.rows.length} rows)</div>
          <div style="max-height:160px; overflow:auto">
            <table class="sap-table">
              <thead><tr>${prev.columns.map((c) => `<th>${c.isKey ? '🔑 ' : ''}${escapeHtml(c.name)}</th>`).join('')}</tr></thead>
              <tbody>${prev.rows.map((r) => `<tr>${prev.columns.map((c) => `<td style="font-family:var(--sap-mono)">${escapeHtml(r[c.name] ?? '')}</td>`).join('')}</tr>`).join('')}</tbody>
            </table>
          </div>
        `;
      } catch (err) {
        wrap.querySelector('#cds-out').innerHTML = `<div style="color:#c61a1a">✖ ${escapeHtml(err.message)}</div>`;
      }
    });

    wrap.querySelector('#cds-new-ddl').addEventListener('click', () => {
      const ddlWrap = document.createElement('div');
      ddlWrap.innerHTML = `
        <p style="margin-top:0">Create a local database table using ABAP Cloud source-based DDL:</p>
        <textarea id="tbl-ddl" rows="7" style="width:100%; font-family:var(--sap-mono); font-size:11.5px">@EndUserText.label : 'Local Employee Table'
define table zemployee_ddl {
  key client : abap.clnt not null;
  key employee_id : abap.char(10);
  employee_name : abap.char(60);
  salary : abap.dec(13,2);
}</textarea>
      `;
      openSapDialog('Source-Based Table DDL (Course 3, Unit 2)', ddlWrap, [
        { label: 'Cancel' },
        {
          label: 'Activate Table DDL',
          primary: true,
          onClick: () => {
            const res = cdsEngine.activateTableDdl(ddlWrap.querySelector('#tbl-ddl').value);
            if (!res.ok) return setStatus(res.error, 'err');
            state.localTables = localDb.getTables();
            saveWorkspace(state);
            closeDialog();
            setStatus(`Created local table ${res.tableName} (${res.columns.length} columns) from DDL!`, 'ok');
          },
        },
      ]);
    });

    openSapDialog('CDS & Dictionary DDL Workbench (Course 3)', wrap, [{ label: 'Close' }]);
  }

  function openRapWorkbench() {
    const bdef = rapEngine.bdefs.ZI_TRAVEL;
    const parsed = rapEngine.parseBdef(bdef.source);
    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <p style="margin:0 0 6px; color:#3b4d61"><strong>Local RAP Behavior Definition &amp; EML Transactional Buffer Simulator</strong> (Local Learning Simulation)</p>
      <textarea id="rap-bdef" rows="10" style="width:100%; font-family:var(--sap-mono); font-size:11.5px">${escapeHtml(bdef.source)}</textarea>
      <div style="margin-top:6px; font-size:11.5px">
        <strong>Parsed BDEF:</strong> Mode=${parsed.mode} | Entity=${parsed.entity} | Table=${parsed.persistentTable} | Validations=[${(parsed.validations || []).join(', ')}] | Determinations=[${(parsed.determinations || []).join(', ')}] | Actions=[${(parsed.actions || []).join(', ')}]
      </div>
      <div style="margin-top:8px"><strong>Pending LUW Buffer:</strong> ${rapEngine.txBuffer.length} operation(s) | <strong>Recent EML Log:</strong> ${rapEngine.log.length} entries</div>
    `;
    openSapDialog('RAP Behavior Definition & EML Simulator', wrap, [
      { label: 'Close' },
      {
        label: 'Save BDEF',
        primary: true,
        onClick: () => {
          bdef.source = wrap.querySelector('#rap-bdef').value;
          const chk = rapEngine.parseBdef(bdef.source);
          if (!chk.ok) return setStatus(chk.error, 'err');
          saveWorkspace(state);
          closeDialog();
          setStatus(`Saved RAP BDEF ${chk.entity} (${chk.mode}).`, 'ok');
        },
      },
    ]);
  }

  function openAuthSimulator() {
    if (!state.authContext) {
      state.authContext = {
        user: 'DEVELOPER',
        strict: true,
        objects: { S_CARRID: { CARRID: ['LH', 'AA'], ACTVT: ['03'] } },
      };
    }
    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <p style="margin:0 0 8px; color:#3b4d61"><strong>Local PFCG User &amp; Authorization Simulator</strong> — Used by <code>AUTHORITY-CHECK OBJECT ...</code> and <code>CL_ABAP_CONTEXT_INFO</code>.</p>
      <div class="sap-form-row"><label>Simulated User</label><input id="au-user" value="${escapeHtml(state.authContext.user)}"></div>
      <div class="sap-form-row"><label>Strict Mode</label>
        <select id="au-strict"><option value="true" ${state.authContext.strict ? 'selected' : ''}>Strict (deny unlisted objects)</option><option value="false" ${!state.authContext.strict ? 'selected' : ''}>Permissive (allow unlisted)</option></select>
      </div>
      <div style="margin-bottom:4px"><strong>Authorized Objects JSON:</strong></div>
      <textarea id="au-json" rows="6" style="width:100%; font-family:var(--sap-mono); font-size:11.5px">${escapeHtml(JSON.stringify(state.authContext.objects, null, 2))}</textarea>
    `;
    openSapDialog('PFCG — Local Authorization Simulator', wrap, [
      { label: 'Cancel' },
      {
        label: 'Save Auth Profile',
        primary: true,
        onClick: () => {
          try {
            state.authContext.user = wrap.querySelector('#au-user').value.trim() || 'DEVELOPER';
            state.authContext.strict = wrap.querySelector('#au-strict').value === 'true';
            state.authContext.objects = JSON.parse(wrap.querySelector('#au-json').value);
            saveWorkspace(state);
            closeDialog();
            setStatus(`Updated simulated authorization profile for ${state.authContext.user}.`, 'ok');
          } catch (e) {
            setStatus(`Invalid JSON: ${e.message}`, 'err');
          }
        },
      },
    ]);
  }

  return { openUnitRunner, openAtcWorkspace, openCdsWorkbench, openRapWorkbench, openAuthSimulator };
}
