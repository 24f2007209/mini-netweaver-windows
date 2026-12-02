/**
 * Central Authoritative SAP GUI Keyboard Shortcut Registry & Manager.
 *
 * - Single document-level capture listener (prevents duplicate registrations).
 * - Unifies ALL 32 discovered application shortcuts with unique IDs, enabled state,
 *   context restrictions, OS/Browser conflict metadata, and conflict-free alternatives.
 * - Captures full KeyboardEvent telemetry (key, code, ctrlKey, shiftKey, altKey, metaKey, repeat).
 * - Bridges Monaco Editor commands so Monaco never hijacks SAP GUI shortcuts when focused.
 */

export const ACTION_LABELS = {
  toggleDisplayChange: 'Display / Change',
  syntaxCheck: 'Syntax Check',
  activateProgram: 'Activate',
  prettyPrinter: 'Pretty Printer',
  showHelp: 'ABAP Help',
  contextInfo: 'Context / Outline',
  backNav: 'Back',
  closeCurrentTab: 'Exit / Close Tab',
  insertPattern: 'Pattern / F4',
  snippetLibrary: 'Snippet',
  toggleWordWrap: 'Wrap',
  foldAll: 'Fold All',
  unfoldAll: 'Unfold All',
  toggleExplorer: 'Explorer',
  focusMenuBar: 'Focus Menu Bar',
  toggleMaximize: 'Maximize',
  cancelAction: 'Cancel / Close Dialog',
  executeProgram: 'Execute',
  debugProgram: 'Debug',
  saveProgram: 'Save',
  newProgram: 'New Program',
  openProgram: 'Open Program',
  printProgram: 'Print',
  find: 'Find',
  replace: 'Find & Replace',
  gotoLine: 'Go to Line',
  undo: 'Undo',
  redo: 'Redo',
  triggerSuggest: 'Code Completion',
  toggleComment: 'Comment / Uncomment',
  fontIncrease: 'Increase Font Size',
  fontDecrease: 'Decrease Font Size',
  nextError: 'Next Syntax Message',
  prevError: 'Previous Syntax Message',
  toggleBottomPanel: 'Toggle Messages Panel',
};

export const CONFIGURABLE_ACTIONS = [
  'insertPattern',
  'snippetLibrary',
  'toggleWordWrap',
  'foldAll',
  'unfoldAll',
  'toggleExplorer',
  'focusMenuBar',
  'toggleMaximize',
  'cancelAction',
  'nextError',
  'prevError',
  'syntaxCheck',
  'activateProgram',
  'toggleBottomPanel',
  'prettyPrinter',
  'saveProgram',
];

/**
 * Authoritative Registry of ALL 32 Discovered Shortcuts.
 * Preserves all existing SAP GUI mappings (including F8 = Unfold All).
 */
