import { api } from '../api.js';

const DDIC_TABS = [
  { type: 'TABL', label: 'Database Tables' },
  { type: 'DOMA', label: 'Domains' },
  { type: 'DTEL', label: 'Data Elements' },
  { type: 'STRU', label: 'Structures' },
  { type: 'TTYP', label: 'Table Types' },
  { type: 'SHLP', label: 'Search Helps' },
  { type: 'ENQU', label: 'Lock Objects' },
];

const BUILTIN_TYPES = ['CHAR', 'NUMC', 'INT4', 'INT2', 'INT8', 'DEC', 'CURR', 'QUAN', 'DATS', 'TIMS', 'CLNT', 'CUKY', 'UNIT', 'LANG', 'STRING', 'FLTP', 'RAW'];

const DEFAULT_TEMPLATES = {
  DOMA: { dataType: 'CHAR', length: 10, decimals: 0, lowercase: false, sign: true, valueTable: null, valueRange: { fixedValues: [], intervals: [] } },
  DTEL: { domain: null, dataType: 'CHAR', length: 10, decimals: 0, labels: { short: '', medium: '', long: '', heading: '' }, documentation: '', searchHelp: null },
  STRU: { fields: [{ name: 'FIELD1', dataType: 'CHAR', length: 10, description: '' }] },
  TTYP: { lineType: 'ZS_SO_SUMMARY', accessMode: 'STANDARD', keyType: 'DEFAULT', keyFields: [] },
  TABL: {
    deliveryClass: 'A',
    fields: [
      { name: 'ID', isKey: true, notNull: true, dataType: 'CHAR', length: 10, description: 'Primary Key' },
      { name: 'NAME', isKey: false, notNull: true, dataType: 'CHAR', length: 40, description: 'Name' },
    ],
    foreignKeys: [],
    technicalSettings: { dataClass: 'APPL0', sizeCategory: 0, buffering: 'NONE', logging: false },
  },
  SHLP: { selectionMethod: 'ZDEMO_CUSTOMER', dialogType: 'D', parameters: [{ field: 'KUNNR', isImport: true, isExport: true, listPos: 1, selPos: 1 }] },
  ENQU: { primaryTable: 'ZDEMO_SO_HDR', secondaryTables: [], lockMode: 'E', lockParameters: ['VBELN'] },
};

