import { registerAbapLanguage, ABAP_HELP_DOCS, ABAP_PATTERNS } from './abapLanguage.js';
import { formatAbapCode } from './abapFormatter.js';
import { semanticAnalyze } from './engine/semanticAnalyzer.js';
import { LocalOpenSqlEngine } from './engine/localDb.js';
import { AbapExecutionController } from './engine/runtime.js';
import { extractSelectionParameters, validateSelectionInputs } from './engine/selectionScreen.js';
import { loadWorkspaceSync, loadWorkspaceFromServer, saveWorkspace, resetWorkspaceStorage, DEFAULT_FKEY_CONTEXTS } from './storage.js';
import { SAMPLE_PROGRAMS } from './samples.js';
import {
  installKeybindings,
  ACTION_LABELS,
  CONFIGURABLE_ACTIONS,
  eventToShortcutString,
  formatShortcutForDisplay,
  applyPlatformShortcutLabels,
} from './keybindings.js';
import { createSapTools } from './sapTools.js';
import { LocalCdsEngine } from './engine/cdsEngine.js';
import { LocalRapEngine } from './engine/rapEngine.js';
import { createCertCenter } from './cert/certCenter.js';
import { createCloudWorkspaces } from './cloudWorkspaces.js';
import { createShortcutTestCentre } from './shortcutTestCentre.js';

const state = loadWorkspaceSync();
const localDb = new LocalOpenSqlEngine(state.localTables, (tables) => {
  state.localTables = tables;
  saveWorkspace(state);
});
const cdsEngine = new LocalCdsEngine(localDb, state.cdsObjects);
const rapEngine = new LocalRapEngine(localDb, state.rapBdefs);
const elLangMode = document.getElementById('sap-lang-mode');

const dirtyTabs = new Set();
const tabHistory = [];
const tabDisplayModes = new Map(); // progName -> boolean (true = Display Mode, false = Change Mode)
let displayMode = false;
let maximized = false;
let currentContext = 'CHANGE';
let lastDiagnostics = [];
let currentDiagIndex = -1;
let monacoApi = null;
let editor = null;
const models = new Map();

// Debugger & Breakpoint state
const breakpointsByProg = new Map(); // progName -> Set(line)
const condBreakpointsByProg = new Map(); // progName -> { line: expr }
let watchExpressions = ['sy-subrc', 'sy-tabix'];
let activeDebugger = null; // AbapExecutionController
let editorDecorations = [];
let activeBottomTab = 'syntax';

// DOM references
const elTitle = document.getElementById('sap-title-text');
const elActiveBadge = document.getElementById('sap-active-badge');
const elModeBadge = document.getElementById('sap-mode-badge');
const elProgName = document.getElementById('prog-name-display');
const elProgDesc = document.getElementById('prog-desc-input');
const elTabs = document.getElementById('sap-tabs');
const elProgramList = document.getElementById('program-list');
const elExplorerFilter = document.getElementById('explorer-filter');
const elMain = document.getElementById('sap-main');
const elExplorer = document.getElementById('sap-explorer');
const elBottomPanel = document.getElementById('sap-bottom-panel');
const elBottomTitle = document.getElementById('bottom-panel-title');
const elMessagesList = document.getElementById('messages-list');
const elOutputList = document.getElementById('output-list');
const elDebuggerPanel = document.getElementById('debugger-panel');
const elStatusIcon = document.getElementById('status-icon');
const elStatusText = document.getElementById('status-text');
const elStatusCtx = document.getElementById('status-context');
const elStatusCursor = document.getElementById('status-cursor');
const elStatusIns = document.getElementById('status-ins');
const elStatusFont = document.getElementById('status-font');
const elCmdInput = document.getElementById('sap-command-field');
const elDialog = document.getElementById('sap-dialog');
const elDialogTitle = document.getElementById('sap-dialog-title');
const elDialogBody = document.getElementById('sap-dialog-body');
const elDialogFooter = document.getElementById('sap-dialog-footer');
const elContextMenu = document.getElementById('sap-context-menu');
const elFileInput = document.getElementById('abap-file-input');

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function setStatus(text, kind = 'info') {
  const icons = { ok: '✔', warn: '!', err: '✖', info: 'i' };
  elStatusIcon.className = `status-icon ${kind}`;
  elStatusIcon.textContent = icons[kind] || 'i';
  elStatusText.textContent = text;
}

function setContext(ctx) {
  currentContext = ctx;
  elStatusCtx.textContent = `CTX: ${ctx}`;
  updateFkeyToolbarLabels();
}

function switchBottomTab(tabName) {
  activeBottomTab = tabName;
  elBottomPanel.classList.remove('collapsed');
  document.querySelectorAll('[data-bottom-tab]').forEach((b) => {
    b.classList.toggle('active', b.dataset.bottomTab === tabName);
  });
  elMessagesList.hidden = tabName !== 'syntax';
  elOutputList.hidden = tabName !== 'output';
  elDebuggerPanel.hidden = tabName !== 'debugger';
  editor?.layout();
}

document.querySelectorAll('[data-bottom-tab]').forEach((btn) => {
  btn.addEventListener('click', () => switchBottomTab(btn.dataset.bottomTab));
});

function isProgramDisplayMode(progName) {
  return tabDisplayModes.get(progName) === true;
}

function syncActiveProgramMode(announce = false) {
  const prog = getActiveProgram();
  if (!prog) return;
  displayMode = isProgramDisplayMode(prog.name);
  if (editor) {
    editor.updateOptions({ readOnly: displayMode });
  }
  setContext(displayMode ? 'DISPLAY' : 'CHANGE');
  renderHeaderAndTabs();
  if (announce) {
    setStatus(
      displayMode
        ? `Display Mode active for ${prog.name} (read-only).`
        : `Change Mode active for ${prog.name} (editable).`,
      'ok'
    );
  }
}

function setProgramMode(progName, nextDisplayMode, announce = true) {
  tabDisplayModes.set(progName, Boolean(nextDisplayMode));
  if (state.activeTab === progName) {
    syncActiveProgramMode(announce);
    if (!nextDisplayMode && editor) editor.focus();
  }
}

function updateFkeyToolbarLabels() {
  const ctxKey = currentContext === 'CHANGE' ? 'EDITOR' : currentContext;
  const bindings = state.fkeyContexts[ctxKey] || DEFAULT_FKEY_CONTEXTS.EDITOR;
  for (const fk of ['F5', 'F6', 'F7', 'F8', 'F9', 'F11']) {
    const lbl = document.getElementById(`lbl-${fk.toLowerCase()}`);
    const btn = document.getElementById(`btn-${fk.toLowerCase()}`);
    const act = bindings[fk];
    if (lbl && act) lbl.textContent = ACTION_LABELS[act] || act;
    if (btn && act) btn.title = `${ACTION_LABELS[act] || act} (${fk} in ${currentContext} context)`;
  }
}

// ==================== CLASSIC SAP DIALOG HELPER ====================
document.getElementById('sap-dialog-x').addEventListener('click', () => elDialog.close());

function openSapDialog(title, bodyHtmlOrNode, buttons = [{ label: 'OK', primary: true, onClick: () => elDialog.close() }]) {
  elDialogTitle.textContent = title;
  elDialogBody.innerHTML = '';
  if (typeof bodyHtmlOrNode === 'string') elDialogBody.innerHTML = bodyHtmlOrNode;
  else if (bodyHtmlOrNode) elDialogBody.appendChild(bodyHtmlOrNode);
  elDialogFooter.innerHTML = '';
  for (const b of buttons) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `sap-btn ${b.primary ? 'sap-btn-primary' : ''}`;
    btn.textContent = b.label;
    btn.addEventListener('click', () => (b.onClick ? b.onClick() : elDialog.close()));
    elDialogFooter.appendChild(btn);
  }
  if (!elDialog.open) elDialog.showModal();
}

const sapTools = createSapTools({
  state,
  localDb,
  saveWorkspace,
  openSapDialog,
  closeDialog: () => elDialog.close(),
  openProgramTab: (n) => openProgramTab(n),
  setStatus,
  escapeHtml,
  renderAll: () => renderAll(),
});

function getLanguageMode() {
  const prog = getActiveProgram();
  return prog?.languageMode || elLangMode?.value || 'CLASSIC_ABAP';
}

const cloudWorkspaces = createCloudWorkspaces({
  state,
  localDb,
  cdsEngine,
  rapEngine,
  getActiveProgram,
  getLanguageMode,
  saveWorkspace,
  openSapDialog,
  closeDialog: () => elDialog.close(),
  setStatus,
  escapeHtml,
});

const certCenter = createCertCenter({
  state,
  localDb,
  rapEngine,
  cdsEngine,
  saveWorkspace,
  openSapDialog,
  closeDialog: () => elDialog.close(),
  openProgramInMode: ({ name, description, code, languageMode, package: pkg }) => {
    state.programs[name] = {
      name,
      package: pkg || 'ZCERT_CLOUD',
      description,
      code,
      activeCode: code,
      languageMode: languageMode || 'ABAP_CLOUD',
      active: true,
      updatedAt: new Date().toISOString(),
    };
    if (!state.packages.includes(pkg || 'ZCERT_CLOUD')) state.packages.push(pkg || 'ZCERT_CLOUD');
    saveWorkspace(state);
    openProgramTab(name);
  },
  setStatus,
  escapeHtml,
});

elLangMode?.addEventListener('change', () => {
  const prog = getActiveProgram();
  if (prog) {
    prog.languageMode = elLangMode.value;
    saveWorkspace(state);
    runSyntaxCheck(true);
    setStatus(`Switched ${prog.name} to ${elLangMode.value === 'ABAP_CLOUD' ? 'Mode B: ABAP Cloud' : 'Mode A: Classic ABAP'}.`, 'info');
  }
});

// ==================== MENU BAR & TOOLBAR WIRING ====================
let openMenuEl = null;

function closeAllMenus() {
  document.querySelectorAll('.menu-item.open').forEach((el) => {
    el.classList.remove('open');
    el.querySelector('.menu-trigger')?.setAttribute('aria-expanded', 'false');
  });
  openMenuEl = null;
  elContextMenu.hidden = true;
}

document.querySelectorAll('.menu-item').forEach((item) => {
  const trigger = item.querySelector('.menu-trigger');
  trigger.addEventListener('click', (e) => {
    e.stopPropagation();
    const wasOpen = item.classList.contains('open');
    closeAllMenus();
    if (!wasOpen) {
      item.classList.add('open');
      trigger.setAttribute('aria-expanded', 'true');
      openMenuEl = item;
    }
  });
  item.addEventListener('mouseenter', () => {
    if (openMenuEl && openMenuEl !== item) {
      closeAllMenus();
      item.classList.add('open');
      trigger.setAttribute('aria-expanded', 'true');
      openMenuEl = item;
    }
  });
});

document.addEventListener('click', () => closeAllMenus());

document.querySelectorAll('[data-action]').forEach((btn) => {
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    closeAllMenus();
    dispatchAction(btn.dataset.action);
  });
});

document.querySelectorAll('[data-tool]').forEach((btn) => {
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    closeAllMenus();
    sapTools.openTool(btn.dataset.tool);
  });
});

