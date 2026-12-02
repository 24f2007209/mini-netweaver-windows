# Mini-NetWeaver — Data Dictionary, CDS & ABAP Workbench

A fully integrated, zero-mock, SQLite-backed **SAP NetWeaver-inspired Data Dictionary, CDS Modelling, Open SQL, and ABAP Runtime/Debugger** platform.

## Quick Start (Windows)

Requires **Node.js >= 22.5.0** (includes built-in `node:sqlite` — **zero external npm or Python packages required**; see [requirements.txt](./requirements.txt)).

### Option 1: Double-Click Launchers (Easiest on Windows)
1. Unzip this folder on Windows (e.g. `C:\mini-netweaver-windows`).
2. Double-click **`setup-windows.bat`** (or run `.\setup-windows.ps1` in PowerShell) to verify Node.js >= 22.5.0 and `node:sqlite`.
3. Double-click **`start-ide.bat`** to launch the Classic SAP GUI ABAP & ABAP Cloud IDE (`http://localhost:4100`), or **`start-workbench.bat`** for the DDIC/CDS Workbench (`http://localhost:3080`).

### Option 2: PowerShell / Command Prompt

```powershell
# Classic SAP GUI ABAP & ABAP Cloud Certification IDE (recommended for daily ABAP practice)
npm run start:ide
# Open http://localhost:4100
# See sap-gui-abap-ide/README.md for shortcuts, backups, and E2E tests.

# Legacy Mini-NetWeaver DDIC/CDS Workbench
npm start
# Open http://localhost:3080
```

Run the automated test suite:

```powershell
npm test
```

## Included Development Tools

- **SE11 — ABAP Dictionary**: Domains (`DOMA`), Data Elements (`DTEL`), Structures (`STRU`), Table Types (`TTYP`), Transparent Database Tables (`TABL`), Search Helps (`SHLP`), and Lock Objects (`ENQU`) with live SM12 lock monitor.
- **SE16 — Table & CDS Content Browser**: Selection screen with `*` wildcards, F4 Search Help dialogs, Data Element labels, live CRUD enforcing Primary/Composite Keys, Foreign Keys, Domain Value Ranges, and Lock Objects.
- **CDS Source Editor**: View Entities (`DDLS`), Projection Views, Associations, Compositions, Joins, Parameters, Calculated Fields, Aggregations, Annotations, and Metadata Extensions (`DDLX`) compiled to real SQLite views/queries.
- **SE38 — ABAP Editor & Interactive Debugger**: Write and run ABAP programs using DDIC types, Open SQL on tables & parameterized CDS views, `ENQUEUE_*`/`DEQUEUE_*` locks, and step-debug with breakpoints, variable/internal-table inspection, and Open SQL trace.
- **Object Dependency Viewer**: Interactive SVG dependency & Where-Used graph across all repository object types.
- **Activation Error Viewer**: Persistent diagnostic log of all DDIC, CDS, and ABAP activation runs with jump-to-object.
- **Compatibility Matrix**: See [COMPATIBILITY_MATRIX.md](./COMPATIBILITY_MATRIX.md) (also rendered inside the Workbench UI).