export async function renderSe11(container, params, utils) {
  const { navigate, openDialog, closeDialog, toast, escapeHtml } = utils;

  let activeTab = params.tab || 'TABL';
  let selectedName = params.name || null;
  let objects = [];
  let currentDetail = null;
  let messages = [];

  async function loadList() {
    const res = await api.listObjects({ type: activeTab });
    objects = res.objects || [];
    if (!selectedName || !objects.some((o) => o.objName === selectedName)) {
      selectedName = objects[0]?.objName || null;
    }
    if (selectedName) {
      currentDetail = await api.getObject(activeTab, selectedName);
    } else {
      currentDetail = null;
    }
    draw();
  }

  function draw() {
    const obj = currentDetail?.object || null;
    const def = obj?.definition || null;

    container.innerHTML = `
      <div class="view-header">
        <div>
          <h1 class="view-title">SE11 — ABAP Dictionary</h1>
          <p class="view-subtitle">Maintain Domains, Data Elements, Structures, Table Types, Transparent Tables, Search Helps &amp; Lock Objects</p>
        </div>
        <div class="toolbar">
          <button type="button" class="btn btn-primary" id="se11-create">+ Create ${activeTab}</button>
          ${activeTab === 'ENQU' ? `<button type="button" class="btn" id="se11-sm12">Live Lock Table (SM12)</button>` : ''}
        </div>
      </div>

      <div class="tabs" role="tablist">
        ${DDIC_TABS.map(
          (t) => `<button type="button" role="tab" class="tab-btn ${t.type === activeTab ? 'active' : ''}" data-tab="${t.type}">${t.label} (${t.type})</button>`
        ).join('')}
      </div>

      <div class="split-layout">
        <section class="card" aria-label="Object catalog">
          <div class="card-title">${activeTab} Catalog (${objects.length})</div>
          <div class="obj-list">
            ${
              objects.length === 0
                ? `<div class="view-subtitle">No ${activeTab} objects yet. Click Create.</div>`
                : objects
                    .map(
                      (o) => `
                <button type="button" class="obj-item ${o.objName === selectedName ? 'selected' : ''}" data-select="${escapeHtml(o.objName)}">
                  <div style="min-width:0">
                    <div class="obj-item-name">${escapeHtml(o.objName)}</div>
                    <div class="obj-item-desc">${escapeHtml(o.description || '')}</div>
                  </div>
                  <span class="pill pill-${o.status.toLowerCase()}">${o.status}</span>
                </button>`
                    )
                    .join('')
            }
          </div>
        </section>

        <section>
          ${obj ? renderEditor(obj, def, currentDetail, escapeHtml) : `<div class="card">Select or create an object.</div>`}
          ${
            messages.length > 0
              ? `<div class="card"><div class="card-title">Validation / Activation Messages</div>
                 <div class="msg-list">${messages
                   .map(
                     (m) =>
                       `<div class="msg-item ${m.severity}"><strong>[${m.severity} ${m.code}]</strong> ${escapeHtml(m.message)} ${
                         m.location ? `<span class="mono">(${escapeHtml(m.location)})</span>` : ''
                       }</div>`
                   )
                   .join('')}</div></div>`
              : ''
          }
        </section>
      </div>
    `;

    // Tab switching
    container.querySelectorAll('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeTab = btn.dataset.tab;
        selectedName = null;
        messages = [];
        loadList();
      });
    });

    // Object selection
    container.querySelectorAll('[data-select]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        selectedName = btn.dataset.select;
        messages = [];
        currentDetail = await api.getObject(activeTab, selectedName);
        draw();
      });
    });

    // Create modal
    container.querySelector('#se11-create')?.addEventListener('click', () => {
      const form = document.createElement('form');
      form.innerHTML = `
        <div class="form-grid">
          <div class="field-group">
            <label for="new-obj-name">Object Name (${activeTab})</label>
            <input id="new-obj-name" required placeholder="${activeTab === 'ENQU' ? 'EZ_MY_LOCK' : 'Z_NEW_' + activeTab}" autofocus>
          </div>
          <div class="field-group">
            <label for="new-obj-pkg">Package</label>
            <input id="new-obj-pkg" value="$TMP">
          </div>
        </div>
        <div class="field-group" style="margin-top:10px">
          <label for="new-obj-desc">Short Description</label>
          <input id="new-obj-desc" placeholder="Describe this ${activeTab} object">
        </div>
        <div class="toolbar" style="margin-top:14px; justify-content:flex-end">
          <button type="button" class="btn" id="cancel-create">Cancel</button>
          <button type="submit" class="btn btn-primary">Create</button>
        </div>
      `;
      form.querySelector('#cancel-create').addEventListener('click', closeDialog);
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const objName = form.querySelector('#new-obj-name').value.trim().toUpperCase();
        const packageName = form.querySelector('#new-obj-pkg').value.trim() || '$TMP';
        const description = form.querySelector('#new-obj-desc').value.trim();
        const res = await api.saveDdic({
          objType: activeTab,
          objName,
          packageName,
          description,
          definition: structuredClone(DEFAULT_TEMPLATES[activeTab]),
        });
        if (!res.ok) return toast(res.error || 'Failed to create object', 'err');
        closeDialog();
        selectedName = res.object.objName;
        toast(`Created ${activeTab} ${selectedName} (INACTIVE)`, 'ok');
        await loadList();
      });
      openDialog(`Create New ${activeTab}`, form);
    });

    // SM12 Live Lock Table
    container.querySelector('#se11-sm12')?.addEventListener('click', async () => {
      const res = await api.listLocks();
      const locks = res.locks || [];
      const wrap = document.createElement('div');
      wrap.innerHTML = `
        <div class="table-wrapper" tabindex="0" role="region" aria-label="Active locks">
          <table class="data-table">
            <thead><tr><th>Lock ID</th><th>Object</th><th>Table</th><th>Key</th><th>Mode</th><th>Owner</th><th>Action</th></tr></thead>
            <tbody>
              ${
                locks.length === 0
                  ? `<tr><td colspan="7">No active locks in system.</td></tr>`
                  : locks
                      .map(
                        (l) => `<tr>
                    <td class="mono">${escapeHtml(l.lockId)}</td>
                    <td class="mono">${escapeHtml(l.enquName)}</td>
                    <td class="mono">${escapeHtml(l.tableName)}</td>
                    <td class="mono">${escapeHtml(l.lockKey)}</td>
                    <td><span class="pill pill-type">${escapeHtml(l.lockMode)}</span></td>
                    <td>${escapeHtml(l.owner)}</td>
                    <td><button type="button" class="btn btn-danger btn-sm" data-unlock="${escapeHtml(l.lockId)}">Release</button></td>
                  </tr>`
                      )
                      .join('')
              }
            </tbody>
          </table>
        </div>
      `;
      wrap.querySelectorAll('[data-unlock]').forEach((b) => {
        b.addEventListener('click', async () => {
          await api.dequeue({ lockId: b.dataset.unlock });
          toast('Lock released', 'ok');
          closeDialog();
        });
      });
      openDialog('SM12 — Active Enqueue Locks', wrap);
    });

    if (!obj) return;

    // Editor toolbar actions
    const collectDefinition = () => {
      const jsonArea = container.querySelector('#se11-def-json');
      if (jsonArea) {
        return JSON.parse(jsonArea.value);
      }
      return def;
    };

    container.querySelector('#se11-save')?.addEventListener('click', async () => {
      try {
        const nextDef = collectDefinition();
        const desc = container.querySelector('#se11-desc').value;
        const pkg = container.querySelector('#se11-pkg').value;
        const res = await api.saveDdic({
          objType: activeTab,
          objName: obj.objName,
          packageName: pkg,
          description: desc,
          definition: nextDef,
        });
        if (!res.ok) return toast(res.error || 'Save failed', 'err');
        toast(`Saved ${activeTab} ${obj.objName}`, 'ok');
        await loadList();
      } catch (err) {
        toast(`Invalid JSON definition: ${err.message}`, 'err');
      }
    });

    container.querySelector('#se11-check')?.addEventListener('click', async () => {
      try {
        const nextDef = collectDefinition();
        const res = await api.validateDdic({ objType: activeTab, objName: obj.objName, definition: nextDef });
        messages = res.messages || [];
        if (res.ok && messages.length === 0) {
          messages = [{ severity: 'INFO', code: 'CHK200', message: 'Syntax and dependency check passed with no errors.' }];
        }
        draw();
      } catch (err) {
        toast(`Check error: ${err.message}`, 'err');
      }
    });

    container.querySelector('#se11-activate')?.addEventListener('click', async () => {
      try {
        const nextDef = collectDefinition();
        const desc = container.querySelector('#se11-desc').value;
        const pkg = container.querySelector('#se11-pkg').value;
        const saved = await api.saveDdic({
          objType: activeTab,
          objName: obj.objName,
          packageName: pkg,
          description: desc,
          definition: nextDef,
        });
        if (!saved.ok) return toast(saved.error || 'Save failed', 'err');
        const res = await api.activateDdic(activeTab, obj.objName);
        messages = res.messages || [];
        if (res.ok) {
          toast(`Activated ${activeTab} ${obj.objName}`, 'ok');
        } else {
          toast(`Activation failed for ${obj.objName} — see messages below`, 'err');
        }
        await loadList();
      } catch (err) {
        toast(`Activation error: ${err.message}`, 'err');
      }
    });

    container.querySelector('#se11-delete')?.addEventListener('click', async () => {
      const res = await api.deleteDdic(activeTab, obj.objName);
      if (!res.ok) {
        messages = [{ severity: 'ERROR', code: 'DEL409', message: res.error || 'Delete blocked by dependencies' }];
        toast(res.error || 'Delete blocked', 'err');
        draw();
        return;
      }
      toast(`Deleted ${activeTab} ${obj.objName}`, 'ok');
      selectedName = null;
      messages = [];
      await loadList();
    });

    container.querySelector('#se11-open-se16')?.addEventListener('click', () => {
      navigate('se16', { objectName: obj.objName });
    });

    container.querySelector('#se11-open-deps')?.addEventListener('click', () => {
      navigate('deps', { type: activeTab, name: obj.objName });
    });

    // Live Search Help Test
    container.querySelector('#se11-test-shlp')?.addEventListener('click', async () => {
      const res = await api.runSearchHelp(obj.objName, {});
      if (!res.ok) return toast(res.error || 'Search help execution failed', 'err');
      const cols = (res.parameters || []).map((p) => p.field);
      const html = `
        <p class="view-subtitle">Selection Method: <strong class="mono">${escapeHtml(res.selectionMethod)}</strong> (${res.rows.length} hits)</p>
        <div class="table-wrapper" tabindex="0" role="region" aria-label="Search help results">
          <table class="data-table">
            <thead><tr>${cols.map((c) => `<th>${escapeHtml(c)}</th>`).join('')}</tr></thead>
            <tbody>
              ${res.rows.map((r) => `<tr>${cols.map((c) => `<td class="mono">${escapeHtml(r[c] ?? '')}</td>`).join('')}</tr>`).join('')}
            </tbody>
          </table>
        </div>
      `;
      openDialog(`F4 Search Help Preview — ${obj.objName}`, html);
    });

    // Live Enqueue test for Lock Object
    container.querySelector('#se11-test-enqu')?.addEventListener('click', async () => {
      const keyField = (def.lockParameters || ['KEY'])[0];
      const form = document.createElement('form');
      form.innerHTML = `
        <div class="form-grid">
          <div class="field-group"><label>${escapeHtml(keyField)} Value (blank for *)</label><input id="lck-val" autofocus></div>
          <div class="field-group"><label>Owner</label><input id="lck-owner" value="USER_B"></div>
          <div class="field-group"><label>Mode</label>
            <select id="lck-mode"><option value="E">E (Exclusive)</option><option value="S">S (Shared)</option><option value="X">X (Exclusive Non-Cumul.)</option></select>
          </div>
        </div>
        <div class="toolbar" style="margin-top:12px; justify-content:flex-end">
          <button type="submit" class="btn btn-primary">Acquire Lock</button>
        </div>
      `;
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const val = form.querySelector('#lck-val').value.trim();
        const owner = form.querySelector('#lck-owner').value.trim() || 'USER_B';
        const mode = form.querySelector('#lck-mode').value;
        const keyValues = val ? { [keyField]: val } : {};
        const res = await api.enqueue({ enquName: obj.objName, keyValues, mode, owner });
        if (res.ok) {
          toast(`Lock acquired (${res.lock.lockId})`, 'ok');
          closeDialog();
        } else {
          toast(res.error || 'Lock conflict', 'err');
        }
      });
      openDialog(`Test Enqueue — ${obj.objName}`, form);
    });
  }

  await loadList();
}