document.querySelectorAll('[data-fkey]').forEach((btn) => {
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const fk = btn.dataset.fkey;
    const act = (state.fkeyContexts[currentContext] || DEFAULT_FKEY_CONTEXTS.EDITOR)[fk];
    if (act) dispatchAction(act);
  });
});

// ==================== PROGRAM & TAB MANAGEMENT ====================
function getActiveProgram() {
  return state.programs[state.activeTab];
}

function getBreakpoints(progName) {
  if (!breakpointsByProg.has(progName)) breakpointsByProg.set(progName, new Set());
  return breakpointsByProg.get(progName);
}

function getCondBreakpoints(progName) {
  if (!condBreakpointsByProg.has(progName)) condBreakpointsByProg.set(progName, {});
  return condBreakpointsByProg.get(progName);
}

function updateEditorDecorations() {
  if (!editor || !monacoApi) return;
  const prog = getActiveProgram();
  if (!prog) return;
  const bps = getBreakpoints(prog.name);
  const decs = [];

  for (const ln of bps) {
    decs.push({
      range: new monacoApi.Range(ln, 1, ln, 1),
      options: {
        isWholeLine: false,
        glyphMarginClassName: 'sap-bp-glyph',
        glyphMarginHoverMessage: { value: `Breakpoint on line ${ln} (click to remove)` },
      },
    });
  }

  if (activeDebugger && activeDebugger.programName === prog.name && activeDebugger.currentLine) {
    decs.push({
      range: new monacoApi.Range(activeDebugger.currentLine, 1, activeDebugger.currentLine, 1),
      options: { isWholeLine: true, className: 'sap-dbg-current-line' },
    });
  }

  editorDecorations = editor.deltaDecorations(editorDecorations, decs);
}

function getOrCreateModel(progName) {
  if (!monacoApi) return null;
  if (models.has(progName)) return models.get(progName);
  const prog = state.programs[progName];
  const model = monacoApi.editor.createModel(prog?.code || '', 'abap');
  model.onDidChangeContent(() => {
    if (state.programs[progName]) {
      state.programs[progName].code = model.getValue();
      state.programs[progName].active = false;
      dirtyTabs.add(progName);
      renderHeaderAndTabs();
    }
  });
  models.set(progName, model);
  return model;
}

function openProgramTab(progName, pushHistory = true) {
  if (!state.programs[progName]) {
    setStatus(`Program ${progName} not found in local workspace.`, 'err');
    return;
  }
  if (pushHistory && state.activeTab && state.activeTab !== progName) {
    tabHistory.push(state.activeTab);
    if (tabHistory.length > 30) tabHistory.shift();
  }
  if (!state.openTabs.includes(progName)) state.openTabs.push(progName);
  state.activeTab = progName;
  saveWorkspace(state);

  if (editor && monacoApi) {
    editor.setModel(getOrCreateModel(progName));
    editor.focus();
  }
  syncActiveProgramMode(false);
  renderAll();
  updateEditorDecorations();
  runSyntaxCheck(false);
  setStatus(`Opened report ${progName} (${isProgramDisplayMode(progName) ? 'Display' : 'Change'} Mode).`, 'info');
}

function closeTab(progName) {
  if (state.openTabs.length <= 1) return setStatus('At least one program tab must remain open.', 'warn');
  const idx = state.openTabs.indexOf(progName);
  if (idx === -1) return;
  state.openTabs.splice(idx, 1);
  if (state.activeTab === progName) {
    openProgramTab(state.openTabs[Math.max(0, idx - 1)], false);
  } else {
    saveWorkspace(state);
    renderAll();
  }
}

function renderAll() {
  renderHeaderAndTabs();
  renderExplorer();
  updateFkeyToolbarLabels();
  elStatusFont.textContent = `${state.settings.fontSize}px`;
  elMain.classList.toggle('explorer-hidden', !state.settings.showExplorer || maximized);
  elExplorer.style.width = `${state.settings.explorerWidth}px`;
  elBottomPanel.style.height = `${state.settings.bottomHeight}px`;
}

function renderHeaderAndTabs() {
  const prog = getActiveProgram();
  if (!prog) return;
  elTitle.textContent = `ABAP Editor: ${displayMode ? 'Display' : 'Change'} Report ${prog.name}`;
  elProgName.value = prog.name;
  elProgDesc.value = prog.description || '';
  elProgDesc.readOnly = displayMode;
  if (elLangMode) elLangMode.value = prog.languageMode || 'CLASSIC_ABAP';
  document.getElementById('prog-meta-info').textContent = `Pkg: ${prog.package || '$TMP'} • ${prog.languageMode === 'ABAP_CLOUD' ? 'ABAP Cloud' : 'Classic ABAP'}`;

  elActiveBadge.textContent = prog.active ? 'Active' : 'Inactive';
  elActiveBadge.className = `sap-state-badge ${prog.active ? 'active' : 'inactive'}`;
  elModeBadge.textContent = displayMode ? 'Display Mode' : 'Change Mode';
  elModeBadge.className = `sap-state-badge ${displayMode ? 'display' : 'change'}`;
  elModeBadge.title = displayMode
    ? 'Currently in Display Mode (read-only). Click or press Ctrl+1 to switch to Change Mode.'
    : 'Currently in Change Mode (editable). Click or press Ctrl+1 to switch to Display Mode.';

  const btnDispChg = document.getElementById('btn-display-change');
  const lblDispChg = document.getElementById('lbl-display-change');
  if (lblDispChg) lblDispChg.textContent = displayMode ? 'Change Mode' : 'Display Mode';
  if (btnDispChg) {
    btnDispChg.title = displayMode ? 'Switch to Change Mode (Ctrl+1)' : 'Switch to Display Mode (Ctrl+1)';
  }
  const ctxDispChg = document.getElementById('ctx-display-change');
  if (ctxDispChg) ctxDispChg.textContent = displayMode ? 'Switch to Change Mode' : 'Switch to Display Mode';

  elTabs.innerHTML = state.openTabs
    .map((name) => {
      const isAct = name === state.activeTab;
      const dirty = dirtyTabs.has(name) ? '*' : '';
      return `<div class="sap-tab ${isAct ? 'active' : ''}" role="tab" aria-selected="${isAct}" data-tab-open="${escapeHtml(name)}">
        <span>${escapeHtml(name)}${dirty}</span>
        <button type="button" class="tab-close" data-tab-close="${escapeHtml(name)}" title="Close tab">×</button>
      </div>`;
    })
    .join('');

  elTabs.querySelectorAll('[data-tab-open]').forEach((el) => el.addEventListener('click', () => openProgramTab(el.dataset.tabOpen)));
  elTabs.querySelectorAll('[data-tab-close]').forEach((btn) =>
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      closeTab(btn.dataset.tabClose);
    })
  );
}

function renderExplorer() {
  const filter = (elExplorerFilter.value || '').trim().toUpperCase();
  const names = Object.keys(state.programs)
    .filter(
      (n) =>
        !filter ||
        n.includes(filter) ||
        (state.programs[n].description || '').toUpperCase().includes(filter) ||
        (state.programs[n].package || '').toUpperCase().includes(filter)
    )
    .sort();

  elProgramList.innerHTML = names
    .map((name) => {
      const p = state.programs[name];
      const isAct = name === state.activeTab;
      return `<div class="prog-tree-item ${isAct ? 'active' : ''}" role="treeitem" data-prog="${escapeHtml(name)}">
        <div style="min-width:0; flex:1">
          <div class="prog-tree-name">${p.active ? '●' : '○'} ${escapeHtml(name)}</div>
          <span class="prog-tree-desc">[${escapeHtml(p.package || '$TMP')}] ${escapeHtml(p.description || '')}</span>
        </div>
        <button type="button" class="prog-tree-del" data-del-prog="${escapeHtml(name)}" title="Delete program">×</button>
      </div>`;
    })
    .join('');

  elProgramList.querySelectorAll('[data-prog]').forEach((el) => el.addEventListener('click', () => openProgramTab(el.dataset.prog)));
  elProgramList.querySelectorAll('[data-del-prog]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const target = btn.dataset.delProg;
      if (Object.keys(state.programs).length <= 1) return setStatus('Cannot delete the last remaining program.', 'warn');
      openSapDialog('Delete Local Program', `<p>Permanently delete local ABAP program <strong>${escapeHtml(target)}</strong>?</p>`, [
        { label: 'Cancel' },
        {
          label: 'Delete',
          primary: true,
          onClick: () => {
            delete state.programs[target];
            models.get(target)?.dispose();
            models.delete(target);
            dirtyTabs.delete(target);
            const idx = state.openTabs.indexOf(target);
            if (idx !== -1) state.openTabs.splice(idx, 1);
            if (state.openTabs.length === 0) state.openTabs.push(Object.keys(state.programs)[0]);
            if (state.activeTab === target) state.activeTab = state.openTabs[0];
            saveWorkspace(state);
            elDialog.close();
            openProgramTab(state.activeTab, false);
            setStatus(`Deleted program ${target}.`, 'ok');
          },
        },
      ]);
    });
  });
}

elExplorerFilter.addEventListener('input', renderExplorer);
elProgDesc.addEventListener('input', () => {
  const prog = getActiveProgram();
  if (prog) {
    prog.description = elProgDesc.value;
    dirtyTabs.add(prog.name);
    renderExplorer();
    renderHeaderAndTabs();
  }
});

// ==================== SYNTAX CHECK, EXECUTION & DEBUGGER ====================
function runSyntaxCheck(announce = true) {
  const prog = getActiveProgram();
  if (!prog) return { ok: true, errors: 0, warnings: 0, diagnostics: [] };

  const result = semanticAnalyze(prog.code, {
    dictionary: state.dictionary,
    dbTables: localDb.getTables(),
    languageMode: getLanguageMode(),
  });
  lastDiagnostics = result.diagnostics;
  currentDiagIndex = -1;

  if (monacoApi && editor) {
    const model = editor.getModel();
    if (model) {
      const markers = result.diagnostics.map((d) => ({
        startLineNumber: d.line,
        endLineNumber: d.line,
        startColumn: d.column || 1,
        endColumn: d.endColumn
          ? Math.min(d.endColumn, model.getLineMaxColumn(Math.min(d.line, model.getLineCount())))
          : model.getLineMaxColumn(Math.min(d.line, model.getLineCount())),
        message: `[${d.code}] ${d.message}${d.suggestion ? `\nSuggestion: ${d.suggestion}` : ''}`,
        severity: d.severity === 'ERROR' ? monacoApi.MarkerSeverity.Error : monacoApi.MarkerSeverity.Warning,
      }));
      monacoApi.editor.setModelMarkers(model, 'abap-syntax', markers);
    }
  }

  elBottomTitle.textContent = `Syntax Check Messages (${result.errors} Errors, ${result.warnings} Warnings)`;
  if (result.diagnostics.length === 0) {
    elMessagesList.innerHTML = `<div class="msg-row"><span class="msg-sev INFO">✔</span><span>Program ${escapeHtml(prog.name)} is syntactically and semantically valid (${escapeHtml(getLanguageMode())}).</span></div>`;
  } else {
    elMessagesList.innerHTML = result.diagnostics
      .map(
        (d, i) => `<div class="msg-row" data-diag-idx="${i}" title="${escapeHtml(d.explanation || d.message)}">
        <span class="msg-sev ${d.severity}">${d.severity === 'ERROR' ? '✖' : '!'}</span>
        <span class="msg-loc">Ln ${d.line}, Col ${d.column || 1}</span>
        <span>
          <strong>[${escapeHtml(d.code)}]</strong> ${escapeHtml(d.message)}
          ${d.explanation ? `<div style="font-size:11px; color:#486581; margin-top:1px">${escapeHtml(d.explanation)}</div>` : ''}
          ${d.suggestion ? `<div style="font-size:11px; color:#11662c; margin-top:1px"><em>Suggestion:</em> ${escapeHtml(d.suggestion)}</div>` : ''}
        </span>
      </div>`
      )
      .join('');
    elMessagesList.querySelectorAll('[data-diag-idx]').forEach((row) =>
      row.addEventListener('click', () => jumpToDiagnostic(Number(row.dataset.diagIdx)))
    );
  }

  if (announce) {
    switchBottomTab('syntax');
    if (result.errors > 0) setStatus(`Syntax check found ${result.errors} error(s) and ${result.warnings} warning(s).`, 'err');
    else if (result.warnings > 0) setStatus(`No syntax errors. ${result.warnings} warning(s) found.`, 'warn');
    else setStatus(`Program ${prog.name} is syntactically correct.`, 'ok');
  }
  return result;
}

