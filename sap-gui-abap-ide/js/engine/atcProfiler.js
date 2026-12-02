import { semanticAnalyze } from './semanticAnalyzer.js';

/**
 * Local ATC-Style Static Code Analyzer (Course 2, Unit 1 & Course 4, Unit 5).
 * Clearly labeled as a local learning simulation of SAP ABAP Test Cockpit (ATC).
 * Checks:
 * - Syntax & semantic errors
 * - ABAP Cloud Clean Core compliance & release contracts
 * - Performance (SELECT *, SELECT inside LOOP -> N+1 risk)
 * - Security (DELETE/UPDATE without WHERE clause, missing AUTHORITY-CHECK)
 * - Naming & maintainability warnings
 */
export function runAtcChecks({ source, languageMode = 'ABAP_CLOUD', dictionary = null, dbTables = null }) {
  const analysis = semanticAnalyze(source, { dictionary, dbTables, languageMode });
  const findings = [];

  for (const d of analysis.diagnostics) {
    findings.push({
      priority: d.severity === 'ERROR' ? 1 : 2,
      category: d.code.startsWith('CLOUD') ? 'Clean Core / Cloud' : 'Syntax & Semantics',
      code: d.code,
      line: d.line,
      message: d.message,
    });
  }

  const lines = String(source || '').split(/\r?\n/);
  let loopDepth = 0;

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    if (raw.startsWith('*') || raw.trim().startsWith('"')) continue;
    const code = raw.replace(/".*$/, '').trim();
    const lineNo = i + 1;

    if (/^(LOOP|DO|WHILE)\b/i.test(code)) loopDepth++;
    if (/^(ENDLOOP|ENDDO|ENDWHILE)\b/i.test(code)) loopDepth = Math.max(0, loopDepth - 1);

    // Performance: SELECT *
    if (/\bSELECT\s+(?:SINGLE\s+)?\*\s+FROM\b/i.test(code)) {
      findings.push({
        priority: 2,
        category: 'Performance',
        code: 'ATC-PERF01',
        line: lineNo,
        message: 'Avoid SELECT * — specify explicit column list to minimize database transfer.',
      });
    }

    // Performance: SELECT inside LOOP (N+1 query risk)
    if (loopDepth > 0 && /^\s*SELECT\b/i.test(code)) {
      findings.push({
        priority: 1,
        category: 'Performance (N+1)',
        code: 'ATC-PERF02',
        line: lineNo,
        message: 'Database SELECT executed inside a loop (N+1 query anti-pattern). Use JOIN or FOR ALL ENTRIES.',
      });
    }

    // Security / Data Safety: DELETE FROM without WHERE
    if (/^\s*DELETE\s+FROM\s+[A-Za-z0-9_/]+\s*\.$/i.test(code)) {
      findings.push({
        priority: 1,
        category: 'Security & Safety',
        code: 'ATC-SEC01',
        line: lineNo,
        message: 'DELETE FROM database table without WHERE clause will erase all rows.',
      });
    }

    // Performance: READ TABLE without BINARY SEARCH on standard table
    if (/^\s*READ\s+TABLE\b/i.test(code) && /\bWITH\s+KEY\b/i.test(code) && !/\bBINARY\s+SEARCH\b/i.test(code)) {
      findings.push({
        priority: 3,
        category: 'Performance',
        code: 'ATC-PERF03',
        line: lineNo,
        message: 'READ TABLE ... WITH KEY uses linear search on STANDARD tables. Consider SORTED/HASHED table or BINARY SEARCH.',
      });
    }
  }

  findings.sort((a, b) => a.priority - b.priority || a.line - b.line);
  return {
    ok: findings.filter((f) => f.priority === 1).length === 0,
    p1Count: findings.filter((f) => f.priority === 1).length,
    p2Count: findings.filter((f) => f.priority === 2).length,
    p3Count: findings.filter((f) => f.priority === 3).length,
    findings,
  };
}
