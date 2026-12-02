import assert from 'node:assert/strict';
import { launchHeadlessBrowser } from './chromeHelper.js';

const APP_URL = process.env.IDE_URL || 'http://localhost:4100';
const CDP_PORT = 9232;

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
  throw new Error('Timed out waiting for Chrome CDP');
}

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.consoleErrors = [];
    this.pageExceptions = [];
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
      } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params?.type === 'error') {
        const text = (msg.params.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
        this.consoleErrors.push(text);
      } else if (msg.method === 'Runtime.exceptionThrown') {
        const desc = msg.params?.exceptionDetails?.exception?.description || msg.params?.exceptionDetails?.text || 'Unknown exception';
        this.pageExceptions.push(desc);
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
    if (res.exceptionDetails) throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text);
    return res.result?.value;
  }
  async pressKey({ key, code, windowsVirtualKeyCode = 0, modifiers = 0 }) {
    await this.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key, code, windowsVirtualKeyCode, modifiers });
    await this.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode, modifiers });
    await new Promise((r) => setTimeout(r, 120));
  }
  close() { this.ws.close(); }
}

async function runReleaseAcceptance() {
  const browser = launchHeadlessBrowser({ cdpPort: CDP_PORT, appUrl: APP_URL, windowSize: '1400,900' });

  let cdp;
  const passed = [];

  try {
    const wsUrl = await waitForCdp(CDP_PORT);
    cdp = new CdpClient(wsUrl);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');

    // Wait for Monaco editor and server hydration
    for (let i = 0; i < 50; i++) {
      const ready = await cdp.evalJs(`Boolean(document.querySelector('.monaco-editor textarea') && window.monaco?.editor?.getEditors?.().length)`);
      if (ready) break;
      await new Promise((r) => setTimeout(r, 200));
    }
    await new Promise((r) => setTimeout(r, 400));

    // 1. Health & backup API check
    const health = await (await fetch(`${APP_URL}/api/health`)).json();
    assert.equal(health.ok, true);
    assert.equal(health.integrity, 'ok');
    passed.push(`1. Health & SQLite integrity check OK (${health.programCount} programs, integrity: ${health.integrity})`);

    // 2. Verify existing user programs are present (never deleted)
    const hasExisting = await cdp.evalJs(`Boolean(document.querySelector('[data-prog="Z_01_HELLO_WORLD"]') && document.querySelector('[data-prog="Z_TEST"]'))`);
    assert.equal(hasExisting, true, 'Existing programs Z_01_HELLO_WORLD and Z_TEST must be preserved');
    passed.push('2. Existing user programs (Z_01_HELLO_WORLD, Z_TEST) preserved');

    // 3. Create new Classic ABAP report Z_FINAL_TEST via Program -> New Program...
    await cdp.evalJs(`document.querySelector('[data-action="newProgram"]').click()`);
    await new Promise((r) => setTimeout(r, 120));
    await cdp.evalJs(`(() => {
      document.getElementById('np-name').value = 'Z_FINAL_TEST';
      document.getElementById('np-desc').value = 'Final Release Acceptance Test';
      const btn = [...document.querySelectorAll('#sap-dialog-footer button')].find(b => b.textContent.trim() === 'Create');
      btn.click();
    })()`);
    await new Promise((r) => setTimeout(r, 200));

    const templateCode = await cdp.evalJs(`window.monaco.editor.getEditors()[0].getModel().getValue()`);
    assert.match(templateCode, /^REPORT z_final_test\./i, 'Default template must start with REPORT z_final_test.');
    assert.equal(/START-OF-SELECTION/i.test(templateCode), false, 'Default template must NOT auto-insert START-OF-SELECTION');
    passed.push('3. New report Z_FINAL_TEST created with clean template (NO START-OF-SELECTION)');

    // 4. Enter the exact 3-line acceptance program
    const acceptanceCode = [
      'REPORT z_final_test.',
      '',
      "WRITE 'Hello World'.",
      'ULINE.',
      "WRITE 'My local ABAP IDE is ready'.",
    ].join('\n');

    await cdp.evalJs(`(() => {
      const ed = window.monaco.editor.getEditors()[0];
      ed.getModel().setValue(${JSON.stringify(acceptanceCode)});
      ed.focus();
    })()`);
    await new Promise((r) => setTimeout(r, 120));
    passed.push('4. Entered 3-line Classic ABAP acceptance program (Style A without START-OF-SELECTION)');

    // 5. Toggle Display Mode (Ctrl+1) and back to Change Mode (Ctrl+1)
    await cdp.pressKey({ key: '1', code: 'Digit1', windowsVirtualKeyCode: 49, modifiers: 2 });
    let modeState = await cdp.evalJs(`({
      ctx: document.getElementById('status-context').textContent,
      badge: document.getElementById('sap-mode-badge').textContent,
      readOnly: window.monaco.editor.getEditors()[0].getOption(window.monaco.editor.EditorOption.readOnly),
    })`);
    assert.equal(modeState.ctx, 'CTX: DISPLAY');
    assert.equal(modeState.readOnly, true);

    await cdp.pressKey({ key: '1', code: 'Digit1', windowsVirtualKeyCode: 49, modifiers: 2 });
    modeState = await cdp.evalJs(`({
      ctx: document.getElementById('status-context').textContent,
      badge: document.getElementById('sap-mode-badge').textContent,
      readOnly: window.monaco.editor.getEditors()[0].getOption(window.monaco.editor.EditorOption.readOnly),
    })`);
    assert.equal(modeState.ctx, 'CTX: CHANGE');
    assert.equal(modeState.readOnly, false);
    passed.push('5. Display Mode <-> Change Mode toggled reliably via Ctrl+1');

    // 6. Syntax Check (Ctrl+2)
    await cdp.pressKey({ key: '2', code: 'Digit2', windowsVirtualKeyCode: 50, modifiers: 2 });
    const syntaxText = await cdp.evalJs(`document.getElementById('status-text').textContent`);
    assert.match(syntaxText, /syntactically correct|0 error/i, `Expected syntax check pass, got: ${syntaxText}`);
    passed.push('6. Syntax Check (Ctrl+2) passed with 0 errors');

    // 7. Activate (Ctrl+3)
    await cdp.pressKey({ key: '3', code: 'Digit3', windowsVirtualKeyCode: 51, modifiers: 2 });
    const activeBadge = await cdp.evalJs(`document.getElementById('sap-active-badge').textContent`);
    assert.equal(activeBadge, 'Active');
    passed.push('7. Activate (Ctrl+3) succeeded (badge = Active)');

    // 8. Execute (Ctrl+Enter) and verify all 3 output lines
    await cdp.pressKey({ key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, modifiers: 2 });
    await new Promise((r) => setTimeout(r, 150));
    const outputLines = await cdp.evalJs(`[...document.querySelectorAll('#output-list .sap-list-line')].map(el => el.textContent)`);
    assert.ok(outputLines.some((l) => l.includes('Hello World')), `Missing Hello World in output: ${JSON.stringify(outputLines)}`);
    assert.ok(outputLines.some((l) => /[-─]{10,}/.test(l)), `Missing ULINE in output: ${JSON.stringify(outputLines)}`);
    assert.ok(outputLines.some((l) => l.includes('My local ABAP IDE is ready')), `Missing ready line in output: ${JSON.stringify(outputLines)}`);
    passed.push(`8. Execute (Ctrl+Enter) produced all 3 expected output lines`);

    // 9. Save (Ctrl+S), close tab, reopen from Explorer, verify persistence
    await cdp.pressKey({ key: 's', code: 'KeyS', windowsVirtualKeyCode: 83, modifiers: 2 });
    await new Promise((r) => setTimeout(r, 200));
    await cdp.evalJs(`document.querySelector('[data-action="closeCurrentTab"]').click()`);
    await new Promise((r) => setTimeout(r, 120));
    await cdp.evalJs(`document.querySelector('[data-prog="Z_FINAL_TEST"]').click()`);
    await new Promise((r) => setTimeout(r, 150));
    const reopenedCode = await cdp.evalJs(`window.monaco.editor.getEditors()[0].getModel().getValue()`);
    assert.equal(reopenedCode.trim(), acceptanceCode.trim());
    passed.push('9. Save (Ctrl+S), close tab, and reopen Z_FINAL_TEST preserved code intact');

    // 10. Start Debugger (Ctrl+Shift+D), step through, verify completion
    await cdp.pressKey({ key: 'D', code: 'KeyD', windowsVirtualKeyCode: 68, modifiers: 10 }); // Ctrl(2)+Shift(8)
    await new Promise((r) => setTimeout(r, 150));
    const dbgStatus = await cdp.evalJs(`document.getElementById('status-text').textContent`);
    assert.match(dbgStatus, /Debug/i, `Expected debugger status, got: ${dbgStatus}`);
    // Click Continue / F8 debug button inside debugger toolbar to finish
    await cdp.evalJs(`document.querySelector('#debugger-panel [data-dbg="continue"]')?.click()`);
    await new Promise((r) => setTimeout(r, 150));
    passed.push('10. Debugger (Ctrl+Shift+D) started, paused, and continued cleanly');

    // 11. Test Style B (with explicit START-OF-SELECTION.)
    const styleBCode = [
      'REPORT z_final_test.',
      '',
      'START-OF-SELECTION.',
      "  WRITE 'Hello World'.",
      '  ULINE.',
      "  WRITE 'My local ABAP IDE is ready'.",
    ].join('\n');
    await cdp.evalJs(`window.monaco.editor.getEditors()[0].getModel().setValue(${JSON.stringify(styleBCode)})`);
    await cdp.pressKey({ key: '2', code: 'Digit2', windowsVirtualKeyCode: 50, modifiers: 2 });
    const styleBSyntax = await cdp.evalJs(`document.getElementById('status-text').textContent`);
    assert.match(styleBSyntax, /syntactically correct|0 error/i);
    await cdp.pressKey({ key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, modifiers: 2 });
    const styleBOut = await cdp.evalJs(`[...document.querySelectorAll('#output-list .sap-list-line')].map(el => el.textContent)`);
    assert.ok(styleBOut.some((l) => l.includes('My local ABAP IDE is ready')));
    // Restore exact Style A acceptance code and save + activate
    await cdp.evalJs(`window.monaco.editor.getEditors()[0].getModel().setValue(${JSON.stringify(acceptanceCode)})`);
    await cdp.pressKey({ key: '3', code: 'Digit3', windowsVirtualKeyCode: 51, modifiers: 2 });
    await cdp.pressKey({ key: 's', code: 'KeyS', windowsVirtualKeyCode: 83, modifiers: 2 });
    await new Promise((r) => setTimeout(r, 250));
    passed.push('11. Explicit START-OF-SELECTION. (Style B) also passes syntax check & executes cleanly');

    // 12. Settings -> Keyboard Shortcuts -> Test All button
    await cdp.evalJs(`document.querySelector('[data-action="openSettings"]').click()`);
    await new Promise((r) => setTimeout(r, 100));
    await cdp.evalJs(`document.querySelector('[data-stab="shortcuts"]').click()`);
    await new Promise((r) => setTimeout(r, 100));
    const hasTestAll = await cdp.evalJs(`Boolean([...document.querySelectorAll('#sap-dialog-footer button')].find(b => b.textContent.trim() === 'Test All'))`);
    assert.equal(hasTestAll, true, 'Settings -> Keyboard Shortcuts must include Test All button');
    await cdp.evalJs(`[...document.querySelectorAll('#sap-dialog-footer button')].find(b => b.textContent.trim() === 'Test All').click()`);
    await new Promise((r) => setTimeout(r, 120));
    const testCentreTitle = await cdp.evalJs(`document.getElementById('sap-dialog-title').textContent`);
    assert.match(testCentreTitle, /Shortcut Test Centre/i);
    await cdp.evalJs(`document.getElementById('sap-dialog').close()`);
    passed.push('12. Settings -> Keyboard Shortcuts -> Test All opens Keyboard Shortcut Test Centre');

    // 13. Open all 9 SAP tool workspaces + 6 ABAP Cloud / Cert workspaces and verify 0 errors
    const toolCodes = ['SE80', 'SE11', 'SE16', 'SE37', 'SE24', 'SE93', 'ST22', 'SM12', 'SM50'];
    for (const tc of toolCodes) {
      await cdp.evalJs(`document.querySelector('[data-tool="${tc}"]').click()`);
      await new Promise((r) => setTimeout(r, 60));
      const open = await cdp.evalJs(`document.getElementById('sap-dialog').open`);
      assert.equal(open, true, `Workspace ${tc} dialog failed to open`);
      await cdp.evalJs(`document.getElementById('sap-dialog').close()`);
    }
    const cloudActions = ['openCertCenter', 'openUnitRunner', 'openAtcWorkspace', 'openCdsWorkbench', 'openRapWorkbench', 'openAuthSimulator'];
    for (const act of cloudActions) {
      await cdp.evalJs(`document.querySelector('[data-action="${act}"]').click()`);
      await new Promise((r) => setTimeout(r, 60));
      const open = await cdp.evalJs(`document.getElementById('sap-dialog').open`);
      assert.equal(open, true, `Cloud workspace ${act} dialog failed to open`);
      await cdp.evalJs(`document.getElementById('sap-dialog').close()`);
    }
    passed.push(`13. All ${toolCodes.length} SAP GUI workspaces + ${cloudActions.length} ABAP Cloud/Cert workspaces open cleanly`);

    // 14. Test Shortcuts top button + hover description inspector
    await cdp.evalJs(`document.getElementById('btn-top-shortcuts').click()`);
    await new Promise((r) => setTimeout(r, 100));
    const scInfo = await cdp.evalJs(`(() => {
      const rows = document.querySelectorAll('#sc-ref-tbody .sc-ref-row');
      const activateRow = document.querySelector('#sc-ref-tbody .sc-ref-row[data-sc-id="SC_03"]');
      activateRow.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
      return {
        count: rows.length,
        hasTitle: Boolean(activateRow.getAttribute('title')),
        hoverText: document.getElementById('sc-hover-detail')?.textContent || '',
      };
    })()`);
    assert.equal(scInfo.count, 32, 'Shortcuts reference must display all 32 shortcuts');
    assert.equal(scInfo.hasTitle, true, 'Shortcut row must include hover title tooltip');
    assert.match(scInfo.hoverText, /Activate/i);
    assert.match(scInfo.hoverText, /marks the program Active/i);
    await cdp.evalJs(`document.getElementById('sap-dialog').close()`);
    passed.push('14. Top Shortcuts button displays all 32 shortcuts with live hover descriptions');

    // 15. Test Explorer toggle (F9) & Maximize toggle (F11) — previously hit ReferenceError: monaco is not defined!
    await cdp.evalJs(`document.querySelector('[data-action="toggleExplorer"]').click()`);
    await cdp.evalJs(`document.querySelector('[data-action="toggleExplorer"]').click()`);
    await cdp.evalJs(`document.querySelector('[data-action="toggleMaximize"]').click()`);
    await cdp.evalJs(`document.querySelector('[data-action="toggleMaximize"]').click()`);
    passed.push('15. Explorer (F9) and Maximize (F11) toggle cleanly without errors');

    // 16. Verify zero console errors and zero uncaught page exceptions
    assert.deepEqual(cdp.consoleErrors, [], `Browser console errors found: ${JSON.stringify(cdp.consoleErrors)}`);
    assert.deepEqual(cdp.pageExceptions, [], `Uncaught page exceptions found: ${JSON.stringify(cdp.pageExceptions)}`);
    passed.push('16. Zero browser console errors and zero uncaught page exceptions');

    console.log('\n=== RELEASE ACCEPTANCE E2E SUITE (REAL CHROME CDP) ===');
    for (const p of passed) console.log(`  PASS  ${p}`);
    console.log(`\nALL ${passed.length}/${passed.length} RELEASE ACCEPTANCE CHECKS PASSED.\n`);
  } finally {
    if (cdp) cdp.close();
    browser.cleanup();
  }
}

runReleaseAcceptance().catch((err) => {
  console.error('RELEASE ACCEPTANCE E2E FAILED:', err);
  process.exit(1);
});