function jumpToDiagnostic(idx) {
  if (!editor || !lastDiagnostics[idx]) return;
  currentDiagIndex = idx;
  const d = lastDiagnostics[idx];
  editor.revealLineInCenter(d.line);
  editor.setPosition({ lineNumber: d.line, column: d.column || 1 });
  editor.focus();
  setStatus(`Line ${d.line}: [${d.code}] ${d.message}`, d.severity === 'ERROR' ? 'err' : 'warn');
}

function createControllerForActiveProgram(parameterValues = {}) {
  const prog = getActiveProgram();
  return new AbapExecutionController({
    source: prog.code,
    programName: prog.name,
    languageMode: getLanguageMode(),
    localDb,
    dictionary: state.dictionary,
    functionModules: state.functionModules,
    programs: state.programs,
    parameters: parameterValues,
    authContext: state.authContext,
    rapEngine,
    cdsEngine,
    breakpoints: Array.from(getBreakpoints(prog.name)),
    conditionalBreakpoints: getCondBreakpoints(prog.name),
  });
}

function openSelectionScreenIfNeeded(prog, { mode = 'execute', onConfirm }) {
  if (!prog) return;
  // Classic & Standard ABAP selection screens apply when PARAMETERS declarations exist
  const langMode = getLanguageMode();
  const paramDefs = langMode !== 'ABAP_CLOUD' ? extractSelectionParameters(prog.code) : [];
  if (paramDefs.length === 0) {
    onConfirm({});
    return;
  }

  const wrap = document.createElement('div');
  wrap.className = 'sap-selection-screen';
  wrap.style.minWidth = '480px';

  const rowsHtml = paramDefs
    .map((p, idx) => {
      const id = `sel-param-${idx}`;
      const reqMark = p.obligatory ? '<span style="color:#c61a1a; font-weight:700" title="Obligatory entry field"> *</span>' : '';
      const typeLabel = `TYPE ${p.typeName}${p.length ? `(${p.length})` : ''}${p.decimals !== null ? ` DEC ${p.decimals}` : ''}`;

      let inputHtml;
      if (p.inputKind === 'boolean') {
        const checked = p.defaultValue === 'X' ? 'checked' : '';
        inputHtml = `<label style="display:inline-flex; align-items:center; gap:6px; font-weight:400; width:auto">
          <input type="checkbox" id="${id}" data-param="${escapeHtml(p.name)}" ${checked} style="width:15px; height:15px">
          <span style="font-size:11.5px; color:#3b4d61">${p.defaultValue === 'X' ? "Checked ('X')" : "Unchecked ('')"}</span>
        </label>`;
      } else {
        const val = p.defaultValue !== undefined && p.defaultValue !== null ? String(p.defaultValue) : '';
        const placeholder =
          p.inputKind === 'integer'
            ? 'Enter integer (e.g. 1)'
            : p.inputKind === 'decimal'
              ? 'Enter number (e.g. 12.50)'
              : p.inputKind === 'date'
                ? 'YYYYMMDD'
                : p.inputKind === 'time'
                  ? 'HHMMSS'
                  : '';
        inputHtml = `<input type="text" id="${id}" data-param="${escapeHtml(p.name)}" value="${escapeHtml(val)}" placeholder="${escapeHtml(placeholder)}" ${idx === 0 ? 'autofocus' : ''} style="flex:1; height:24px; padding:2px 6px; border:1px solid #7e9ab8; font-family:var(--sap-mono); font-size:12px">`;
      }

      return `
        <div class="sap-form-row" style="align-items:center; gap:8px; margin-bottom:8px">
          <label for="${id}" style="min-width:130px; font-family:var(--sap-mono); font-weight:700; color:#102a43">${escapeHtml(p.rawName)}${reqMark}</label>
          ${inputHtml}
          <span style="font-size:10.5px; color:#486581; white-space:nowrap; min-width:95px; text-align:right">${escapeHtml(typeLabel)}</span>
        </div>
      `;
    })
    .join('');

  wrap.innerHTML = `
    <div style="background:#dce6f2; border:1px solid #8fa6c0; padding:5px 8px; margin-bottom:10px; font-weight:700; color:#004b93; font-size:11.5px; display:flex; justify-content:space-between; align-items:center">
      <span>Selection Criteria — ${escapeHtml(prog.name)}</span>
      <span style="font-weight:400; font-size:11px; color:#3b4d61">* = Obligatory field</span>
    </div>
    <div id="sel-screen-errors" style="display:none; margin-bottom:8px; padding:6px 8px; background:#fdecec; border:1px solid #d66; color:#9e1111; font-size:11.5px"></div>
    <form id="sel-screen-form" novalidate>
      ${rowsHtml}
    </form>
  `;

  // Keep checkbox status label live
  wrap.querySelectorAll('input[type="checkbox"][data-param]').forEach((cb) => {
    cb.addEventListener('change', () => {
      const span = cb.parentElement?.querySelector('span');
      if (span) span.textContent = cb.checked ? "Checked ('X')" : "Unchecked ('')";
    });
  });

  const collectAndRun = () => {
    const rawValues = {};
    for (const p of paramDefs) {
      const input = wrap.querySelector(`[data-param="${CSS.escape(p.name)}"]`);
      if (!input) continue;
      rawValues[p.name] = input.type === 'checkbox' ? input.checked : input.value;
    }

    const validation = validateSelectionInputs(paramDefs, rawValues);
    const errBox = wrap.querySelector('#sel-screen-errors');
    wrap.querySelectorAll('[data-param]').forEach((el) => {
      el.style.borderColor = '#7e9ab8';
    });

    if (!validation.ok) {
      errBox.style.display = 'block';
      errBox.innerHTML = validation.errors.map((e) => `<div>✖ ${escapeHtml(e.message)}</div>`).join('');
      for (const e of validation.errors) {
        const badEl = wrap.querySelector(`[data-param="${CSS.escape(e.name)}"]`);
        if (badEl) badEl.style.borderColor = '#c61a1a';
      }
      const firstBad = wrap.querySelector(`[data-param="${CSS.escape(validation.errors[0].name)}"]`);
      if (firstBad) firstBad.focus();
      setStatus(validation.errors[0].message, 'err');
      return;
    }

    errBox.style.display = 'none';
    elDialog.close();
    onConfirm(validation.values);
  };

  wrap.querySelector('#sel-screen-form').addEventListener('submit', (e) => {
    e.preventDefault();
    collectAndRun();
  });

  const resetDefaults = () => {
    for (const p of paramDefs) {
      const input = wrap.querySelector(`[data-param="${CSS.escape(p.name)}"]`);
      if (!input) continue;
      if (input.type === 'checkbox') {
        input.checked = p.defaultValue === 'X';
        const span = input.parentElement?.querySelector('span');
        if (span) span.textContent = input.checked ? "Checked ('X')" : "Unchecked ('')";
      } else {
        input.value = p.defaultValue !== undefined && p.defaultValue !== null ? String(p.defaultValue) : '';
      }
      input.style.borderColor = '#7e9ab8';
    }
    const errBox = wrap.querySelector('#sel-screen-errors');
    errBox.style.display = 'none';
  };

  const primaryLabel = mode === 'debug' ? '🐞 Start Debugger' : '▶ Execute';
  openSapDialog(`Selection Screen — ${prog.name}`, wrap, [
    { label: 'Reset Defaults', onClick: resetDefaults },
    {
      label: 'Cancel',
      onClick: () => {
        elDialog.close();
        setStatus(`Selection screen cancelled for ${prog.name}.`, 'info');
        if (editor) editor.focus();
      },
    },
    { label: primaryLabel, primary: true, onClick: collectAndRun },
  ]);
  setStatus(`Enter selection parameters for ${prog.name} and click ${mode === 'debug' ? 'Start Debugger' : 'Execute'}.`, 'info');
}

function recordExecution(snap) {
  state.execHistory.unshift({
    time: new Date().toLocaleTimeString(),
    program: snap.programName,
    status: snap.status,
    steps: snap.stepCount,
    durationMs: snap.durationMs,
  });
  if (snap.error) {
    state.dumps.unshift({
      time: new Date().toLocaleTimeString(),
      program: snap.programName,
      line: snap.error.line,
      code: snap.error.code,
      message: snap.error.message,
    });
  }
  saveWorkspace(state);
}

function renderListOutput(snap) {
  const linesHtml =
    snap.outputLines.length === 0
      ? '<div class="msg-empty">(Program finished with no WRITE output.)</div>'
      : snap.outputLines
        .map((l) => {
          const bold = l.format?.intensified ? 'font-weight:700;' : '';
          const colorMap = { '1': '#004b93', '2': '#1c3554', '3': '#9b6b00', '4': '#006b76', '5': '#147034', '6': '#b01c1c', '7': '#8c4b00' };
          const colStyle = l.format?.color && colorMap[l.format.color] ? `color:${colorMap[l.format.color]};` : '';
          return `<div class="sap-list-line" style="${bold}${colStyle}">${escapeHtml(l.text || ' ')}</div>`;
        })
        .join('');

  const errHtml = snap.error
    ? `<div style="margin-top:6px; padding:6px; background:#fdecec; border:1px solid #d66; color:#9e1111; font-family:var(--sap-font)">
         <strong>Runtime Error [${escapeHtml(snap.error.code)}] at Line ${snap.error.line}:</strong> ${escapeHtml(snap.error.message)}
       </div>`
    : '';

  elOutputList.innerHTML = `
    <div class="sap-list-header">
      <span><strong>SAP List Output — ${escapeHtml(snap.programName)}</strong> (${snap.status})</span>
      <span>Duration: ${snap.durationMs} ms | Steps: ${snap.stepCount} | sy-subrc=${snap.sy.SUBRC} | sy-dbcnt=${snap.sy.DBCNT}</span>
    </div>
    ${linesHtml}
    ${errHtml}
  `;
}

