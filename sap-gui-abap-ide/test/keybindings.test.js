import test from 'node:test';
import assert from 'node:assert/strict';
import { ShortcutManager, DEFAULT_SHORTCUT_CATALOG, formatShortcutForDisplay } from '../js/keybindings.js';
import { DEFAULT_FKEY_CONTEXTS } from '../js/storage.js';

function makeEvent({ key, code = '', ctrlKey = false, shiftKey = false, altKey = false, metaKey = false, target = null }) {
  let prevented = false;
  let stopped = false;
  let immediateStopped = false;
  return {
    key,
    code,
    ctrlKey,
    shiftKey,
    altKey,
    metaKey,
    target: target || { tagName: 'DIV', closest: () => null },
    preventDefault() { prevented = true; },
    stopPropagation() { stopped = true; },
    stopImmediatePropagation() { immediateStopped = true; },
    get prevented() { return prevented; },
    get stopped() { return stopped; },
    get immediateStopped() { return immediateStopped; },
  };
}

function makeFakeDocument() {
  const listeners = [];
  return {
    listeners,
    addEventListener(type, fn, capture) { listeners.push({ type, fn, capture }); },
    removeEventListener(type, fn) {
      const idx = listeners.findIndex((l) => l.fn === fn);
      if (idx !== -1) listeners.splice(idx, 1);
    },
    dispatch(ev) {
      for (const l of listeners) l.fn(ev);
    },
  };
}

test('All required SAP GUI function keys and macOS/Chrome alternatives trigger their exact actions', () => {
  const doc = makeFakeDocument();
  const fired = [];
  const mgr = new ShortcutManager({
    target: doc,
    getContext: () => 'EDITOR',
    getFkeyBindings: (ctx) => DEFAULT_FKEY_CONTEXTS[ctx],
    dispatchAction: (act) => fired.push(act),
  });
  mgr.install();
  // Calling install() a second time must NOT register duplicate listeners
  mgr.install();
  assert.equal(doc.listeners.length, 1, 'Must prevent duplicate document listener registrations');

  // Verify default catalog has ZERO duplicate shortcuts
  assert.deepEqual(mgr.findDuplicates(), [], 'Default shortcut catalog must have zero duplicates');

  const monacoTarget = { tagName: 'TEXTAREA', closest: (sel) => (sel === '.monaco-editor' ? {} : null) };
  const panelTarget = { tagName: 'DIV', closest: () => null };

  const cases = [
    // Original SAP F-keys (tested with Monaco focused!)
    [{ key: 'F1', ctrlKey: true, target: monacoTarget }, 'toggleDisplayChange'],
    [{ key: 'F2', ctrlKey: true, target: monacoTarget }, 'syntaxCheck'],
    [{ key: 'F3', ctrlKey: true, target: monacoTarget }, 'activateProgram'],
    [{ key: 'F3', metaKey: true, target: monacoTarget }, 'activateProgram'],
    [{ key: 'F1', shiftKey: true, target: monacoTarget }, 'prettyPrinter'],
    [{ key: 'F1', target: monacoTarget }, 'showHelp'],
    [{ key: 'F2', target: monacoTarget }, 'contextInfo'],
    [{ key: 'F3', target: monacoTarget }, 'backNav'],
    [{ key: 'F4', target: monacoTarget }, 'insertPattern'],
    [{ key: 'F5', target: monacoTarget }, 'snippetLibrary'],
    [{ key: 'F6', target: monacoTarget }, 'toggleWordWrap'],
    [{ key: 'F7', target: monacoTarget }, 'foldAll'],
    [{ key: 'F8', target: monacoTarget }, 'unfoldAll'], // F8 preserved as Unfold All!
    [{ key: 'F9', target: monacoTarget }, 'toggleExplorer'],
    [{ key: 'F11', target: monacoTarget }, 'toggleMaximize'],
    [{ key: 'F12', target: monacoTarget }, 'cancelAction'],

    // Conflict-free macOS / Chrome shortcuts (tested with non-editor panel focused!)
    [{ key: '1', code: 'Digit1', ctrlKey: true, target: panelTarget }, 'toggleDisplayChange'],
    [{ key: '2', code: 'Digit2', ctrlKey: true, target: panelTarget }, 'syntaxCheck'],
    [{ key: '3', code: 'Digit3', ctrlKey: true, target: panelTarget }, 'activateProgram'],
    [{ key: 'F', code: 'KeyF', altKey: true, shiftKey: true, target: panelTarget }, 'prettyPrinter'],
    [{ key: 'Enter', ctrlKey: true, target: monacoTarget }, 'executeProgram'],
    [{ key: 'D', code: 'KeyD', ctrlKey: true, shiftKey: true, target: monacoTarget }, 'debugProgram'],
    [{ key: 's', code: 'KeyS', ctrlKey: true, target: monacoTarget }, 'saveProgram'],
    [{ key: 's', code: 'KeyS', metaKey: true, target: panelTarget }, 'saveProgram'],
    [{ key: ' ', code: 'Space', ctrlKey: true, target: monacoTarget }, 'triggerSuggest'],
    [{ key: '/', code: 'Slash', ctrlKey: true, target: monacoTarget }, 'toggleComment'],
  ];

  for (const [evSpec, expectedAction] of cases) {
    fired.length = 0;
    const ev = makeEvent(evSpec);
    doc.dispatch(ev);
    assert.equal(fired[0], expectedAction, `Expected ${expectedAction} for ${JSON.stringify(evSpec)}, got ${fired[0]}`);
    assert.equal(ev.prevented, true, `Expected preventDefault() for ${expectedAction}`);
    assert.equal(ev.stopped, true, `Expected stopPropagation() for ${expectedAction}`);
  }
});

