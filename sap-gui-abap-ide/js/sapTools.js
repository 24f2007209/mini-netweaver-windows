/**
 * Classic SAP GUI Learning Workspaces (Local Equivalents):
 * SE80, SE11, SE37, SE24, SE16, SE93, ST22, SM12, SM50.
 * Rendered as classic SAP GUI modal windows without altering the main SE38 editor layout.
 */

export function createSapTools({ state, localDb, saveWorkspace, openSapDialog, closeDialog, openProgramTab, setStatus, escapeHtml, renderAll }) {
  function openTool(tcode) {
    const code = tcode.toUpperCase();
    if (code === 'SE80') return openSe80();
    if (code === 'SE11') return openSe11();
    if (code === 'SE16') return openSe16();
    if (code === 'SE37') return openSe37();
    if (code === 'SE24') return openSe24();
    if (code === 'SE93') return openSe93();
    if (code === 'ST22') return openSt22();
    if (code === 'SM12') return openSm12();
    if (code === 'SM50') return openSm50();
    setStatus(`Local tool ${code} opened.`, 'info');
  }

  // ==================== SE80: OBJECT NAVIGATOR ====================
  function openSe80() {
    const wrap = document.createElement('div');
    const pkgs = state.packages || ['$TMP'];
    const progs = Object.values(state.programs);
    const ddic = Object.values(state.dictionary || {});
    const fms = Object.values(state.functionModules || {});
    const tables = Object.keys(localDb.getTables());

    wrap.innerHTML = `
      <div style="display:flex; gap:6px; margin-bottom:8px; align-items:center">
        <input id="se80-new-pkg" placeholder="New package (e.g. ZMY_PKG)" style="height:22px; flex:1">
        <button type="button" class="sap-btn" id="se80-add-pkg">+ Create Package</button>
      </div>
      <table class="sap-table">
        <thead><tr><th>Package / Category</th><th>Object</th><th>Description</th><th>Action</th></tr></thead>
        <tbody>
          ${pkgs
            .map((pkg) => {
              const pkgProgs = progs.filter((p) => (p.package || '$TMP') === pkg);
              if (pkgProgs.length === 0) {
                return `<tr><td><strong>📦 ${escapeHtml(pkg)}</strong></td><td colspan="3" style="color:#5b7088">(empty package)</td></tr>`;
              }
              return pkgProgs
                .map(
                  (p) => `<tr>
                <td>📦 ${escapeHtml(pkg)}</td>
                <td style="font-family:var(--sap-mono); font-weight:700">${escapeHtml(p.name)}</td>
                <td>${escapeHtml(p.description || '')}</td>
                <td><button type="button" class="mini-btn" data-open-prog="${escapeHtml(p.name)}">Open</button></td>
              </tr>`
                )
                .join('');
            })
            .join('')}
          ${ddic
            .map(
              (d) => `<tr><td>📚 SE11 (${d.objType})</td><td style="font-family:var(--sap-mono)">${escapeHtml(d.name)}</td><td>${escapeHtml(d.description || '')}</td><td><button type="button" class="mini-btn" data-jump-tool="SE11">SE11</button></td></tr>`
            )
            .join('')}
          ${tables
            .map(
              (t) => `<tr><td>🗄 Local DB Table</td><td style="font-family:var(--sap-mono)">${escapeHtml(t)}</td><td>${escapeHtml(localDb.getTables()[t].description || '')}</td><td><button type="button" class="mini-btn" data-jump-tool="SE16">SE16</button></td></tr>`
            )
            .join('')}
          ${fms
            .map(
              (f) => `<tr><td>⚙ SE37 Function</td><td style="font-family:var(--sap-mono)">${escapeHtml(f.name)}</td><td>${escapeHtml(f.description || '')}</td><td><button type="button" class="mini-btn" data-jump-tool="SE37">SE37</button></td></tr>`
            )
            .join('')}
        </tbody>
      </table>
    `;

    wrap.querySelector('#se80-add-pkg').addEventListener('click', () => {
      const p = wrap.querySelector('#se80-new-pkg').value.trim().toUpperCase().replace(/[^A-Z0-9_$]/g, '_');
      if (p && !state.packages.includes(p)) {
        state.packages.push(p);
        saveWorkspace(state);
        renderAll();
        openSe80();
      }
    });
    wrap.querySelectorAll('[data-open-prog]').forEach((b) =>
      b.addEventListener('click', () => {
        closeDialog();
        openProgramTab(b.dataset.openProg);
      })
    );
    wrap.querySelectorAll('[data-jump-tool]').forEach((b) => b.addEventListener('click', () => openTool(b.dataset.jumpTool)));

    openSapDialog('SE80 — Object Navigator (Local Workspace)', wrap, [{ label: 'Close' }]);
  }

  // ==================== SE11: LOCAL ABAP DICTIONARY ====================
  function openSe11() {
    const wrap = document.createElement('div');
    const items = Object.values(state.dictionary || {});
    const tables = Object.entries(localDb.getTables());

    wrap.innerHTML = `
      <p style="margin:0 0 8px; color:#3b4d61">Local Learning ABAP Dictionary — Programs can reference these Structures, Table Types, Domains, Data Elements, and Local Tables directly.</p>
      <div style="border:1px solid #9ab0c8; background:#f7fafd; padding:8px; margin-bottom:10px">
        <div style="font-weight:700; margin-bottom:6px">Create New Dictionary Object</div>
        <div style="display:grid; grid-template-columns:100px 1fr 1fr; gap:6px; margin-bottom:6px">
          <select id="d-type">
            <option value="TABL">TABL (Table)</option>
            <option value="STRU">STRU (Structure)</option>
            <option value="DOMA">DOMA (Domain)</option>
            <option value="DTEL">DTEL (Data Element)</option>
            <option value="TTYP">TTYP (Table Type)</option>
            <option value="SHLP">SHLP (Search Help)</option>
          </select>
          <input id="d-name" placeholder="Name (e.g. ZPRODUCTS)">
          <input id="d-desc" placeholder="Short description">
        </div>
        <div style="display:flex; gap:6px">
          <input id="d-fields" style="flex:1" placeholder="Fields for TABL/STRU: ID:C:10:KEY, NAME:STRING:40, PRICE:P:10 (or Base Type for DOMA/DTEL)">
          <button type="button" class="sap-btn sap-btn-primary" id="d-create">Create &amp; Activate</button>
        </div>
      </div>

      <table class="sap-table">
        <thead><tr><th>Type</th><th>Name</th><th>Details</th></tr></thead>
        <tbody>
          ${tables
            .map(
              ([tName, tDef]) => `<tr>
            <td><strong>TABL</strong></td>
            <td style="font-family:var(--sap-mono); font-weight:700">${escapeHtml(tName)}</td>
            <td>${escapeHtml(tDef.description)} — Columns: ${tDef.columns.map((c) => `${c.key ? '🔑' : ''}${c.name}(${c.type})`).join(', ')}</td>
          </tr>`
            )
            .join('')}
          ${items
            .map(
              (d) => `<tr>
            <td><strong>${d.objType}</strong></td>
            <td style="font-family:var(--sap-mono); font-weight:700">${escapeHtml(d.name)}</td>
            <td>${escapeHtml(d.description || '')} ${d.fields ? `— Fields: ${d.fields.map((f) => f.name || f).join(', ')}` : d.dataType ? `— ${d.dataType}(${d.length || ''})` : ''}</td>
          </tr>`
            )
            .join('')}
        </tbody>
      </table>
    `;

    wrap.querySelector('#d-create').addEventListener('click', () => {
      const objType = wrap.querySelector('#d-type').value;
      const name = wrap.querySelector('#d-name').value.trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_');
      const desc = wrap.querySelector('#d-desc').value.trim() || `Local ${objType} ${name}`;
      const fieldSpec = wrap.querySelector('#d-fields').value.trim();
      if (!name) return setStatus('Enter a Dictionary object name.', 'warn');

      if (objType === 'TABL') {
        const cols = (fieldSpec || 'ID:C:10:KEY, NAME:STRING:40')
          .split(',')
          .map((part) => {
            const [fn, ft = 'STRING', fl = '20', fk = ''] = part.trim().split(':');
            return { name: fn.toUpperCase(), type: ft.toUpperCase(), length: Number(fl) || 20, key: fk.toUpperCase() === 'KEY' };
          })
          .filter((c) => c.name);
        localDb.createTable(name, desc, cols, []);
        state.localTables = localDb.getTables();
      } else if (objType === 'STRU') {
        const fields = (fieldSpec || 'FIELD1:STRING:30, FIELD2:I:4')
          .split(',')
          .map((part) => {
            const [fn, ft = 'STRING', fl = '20'] = part.trim().split(':');
            return { name: fn.toUpperCase(), type: ft.toUpperCase(), length: Number(fl) || 20 };
          })
          .filter((c) => c.name);
        state.dictionary[name] = { objType, name, description: desc, fields };
      } else {
        state.dictionary[name] = { objType, name, description: desc, dataType: (fieldSpec || 'STRING').toUpperCase(), length: 20 };
      }

      saveWorkspace(state);
      setStatus(`Activated local SE11 ${objType} ${name}.`, 'ok');
      openSe11();
    });

    openSapDialog('SE11 — Local ABAP Dictionary', wrap, [{ label: 'Close' }]);
  }

  // ==================== SE16: LOCAL TABLE DATA BROWSER ====================
  function openSe16(selectedTable = null) {
    const tables = localDb.getTables();
    const names = Object.keys(tables).sort();
    const cur = selectedTable && tables[selectedTable] ? selectedTable : names[0];
    const tDef = tables[cur];

    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <p style="margin:0 0 8px; color:#3b4d61"><strong>Local Learning Database (SQLite-Persisted)</strong> — Separate from SAP's production DB. Use these tables in Open SQL SELECT / INSERT / UPDATE / DELETE practice.</p>
      <div style="display:flex; gap:6px; margin-bottom:8px; align-items:center">
        <label><strong>Table:</strong></label>
        <select id="se16-sel" style="height:22px">
          ${names.map((n) => `<option value="${n}" ${n === cur ? 'selected' : ''}>${n} (${tables[n].rows.length} rows)</option>`).join('')}
        </select>
        <button type="button" class="sap-btn" id="se16-add-row">+ Insert Row</button>
        <button type="button" class="sap-btn" id="se16-go-se11">Create New Table (SE11)</button>
      </div>
      <div style="max-height:260px; overflow:auto">
        <table class="sap-table">
          <thead>
            <tr>
              ${tDef.columns.map((c) => `<th>${c.key ? '🔑 ' : ''}${escapeHtml(c.name)} (${c.type})</th>`).join('')}
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            ${
              tDef.rows.length === 0
                ? `<tr><td colspan="${tDef.columns.length + 1}">No rows in ${cur}. Click "+ Insert Row".</td></tr>`
                : tDef.rows
                    .map(
                      (r, i) => `<tr>
                  ${tDef.columns.map((c) => `<td style="font-family:var(--sap-mono)">${escapeHtml(r[c.name] ?? '')}</td>`).join('')}
                  <td><button type="button" class="mini-btn" data-del-row="${i}">Del</button></td>
                </tr>`
                    )
                    .join('')
            }
          </tbody>
        </table>
      </div>
      <div id="se16-insert-box" style="display:none; margin-top:8px; padding:8px; border:1px solid #9ab0c8; background:#f7fafd">
        <div style="font-weight:700; margin-bottom:6px">Insert Record into ${cur}</div>
        ${tDef.columns
          .map((c) => `<div class="sap-form-row"><label>${escapeHtml(c.name)} (${c.type})</label><input data-col-in="${escapeHtml(c.name)}"></div>`)
          .join('')}
        <button type="button" class="sap-btn sap-btn-primary" id="se16-save-row">Save Record</button>
      </div>
    `;

    wrap.querySelector('#se16-sel').addEventListener('change', (e) => openSe16(e.target.value));
    wrap.querySelector('#se16-go-se11').addEventListener('click', openSe11);
    wrap.querySelector('#se16-add-row').addEventListener('click', () => {
      wrap.querySelector('#se16-insert-box').style.display = 'block';
    });
    wrap.querySelector('#se16-save-row').addEventListener('click', () => {
      const row = {};
      tDef.columns.forEach((c) => {
        const raw = wrap.querySelector(`[data-col-in="${c.name}"]`).value;
        row[c.name] = ['I', 'P', 'F'].includes(c.type) ? Number(raw || 0) : raw;
      });
      try {
        localDb.insertRecord(cur, row);
        state.localTables = localDb.getTables();
        saveWorkspace(state);
        setStatus(`Inserted record into local table ${cur}.`, 'ok');
        openSe16(cur);
      } catch (err) {
        setStatus(err.message, 'err');
      }
    });
    wrap.querySelectorAll('[data-del-row]').forEach((b) => {
      b.addEventListener('click', () => {
        const idx = Number(b.dataset.delRow);
        tDef.rows.splice(idx, 1);
        state.localTables = localDb.getTables();
        saveWorkspace(state);
        openSe16(cur);
      });
    });

    openSapDialog(`SE16 — Local Table Data Browser (${cur})`, wrap, [{ label: 'Close' }]);
  }

  // ==================== SE37: FUNCTION MODULE EXPLORER ====================
  function openSe37(selectedFm = null) {
    const fms = state.functionModules || {};
    const names = Object.keys(fms).sort();
    const cur = selectedFm && fms[selectedFm] ? selectedFm : names[0];
    const fm = fms[cur];

    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <p style="margin:0 0 8px; color:#3b4d61">Local Function Module Simulator — Call any FM below using <code>CALL FUNCTION 'NAME' EXPORTING ... IMPORTING ...</code>.</p>
      <div style="display:flex; gap:6px; margin-bottom:8px">
        <select id="fm-sel" style="height:22px; flex:1">
          ${names.map((n) => `<option value="${n}" ${n === cur ? 'selected' : ''}>${n} — ${escapeHtml(fms[n].description)}</option>`).join('')}
        </select>
        <input id="fm-new-name" placeholder="New FM (Z_FM_...)" style="height:22px; width:140px">
        <button type="button" class="sap-btn" id="fm-new-btn">+ Create</button>
      </div>
      ${
        fm
          ? `<div class="sap-form-row"><label>Description</label><input id="fm-desc" value="${escapeHtml(fm.description || '')}"></div>
             <div style="margin-bottom:4px"><strong>ABAP Body (uses EXPORTING/IMPORTING parameter names directly):</strong></div>
             <textarea id="fm-code" rows="8" style="width:100%; font-family:var(--sap-mono); font-size:12px">${escapeHtml(fm.code || '')}</textarea>`
          : ''
      }
    `;

    wrap.querySelector('#fm-sel')?.addEventListener('change', (e) => openSe37(e.target.value));
    wrap.querySelector('#fm-new-btn').addEventListener('click', () => {
      const n = wrap.querySelector('#fm-new-name').value.trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_');
      if (!n) return;
      state.functionModules[n] = { name: n, description: 'Local Function Module', code: 'ev_result = iv_input.' };
      saveWorkspace(state);
      openSe37(n);
    });

    openSapDialog('SE37 — Local Function Module Explorer', wrap, [
      { label: 'Close' },
      {
        label: 'Save FM',
        primary: true,
        onClick: () => {
          if (fm) {
            fm.description = wrap.querySelector('#fm-desc').value;
            fm.code = wrap.querySelector('#fm-code').value;
            saveWorkspace(state);
            setStatus(`Saved local Function Module ${fm.name}.`, 'ok');
          }
          closeDialog();
        },
      },
    ]);
  }

  // ==================== SE24: CLASS BUILDER ====================
  function openSe24() {
    const progsWithClasses = Object.values(state.programs).filter((p) => /\bCLASS\s+[A-Z0-9_]+\s+DEFINITION/i.test(p.code));
    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <p style="margin:0 0 8px; color:#3b4d61">Local Class Builder — Inspect programs containing ABAP Objects classes or generate a new class template.</p>
      <div style="display:flex; gap:6px; margin-bottom:8px">
        <input id="c-name" placeholder="Class name (e.g. ZCL_CALCULATOR)" style="height:22px; flex:1">
        <button type="button" class="sap-btn sap-btn-primary" id="c-create">+ Create Class Program</button>
      </div>
      <table class="sap-table">
        <thead><tr><th>Program</th><th>Title</th><th>Action</th></tr></thead>
        <tbody>
          ${progsWithClasses
            .map(
              (p) => `<tr>
            <td style="font-family:var(--sap-mono); font-weight:700">${escapeHtml(p.name)}</td>
            <td>${escapeHtml(p.description)}</td>
            <td><button type="button" class="mini-btn" data-open-cls="${escapeHtml(p.name)}">Edit in SE38</button></td>
          </tr>`
            )
            .join('')}
        </tbody>
      </table>
    `;
    wrap.querySelector('#c-create').addEventListener('click', () => {
      const name = wrap.querySelector('#c-name').value.trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_') || 'ZCL_NEW_CLASS';
      state.programs[name] = {
        name,
        package: 'ZLEARN_OO',
        description: `Class Builder: ${name}`,
        active: false,
        updatedAt: new Date().toISOString(),
        code: `REPORT ${name.toLowerCase()}.\n\nCLASS ${name.toLowerCase()} DEFINITION.\n  PUBLIC SECTION.\n    METHODS greet IMPORTING iv_name TYPE string RETURNING VALUE(rv_msg) TYPE string.\nENDCLASS.\n\nCLASS ${name.toLowerCase()} IMPLEMENTATION.\n  METHOD greet.\n    rv_msg = |Hello, { iv_name } from ${name}!|.\n  ENDMETHOD.\nENDCLASS.\n\nDATA lo_obj TYPE REF TO ${name.toLowerCase()}.\nDATA lv_out TYPE string.\n\nlo_obj = NEW ${name.toLowerCase()}( ).\nlv_out = lo_obj->greet( iv_name = 'ABAP Developer' ).\nWRITE: / lv_out.`,
      };
      saveWorkspace(state);
      closeDialog();
      openProgramTab(name);
    });
    wrap.querySelectorAll('[data-open-cls]').forEach((b) =>
      b.addEventListener('click', () => {
        closeDialog();
        openProgramTab(b.dataset.openCls);
      })
    );
    openSapDialog('SE24 — Local Class Builder', wrap, [{ label: 'Close' }]);
  }

  // ==================== SE93: TRANSACTION CODE REGISTRY ====================
  function openSe93() {
    const tcodes = Object.values(state.tcodes || {});
    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <div style="display:flex; gap:6px; margin-bottom:8px">
        <input id="tc-code" placeholder="ZMYTCODE" style="height:22px; width:100px">
        <input id="tc-prog" placeholder="Target Program (e.g. Z_01_HELLO_WORLD)" style="height:22px; flex:1">
        <button type="button" class="sap-btn sap-btn-primary" id="tc-add">+ Register</button>
      </div>
      <table class="sap-table">
        <thead><tr><th>T-Code</th><th>Description</th><th>Target</th></tr></thead>
        <tbody>
          ${tcodes
            .map(
              (t) => `<tr class="clickable" data-run-tc="${escapeHtml(t.tcode)}">
            <td style="font-family:var(--sap-mono); font-weight:700">${escapeHtml(t.tcode)}</td>
            <td>${escapeHtml(t.description)}</td>
            <td style="font-family:var(--sap-mono)">${escapeHtml(t.target)}</td>
          </tr>`
            )
            .join('')}
        </tbody>
      </table>
    `;
    wrap.querySelector('#tc-add').addEventListener('click', () => {
      const tc = wrap.querySelector('#tc-code').value.trim().toUpperCase();
      const target = wrap.querySelector('#tc-prog').value.trim().toUpperCase();
      if (!tc || !target) return;
      state.tcodes[tc] = { tcode: tc, description: `Custom T-Code -> ${target}`, target: `PROG:${target}` };
      saveWorkspace(state);
      openSe93();
    });
    wrap.querySelectorAll('[data-run-tc]').forEach((r) =>
      r.addEventListener('click', () => {
        const t = state.tcodes[r.dataset.runTc];
        if (!t) return;
        closeDialog();
        if (t.target.startsWith('PROG:')) openProgramTab(t.target.slice(5));
        else if (t.target.startsWith('TOOL:') && t.target !== 'TOOL:SE38') openTool(t.target.slice(5));
      })
    );
    openSapDialog('SE93 — Transaction Code Registry', wrap, [{ label: 'Close' }]);
  }

  // ==================== ST22: RUNTIME ERROR LOG ====================
  function openSt22() {
    const dumps = state.dumps || [];
    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <table class="sap-table">
        <thead><tr><th>Time</th><th>Program</th><th>Line</th><th>Runtime Error</th><th>Message</th></tr></thead>
        <tbody>
          ${
            dumps.length === 0
              ? '<tr><td colspan="5">No ABAP runtime errors recorded (ST22 is clean).</td></tr>'
              : dumps
                  .map(
                    (d) => `<tr>
                <td style="white-space:nowrap">${escapeHtml(d.time)}</td>
                <td style="font-family:var(--sap-mono)">${escapeHtml(d.program)}</td>
                <td>${d.line}</td>
                <td style="color:#c61a1a; font-weight:700">${escapeHtml(d.code)}</td>
                <td>${escapeHtml(d.message)}</td>
              </tr>`
                  )
                  .join('')
          }
        </tbody>
      </table>
    `;
    openSapDialog('ST22 — ABAP Runtime Errors (Local Log)', wrap, [
      {
        label: 'Clear Log',
        onClick: () => {
          state.dumps = [];
          saveWorkspace(state);
          openSt22();
        },
      },
      { label: 'Close', primary: true },
    ]);
  }

  // ==================== SM12: LOCAL LOCK SIMULATION ====================
  function openSm12() {
    const locks = state.locks || [];
    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <div style="display:flex; gap:6px; margin-bottom:8px">
        <input id="lk-tab" placeholder="Table (e.g. SFLIGHT)" style="height:22px; width:120px">
        <input id="lk-key" placeholder="Key (e.g. LH-0400)" style="height:22px; flex:1">
        <select id="lk-mode" style="height:22px"><option value="E">E (Exclusive)</option><option value="S">S (Shared)</option></select>
        <button type="button" class="sap-btn sap-btn-primary" id="lk-add">Acquire Lock</button>
      </div>
      <table class="sap-table">
        <thead><tr><th>Table</th><th>Lock Key</th><th>Mode</th><th>User</th><th>Action</th></tr></thead>
        <tbody>
          ${
            locks.length === 0
              ? '<tr><td colspan="5">No active local locks.</td></tr>'
              : locks
                  .map(
                    (l, i) => `<tr>
                <td style="font-family:var(--sap-mono)">${escapeHtml(l.table)}</td>
                <td style="font-family:var(--sap-mono)">${escapeHtml(l.key)}</td>
                <td><strong>${l.mode}</strong></td>
                <td>${escapeHtml(l.user)}</td>
                <td><button type="button" class="mini-btn" data-unlock="${i}">Release</button></td>
              </tr>`
                  )
                  .join('')
          }
        </tbody>
      </table>
    `;
    wrap.querySelector('#lk-add').addEventListener('click', () => {
      const table = wrap.querySelector('#lk-tab').value.trim().toUpperCase() || 'SFLIGHT';
      const key = wrap.querySelector('#lk-key').value.trim() || '*';
      const mode = wrap.querySelector('#lk-mode').value;
      state.locks.push({ table, key, mode, user: 'DEVELOPER', time: new Date().toLocaleTimeString() });
      saveWorkspace(state);
      openSm12();
    });
    wrap.querySelectorAll('[data-unlock]').forEach((b) =>
      b.addEventListener('click', () => {
        state.locks.splice(Number(b.dataset.unlock), 1);
        saveWorkspace(state);
        openSm12();
      })
    );
    openSapDialog('SM12 — Local Lock Entry Simulation', wrap, [{ label: 'Close' }]);
  }

  // ==================== SM50: LOCAL EXECUTION MONITOR ====================
  function openSm50() {
    const runs = state.execHistory || [];
    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <table class="sap-table">
        <thead><tr><th>Time</th><th>Program</th><th>Status</th><th>Steps</th><th>Duration</th></tr></thead>
        <tbody>
          ${
            runs.length === 0
              ? '<tr><td colspan="5">No executions recorded yet. Run a program with Execute!</td></tr>'
              : runs
                  .map(
                    (r) => `<tr>
                <td>${escapeHtml(r.time)}</td>
                <td style="font-family:var(--sap-mono); font-weight:700">${escapeHtml(r.program)}</td>
                <td>${escapeHtml(r.status)}</td>
                <td>${r.steps}</td>
                <td>${r.durationMs} ms</td>
              </tr>`
                  )
                  .join('')
          }
        </tbody>
      </table>
    `;
    openSapDialog('SM50 — Local Execution Monitor', wrap, [{ label: 'Close' }]);
  }

  return { openTool };
}
