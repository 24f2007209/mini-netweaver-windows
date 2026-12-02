import { api } from '../api.js';

export async function renderSe16(container, params, utils) {
  const { openDialog, closeDialog, toast, escapeHtml } = utils;

  const [tablesRes, cdsRes] = await Promise.all([
    api.listObjects({ type: 'TABL', status: 'ACTIVE' }),
    api.listObjects({ type: 'DDLS', status: 'ACTIVE' }),
  ]);

  const sources = [...(tablesRes.objects || []), ...(cdsRes.objects || [])];
  let selectedObj = params.objectName || sources[0]?.objName || '';
  let currentFilters = {};
  let currentParams = { p_currency: 'USD' };
  let orderBy = '';
  let orderDir = 'ASC';
  let browseResult = null;

  async function loadData() {
    if (!selectedObj) {
      browseResult = null;
      draw();
      return;
    }
    const res = await api.browseData(selectedObj, {
      filters: currentFilters,
      parameters: currentParams,
      orderBy: orderBy || null,
      orderDir,
      limit: 200,
    });
    if (!res.ok) {
      toast(res.error || 'Failed to browse object', 'err');
      browseResult = null;
    } else {
      browseResult = res;
    }
    draw();
  }

  function draw() {
    const isTable = browseResult?.objType === 'TABL';
    const fields = browseResult?.fields || [];
    const rows = browseResult?.rows || [];
    const cdsParams = browseResult?.parameters || [];

    container.innerHTML = `
      <div class="view-header">
        <div>
          <h1 class="view-title">SE16 — Table &amp; CDS Content Browser</h1>
          <p class="view-subtitle">Browse, filter, insert, update, and delete real persisted SQLite records with DDIC validation &amp; F4 Search Help</p>
        </div>
        <div class="toolbar">
          <select id="se16-source" aria-label="Select table or CDS view">
            ${sources
              .map(
                (s) =>
                  `<option value="${escapeHtml(s.objName)}" ${s.objName === selectedObj ? 'selected' : ''}>[${s.objType}] ${escapeHtml(s.objName)} — ${escapeHtml(s.description || '')}</option>`
              )
              .join('')}
          </select>
          <button type="button" class="btn btn-primary" id="se16-exec">Execute (F8)</button>
          ${isTable ? `<button type="button" class="btn btn-ok" id="se16-insert">+ Insert Row</button>` : ''}
        </div>
      </div>

      ${
        cdsParams.length > 0
          ? `<div class="card">
               <div class="card-title">CDS View Parameters</div>
               <div class="form-grid">
                 ${cdsParams
                   .map(
                     (p) => `<div class="field-group">
                     <label class="mono">${escapeHtml(p.name)} (${escapeHtml(p.typeRef?.typeName || '')})</label>
                     <input data-cds-param="${escapeHtml(p.name)}" value="${escapeHtml(currentParams[p.name] ?? '')}">
                   </div>`
                   )
                   .join('')}
               </div>
             </div>`
          : ''
      }

      ${
        fields.length > 0
          ? `<div class="card">
               <div class="card-title">Selection Screen (supports * wildcards)</div>
               <div class="form-grid">
                 ${fields
                   .slice(0, 6)
                   .map(
                     (f) => `<div class="field-group">
                     <label>${escapeHtml(f.labels?.medium || f.name)} <span class="mono">(${escapeHtml(f.name)})</span></label>
                     <div style="display:flex; gap:4px">
                       <input style="flex:1; min-width:0" data-filter="${escapeHtml(f.name)}" value="${escapeHtml(currentFilters[f.name] ?? '')}" placeholder="Filter...">
                       ${f.searchHelp ? `<button type="button" class="btn btn-sm" data-f4="${escapeHtml(f.searchHelp)}" data-target="${escapeHtml(f.name)}" title="F4 Search Help ${escapeHtml(f.searchHelp)}">F4</button>` : ''}
                     </div>
                   </div>`
                   )
                   .join('')}
               </div>
             </div>`
          : ''
      }

      ${
        browseResult
          ? `<div class="card">
               <div class="card-title">
                 <span>
                   <span class="pill pill-type">${browseResult.objType}</span>
                   <strong class="mono">${escapeHtml(browseResult.objName)}</strong>
                   <span class="view-subtitle" style="margin-left:8px">${browseResult.totalCount} total row(s) persisted in SQLite</span>
                 </span>
                 ${browseResult.sqlTable ? `<span class="pill pill-active">Physical Table: ${escapeHtml(browseResult.sqlTable)}</span>` : ''}
               </div>

               <div class="table-wrapper" tabindex="0" role="region" aria-label="Table contents">
                 <table class="data-table">
                   <thead>
                     <tr>
                       ${fields
                         .map(
                           (f) => `<th scope="col" style="cursor:pointer" data-sort="${escapeHtml(f.name)}" title="${escapeHtml(f.documentation || f.name)}">
                           ${f.isKey ? '🔑 ' : ''}${escapeHtml(f.labels?.heading || f.name)}
                           <div class="mono" style="font-size:10px; color:var(--muted)">${escapeHtml(f.name)}${orderBy === f.name ? (orderDir === 'ASC' ? ' ▲' : ' ▼') : ''}</div>
                         </th>`
                         )
                         .join('')}
                       ${isTable ? `<th scope="col">Actions</th>` : ''}
                     </tr>
                   </thead>
                   <tbody>
                     ${
                       rows.length === 0
                         ? `<tr><td colspan="${fields.length + (isTable ? 1 : 0)}">No matching records found.</td></tr>`
                         : rows
                             .map(
                               (r, idx) => `<tr>
                           ${fields.map((f) => `<td class="mono">${escapeHtml(r[f.name] ?? '')}</td>`).join('')}
                           ${
                             isTable
                               ? `<td style="white-space:nowrap">
                                    <button type="button" class="btn btn-sm" data-edit="${idx}">Edit</button>
                                    <button type="button" class="btn btn-danger btn-sm" data-del="${idx}">Del</button>
                                  </td>`
                               : ''
                           }
                         </tr>`
                             )
                             .join('')
                     }
                   </tbody>
                 </table>
               </div>

               <details style="margin-top:10px">
                 <summary style="cursor:pointer; font-size:12px; color:var(--muted)">Executed SQLite Query</summary>
                 <pre class="code-block" style="margin-top:6px">${escapeHtml(browseResult.sql)}</pre>
               </details>
             </div>`
          : `<div class="card">Select an active table or CDS view to browse.</div>`
      }
    `;

    container.querySelector('#se16-source')?.addEventListener('change', (e) => {
      selectedObj = e.target.value;
      currentFilters = {};
      orderBy = '';
      loadData();
    });

    const syncInputsAndRun = () => {
      currentFilters = {};
      container.querySelectorAll('[data-filter]').forEach((inp) => {
        if (inp.value.trim() !== '') currentFilters[inp.dataset.filter] = inp.value.trim();
      });
      container.querySelectorAll('[data-cds-param]').forEach((inp) => {
        currentParams[inp.dataset.cdsParam] = inp.value.trim();
      });
      loadData();
    };

    container.querySelector('#se16-exec')?.addEventListener('click', syncInputsAndRun);

    container.querySelectorAll('[data-sort]').forEach((th) => {
      th.addEventListener('click', () => {
        const col = th.dataset.sort;
        if (orderBy === col) orderDir = orderDir === 'ASC' ? 'DESC' : 'ASC';
        else {
          orderBy = col;
          orderDir = 'ASC';
        }
        loadData();
      });
    });

    // F4 Search Help modal
    container.querySelectorAll('[data-f4]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const shlpName = btn.dataset.f4;
        const targetField = btn.dataset.target;
        const res = await api.runSearchHelp(shlpName, {});
        if (!res.ok) return toast(res.error || 'F4 help failed', 'err');
        const cols = (res.parameters || []).map((p) => p.field);
        const wrap = document.createElement('div');
        wrap.innerHTML = `
          <div class="table-wrapper" tabindex="0" role="region" aria-label="F4 Search Help">
            <table class="data-table">
              <thead><tr>${cols.map((c) => `<th>${escapeHtml(c)}</th>`).join('')}<th>Pick</th></tr></thead>
              <tbody>
                ${res.rows
                  .map(
                    (r, i) => `<tr>
                  ${cols.map((c) => `<td class="mono">${escapeHtml(r[c] ?? '')}</td>`).join('')}
                  <td><button type="button" class="btn btn-primary btn-sm" data-pick="${i}">Select</button></td>
                </tr>`
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        `;
        wrap.querySelectorAll('[data-pick]').forEach((pb) => {
          pb.addEventListener('click', () => {
            const picked = res.rows[Number(pb.dataset.pick)];
            const exportCol = (res.parameters.find((p) => p.isExport) || res.parameters[0]).field;
            const inp = container.querySelector(`[data-filter="${targetField}"]`);
            if (inp) inp.value = picked[exportCol] ?? '';
            closeDialog();
          });
        });
        openDialog(`F4 Search Help — ${shlpName}`, wrap);
      });
    });

    // Insert Row Modal
    container.querySelector('#se16-insert')?.addEventListener('click', () => openRowModal('insert', null));

    // Edit Row Modal
    container.querySelectorAll('[data-edit]').forEach((btn) => {
      btn.addEventListener('click', () => openRowModal('edit', rows[Number(btn.dataset.edit)]));
    });

    // Delete Row
    container.querySelectorAll('[data-del]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const row = rows[Number(btn.dataset.del)];
        const keyValues = {};
        for (const f of fields) if (f.isKey) keyValues[f.name] = row[f.name];
        const res = await api.deleteRow(selectedObj, keyValues);
        if (!res.ok) return toast(res.error || 'Delete failed', 'err');
        toast('Record deleted from SQLite table', 'ok');
        loadData();
      });
    });
  }

  function openRowModal(mode, existingRow) {
    const fields = browseResult.fields;
    const form = document.createElement('form');
    form.innerHTML = `
      <div class="form-grid">
        ${fields
          .map((f) => {
            const val = existingRow ? existingRow[f.name] ?? '' : '';
            const disabled = mode === 'edit' && f.isKey ? 'disabled' : '';
            const fixed = f.valueRange?.fixedValues || [];
            if (fixed.length > 0) {
              return `<div class="field-group">
                <label>${f.isKey ? '🔑 ' : ''}${escapeHtml(f.labels?.medium || f.name)} (${escapeHtml(f.name)})</label>
                <select name="${escapeHtml(f.name)}" ${disabled}>
                  ${fixed.map((fv) => `<option value="${escapeHtml(fv.value)}" ${String(val) === String(fv.value) ? 'selected' : ''}>${escapeHtml(fv.value)} — ${escapeHtml(fv.description)}</option>`).join('')}
                </select>
              </div>`;
            }
            return `<div class="field-group">
              <label>${f.isKey ? '🔑 ' : ''}${escapeHtml(f.labels?.medium || f.name)} (${escapeHtml(f.name)} ${f.dataType}(${f.length}))</label>
              <input name="${escapeHtml(f.name)}" value="${escapeHtml(val)}" ${disabled} ${f.isKey ? 'required' : ''}>
            </div>`;
          })
          .join('')}
      </div>
      <div class="toolbar" style="margin-top:14px; justify-content:flex-end">
        <button type="button" class="btn" id="row-cancel">Cancel</button>
        <button type="submit" class="btn btn-ok">${mode === 'insert' ? 'Insert Record' : 'Save Changes'}</button>
      </div>
    `;
    form.querySelector('#row-cancel').addEventListener('click', closeDialog);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const payload = {};
      for (const f of fields) {
        const el = form.elements.namedItem(f.name);
        if (el) payload[f.name] = el.value;
      }
      let res;
      if (mode === 'insert') {
        res = await api.insertRow(selectedObj, payload);
      } else {
        const keyValues = {};
        for (const f of fields) if (f.isKey) keyValues[f.name] = existingRow[f.name];
        res = await api.updateRow(selectedObj, keyValues, payload);
      }
      if (!res.ok) return toast(res.error || 'Operation failed', 'err');
      closeDialog();
      toast(mode === 'insert' ? 'Record inserted into SQLite' : 'Record updated in SQLite', 'ok');
      loadData();
    });
    openDialog(`${mode === 'insert' ? 'Insert' : 'Edit'} Row — ${selectedObj}`, form);
  }

  await loadData();
}
