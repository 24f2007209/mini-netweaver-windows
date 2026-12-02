# Keyboard Shortcuts Reference — Local SAP GUI ABAP IDE

Complete reference for all **32 registered keyboard shortcuts** (`SC_01`–`SC_32`), interactive debugger controls, and SAP command-field commands in the Local SAP GUI ABAP & ABAP Cloud Certification IDE (`http://localhost:4100`).

> **In-App Quick Reference**: Click **Shortcuts** (right next to **Help** in the top bar) anytime to browse, filter, and hover over any shortcut for its full description, or open **Utilities → Settings → Keyboard Shortcuts → Test All** to customize and verify shortcuts live.

---

## 1. Top 10 Daily Practice Shortcuts (Windows + Chrome / Edge)

| Shortcut | Action | What It Does |
|---|---|---|
| `Ctrl+1` / `Ctrl+F1` | **Display ↔ Change Mode** | Toggles the active tab between read-only **Display Mode** (`CTX: DISPLAY`) and editable **Change Mode** (`CTX: CHANGE`). |
| `Ctrl+2` / `Ctrl+F2` | **Syntax Check** | Runs the local ABAP lexer, AST parser, semantic analyzer, and Cloud rules on the active program and highlights errors/warnings in the editor & bottom panel. |
| `Ctrl+3` / `Ctrl+F3` | **Activate Program** | Runs a full syntax/semantic check; if 0 errors, marks the program **Active** and persists the active version to SQLite (`abap-ide.db`). |
| `Ctrl+Enter` | **Execute Program** | Runs the active ABAP report or `IF_OO_ADT_CLASSRUN` class immediately and displays output in the **Output** panel. |
| `Ctrl+Shift+D` | **Debug Program** | Starts the Interactive ABAP Debugger, pausing at the first executable statement or breakpoint so you can step through and inspect variables. |
| `Ctrl+S` | **Save** | Saves the current program and workspace state to local SQLite persistence (`abap-ide.db`). |
| `Shift+F1` / `Alt+Shift+F` | **Pretty Printer** | Formats ABAP source code with proper indentation and keyword casing (configured in `Utilities → Settings`). Never auto-inserts `START-OF-SELECTION.`. |
| `Ctrl+/` | **Comment / Uncomment** | Toggles `* ` ABAP line comments on the current line or selected block. |
| `Ctrl+F` | **Find** | Opens the Monaco inline Find widget inside the editor. |
| `Ctrl+H` | **Find & Replace** | Opens the Monaco inline Find & Replace widget inside the editor. |

---

## 2. Core ABAP Development Workflow

| ID | Action | Primary Shortcut | Alternative / Alias | Context | Conflict Status | Detailed Description |
|---|---|---|---|---|---|---|
| `SC_01` | **Display / Change** | `Ctrl+1` | `Ctrl+F1` | `GLOBAL` | OK | Switches the active program tab between read-only Display Mode (prevents accidental edits) and editable Change Mode. Mode is tracked independently per tab. |
| `SC_02` | **Syntax Check** | `Ctrl+2` | `Ctrl+F2` | `GLOBAL` | OK | Compiles the active program through the local ABAP lexer, AST parser, and semantic analyzer (plus ABAP Cloud C0–C4 rules when in Mode B). Populates inline squiggles and the Syntax Check Messages table. |
| `SC_03` | **Activate** | `Ctrl+3` | `Ctrl+F3` | `GLOBAL` | OK | Validates syntax/semantics and activates the program if error-free, updating the status badge to **Active** and saving the active snapshot to SQLite. |
| `SC_18` | **Execute** | `Ctrl+Enter` | `Ctrl+Shift+E` | `GLOBAL` | OK | Executes the active program locally against the SQLite Open SQL learning database and switches the bottom panel to **Output**. Kept separate from `F8` so `F8` remains **Unfold All**. |
| `SC_19` | **Debug** | `Ctrl+Shift+D` | `Alt+Shift+D` | `GLOBAL` | OK | Launches the Interactive ABAP Debugger in the bottom **Debugger** tab, honoring line and conditional breakpoints set in the editor gutter. |
| `SC_04` | **Pretty Printer** | `Shift+F1` (`Fn+Shift+F1` on Mac) | `Alt+Shift+F` | `EDITOR` | Mac Fn Key | Auto-indents control blocks (`IF`, `LOOP`, `DO`, `WHILE`, `CASE`, `FORM`, `CLASS`, `METHOD`, `TRY`) and normalizes ABAP keyword casing (`UPPER`, `LOWER`, or `KEEP`). |

---

## 3. Editing & Code Assistance