export const DEFAULT_SHORTCUT_CATALOG = [
  { id: 'SC_01', category: 'Core ABAP Workflow', action: 'toggleDisplayChange', sapShortcut: 'Ctrl+1', altShortcut: 'Ctrl+F1', contexts: ['GLOBAL'], conflict: 'OK', description: 'Toggles the active program tab between read-only Display Mode (CTX: DISPLAY) and editable Change Mode (CTX: CHANGE). Mode is preserved independently per tab.', note: 'Primary conflict-free shortcut Ctrl+1 (classic SAP Ctrl+F1 also works directly on Windows)' },
  { id: 'SC_02', category: 'Core ABAP Workflow', action: 'syntaxCheck', sapShortcut: 'Ctrl+2', altShortcut: 'Ctrl+F2', contexts: ['GLOBAL'], conflict: 'OK', description: 'Runs the local ABAP lexer, AST parser, semantic analyzer, and ABAP Cloud rules on the active program, highlighting errors and warnings in the editor and bottom panel.', note: 'Primary conflict-free shortcut Ctrl+2 (classic SAP Ctrl+F2 also works directly on Windows)' },
  { id: 'SC_03', category: 'Core ABAP Workflow', action: 'activateProgram', sapShortcut: 'Ctrl+3', altShortcut: 'Ctrl+F3', contexts: ['GLOBAL'], conflict: 'OK', description: 'Validates syntax and semantics; if 0 errors are found, marks the program Active and persists the active version to local SQLite storage.', note: 'Primary conflict-free shortcut Ctrl+3 (classic SAP Ctrl+F3 also works directly on Windows)' },
  { id: 'SC_04', category: 'Core ABAP Workflow', action: 'prettyPrinter', sapShortcut: 'Shift+F1', altShortcut: 'Alt+Shift+F', contexts: ['EDITOR'], conflict: 'FN_KEY', description: 'Auto-formats ABAP source code with block indentation and configured keyword casing (UPPER/LOWER/Keep) without adding boilerplate.', note: 'Works directly on Windows; Alt+Shift+F alternative available' },
  { id: 'SC_05', category: 'Navigation & View', action: 'showHelp', sapShortcut: 'F1', altShortcut: 'Ctrl+Shift+H', contexts: ['GLOBAL'], conflict: 'BROWSER', description: 'Opens context-sensitive ABAP Keyword Help documentation for the ABAP keyword under your cursor.', note: 'Chrome/Edge/Monaco intercept F1; use Ctrl+Shift+H if needed' },
  { id: 'SC_06', category: 'Navigation & View', action: 'contextInfo', sapShortcut: 'F2', altShortcut: 'Ctrl+Shift+I', contexts: ['GLOBAL'], conflict: 'FN_KEY', description: 'Opens the Context Outline showing local DATA, TYPES, FORM, CLASS, and METHOD declarations with click-to-jump navigation.', note: 'Monaco binds F2 to Rename; overridden here' },
  { id: 'SC_07', category: 'Navigation & View', action: 'backNav', sapShortcut: 'F3', altShortcut: 'Alt+ArrowLeft', contexts: ['GLOBAL'], conflict: 'BROWSER', description: 'Closes the active SAP dialog or navigates back to the previously visited program tab.', note: 'Chrome/Edge bind F3 to Find Next' },
  { id: 'SC_08', category: 'Navigation & View', action: 'closeCurrentTab', sapShortcut: 'Shift+F3', altShortcut: 'Alt+Shift+W', contexts: ['GLOBAL'], conflict: 'BROWSER', description: 'Closes the currently active program tab (the program remains saved in the left Explorer).', note: 'Chrome/Edge bind Shift+F3 to Find Previous' },
  { id: 'SC_09', category: 'Editing & Code Assistance', action: 'insertPattern', sapShortcut: 'F4', altShortcut: 'Ctrl+Shift+4', contexts: ['EDITOR'], conflict: 'FN_KEY', description: 'Opens the Insert ABAP Pattern dialog to insert ready-made ABAP templates (SELECT, LOOP AT, CLASS, TRY/CATCH, etc.) at the cursor.', note: 'Works directly on Windows; Ctrl+Shift+4 alternative available' },
  { id: 'SC_10', category: 'Editing & Code Assistance', action: 'snippetLibrary', sapShortcut: 'F5', altShortcut: 'Ctrl+Shift+5', contexts: ['EDITOR'], conflict: 'BROWSER', description: 'Opens the ABAP Snippet Library to quickly insert common code blocks into the active editor.', note: 'Chrome/Edge bind F5 to Reload; intercepted when webpage has focus' },
  { id: 'SC_11', category: 'Navigation & View', action: 'toggleWordWrap', sapShortcut: 'F6', altShortcut: 'Ctrl+Shift+6', contexts: ['GLOBAL'], conflict: 'BROWSER', description: 'Toggles soft word wrapping on or off in the ABAP source editor and saves the setting.', note: 'Chrome/Edge bind F6 to Address Bar; intercepted when webpage has focus' },
  { id: 'SC_12', category: 'Navigation & View', action: 'foldAll', sapShortcut: 'F7', altShortcut: 'Ctrl+Shift+7', contexts: ['GLOBAL'], conflict: 'FN_KEY', description: 'Collapses all foldable ABAP code blocks (IF, LOOP, FORM, CLASS, METHOD, TRY) for high-level code overview.', note: 'Works directly on Windows; Ctrl+Shift+7 alternative available' },
  { id: 'SC_13', category: 'Navigation & View', action: 'unfoldAll', sapShortcut: 'F8', altShortcut: 'Ctrl+Shift+8', contexts: ['GLOBAL'], conflict: 'FN_KEY', description: 'Expands all collapsed ABAP code blocks in the editor. Preserved as Unfold All (Execute is Ctrl+Enter).', note: 'Preserved as Unfold All (Monaco F8 overridden)' },
  { id: 'SC_14', category: 'Navigation & View', action: 'toggleExplorer', sapShortcut: 'F9', altShortcut: 'Ctrl+Shift+9', contexts: ['GLOBAL'], conflict: 'FN_KEY', description: 'Shows or hides the left-hand Local ABAP Programs Explorer panel to maximize horizontal editor space.', note: 'Works directly on Windows; Ctrl+Shift+9 alternative available' },
  { id: 'SC_15', category: 'Navigation & View', action: 'focusMenuBar', sapShortcut: 'F10', altShortcut: 'Alt+Shift+M', contexts: ['GLOBAL'], conflict: 'BROWSER', description: 'Moves keyboard focus to the top Classic SAP GUI menu bar (Program, Edit, Goto, Utilities, etc.).', note: 'Browser/OS menu bar focus key' },
  { id: 'SC_16', category: 'Navigation & View', action: 'toggleMaximize', sapShortcut: 'F11', altShortcut: 'Ctrl+Shift+M', contexts: ['GLOBAL'], conflict: 'MACOS_OS', description: 'Maximizes or restores the editor workspace by collapsing the Explorer and Bottom Panel.', note: 'Windows Chrome/Edge bind F11 to Fullscreen; use Ctrl+Shift+M' },
  { id: 'SC_17', category: 'Navigation & View', action: 'cancelAction', sapShortcut: 'F12', altShortcut: 'Escape', contexts: ['GLOBAL'], conflict: 'BROWSER', description: 'Closes any open SAP modal dialog or dropdown menu and returns focus to the ABAP editor.', note: 'Chrome/Edge bind F12 to DevTools; use Escape' },
  { id: 'SC_18', category: 'Core ABAP Workflow', action: 'executeProgram', sapShortcut: 'Ctrl+Enter', altShortcut: 'Ctrl+Shift+E', contexts: ['GLOBAL'], conflict: 'OK', description: 'Executes the active ABAP report or IF_OO_ADT_CLASSRUN class locally against the SQLite learning DB and shows output in the Output tab.', note: 'Separate Execute command (preserves F8 Unfold)' },
  { id: 'SC_19', category: 'Core ABAP Workflow', action: 'debugProgram', sapShortcut: 'Ctrl+Shift+D', altShortcut: 'Alt+Shift+D', contexts: ['GLOBAL'], conflict: 'OK', description: 'Starts the Interactive ABAP Debugger, pausing at the first executable statement or breakpoint so you can step through and inspect variables.', note: 'Starts Interactive ABAP Debugger' },
  { id: 'SC_20', category: 'File & Workspace', action: 'saveProgram', sapShortcut: 'Ctrl+S', altShortcut: 'Meta+S', contexts: ['GLOBAL'], conflict: 'OK', description: 'Saves the active program source and workspace state to local SQLite persistence (abap-ide.db).', note: 'Works natively with Ctrl+S on Windows' },
  { id: 'SC_21', category: 'Editing & Code Assistance', action: 'find', sapShortcut: 'Ctrl+F', altShortcut: 'Meta+F', contexts: ['GLOBAL'], conflict: 'OK', description: 'Opens the inline Monaco Find bar to search text or regular expressions in the current ABAP program.', note: 'Opens Monaco Find widget' },
  { id: 'SC_22', category: 'Editing & Code Assistance', action: 'replace', sapShortcut: 'Ctrl+H', altShortcut: 'Meta+Alt+F', contexts: ['EDITOR'], conflict: 'OK', description: 'Opens the inline Monaco Find & Replace bar to search and replace text in the current ABAP program.', note: 'Opens Monaco Find & Replace widget' },
  { id: 'SC_23', category: 'Editing & Code Assistance', action: 'undo', sapShortcut: 'Ctrl+Z', altShortcut: 'Meta+Z', contexts: ['EDITOR'], conflict: 'OK', description: 'Undoes the most recent text edit in the active ABAP editor tab.', note: 'Undo edit (delegated natively when inside Monaco)' },
  { id: 'SC_24', category: 'Editing & Code Assistance', action: 'redo', sapShortcut: 'Ctrl+Y', altShortcut: 'Meta+Shift+Z', contexts: ['EDITOR'], conflict: 'OK', description: 'Redoes the most recently undone text edit in the active ABAP editor tab.', note: 'Redo edit' },
  { id: 'SC_25', category: 'Editing & Code Assistance', action: 'triggerSuggest', sapShortcut: 'Ctrl+Space', altShortcut: 'Alt+Space', contexts: ['EDITOR'], conflict: 'MACOS_OS', description: 'Triggers ABAP keyword and symbol autocomplete suggestions at the cursor position.', note: 'Works directly with Ctrl+Space on Windows' },
  { id: 'SC_26', category: 'Editing & Code Assistance', action: 'toggleComment', sapShortcut: 'Ctrl+/', altShortcut: 'Meta+/', contexts: ['EDITOR'], conflict: 'OK', description: 'Comments or uncomments the current line or selected lines using leading * ABAP comment syntax.', note: 'Comment / Uncomment lines with *' },
  { id: 'SC_27', category: 'Navigation & View', action: 'gotoLine', sapShortcut: 'Ctrl+G', altShortcut: 'Alt+G', contexts: ['GLOBAL'], conflict: 'OK', description: 'Opens a Go to Line prompt to jump the cursor directly to a specific line number.', note: 'Jump to line number in editor' },
  { id: 'SC_28', category: 'File & Workspace', action: 'newProgram', sapShortcut: 'Ctrl+N', altShortcut: 'Alt+Shift+N', contexts: ['GLOBAL'], conflict: 'BROWSER', description: 'Opens the Create ABAP Program (SE38) dialog to create a new Classic ABAP report with a clean template.', note: 'Chrome/Edge reserve Ctrl+N for New Window; use Alt+Shift+N' },
  { id: 'SC_29', category: 'File & Workspace', action: 'openProgram', sapShortcut: 'Ctrl+O', altShortcut: 'Alt+Shift+O', contexts: ['GLOBAL'], conflict: 'BROWSER', description: 'Opens the Open Local ABAP Program picker listing all saved programs, packages, and activation status.', note: 'Chrome/Edge reserve Ctrl+O for Open File; use Alt+Shift+O' },
  { id: 'SC_30', category: 'File & Workspace', action: 'printProgram', sapShortcut: 'Ctrl+P', altShortcut: 'Alt+Shift+P', contexts: ['GLOBAL'], conflict: 'BROWSER', description: 'Opens a clean monospace print preview of the active ABAP program source code.', note: 'Chrome/Edge reserve Ctrl+P for Print; intercepted when focused' },
  { id: 'SC_31', category: 'Navigation & View', action: 'fontIncrease', sapShortcut: 'Ctrl+=', altShortcut: 'Meta+=', contexts: ['GLOBAL'], conflict: 'OK', description: 'Increases the ABAP editor font size by 1px (up to 24px) and saves the preference.', note: 'Increase editor font size' },
  { id: 'SC_32', category: 'Navigation & View', action: 'fontDecrease', sapShortcut: 'Ctrl+-', altShortcut: 'Meta+-', contexts: ['GLOBAL'], conflict: 'OK', description: 'Decreases the ABAP editor font size by 1px (down to 10px) and saves the preference.', note: 'Decrease editor font size' },
];

