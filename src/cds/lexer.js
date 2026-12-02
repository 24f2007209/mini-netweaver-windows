/**
 * CDS DDL / DDLX Lexer.
 * Produces positioned tokens (line, col) for accurate syntax error reporting.
 */

export function tokenizeCds(source) {
  const tokens = [];
  let i = 0;
  let line = 1;
  let col = 1;
  const len = source.length;

  const advance = () => {
    const ch = source[i++];
    if (ch === '\n') {
      line++;
      col = 1;
    } else {
      col++;
    }
    return ch;
  };

  while (i < len) {
    const ch = source[i];

    // Whitespace
    if (/\s/.test(ch)) {
      advance();
      continue;
    }

    // Line comments: // or --
    if ((ch === '/' && source[i + 1] === '/') || (ch === '-' && source[i + 1] === '-')) {
      while (i < len && source[i] !== '\n') advance();
      continue;
    }

    // Block comment: /* ... */
    if (ch === '/' && source[i + 1] === '*') {
      advance();
      advance();
      while (i < len && !(source[i] === '*' && source[i + 1] === '/')) {
        advance();
      }
      if (i < len) {
        advance();
        advance();
      }
      continue;
    }

    const startLine = line;
    const startCol = col;

    // Single-quoted string literal
    if (ch === "'") {
      advance();
      let val = '';
      while (i < len) {
        if (source[i] === "'" && source[i + 1] === "'") {
          val += "'";
          advance();
          advance();
        } else if (source[i] === "'") {
          advance();
          break;
        } else {
          val += advance();
        }
      }
      tokens.push({ type: 'STRING', value: val, line: startLine, col: startCol });
      continue;
    }

    // Number literal
    if (/[0-9]/.test(ch)) {
      let num = '';
      while (i < len && /[0-9]/.test(source[i])) num += advance();
      if (source[i] === '.' && source[i + 1] !== '.' && /[0-9]/.test(source[i + 1] || '')) {
        num += advance();
        while (i < len && /[0-9]/.test(source[i])) num += advance();
      }
      tokens.push({ type: 'NUMBER', value: num, line: startLine, col: startCol });
      continue;
    }

    // Multi-char operators
    const two = source.slice(i, i + 2);
    if (['..', '<=', '>=', '<>', '!='].includes(two)) {
      advance();
      advance();
      tokens.push({ type: 'OP', value: two, line: startLine, col: startCol });
      continue;
    }

    // Punctuation & single-char operators
    if ('@#:.,;()[]{}+-*/=<>'.includes(ch)) {
      advance();
      tokens.push({ type: 'PUNCT', value: ch, line: startLine, col: startCol });
      continue;
    }

    // Identifiers (including $parameters, $projection, $self, _Assoc)
    if (/[A-Za-z_$]/.test(ch)) {
      let id = '';
      while (i < len && /[A-Za-z0-9_$]/.test(source[i])) id += advance();
      tokens.push({ type: 'IDENT', value: id, line: startLine, col: startCol });
      continue;
    }

    throw new CdsSyntaxError(`Unexpected character "${ch}"`, startLine, startCol);
  }

  tokens.push({ type: 'EOF', value: '', line, col });
  return tokens;
}

export class CdsSyntaxError extends Error {
  constructor(message, line = 1, col = 1) {
    super(message);
    this.name = 'CdsSyntaxError';
    this.line = line;
    this.col = col;
  }
}
