import { api } from '../api.js';

export async function renderCdsEditor(container, params, utils) {
  const { navigate, openDialog, closeDialog, toast, escapeHtml } = utils;

  let activeType = params.type || 'DDLS';
  let objects = [];
  let selectedName = params.name || null;
  let currentDetail = null;
  let messages = [];
  let previewData = null;

  async function loadList() {
    const [ddls, ddlx] = await Promise.all([api.listObjects({ type: 'DDLS' }), api.listObjects({ type: 'DDLX' })]);
    objects = [...(ddls.objects || []), ...(ddlx.objects || [])];
    if (!selectedName || !objects.some((o) => o.objName === selectedName)) {
      selectedName = objects[0]?.objName || null;
      activeType = objects[0]?.objType || 'DDLS';
    } else {
      const found = objects.find((o) => o.objName === selectedName);
      if (found) activeType = found.objType;
    }
    currentDetail = selectedName ? await api.getObject(activeType, selectedName) : null;
    previewData = null;
    draw();
  }

  function draw() {
    const obj = currentDetail?.object || null;
    const source = obj?.definition?.source || '';
    const metadata = currentDetail?.metadata || null;

    container.innerHTML = `
      <div class="view-header">
        <div>
          <h1 class="view-title">CDS Source Editor (DDLS &amp; DDLX)</h1>
          <p class="view-subtitle">Develop CDS View Entities, Projection Views, Associations, Compositions, Parameters, Aggregations &amp; Metadata Extensions</p>
        </div>
        <div class="toolbar">
          <button type="button" class="btn btn-primary" id="cds-new-ddls">+ New CDS View (DDLS)</button>
          <button type="button" class="btn" id="cds-new-ddlx">+ New Metadata Ext (DDLX)</button>
        </div>
      </div>

      <div class="split-layout">
        <section class="card">
          <div class="card-title">CDS Repository (${objects.length})</div>
          <div class="obj-list">
            ${objects
              .map(
                (o) => `
              <button type="button" class="obj-item ${o.objName === selectedName ? 'selected' : ''}" data-select="${escapeHtml(o.objName)}" data-type="${o.objType}">
                <div style="min-width:0">
                  <div class="obj-item-name"><span class="pill pill-type" style="margin-right:4px">${o.objType}</span>${escapeHtml(o.objName)}</div>
                  <div class="obj-item-desc">${escapeHtml(o.description || '')}</div>
                </div>
                <span class="pill pill-${o.status.toLowerCase()}">${o.status}</span>
              </button>`
              )
              .join('')}
          </div>
        </section>

        <section>
          ${
            obj
              ? `<div class="card">
                  <div class="card-title">
                    <span>
                      <span class="pill pill-type">${obj.objType}</span>
                      <strong class="mono" style="margin-left:6px">${escapeHtml(obj.objName)}</strong>
                      <span class="pill pill-${obj.status.toLowerCase()}" style="margin-left:6px">${obj.status}</span>
                    </span>
                    <div class="toolbar">
                      <button type="button" class="btn btn-sm" id="cds-check">Syntax Check</button>
                      <button type="button" class="btn btn-sm" id="cds-save">Save</button>
                      <button type="button" class="btn btn-ok btn-sm" id="cds-activate">Activate</button>
                      ${obj.objType === 'DDLS' && obj.status === 'ACTIVE' ? `<button type="button" class="btn btn-primary btn-sm" id="cds-preview">Data Preview</button>` : ''}
                      <button type="button" class="btn btn-sm" id="cds-deps">Dependencies</button>
                      <button type="button" class="btn btn-danger btn-sm" id="cds-delete">Delete</button>
                    </div>
                  </div>

                  <div class="field-group" style="margin-bottom:10px">
                    <label for="cds-desc">Description</label>
                    <input id="cds-desc" value="${escapeHtml(obj.description || '')}">
                  </div>

                  <div class="field-group">
                    <label for="cds-source">CDS Source Code</label>
                    <textarea id="cds-source" class="code-editor" rows="16">${escapeHtml(source)}</textarea>
                  </div>

                  ${
                    obj.compiledSql
                      ? `<div style="margin-top:12px">
                           <div class="card-title">Compiled SQLite View / Query</div>
                           <pre class="code-block">${escapeHtml(obj.compiledSql)}</pre>
                         </div>`
                      : ''
                  }

                  ${
                    metadata
                      ? `<div style="margin-top:12px">
                           <div class="card-title">Effective Annotations ${metadata.extensions.length ? `(Merged DDLX: ${metadata.extensions.join(', ')})` : ''}</div>
                           <pre class="code-block">${escapeHtml(JSON.stringify(metadata, null, 2))}</pre>
                         </div>`
                      : ''
                  }
                </div>`
              : `<div class="card">Select or create a CDS object.</div>`
          }

          ${
            messages.length > 0
              ? `<div class="card"><div class="card-title">Syntax &amp; Activation Messages</div>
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

          ${
            previewData
              ? `<div class="card">
                   <div class="card-title">CDS Data Preview — ${escapeHtml(previewData.objName)} (${previewData.totalCount} rows)</div>
                   <div class="table-wrapper" tabindex="0" role="region" aria-label="CDS preview">
                     <table class="data-table">
                       <thead><tr>${previewData.fields.map((f) => `<th>${escapeHtml(f.name)}</th>`).join('')}</tr></thead>
                       <tbody>
                         ${previewData.rows
                           .map((r) => `<tr>${previewData.fields.map((f) => `<td class="mono">${escapeHtml(r[f.name] ?? '')}</td>`).join('')}</tr>`)
                           .join('')}
                       </tbody>
                     </table>
                   </div>
                 </div>`
              : ''
          }
        </section>
      </div>
    `;

    container.querySelectorAll('[data-select]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        selectedName = btn.dataset.select;
        activeType = btn.dataset.type;
        messages = [];
        previewData = null;
        currentDetail = await api.getObject(activeType, selectedName);
        draw();
      });
    });

    const openNewModal = (kind) => {
      const form = document.createElement('form');
      form.innerHTML = `
        <div class="form-grid">
          <div class="field-group"><label>Object Name (${kind})</label><input id="new-cds-name" required placeholder="${kind === 'DDLS' ? 'ZI_NEW_VIEW' : 'ZME_NEW_EXT'}" autofocus></div>
          <div class="field-group"><label>Description</label><input id="new-cds-desc" placeholder="Short description"></div>
        </div>
        <div class="toolbar" style="margin-top:12px; justify-content:flex-end">
          <button type="button" class="btn" id="cds-cancel">Cancel</button>
          <button type="submit" class="btn btn-primary">Create</button>
        </div>
      `;
      form.querySelector('#cds-cancel').addEventListener('click', closeDialog);
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const objName = form.querySelector('#new-cds-name').value.trim().toUpperCase();
        const description = form.querySelector('#new-cds-desc').value.trim();
        const template =
          kind === 'DDLS'
            ? `@AccessControl.authorizationCheck: #NOT_REQUIRED\n@EndUserText.label: '${description || objName}'\ndefine view entity ${objName}\n  as select from ZDEMO_CUSTOMER as Cust\n{\n  key Cust.KUNNR as CustomerId,\n  Cust.NAME1 as CustomerName,\n  Cust.COUNTRY as Country\n}`
            : `@Metadata.layer: #CORE\nannotate view ZC_SALES_ORDER with\n{\n  @UI.lineItem: [{ position: 15, label: 'Order' }]\n  OrderId;\n}`;
        const res = await api.saveCds({ objType: kind, objName, description, source: template });
        if (!res.ok) return toast(res.error || 'Create failed', 'err');
        closeDialog();
        selectedName = res.object.objName;
        activeType = kind;
        toast(`Created ${kind} ${selectedName}`, 'ok');
        await loadList();
      });
      openDialog(`Create New ${kind}`, form);
    };

    container.querySelector('#cds-new-ddls')?.addEventListener('click', () => openNewModal('DDLS'));
    container.querySelector('#cds-new-ddlx')?.addEventListener('click', () => openNewModal('DDLX'));

    if (!obj) return;

    container.querySelector('#cds-save')?.addEventListener('click', async () => {
      const res = await api.saveCds({
        objType: obj.objType,
        objName: obj.objName,
        description: container.querySelector('#cds-desc').value,
        source: container.querySelector('#cds-source').value,
      });
      if (!res.ok) return toast(res.error || 'Save failed', 'err');
      toast(`Saved ${obj.objName}`, 'ok');
      await loadList();
    });

    container.querySelector('#cds-check')?.addEventListener('click', async () => {
      const res = await api.validateCds({
        objType: obj.objType,
        objName: obj.objName,
        source: container.querySelector('#cds-source').value,
      });
      messages = res.messages?.length
        ? res.messages
        : [{ severity: 'INFO', code: 'CDS200', message: 'CDS syntax and semantic validation passed.' }];
      draw();
    });

    container.querySelector('#cds-activate')?.addEventListener('click', async () => {
      await api.saveCds({
        objType: obj.objType,
        objName: obj.objName,
        description: container.querySelector('#cds-desc').value,
        source: container.querySelector('#cds-source').value,
      });
      const res = await api.activateCds(obj.objType, obj.objName);
      messages = res.messages || [];
      toast(res.ok ? `Activated ${obj.objName}` : `Activation failed for ${obj.objName}`, res.ok ? 'ok' : 'err');
      await loadList();
    });

    container.querySelector('#cds-preview')?.addEventListener('click', async () => {
      const paramsDef = obj.activeDefinition?.ast?.parameters || [];
      if (paramsDef.length === 0) {
        const res = await api.browseData(obj.objName, {});
        if (!res.ok) return toast(res.error || 'Preview failed', 'err');
        previewData = res;
        draw();
        return;
      }
      const form = document.createElement('form');
      form.innerHTML = `
        <div class="form-grid">
          ${paramsDef.map((p) => `<div class="field-group"><label class="mono">${escapeHtml(p.name)}</label><input name="${escapeHtml(p.name)}" value="USD" required></div>`).join('')}
        </div>
        <div class="toolbar" style="margin-top:12px; justify-content:flex-end">
          <button type="submit" class="btn btn-primary">Run Preview</button>
        </div>
      `;
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const pv = {};
        for (const p of paramsDef) pv[p.name] = form.elements.namedItem(p.name).value;
        const res = await api.browseData(obj.objName, { parameters: pv });
        closeDialog();
        if (!res.ok) return toast(res.error || 'Preview failed', 'err');
        previewData = res;
        draw();
      });
      openDialog(`CDS Parameters — ${obj.objName}`, form);
    });

    container.querySelector('#cds-deps')?.addEventListener('click', () => {
      navigate('deps', { type: obj.objType, name: obj.objName });
    });

    container.querySelector('#cds-delete')?.addEventListener('click', async () => {
      const res = await api.deleteCds(obj.objType, obj.objName);
      if (!res.ok) {
        toast(res.error || 'Delete blocked', 'err');
        messages = [{ severity: 'ERROR', code: 'DEL409', message: res.error }];
        draw();
        return;
      }
      toast(`Deleted ${obj.objName}`, 'ok');
      selectedName = null;
      await loadList();
    });
  }

  await loadList();
}
