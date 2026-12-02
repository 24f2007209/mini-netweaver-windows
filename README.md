# Mini-NetWeaver & Classic SAP GUI ABAP IDE (Windows Edition)

A local-first, zero-mock, SQLite-backed **Classic SAP GUI ABAP / ABAP Cloud IDE** and **SAP NetWeaver-inspired Data Dictionary (SE11/SE16), CDS Modelling, Open SQL, and Interactive ABAP Debugger** platform — ready to run natively on Windows with **zero external npm or Python dependencies**.

---

## Direct Windows Setup

### Prerequisite
- **Node.js >= 22.5.0** (includes built-in `node:sqlite`; **no `npm install` or `pip install` needed** — see [requirements.txt](./requirements.txt)).
- If you don't have Node.js installed yet, `setup-windows.bat` will install it for you via `winget`, or install it manually from https://nodejs.org/.

### Method 1: Clone from GitHub (PowerShell / Command Prompt)

```powershell
git clone https://github.com/24f2007209/mini-netweaver-windows.git
cd mini-netweaver-windows
.\setup-windows.bat
.\start-ide.bat
```

### Method 2: Download ZIP (No Git Required)

1. Click **Code → Download ZIP** on https://github.com/24f2007209/mini-netweaver-windows.
2. Extract the ZIP to a folder (e.g. `C:\mini-netweaver-windows`).
3. Double-click **`setup-windows.bat`** (or run `.\setup-windows.ps1` in PowerShell) to verify/install Node.js >= 22.5.0 and `node:sqlite`.
4. Double-click **`start-ide.bat`** to launch the **Classic SAP GUI ABAP & ABAP Cloud IDE** (`http://localhost:4100`).
5. *(Optional)* Double-click **`start-workbench.bat`** to launch the **Mini-NetWeaver DDIC/CDS Workbench** (`http://localhost:3080`).

> Keep the terminal window open while using the IDE. Press `Ctrl+C` in that window to stop the server.

### CLI Commands (PowerShell / CMD)

```powershell
# Start Classic SAP GUI ABAP & ABAP Cloud Certification IDE (http://localhost:4100)
npm run start:ide

# Start Mini-NetWeaver DDIC/CDS Workbench (http://localhost:3080)
npm start

# Run all 28 automated unit & engine tests
npm test
```

---

## Key Features Included

- **Classic SAP GUI ABAP & ABAP Cloud IDE (`http://localhost:4100`)**:
  - **Context-Aware ABAP Autocomplete** (`Ctrl+Space` + smart typing suggestions respecting Classic ABAP vs. ABAP Cloud mode).
  - **Real `PARAMETERS` Selection Screen** on Execute (`Ctrl+Enter`) and Debug (`Ctrl+Shift+D`) with `DEFAULT`, `OBLIGATORY`, `AS CHECKBOX`, and numeric/type validation.
  - **Interactive ABAP Debugger**, Pretty Printer (`Shift+F1`), Windows-native shortcuts (`Ctrl+1/2/3`, `Ctrl+F1/F2/F3`, `F1`–`F12`), and 4-course / 29-unit ABAP Cloud Certification Centre.
  - Local SQLite persistence in `sap-gui-abap-ide\data\abap-ide.db` with lock-safe `VACUUM INTO` backups.
  - See [sap-gui-abap-ide/README.md](./sap-gui-abap-ide/README.md) and [sap-gui-abap-ide/SHORTCUTS.md](./sap-gui-abap-ide/SHORTCUTS.md) for full details.
- **Mini-NetWeaver DDIC & CDS Workbench (`http://localhost:3080`)**:
  - **SE11 — ABAP Dictionary**: Domains (`DOMA`), Data Elements (`DTEL`), Structures (`STRU`), Table Types (`TTYP`), Transparent Database Tables (`TABL`), Search Helps (`SHLP`), and Lock Objects (`ENQU`) with live SM12 lock monitor.
  - **SE16 — Table & CDS Content Browser**: Selection screen with `*` wildcards, F4 Search Help dialogs, Data Element labels, and live CRUD enforcing Primary/Composite Keys, Foreign Keys, Domain Value Ranges, and Lock Objects.
  - **CDS Source Editor**: View Entities (`DDLS`), Projection Views, Associations, Compositions, Joins, Parameters, Calculated Fields, Aggregations, Annotations, and Metadata Extensions (`DDLX`) compiled to real SQLite views/queries.
  - **SE38 — ABAP Editor & Interactive Debugger**, **Object Dependency Viewer**, and **Activation Error Viewer**.
  - **Compatibility Matrix**: See [COMPATIBILITY_MATRIX.md](./COMPATIBILITY_MATRIX.md).
