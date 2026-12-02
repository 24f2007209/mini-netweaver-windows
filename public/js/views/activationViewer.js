import { api } from '../api.js';

export async function renderActivationViewer(container, params, utils) {
  const { navigate, toast, escapeHtml } = utils;

  let severityFilter = params.severity || '';
  let typeFilter = params.type || '';
  let logs = [];

  async function loadLogs() {
    const res = await api.getActivationLogs({ severity: severityFilter, type: typeFilter });
    logs = res.logs || [];
    draw();
  }

  function draw() {
    const errCount = logs.filter((l) => l.severity === 'ERROR').length;
    const warnCount = logs.filter((l) => l.severity === 'WARNING').length;

    container.innerHTML = `
      <div class="view-header">
        <div>
          <h1 class="view-title">Activation Error &amp; Log Viewer</h1>
          <p class="view-subtitle">Persistent diagnostics from DDIC, CDS, and ABAP activation runs (${errCount} errors, ${warnCount} warnings)</p>
        </div>
        <div class="toolbar">
          <select id="log-severity" aria-label="Filter by severity">
            <option value="">All Severities</option>
            <option value="ERROR" ${severityFilter === 'ERROR' ? 'selected' : ''}>ERROR only</option>
            <option value="WARNING" ${severityFilter === 'WARNING' ? 'selected' : ''}>WARNING only</option>
            <option value="INFO" ${severityFilter === 'INFO' ? 'selected' : ''}>INFO only</option>
          </select>
          <select id="log-type" aria-label="Filter by object type">
            <option value="">All Object Types</option>
            ${['DOMA', 'DTEL', 'STRU', 'TTYP', 'TABL', 'SHLP', 'ENQU', 'DDLS', 'DDLX', 'PROG']
              .map((t) => `<option value="${t}" ${typeFilter === t ? 'selected' : ''}>${t}</option>`)
              .join('')}
          </select>
          <button type="button" class="btn btn-primary" id="log-refresh">Refresh</button>
          <button type="button" class="btn btn-danger" id="log-clear">Clear Logs</button>
        </div>
      </div>

      <div class="card">
        <div class="table-wrapper" tabindex="0" role="region" aria-label="Activation logs">
          <table class="data-table">
            <thead>
              <tr><th>Time</th><th>Severity</th><th>Object</th><th>Code</th><th>Message</th><th>Location</th><th>Action</th></tr>
            </thead>
            <tbody>
              ${
                logs.length === 0
                  ? `<tr><td colspan="7">No activation log entries found.</td></tr>`
                  : logs
                      .map(
                        (l) => `<tr>
                    <td class="mono" style="white-space:nowrap">${escapeHtml(l.createdAt)}</td>
                    <td><span class="pill pill-${l.severity === 'ERROR' ? 'error' : l.severity === 'WARNING' ? 'modified' : 'active'}">${l.severity}</span></td>
                    <td class="mono">${l.objType}:${escapeHtml(l.objName)}</td>
                    <td class="mono">${escapeHtml(l.code)}</td>
                    <td>${escapeHtml(l.message)}</td>
                    <td class="mono">${escapeHtml(l.location || '—')}</td>
                    <td><button type="button" class="btn btn-sm" data-jump-type="${l.objType}" data-jump-name="${escapeHtml(l.objName)}">Open</button></td>
                  </tr>`
                      )
                      .join('')
              }
            </tbody>
          </table>
        </div>
      </div>
    `;

    container.querySelector('#log-severity')?.addEventListener('change', (e) => {
      severityFilter = e.target.value;
      loadLogs();
    });
    container.querySelector('#log-type')?.addEventListener('change', (e) => {
      typeFilter = e.target.value;
      loadLogs();
    });
    container.querySelector('#log-refresh')?.addEventListener('click', loadLogs);
    container.querySelector('#log-clear')?.addEventListener('click', async () => {
      await api.clearActivationLogs();
      toast('Activation logs cleared', 'ok');
      loadLogs();
    });

    container.querySelectorAll('[data-jump-type]').forEach((b) => {
      b.addEventListener('click', () => {
        const t = b.dataset.jumpType;
        const n = b.dataset.jumpName;
        if (t === 'DDLS' || t === 'DDLX') navigate('cds', { type: t, name: n });
        else if (t === 'PROG') navigate('abap', { name: n });
        else navigate('se11', { tab: t, name: n });
      });
    });
  }

  await loadLogs();
}