function renderEditor(obj, def, detail, escapeHtml) {
  const resolvedFields = detail?.resolvedFields || [];
  const deps = detail?.dependencies || [];
  const whereUsed = detail?.whereUsed || [];

  return `
    <div class="card">
      <div class="card-title">
        <span>
          <span class="pill pill-type">${obj.objType}</span>
          <span class="mono" style="margin-left:6px">${escapeHtml(obj.objName)}</span>
          <span class="pill pill-${obj.status.toLowerCase()}" style="margin-left:6px">${obj.status}</span>
          <span class="view-subtitle" style="margin-left:8px">v${obj.version}</span>
        </span>
        <div class="toolbar">
          <button type="button" class="btn btn-sm" id="se11-check">Check</button>
          <button type="button" class="btn btn-sm" id="se11-save">Save</button>
          <button type="button" class="btn btn-ok btn-sm" id="se11-activate">Activate</button>
          ${obj.objType === 'TABL' && obj.status === 'ACTIVE' ? `<button type="button" class="btn btn-primary btn-sm" id="se11-open-se16">Contents (SE16)</button>` : ''}
          ${obj.objType === 'SHLP' && obj.status === 'ACTIVE' ? `<button type="button" class="btn btn-primary btn-sm" id="se11-test-shlp">Test F4 Help</button>` : ''}
          ${obj.objType === 'ENQU' && obj.status === 'ACTIVE' ? `<button type="button" class="btn btn-primary btn-sm" id="se11-test-enqu">Test Enqueue</button>` : ''}
          <button type="button" class="btn btn-sm" id="se11-open-deps">Where-Used (${whereUsed.length})</button>
          <button type="button" class="btn btn-danger btn-sm" id="se11-delete">Delete</button>
        </div>
      </div>

      <div class="form-grid" style="margin-bottom:12px">
        <div class="field-group">
          <label for="se11-desc">Short Description</label>
          <input id="se11-desc" value="${escapeHtml(obj.description || '')}">
        </div>
        <div class="field-group">
          <label for="se11-pkg">Package</label>
          <input id="se11-pkg" value="${escapeHtml(obj.packageName || '$TMP')}">
        </div>
      </div>

      ${
        (obj.objType === 'TABL' || obj.objType === 'STRU') && resolvedFields.length > 0
          ? `
        <div class="card-title" style="margin-top:8px">Resolved Fields &amp; Metadata</div>
        <div class="table-wrapper" tabindex="0" role="region" aria-label="Resolved fields" style="margin-bottom:12px">
          <table class="data-table">
            <thead>
              <tr>
                <th>Field</th><th>Key</th><th>Data Element</th><th>Domain</th><th>Type(Len,Dec)</th><th>Heading Label</th><th>F4 / Value Range</th>
              </tr>
            </thead>
            <tbody>
              ${resolvedFields
                .map(
                  (f) => `<tr>
                <td class="mono"><strong>${escapeHtml(f.name)}</strong>${f.includedFrom ? ` <span class="pill pill-type">inc:${escapeHtml(f.includedFrom)}</span>` : ''}</td>
                <td>${f.isKey ? '🔑' : ''}</td>
                <td class="mono">${escapeHtml(f.dataElement || '—')}</td>
                <td class="mono">${escapeHtml(f.domain || '—')}</td>
                <td class="mono">${escapeHtml(f.dataType)}(${f.length}${f.decimals ? ',' + f.decimals : ''})</td>
                <td>${escapeHtml(f.labels?.heading || f.description || '')}</td>
                <td class="mono">${escapeHtml(
                  [
                    f.searchHelp ? `SHLP:${f.searchHelp}` : '',
                    f.valueRange?.fixedValues?.length ? `Fixed:${f.valueRange.fixedValues.map((v) => v.value).join(',')}` : '',
                    f.valueRange?.intervals?.length ? `Int:${f.valueRange.intervals.map((i) => `${i.low}..${i.high}`).join(',')}` : '',
                  ]
                    .filter(Boolean)
                    .join(' | ') || '—'
                )}</td>
              </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>`
          : ''
      }

      ${
        obj.objType === 'TABL' && (def.foreignKeys || []).length > 0
          ? `<div class="card-title">Foreign Key Relationships</div>
             <div class="msg-list" style="margin-bottom:12px">
               ${def.foreignKeys
                 .map(
                   (fk) =>
                     `<div class="msg-item"><strong>${escapeHtml(fk.field)}</strong> → Check Table <strong class="mono">${escapeHtml(fk.checkTable)}</strong> (${escapeHtml(fk.cardinality)}) | Mappings: <span class="mono">${fk.mappings
                       .map((m) => `${m.field}=${m.checkField}`)
                       .join(', ')}</span></div>`
                 )
                 .join('')}
             </div>`
          : ''
      }

      ${
        obj.objType === 'TABL' && def.technicalSettings
          ? `<div class="card-title">Technical Settings</div>
             <div class="toolbar" style="margin-bottom:12px">
               <span class="pill pill-type">Data Class: ${escapeHtml(def.technicalSettings.dataClass)}</span>
               <span class="pill pill-type">Size Cat: ${escapeHtml(def.technicalSettings.sizeCategory)}</span>
               <span class="pill pill-type">Buffering: ${escapeHtml(def.technicalSettings.buffering)}</span>
               <span class="pill pill-type">Logging: ${def.technicalSettings.logging ? 'ON' : 'OFF'}</span>
             </div>`
          : ''
      }

      <div class="field-group">
        <label for="se11-def-json">Object Definition (JSON — edit fields, keys, foreign keys, value ranges, labels, technical settings, then Save &amp; Activate)</label>
        <textarea id="se11-def-json" class="code-editor" rows="13">${escapeHtml(JSON.stringify(def, null, 2))}</textarea>
      </div>

      ${
        obj.compiledSql
          ? `<div style="margin-top:12px">
               <div class="card-title">Generated Physical SQLite DDL</div>
               <pre class="code-block">${escapeHtml(obj.compiledSql)}</pre>
             </div>`
          : ''
      }

      <div class="split-2" style="margin-top:12px">
        <div>
          <div class="card-title">Dependencies (${deps.length})</div>
          <div class="msg-list">
            ${
              deps.length === 0
                ? `<span class="view-subtitle">No outgoing dependencies.</span>`
                : deps.map((d) => `<div class="msg-item"><span class="mono">${d.objType}:${d.objName}</span> (${d.relation})</div>`).join('')
            }
          </div>
        </div>
        <div>
          <div class="card-title">Where-Used (${whereUsed.length})</div>
          <div class="msg-list">
            ${
              whereUsed.length === 0
                ? `<span class="view-subtitle">Not referenced by other objects.</span>`
                : whereUsed.map((d) => `<div class="msg-item"><span class="mono">${d.objType}:${d.objName}</span> (${d.relation})</div>`).join('')
            }
          </div>
        </div>
      </div>
    </div>
  `;
}
