import { api } from './api.js';
import { renderSe11 } from './views/se11.js';
import { renderSe16 } from './views/se16.js';
import { renderCdsEditor } from './views/cdsEditor.js';
import { renderAbapDebugger } from './views/abapDebugger.js';
import { renderDependencyViewer } from './views/dependencyViewer.js';
import { renderActivationViewer } from './views/activationViewer.js';
import { renderCompatMatrix } from './views/compatMatrix.js';

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function toast(message, kind = 'info') {
  const container = document.getElementById('toast-container');
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => el.remove(), 3600);
}

const dialog = document.getElementById('app-dialog');
const dialogTitle = document.getElementById('app-dialog-title');
const dialogBody = document.getElementById('app-dialog-body');
document.getElementById('app-dialog-close').addEventListener('click', () => dialog.close());

// Progressive fallback for light-dismiss where closedby="any" is unsupported
if (!('closedBy' in HTMLDialogElement.prototype)) {
  const outside = (e) => {
    const r = dialog.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  let pressedOutside = false;
  dialog.addEventListener('pointerdown', (e) => { pressedOutside = outside(e); });
  dialog.addEventListener('pointerup', (e) => { if (pressedOutside && outside(e)) dialog.close(); });
}

export function openDialog(title, contentNodeOrHtml) {
  dialogTitle.textContent = title;
  dialogBody.innerHTML = '';
  if (typeof contentNodeOrHtml === 'string') {
    dialogBody.innerHTML = contentNodeOrHtml;
  } else if (contentNodeOrHtml) {
    dialogBody.appendChild(contentNodeOrHtml);
  }
  dialog.showModal();
  return dialog;
}

export function closeDialog() {
  if (dialog.open) dialog.close();
}

const state = {
  currentView: 'se11',
  navParams: {},
};

const views = {
  se11: renderSe11,
  se16: renderSe16,
  cds: renderCdsEditor,
  abap: renderAbapDebugger,
  deps: renderDependencyViewer,
  logs: renderActivationViewer,
  matrix: renderCompatMatrix,
};

export async function navigate(viewName, params = {}) {
  const v = views[viewName] ? viewName : 'se11';
  state.currentView = v;
  state.navParams = params;

  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === v);
  });

  const workspace = document.getElementById('workspace');
  workspace.innerHTML = '<div class="card">Loading...</div>';
  await views[v](workspace, params, { navigate, openDialog, closeDialog, toast, escapeHtml });
  refreshSystemStatus();
}

async function refreshSystemStatus() {
  const info = await api.getSystemInfo();
  const el = document.getElementById('system-status');
  if (info.ok) {
    const total = Object.values(info.objectCounts || {}).reduce((a, b) => a + b, 0);
    el.innerHTML = `
      <span class="pill pill-type">${total} Objects</span>
      <span class="pill pill-active">${(info.physicalObjects || []).length} SQLite Tables/Views</span>
      <span class="pill ${info.activeLocksCount > 0 ? 'pill-modified' : 'pill-active'}">${info.activeLocksCount} Locks</span>
    `;
  }
}

document.querySelectorAll('.nav-btn').forEach((btn) => {
  btn.addEventListener('click', () => navigate(btn.dataset.view));
});

document.getElementById('tcode-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const raw = document.getElementById('tcode-input').value.trim().toUpperCase();
  const map = {
    SE11: 'se11',
    SE16: 'se16',
    SE16N: 'se16',
    CDS: 'cds',
    ADT: 'cds',
    SE38: 'abap',
    SE80: 'abap',
    DEPS: 'deps',
    WHEREUSED: 'deps',
    LOGS: 'logs',
    SLG1: 'logs',
    SM12: 'se11',
    MATRIX: 'matrix',
  };
  if (map[raw]) {
    navigate(map[raw], raw === 'SM12' ? { tab: 'ENQU' } : {});
  } else {
    toast(`Unknown T-Code "${raw}". Try SE11, SE16, CDS, SE38, DEPS, LOGS, MATRIX.`, 'err');
  }
});

navigate('se11');
