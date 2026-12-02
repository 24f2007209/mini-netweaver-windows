/**
 * Modular ABAP Lexer.
 * Tokenizes ABAP source code with accurate line and column tracking.
 * Handles:
 * - Full-line (*) and inline (") comments
 * - Single-quoted strings ('...') with '' escaping
 * - String templates (|Hello { lv_name }|)
 * - Numeric literals (integers & decimals)
 * - Identifiers including hyphenated component/system names (sy-subrc, ls_emp-addr-city)
 * - Field symbols (<fs_row>)
 * - Operators (->, =>, &&, <=, >=, <>, !=, **, =, <, >, +, -, *, /, ~, @)
 * - Chained statement punctuation (:, ,, .)
 */

export class AbapLexError extends Error {
  constructor(message, line, column) {
    super(message);
    this.name = 'AbapLexError';
    this.line = line;
    this.column = column;
    this.code = 'LEX001';
  }
}

export function tokenizeAbap(source) {
  const tokens = [];
  const lines = String(source || '').split(/\r?\n/);

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    const rawLine = lines[lineIdx];
    const lineNo = lineIdx + 1;

    // Column-1 asterisk comment
    if (rawLine.startsWith('*')) continue;

    let i = 0;
    const len = rawLine.length;

    while (i < len) {
      const ch = rawLine[i];

      // Whitespace
      if (ch === ' ' || ch === '\t' || ch === '\r') {
        i++;
        continue;
      }

      // Inline double-quote comment
      if (ch === '"') {
        break;
      }

      const col = i + 1;

      // Single-quoted string literal
      if (ch === "'") {
        i++;
        let val = '';
        let closed = false;
        while (i < len) {
          if (rawLine[i] === "'" && rawLine[i + 1] === "'") {
            val += "'";
            i += 2;
          } else if (rawLine[i] === "'") {
            i++;
            closed = true;
            break;
          } else {
            val += rawLine[i++];
          }
        }
        if (!closed) {
          throw new AbapLexError("Unclosed string literal (missing closing ')", lineNo, col);
        }
        tokens.push({ type: 'STRING', value: val, line: lineNo, col });
        continue;
      }

      // String template |...|
      if (ch === '|') {
        i++;
        let val = '';
        let closed = false;
        while (i < len) {
          if (rawLine[i] === '\\' && i + 1 < len) {
            val += rawLine[i + 1];
            i += 2;
          } else if (rawLine[i] === '|') {
            i++;
            closed = true;
            break;
          } else {
            val += rawLine[i++];
          }
        }
        if (!closed) {
          throw new AbapLexError('Unclosed string template (missing closing "|")', lineNo, col);
        }
        tokens.push({ type: 'TEMPLATE', value: val, line: lineNo, col });
        continue;
      }

      // Field symbol <fs_name> or component access <fs_name>-field[-sub]
      if (ch === '<' && i + 1 < len && /[A-Za-z_]/.test(rawLine[i + 1])) {
        const fsMatch = rawLine.slice(i).match(/^<([A-Za-z_][A-Za-z0-9_]*)>((?:-[A-Za-z_][A-Za-z0-9_]*)*)/);
        if (fsMatch) {
          tokens.push({
            type: 'FIELDSYMBOL',
            value: `<${fsMatch[1].toUpperCase()}>${fsMatch[2].toUpperCase()}`,
            line: lineNo,
            col,
          });
          i += fsMatch[0].length;
          continue;
        }
      }

      // Two-character operators
      const two = rawLine.slice(i, i + 2);
      if (['->', '=>', '&&', '<=', '>=', '<>', '!=', '**'].includes(two)) {
        tokens.push({ type: 'OP', value: two, line: lineNo, col });
        i += 2;
        continue;
      }

      // Numbers
      if (/[0-9]/.test(ch)) {
        let num = '';
        while (i < len && /[0-9]/.test(rawLine[i])) num += rawLine[i++];
        if (rawLine[i] === '.' && /[0-9]/.test(rawLine[i + 1] || '')) {
          num += rawLine[i++];
          while (i < len && /[0-9]/.test(rawLine[i])) num += rawLine[i++];
        }
        tokens.push({ type: 'NUMBER', value: Number(num), raw: num, line: lineNo, col });
        continue;
      }

      // Namespaced SAP identifiers like /dmo/flight, /dmo/carrier, /dmo/travel
      if (ch === '/' && i + 1 < len && /[A-Za-z_]/.test(rawLine[i + 1])) {
        const nsMatch = rawLine.slice(i).match(/^\/[A-Za-z0-9_]+\/[A-Za-z0-9_]+/);
        if (nsMatch) {
          tokens.push({ type: 'IDENT', value: nsMatch[0], upper: nsMatch[0].toUpperCase(), line: lineNo, col });
          i += nsMatch[0].length;
          continue;
        }
      }

      // Identifiers (including hyphenated names like SY-SUBRC, ls_a-b, and interface~method)
      if (/[A-Za-z_]/.test(ch)) {
        let id = '';
        while (i < len) {
          const c = rawLine[i];
          if (/[A-Za-z0-9_]/.test(c)) {
            id += c;
            i++;
          } else if (c === '-' && rawLine[i + 1] !== '>' && /[A-Za-z0-9_]/.test(rawLine[i + 1] || '')) {
            id += c;
            i++;
          } else if (c === '~' && /[A-Za-z0-9_]/.test(rawLine[i + 1] || '')) {
            id += c;
            i++;
          } else {
            break;
          }
        }
        tokens.push({ type: 'IDENT', value: id, upper: id.toUpperCase(), line: lineNo, col });
        continue;
      }

      // Single-char punctuation & operators
      if ('.,:()[]{}@=<>+-*/~#'.includes(ch)) {
        tokens.push({ type: 'PUNCT', value: ch, line: lineNo, col });
        i++;
        continue;
      }

      throw new AbapLexError(`Unexpected character "${ch}"`, lineNo, col);
    }
  }

  tokens.push({ type: 'EOF', value: '', line: lines.length || 1, col: 1 });
  return tokens;
}