function renderDebuggerPanel(snap) {
  if (!snap) return;
  const paused = snap.status === 'PAUSED';
  const watchesHtml = watchExpressions
    .map((expr, i) => {
      const r = activeDebugger ? activeDebugger.evaluateWatch(expr) : { ok: false, error: 'Not running' };
      return `<tr>
        <td style="font-family:var(--sap-mono)">${escapeHtml(expr)}</td>
        <td style="font-family:var(--sap-mono)">${escapeHtml(r.ok ? (typeof r.value === 'object' ? JSON.stringify(r.value) : String(r.value)) : r.error)}</td>
        <td><button type="button" class="mini-btn" data-rm-watch="${i}">×</button></td>
      </tr>`;
    })
    .join('');

  elDebuggerPanel.innerHTML = `
    <div class="dbg-toolbar">
      <strong>Status: ${snap.status}</strong>
      <span>Line: ${snap.currentLine ?? 'END'}</span>
      <span style="font-family:var(--sap-mono)">sy-subrc=${snap.sy.SUBRC} sy-tabix=${snap.sy.TABIX} sy-index=${snap.sy.INDEX} sy-dbcnt=${snap.sy.DBCNT}</span>
      <button type="button" class="sap-btn sap-btn-primary" id="dbg-into" ${!paused ? 'disabled' : ''}>Step Into</button>
      <button type="button" class="sap-btn" id="dbg-over" ${!paused ? 'disabled' : ''}>Step Over</button>
      <button type="button" class="sap-btn" id="dbg-out" ${!paused ? 'disabled' : ''}>Step Out</button>
      <button type="button" class="sap-btn" id="dbg-cont" ${!paused ? 'disabled' : ''}>Continue</button>
      <button type="button" class="sap-btn" id="dbg-stop" ${!paused ? 'disabled' : ''}>Stop</button>
      <button type="button" class="sap-btn" id="dbg-cond-bp">+ Cond. BP</button>
    </div>
    ${snap.error ? `<div style="margin-bottom:6px; padding:4px 6px; background:#fdecec; border:1px solid #d66; color:#9e1111"><strong>[${escapeHtml(snap.error.code)}] Line ${snap.error.line}:</strong> ${escapeHtml(snap.error.message)}</div>` : ''}
    <div class="dbg-grid">
      <div class="dbg-box">
        <div class="dbg-box-title">Variables, Structures &amp; Internal Tables (${snap.variables.length})</div>
        <table class="sap-table">
          <thead><tr><th>Name</th><th>Type</th><th>Value</th></tr></thead>
          <tbody>
            ${snap.variables
      .map(
        (v) => `<tr>
              <td style="font-family:var(--sap-mono); font-weight:700">${escapeHtml(v.name)}</td>
              <td style="font-family:var(--sap-mono)">${escapeHtml(v.typeName)}${v.isTable ? `[${v.value.length}]` : ''}</td>
              <td style="font-family:var(--sap-mono); max-width:190px; overflow:hidden; text-overflow:ellipsis">${escapeHtml(
          typeof v.value === 'object' ? JSON.stringify(v.value) : String(v.value)
        )}</td>
            </tr>`
      )
      .join('') || '<tr><td colspan="3">(no variables yet)</td></tr>'}
          </tbody>
        </table>
      </div>
      <div class="dbg-box">
        <div class="dbg-box-title">Watch Expressions</div>
        <div style="display:flex; gap:4px; margin-bottom:4px">
          <input id="dbg-watch-in" placeholder="e.g. lv_sum + 10" style="flex:1; height:20px">
          <button type="button" class="mini-btn" id="dbg-watch-add">Add</button>
        </div>
        <table class="sap-table">
          <thead><tr><th>Expr</th><th>Value</th><th></th></tr></thead>
          <tbody>${watchesHtml}</tbody>
        </table>
      </div>
      <div class="dbg-box">
        <div class="dbg-box-title">Call Stack (${snap.callStack.length})</div>
        <table class="sap-table">
          <thead><tr><th>Frame</th><th>Line</th></tr></thead>
          <tbody>
            ${snap.callStack
      .slice()
      .reverse()
      .map((f) => `<tr><td style="font-family:var(--sap-mono)">${escapeHtml(f.name)}</td><td>${f.line}</td></tr>`)
      .join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;

  const syncDbg = (nextSnap) => {
    renderDebuggerPanel(nextSnap);
    renderListOutput(nextSnap);
    updateEditorDecorations();
    if (nextSnap.currentLine && editor) editor.revealLineInCenter(nextSnap.currentLine);
    if (nextSnap.status === 'FINISHED' || nextSnap.status === 'ERROR' || nextSnap.status === 'TERMINATED') {
      recordExecution(nextSnap);
      setStatus(`Debugger ${nextSnap.status} (${nextSnap.durationMs} ms).`, nextSnap.error ? 'err' : 'ok');
    }
  };

  elDebuggerPanel.querySelector('#dbg-into')?.addEventListener('click', () => syncDbg(activeDebugger.stepInto()));
  elDebuggerPanel.querySelector('#dbg-over')?.addEventListener('click', () => syncDbg(activeDebugger.stepOver()));
  elDebuggerPanel.querySelector('#dbg-out')?.addEventListener('click', () => syncDbg(activeDebugger.stepOut()));
  elDebuggerPanel.querySelector('#dbg-cont')?.addEventListener('click', () => syncDbg(activeDebugger.continueRun()));
  elDebuggerPanel.querySelector('#dbg-stop')?.addEventListener('click', () => syncDbg(activeDebugger.stop()));

  elDebuggerPanel.querySelector('#dbg-watch-add')?.addEventListener('click', () => {
    const v = elDebuggerPanel.querySelector('#dbg-watch-in').value.trim();
    if (v) {
      watchExpressions.push(v);
      renderDebuggerPanel(activeDebugger.getSnapshot());
    }
  });
  elDebuggerPanel.querySelectorAll('[data-rm-watch]').forEach((b) =>
    b.addEventListener('click', () => {
      watchExpressions.splice(Number(b.dataset.rmWatch), 1);
      renderDebuggerPanel(activeDebugger.getSnapshot());
    })
  );
  elDebuggerPanel.querySelector('#dbg-cond-bp')?.addEventListener('click', () => {
    const prog = getActiveProgram();
    const curLine = editor?.getPosition()?.lineNumber || 1;
    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <div class="sap-form-row"><label>Line Number</label><input id="cbp-line" type="number" value="${curLine}"></div>
      <div class="sap-form-row"><label>Condition (ABAP)</label><input id="cbp-expr" placeholder="e.g. sy-index = 4"></div>
    `;
    openSapDialog('Add Conditional Breakpoint', wrap, [
      { label: 'Cancel' },
      {
        label: 'Set Breakpoint',
        primary: true,
        onClick: () => {
          const ln = Number(wrap.querySelector('#cbp-line').value);
          const expr = wrap.querySelector('#cbp-expr').value.trim();
          if (ln > 0 && expr) {
            getBreakpoints(prog.name).add(ln);
            getCondBreakpoints(prog.name)[ln] = expr;
            if (activeDebugger) {
              activeDebugger.breakpoints.add(ln);
              activeDebugger.conditionalBreakpoints[ln] = expr;
            }
            updateEditorDecorations();
            setStatus(`Conditional breakpoint set at line ${ln}: ${expr}`, 'ok');
          }
          elDialog.close();
        },
      },
    ]);
  });
}

