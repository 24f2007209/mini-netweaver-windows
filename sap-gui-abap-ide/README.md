# Local SAP GUI-Style ABAP & ABAP Cloud Certification IDE

A local-first, Classic SAP GUI-inspired ABAP programming, execution, debugging, and SAP ABAP Cloud certification preparation environment running on **Windows** with Node.js (>= 22.5.0) and built-in SQLite (`node:sqlite`) — no SAP server, SAP licence, BTP subscription, or external packages required.

## Quick Start (Daily Practice on Windows)

1. Verify Node.js >= 22.5.0 by double-clicking `setup-windows.bat` in the project root (or see `requirements.txt`).
2. Start the local IDE server by double-clicking **`start-ide.bat`**, or from PowerShell / Command Prompt in the project root:
   ```powershell
   npm run start:ide
   ```
   (Or run `node sap-gui-abap-ide\server.js` directly.)

3. Open in Google Chrome or Microsoft Edge:
   ```
   http://localhost:4100
   ```

4. Your programs, settings, local tables, and certification progress are automatically saved to:
   ```
   sap-gui-abap-ide\data\abap-ide.db
   ```

## Keyboard Shortcuts (Windows + Chrome / Edge)

| Action | Primary Shortcut | Secondary / SAP Alias |
|---|---|---|
| Display <-> Change Mode | `Ctrl+1` | `Ctrl+F1` / `Ctrl+Shift+1` |
| Syntax Check | `Ctrl+2` | `Ctrl+F2` / `Ctrl+Shift+2` |
| Activate Program | `Ctrl+3` | `Ctrl+F3` / `Ctrl+Shift+3` |
| Execute Program | `Ctrl+Enter` | `▶ Execute` button |
| Debug Program | `Ctrl+Shift+D` | `🐞 Debug` button |
| Pretty Printer | `Shift+F1` | `Alt+Shift+F` |
| Save | `Ctrl+S` | — |
| Find / Replace | `Ctrl+F` / `Ctrl+H` | — |
| Context Outline | `F2` | `Ctrl+Shift+I` |
| Insert Pattern / Snippet | `F4` / `F5` | `Ctrl+Shift+4` / `5` |
| Word Wrap | `F6` | `Ctrl+Shift+6` |
| Fold All / Unfold All | `F7` / `F8` | `Ctrl+Shift+7` / `8` (`F8` = Unfold All) |
| Toggle Explorer | `F9` | `Ctrl+Shift+9` |
| Maximize Editor | `F11` | `Ctrl+Shift+M` |

You can view, customize, or run automated verification of shortcuts via **Shortcuts** (in the top bar right after **Help**), **Utilities → Settings → Keyboard Shortcuts → Test All**, or see the complete guide in [SHORTCUTS.md](./SHORTCUTS.md).

## Database Backup & Health Check

- **From the UI**: `System → Backup Local SQLite Database...` creates a verified, timestamped backup in `sap-gui-abap-ide\data\backups\`.
- **Via API**:
  - `GET http://localhost:4100/api/health` — checks SQLite `PRAGMA integrity_check`, program count, and backup count.
  - `POST http://localhost:4100/api/backup` — creates and verifies a lock-safe backup copy of `abap-ide.db`.
  - `GET http://localhost:4100/api/backups` — lists all local backup files.

## Running Automated Tests

```powershell
# Unit & engine tests (lexer, parser, semantic analyzer, runtime, ABAP Cloud, keybindings)
npm test

# Real Chrome/Edge CDP shortcut & E2E tests (requires server running on http://localhost:4100)
# Auto-detects Chrome or Edge on Windows (or set CHROME_PATH env var)
npm run test:chrome
node sap-gui-abap-ide\test\display-change.e2e.js
node sap-gui-abap-ide\test\release-acceptance.e2e.js
```

## Notes on Local Simulation

This IDE executes ABAP locally in JavaScript/Node.js backed by a local SQLite database (`abap-ide.db`). Classic ABAP reports, optional `START-OF-SELECTION`, internal tables, structures, Open SQL, OO ABAP, `IF_OO_ADT_CLASSRUN`, ABAP Unit, ATC Clean Core rules, CDS DDL parsing/preview, RAP BDEF/EML simulation, and the 4-course / 29-unit ABAP Cloud Certification Centre all run locally without SAP NetWeaver, S/4HANA, or SAP BTP. See [ABAP_CLOUD_COMPATIBILITY.md](./ABAP_CLOUD_COMPATIBILITY.md) for the detailed real-vs-simulated compatibility matrix.
