/**
 * Client-Side ABAP Syntax Check (Ctrl+F2), Activation Simulation (Ctrl+F3),
 * and Symbol Outline Extractor (F2 Context Info).
 */

const BLOCK_PAIRS = {
  IF: 'ENDIF',
  CASE: 'ENDCASE',
  LOOP: 'ENDLOOP',
  DO: 'ENDDO',
  WHILE: 'ENDWHILE',
  FORM: 'ENDFORM',
  CLASS: 'ENDCLASS',
  METHOD: 'ENDMETHOD',
  TRY: 'ENDTRY',
};
const BLOCK_CLOSERS = new Set(Object.values(BLOCK_PAIRS));

export function analyzeAbap(source) {
  const lines = source.split(/\r?\n/);
  const diagnostics = [];
  const blockStack = [];
  const declaredVars = new Map(); // varNameUpper -> { name, line, type, used }
  const symbols = {
    report: null,
    variables: [],
    types: [],
    forms: [],
    classes: [],
    methods: [],
  };

  let hasHeader = false;
  let inChainedStmt = false;
  let openStmtStartLine = null;

  for (let idx = 0; idx < lines.length; idx++) {
    const lineNo = idx + 1;
    const raw = lines[idx];
    if (raw.startsWith('*')) continue;

    // Strip inline comment while checking unclosed string literals
    let inSingle = false;
    let inTemplate = false;
    let code = '';
    for (let c = 0; c < raw.length; c++) {
      const ch = raw[c];
      if (ch === "'" && !inTemplate) {
        if (inSingle && raw[c + 1] === "'") {
          code += "''";
          c++;
          continue;
        }
        inSingle = !inSingle;
      } else if (ch === '|' && !inSingle) {
        inTemplate = !inTemplate;
      } else if (ch === '"' && !inSingle && !inTemplate) {
        break;
      }
      code += ch;
    }

    if (inSingle) {
      diagnostics.push({
        severity: 'ERROR',
        line: lineNo,
        column: 1,
        endColumn: raw.length + 1,
        code: 'ABAP-STR01',
        message: "Unclosed string literal (missing closing single quote ')",
      });
    }
    if (inTemplate) {
      diagnostics.push({
        severity: 'ERROR',
        line: lineNo,
        column: 1,
        endColumn: raw.length + 1,
        code: 'ABAP-STR02',
        message: 'Unclosed string template (missing closing "|")',
      });
    }

    const trimmed = code.trim();
    if (!trimmed) continue;

    // Header check
    const repMatch = trimmed.match(/^(REPORT|PROGRAM)\s+([A-Za-z_][A-Za-z0-9_]*)/i);
    if (repMatch) {
      hasHeader = true;
      symbols.report = { name: repMatch[2], line: lineNo };
    }

    // Track statement termination (periods)
    if (openStmtStartLine === null) openStmtStartLine = lineNo;
    if (trimmed.endsWith('.')) {
      openStmtStartLine = null;
      inChainedStmt = false;
    } else if (trimmed.includes(':')) {
      inChainedStmt = true;
    } else {
      // Check if next non-empty, non-comment line starts a new top-level statement without closing this one
      const nextCode = findNextCodeLine(lines, idx + 1);
      if (
        !inChainedStmt &&
        nextCode &&
        /^(REPORT|DATA|TYPES|PARAMETERS|CONSTANTS|WRITE|IF|ELSEIF|ELSE|ENDIF|LOOP|ENDLOOP|DO|ENDDO|WHILE|ENDWHILE|CASE|WHEN|ENDCASE|FORM|ENDFORM|PERFORM|CLASS|ENDCLASS|METHOD|ENDMETHOD|TRY|CATCH|ENDTRY|SELECT|APPEND|READ|CLEAR|SORT)\b/i.test(
          nextCode
        ) &&
        !trimmed.endsWith(',')
      ) {
        diagnostics.push({
          severity: 'ERROR',
          line: lineNo,
          column: Math.max(1, raw.length),
          endColumn: raw.length + 1,
          code: 'ABAP-SYN01',
          message: 'Missing statement-ending period "."',
        });
        openStmtStartLine = null;
      }
    }

    // Block structure matching
    const firstWord = trimmed.split(/[\s.:,]+/)[0].toUpperCase();
    if (BLOCK_PAIRS[firstWord]) {
      blockStack.push({ kw: firstWord, line: lineNo });
    } else if (BLOCK_CLOSERS.has(firstWord)) {
      const top = blockStack[blockStack.length - 1];
      if (!top) {
        diagnostics.push({
          severity: 'ERROR',
          line: lineNo,
          column: 1,
          endColumn: firstWord.length + 1,
          code: 'ABAP-BLK01',
          message: `Unexpected "${firstWord}" without matching opening block`,
        });
      } else if (BLOCK_PAIRS[top.kw] !== firstWord) {
        diagnostics.push({
          severity: 'ERROR',
          line: lineNo,
          column: 1,
          endColumn: firstWord.length + 1,
          code: 'ABAP-BLK02',
          message: `Mismatched block closer "${firstWord}": expected "${BLOCK_PAIRS[top.kw]}" (opened on line ${top.line})`,
        });
        blockStack.pop();
      } else {
        blockStack.pop();
      }
    }

    // Extract declarations for F2 Outline & duplicate/unused checks
    const dataDecl = trimmed.match(/^(?:DATA|PARAMETERS?|CONSTANTS)\s+([A-Za-z_][A-Za-z0-9_]*)\s+TYPE\s+([^.,]+)/i);
    if (dataDecl) {
      const vName = dataDecl[1];
      const vUpper = vName.toUpperCase();
      const vType = dataDecl[2].trim();
      if (declaredVars.has(vUpper)) {
        diagnostics.push({
          severity: 'ERROR',
          line: lineNo,
          column: 1,
          endColumn: raw.length + 1,
          code: 'ABAP-VAR01',
          message: `Duplicate declaration of variable "${vName}" (already declared on line ${declaredVars.get(vUpper).line})`,
        });
      } else {
        declaredVars.set(vUpper, { name: vName, line: lineNo, type: vType, used: false });
        symbols.variables.push({ name: vName, line: lineNo, type: vType });
      }
    }

    const typeDecl = trimmed.match(/^TYPES\s*:?\s*(?:BEGIN\s+OF\s+)?([A-Za-z_][A-Za-z0-9_]*)/i);
    if (typeDecl && typeDecl[1].toUpperCase() !== 'END') {
      symbols.types.push({ name: typeDecl[1], line: lineNo });
    }

    const formDecl = trimmed.match(/^FORM\s+([A-Za-z_][A-Za-z0-9_]*)/i);
    if (formDecl) symbols.forms.push({ name: formDecl[1], line: lineNo });

    const classDecl = trimmed.match(/^CLASS\s+([A-Za-z_][A-Za-z0-9_]*)\s+(DEFINITION|IMPLEMENTATION)/i);
    if (classDecl) {
      hasHeader = true;
      symbols.classes.push({ name: classDecl[1], kind: classDecl[2].toUpperCase(), line: lineNo });
    }

    const methodDecl = trimmed.match(/^METHOD\s+([A-Za-z_][A-Za-z0-9_~-]*)/i);
    if (methodDecl) symbols.methods.push({ name: methodDecl[1], line: lineNo });
  }

  // Unclosed blocks at EOF
  for (const unclosed of blockStack) {
    diagnostics.push({
      severity: 'ERROR',
      line: unclosed.line,
      column: 1,
      endColumn: unclosed.kw.length + 1,
      code: 'ABAP-BLK03',
      message: `Unclosed "${unclosed.kw}" block — missing "${BLOCK_PAIRS[unclosed.kw]}"`,
    });
  }

  // Check if last statement missed a period
  if (openStmtStartLine !== null) {
    diagnostics.push({
      severity: 'ERROR',
      line: openStmtStartLine,
      column: 1,
      endColumn: 20,
      code: 'ABAP-SYN02',
      message: 'Statement starting on this line is not terminated with a period "."',
    });
  }

  // Missing REPORT / PROGRAM header warning
  if (!hasHeader && source.trim().length > 0) {
    diagnostics.push({
      severity: 'WARNING',
      line: 1,
      column: 1,
      endColumn: 10,
      code: 'ABAP-HDR01',
      message: 'Program does not start with a REPORT or PROGRAM statement',
    });
  }

  // Check unused variables (warning)
  for (const [vUpper, info] of declaredVars.entries()) {
    const regex = new RegExp(`\\b${vUpper}\\b`, 'gi');
    const matches = source.match(regex) || [];
    if (matches.length <= 1) {
      diagnostics.push({
        severity: 'WARNING',
        line: info.line,
        column: 1,
        endColumn: 30,
        code: 'ABAP-VAR02',
        message: `Variable "${info.name}" is declared but never referenced`,
      });
    }
  }

  diagnostics.sort((a, b) => a.line - b.line);
  const errors = diagnostics.filter((d) => d.severity === 'ERROR').length;
  const warnings = diagnostics.filter((d) => d.severity === 'WARNING').length;

  return {
    ok: errors === 0,
    errors,
    warnings,
    diagnostics,
    symbols,
  };
}

function findNextCodeLine(lines, startIdx) {
  for (let i = startIdx; i < lines.length; i++) {
    const raw = lines[i];
    if (raw.startsWith('*')) continue;
    const t = raw.replace(/".*$/, '').trim();
    if (t) return t;
  }
  return null;
}
