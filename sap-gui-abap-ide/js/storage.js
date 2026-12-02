import { SAMPLE_PROGRAMS, DEFAULT_FUNCTION_MODULES, DEFAULT_DICTIONARY, DEFAULT_TCODES } from './samples.js';
import { DEFAULT_LOCAL_TABLES } from './engine/localDb.js';

const STORAGE_KEY = 'sap_gui_abap_ide_v2';

export const DEFAULT_SETTINGS = {
  fontSize: 13,
  wordWrap: 'off',
  prettyPrinterCase: 'UPPER',
  indentSize: 2,
  showExplorer: true,
  explorerWidth: 240,
  bottomHeight: 165,
};

export const DEFAULT_FKEY_CONTEXTS = {
  EDITOR: {
    F5: 'snippetLibrary',
    F6: 'toggleWordWrap',
    F7: 'foldAll',
    F8: 'unfoldAll',
    F9: 'toggleExplorer',
    F10: 'focusMenuBar',
    F11: 'toggleMaximize',
    F12: 'cancelAction',
  },
  DISPLAY: {
    F5: 'nextError',
    F6: 'prevError',
    F7: 'foldAll',
    F8: 'unfoldAll',
    F9: 'toggleExplorer',
    F10: 'focusMenuBar',
    F11: 'toggleMaximize',
    F12: 'cancelAction',
  },
  CHECK_RESULTS: {
    F5: 'nextError',
    F6: 'prevError',
    F7: 'syntaxCheck',
    F8: 'activateProgram',
    F9: 'toggleExplorer',
    F10: 'focusMenuBar',
    F11: 'toggleBottomPanel',
    F12: 'cancelAction',
  },
};

export function createDefaultWorkspace() {
  const programs = {};
  for (const s of SAMPLE_PROGRAMS) {
    programs[s.name] = {
      name: s.name,
      package: s.package || '$TMP',
      description: s.description,
      code: s.code,
      activeCode: s.code,
      active: true,
      updatedAt: new Date().toISOString(),
    };
  }
  return {
    programs,
    packages: ['$TMP', 'ZLEARN_BASICS', 'ZLEARN_DATA', 'ZLEARN_SQL', 'ZLEARN_OO'],
    openTabs: ['Z_01_HELLO_WORLD', 'Z_07_INTERNAL_TABLES', 'Z_09_OPEN_SQL'],
    activeTab: 'Z_01_HELLO_WORLD',
    settings: { ...DEFAULT_SETTINGS },
    fkeyContexts: structuredClone(DEFAULT_FKEY_CONTEXTS),
    customShortcuts: {},
    cmdHistory: ['SE38', 'SE80', 'SE11', 'SE16', 'SE37', 'SE24', 'ST22', 'SM12', 'SM50'],
    localTables: structuredClone(DEFAULT_LOCAL_TABLES),
    dictionary: structuredClone(DEFAULT_DICTIONARY),
    functionModules: structuredClone(DEFAULT_FUNCTION_MODULES),
    tcodes: structuredClone(DEFAULT_TCODES),
    dumps: [], // ST22 Runtime Errors
    locks: [], // SM12 Local Lock Simulation
    execHistory: [], // SM50 Local Execution Monitor
  };
}

function hydrateWorkspace(parsed) {
  const def = createDefaultWorkspace();
  if (!parsed || !parsed.programs || Object.keys(parsed.programs).length === 0) return def;
  return {
    ...def,
    ...parsed,
    settings: { ...DEFAULT_SETTINGS, ...(parsed.settings || {}) },
    fkeyContexts: {
      EDITOR: { ...DEFAULT_FKEY_CONTEXTS.EDITOR, ...(parsed.fkeyContexts?.EDITOR || {}) },
      DISPLAY: { ...DEFAULT_FKEY_CONTEXTS.DISPLAY, ...(parsed.fkeyContexts?.DISPLAY || {}) },
      CHECK_RESULTS: { ...DEFAULT_FKEY_CONTEXTS.CHECK_RESULTS, ...(parsed.fkeyContexts?.CHECK_RESULTS || {}) },
    },
    openTabs: Array.isArray(parsed.openTabs) && parsed.openTabs.length > 0 ? parsed.openTabs : [Object.keys(parsed.programs)[0]],
    activeTab: parsed.programs[parsed.activeTab] ? parsed.activeTab : Object.keys(parsed.programs)[0],
  };
}

export function loadWorkspaceSync() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return hydrateWorkspace(JSON.parse(raw));
  } catch {
    // ignore
  }
  return createDefaultWorkspace();
}

export async function loadWorkspaceFromServer() {
  try {
    const res = await fetch('/api/workspace');
    if (res.ok) {
      const data = await res.json();
      if (data && data.programs) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
        return hydrateWorkspace(data);
      }
    }
  } catch {
    // Offline or static-only mode: fall back to localStorage
  }
  return loadWorkspaceSync();
}

let saveTimer = null;
export function saveWorkspace(state) {
  try {
    const payload = {
      programs: state.programs,
      packages: state.packages,
      openTabs: state.openTabs,
      activeTab: state.activeTab,
      settings: state.settings,
      fkeyContexts: state.fkeyContexts,
      customShortcuts: state.customShortcuts || {},
      cmdHistory: (state.cmdHistory || []).slice(0, 25),
      localTables: state.localTables,
      dictionary: state.dictionary,
      functionModules: state.functionModules,
      tcodes: state.tcodes,
      dumps: (state.dumps || []).slice(0, 50),
      locks: state.locks || [],
      execHistory: (state.execHistory || []).slice(0, 50),
      certProgress: state.certProgress || null,
      cdsObjects: state.cdsObjects || null,
      rapBdefs: state.rapBdefs || null,
      authContext: state.authContext || null,
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      fetch('/api/workspace', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }).catch(() => {});
    }, 150);
    return true;
  } catch {
    return false;
  }
}

export function resetWorkspaceStorage() {
  localStorage.removeItem(STORAGE_KEY);
  fetch('/api/workspace', { method: 'DELETE' }).catch(() => {});
  return createDefaultWorkspace();
}