| ID | Action | Primary Shortcut | Alternative / Alias | Context | Conflict Status | Detailed Description |
|---|---|---|---|---|---|---|
| `SC_23` | **Undo** | `Ctrl+Z` | `Cmd+Z` (`Meta+Z`) | `EDITOR` | OK | Reverts the last text edit in the active Monaco editor model. |
| `SC_24` | **Redo** | `Ctrl+Y` | `Cmd+Shift+Z` | `EDITOR` | OK | Reapplies the last undone edit in the active Monaco editor model. |
| `SC_21` | **Find** | `Ctrl+F` | `Cmd+F` (`Meta+F`) | `GLOBAL` | OK | Opens the inline search bar to search text or regex in the active ABAP program. |
| `SC_22` | **Find & Replace** | `Ctrl+H` | `Cmd+Alt+F` | `EDITOR` | OK | Opens the inline Find & Replace widget to replace matches across the active program. |
| `SC_25` | **Code Completion** | `Ctrl+Space` | `Alt+Space` | `EDITOR` | macOS Reserved | Triggers ABAP IntelliSense / keyword & symbol autocomplete. On macOS, `Ctrl+Space` may switch Input Source — use `Alt+Space` if intercepted. |
| `SC_26` | **Comment / Uncomment** | `Ctrl+/` | `Cmd+/` (`Meta+/`) | `EDITOR` | OK | Adds or removes leading `* ` ABAP comment markers on the current line or all selected lines. |
| `SC_09` | **Pattern / F4** | `F4` (`Fn+F4` on Mac) | `Ctrl+Shift+4` | `EDITOR` | Mac Fn Key | Opens the **Insert ABAP Pattern** dialog to insert common templates (`SELECT`, `LOOP AT`, `CLASS`, `TRY/CATCH`, `CALL FUNCTION`, etc.) at the cursor. |
| `SC_10` | **Snippet Library** | `F5` (`Fn+F5` on Mac) | `Ctrl+Shift+5` | `EDITOR` | Chrome Reserved | Opens the ABAP Snippet / Pattern picker. Overrides Chrome's `F5` Reload when the IDE has focus; use `Ctrl+Shift+5` as an alternative. |

---

## 4. Navigation, Folding & View Controls

| ID | Action | Primary Shortcut | Alternative / Alias | Context | Conflict Status | Detailed Description |
|---|---|---|---|---|---|---|
| `SC_05` | **ABAP Help** | `F1` (`Fn+F1` on Mac) | `Ctrl+Shift+H` | `GLOBAL` | Chrome Reserved | Opens context-sensitive ABAP Keyword Help for the keyword under the editor cursor. |
| `SC_06` | **Context / Outline** | `F2` (`Fn+F2` on Mac) | `Ctrl+Shift+I` | `GLOBAL` | Mac Fn Key | Opens the local symbol outline (`DATA`, `TYPES`, `FORM`, `CLASS`, `METHOD`) for the active program with click-to-jump navigation. |
| `SC_07` | **Back** | `F3` (`Fn+F3` on Mac) | `Alt+ArrowLeft` | `GLOBAL` | Chrome Reserved | Closes an open SAP dialog, or navigates back to the previously visited program tab. |
| `SC_08` | **Exit / Close Tab** | `Shift+F3` (`Fn+Shift+F3`) | `Alt+Shift+W` | `GLOBAL` | Chrome Reserved | Closes the currently active program tab (leaving the program saved in the Explorer). |
| `SC_11` | **Toggle Word Wrap** | `F6` (`Fn+F6` on Mac) | `Ctrl+Shift+6` | `GLOBAL` | Chrome Reserved | Toggles soft line wrapping on/off in the ABAP editor and saves the preference. |
| `SC_12` | **Fold All** | `F7` (`Fn+F7` on Mac) | `Ctrl+Shift+7` | `GLOBAL` | Mac Fn Key | Collapses all foldable ABAP code blocks (`IF`, `LOOP`, `FORM`, `CLASS`, `METHOD`, etc.). |
| `SC_13` | **Unfold All** | `F8` (`Fn+F8` on Mac) | `Ctrl+Shift+8` | `GLOBAL` | Mac Fn Key | Expands all collapsed ABAP code blocks. Preserved strictly as **Unfold All** (Execute is `Ctrl+Enter`). |
| `SC_14` | **Toggle Explorer** | `F9` (`Fn+F9` on Mac) | `Ctrl+Shift+9` | `GLOBAL` | Mac Fn Key | Shows or hides the left-hand Local ABAP Programs Explorer panel to widen the editor. |
| `SC_15` | **Focus Menu Bar** | `F10` (`Fn+F10` on Mac) | `Alt+Shift+M` | `GLOBAL` | Chrome Reserved | Moves keyboard focus to the Classic SAP GUI top menu bar (`Program`, `Edit`, `Goto`, ...). |
| `SC_16` | **Maximize Editor** | `F11` (`Fn+F11` on Mac) | `Ctrl+Shift+M` | `GLOBAL` | macOS Reserved | Maximizes or restores the editor by collapsing the Explorer and Bottom Panel. On macOS, `F11` triggers Show Desktop — use `Ctrl+Shift+M`. |
| `SC_17` | **Cancel / Close Dialog** | `F12` (`Fn+F12` on Mac) | `Escape` | `GLOBAL` | Chrome Reserved | Cancels the active SAP popup dialog or closes open dropdown menus and returns focus to the editor. |
| `SC_27` | **Go to Line** | `Ctrl+G` | `Alt+G` | `GLOBAL` | OK | Opens a quick dialog to jump the editor cursor directly to a specific line number. |
| `SC_31` | **Increase Font Size** | `Ctrl+=` | `Cmd+=` (`Meta+=`) | `GLOBAL` | OK | Increases editor font size by 1px (up to 24px) and saves the preference. |
| `SC_32` | **Decrease Font Size** | `Ctrl+-` | `Cmd+-` (`Meta+-`) | `GLOBAL` | OK | Decreases editor font size by 1px (down to 10px) and saves the preference. |