const REPEATABLE_ACTIONS = new Set(['undo', 'redo', 'fontIncrease', 'fontDecrease', 'nextError', 'prevError']);

/**
 * Detect macOS reliably in modern & legacy browsers (returns false in non-browser Node tests unless overridden).
 */
export function isMacOS() {
  if (typeof navigator === 'undefined') return false;
  const plat = navigator.userAgentData?.platform || navigator.platform || navigator.userAgent || '';
  return /mac/i.test(plat);
}

/**
 * Format a shortcut label for display:
 * - On macOS, prefixes function-key shortcuts (F1–F12) with "Fn+" (e.g. "Ctrl+F3" -> "Fn+Ctrl+F3", "F8" -> "Fn+F8").
 * - On Windows/Linux, preserves the standard label ("Ctrl+F3", "F8").
 */
export function formatShortcutForDisplay(shortcut, mac = isMacOS()) {
  if (!shortcut) return '';
  const clean = String(shortcut).trim();
  if (!mac) return clean;
  if (/^Fn\+/i.test(clean)) return clean;
  if (/\bF([1-9]|1[0-2])\*?$/i.test(clean)) {
    return `Fn+${clean}`;
  }
  return clean;
}

/**
 * Update all <kbd> shortcut labels and toolbar tooltips in the DOM for the current OS (adds Fn+ on macOS).
 */
