import { api } from '../api.js';

export async function renderAbapDebugger(container, params, utils) {
  const { navigate, openDialog, closeDialog, toast, escapeHtml } = utils;

  let programs = [];
  let selectedName = params.name || null;
  let currentDetail = null;
  let breakpoints = new Set([9, 13]);
  let debugState = null;
  let messages = [];

  async function loadList() {
    const res = await api.listObjects({ type: 'PROG' });
    programs = res.objects || [];
    if (!selectedName || !programs.some((p) => p.objName === selectedName)) {
      selectedName = programs[0]?.objName || null;
    }
    currentDetail = selectedName ? await api.getObject('PROG', selectedName) : null;
    debugState = null;
    draw();
  }

  function draw() {
    const obj = currentDetail?.object || null;
    const source = obj?.definition?.source || '';
    const lines = source.split(/\r?\n/);

    container.innerHTML = `
      <div class="view-header">
        <div>
          <h1 class="view-title">SE38 — ABAP Editor, Open SQL &amp; Step Debugger</h1>
          <p class="view-subtitle">Write ABAP using DDIC types, Open SQL on Transparent Tables &amp; CDS Views, Lock Objects, and inspect live execution step-by-step</p>
        </div>
        <div class="toolbar">
          <button type="button" class="btn btn-primary" id="abap-new">+ New Program</button>
        </div>
      </div>

      <div class="split-layout">
        <section class="card">
          <div class="card-title">ABAP Programs (${programs.length})</div>
          <div class="obj-list">
            ${programs
              .map(
                (p) => `
              <button type="button" class="obj-item ${p.objName === selectedName ? 'selected' : ''}" data-select="${escapeHtml(p.objName)}">
                <div style="min-width:0">
                  <div class="obj-item-name">${escapeHtml(p.objName)}</div>
                  <div class="obj-item-desc">${escapeHtml(p.description || '')}</div>
                </div>
                <span class="pill pill-${p.status.toLowerCase()}">${p.status}</span>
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
                      <span class="pill pill-type">PROG</span>
                      <strong class="mono" style="margin-left:6px">${escapeHtml(obj.objName)}</strong>
                      <span class="pill pill-${obj.status.toLowerCase()}" style="margin-left:6px">${obj.status}</span>
                    </span>
                    <div class="toolbar">
                      <button type="button" class="btn btn-sm" id="abap-save">Save</button>
                      <button type="button" class="btn btn-ok btn-sm" id="abap-activate">Activate</button>
                      <button type="button" class="btn btn-primary btn-sm" id="abap-run">Run (F8)</button>
                      <button type="button" class="btn btn-sm" id="abap-debug-start">🐞 Start Debugger</button>
                      <button type="button" class="btn btn-sm" id="abap-deps">Dependencies</button>
                    </div>
                  </div>

                  ${
                    debugState
                      ? `<div class="toolbar" style="margin-bottom:10px; padding:8px; background:var(--surface-2); border-radius:6px">
                           <span class="pill pill-${debugState.status === 'PAUSED' ? 'modified' : debugState.status === 'ERROR' ? 'error' : 'active'}">Debugger: ${debugState.status}</span>
                           <span class="mono" style="font-size:12px">Line: ${debugState.currentLine ?? 'END'} | sy-subrc=${debugState.sy.SUBRC} | sy-dbcnt=${debugState.sy.DBCNT} | sy-tabix=${debugState.sy.TABIX}</span>
                           <button type="button" class="btn btn-primary btn-sm" id="dbg-step" ${debugState.status !== 'PAUSED' ? 'disabled' : ''}>Step (F5)</button>
                           <button type="button" class="btn btn-ok btn-sm" id="dbg-continue" ${debugState.status !== 'PAUSED' ? 'disabled' : ''}>Continue (F8)</button>
                           <button type="button" class="btn btn-danger btn-sm" id="dbg-stop">Exit Debugger</button>
                         </div>
                         <div class="dbg-lines">
                           ${lines
                             .map((ln, idx) => {
                               const lnNo = idx + 1;
                               const isCurr = debugState.currentLine === lnNo;
                               const hasBp = breakpoints.has(lnNo);
                               return `<div class="dbg-line ${isCurr ? 'current' : ''}">
                                 <span class="dbg-gutter" data-bp="${lnNo}" title="Toggle breakpoint">
                                   <span class="bp-dot ${hasBp ? 'active' : ''}"></span>${lnNo}
                                 </span>
                                 <span style="white-space:pre">${escapeHtml(ln || ' ')}</span>
                               </div>`;
                             })
                             .join('')}
                         </div>`
                      : `<div class="field-group">
                           <label for="abap-source">ABAP Source Code (click "Start Debugger" to set breakpoints &amp; step through)</label>
                           <textarea id="abap-source" class="code-editor" rows="16">${escapeHtml(source)}</textarea>
                         </div>`
                  }
                </div>`
              : `<div class="card">Select or create an ABAP program.</div>`
          }

          ${
            messages.length > 0
              ? `<div class="card"><div class="card-title">Activation Messages</div>
                 <div class="msg-list">${messages
                   .map((m) => `<div class="msg-item ${m.severity}"><strong>[${m.severity} ${m.code}]</strong> ${escapeHtml(m.message)}</div>`)
                   .join('')}</div></div>`
              : ''
          }

          ${
            debugState
              ? `<div class="split-2">
                  <div class="card">
                    <div class="card-title">Program Output (WRITE)</div>
                    ${debugState.error ? `<div class="msg-item ERROR" style="margin-bottom:8px">${escapeHtml(debugState.error)}</div>` : ''}
                    <pre class="code-block">${escapeHtml((debugState.output || []).join('\n') || '(no output yet)')}</pre>
                  </div>
                  <div class="card">
                    <div class="card-title">Variables &amp; DDIC Structures (${debugState.variables.length})</div>
                    <div class="table-wrapper" tabindex="0" role="region" aria-label="Debugger variables">
                      <table class="data-table">
                        <thead><tr><th>Variable</th><th>DDIC Type</th><th>Value</th></tr></thead>
                        <tbody>
                          ${debugState.variables
                            .map(
                              (v) => `<tr>
                            <td class="mono"><strong>${escapeHtml(v.name)}</strong></td>
                            <td class="mono">${escapeHtml(v.typeName)}${v.isTable ? ' [ITAB]' : ''}</td>
                            <td class="mono" style="max-width:260px; overflow:auto">${escapeHtml(
                              typeof v.value === 'object' ? JSON.stringify(v.value) : String(v.value)
                            )}</td>
                          </tr>`
                            )
                            .join('')}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
                <div class="card">
                  <div class="card-title">Open SQL Trace (${debugState.sqlTrace.length}) &amp; Active Locks (${debugState.activeLocks.length})</div>
                  <div class="msg-list">
                    ${
                      debugState.sqlTrace.length === 0
                        ? `<span class="view-subtitle">No Open SQL statements executed yet.</span>`
                        : debugState.sqlTrace
                            .map(
                              (t) => `<div class="msg-item INFO">
                            <strong>Line ${t.line} [${t.kind} ${t.source}]</strong> (${t.rowCount} rows, ${t.durationMs}ms)
                            <div class="mono" style="font-size:11.5px; margin-top:3px">${escapeHtml(t.sql)} | params=${escapeHtml(JSON.stringify(t.params))}</div>
                          </div>`
                            )
                            .join('')
                    }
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
        messages = [];
        debugState = null;
        currentDetail = await api.getObject('PROG', selectedName);
        draw();
      });
    });

    container.querySelector('#abap-new')?.addEventListener('click', () => {
      const form = document.createElement('form');
      form.innerHTML = `
        <div class="form-grid">
          <div class="field-group"><label>Program Name</label><input id="new-prog-name" required placeholder="ZDEMO_NEW_PROG" autofocus></div>
          <div class="field-group"><label>Description</label><input id="new-prog-desc" placeholder="ABAP Report"></div>
        </div>
        <div class="toolbar" style="margin-top:12px; justify-content:flex-end">
          <button type="submit" class="btn btn-primary">Create</button>
        </div>
      `;
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const objName = form.querySelector('#new-prog-name').value.trim().toUpperCase();
        const description = form.querySelector('#new-prog-desc').value.trim();
        const source = `REPORT ${objName}.\n\nDATA lt_cust TYPE TABLE OF ZDEMO_CUSTOMER.\nDATA ls_cust TYPE ZDEMO_CUSTOMER.\n\nSELECT * FROM ZDEMO_CUSTOMER INTO TABLE @lt_cust.\nLOOP AT lt_cust INTO ls_cust.\n  WRITE: ls_cust-KUNNR, ls_cust-NAME1, ls_cust-COUNTRY.\nENDLOOP.`;
        const res = await api.saveAbap({ objName, description, source });
        if (!res.ok) return toast(res.error || 'Create failed', 'err');
        closeDialog();
        selectedName = res.object.objName;
        toast(`Created program ${selectedName}`, 'ok');
        await loadList();
      });
      openDialog('Create New ABAP Program', form);
    });

    if (!obj) return;

    const getSource = () => container.querySelector('#abap-source')?.value ?? source;

    container.querySelector('#abap-save')?.addEventListener('click', async () => {
      const res = await api.saveAbap({ objName: obj.objName, description: obj.description, source: getSource() });
      if (!res.ok) return toast(res.error || 'Save failed', 'err');
      toast(`Saved ${obj.objName}`, 'ok');
      await loadList();
    });

    container.querySelector('#abap-activate')?.addEventListener('click', async () => {
      await api.saveAbap({ objName: obj.objName, description: obj.description, source: getSource() });
      const res = await api.activateAbap(obj.objName);
      messages = res.messages || [];
      toast(res.ok ? `Activated ${obj.objName}` : `Activation failed`, res.ok ? 'ok' : 'err');
      await loadList();
    });

    container.querySelector('#abap-run')?.addEventListener('click', async () => {
      const res = await api.runAbap({ objName: obj.objName, source: getSource() });
      debugState = res.result;
      draw();
    });

    container.querySelector('#abap-debug-start')?.addEventListener('click', async () => {
      const res = await api.debugStart({
        objName: obj.objName,
        source: getSource(),
        breakpoints: Array.from(breakpoints),
      });
      if (!res.ok) return toast(res.error || 'Debugger failed to start', 'err');
      debugState = res.state;
      draw();
    });

    container.querySelectorAll('[data-bp]').forEach((el) => {
      el.addEventListener('click', () => {
        const ln = Number(el.dataset.bp);
        if (breakpoints.has(ln)) breakpoints.delete(ln);
        else breakpoints.add(ln);
        draw();
      });
    });

    container.querySelector('#dbg-step')?.addEventListener('click', async () => {
      const res = await api.debugStep(debugState.sessionId);
      debugState = res.state;
      draw();
    });

    container.querySelector('#dbg-continue')?.addEventListener('click', async () => {
      const res = await api.debugContinue(debugState.sessionId, Array.from(breakpoints));
      debugState = res.state;
      draw();
    });

    container.querySelector('#dbg-stop')?.addEventListener('click', async () => {
      if (debugState?.sessionId) await api.debugStop(debugState.sessionId);
      debugState = null;
      draw();
    });

    container.querySelector('#abap-deps')?.addEventListener('click', () => {
      navigate('deps', { type: 'PROG', name: obj.objName });
    });
  }

  await loadList();
}
