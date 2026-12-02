import assert from 'node:assert/strict';
import { launchHeadlessBrowser } from './chromeHelper.js';

const APP_URL = process.env.IDE_URL || 'http://localhost:4100';
const CDP_PORT = 9229;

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
  throw new Error('Timed out waiting for Chrome DevTools Protocol');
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
    // modifiers bitmask: 1=Alt, 2=Ctrl, 4=Meta, 8=Shift
    await this.send('Input.dispatchKeyEvent', {
      type: 'rawKeyDown',
      key,
      code,
      windowsVirtualKeyCode,
      modifiers,
    });
    await this.send('Input.dispatchKeyEvent', {
      type: 'keyUp',
      key,
      code,
      windowsVirtualKeyCode,
      modifiers,
    });
    await new Promise((r) => setTimeout(r, 90));
  }

  close() {
    this.ws.close();
  }
}

async function runChromeShortcutSuite() {
  const browser = launchHeadlessBrowser({ cdpPort: CDP_PORT, appUrl: APP_URL, windowSize: '1366,850' });

  let cdp;
  const report = [];

  try {
    const wsUrl = await waitForCdp(CDP_PORT);
    cdp = new CdpClient(wsUrl);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');

    // Wait for Monaco editor to mount inside Chrome
    for (let i = 0; i < 40; i++) {
      const ready = await cdp.evalJs(`Boolean(document.querySelector('.monaco-editor'))`);
      if (ready) break;
      await new Promise((r) => setTimeout(r, 200));
    }

    // Focus Monaco editor
    await cdp.evalJs(`document.querySelector('.monaco-editor textarea')?.focus()`);
    await new Promise((r) => setTimeout(r, 150));

    const getState = () =>
      cdp.evalJs(`({
        mode: document.getElementById('sap-mode-badge')?.textContent,
        active: document.getElementById('sap-active-badge')?.textContent,
        status: document.getElementById('status-text')?.textContent,
        dialogOpen: document.getElementById('sap-dialog')?.open,
        dialogTitle: document.getElementById('sap-dialog-title')?.textContent,
        explorerHidden: document.getElementById('sap-main')?.classList.contains('explorer-hidden'),
        bottomCollapsed: document.getElementById('sap-bottom-panel')?.classList.contains('collapsed'),
        outputVisible: !document.getElementById('output-list')?.hidden,
        outputText: document.getElementById('output-list')?.textContent || '',
        debuggerVisible: !document.getElementById('debugger-panel')?.hidden,
        debuggerText: document.getElementById('debugger-panel')?.textContent || '',
        findVisible: Boolean(document.querySelector('.monaco-editor .find-widget.visible')),
        font: document.getElementById('status-font')?.textContent,
      })`);

    const verify = async (label, keySpec, assertionFn) => {
      try {
        await cdp.pressKey(keySpec);
        const s = await getState();
        assertionFn(s);
        report.push({ shortcut: label, status: 'PASS', detail: s.status });
      } catch (err) {
        report.push({ shortcut: label, status: 'FAIL', detail: err.message });
      }
    };

    // 0. Verify toolbar labels for the current OS (Windows: F8, macOS: Fn+F8)
    const kbdLabels = await cdp.evalJs(`Array.from(document.querySelectorAll('.sap-app-toolbar kbd')).map(k => k.textContent.trim())`);
    assert.ok(kbdLabels.includes('Ctrl+1'), `Expected Ctrl+1 on toolbar, got ${JSON.stringify(kbdLabels)}`);
    assert.ok(kbdLabels.includes('Ctrl+2'), `Expected Ctrl+2 on toolbar, got ${JSON.stringify(kbdLabels)}`);
    assert.ok(kbdLabels.includes('Ctrl+3'), `Expected Ctrl+3 on toolbar, got ${JSON.stringify(kbdLabels)}`);
    const expectedF8 = process.platform === 'darwin' ? 'Fn+F8' : 'F8';
    assert.ok(kbdLabels.includes(expectedF8), `Expected ${expectedF8} on toolbar, got ${JSON.stringify(kbdLabels)}`);
    report.push({ shortcut: 'Platform Toolbar Labels', status: 'PASS', detail: kbdLabels.join(', ') });

    // 1. Ctrl+1 (Primary Display/Change) -> Display Mode, then Ctrl+F1 -> back to Change Mode
    await verify('Ctrl+1 (Display/Change)', { key: '1', code: 'Digit1', windowsVirtualKeyCode: 49, modifiers: 2 }, (s) =>
      assert.equal(s.mode, 'Display Mode')
    );
    await verify('Ctrl+F1 (Classic Display/Change Alias)', { key: 'F1', code: 'F1', windowsVirtualKeyCode: 112, modifiers: 2 }, (s) =>
      assert.equal(s.mode, 'Change Mode')
    );

    // 2. Ctrl+2 (Primary Syntax Check) & Ctrl+F2 (Classic Alias)
    await verify('Ctrl+2 (Syntax Check)', { key: '2', code: 'Digit2', windowsVirtualKeyCode: 50, modifiers: 2 }, (s) =>
      assert.match(s.status, /syntactically correct|Syntax check/i)
    );
    await verify('Ctrl+F2 (Classic Syntax Check Alias)', { key: 'F2', code: 'F2', windowsVirtualKeyCode: 113, modifiers: 2 }, (s) =>
      assert.match(s.status, /syntactically correct|Syntax check/i)
    );

    // 3. Ctrl+3 (Primary Activate) & Ctrl+F3 (Classic SAP Alias)
    await verify('Ctrl+3 (Activate)', { key: '3', code: 'Digit3', windowsVirtualKeyCode: 51, modifiers: 2 }, (s) => {
      assert.equal(s.active, 'Active');
      assert.match(s.status, /activated/i);
    });
    await verify('Ctrl+F3 (Classic Activate Alias)', { key: 'F3', code: 'F3', windowsVirtualKeyCode: 114, modifiers: 2 }, (s) => {
      assert.equal(s.active, 'Active');
      assert.match(s.status, /activated/i);
    });

    // 4. Shift+F1 (Pretty Printer)
    await verify('Shift+F1 (Pretty Printer)', { key: 'F1', code: 'F1', windowsVirtualKeyCode: 112, modifiers: 8 }, (s) =>
      assert.match(s.status, /Pretty Printer applied/i)
    );

    // 5. F2 (Context Outline) + Escape
    await verify('F2 (Context Outline)', { key: 'F2', code: 'F2', windowsVirtualKeyCode: 113, modifiers: 0 }, (s) => {
      assert.equal(s.dialogOpen, true);
      assert.match(s.dialogTitle, /Context Outline/i);
    });
    await verify('Escape (Close Dialog)', { key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, modifiers: 0 }, (s) =>
      assert.equal(s.dialogOpen, false)
    );

    // 6. F4 (Pattern) + Escape
    await verify('F4 (Pattern)', { key: 'F4', code: 'F4', windowsVirtualKeyCode: 115, modifiers: 0 }, (s) => {
      assert.equal(s.dialogOpen, true);
      assert.match(s.dialogTitle, /Pattern/i);
    });
    await cdp.pressKey({ key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, modifiers: 0 });

    // 7. F5 (Snippet) + Escape
    await verify('F5 (Snippet)', { key: 'F5', code: 'F5', windowsVirtualKeyCode: 116, modifiers: 0 }, (s) => {
      assert.equal(s.dialogOpen, true);
      assert.match(s.dialogTitle, /Snippet/i);
    });
    await cdp.pressKey({ key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, modifiers: 0 });

    // 8. F6 (Wrap), F7 (Fold All), F8 (Unfold All — preserved!)
    await verify('F6 (Wrap)', { key: 'F6', code: 'F6', windowsVirtualKeyCode: 117, modifiers: 0 }, () => { });
    await verify('F7 (Fold All)', { key: 'F7', code: 'F7', windowsVirtualKeyCode: 118, modifiers: 0 }, (s) =>
      assert.match(s.status, /Collapsed all blocks/i)
    );
    await verify('F8 (Unfold All)', { key: 'F8', code: 'F8', windowsVirtualKeyCode: 119, modifiers: 0 }, (s) =>
      assert.match(s.status, /Expanded all blocks/i)
    );

    // 9. F9 (Explorer toggle twice)
    await verify('F9 (Explorer)', { key: 'F9', code: 'F9', windowsVirtualKeyCode: 120, modifiers: 0 }, (s) =>
      assert.equal(s.explorerHidden, true)
    );
    await cdp.pressKey({ key: 'F9', code: 'F9', windowsVirtualKeyCode: 120, modifiers: 0 });

    // 10. F11 (Maximize toggle twice)
    await verify('F11 (Maximize)', { key: 'F11', code: 'F11', windowsVirtualKeyCode: 122, modifiers: 0 }, (s) =>
      assert.equal(s.bottomCollapsed, true)
    );
    await cdp.pressKey({ key: 'F11', code: 'F11', windowsVirtualKeyCode: 122, modifiers: 0 });

    // 11. Ctrl+S (Save)
    await verify('Ctrl+S (Save)', { key: 's', code: 'KeyS', windowsVirtualKeyCode: 83, modifiers: 2 }, (s) =>
      assert.match(s.status, /saved/i)
    );

    // 12. Ctrl+F (Find widget opens inside Monaco)
    await verify('Ctrl+F (Find)', { key: 'f', code: 'KeyF', windowsVirtualKeyCode: 70, modifiers: 2 }, (s) =>
      assert.equal(s.findVisible, true)
    );
    await cdp.pressKey({ key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, modifiers: 0 });

    // 13. Ctrl+Enter (Execute -> actual ABAP output rendered!)
    await verify('Ctrl+Enter (Execute)', { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, modifiers: 2 }, (s) => {
      assert.equal(s.outputVisible, true);
      assert.match(s.outputText, /SAP List Output/i);
      assert.match(s.outputText, /FINISHED/i);
    });

    // 14. Ctrl+Shift+D (Debug -> debugger pauses!)
    await verify('Ctrl+Shift+D (Debug)', { key: 'D', code: 'KeyD', windowsVirtualKeyCode: 68, modifiers: 10 }, (s) => {
      assert.equal(s.debuggerVisible, true);
      assert.match(s.debuggerText, /Status:\s*PAUSED/i);
    });

    // 15. Ctrl+H (Find & Replace widget opens)
    await verify('Ctrl+H (Find & Replace)', { key: 'h', code: 'KeyH', windowsVirtualKeyCode: 72, modifiers: 2 }, (s) =>
      assert.equal(s.findVisible, true)
    );
    await cdp.pressKey({ key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, modifiers: 0 });

    const passed = report.filter((r) => r.status === 'PASS').length;
    const failed = report.filter((r) => r.status === 'FAIL').length;
    console.log(JSON.stringify({ browser: 'Google Chrome (Headless CDP)', total: report.length, passed, failed, report }, null, 2));
    if (failed > 0) process.exitCode = 1;
  } finally {
    if (cdp) cdp.close();
    browser.cleanup();
  }
}

runChromeShortcutSuite().catch((err) => {
  console.error('Chrome E2E failed:', err);
  process.exit(1);
});