export function applyPlatformShortcutLabels(rootEl = typeof document !== 'undefined' ? document : null, mac = isMacOS()) {
  if (!rootEl || !mac) return;
  rootEl.querySelectorAll('kbd').forEach((kbd) => {
    const raw = kbd.textContent.trim();
    if (/\bF([1-9]|1[0-2])\*?$/i.test(raw) && !/^Fn\+/i.test(raw)) {
      kbd.textContent = `Fn+${raw}`;
    }
  });
  rootEl.querySelectorAll('[title]').forEach((el) => {
    const t = el.getAttribute('title') || '';
    const updated = t.replace(/\(((?:Ctrl\+|Shift\+|Alt\+)?F(?:[1-9]|1[0-2]))\)/g, '($1 / Fn+$1)');
    if (updated !== t) el.setAttribute('title', updated);
  });
}

export function normalizeShortcutString(str) {
  if (!str) return '';
  const parts = String(str)
    .split('+')
    .map((p) => p.trim())
    .filter(Boolean);
  const mods = { Ctrl: false, Alt: false, Shift: false, Meta: false };
  let key = '';

  for (const p of parts) {
    const low = p.toLowerCase();
    if (low === 'ctrl' || low === 'control') mods.Ctrl = true;
    else if (low === 'alt' || low === 'option') mods.Alt = true;
    else if (low === 'shift') mods.Shift = true;
    else if (low === 'meta' || low === 'cmd' || low === 'command') mods.Meta = true;
    else key = normalizeKeyName(p);
  }
  if (!key) return '';
  const out = [];
  if (mods.Ctrl) out.push('Ctrl');
  if (mods.Meta) out.push('Meta');
  if (mods.Alt) out.push('Alt');
  if (mods.Shift) out.push('Shift');
  out.push(key);
  return out.join('+');
}

