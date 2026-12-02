import { ABAP_KEYWORDS } from './abapLanguage.js';

const KEYWORD_SET = new Set(ABAP_KEYWORDS.map((k) => k.toUpperCase()));

const OPEN_BLOCK_RE = /^(IF|CASE|LOOP|DO|WHILE|FORM|CLASS|METHOD|TRY)\b/i;
const CLOSE_BLOCK_RE = /^(ENDIF|ENDCASE|ENDLOOP|ENDDO|ENDWHILE|ENDFORM|ENDCLASS|ENDMETHOD|ENDTRY)\b/i;
const MID_BLOCK_RE = /^(ELSEIF|ELSE|WHEN|CATCH|CLEANUP)\b/i;
const SECTION_RE = /^(PUBLIC\s+SECTION|PROTECTED\s+SECTION|PRIVATE\s+SECTION)\b/i;

/**
 * Classic SAP Pretty Printer (Shift+F1).
 * Formats ABAP indentation and keyword casing while preserving comments and string literals.
 */
export function formatAbapCode(source, { keywordCase = 'UPPER', indentSize = 2 } = {}) {
  const lines = source.split(/\r?\n/);
  const result = [];
  let indent = 0;
  let inClassSection = false;
  let inStructDef = false;

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];

    // Preserve column-1 star comments verbatim
    if (raw.startsWith('*')) {
      result.push(raw);
      continue;
    }

    const trimmed = raw.trim();
    if (!trimmed) {
      result.push('');
      continue;
    }

    // Pure inline-comment line
    if (trimmed.startsWith('"')) {
      result.push(' '.repeat(indent * indentSize) + trimmed);
      continue;
    }

    // Split code vs trailing inline comment
    const { code, comment } = splitInlineComment(trimmed);
    const formattedCode = applyKeywordCase(code, keywordCase);

    // Dedent BEFORE writing closing / mid-block lines
    const isClose = CLOSE_BLOCK_RE.test(formattedCode);
    const isMid = MID_BLOCK_RE.test(formattedCode);
    const isEndStruct = /^END\s+OF\b/i.test(formattedCode);
    const isSection = SECTION_RE.test(formattedCode);

    if (isClose) {
      if (/^ENDCLASS\b/i.test(formattedCode) && inClassSection) {
        indent = Math.max(0, indent - 1);
        inClassSection = false;
      }
      indent = Math.max(0, indent - 1);
    } else if (isEndStruct) {
      indent = Math.max(0, indent - 1);
      inStructDef = false;
    } else if (isSection) {
      if (inClassSection) indent = Math.max(0, indent - 1);
    }

    const effectiveIndent = isMid ? Math.max(0, indent - 1) : indent;
    const prefix = ' '.repeat(effectiveIndent * indentSize);
    result.push(prefix + formattedCode + (comment ? ' ' + comment : ''));

    // Indent AFTER opening lines
    if (OPEN_BLOCK_RE.test(formattedCode) && !isClose) {
      indent++;
    } else if (/^(?:TYPES|DATA)\s*:?\s*BEGIN\s+OF\b/i.test(formattedCode) || /^BEGIN\s+OF\b/i.test(formattedCode)) {
      indent++;
      inStructDef = true;
    } else if (isSection) {
      indent++;
      inClassSection = true;
    }
  }

  return result.join('\n');
}

function splitInlineComment(line) {
  let inSingle = false;
  let inTemplate = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === "'" && !inTemplate) inSingle = !inSingle;
    else if (ch === '|' && !inSingle) inTemplate = !inTemplate;
    else if (ch === '"' && !inSingle && !inTemplate) {
      return { code: line.slice(0, i).trimEnd(), comment: line.slice(i) };
    }
  }
  return { code: line, comment: '' };
}

function applyKeywordCase(code, mode) {
  if (mode === 'NONE') return code;
  let out = '';
  let i = 0;
  const len = code.length;

  while (i < len) {
    const ch = code[i];
    // Preserve string literals
    if (ch === "'" || ch === '|') {
      const quote = ch;
      out += code[i++];
      while (i < len) {
        if (code[i] === quote && code[i + 1] === quote && quote === "'") {
          out += "''";
          i += 2;
        } else if (code[i] === quote) {
          out += code[i++];
          break;
        } else {
          out += code[i++];
        }
      }
      continue;
    }

    if (/[A-Za-z_]/.test(ch)) {
      let word = '';
      while (i < len && /[A-Za-z0-9_-]/.test(code[i])) word += code[i++];
      const upper = word.toUpperCase();
      if (KEYWORD_SET.has(upper)) {
        out += mode === 'UPPER' ? upper : word.toLowerCase();
      } else {
        out += word;
      }
      continue;
    }

    out += code[i++];
  }

  return out;
}
