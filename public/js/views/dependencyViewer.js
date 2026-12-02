import { api } from '../api.js';

const TYPE_COLORS = {
  DOMA: '#6366f1',
  DTEL: '#8b5cf6',
  STRU: '#0ea5e9',
  TTYP: '#06b6d4',
  TABL: '#10b981',
  SHLP: '#f59e0b',
  ENQU: '#ef4444',
  DDLS: '#3b82f6',
  DDLX: '#ec4899',
  PROG: '#f97316',
};

const TYPE_ORDER = ['DOMA', 'DTEL', 'STRU', 'TTYP', 'SHLP', 'TABL', 'ENQU', 'DDLS', 'DDLX', 'PROG'];

export async function renderDependencyViewer(container, params, utils) {
  const { navigate, escapeHtml } = utils;
  const allRes = await api.listObjects();
  const allObjects = allRes.objects || [];

  let focusKey = params.type && params.name ? `${params.type}:${params.name}` : '';
  let graph = null;

  async function loadGraph() {
    const [t, n] = focusKey ? focusKey.split(':') : ['', ''];
    const res = await api.getDependencyGraph(t, n);
    graph = res.graph || { nodes: [], edges: [] };
    draw();
  }

  function draw() {
    const nodes = graph?.nodes || [];
    const edges = graph?.edges || [];

    // Layered layout by SAP object type tier
    const tiers = new Map();
    for (const node of nodes) {
      const tier = TYPE_ORDER.indexOf(node.objType);
      const col = tier === -1 ? 0 : tier;
      if (!tiers.has(col)) tiers.set(col, []);
      tiers.get(col).push(node);
    }

    const sortedTiers = Array.from(tiers.keys()).sort((a, b) => a - b);
    const pos = new Map();
    const colWidth = 195;
    const rowHeight = 56;
    let maxRows = 1;

    sortedTiers.forEach((tierKey, colIdx) => {
      const list = tiers.get(tierKey);
      maxRows = Math.max(maxRows, list.length);
      list.forEach((node, rowIdx) => {
        pos.set(node.id, { x: 24 + colIdx * colWidth, y: 26 + rowIdx * rowHeight, node });
      });
    });

    const svgW = Math.max(680, sortedTiers.length * colWidth + 60);
    const svgH = Math.max(320, maxRows * rowHeight + 60);

    container.innerHTML = `
      <div class="view-header">
        <div>
          <h1 class="view-title">Object Dependency &amp; Where-Used Viewer</h1>
          <p class="view-subtitle">Inspect directed references, foreign keys, structure includes, CDS associations/compositions, and ABAP usages</p>
        </div>
        <div class="toolbar">
          <select id="dep-focus" aria-label="Focus object">
            <option value="">All Repository Objects (${allObjects.length})</option>
            ${allObjects
              .map((o) => {
                const k = `${o.objType}:${o.objName}`;
                return `<option value="${k}" ${k === focusKey ? 'selected' : ''}>[${o.objType}] ${escapeHtml(o.objName)}</option>`;
              })
              .join('')}
          </select>
          <button type="button" class="btn btn-primary" id="dep-refresh">Refresh</button>
        </div>
      </div>

      <div class="card">
        <div class="card-title">Dependency Graph (${nodes.length} objects, ${edges.length} edges — click any node to open)</div>
        <div class="dep-svg-wrap">
          <svg width="${svgW}" height="${svgH}" viewBox="0 0 ${svgW} ${svgH}" role="img" aria-label="Dependency graph">
            <defs>
              <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 0 L 10 5 L 0 10 z" fill="#7c8ea6"></path>
              </marker>
            </defs>
            ${edges
              .map((e) => {
                const a = pos.get(e.from);
                const b = pos.get(e.to);
                if (!a || !b) return '';
                const x1 = a.x + 150;
                const y1 = a.y + 18;
                const x2 = b.x;
                const y2 = b.y + 18;
                const mx = (x1 + x2) / 2;
                return `<path d="M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}" fill="none" stroke="#7c8ea6" stroke-width="1.3" stroke-opacity="0.7" marker-end="url(#arrow)"/>`;
              })
              .join('')}
            ${nodes
              .map((n) => {
                const p = pos.get(n.id);
                const color = TYPE_COLORS[n.objType] || '#64748b';
                const isFocus = n.id === focusKey;
                return `<g class="dep-node" data-open-type="${n.objType}" data-open-name="${escapeHtml(n.objName)}" style="cursor:pointer" transform="translate(${p.x},${p.y})">
                  <rect width="150" height="36" rx="7" fill="var(--surface)" stroke="${color}" stroke-width="${isFocus ? 3 : 1.5}"></rect>
                  <rect width="6" height="36" rx="3" fill="${color}"></rect>
                  <text x="14" y="14" font-size="9.5" font-weight="700" fill="${color}" font-family="var(--mono)">${n.objType} • ${n.status}</text>
                  <text x="14" y="28" font-size="11" font-weight="600" fill="var(--text)" font-family="var(--mono)">${escapeHtml(n.objName.slice(0, 18))}</text>
                </g>`;
              })
              .join('')}
          </svg>
        </div>
      </div>

      <div class="card">
        <div class="card-title">Dependency Edge Table (${edges.length})</div>
        <div class="table-wrapper" tabindex="0" role="region" aria-label="Dependency edges">
          <table class="data-table">
            <thead><tr><th>Dependent (Source)</th><th>Relation</th><th>Referenced (Target)</th></tr></thead>
            <tbody>
              ${
                edges.length === 0
                  ? `<tr><td colspan="3">No dependency edges for this selection.</td></tr>`
                  : edges
                      .map(
                        (e) => `<tr>
                    <td class="mono">${escapeHtml(e.from)}</td>
                    <td><span class="pill pill-type">${escapeHtml(e.relation)}</span></td>
                    <td class="mono">${escapeHtml(e.to)}</td>
                  </tr>`
                      )
                      .join('')
              }
            </tbody>
          </table>
        </div>
      </div>
    `;

    container.querySelector('#dep-focus')?.addEventListener('change', (e) => {
      focusKey = e.target.value;
      loadGraph();
    });
    container.querySelector('#dep-refresh')?.addEventListener('click', loadGraph);

    container.querySelectorAll('[data-open-type]').forEach((g) => {
      g.addEventListener('click', () => {
        const t = g.dataset.openType;
        const n = g.dataset.openName;
        if (t === 'DDLS' || t === 'DDLX') navigate('cds', { type: t, name: n });
        else if (t === 'PROG') navigate('abap', { name: n });
        else navigate('se11', { tab: t, name: n });
      });
    });
  }

  await loadGraph();
}