export function eventToShortcutString(e) {
  const key = normalizeKeyName(e.key, e.code);
  if (!key || ['Control', 'Shift', 'Alt', 'Meta'].includes(key)) return '';
  const out = [];
  if (e.ctrlKey) out.push('Ctrl');
  if (e.metaKey) out.push('Meta');
  if (e.altKey) out.push('Alt');
  if (e.shiftKey) out.push('Shift');
  out.push(key);
  return out.join('+');
}

function normalizeKeyName(key, code = '') {
  if (!key && !code) return '';
  if (code && /^Digit[0-9]$/.test(code)) return code.slice(5);
  if (code && /^Key[A-Z]$/.test(code)) return code.slice(3);
  if (code === 'Space' || key === ' ' || key.toLowerCase() === 'space') return 'Space';
  if (code === 'Slash' || key === '/') return '/';
  if (code === 'Equal' || key === '+' || key === '=') return '=';
  if (code === 'Minus' || key === '-') return '-';
  if (/^F([1-9]|1[0-2])$/i.test(key)) return key.toUpperCase();
  if (key.length === 1) return key.toUpperCase();
  return key;
}

export class ShortcutManager {
  constructor({
    target = typeof document !== 'undefined' ? document : null,
    getContext,
    getFkeyBindings,
    customShortcuts = {},
    disabledIds = [],
    dispatchAction,
  }) {
    this.target = target;
    this.getContext = getContext || (() => 'EDITOR');
    this.getFkeyBindings = getFkeyBindings || (() => ({}));
    this.dispatchAction = dispatchAction;
    this.customShortcuts = { ...customShortcuts };
    this.disabledIds = new Set(disabledIds);
    this._boundHandler = null;
    this._comboMap = new Map();
    this._eventLog = [];
    this.onExecuted = null;
    this.rebuildMap();
  }

