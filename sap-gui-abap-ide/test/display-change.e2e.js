import assert from 'node:assert/strict';
import { launchHeadlessBrowser } from './chromeHelper.js';

const APP_URL = process.env.IDE_URL || 'http://localhost:4100';
const CDP_PORT = 9231;

async function waitForCdp(port, timeoutMs = 10000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      if (res.ok) {
        const list = await res.json();
        const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
        if (page) return page.webSocketDebuggerUrl;
      }
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('Timed out waiting for CDP');
}

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.ready = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve);
      this.ws.addEventListener('error', reject);
    });
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      }
    });
  }
  async send(method, params = {}) {
    await this.ready;
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async evalJs(expression) {
    const res = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (res.exceptionDetails) throw new Error(res.exceptionDetails.text);
    return res.result?.value;
  }
  async pressKey({ key, code, windowsVirtualKeyCode = 0, modifiers = 0 }) {
    await this.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key, code, windowsVirtualKeyCode, modifiers });
    await this.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode, modifiers });
    await new Promise((r) => setTimeout(r, 100));
  }
  close() { this.ws.close(); }
}

async function runDisplayChangeE2E() {
  const browser = launchHeadlessBrowser({ cdpPort: CDP_PORT, appUrl: APP_URL, windowSize: '1366,850' });

  let cdp;
  const checks = [];

  try {
    const wsUrl = await waitForCdp(CDP_PORT);
    cdp = new CdpClient(wsUrl);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');

    for (let i = 0; i < 40; i++) {
      if (await cdp.evalJs(`Boolean(document.querySelector('.monaco-editor textarea'))`)) break;
      await new Promise((r) => setTimeout(r, 200));
    }

    const snap = () =>
      cdp.evalJs(`({
        activeProg: document.getElementById('prog-name-display')?.value,
        badge: document.getElementById('sap-mode-badge')?.textContent,
        btnLabel: document.getElementById('lbl-display-change')?.textContent,
        ctx: document.getElementById('status-context')?.textContent,
        status: document.getElementById('status-text')?.textContent,
        isReadOnly: Boolean(window.monaco?.editor?.getEditors?.()[0]?.getOption(window.monaco.editor.EditorOption.readOnly)),
        monacoText: window.monaco?.editor?.getModels()?.find(m => m === window.monaco.editor.getEditors()[0]?.getModel())?.getValue() || '',
        messages: document.getElementById('messages-list')?.textContent || '',
      })`);

    // 1. Switch active program into DISPLAY MODE via top-right badge button click
    const initialProg = (await snap()).activeProg;
    await cdp.evalJs(`document.getElementById('sap-mode-badge').click()`);
    await new Promise((r) => setTimeout(r, 100));
    let s = await snap();
    assert.equal(s.badge, 'Display Mode');
    assert.equal(s.btnLabel, 'Change Mode');
    assert.equal(s.ctx, 'CTX: DISPLAY');
    assert.equal(s.isReadOnly, true);
    checks.push('1. Clicking top-right mode badge enters Display Mode (read-only, CTX: DISPLAY, button offers Change Mode)');

    // 2. Verify typing in Display Mode does NOT modify source
    const beforeText = s.monacoText;
    await cdp.evalJs(`document.querySelector('.monaco-editor textarea').focus()`);
    await cdp.send('Input.insertText', { text: 'SHOULD_NOT_APPEAR' });
    await new Promise((r) => setTimeout(r, 80));
    s = await snap();
    assert.equal(s.monacoText, beforeText, 'Source must NOT change while in Display Mode');
    checks.push('2. Editor blocks typing in Display Mode');

    // 3. Verify independent per-tab mode: switch to another tab -> it must stay in Change Mode!
    await cdp.evalJs(`(() => {
      const tabs = Array.from(document.querySelectorAll('.sap-tab'));
      const other = tabs.find(t => !t.classList.contains('active'));
      if (other) other.click();
    })()`);
    await new Promise((r) => setTimeout(r, 120));
    const tab2 = await snap();
    assert.equal(tab2.badge, 'Change Mode', 'Second tab must maintain independent Change Mode');
    assert.equal(tab2.isReadOnly, false);
    checks.push('3. Multiple program tabs maintain independent Display/Change modes');

    // Switch back to initial active tab -> must still be in Display Mode!
    await cdp.evalJs(`document.querySelector('[data-tab-open="${initialProg}"]')?.click()`);
    await new Promise((r) => setTimeout(r, 120));
    s = await snap();
    assert.equal(s.badge, 'Display Mode');
    assert.equal(s.isReadOnly, true);
    checks.push('4. Returning to Tab 1 restores its Display Mode');

    // 4. Create a new temporary program -> must open in Change Mode & be editable
    const tempName = 'Z_MODE_TEST_TMP';
    await cdp.evalJs(`
      document.querySelector('[data-action="newProgram"]').click();
      setTimeout(() => {
        document.getElementById('np-name').value = '${tempName}';
        document.getElementById('np-desc').value = 'Mode Workflow Test';
        document.querySelector('#sap-dialog-footer .sap-btn-primary').click();
      }, 60);
    `);
    await new Promise((r) => setTimeout(r, 250));
    s = await snap();
    assert.equal(s.activeProg, tempName);
    assert.equal(s.badge, 'Change Mode');
    assert.equal(s.isReadOnly, false);
    assert.equal(s.monacoText.includes('START-OF-SELECTION'), false);
    checks.push('5. New temporary program opens in editable Change Mode (with no START-OF-SELECTION)');

    // 5. FULL REQUIRED WORKFLOW:
    // DISPLAY MODE -> click CHANGE MODE -> type new ABAP code -> run Syntax Check -> save -> switch back to DISPLAY MODE -> reopen -> verify saved source!
    // Enter Display Mode via Ctrl+F1
    await cdp.pressKey({ key: 'F1', code: 'F1', windowsVirtualKeyCode: 112, modifiers: 2 });
    s = await snap();
    assert.equal(s.badge, 'Display Mode');
    assert.equal(s.ctx, 'CTX: DISPLAY');
    assert.equal(s.isReadOnly, true);

    // Click toolbar Change Mode button
    await cdp.evalJs(`document.getElementById('btn-display-change').click()`);
    await new Promise((r) => setTimeout(r, 100));
    s = await snap();
    assert.equal(s.badge, 'Change Mode');
    assert.equal(s.btnLabel, 'Display Mode');
    assert.equal(s.ctx, 'CTX: CHANGE');
    assert.equal(s.isReadOnly, false);

    // Type new ABAP code into Monaco
    await cdp.evalJs(`
      const ed = window.monaco.editor.getEditors()[0];
      ed.focus();
      const model = ed.getModel();
      const lastLine = model.getLineCount();
      ed.setPosition({ lineNumber: lastLine, column: model.getLineMaxColumn(lastLine) });
    `);
    await cdp.send('Input.insertText', { text: "\nWRITE 'Mode Switch Verified'." });
    await new Promise((r) => setTimeout(r, 100));
    s = await snap();
    assert.ok(s.monacoText.includes("WRITE 'Mode Switch Verified'."), 'Typed ABAP code must appear in editor');

    // Toggle to Display Mode & back to Change Mode BEFORE saving -> verify unsaved edits are preserved!
    await cdp.evalJs(`document.querySelector('.menu-item[data-menu="program"] [data-action="toggleDisplayChange"]').click()`);
    await new Promise((r) => setTimeout(r, 80));
    s = await snap();
    assert.equal(s.badge, 'Display Mode');
    assert.ok(s.monacoText.includes("WRITE 'Mode Switch Verified'."), 'Unsaved edits must be preserved in Display Mode');

    // Run Syntax Check in Display Mode (Display Mode must not block Syntax Check!)
    await cdp.pressKey({ key: 'F2', code: 'F2', windowsVirtualKeyCode: 113, modifiers: 2 });
    s = await snap();
    assert.match(s.status, /syntactically correct/i);

    // Save (Ctrl+S), reload page from scratch, reopen program -> verify saved source persisted!
    await cdp.pressKey({ key: 's', code: 'KeyS', windowsVirtualKeyCode: 83, modifiers: 2 });
    await new Promise((r) => setTimeout(r, 350)); // allow SQLite POST flush

    await cdp.send('Page.reload');
    await new Promise((r) => setTimeout(r, 600));
    for (let i = 0; i < 40; i++) {
      if (await cdp.evalJs(`Boolean(document.querySelector('.monaco-editor textarea'))`)) break;
      await new Promise((r) => setTimeout(r, 200));
    }
    await new Promise((r) => setTimeout(r, 300));
    s = await snap();
    assert.equal(s.activeProg, tempName);
    assert.ok(s.monacoText.includes("WRITE 'Mode Switch Verified'."), 'Saved source must persist after reload/reopen');
    checks.push('6. Full workflow passed: DISPLAY -> CHANGE -> type -> unsaved preserved -> Syntax Check -> Save -> Reload -> Saved source verified');

    console.log(JSON.stringify({ ok: true, passed: checks.length, checks }, null, 2));
  } finally {
    if (cdp) cdp.close();
    browser.cleanup();
  }
}

runDisplayChangeE2E().catch((err) => {
  console.error('Display/Change E2E failed:', err);
  process.exit(1);
});