---

## 5. File & Program Management

| ID | Action | Primary Shortcut | Alternative / Alias | Context | Conflict Status | Detailed Description |
|---|---|---|---|---|---|---|
| `SC_20` | **Save Program** | `Ctrl+S` | `Cmd+S` (`Meta+S`) | `GLOBAL` | OK | Saves the active program source and workspace state to SQLite (`abap-ide.db`) and clears the unsaved indicator. |
| `SC_28` | **New Program** | `Ctrl+N` | `Alt+Shift+N` | `GLOBAL` | Chrome Reserved | Opens the **Create ABAP Program (SE38)** dialog. Chrome reserves `Ctrl+N`/`Cmd+N` for New Window — use `Alt+Shift+N` or `Program → New Program...`. |
| `SC_29` | **Open Program** | `Ctrl+O` | `Alt+Shift+O` | `GLOBAL` | Chrome Reserved | Opens the **Open Local ABAP Program** picker. Chrome reserves `Ctrl+O`/`Cmd+O` for Open File — use `Alt+Shift+O` or `Program → Open Program...`. |
| `SC_30` | **Print Program** | `Ctrl+P` | `Alt+Shift+P` | `GLOBAL` | Chrome Reserved | Opens a formatted print preview of the active ABAP program source. |

---

## 6. Debugger & Editor Gutter Controls

- **Click Left Gutter (next to line numbers)**: Toggles a red breakpoint dot on that line.
- **`Ctrl+Shift+D` / `🐞 Debug`**: Starts the Interactive ABAP Debugger.
- **Debugger Toolbar Controls** (in the bottom **Debugger** tab while paused):
  - **Step Into** — Executes the next statement and enters `PERFORM` / `METHOD` calls.
  - **Step Over** — Executes the next statement without stepping into subroutines/methods.
  - **Step Out** — Runs until the current subroutine/method returns.
  - **Continue** — Resumes execution until the next breakpoint or program end.
  - **Stop** — Terminates the active debug session.

---

## 7. SAP Command Field Transactions & Commands

Click the SAP Command Field in the top toolbar (next to `✔`) and type any of these, then press `Enter`:

| Command | Opens / Action |
|---|---|
| `SE38` / `/nSE38` | Focus ABAP Editor |
| `SE80` | Object Navigator |
| `SE11` | Local ABAP Dictionary |
| `SE16` | Local Table Data Browser |
| `SE37` | Local Function Modules |
| `SE24` | Local Class Builder |
| `SE93` | Transaction Code Registry |
| `ST22` | Runtime Error Log |
| `SM12` | Local Lock Simulation |
| `SM50` | Local Execution Monitor |
| `CHECK`, `ACTIVATE`, `PRETTY`, `NEW`, `OPEN`, `SETTINGS`, `KEYS`, `HELP` | Direct editor commands |

---

## 8. Windows & Browser Notes, Customization, and Testing

- **Windows Function Keys (`F1`–`F12`)**: Press `F1`–`F12` and `Ctrl+F1`/`F2`/`F3` directly on Windows (on laptops with Media-Key mode active, toggle **Fn Lock** or hold `Fn`).
- **Browser-Reserved Keys**: Windows Chrome and Edge reserve `F11` (Fullscreen), `F12` (DevTools), `Ctrl+N` (New Window), and `Ctrl+O` (Open File). Use the conflict-free alternatives (`Ctrl+Shift+M`, `Escape`, `Alt+Shift+N`, `Alt+Shift+O`) whenever needed.
- **Customize Any Shortcut**: Open **Utilities → Settings → Keyboard Shortcuts** (or click **Shortcuts → Customize Shortcuts**), click **Change** next to any action, and press your preferred key combination. Duplicate assignments are automatically blocked.
- **Automated Shortcut Self-Test**: Click **Utilities → Settings → Keyboard Shortcuts → Test All** to open the **Keyboard Shortcut Test Centre** and verify shortcuts live in your browser.