  getCatalog() {
    return DEFAULT_SHORTCUT_CATALOG.map((entry) => {
      const currentAlt = this.customShortcuts[entry.action] !== undefined ? this.customShortcuts[entry.action] : entry.altShortcut;
      return {
        ...entry,
        enabled: !this.disabledIds.has(entry.id),
        label: ACTION_LABELS[entry.action] || entry.action,
        currentAlt: normalizeShortcutString(currentAlt),
      };
    });
  }

  setEnabled(id, enabled) {
    if (enabled) this.disabledIds.delete(id);
    else this.disabledIds.add(id);
    this.rebuildMap();
  }

  getEventLog() {
    return [...this._eventLog];
  }

  clearEventLog() {
    this._eventLog = [];
  }

  findDuplicates() {
    const seen = new Map();
    for (const item of this.getCatalog()) {
      if (!item.enabled) continue;
      for (const combo of [normalizeShortcutString(item.sapShortcut), item.currentAlt]) {
        if (!combo) continue;
        if (!seen.has(combo)) seen.set(combo, []);
        const arr = seen.get(combo);
        if (!arr.includes(item.action)) arr.push(item.action);
      }
    }
    const dups = [];
    for (const [combo, actions] of seen.entries()) {
      if (actions.length > 1) dups.push({ combo, actions });
    }
    return dups;
  }

  setCustomShortcut(action, newCombo) {
    const normalized = normalizeShortcutString(newCombo);
    if (!normalized) return { ok: false, error: 'Invalid shortcut combination.' };

    for (const item of this.getCatalog()) {
      if (item.action === action) continue;
      if (normalizeShortcutString(item.sapShortcut) === normalized || item.currentAlt === normalized) {
        return {
          ok: false,
          error: `Duplicate shortcut "${normalized}" is already assigned to "${item.label}".`,
          conflictAction: item.action,
        };
      }
    }

    this.customShortcuts[action] = normalized;
    this.rebuildMap();
    return { ok: true, combo: normalized };
  }

  resetCustomShortcuts() {
    this.customShortcuts = {};
    this.disabledIds.clear();
    this.rebuildMap();
  }

