import { api } from '../api.js';

export async function renderCompatMatrix(container, _params, utils) {
  const { escapeHtml } = utils;
  const res = await api.getCompatibilityMatrix();
  const md = res.markdown || 'COMPATIBILITY_MATRIX.md not found.';

  // Lightweight markdown table + heading renderer
  const lines = md.split(/\r?\n/);
  let html = '';
  let inTable = false;
  let tableHeaderDone = false;

  const closeTable = () => {
    if (inTable) {
      html += '</tbody></table></div>';
      inTable = false;
      tableHeaderDone = false;
    }
  };

  for (const line of lines) {
    if (line.startsWith('# ')) {
      closeTable();
      html += `<h2 style="margin:0 0 8px">${escapeHtml(line.slice(2))}</h2>`;
    } else if (line.startsWith('## ')) {
      closeTable();
      html += `<h3 style="margin:18px 0 8px">${escapeHtml(line.slice(3))}</h3>`;
    } else if (line.trim().startsWith('|') && line.trim().endsWith('|')) {
      const cells = line.trim().slice(1, -1).split('|').map((c) => c.trim());
      if (cells.every((c) => /^[-:]+$/.test(c))) {
        tableHeaderDone = true;
        continue;
      }
      if (!inTable) {
        inTable = true;
        tableHeaderDone = false;
        html += `<div class="table-wrapper" tabindex="0" role="region" aria-label="Compatibility section" style="margin-bottom:12px"><table class="data-table"><thead><tr>${cells
          .map((c) => `<th>${escapeHtml(c)}</th>`)
          .join('')}</tr></thead><tbody>`;
      } else if (tableHeaderDone) {
        html += `<tr>${cells
          .map((c) => {
            if (c === 'Implemented') return `<td><span class="pill pill-active">Implemented</span></td>`;
            if (c === 'Partially Implemented') return `<td><span class="pill pill-modified">Partially Implemented</span></td>`;
            if (c === 'Unsupported') return `<td><span class="pill pill-error">Unsupported</span></td>`;
            return `<td>${escapeHtml(c)}</td>`;
          })
          .join('')}</tr>`;
      }
    } else if (line.trim()) {
      closeTable();
      html += `<p style="margin:6px 0; color:var(--muted)">${escapeHtml(line)}</p>`;
    }
  }
  closeTable();

  container.innerHTML = `
    <div class="view-header">
      <div>
        <h1 class="view-title">SAP Compatibility Matrix</h1>
        <p class="view-subtitle">Live view of COMPATIBILITY_MATRIX.md documenting implemented, partially implemented, and unsupported SAP concepts</p>
      </div>
    </div>
    <div class="card">${html}</div>
  `;
}