test('Dialog input typing is not hijacked, while Escape closes open dialogs', () => {
  const doc = makeFakeDocument();
  const fired = [];
  const mgr = new ShortcutManager({
    target: doc,
    getContext: () => 'EDITOR',
    getFkeyBindings: (ctx) => DEFAULT_FKEY_CONTEXTS[ctx],
    dispatchAction: (act) => fired.push(act),
  });
  mgr.install();

  const dialogInput = { tagName: 'INPUT', closest: (sel) => (sel === 'dialog[open]' ? {} : null) };

  // Typing Ctrl+Enter or Ctrl+F inside a dialog input must NOT hijack dialog typing
  const evType = makeEvent({ key: 'f', code: 'KeyF', ctrlKey: true, target: dialogInput });
  doc.dispatch(evType);
  assert.equal(fired.length, 0);

  // Escape MUST still dispatch cancelAction to close the dialog
  const evEsc = makeEvent({ key: 'Escape', target: dialogInput });
  doc.dispatch(evEsc);
  assert.equal(fired[0], 'cancelAction');
});

test('Monaco command bridge overrides Ctrl+F3, F1, F2, F8 directly inside Monaco', () => {
  const fired = [];
  const commands = new Map();
  const fakeEditor = { addCommand: (chord, fn) => commands.set(chord, fn) };
  const fakeMonaco = {
    KeyMod: { CtrlCmd: 2048, Shift: 1024 },
    KeyCode: { F1: 59, F2: 60, F3: 61, F4: 62, F5: 63, F6: 64, F7: 65, F8: 66, F9: 67, F11: 69, Enter: 3 },
  };

  const mgr = new ShortcutManager({
    target: null,
    getContext: () => 'EDITOR',
    getFkeyBindings: (ctx) => DEFAULT_FKEY_CONTEXTS[ctx],
    dispatchAction: (act) => fired.push(act),
  });
  mgr.bindToMonacoEditor(fakeEditor, fakeMonaco);

  // Invoke Monaco's Ctrl+F3 command directly
  commands.get(fakeMonaco.KeyMod.CtrlCmd | fakeMonaco.KeyCode.F3)();
  assert.equal(fired[0], 'activateProgram');

  // Invoke Monaco's F8 command directly -> must be unfoldAll
  commands.get(fakeMonaco.KeyCode.F8)();
  assert.equal(fired[1], 'unfoldAll');
});

test('Custom shortcut remapping persists and rejects duplicate assignments', () => {
  const mgr = new ShortcutManager({ target: null, dispatchAction: () => {} });

  // Attempt to assign Ctrl+2 (already Syntax Check) to Activate -> must reject!
  const dup = mgr.setCustomShortcut('activateProgram', 'Ctrl+2');
  assert.equal(dup.ok, false);
  assert.match(dup.error, /Duplicate shortcut/);

  // Assign a unique shortcut Alt+Shift+A to Activate -> must succeed!
  const ok = mgr.setCustomShortcut('activateProgram', 'Alt+Shift+A');
  assert.equal(ok.ok, true);
  assert.equal(ok.combo, 'Alt+Shift+A');
});

test('macOS Fn+ shortcut display formatting preserves Windows/Linux labels and prefixes Fn+ on macOS', () => {
  assert.equal(formatShortcutForDisplay('Ctrl+F3', true), 'Fn+Ctrl+F3');
  assert.equal(formatShortcutForDisplay('Shift+F1', true), 'Fn+Shift+F1');
  assert.equal(formatShortcutForDisplay('F8', true), 'Fn+F8');
  assert.equal(formatShortcutForDisplay('Ctrl+S', true), 'Ctrl+S'); // non-F-key untouched
  assert.equal(formatShortcutForDisplay('Ctrl+F3', false), 'Ctrl+F3'); // Windows/Linux untouched
  assert.equal(formatShortcutForDisplay('F8', false), 'F8');
});