// ==================== ACTION DISPATCHER ====================
function dispatchAction(action) {
  const prog = getActiveProgram();

  switch (action) {
    case 'execCommand': {
      const cmd = (elCmdInput.value || '').trim().toUpperCase();
      if (!cmd) return;
      if (!state.cmdHistory.includes(cmd)) state.cmdHistory.unshift(cmd);
      saveWorkspace(state);

      const clean = cmd.replace(/^\/[NO]/i, '');
      if (['SE80', 'SE11', 'SE16', 'SE37', 'SE24', 'SE93', 'ST22', 'SM12', 'SM50'].includes(clean)) {
        sapTools.openTool(clean);
      } else if (state.tcodes[clean]?.target?.startsWith('PROG:')) {
        openProgramTab(state.tcodes[clean].target.slice(5));
      } else if (clean === 'SE38' || clean === '') {
        setStatus('ABAP Editor (SE38) is active.', 'info');
      } else if (clean === 'CERT') dispatchAction('openCertCenter');
      else if (clean === 'UNIT') dispatchAction('openUnitRunner');
      else if (clean === 'ATC') dispatchAction('openAtcWorkspace');
      else if (clean === 'CDS') dispatchAction('openCdsWorkbench');
      else if (clean === 'RAP') dispatchAction('openRapWorkbench');
      else if (clean === 'PFCG') dispatchAction('openAuthSimulator');
      else if (clean === 'CHECK') dispatchAction('syntaxCheck');
      else if (clean === 'ACTIVATE') dispatchAction('activateProgram');
      else if (clean === 'EXECUTE' || clean === 'RUN') dispatchAction('executeProgram');
      else if (clean === 'DEBUG') dispatchAction('debugProgram');
      else if (clean === 'PRETTY' || clean === 'FORMAT') dispatchAction('prettyPrinter');
      else if (clean === 'NEW') dispatchAction('newProgram');
      else if (clean === 'OPEN') dispatchAction('openProgram');
      else if (clean === 'HELP') dispatchAction('showHelp');
      else if (clean === 'KEYS') dispatchAction('openKeybindings');
      else if (clean === 'SETTINGS') dispatchAction('openSettings');
      else if (state.programs[clean]) openProgramTab(clean);
      else setStatus(`Unknown command "${cmd}". Try SE38, SE80, SE11, SE16, SE37, SE24, SE93, ST22, SM12, SM50, RUN, DEBUG, CHECK, or a Z* program.`, 'warn');
      elCmdInput.value = '';
      break;
    }

    case 'openCertCenter': certCenter.openCertCenter('courses'); break;
    case 'openShortcutTestCentre': shortcutTestCentre.openTestCentre(); break;
    case 'openUnitRunner': cloudWorkspaces.openUnitRunner(); break;
    case 'openAtcWorkspace': cloudWorkspaces.openAtcWorkspace(); break;
    case 'openCdsWorkbench': cloudWorkspaces.openCdsWorkbench(); break;
    case 'openRapWorkbench': cloudWorkspaces.openRapWorkbench(); break;
    case 'openAuthSimulator': cloudWorkspaces.openAuthSimulator(); break;

    case 'executeProgram': {
      if (!prog) return;
      const checkRes = runSyntaxCheck(false);
      if (!checkRes.ok) {
        switchBottomTab('syntax');
        setStatus(`Execution blocked: fix ${checkRes.errors} syntax/semantic error(s) in ${prog.name} first.`, 'err');
        return;
      }
      openSelectionScreenIfNeeded(prog, {
        mode: 'execute',
        onConfirm: (paramValues) => {
          activeDebugger = null;
          updateEditorDecorations();
          const ctrl = createControllerForActiveProgram(paramValues);
          const snap = ctrl.runToCompletion();
          recordExecution(snap);
          renderListOutput(snap);
          switchBottomTab('output');
          if (snap.error) {
            if (snap.error.diagnostics) runSyntaxCheck(false);
            setStatus(`Execution failed at line ${snap.error.line}: ${snap.error.message}`, 'err');
          } else {
            const verNote = prog.active ? `active v${prog.version || 1}` : 'working/inactive buffer';
            setStatus(`Executed ${prog.name} (${verNote}) in ${snap.durationMs} ms (${snap.outputLines.length} output line(s)).`, 'ok');
          }
        },
      });
      break;
    }

    case 'debugProgram': {
      if (!prog) return;
      const checkRes = runSyntaxCheck(false);
      if (!checkRes.ok) {
        switchBottomTab('syntax');
        setStatus(`Cannot start debugger: fix ${checkRes.errors} syntax/semantic error(s) in ${prog.name} first.`, 'err');
        return;
      }
      openSelectionScreenIfNeeded(prog, {
        mode: 'debug',
        onConfirm: (paramValues) => {
          activeDebugger = createControllerForActiveProgram(paramValues);
          const snap = activeDebugger.start();
          if (snap.error) {
            recordExecution(snap);
            renderListOutput(snap);
            switchBottomTab('syntax');
            runSyntaxCheck(false);
            setStatus(`Cannot start debugger: ${snap.error.message}`, 'err');
            return;
          }
          switchBottomTab('debugger');
          renderDebuggerPanel(snap);
          renderListOutput(snap);
          updateEditorDecorations();
          if (snap.currentLine && editor) editor.revealLineInCenter(snap.currentLine);
          setStatus(`Debugger paused at line ${snap.currentLine} of ${prog.name}.`, 'info');
        },
      });
      break;
    }

    case 'saveProgram': {
      if (!prog) return;
      prog.updatedAt = new Date().toISOString();
      dirtyTabs.delete(prog.name);
      saveWorkspace(state);
      renderHeaderAndTabs();
      setStatus(`Program ${prog.name} saved to persistent local storage.`, 'ok');
      break;
    }

    case 'renameProgram': {
      if (!prog) return;
      const wrap = document.createElement('div');
      wrap.innerHTML = `<div class="sap-form-row"><label>New Program Name</label><input id="rn-name" value="${escapeHtml(prog.name)}" autofocus></div>`;
      openSapDialog(`Rename Program ${prog.name}`, wrap, [
        { label: 'Cancel' },
        {
          label: 'Rename',
          primary: true,
          onClick: () => {
            const next = wrap.querySelector('#rn-name').value.trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_');
            if (!next || next === prog.name || state.programs[next]) return;
            const oldName = prog.name;
            state.programs[next] = { ...prog, name: next, updatedAt: new Date().toISOString() };
            delete state.programs[oldName];
            state.openTabs = state.openTabs.map((t) => (t === oldName ? next : t));
            state.activeTab = next;
            models.get(oldName)?.dispose();
            models.delete(oldName);
            saveWorkspace(state);
            elDialog.close();
            openProgramTab(next, false);
            setStatus(`Renamed ${oldName} -> ${next}.`, 'ok');
          },
        },
      ]);
      break;
    }

    case 'duplicateProgram':
    case 'saveAsProgram': {
      if (!prog) return;
      const wrap = document.createElement('div');
      wrap.innerHTML = `
        <div class="sap-form-row"><label for="sa-name">New Program Name</label><input id="sa-name" value="${escapeHtml(prog.name)}_COPY" autofocus></div>
        <div class="sap-form-row"><label for="sa-pkg">Package</label><input id="sa-pkg" value="${escapeHtml(prog.package || '$TMP')}"></div>
        <div class="sap-form-row"><label for="sa-desc">Description</label><input id="sa-desc" value="${escapeHtml(prog.description)}"></div>
      `;
      openSapDialog('Duplicate / Save ABAP Program As', wrap, [
        { label: 'Cancel' },
        {
          label: 'Save',
          primary: true,
          onClick: () => {
            const name = wrap.querySelector('#sa-name').value.trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_');
            if (!name) return;
            state.programs[name] = {
              name,
              package: wrap.querySelector('#sa-pkg').value.trim().toUpperCase() || '$TMP',
              description: wrap.querySelector('#sa-desc').value.trim(),
              code: prog.code,
              active: false,
              updatedAt: new Date().toISOString(),
            };
            saveWorkspace(state);
            elDialog.close();
            openProgramTab(name);
            setStatus(`Saved copy as ${name}.`, 'ok');
          },
        },
      ]);
      break;
    }

    case 'newProgram': {
      const wrap = document.createElement('div');
      wrap.innerHTML = `
        <div class="sap-form-row"><label for="np-name">Program Name</label><input id="np-name" placeholder="Z_MY_PROGRAM" autofocus></div>
        <div class="sap-form-row"><label for="np-pkg">Package</label>
          <select id="np-pkg">${(state.packages || ['$TMP']).map((p) => `<option value="${escapeHtml(p)}">${escapeHtml(p)}</option>`).join('')}</select>
        </div>
        <div class="sap-form-row"><label for="np-desc">Title / Description</label><input id="np-desc" placeholder="Practice ABAP Program"></div>
      `;
      openSapDialog('Create ABAP Program (SE38)', wrap, [
        { label: 'Cancel' },
        {
          label: 'Create',
          primary: true,
          onClick: () => {
            let name = wrap.querySelector('#np-name').value.trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_');
            if (!name) name = `Z_PROG_${Object.keys(state.programs).length + 1}`;
            if (state.programs[name]) {
              elDialog.close();
              return openProgramTab(name);
            }
            const pkg = wrap.querySelector('#np-pkg').value || '$TMP';
            const desc = wrap.querySelector('#np-desc').value.trim() || 'Custom ABAP Program';
            state.programs[name] = {
              name,
              package: pkg,
              description: desc,
              active: false,
              updatedAt: new Date().toISOString(),
              code: `REPORT ${name.toLowerCase()}.\n`,
            };
            tabDisplayModes.set(name, false); // New programs always open editable in Change Mode
            saveWorkspace(state);
            elDialog.close();
            openProgramTab(name);
            setStatus(`Created local program ${name} in package ${pkg} (Change Mode).`, 'ok');
          },
        },
      ]);
      break;
    }

    case 'openProgram': {
      const names = Object.keys(state.programs).sort();
      const wrap = document.createElement('div');
      wrap.innerHTML = `
        <table class="sap-table">
          <thead><tr><th>Program</th><th>Package</th><th>Title</th><th>Status</th></tr></thead>
          <tbody>
            ${names
          .map(
            (n) => `<tr class="clickable" data-pick-prog="${escapeHtml(n)}">
              <td style="font-family:var(--sap-mono); font-weight:700">${escapeHtml(n)}</td>
              <td>${escapeHtml(state.programs[n].package || '$TMP')}</td>
              <td>${escapeHtml(state.programs[n].description || '')}</td>
              <td>${state.programs[n].active ? 'Active' : 'Inactive'}</td>
            </tr>`
          )
          .join('')}
          </tbody>
        </table>
      `;
      wrap.querySelectorAll('[data-pick-prog]').forEach((row) =>
        row.addEventListener('click', () => {
          elDialog.close();
          openProgramTab(row.dataset.pickProg);
        })
      );
      openSapDialog('Open Local ABAP Program', wrap, [{ label: 'Close' }]);
      break;
    }

    case 'toggleDisplayChange':
      if (!prog) return;
      setProgramMode(prog.name, !isProgramDisplayMode(prog.name), true);
      break;

    case 'syntaxCheck':
      runSyntaxCheck(true);
      break;

    case 'activateProgram': {
      if (!prog) return;
      const res = runSyntaxCheck(false);
      if (!res.ok) {
        switchBottomTab('syntax');
        return setStatus(`Activation failed: fix ${res.errors} syntax/semantic error(s) first.`, 'err');
      }
      prog.active = true;
      prog.activeCode = prog.code;
      prog.version = (prog.version || 0) + 1;
      prog.activatedAt = new Date().toISOString();
      prog.updatedAt = prog.activatedAt;
      dirtyTabs.delete(prog.name);
      saveWorkspace(state);
      renderHeaderAndTabs();
      renderExplorer();
      setStatus(`Object ${prog.name} activated (v${prog.version}) and persisted locally.`, 'ok');
      break;
    }

    case 'prettyPrinter': {
      if (!editor || !prog) return;
      if (displayMode) return setStatus('Cannot format in Display mode. Press Ctrl+F1 to switch to Change mode.', 'warn');
      const formatted = formatAbapCode(editor.getValue(), {
        keywordCase: state.settings.prettyPrinterCase,
        indentSize: state.settings.indentSize,
      });
      const model = editor.getModel();
      editor.executeEdits('pretty-printer', [{ range: model.getFullModelRange(), text: formatted }]);
      setStatus(`Pretty Printer applied (${state.settings.prettyPrinterCase} keywords).`, 'ok');
      runSyntaxCheck(false);
      break;
    }

    case 'undo': editor?.trigger('sap-toolbar', 'undo', null); editor?.focus(); break;
    case 'redo': editor?.trigger('sap-toolbar', 'redo', null); editor?.focus(); break;
    case 'cut': editor?.focus(); document.execCommand('cut'); break;
    case 'copy': editor?.focus(); document.execCommand('copy'); break;
    case 'paste':
      editor?.focus();
      navigator.clipboard?.readText().then((txt) => {
        if (txt && !displayMode) editor.executeEdits('paste', [{ range: editor.getSelection(), text: txt }]);
      }).catch(() => setStatus('Use Ctrl+V / Cmd+V inside the editor to paste.', 'info'));
      break;
    case 'selectAll':
      if (editor) { editor.setSelection(editor.getModel().getFullModelRange()); editor.focus(); }
      break;
    case 'find': editor?.getAction('actions.find')?.run(); break;
    case 'replace': editor?.getAction('editor.action.startFindReplaceAction')?.run(); break;
    case 'gotoLine': editor?.getAction('editor.action.gotoLine')?.run(); break;
    case 'triggerSuggest': editor?.trigger('sap-ide', 'editor.action.triggerSuggest', {}); editor?.focus(); break;

    case 'toggleComment': {
      if (!editor || displayMode) return setStatus('Switch to Change mode (Ctrl+F1) to comment/uncomment.', 'warn');
      const model = editor.getModel();
      const sel = editor.getSelection();
      const edits = [];
      let allCommented = true;
      for (let ln = sel.startLineNumber; ln <= sel.endLineNumber; ln++) {
        const c = model.getLineContent(ln);
        if (c.trim() && !c.startsWith('*') && !c.trimStart().startsWith('"')) { allCommented = false; break; }
      }
      for (let ln = sel.startLineNumber; ln <= sel.endLineNumber; ln++) {
        const c = model.getLineContent(ln);
        if (allCommented) {
          if (c.startsWith('* ')) edits.push({ range: new monacoApi.Range(ln, 1, ln, 3), text: '' });
          else if (c.startsWith('*')) edits.push({ range: new monacoApi.Range(ln, 1, ln, 2), text: '' });
        } else {
          edits.push({ range: new monacoApi.Range(ln, 1, ln, 1), text: '* ' });
        }
      }
      editor.executeEdits('sap-comment', edits);
      editor.focus();
      break;
    }

    case 'showHelp': {
      const word = getWordUnderCursor()?.toUpperCase() || '';
      const doc = ABAP_HELP_DOCS[word];
      if (doc) {
        openSapDialog(
          `F1 ABAP Keyword Documentation — ${word}`,
          `<p><strong>Syntax:</strong></p><pre style="background:#fff; border:1px solid #8ea3bc; padding:8px; font-family:var(--sap-mono)">${escapeHtml(doc.syntax)}</pre><p>${escapeHtml(doc.summary)}</p><pre style="background:#fff; border:1px solid #8ea3bc; padding:8px; font-family:var(--sap-mono)">${escapeHtml(doc.example)}</pre>`
        );
      } else {
        const keys = Object.keys(ABAP_HELP_DOCS).sort();
        const wrap = document.createElement('div');
        wrap.innerHTML = `<div style="display:flex; flex-wrap:wrap; gap:5px; margin-bottom:10px">${keys.map((k) => `<button type="button" class="sap-btn" data-help-kw="${k}">${k}</button>`).join('')}</div><div id="help-detail-box" style="background:#fff; border:1px solid #8ea3bc; padding:8px; min-height:80px">Click a keyword to view ABAP syntax &amp; examples.</div>`;
        wrap.querySelectorAll('[data-help-kw]').forEach((b) =>
          b.addEventListener('click', () => {
            const d = ABAP_HELP_DOCS[b.dataset.helpKw];
            wrap.querySelector('#help-detail-box').innerHTML = `<strong>${b.dataset.helpKw}</strong><br><code style="font-family:var(--sap-mono)">${escapeHtml(d.syntax)}</code><p>${escapeHtml(d.summary)}</p><pre style="margin:0; font-family:var(--sap-mono)">${escapeHtml(d.example)}</pre>`;
          })
        );
        openSapDialog('F1 — ABAP Keyword Reference', wrap);
      }
      break;
    }

    case 'contextInfo': {
      if (!prog) return;
      const analysis = semanticAnalyze(prog.code, { dictionary: state.dictionary, dbTables: localDb.getTables() });
      const syms = analysis.symbols;
      const wrap = document.createElement('div');
      wrap.innerHTML = `<table class="sap-table"><thead><tr><th>Kind</th><th>Name</th><th>Detail</th><th>Line</th></tr></thead><tbody>${[
        ...syms.variables.map((v) => ({ kind: 'DATA', name: v.name, detail: v.type, line: v.line })),
        ...syms.types.map((t) => ({ kind: 'TYPES', name: t.name, detail: 'Local Type', line: t.line })),
        ...syms.forms.map((f) => ({ kind: 'FORM', name: f.name, detail: 'Subroutine', line: f.line })),
        ...syms.classes.map((c) => ({ kind: 'CLASS', name: c.name, detail: c.kind, line: c.line })),
        ...syms.methods.map((m) => ({ kind: 'METHOD', name: m.name, detail: 'Method', line: m.line })),
      ].map((r) => `<tr class="clickable" data-jump-line="${r.line}"><td><strong>${r.kind}</strong></td><td style="font-family:var(--sap-mono)">${escapeHtml(r.name)}</td><td>${escapeHtml(r.detail)}</td><td>${r.line}</td></tr>`).join('') || '<tr><td colspan="4">No local symbols declared.</td></tr>'}</tbody></table>`;
      wrap.querySelectorAll('[data-jump-line]').forEach((row) =>
        row.addEventListener('click', () => {
          const ln = Number(row.dataset.jumpLine);
          elDialog.close();
          editor?.revealLineInCenter(ln);
          editor?.setPosition({ lineNumber: ln, column: 1 });
          editor?.focus();
        })
      );
      openSapDialog(`F2 — Context Outline (${prog.name})`, wrap);
      break;
    }

    case 'snippetLibrary':
    case 'insertPattern': {
      const wrap = document.createElement('div');
      wrap.innerHTML = `<table class="sap-table"><thead><tr><th>Category</th><th>ABAP Pattern / Snippet</th></tr></thead><tbody>${ABAP_PATTERNS.map((p, i) => `<tr class="clickable" data-pat-idx="${i}"><td>${escapeHtml(p.category)}</td><td style="font-family:var(--sap-mono); font-weight:700">${escapeHtml(p.name)}</td></tr>`).join('')}</tbody></table>`;
      wrap.querySelectorAll('[data-pat-idx]').forEach((row) =>
        row.addEventListener('click', () => {
          const pat = ABAP_PATTERNS[Number(row.dataset.patIdx)];
          elDialog.close();
          if (displayMode) return setStatus('Switch to Change mode (Ctrl+1) to insert pattern.', 'warn');
          editor?.executeEdits('sap-pattern', [{ range: editor.getSelection(), text: pat.code }]);
          editor?.focus();
          setStatus(`Inserted pattern: ${pat.name}`, 'ok');
        })
      );
      openSapDialog('F4 / F5 — Insert ABAP Pattern / Snippet', wrap, [{ label: 'Cancel' }]);
      break;
    }

    case 'backNav':
      if (elDialog.open) return elDialog.close();
      if (tabHistory.length > 0) {
        const prev = tabHistory.pop();
        if (state.programs[prev]) return openProgramTab(prev, false);
      }
      setStatus('No previous program in navigation history (F3).', 'info');
      break;
    case 'closeCurrentTab': closeTab(state.activeTab); break;
    case 'cancelAction': closeAllMenus(); if (elDialog.open) elDialog.close(); editor?.focus(); break;
    case 'nextError': if (lastDiagnostics.length) jumpToDiagnostic((currentDiagIndex + 1) % lastDiagnostics.length); break;
    case 'prevError': if (lastDiagnostics.length) jumpToDiagnostic((currentDiagIndex - 1 + lastDiagnostics.length) % lastDiagnostics.length); break;
    case 'foldAll': editor?.getAction('editor.foldAll')?.run(); setStatus('Collapsed all blocks (F7).', 'info'); break;
    case 'unfoldAll': editor?.getAction('editor.unfoldAll')?.run(); setStatus('Expanded all blocks (F8).', 'info'); break;
    case 'toggleWordWrap':
      state.settings.wordWrap = state.settings.wordWrap === 'on' ? 'off' : 'on';
      editor?.updateOptions({ wordWrap: state.settings.wordWrap });
      saveWorkspace(state);
      break;
    case 'toggleExplorer':
      state.settings.showExplorer = !state.settings.showExplorer;
      maximized = false;
      saveWorkspace(state);
      renderAll();
      editor?.layout();
      break;
    case 'toggleBottomPanel':
      elBottomPanel.classList.toggle('collapsed');
      editor?.layout();
      break;
    case 'toggleMaximize':
      maximized = !maximized;
      elBottomPanel.classList.toggle('collapsed', maximized);
      renderAll();
      editor?.layout();
      break;
    case 'focusMenuBar': document.querySelector('.menu-trigger')?.focus(); break;
    case 'fontIncrease':
      state.settings.fontSize = Math.min(24, state.settings.fontSize + 1);
      editor?.updateOptions({ fontSize: state.settings.fontSize });
      saveWorkspace(state);
      elStatusFont.textContent = `${state.settings.fontSize}px`;
      break;
    case 'fontDecrease':
      state.settings.fontSize = Math.max(10, state.settings.fontSize - 1);
      editor?.updateOptions({ fontSize: state.settings.fontSize });
      saveWorkspace(state);
      elStatusFont.textContent = `${state.settings.fontSize}px`;
      break;

    case 'openSettings': {
      let settingsTab = 'editor';
      const renderSettingsDialog = () => {
        const wrap = document.createElement('div');
        const catalog = shortcutManager.getCatalog();
        const dups = shortcutManager.findDuplicates();

        wrap.innerHTML = `
          <div style="display:flex; gap:4px; margin-bottom:10px; padding-bottom:6px; border-bottom:1px solid #9ab0c8">
            <button type="button" class="sap-btn ${settingsTab === 'editor' ? 'sap-btn-primary' : ''}" data-stab="editor">Editor &amp; Pretty Printer</button>
            <button type="button" class="sap-btn ${settingsTab === 'shortcuts' ? 'sap-btn-primary' : ''}" data-stab="shortcuts">Keyboard Shortcuts (${catalog.length})</button>
          </div>
          ${settingsTab === 'editor'
            ? `<div class="sap-form-row"><label>Font Size (px)</label><input id="set-font" type="number" min="10" max="24" value="${state.settings.fontSize}"></div>
                 <div class="sap-form-row"><label>Word Wrap</label><select id="set-wrap"><option value="off" ${state.settings.wordWrap === 'off' ? 'selected' : ''}>Off</option><option value="on" ${state.settings.wordWrap === 'on' ? 'selected' : ''}>On</option></select></div>
                 <div class="sap-form-row"><label>Pretty Printer</label><select id="set-pp"><option value="UPPER" ${state.settings.prettyPrinterCase === 'UPPER' ? 'selected' : ''}>UPPERCASE</option><option value="LOWER" ${state.settings.prettyPrinterCase === 'LOWER' ? 'selected' : ''}>lowercase</option><option value="NONE" ${state.settings.prettyPrinterCase === 'NONE' ? 'selected' : ''}>Keep Case</option></select></div>`
            : `<p style="margin:0 0 6px; font-size:11px; color:#3b4d61">
                   Windows browsers (Chrome/Edge) reserve certain function keys (e.g. <strong>F11</strong> Fullscreen, <strong>F12</strong> DevTools, <strong>F5</strong> Reload). Both classic SAP keys and conflict-free <strong>Working Alt Shortcuts</strong> are supported below:
                 </p>
                 ${dups.length ? `<div style="margin-bottom:6px; padding:4px 6px; background:#fdecec; border:1px solid #d66; color:#9e1111">Duplicate shortcuts detected: ${dups.map((d) => `${d.combo} (${d.actions.join(', ')})`).join('; ')}</div>` : ''}
                 <div style="max-height:290px; overflow:auto">
                   <table class="sap-table">
                     <thead><tr><th>Action</th><th>SAP Original</th><th>Working Alt</th><th>Conflict Status</th><th>Customize</th></tr></thead>
                     <tbody>
                       ${catalog
              .map((c) => {
                const badge =
                  c.conflict === 'OK'
                    ? '<span style="color:#11662c; font-weight:700">✔ OK</span>'
                    : c.conflict === 'MACOS_OS'
                      ? '<span style="color:#c61a1a; font-weight:700" title="' + escapeHtml(c.note) + '">⚠ OS/Browser</span>'
                      : c.conflict === 'BROWSER'
                        ? '<span style="color:#b87c00; font-weight:700" title="' + escapeHtml(c.note) + '">⚠ Browser Reserved</span>'
                        : '<span style="color:#004b93" title="' + escapeHtml(c.note) + '">ℹ Function Key</span>';
                return `<tr>
                             <td><strong>${escapeHtml(c.label)}</strong></td>
                             <td style="font-family:var(--sap-mono)">${escapeHtml(formatShortcutForDisplay(c.sapShortcut))}</td>
                             <td style="font-family:var(--sap-mono); font-weight:700">${escapeHtml(c.currentAlt || '—')}</td>
                             <td>${badge}</td>
                             <td><button type="button" class="mini-btn" data-rec-act="${escapeHtml(c.action)}">Change</button></td>
                           </tr>`;
              })
              .join('')}
                     </tbody>
                   </table>
                 </div>
                 <div id="sc-record-msg" style="margin-top:6px; font-size:11.5px; color:#004b93"></div>`
          }
        `;

        wrap.querySelectorAll('[data-stab]').forEach((b) =>
          b.addEventListener('click', () => {
            settingsTab = b.dataset.stab;
            renderSettingsDialog();
          })
        );

        wrap.querySelectorAll('[data-rec-act]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const act = btn.dataset.recAct;
            const msgEl = wrap.querySelector('#sc-record-msg');
            msgEl.textContent = `Press the new key combination for "${ACTION_LABELS[act] || act}" (or Esc to cancel)...`;
            const onRec = (ev) => {
              ev.preventDefault();
              ev.stopPropagation();
              if (ev.key === 'Escape') {
                window.removeEventListener('keydown', onRec, true);
                msgEl.textContent = 'Cancelled.';
                return;
              }
              const combo = eventToShortcutString(ev);
              if (!combo) return;
              cleanupRec();
              const res = shortcutManager.setCustomShortcut(act, combo);
              if (!res.ok) {
                msgEl.style.color = '#c61a1a';
                msgEl.textContent = res.error;
              } else {
                state.customShortcuts = { ...shortcutManager.customShortcuts };
                saveWorkspace(state);
                setStatus(`Assigned "${res.combo}" to ${ACTION_LABELS[act] || act}.`, 'ok');
                renderSettingsDialog();
              }
            };
            const cleanupRec = () => {
              window.removeEventListener('keydown', onRec, true);
              elDialog.removeEventListener('close', cleanupRec);
            };
            window.addEventListener('keydown', onRec, true);
            elDialog.addEventListener('close', cleanupRec, { once: true });
          });
        });

        openSapDialog(
          'Utilities → Settings & Keyboard Shortcuts',
          wrap,
          settingsTab === 'editor'
            ? [
              { label: 'Cancel' },
              {
                label: 'Save',
                primary: true,
                onClick: () => {
                  state.settings.fontSize = Number(wrap.querySelector('#set-font').value) || 13;
                  state.settings.wordWrap = wrap.querySelector('#set-wrap').value;
                  state.settings.prettyPrinterCase = wrap.querySelector('#set-pp').value;
                  editor?.updateOptions({ fontSize: state.settings.fontSize, wordWrap: state.settings.wordWrap });
                  saveWorkspace(state);
                  renderAll();
                  elDialog.close();
                },
              },
            ]
            : [
              {
                label: 'Test All',
                onClick: () => {
                  elDialog.close();
                  shortcutTestCentre.openTestCentre();
                },
              },
              {
                label: 'Reset Shortcuts',
                onClick: () => {
                  shortcutManager.resetCustomShortcuts();
                  state.customShortcuts = {};
                  saveWorkspace(state);
                  setStatus('Restored default keyboard shortcuts.', 'ok');
                  renderSettingsDialog();
                },
              },
              { label: 'Close', primary: true },
            ]
        );
      };
      renderSettingsDialog();
      break;
    }

    case 'openKeybindings': {
      const wrap = document.createElement('div');
      const map = state.fkeyContexts[currentContext];
      wrap.innerHTML = ['F5', 'F6', 'F7', 'F8', 'F9', 'F10', 'F11', 'F12']
        .map((fk) => `<div class="sap-form-row"><label><strong>${fk}</strong> (${currentContext})</label><select data-fk-s="${fk}">${CONFIGURABLE_ACTIONS.map((a) => `<option value="${a}" ${map[fk] === a ? 'selected' : ''}>${ACTION_LABELS[a]}</option>`).join('')}</select></div>`)
        .join('');
      openSapDialog('Function Key Configuration', wrap, [
        { label: 'Reset Defaults', onClick: () => { state.fkeyContexts = structuredClone(DEFAULT_FKEY_CONTEXTS); saveWorkspace(state); updateFkeyToolbarLabels(); elDialog.close(); } },
        { label: 'Save', primary: true, onClick: () => { wrap.querySelectorAll('[data-fk-s]').forEach((s) => { state.fkeyContexts[currentContext][s.dataset.fkS] = s.value; }); saveWorkspace(state); updateFkeyToolbarLabels(); elDialog.close(); } },
      ]);
      break;
    }

    case 'openSamplesDialog': {
      const wrap = document.createElement('div');
      wrap.innerHTML = `<table class="sap-table"><thead><tr><th>Program</th><th>Package</th><th>Topic</th></tr></thead><tbody>${SAMPLE_PROGRAMS.map((s) => `<tr class="clickable" data-sample="${escapeHtml(s.name)}"><td style="font-family:var(--sap-mono); font-weight:700">${escapeHtml(s.name)}</td><td>${escapeHtml(s.package)}</td><td>${escapeHtml(s.description)}</td></tr>`).join('')}</tbody></table>`;
      wrap.querySelectorAll('[data-sample]').forEach((r) =>
        r.addEventListener('click', () => {
          const name = r.dataset.sample;
          if (!state.programs[name]) {
            const s = SAMPLE_PROGRAMS.find((x) => x.name === name);
            state.programs[name] = { ...s, activeCode: s.code, updatedAt: new Date().toISOString() };
          }
          elDialog.close();
          openProgramTab(name);
        })
      );
      openSapDialog('Sample ABAP Programs (15 Topics)', wrap, [{ label: 'Close' }]);
      break;
    }

    case 'resetSamples':
      for (const s of SAMPLE_PROGRAMS) {
        state.programs[s.name] = { ...s, activeCode: s.code, updatedAt: new Date().toISOString() };
        if (models.has(s.name)) models.get(s.name).setValue(s.code);
      }
      saveWorkspace(state);
      renderAll();
      setStatus('Restored all 15 default sample ABAP programs.', 'ok');
      break;

    case 'exportAbap': {
      if (!prog) return;
      const blob = new Blob([prog.code], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${prog.name.toLowerCase()}.abap`;
      a.click();
      URL.revokeObjectURL(url);
      break;
    }
    case 'importAbap': elFileInput.click(); break;
    case 'printProgram': {
      if (!prog) return;
      const w = window.open('', '_blank', 'width=820,height=640');
      if (w) { w.document.write(`<title>${escapeHtml(prog.name)}</title><pre style="font-family:Courier New,monospace; font-size:12px">${escapeHtml(prog.code)}</pre>`); w.document.close(); w.print(); }
      break;
    }
    case 'systemStatus':
      openSapDialog('System: Status', `<table class="sap-table"><tbody><tr><td><strong>Engine</strong></td><td>Local Modular ABAP Lexer / AST Parser / Interpreter / Debugger</td></tr><tr><td><strong>Database</strong></td><td>Local SQLite Learning Database (Not SAP HANA)</td></tr><tr><td><strong>Programs</strong></td><td>${Object.keys(state.programs).length}</td></tr><tr><td><strong>Local Tables</strong></td><td>${Object.keys(localDb.getTables()).join(', ')}</td></tr></tbody></table>`);
      break;
    case 'backupDatabase': {
      fetch('/api/backup', { method: 'POST' })
        .then((r) => r.json())
        .then((res) => {
          if (res.ok) {
            setStatus(`SQLite backup saved: ${res.filename} (${res.bytes} bytes, integrity: ${res.integrity})`, 'ok');
            openSapDialog(
              'Local SQLite Backup Created',
              `<p>Verified backup saved locally:</p><p style="font-family:var(--sap-mono); font-size:11.5px; word-break:break-all">${escapeHtml(res.path)}</p><p>Size: <strong>${res.bytes} bytes</strong> · SQLite Integrity: <strong>${escapeHtml(res.integrity)}</strong></p>`
            );
          } else {
            setStatus(`Backup failed: ${res.error || 'Unknown error'}`, 'err');
          }
        })
        .catch((err) => setStatus(`Backup failed: ${err.message}`, 'err'));
      break;
    }
    case 'clearStorage':
      openSapDialog('Reset Local Workspace', '<p>Reset all local programs, tables, and logs to defaults?</p>', [
        { label: 'Cancel' },
        { label: 'Reset', primary: true, onClick: () => { Object.assign(state, resetWorkspaceStorage()); for (const m of models.values()) m.dispose(); models.clear(); elDialog.close(); openProgramTab(state.activeTab, false); } },
      ]);
      break;
    case 'showWindowsShortcutsGuide':
    case 'showMacFnGuide':
      openSapDialog('Windows Function Keys & Shortcuts', `<p>On Windows, press <strong>F1..F12</strong> directly (or <strong>Ctrl+1/2/3</strong>, <strong>Ctrl+F1/F2/F3</strong>, <strong>Ctrl+Shift+1..9</strong>) or click toolbar buttons. Execute: <strong>Ctrl+Enter</strong> (or ▶ Execute button). Debug: <strong>Ctrl+Shift+D</strong> (or 🐞 Debug button). F8 remains <strong>Unfold All</strong>. On laptops with Media-Key mode enabled, hold <strong>Fn</strong> or toggle Fn-Lock.</p>`);
      break;
    case 'openShortcutsReference': {
      const catalog = shortcutManager.getCatalog();
      const categories = ['All', ...new Set(catalog.map((c) => c.category || 'General'))];
      let activeCat = 'All';
      let query = '';

      const wrap = document.createElement('div');
      wrap.className = 'sap-shortcuts-ref';
      wrap.innerHTML = `
        <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap; margin-bottom:8px">
          <input type="search" id="sc-ref-search" placeholder="Filter shortcuts by action, key, or description..." style="flex:1; min-width:210px; height:24px; padding:2px 6px; border:1px solid #7e9ab8; font-size:12px">
          <div id="sc-ref-cats" style="display:flex; gap:4px; flex-wrap:wrap">
            ${categories.map((cat) => `<button type="button" class="mini-btn ${cat === 'All' ? 'sap-btn-primary' : ''}" data-sc-cat="${escapeHtml(cat)}">${escapeHtml(cat)}</button>`).join('')}
          </div>
        </div>
        <div style="max-height:310px; overflow:auto; border:1px solid #9ab0c8">
          <table class="sap-table" id="sc-ref-table" style="margin:0">
            <thead>
              <tr>
                <th style="width:165px">Action</th>
                <th style="width:110px">Primary Key</th>
                <th style="width:110px">Alt / Alias</th>
                <th style="width:130px">Category</th>
                <th style="width:95px">Status</th>
              </tr>
            </thead>
            <tbody id="sc-ref-tbody"></tbody>
          </table>
        </div>
        <div id="sc-hover-detail" class="sap-shortcuts-hover-bar">
          <strong>Hover over any shortcut above</strong> to see its full description, context, and Windows/Browser compatibility note.
        </div>
      `;

      const tbody = wrap.querySelector('#sc-ref-tbody');
      const hoverBox = wrap.querySelector('#sc-hover-detail');
      const searchEl = wrap.querySelector('#sc-ref-search');

      const showDetail = (item) => {
        const primary = formatShortcutForDisplay(item.sapShortcut);
        const alt = item.currentAlt || '—';
        hoverBox.innerHTML = `
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:3px">
            <strong>${escapeHtml(item.label)} <span style="color:#4b6584; font-weight:400">(${escapeHtml(item.id)} · ${escapeHtml((item.contexts || ['GLOBAL']).join(', '))})</span></strong>
            <span><kbd class="sc-kbd">${escapeHtml(primary)}</kbd> ${alt !== '—' ? ` / <kbd class="sc-kbd">${escapeHtml(alt)}</kbd>` : ''}</span>
          </div>
          <div style="font-size:12px; color:#102a43; margin-bottom:2px">${escapeHtml(item.description || item.note || '')}</div>
          <div style="font-size:11px; color:#486581"><em>Note:</em> ${escapeHtml(item.note || 'No known conflicts.')}</div>
        `;
      };

      const renderRows = () => {
        const q = query.trim().toLowerCase();
        const filtered = catalog.filter((item) => {
          if (activeCat !== 'All' && (item.category || 'General') !== activeCat) return false;
          if (!q) return true;
          const hay = `${item.id} ${item.label} ${item.sapShortcut} ${item.currentAlt} ${item.category} ${item.description} ${item.note}`.toLowerCase();
          return hay.includes(q);
        });

        tbody.innerHTML = filtered.length
          ? filtered
            .map((c) => {
              const primary = formatShortcutForDisplay(c.sapShortcut);
              const tooltip = `${c.label} (${primary}${c.currentAlt ? ' / ' + c.currentAlt : ''}) — ${c.description || c.note}`;
              const badge =
                c.conflict === 'OK'
                  ? '<span style="color:#11662c; font-weight:700">✔ OK</span>'
                  : c.conflict === 'MACOS_OS'
                    ? '<span style="color:#c61a1a; font-weight:700">⚠ OS/Browser</span>'
                    : c.conflict === 'BROWSER'
                      ? '<span style="color:#b87c00; font-weight:700">⚠ Browser</span>'
                      : '<span style="color:#004b93">ℹ F-Key</span>';
              return `<tr class="sc-ref-row" tabindex="0" data-sc-id="${escapeHtml(c.id)}" title="${escapeHtml(tooltip)}">
                <td><strong>${escapeHtml(c.label)}</strong></td>
                <td><kbd class="sc-kbd">${escapeHtml(primary)}</kbd></td>
                <td>${c.currentAlt ? `<kbd class="sc-kbd sc-kbd-alt">${escapeHtml(c.currentAlt)}</kbd>` : '—'}</td>
                <td style="font-size:11px; color:#334e68">${escapeHtml(c.category || 'General')}</td>
                <td>${badge}</td>
              </tr>`;
            })
            .join('')
          : '<tr><td colspan="5" style="text-align:center; padding:12px; color:#52606d">No shortcuts match your filter.</td></tr>';

        tbody.querySelectorAll('.sc-ref-row').forEach((row) => {
          const item = catalog.find((c) => c.id === row.dataset.scId);
          if (!item) return;
          row.addEventListener('mouseenter', () => showDetail(item));
          row.addEventListener('focus', () => showDetail(item));
        });
      };

      wrap.querySelectorAll('[data-sc-cat]').forEach((btn) => {
        btn.addEventListener('click', () => {
          activeCat = btn.dataset.scCat;
          wrap.querySelectorAll('[data-sc-cat]').forEach((b) => b.classList.toggle('sap-btn-primary', b.dataset.scCat === activeCat));
          renderRows();
        });
      });

      searchEl.addEventListener('input', () => {
        query = searchEl.value;
        renderRows();
      });

      renderRows();
      if (catalog.length) showDetail(catalog[0]);

      openSapDialog(`Keyboard Shortcuts Reference (${catalog.length} Shortcuts — Hover for Descriptions)`, wrap, [
        {
          label: 'Customize Shortcuts',
          onClick: () => {
            elDialog.close();
            dispatchAction('openSettings');
            setTimeout(() => document.querySelector('[data-stab="shortcuts"]')?.click(), 20);
          },
        },
        {
          label: 'Test All',
          onClick: () => {
            elDialog.close();
            shortcutTestCentre.openTestCentre();
          },
        },
        { label: 'Close', primary: true },
      ]);
      break;
    }
    case 'aboutDialog':
      openSapDialog('About SAP GUI ABAP IDE', `<p><strong>Classic SAP GUI ABAP Coding &amp; Execution IDE</strong><br>Full local ABAP compiler/interpreter, Open SQL learning DB, interactive debugger, and SE38/SE80/SE11/SE16/SE37/SE24/SE93/ST22/SM12/SM50 workspaces.</p>`);
      break;
  }
}

function getWordUnderCursor() {
  if (!editor) return '';
  const pos = editor.getPosition();
  const model = editor.getModel();
  if (!pos || !model) return '';
  return model.getWordAtPosition(pos)?.word || '';
}

elCmdInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { e.preventDefault(); dispatchAction('execCommand'); }
});

elFileInput.addEventListener('change', async () => {
  const file = elFileInput.files?.[0];
  if (!file) return;
  const text = await file.text();
  const baseName = file.name.replace(/\.[^.]+$/, '').toUpperCase().replace(/[^A-Z0-9_]/g, '_') || 'Z_IMPORTED';
  state.programs[baseName] = { name: baseName, package: '$TMP', description: `Imported ${file.name}`, code: text, active: false, updatedAt: new Date().toISOString() };
  saveWorkspace(state);
  openProgramTab(baseName);
  elFileInput.value = '';
});

function setupSplitters() {
  const vResizer = document.getElementById('v-resizer');
  const hResizer = document.getElementById('h-resizer');
  vResizer.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = elExplorer.getBoundingClientRect().width;
    const onMove = (ev) => { state.settings.explorerWidth = Math.max(150, Math.min(440, Math.round(startW + ev.clientX - startX))); elExplorer.style.width = `${state.settings.explorerWidth}px`; editor?.layout(); };
    const onUp = () => { window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); saveWorkspace(state); };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  });
  hResizer.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    elBottomPanel.classList.remove('collapsed');
    const startY = e.clientY;
    const startH = elBottomPanel.getBoundingClientRect().height;
    const onMove = (ev) => { state.settings.bottomHeight = Math.max(70, Math.min(450, Math.round(startH - (ev.clientY - startY)))); elBottomPanel.style.height = `${state.settings.bottomHeight}px`; editor?.layout(); };
    const onUp = () => { window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); saveWorkspace(state); };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  });
}

function initMonaco() {
  window.require.config({ paths: { vs: 'https://cdn.jsdelivr.net/npm/monaco-editor@0.52.2/min/vs' } });
  window.require(['vs/editor/editor.main'], (monaco) => {
    monacoApi = monaco;
    registerAbapLanguage(monaco, {
      getLanguageMode: () => getLanguageMode(),
      getDictionary: () => state.dictionary,
      getDbTables: () => localDb?.tables || null,
    });

    editor = monaco.editor.create(document.getElementById('editor-container'), {
      model: getOrCreateModel(state.activeTab),
      language: 'abap',
      theme: 'sap-gui-classic',
      fontFamily: "'Courier New', Consolas, Menlo, monospace",
      fontSize: state.settings.fontSize,
      lineNumbers: 'on',
      glyphMargin: true, // Breakpoint gutter
      minimap: { enabled: false },
      scrollBeyondLastLine: false,
      automaticLayout: true,
      folding: true,
      matchBrackets: 'always',
      autoIndent: 'full',
      tabSize: state.settings.indentSize,
      insertSpaces: true,
      wordWrap: state.settings.wordWrap,
      contextmenu: false,
      quickSuggestions: { other: true, comments: false, strings: false },
      quickSuggestionsDelay: 120,
      suggestOnTriggerCharacters: true,
      wordBasedSuggestions: 'off',
      acceptSuggestionOnCommitCharacter: false,
      acceptSuggestionOnEnter: 'on',
      tabCompletion: 'off',
      scrollbar: { verticalScrollbarSize: 13, horizontalScrollbarSize: 13 },
    });

    editor.onDidChangeCursorPosition((e) => { elStatusCursor.textContent = `Ln ${e.position.lineNumber}, Col ${e.position.column}`; });
    editor.onDidFocusEditorText(() => setContext(displayMode ? 'DISPLAY' : 'CHANGE'));

    // Click on left glyph margin toggles breakpoint
    editor.onMouseDown((e) => {
      if (e.target.type === monaco.editor.MouseTargetType.GUTTER_GLYPH_MARGIN) {
        const ln = e.target.position?.lineNumber;
        const prog = getActiveProgram();
        if (ln && prog) {
          const bps = getBreakpoints(prog.name);
          if (bps.has(ln)) {
            bps.delete(ln);
            delete getCondBreakpoints(prog.name)[ln];
            activeDebugger?.breakpoints.delete(ln);
          } else {
            bps.add(ln);
            activeDebugger?.breakpoints.add(ln);
          }
          updateEditorDecorations();
          setStatus(bps.has(ln) ? `Breakpoint set on line ${ln}.` : `Breakpoint removed from line ${ln}.`, 'info');
        }
      }
    });

    editor.onKeyDown((e) => {
      if (e.browserEvent.key === 'Insert') elStatusIns.textContent = elStatusIns.textContent === 'INS' ? 'OVR' : 'INS';
    });

    document.getElementById('editor-container').addEventListener('contextmenu', (e) => {
      e.preventDefault();
      closeAllMenus();
      elContextMenu.hidden = false;
      elContextMenu.style.left = `${Math.min(e.clientX, window.innerWidth - 230)}px`;
      elContextMenu.style.top = `${Math.min(e.clientY, window.innerHeight - 280)}px`;
    });

    // Bind SAP GUI shortcut overrides directly into Monaco so Monaco never swallows F1/F2/F3/Ctrl+F3/F8
    shortcutManager.bindToMonacoEditor(editor, monaco);

    syncActiveProgramMode(false);
    renderAll();
    updateEditorDecorations();
    runSyntaxCheck(false);
    editor.focus();
  });
}

const shortcutManager = installKeybindings({
  getContext: () => (currentContext === 'CHANGE' ? 'EDITOR' : currentContext),
  getFkeyBindings: (ctx) => state.fkeyContexts[ctx === 'CHANGE' ? 'EDITOR' : ctx] || DEFAULT_FKEY_CONTEXTS.EDITOR,
  customShortcuts: state.customShortcuts || {},
  dispatchAction,
});

const shortcutTestCentre = createShortcutTestCentre({
  shortcutManager,
  getAppState: () => ({
    displayMode,
    wordWrap: state.settings.wordWrap,
    showExplorer: state.settings.showExplorer,
    maximized,
    fontSize: state.settings.fontSize,
    lastOutputCount: elOutputList.querySelectorAll('.sap-list-line').length,
    debuggerActive: Boolean(activeDebugger && activeDebugger.status === 'PAUSED'),
    lastCheckRan: elMessagesList.children.length > 0,
  }),
  openSapDialog,
  closeDialog: () => elDialog.close(),
  escapeHtml,
});

setupSplitters();
applyPlatformShortcutLabels(document);
renderAll();
initMonaco();

// Hydrate from local SQLite server if available
loadWorkspaceFromServer().then((serverState) => {
  if (serverState && serverState.programs) {
    Object.assign(state, serverState);
    localDb.tables = structuredClone(state.localTables);
    if (editor && monacoApi && state.programs[state.activeTab]) {
      for (const m of models.values()) m.dispose();
      models.clear();
      editor.setModel(getOrCreateModel(state.activeTab));
    }
    if (serverState.customShortcuts) {
      shortcutManager.customShortcuts = { ...serverState.customShortcuts };
    }
    syncActiveProgramMode(false);
    renderAll();
    runSyntaxCheck(false);
  }
});