  rebuildMap() {
    this._comboMap.clear();
    for (const item of this.getCatalog()) {
      if (!item.enabled) continue;
      const sap = normalizeShortcutString(item.sapShortcut);
      const alt = item.currentAlt;
      if (sap && !this._comboMap.has(sap)) this._comboMap.set(sap, item);
      if (alt && !this._comboMap.has(alt)) this._comboMap.set(alt, item);
    }
  }

  install() {
    if (!this.target || this._boundHandler) return;
    this._boundHandler = (e) => this.handleKeyDown(e);
    this.target.addEventListener('keydown', this._boundHandler, true);
  }

  uninstall() {
    if (this.target && this._boundHandler) {
      this.target.removeEventListener('keydown', this._boundHandler, true);
      this._boundHandler = null;
    }
  }

  bindToMonacoEditor(editor, monaco) {
    if (!editor || !monaco) return;
    const { KeyCode, KeyMod } = monaco;
    const winCtrl = KeyMod.WinCtrl || 0;
    const overrides = [
      [KeyCode.F1, 'showHelp'],
      [KeyCode.F2, 'contextInfo'],
      [KeyCode.F3, 'backNav'],
      [KeyCode.F4, 'insertPattern'],
      [KeyCode.F5, () => this._resolveContextFkey('F5')],
      [KeyCode.F6, () => this._resolveContextFkey('F6')],
      [KeyCode.F7, () => this._resolveContextFkey('F7')],
      [KeyCode.F8, () => this._resolveContextFkey('F8')],
      [KeyCode.F9, () => this._resolveContextFkey('F9')],
      [KeyCode.F10, () => this._resolveContextFkey('F10')],
      [KeyCode.F11, () => this._resolveContextFkey('F11')],
      // Bind BOTH CtrlCmd (Cmd on macOS / Ctrl on Win) AND WinCtrl (physical Ctrl on macOS!)
      [KeyMod.CtrlCmd | KeyCode.F1, 'toggleDisplayChange'],
      [KeyMod.CtrlCmd | KeyCode.F2, 'syntaxCheck'],
      [KeyMod.CtrlCmd | KeyCode.F3, 'activateProgram'],
      ...(winCtrl
        ? [
            [winCtrl | KeyCode.F1, 'toggleDisplayChange'],
            [winCtrl | KeyCode.F2, 'syntaxCheck'],
            [winCtrl | KeyCode.F3, 'activateProgram'],
            [winCtrl | KeyCode.Digit1, 'toggleDisplayChange'],
            [winCtrl | KeyCode.Digit2, 'syntaxCheck'],
            [winCtrl | KeyCode.Digit3, 'activateProgram'],
            [winCtrl | KeyCode.Enter, 'executeProgram'],
          ]
        : []),
      [KeyMod.Shift | KeyCode.F1, 'prettyPrinter'],
      [KeyMod.CtrlCmd | KeyCode.Enter, 'executeProgram'],
    ];

    for (const [chord, actionOrFn] of overrides) {
      editor.addCommand(chord, () => {
        const action = typeof actionOrFn === 'function' ? actionOrFn() : actionOrFn;
        if (action) this.dispatchAction(action);
      });
    }
  }

  _resolveContextFkey(fkey) {
    const ctx = this.getContext();
    const map = this.getFkeyBindings(ctx) || {};
    return map[fkey] || null;
  }

  _recordTelemetry(e, combo, action, handled) {
    this._eventLog.unshift({
      time: new Date().toISOString(),
      key: e.key,
      code: e.code || '',
      ctrlKey: Boolean(e.ctrlKey),
      shiftKey: Boolean(e.shiftKey),
      altKey: Boolean(e.altKey),
      metaKey: Boolean(e.metaKey),
      repeat: Boolean(e.repeat),
      combo,
      action: action || null,
      handled,
      context: this.getContext(),
    });
    if (this._eventLog.length > 100) this._eventLog.pop();
  }

  handleKeyDown(e) {
    const combo = eventToShortcutString(e);
    if (!combo) return false;

    const target = e.target;
    const tag = (target?.tagName || '').toUpperCase();
    const inMonaco = Boolean(target?.closest?.('.monaco-editor'));
    const inDialog = Boolean(target?.closest?.('dialog[open]'));
    const inPlainInput = (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') && !inMonaco;

    // 1. Allow Escape to dismiss Monaco suggest/find widgets natively when no SAP dialog is open
    if (combo === 'Escape' && inMonaco && !inDialog && typeof document !== 'undefined') {
      const hasMonacoPopup = Boolean(document.querySelector('.monaco-editor .suggest-widget.visible, .monaco-editor .find-widget.visible'));
      if (hasMonacoPopup) {
        this._recordTelemetry(e, combo, null, false);
        return false;
      }
    }

    // 2. Always allow Escape / F12 to close dialogs & menus
    if (combo === 'Escape' || combo === 'F12') {
      e.preventDefault();
      e.stopPropagation();
      this._recordTelemetry(e, combo, 'cancelAction', true);
      this.dispatchAction('cancelAction');
      if (this.onExecuted) this.onExecuted({ combo, action: 'cancelAction', event: e });
      return true;
    }

    // 2. Never hijack typing inside open dialog form fields
    if (inDialog && inPlainInput) {
      this._recordTelemetry(e, combo, null, false);
      return false;
    }

    // 3. In regular inputs (Command field, Explorer filter, Program title), only allow Save and F-keys
    if (inPlainInput) {
      if (combo === 'Ctrl+S' || combo === 'Meta+S') {
        e.preventDefault();
        e.stopPropagation();
        this._recordTelemetry(e, combo, 'saveProgram', true);
        this.dispatchAction('saveProgram');
        if (this.onExecuted) this.onExecuted({ combo, action: 'saveProgram', event: e });
        return true;
      }
      if (!/^((Ctrl|Meta|Shift)\+)?F([1-9]|1[0-2])$/.test(combo)) {
        return false;
      }
    }

    // 4. Context-sensitive F5–F11
    if (/^F(5|6|7|8|9|10|11)$/.test(combo)) {
      const ctxAction = this._resolveContextFkey(combo);
      if (ctxAction) {
        if (e.repeat && !REPEATABLE_ACTIONS.has(ctxAction)) {
          e.preventDefault();
          return true;
        }
        e.preventDefault();
        e.stopPropagation();
        if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
        this._recordTelemetry(e, combo, ctxAction, true);
        this.dispatchAction(ctxAction);
        if (this.onExecuted) this.onExecuted({ combo, action: ctxAction, event: e });
        return true;
      }
    }

    // 5. Let Monaco handle native Ctrl+Z / Cmd+Z cleanly to avoid double-undo
    if (inMonaco && (combo === 'Ctrl+Z' || combo === 'Meta+Z')) {
      this._recordTelemetry(e, combo, 'undo(monaco-native)', true);
      return false;
    }

    // 6. Central Registry lookup
    let entry = this._comboMap.get(combo);
    if (!entry && combo.startsWith('Meta+F')) {
      entry = this._comboMap.get(combo.replace(/^Meta\+/, 'Ctrl+'));
    }

    if (entry) {
      if (e.repeat && !REPEATABLE_ACTIONS.has(entry.action)) {
        e.preventDefault();
        return true;
      }
      e.preventDefault();
      e.stopPropagation();
      if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
      this._recordTelemetry(e, combo, entry.action, true);
      this.dispatchAction(entry.action);
      if (this.onExecuted) this.onExecuted({ combo, action: entry.action, event: e });
      return true;
    }

    return false;
  }
}

export function installKeybindings(opts) {
  const mgr = new ShortcutManager(opts);
  mgr.install();
  return mgr;
}
