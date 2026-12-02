import { tokenizeAbap } from './lexer.js';

/**
 * Modular Grammar-Based ABAP Parser.
 * Converts tokenized ABAP source into a structured Abstract Syntax Tree (AST)
 * with statement-level & expression-level nodes and source line/column metadata.
 */

export class AbapParseError extends Error {
  constructor(message, line = 1, column = 1, code = 'PARSE001') {
    super(message);
    this.name = 'AbapParseError';
    this.line = line;
    this.column = column;
    this.code = code;
  }
}

/**
 * Split flat token stream into logical statements terminated by '.'
 * and expand ABAP chained statements (e.g. DATA: a TYPE i, b TYPE string. -> two DATA statements).
 */
function splitStatements(tokens) {
  const rawStatements = [];
  let current = [];

  for (const tok of tokens) {
    if (tok.type === 'EOF') break;
    if (tok.type === 'PUNCT' && tok.value === '.') {
      if (current.length > 0) {
        rawStatements.push(current);
        current = [];
      }
    } else {
      current.push(tok);
    }
  }

  if (current.length > 0) {
    const first = current[0];
    throw new AbapParseError(
      `Statement starting with "${first.value}" is not terminated with a period "."`,
      first.line,
      first.col,
      'SYN001'
    );
  }

  // Expand chained statements (colon at top level, outside parentheses)
  const expanded = [];
  for (const stmt of rawStatements) {
    const colonIdx = findTopLevelToken(stmt, 'PUNCT', ':');
    if (colonIdx === -1) {
      expanded.push(stmt);
      continue;
    }

    const prefix = stmt.slice(0, colonIdx);
    const rest = stmt.slice(colonIdx + 1);
    const firstUpper = prefix[0]?.upper;

    // WRITE: a, b, c. -> keep as single WriteStatement with multiple items
    if (firstUpper === 'WRITE') {
      expanded.push([...prefix, ...rest]);
      continue;
    }

    // Split rest by top-level commas into individual statements with shared prefix
    const parts = splitTopLevelCommas(rest);
    for (const part of parts) {
      if (part.length > 0) {
        expanded.push([...prefix, ...part]);
      }
    }
  }

  return expanded;
}

function findTopLevelToken(tokens, type, value) {
  let depth = 0;
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.type === 'PUNCT' && (t.value === '(' || t.value === '[')) depth++;
    else if (t.type === 'PUNCT' && (t.value === ')' || t.value === ']')) depth--;
    else if (depth === 0 && t.type === type && t.value === value) return i;
  }
  return -1;
}

function splitTopLevelCommas(tokens) {
  const groups = [];
  let cur = [];
  let depth = 0;
  for (const t of tokens) {
    if (t.type === 'PUNCT' && (t.value === '(' || t.value === '[')) depth++;
    else if (t.type === 'PUNCT' && (t.value === ')' || t.value === ']')) depth--;
    if (depth === 0 && t.type === 'PUNCT' && t.value === ',') {
      groups.push(cur);
      cur = [];
    } else {
      cur.push(t);
    }
  }
  if (cur.length > 0) groups.push(cur);
  return groups;
}

/**
 * Recursive-descent expression parser with full operator precedence:
 * OR -> AND -> NOT -> Comparisons (=, <>, <, <=, >, >=, IS [NOT] INITIAL/BOUND/ASSIGNED, BETWEEN, IN)
 * -> Concatenation (&&) -> Additive (+, -) -> Multiplicative (*, /, DIV, MOD) -> Power (**)
 * -> Unary (+, -) -> Postfix (method calls ->m(), =>m(), table expr tab[...]) -> Primary
 */
export function parseExpression(tokens) {
  let pos = 0;
  const peek = (o = 0) => tokens[pos + o] || null;
  const next = () => tokens[pos++];
  const isWord = (w, o = 0) => {
    const t = peek(o);
    return t && t.type === 'IDENT' && t.upper === w;
  };
  const isOp = (v, o = 0) => {
    const t = peek(o);
    return t && (t.type === 'OP' || t.type === 'PUNCT') && t.value === v;
  };

  function parseOr() {
    let left = parseAnd();
    while (isWord('OR')) {
      const op = next();
      const right = parseAnd();
      left = { type: 'BinaryExpr', op: 'OR', left, right, line: op.line };
    }
    return left;
  }

  function parseAnd() {
    let left = parseNot();
    while (isWord('AND')) {
      const op = next();
      const right = parseNot();
      left = { type: 'BinaryExpr', op: 'AND', left, right, line: op.line };
    }
    return left;
  }

  function parseNot() {
    if (isWord('NOT')) {
      const op = next();
      return { type: 'UnaryExpr', op: 'NOT', operand: parseNot(), line: op.line };
    }
    return parseComparison();
  }

  function parseComparison() {
    let left = parseConcat();
    const t = peek();
    if (!t) return left;

    // IS [NOT] INITIAL | BOUND | ASSIGNED
    if (isWord('IS')) {
      const opTok = next();
      let negated = false;
      if (isWord('NOT')) {
        next();
        negated = true;
      }
      const pred = next();
      if (!pred || !['INITIAL', 'BOUND', 'ASSIGNED'].includes(pred.upper)) {
        throw new AbapParseError(`Expected INITIAL, BOUND, or ASSIGNED after IS`, opTok.line, opTok.col);
      }
      return { type: 'IsCheckExpr', target: left, predicate: pred.upper, negated, line: opTok.line };
    }

    // BETWEEN low AND high
    if (isWord('BETWEEN')) {
      const opTok = next();
      const low = parseConcat();
      if (!isWord('AND')) throw new AbapParseError('Expected AND in BETWEEN expression', opTok.line, opTok.col);
      next();
      const high = parseConcat();
      return { type: 'BetweenExpr', target: left, low, high, line: opTok.line };
    }

    // IN range_table
    if (isWord('IN')) {
      const opTok = next();
      const rangeExpr = parseConcat();
      return { type: 'InRangeExpr', target: left, range: rangeExpr, line: opTok.line };
    }

    const cmpOps = {
      '=': '=', EQ: '=',
      '<>': '<>', '!=': '<>', NE: '<>',
      '<': '<', LT: '<',
      '<=': '<=', LE: '<=',
      '>': '>', GT: '>',
      '>=': '>=', GE: '>=',
      CS: 'CS', CP: 'CP', CO: 'CO', CA: 'CA',
    };
    const key = t.type === 'IDENT' ? t.upper : t.value;
    if (cmpOps[key]) {
      next();
      const right = parseConcat();
      return { type: 'BinaryExpr', op: cmpOps[key], left, right, line: t.line };
    }
    return left;
  }

  function parseConcat() {
    let left = parseAdditive();
    while (isOp('&&')) {
      const op = next();
      const right = parseAdditive();
      left = { type: 'BinaryExpr', op: '&&', left, right, line: op.line };
    }
    return left;
  }

  function parseAdditive() {
    let left = parseMultiplicative();
    while (isOp('+') || isOp('-')) {
      const op = next();
      const right = parseMultiplicative();
      left = { type: 'BinaryExpr', op: op.value, left, right, line: op.line };
    }
    return left;
  }

  function parseMultiplicative() {
    let left = parsePower();
    while (isOp('*') || isOp('/') || isWord('DIV') || isWord('MOD')) {
      const op = next();
      const right = parsePower();
      left = { type: 'BinaryExpr', op: op.upper || op.value, left, right, line: op.line };
    }
    return left;
  }

  function parsePower() {
    let left = parseUnary();
    while (isOp('**')) {
      const op = next();
      const right = parseUnary();
      left = { type: 'BinaryExpr', op: '**', left, right, line: op.line };
    }
    return left;
  }

  function parseUnary() {
    if (isOp('-') || isOp('+')) {
      const op = next();
      return { type: 'UnaryExpr', op: op.value, operand: parseUnary(), line: op.line };
    }
    return parsePostfix();
  }

  function parsePostfix() {
    let expr = parsePrimary();

    while (peek()) {
      // Object member / method call: obj->attr or obj->meth( ... )
      if (isOp('->') || isOp('=>')) {
        const op = next().value;
        const memberTok = next();
        if (!memberTok) throw new AbapParseError(`Expected member name after ${op}`, expr.line, 1);
        if (isOp('(')) {
          const args = parseCallArgs();
          expr = { type: 'MethodCallExpr', receiver: expr, op, method: memberTok.upper, args, line: memberTok.line };
        } else {
          expr = { type: 'MemberAccessExpr', receiver: expr, op, member: memberTok.upper, line: memberTok.line };
        }
        continue;
      }

      // Table expression: itab[ 1 ] or itab[ key = val ]
      if (isOp('[')) {
        const openTok = next();
        const inner = [];
        let depth = 0;
        while (peek()) {
          if (isOp('[')) depth++;
          if (isOp(']')) {
            if (depth === 0) {
              next();
              break;
            }
            depth--;
          }
          inner.push(next());
        }
        expr = { type: 'TableExpr', table: expr, selectorTokens: inner, line: openTok.line };
        continue;
      }

      break;
    }
    return expr;
  }

  function parseCallArgs() {
    next(); // '('
    const args = [];
    const named = {};
    let cur = [];
    let depth = 0;

    const flush = () => {
      if (cur.length === 0) return;
      // Check named argument: iv_x = expr
      const eqIdx = findTopLevelToken(cur, 'PUNCT', '=');
      if (eqIdx === 1 && cur[0].type === 'IDENT') {
        named[cur[0].upper] = parseExpression(cur.slice(2));
      } else {
        args.push(parseExpression(cur));
      }
      cur = [];
    };

    while (peek()) {
      const t = peek();
      if (isOp('(')) {
        depth++;
        cur.push(next());
      } else if (isOp(')')) {
        if (depth === 0) {
          next();
          flush();
          break;
        }
        depth--;
        cur.push(next());
      } else if (depth === 0 && isOp(',')) {
        next();
        flush();
      } else if (
        depth === 0 &&
        cur.length >= 3 &&
        t.type === 'IDENT' &&
        isOp('=', 1)
      ) {
        // ABAP space-separated named args: foo( iv_a = 1 iv_b = 2 )
        flush();
        cur.push(next());
      } else {
        cur.push(next());
      }
    }
    return { positional: args, named };
  }

  function parsePrimary() {
    const t = peek();
    if (!t) throw new AbapParseError('Unexpected end of expression', 1, 1);

    if (isOp('(')) {
      next();
      const inner = parseOr();
      if (isOp(')')) next();
      return inner;
    }

    // Constructor expressions: NEW, CONV, CAST, COND, SWITCH, VALUE, CORRESPONDING, REDUCE, FILTER
    if (
      t.type === 'IDENT' &&
      ['NEW', 'CONV', 'CAST', 'COND', 'SWITCH', 'VALUE', 'CORRESPONDING', 'REDUCE', 'FILTER'].includes(t.upper)
    ) {
      const kw = next();
      let typeName = '#';
      if (isOp('#')) {
        next();
      } else if (peek()?.type === 'IDENT') {
        typeName = next().upper;
      }
      if (isOp('(')) {
        const rawInner = [];
        next(); // '('
        let depth = 0;
        while (peek()) {
          if (isOp('(')) depth++;
          if (isOp(')')) {
            if (depth === 0) {
              next();
              break;
            }
            depth--;
          }
          rawInner.push(next());
        }
        return {
          type: 'ConstructorExpr',
          operator: kw.upper,
          typeName,
          innerTokens: rawInner,
          line: kw.line,
        };
      }
      return { type: 'IdentifierExpr', name: kw.upper, line: kw.line };
    }

    if (t.type === 'NUMBER') {
      next();
      return { type: 'LiteralExpr', valueType: 'NUMBER', value: t.value, line: t.line };
    }
    if (t.type === 'STRING') {
      next();
      return { type: 'LiteralExpr', valueType: 'STRING', value: t.value, line: t.line };
    }
    if (t.type === 'TEMPLATE') {
      next();
      return { type: 'TemplateExpr', raw: t.value, line: t.line };
    }
    if (t.type === 'FIELDSYMBOL') {
      next();
      return { type: 'FieldSymbolExpr', name: t.value, line: t.line };
    }
    if (t.type === 'PUNCT' && t.value === '@') {
      next();
      return parsePrimary();
    }
    if (t.type === 'IDENT') {
      next();
      if (t.upper === 'ABAP_TRUE') return { type: 'LiteralExpr', valueType: 'BOOL', value: 'X', line: t.line };
      if (t.upper === 'ABAP_FALSE') return { type: 'LiteralExpr', valueType: 'BOOL', value: '', line: t.line };
      if (t.upper === 'SPACE') return { type: 'LiteralExpr', valueType: 'STRING', value: ' ', line: t.line };

      // Built-in function call: strlen( x ), lines( itab ), to_upper( s ), to_lower( s ), abs( n ), round( ... )
      if (isOp('(')) {
        const args = parseCallArgs();
        return { type: 'FuncCallExpr', name: t.upper, args, line: t.line };
      }

      return { type: 'IdentifierExpr', name: t.upper, raw: t.value, line: t.line };
    }

    throw new AbapParseError(`Unexpected token "${t.value}" in expression`, t.line, t.col);
  }

  // Verify balanced parentheses/brackets across the expression token slice
  let parenDepth = 0;
  let bracketDepth = 0;
  for (const tok of tokens) {
    if (tok.type === 'PUNCT' && tok.value === '(') parenDepth++;
    else if (tok.type === 'PUNCT' && tok.value === ')') {
      parenDepth--;
      if (parenDepth < 0) throw new AbapParseError('Unmatched closing parenthesis ")"', tok.line, tok.col, 'SYN002');
    } else if (tok.type === 'PUNCT' && tok.value === '[') bracketDepth++;
    else if (tok.type === 'PUNCT' && tok.value === ']') {
      bracketDepth--;
      if (bracketDepth < 0) throw new AbapParseError('Unmatched closing bracket "]"', tok.line, tok.col, 'SYN002');
    }
  }
  if (parenDepth > 0) {
    const firstOpen = tokens.find((t) => t.type === 'PUNCT' && t.value === '(') || tokens[0];
    throw new AbapParseError('Unclosed parenthesis "(" in expression', firstOpen?.line || 1, firstOpen?.col || 1, 'SYN002');
  }
  if (bracketDepth > 0) {
    const firstOpen = tokens.find((t) => t.type === 'PUNCT' && t.value === '[') || tokens[0];
    throw new AbapParseError('Unclosed bracket "[" in expression', firstOpen?.line || 1, firstOpen?.col || 1, 'SYN002');
  }

  return parseOr();
}

/**
 * Parse complete ABAP source code into a Program AST.
 */
export function parseAbap(source) {
  const tokens = tokenizeAbap(source);
  const rawStatements = splitStatements(tokens);
  let idx = 0;

  function parseBlock(stopKeywords = []) {
    const body = [];
    while (idx < rawStatements.length) {
      const stmt = rawStatements[idx];
      const first = stmt[0];
      const kw = first.type === 'IDENT' ? first.upper : '';
      if (stopKeywords.includes(kw)) break;
      const node = parseStatement(stmt);
      if (node) body.push(node);
    }
    return body;
  }

  function parseStatement(stmt) {
    const first = stmt[0];
    const kw = first.type === 'IDENT' ? first.upper : '';
    const line = first.line;
    const col = first.col;

    // 0. Guard against stray/unmatched block closers or mid-block keywords
    const STRAY_BLOCK_KEYWORDS = new Set([
      'ENDIF', 'ELSE', 'ELSEIF', 'ENDCASE', 'WHEN', 'ENDDO', 'ENDWHILE',
      'ENDLOOP', 'ENDFORM', 'ENDMETHOD', 'ENDCLASS', 'ENDTRY', 'CATCH', 'CLEANUP',
    ]);
    if (STRAY_BLOCK_KEYWORDS.has(kw)) {
      throw new AbapParseError(
        `Unexpected "${kw}" without a matching opening block statement`,
        line,
        col,
        'BLK010'
      );
    }

    // 1. Program headers & events
    if (kw === 'REPORT' || kw === 'PROGRAM') {
      idx++;
      return { type: 'ProgramHeader', keyword: kw, name: stmt[1]?.upper || 'UNNAMED', line, col };
    }
    if (kw === 'INCLUDE') {
      idx++;
      return { type: 'IncludeStmt', name: stmt[1]?.upper || '', line, col };
    }
    if (['INITIALIZATION', 'START-OF-SELECTION', 'TOP-OF-PAGE', 'END-OF-SELECTION'].includes(kw)) {
      idx++;
      return { type: 'EventBlockStmt', event: kw, line, col };
    }
    if (kw === 'AT' && stmt[1]?.upper === 'SELECTION-SCREEN') {
      idx++;
      return { type: 'EventBlockStmt', event: 'AT SELECTION-SCREEN', line, col };
    }

    // 2. TYPES: BEGIN OF ... END OF ... (block)
    if (kw === 'TYPES' && stmt[1]?.upper === 'BEGIN' && stmt[2]?.upper === 'OF') {
      const structName = stmt[3]?.upper;
      idx++;
      const fields = [];
      while (idx < rawStatements.length) {
        const cur = rawStatements[idx];
        const isEnd =
          (cur[0]?.upper === 'TYPES' && cur[1]?.upper === 'END' && cur[2]?.upper === 'OF') ||
          (cur[0]?.upper === 'END' && cur[1]?.upper === 'OF');
        if (isEnd) {
          idx++;
          break;
        }
        const fTokens = cur[0]?.upper === 'TYPES' ? cur.slice(1) : cur;
        fields.push(parseFieldSpec(fTokens));
        idx++;
      }
      return { type: 'TypesStructDecl', name: structName, fields, line, col };
    }

    // 3. DATA: BEGIN OF ... END OF ... (inline structure variable)
    if (kw === 'DATA' && stmt[1]?.upper === 'BEGIN' && stmt[2]?.upper === 'OF') {
      const varName = stmt[3]?.upper;
      const hasOccurs = stmt.some((t) => t.upper === 'OCCURS');
      idx++;
      const fields = [];
      while (idx < rawStatements.length) {
        const cur = rawStatements[idx];
        const isEnd =
          (cur[0]?.upper === 'DATA' && cur[1]?.upper === 'END' && cur[2]?.upper === 'OF') ||
          (cur[0]?.upper === 'END' && cur[1]?.upper === 'OF');
        if (isEnd) {
          idx++;
          break;
        }
        const fTokens = cur[0]?.upper === 'DATA' ? cur.slice(1) : cur;
        fields.push(parseFieldSpec(fTokens));
        idx++;
      }
      return { type: 'DataStructDecl', name: varName, fields, isTable: hasOccurs, line, col };
    }

    // 4. TYPES elementary / table type
    if (kw === 'TYPES') {
      idx++;
      const spec = parseFieldSpec(stmt.slice(1));
      return { type: 'TypesDecl', ...spec, line, col };
    }

    // 5. DATA / FINAL / CONSTANTS / PARAMETERS / PARAMETER / SELECT-OPTIONS / FIELD-SYMBOLS / CLASS-DATA
    if (['DATA', 'FINAL', 'CONSTANTS', 'PARAMETERS', 'PARAMETER', 'SELECT-OPTIONS', 'FIELD-SYMBOLS', 'CLASS-DATA'].includes(kw)) {
      idx++;
      // Inline declaration: DATA(lv_x) = expr. or FINAL(lv_x) = expr.
      if ((kw === 'DATA' || kw === 'FINAL') && stmt[1]?.value === '(' && stmt[3]?.value === ')') {
        const varName = stmt[2].upper;
        const eqIdx = findTopLevelToken(stmt, 'PUNCT', '=');
        if (eqIdx === -1) throw new AbapParseError(`Expected "=" in inline ${kw}(...) declaration`, line, col);
        return {
          type: 'InlineDataAssign',
          name: varName,
          isFinal: kw === 'FINAL',
          expr: parseExpression(stmt.slice(eqIdx + 1)),
          line,
          col,
        };
      }
      if (kw === 'SELECT-OPTIONS') {
        const name = stmt[1]?.upper;
        const forIdx = stmt.findIndex((t) => t.upper === 'FOR');
        const target = forIdx !== -1 ? stmt[forIdx + 1]?.upper : 'STRING';
        return { type: 'SelectOptionsDecl', name, target, line, col };
      }
      if (kw === 'FIELD-SYMBOLS') {
        const fsName = stmt[1]?.value;
        const typeIdx = stmt.findIndex((t) => t.upper === 'TYPE' || t.upper === 'LIKE');
        const typeName = typeIdx !== -1 ? stmt[typeIdx + 1]?.upper : 'ANY';
        return { type: 'FieldSymbolDecl', name: fsName, typeName, line, col };
      }
      const spec = parseFieldSpec(stmt.slice(1));
      const normalizedKind = kw === 'PARAMETER' ? 'PARAMETERS' : kw;
      return { type: 'VarDecl', kind: normalizedKind, ...spec, line, col };
    }

    // 6. IF ... ELSEIF ... ELSE ... ENDIF
    if (kw === 'IF') {
      const cond = parseExpression(stmt.slice(1));
      idx++;
      const consequent = parseBlock(['ELSEIF', 'ELSE', 'ENDIF']);
      const elseIfs = [];
      let alternate = [];

      while (idx < rawStatements.length && rawStatements[idx][0]?.upper === 'ELSEIF') {
        const eiStmt = rawStatements[idx];
        const eiCond = parseExpression(eiStmt.slice(1));
        idx++;
        const eiBody = parseBlock(['ELSEIF', 'ELSE', 'ENDIF']);
        elseIfs.push({ cond: eiCond, body: eiBody, line: eiStmt[0].line });
      }
      if (idx < rawStatements.length && rawStatements[idx][0]?.upper === 'ELSE') {
        idx++;
        alternate = parseBlock(['ENDIF']);
      }
      if (idx >= rawStatements.length || rawStatements[idx][0]?.upper !== 'ENDIF') {
        throw new AbapParseError(`Missing ENDIF for IF opened on line ${line}`, line, col, 'BLK001');
      }
      idx++; // consume ENDIF
      return { type: 'IfStmt', cond, consequent, elseIfs, alternate, line, col };
    }

    // 7. CASE ... WHEN ... WHEN OTHERS ... ENDCASE
    if (kw === 'CASE') {
      const discriminant = parseExpression(stmt.slice(1));
      idx++;
      const cases = [];
      let others = [];
      while (idx < rawStatements.length && rawStatements[idx][0]?.upper === 'WHEN') {
        const wStmt = rawStatements[idx];
        idx++;
        if (wStmt[1]?.upper === 'OTHERS') {
          others = parseBlock(['ENDCASE']);
        } else {
          const values = splitTopLevelCommas(wStmt.slice(1))
            .flatMap((g) => splitByWord(g, 'OR'))
            .map((toks) => parseExpression(toks));
          const body = parseBlock(['WHEN', 'ENDCASE']);
          cases.push({ values, body, line: wStmt[0].line });
        }
      }
      if (idx >= rawStatements.length || rawStatements[idx][0]?.upper !== 'ENDCASE') {
        throw new AbapParseError(`Missing ENDCASE for CASE opened on line ${line}`, line, col, 'BLK002');
      }
      idx++;
      return { type: 'CaseStmt', discriminant, cases, others, line, col };
    }

    // 8. DO [n TIMES] ... ENDDO
    if (kw === 'DO') {
      let timesExpr = null;
      const timesIdx = stmt.findIndex((t) => t.upper === 'TIMES');
      if (timesIdx > 1) {
        timesExpr = parseExpression(stmt.slice(1, timesIdx));
      }
      idx++;
      const body = parseBlock(['ENDDO']);
      if (idx >= rawStatements.length || rawStatements[idx][0]?.upper !== 'ENDDO') {
        throw new AbapParseError(`Missing ENDDO for DO opened on line ${line}`, line, col, 'BLK003');
      }
      idx++;
      return { type: 'DoStmt', timesExpr, body, line, col };
    }

    // 9. WHILE cond ... ENDWHILE
    if (kw === 'WHILE') {
      const cond = parseExpression(stmt.slice(1));
      idx++;
      const body = parseBlock(['ENDWHILE']);
      if (idx >= rawStatements.length || rawStatements[idx][0]?.upper !== 'ENDWHILE') {
        throw new AbapParseError(`Missing ENDWHILE for WHILE opened on line ${line}`, line, col, 'BLK004');
      }
      idx++;
      return { type: 'WhileStmt', cond, body, line, col };
    }

    // 10. LOOP AT itab INTO wa / ASSIGNING <fs> [WHERE ...] ... ENDLOOP
    if (kw === 'LOOP' && stmt[1]?.upper === 'AT') {
      const tableName = stmt[2]?.upper;
      let target = null;
      let targetKind = 'INTO';
      let whereExpr = null;

      const intoIdx = stmt.findIndex((t) => t.upper === 'INTO');
      const assignIdx = stmt.findIndex((t) => t.upper === 'ASSIGNING');
      const whereIdx = stmt.findIndex((t) => t.upper === 'WHERE');

      if (intoIdx !== -1) {
        targetKind = 'INTO';
        const nextTok = stmt[intoIdx + 1];
        if (nextTok?.upper === 'DATA' && stmt[intoIdx + 2]?.value === '(') {
          target = stmt[intoIdx + 3]?.upper;
          targetKind = 'INTO_INLINE';
        } else {
          target = nextTok?.upper;
        }
      } else if (assignIdx !== -1) {
        targetKind = 'ASSIGNING';
        const nextTok = stmt[assignIdx + 1];
        if (nextTok?.upper === 'FIELD-SYMBOL' && stmt[assignIdx + 2]?.value === '(') {
          target = stmt[assignIdx + 3]?.value;
        } else {
          target = nextTok?.value;
        }
      }

      if (whereIdx !== -1) {
        whereExpr = parseExpression(stmt.slice(whereIdx + 1));
      }

      idx++;
      const body = parseBlock(['ENDLOOP']);
      if (idx >= rawStatements.length || rawStatements[idx][0]?.upper !== 'ENDLOOP') {
        throw new AbapParseError(`Missing ENDLOOP for LOOP opened on line ${line}`, line, col, 'BLK005');
      }
      idx++;
      return { type: 'LoopStmt', tableName, target, targetKind, whereExpr, body, line, col };
    }

    // 11. Loop control: EXIT, CONTINUE, CHECK, RETURN
    if (kw === 'EXIT' || kw === 'CONTINUE' || kw === 'RETURN') {
      idx++;
      return { type: 'ControlStmt', keyword: kw, line, col };
    }
    if (kw === 'CHECK') {
      idx++;
      return { type: 'CheckStmt', cond: parseExpression(stmt.slice(1)), line, col };
    }

    // 12. FORM ... ENDFORM
    if (kw === 'FORM') {
      const formName = stmt[1]?.upper;
      const params = parseFormSignature(stmt.slice(2));
      idx++;
      const body = parseBlock(['ENDFORM']);
      if (idx >= rawStatements.length || rawStatements[idx][0]?.upper !== 'ENDFORM') {
        throw new AbapParseError(`Missing ENDFORM for FORM ${formName} opened on line ${line}`, line, col, 'BLK006');
      }
      idx++;
      return { type: 'FormDecl', name: formName, params, body, line, col };
    }

    // 13. PERFORM form_name [USING ...] [CHANGING ...] [TABLES ...]
    if (kw === 'PERFORM') {
      idx++;
      const formName = stmt[1]?.upper;
      const args = parsePerformArgs(stmt.slice(2));
      return { type: 'PerformStmt', name: formName, args, line, col };
    }

    // 14. CLASS ... DEFINITION / IMPLEMENTATION ... ENDCLASS
    if (kw === 'CLASS') {
      const className = stmt[1]?.upper;
      const mode = stmt[2]?.upper;
      if (mode === 'DEFINITION') {
        const inhIdx = stmt.findIndex((t) => t.upper === 'INHERITING');
        const superClass = inhIdx !== -1 && stmt[inhIdx + 1]?.upper === 'FROM' ? stmt[inhIdx + 2]?.upper : null;
        const isAbstract = stmt.some((t) => t.upper === 'ABSTRACT');
        const isForTesting = stmt.some((t, idx2) => t.upper === 'FOR' && stmt[idx2 + 1]?.upper === 'TESTING');
        idx++;
        const sections = { PUBLIC: [], PROTECTED: [], PRIVATE: [] };
        const interfaces = [];
        const aliases = {};
        let curSection = 'PUBLIC';
        while (idx < rawStatements.length && rawStatements[idx][0]?.upper !== 'ENDCLASS') {
          const s = rawStatements[idx];
          const skw = s[0]?.upper;
          if (skw === 'PUBLIC' && s[1]?.upper === 'SECTION') {
            curSection = 'PUBLIC';
            idx++;
          } else if (skw === 'PROTECTED' && s[1]?.upper === 'SECTION') {
            curSection = 'PROTECTED';
            idx++;
          } else if (skw === 'PRIVATE' && s[1]?.upper === 'SECTION') {
            curSection = 'PRIVATE';
            idx++;
          } else if (skw === 'INTERFACES') {
            interfaces.push(s[1]?.upper);
            idx++;
          } else if (skw === 'ALIASES' && s[2]?.upper === 'FOR') {
            aliases[s[1]?.upper] = s[3]?.upper;
            idx++;
          } else if (skw === 'METHODS' || skw === 'CLASS-METHODS') {
            sections[curSection].push(parseMethodSignature(s, skw === 'CLASS-METHODS'));
            idx++;
          } else if (skw === 'DATA' || skw === 'CLASS-DATA' || skw === 'CONSTANTS' || skw === 'TYPES') {
            const decl = parseStatement(s);
            sections[curSection].push(decl);
          } else {
            idx++;
          }
        }
        if (idx >= rawStatements.length || rawStatements[idx][0]?.upper !== 'ENDCLASS') {
          throw new AbapParseError(`Missing ENDCLASS for CLASS ${className} DEFINITION`, line, col, 'BLK007');
        }
        idx++;
        return { type: 'ClassDef', name: className, superClass, isAbstract, isForTesting, interfaces, aliases, sections, line, col };
      }

      if (mode === 'IMPLEMENTATION') {
        idx++;
        const methods = [];
        while (idx < rawStatements.length && rawStatements[idx][0]?.upper !== 'ENDCLASS') {
          const s = rawStatements[idx];
          if (s[0]?.upper === 'METHOD') {
            const mName = s[1]?.upper;
            const mLine = s[0].line;
            idx++;
            const body = parseBlock(['ENDMETHOD']);
            if (idx >= rawStatements.length || rawStatements[idx][0]?.upper !== 'ENDMETHOD') {
              throw new AbapParseError(`Missing ENDMETHOD for METHOD ${mName}`, mLine, 1, 'BLK008');
            }
            idx++;
            methods.push({ name: mName, body, line: mLine });
          } else {
            idx++;
          }
        }
        if (idx >= rawStatements.length || rawStatements[idx][0]?.upper !== 'ENDCLASS') {
          throw new AbapParseError(`Missing ENDCLASS for CLASS ${className} IMPLEMENTATION`, line, col, 'BLK007');
        }
        idx++;
        return { type: 'ClassImpl', name: className, methods, line, col };
      }
    }

    // 15. INTERFACE ... ENDINTERFACE
    if (kw === 'INTERFACE') {
      const intfName = stmt[1]?.upper;
      idx++;
      const methods = [];
      while (idx < rawStatements.length && rawStatements[idx][0]?.upper !== 'ENDINTERFACE') {
        const s = rawStatements[idx];
        if (s[0]?.upper === 'METHODS' || s[0]?.upper === 'CLASS-METHODS') {
          methods.push(parseMethodSignature(s, s[0]?.upper === 'CLASS-METHODS'));
        }
        idx++;
      }
      if (idx < rawStatements.length && rawStatements[idx][0]?.upper === 'ENDINTERFACE') idx++;
      return { type: 'InterfaceDef', name: intfName, methods, line, col };
    }

    // 16. TRY ... CATCH ... CLEANUP ... ENDTRY
    if (kw === 'TRY') {
      idx++;
      const tryBody = parseBlock(['CATCH', 'CLEANUP', 'ENDTRY']);
      const catches = [];
      let cleanup = [];
      while (idx < rawStatements.length && rawStatements[idx][0]?.upper === 'CATCH') {
        const cStmt = rawStatements[idx];
        const exClass = cStmt[1]?.upper || 'CX_ROOT';
        const intoIdx = cStmt.findIndex((t) => t.upper === 'INTO');
        let intoVar = null;
        if (intoIdx !== -1) {
          intoVar = cStmt[intoIdx + 1]?.upper === 'DATA' ? cStmt[intoIdx + 3]?.upper : cStmt[intoIdx + 1]?.upper;
        }
        idx++;
        const cBody = parseBlock(['CATCH', 'CLEANUP', 'ENDTRY']);
        catches.push({ exceptionClass: exClass, intoVar, body: cBody, line: cStmt[0].line });
      }
      if (idx < rawStatements.length && rawStatements[idx][0]?.upper === 'CLEANUP') {
        idx++;
        cleanup = parseBlock(['ENDTRY']);
      }
      if (idx >= rawStatements.length || rawStatements[idx][0]?.upper !== 'ENDTRY') {
        throw new AbapParseError(`Missing ENDTRY for TRY opened on line ${line}`, line, col, 'BLK009');
      }
      idx++;
      return { type: 'TryStmt', tryBody, catches, cleanup, line, col };
    }

    if (kw === 'RAISE' && stmt[1]?.upper === 'EXCEPTION') {
      idx++;
      const typeIdx = stmt.findIndex((t) => t.upper === 'TYPE');
      const exClass = typeIdx !== -1 ? stmt[typeIdx + 1]?.upper : 'CX_ROOT';
      return { type: 'RaiseExceptionStmt', exceptionClass: exClass, line, col };
    }

    // 17. CREATE OBJECT lo_ref [TYPE lcl_cls] [EXPORTING ...]
    if (kw === 'CREATE' && stmt[1]?.upper === 'OBJECT') {
      idx++;
      const target = stmt[2]?.upper;
      const typeIdx = stmt.findIndex((t) => t.upper === 'TYPE');
      const className = typeIdx !== -1 ? stmt[typeIdx + 1]?.upper : null;
      const expIdx = stmt.findIndex((t) => t.upper === 'EXPORTING');
      const exporting = expIdx !== -1 ? parseNamedPairs(stmt.slice(expIdx + 1)) : {};
      return { type: 'CreateObjectStmt', target, className, exporting, line, col };
    }

    // 18. CALL FUNCTION 'FM_NAME' [EXPORTING ...] [IMPORTING ...] [CHANGING ...]
    if (kw === 'CALL' && stmt[1]?.upper === 'FUNCTION') {
      idx++;
      const fnName = stmt[2]?.type === 'STRING' ? stmt[2].value.toUpperCase() : stmt[2]?.upper;
      const sections = parseCallSections(stmt.slice(3));
      return { type: 'CallFunctionStmt', fnName, ...sections, line, col };
    }

    // 19. CALL METHOD obj->m ...
    if (kw === 'CALL' && stmt[1]?.upper === 'METHOD') {
      idx++;
      const expr = parseExpression(stmt.slice(2));
      return { type: 'ExprStmt', expr, line, col };
    }

    // 20. Output statements: WRITE, ULINE, SKIP, NEW-LINE, FORMAT
    if (kw === 'WRITE') {
      idx++;
      return parseWriteStmt(stmt.slice(1), line, col);
    }
    if (kw === 'ULINE') {
      idx++;
      return { type: 'UlineStmt', line, col };
    }
    if (kw === 'SKIP') {
      idx++;
      const countExpr = stmt.length > 1 ? parseExpression(stmt.slice(1)) : { type: 'LiteralExpr', valueType: 'NUMBER', value: 1, line };
      return { type: 'SkipStmt', countExpr, line, col };
    }
    if (kw === 'NEW-LINE') {
      idx++;
      return { type: 'NewLineStmt', line, col };
    }
    if (kw === 'FORMAT') {
      idx++;
      return { type: 'FormatStmt', tokens: stmt.slice(1).map((t) => t.upper || t.value), line, col };
    }

    // 21. Internal table statements: APPEND, INSERT, MODIFY, DELETE, READ TABLE, SORT, COLLECT, DESCRIBE TABLE, CLEAR, REFRESH, FREE, ASSIGN
    if (kw === 'APPEND') {
      idx++;
      const toIdx = stmt.findIndex((t) => t.upper === 'TO');
      if (toIdx === -1) throw new AbapParseError('Expected TO in APPEND statement', line, col);
      const valueExpr = parseExpression(stmt.slice(1, toIdx));
      const tableName = stmt[toIdx + 1]?.upper;
      return { type: 'AppendStmt', valueExpr, tableName, line, col };
    }

    if (kw === 'READ' && stmt[1]?.upper === 'TABLE') {
      idx++;
      return parseReadTableStmt(stmt.slice(2), line, col);
    }

    if (kw === 'SORT') {
      idx++;
      const tableName = stmt[1]?.upper;
      const byIdx = stmt.findIndex((t) => t.upper === 'BY');
      const keys = [];
      if (byIdx !== -1) {
        let k = byIdx + 1;
        while (k < stmt.length) {
          const field = stmt[k].upper;
          let dir = 'ASCENDING';
          if (stmt[k + 1]?.upper === 'ASCENDING' || stmt[k + 1]?.upper === 'DESCENDING') {
            dir = stmt[k + 1].upper;
            k += 2;
          } else {
            k++;
          }
          keys.push({ field, dir });
        }
      }
      return { type: 'SortStmt', tableName, keys, line, col };
    }

    if (kw === 'COLLECT') {
      idx++;
      const intoIdx = stmt.findIndex((t) => t.upper === 'INTO');
      const valueExpr = parseExpression(stmt.slice(1, intoIdx));
      const tableName = stmt[intoIdx + 1]?.upper;
      return { type: 'CollectStmt', valueExpr, tableName, line, col };
    }

    if (kw === 'DESCRIBE' && stmt[1]?.upper === 'TABLE') {
      idx++;
      const tableName = stmt[2]?.upper;
      const linesIdx = stmt.findIndex((t) => t.upper === 'LINES');
      const targetVar = linesIdx !== -1 ? stmt[linesIdx + 1]?.upper : null;
      return { type: 'DescribeTableStmt', tableName, targetVar, line, col };
    }

    if (kw === 'CLEAR' || kw === 'REFRESH' || kw === 'FREE') {
      idx++;
      return { type: 'ClearStmt', keyword: kw, target: stmt[1]?.upper || stmt[1]?.value, line, col };
    }

    if (kw === 'MOVE-CORRESPONDING') {
      idx++;
      const toIdx = stmt.findIndex((t) => t.upper === 'TO');
      return {
        type: 'MoveCorrespondingStmt',
        source: stmt[1]?.upper,
        target: toIdx !== -1 ? stmt[toIdx + 1]?.upper : null,
        line,
        col,
      };
    }

    if (kw === 'ASSIGN') {
      idx++;
      const toIdx = stmt.findIndex((t) => t.upper === 'TO');
      return {
        type: 'AssignStmt',
        sourceExpr: parseExpression(stmt.slice(1, toIdx)),
        fieldSymbol: stmt[toIdx + 1]?.value,
        line,
        col,
      };
    }

    // 22. String operations: CONCATENATE, CONDENSE, TRANSLATE, SPLIT, FIND, REPLACE, SHIFT
    if (kw === 'CONCATENATE') {
      idx++;
      const intoIdx = stmt.findIndex((t) => t.upper === 'INTO');
      const sepIdx = stmt.findIndex((t) => t.upper === 'SEPARATED');
      const parts = stmt.slice(1, intoIdx).map((t) => parseExpression([t]));
      const target = stmt[intoIdx + 1]?.upper;
      const sepExpr = sepIdx !== -1 && stmt[sepIdx + 1]?.upper === 'BY' ? parseExpression(stmt.slice(sepIdx + 2)) : null;
      return { type: 'ConcatenateStmt', parts, target, sepExpr, line, col };
    }

    if (kw === 'CONDENSE') {
      idx++;
      const target = stmt[1]?.upper;
      const noGaps = stmt.some((t) => t.upper === 'NO-GAPS');
      return { type: 'CondenseStmt', target, noGaps, line, col };
    }

    if (kw === 'TRANSLATE') {
      idx++;
      const target = stmt[1]?.upper;
      const mode = stmt.some((t) => t.upper === 'LOWER') ? 'LOWER' : 'UPPER';
      return { type: 'TranslateStmt', target, mode, line, col };
    }

    if (kw === 'SPLIT') {
      idx++;
      const atIdx = stmt.findIndex((t) => t.upper === 'AT');
      const intoIdx = stmt.findIndex((t) => t.upper === 'INTO');
      const sourceExpr = parseExpression(stmt.slice(1, atIdx));
      const delimExpr = parseExpression(stmt.slice(atIdx + 1, intoIdx));
      const intoTable = stmt[intoIdx + 1]?.upper === 'TABLE';
      const targets = intoTable ? [stmt[intoIdx + 2]?.upper] : stmt.slice(intoIdx + 1).map((t) => t.upper);
      return { type: 'SplitStmt', sourceExpr, delimExpr, intoTable, targets, line, col };
    }

    if (kw === 'FIND') {
      idx++;
      const isRegex = stmt[1]?.upper === 'REGEX' || stmt[2]?.upper === 'REGEX';
      const inIdx = stmt.findIndex((t) => t.upper === 'IN');
      const offIdx = stmt.findIndex((t) => t.upper === 'MATCH');
      const patStart = isRegex ? stmt.findIndex((t) => t.upper === 'REGEX') + 1 : 1;
      const patternExpr = parseExpression(stmt.slice(patStart, inIdx));
      const targetExpr = parseExpression(stmt.slice(inIdx + 1, offIdx !== -1 ? offIdx : stmt.length));
      const offsetVar = offIdx !== -1 && stmt[offIdx + 1]?.upper === 'OFFSET' ? stmt[offIdx + 2]?.upper : null;
      return { type: 'FindStmt', isRegex, patternExpr, targetExpr, offsetVar, line, col };
    }

    if (kw === 'REPLACE') {
      idx++;
      const all = stmt[1]?.upper === 'ALL';
      const isRegex = stmt.some((t) => t.upper === 'REGEX');
      const ofIdx = stmt.findIndex((t) => t.upper === 'OF');
      const regIdx = stmt.findIndex((t) => t.upper === 'REGEX');
      const inIdx = stmt.findIndex((t) => t.upper === 'IN');
      const withIdx = stmt.findIndex((t) => t.upper === 'WITH');
      const patStart = isRegex ? regIdx + 1 : ofIdx !== -1 ? ofIdx + 1 : 1;
      const patternExpr = parseExpression(stmt.slice(patStart, inIdx));
      const target = stmt[inIdx + 1]?.upper;
      const replacementExpr = parseExpression(stmt.slice(withIdx + 1));
      return { type: 'ReplaceStmt', all, isRegex, patternExpr, target, replacementExpr, line, col };
    }

    // 22b. AUTHORITY-CHECK OBJECT '...' ID '...' FIELD '...'
    if (kw === 'AUTHORITY-CHECK') {
      idx++;
      const objIdx = stmt.findIndex((t) => t.upper === 'OBJECT');
      const objectExpr = objIdx !== -1 ? parseExpression([stmt[objIdx + 1]]) : null;
      const checks = [];
      for (let k = objIdx + 2; k < stmt.length; k++) {
        if (stmt[k].upper === 'ID') {
          const fieldNameExpr = parseExpression([stmt[k + 1]]);
          const isDummy = stmt[k + 2]?.upper === 'DUMMY';
          const valueExpr = !isDummy && stmt[k + 2]?.upper === 'FIELD' ? parseExpression([stmt[k + 3]]) : null;
          checks.push({ fieldNameExpr, valueExpr, isDummy });
          k += isDummy ? 2 : 3;
        }
      }
      return { type: 'AuthorityCheckStmt', objectExpr, checks, line, col };
    }

    // 22c. RAP EML Statements: MODIFY ENTITIES, READ ENTITIES, COMMIT ENTITIES, ROLLBACK ENTITIES
    if ((kw === 'MODIFY' || kw === 'READ') && stmt[1]?.upper === 'ENTITIES') {
      idx++;
      return { type: 'RapEmlStmt', kind: kw, tokens: stmt, line, col };
    }
    if ((kw === 'COMMIT' || kw === 'ROLLBACK') && stmt[1]?.upper === 'ENTITIES') {
      idx++;
      return { type: 'RapEmlStmt', kind: kw, tokens: stmt, line, col };
    }

    // 22d. WITH +cte AS ( SELECT ... ) SELECT ... (SQL CTE)
    if (kw === 'WITH') {
      idx++;
      return { type: 'OpenSqlSelectStmt', tokens: stmt, line, col };
    }

    if (kw === 'SHIFT') {
      idx++;
      const target = stmt[1]?.upper;
      const dir = stmt.some((t) => t.upper === 'RIGHT') ? 'RIGHT' : 'LEFT';
      const byIdx = stmt.findIndex((t) => t.upper === 'BY');
      const placesExpr = byIdx !== -1 ? parseExpression([stmt[byIdx + 1]]) : { type: 'LiteralExpr', valueType: 'NUMBER', value: 1, line };
      return { type: 'ShiftStmt', target, dir, placesExpr, line, col };
    }

    // 23. Open SQL & Table DML: SELECT, INSERT, UPDATE, MODIFY, DELETE
    if (kw === 'SELECT') {
      idx++;
      return { type: 'OpenSqlSelectStmt', tokens: stmt, line, col };
    }
    if (kw === 'INSERT') {
      idx++;
      // INSERT wa INTO TABLE itab [INDEX n] vs INSERT dbtab FROM wa
      const intoIdx = stmt.findIndex((t) => t.upper === 'INTO');
      if (intoIdx !== -1) {
        const valueExpr = parseExpression(stmt.slice(1, intoIdx));
        const isTableKw = stmt[intoIdx + 1]?.upper === 'TABLE';
        const tableName = isTableKw ? stmt[intoIdx + 2]?.upper : stmt[intoIdx + 1]?.upper;
        const idxPos = stmt.findIndex((t) => t.upper === 'INDEX');
        const indexExpr = idxPos !== -1 ? parseExpression(stmt.slice(idxPos + 1)) : null;
        return { type: 'InsertItabStmt', valueExpr, tableName, indexExpr, line, col };
      }
      return { type: 'OpenSqlDmlStmt', kind: 'INSERT', tokens: stmt, line, col };
    }
    if (kw === 'UPDATE') {
      idx++;
      return { type: 'OpenSqlDmlStmt', kind: 'UPDATE', tokens: stmt, line, col };
    }
    if (kw === 'MODIFY') {
      idx++;
      // Check if internal table MODIFY vs Open SQL MODIFY dbtab FROM wa
      const idxPos = stmt.findIndex((t) => t.upper === 'INDEX');
      if (idxPos !== -1 || stmt[1]?.upper === 'TABLE') {
        const isTable = stmt[1]?.upper === 'TABLE';
        const tableName = isTable ? stmt[2]?.upper : stmt[1]?.upper;
        const fromIdx = stmt.findIndex((t) => t.upper === 'FROM');
        const fromExpr = fromIdx !== -1 ? parseExpression([stmt[fromIdx + 1]]) : null;
        const indexExpr = idxPos !== -1 ? parseExpression([stmt[idxPos + 1]]) : null;
        return { type: 'ModifyItabStmt', tableName, fromExpr, indexExpr, line, col };
      }
      return { type: 'OpenSqlDmlStmt', kind: 'MODIFY', tokens: stmt, line, col };
    }
    if (kw === 'DELETE') {
      idx++;
      if (stmt[1]?.upper === 'FROM') {
        return { type: 'OpenSqlDmlStmt', kind: 'DELETE', tokens: stmt, line, col };
      }
      const tableName = stmt[1]?.upper;
      const idxPos = stmt.findIndex((t) => t.upper === 'INDEX');
      const wherePos = stmt.findIndex((t) => t.upper === 'WHERE');
      return {
        type: 'DeleteItabStmt',
        tableName,
        indexExpr: idxPos !== -1 ? parseExpression(stmt.slice(idxPos + 1)) : null,
        whereExpr: wherePos !== -1 ? parseExpression(stmt.slice(wherePos + 1)) : null,
        line,
        col,
      };
    }

    // 24. Assignment: lhs = rhs  OR  Method call statement: lo_obj->meth( ... ).
    const eqIdx = findTopLevelToken(stmt, 'PUNCT', '=');
    if (eqIdx > 0) {
      idx++;
      const lhsTokens = stmt.slice(0, eqIdx);
      const rhsTokens = stmt.slice(eqIdx + 1);
      return {
        type: 'AssignValueStmt',
        lhs: parseExpression(lhsTokens),
        rhs: parseExpression(rhsTokens),
        line,
        col,
      };
    }

    // Standalone method call expression (e.g. lo_acc->deposit( 100 ). or super->constructor( ).)
    if (stmt.some((t) => t.type === 'OP' && (t.value === '->' || t.value === '=>'))) {
      idx++;
      return { type: 'ExprStmt', expr: parseExpression(stmt), line, col };
    }

    throw new AbapParseError(`Unsupported or invalid ABAP statement starting with "${first.value}"`, line, col, 'SYN002');
  }

  const statements = parseBlock([]);
  return { type: 'Program', statements };
}

function parseFieldSpec(tokens) {
  const rawName = tokens[0]?.value || '';
  const name = tokens[0]?.upper || '';
  let typeKind = 'TYPE';
  let isTable = false;
  let tableCategory = 'STANDARD';
  let isRefTo = false;
  let typeName = 'C';
  let length = null;
  let decimals = null;
  let valueExpr = null;
  let keyFields = [];
  let obligatory = false;
  let isCheckbox = false;
  let lowerCase = false;
  let noDisplay = false;

  const VALUE_STOP_KEYWORDS = new Set([
    'OBLIGATORY', 'LOWER', 'NO-DISPLAY', 'AS', 'RADIOBUTTON', 'USER-COMMAND',
    'MEMORY', 'MATCHCODE', 'VISIBLE', 'MODIF', 'LENGTH', 'DECIMALS',
  ]);

  let i = 1;
  // Optional short length syntax: p_code(10) TYPE c
  if (tokens[i]?.value === '(' && tokens[i + 1]?.type === 'NUMBER' && tokens[i + 2]?.value === ')') {
    length = Number(tokens[i + 1].value);
    i += 3;
  }

  while (i < tokens.length) {
    const u = tokens[i].upper;
    if (u === 'TYPE' || u === 'LIKE') {
      typeKind = u;
      i++;
      if (['STANDARD', 'SORTED', 'HASHED'].includes(tokens[i]?.upper)) {
        tableCategory = tokens[i].upper;
        i++;
      }
      if (tokens[i]?.upper === 'TABLE' && tokens[i + 1]?.upper === 'OF') {
        isTable = true;
        i += 2;
      }
      if (tokens[i]?.upper === 'REF' && tokens[i + 1]?.upper === 'TO') {
        isRefTo = true;
        i += 2;
      }
      if (tokens[i]) {
        typeName = tokens[i].upper;
        i++;
      }
    } else if (u === 'LENGTH') {
      length = Number(tokens[i + 1]?.value ?? 1);
      i += 2;
    } else if (u === 'DECIMALS') {
      decimals = Number(tokens[i + 1]?.value ?? 0);
      i += 2;
    } else if (u === 'OCCURS') {
      isTable = true;
      i += 2;
    } else if (u === 'OBLIGATORY') {
      obligatory = true;
      i++;
    } else if (u === 'AS' && tokens[i + 1]?.upper === 'CHECKBOX') {
      isCheckbox = true;
      typeName = 'ABAP_BOOL';
      i += 2;
    } else if (u === 'LOWER' && tokens[i + 1]?.upper === 'CASE') {
      lowerCase = true;
      i += 2;
    } else if (u === 'NO-DISPLAY') {
      noDisplay = true;
      i++;
    } else if (u === 'VALUE' || u === 'DEFAULT') {
      // Collect expression tokens up to the next trailing parameter clause or end
      let end = i + 1;
      let parenDepth = 0;
      while (end < tokens.length) {
        const tok = tokens[end];
        if (tok.value === '(') parenDepth++;
        else if (tok.value === ')') parenDepth = Math.max(0, parenDepth - 1);
        else if (parenDepth === 0 && VALUE_STOP_KEYWORDS.has(tok.upper)) break;
        end++;
      }
      if (end > i + 1) {
        valueExpr = parseExpression(tokens.slice(i + 1, end));
      }
      i = end;
    } else if (u === 'WITH') {
      i++;
      if (tokens[i]?.upper === 'UNIQUE' || tokens[i]?.upper === 'NON-UNIQUE') i++;
      if (tokens[i]?.upper === 'DEFAULT') {
        i += 2; // DEFAULT KEY
      } else if (tokens[i]?.upper === 'KEY') {
        i++;
        while (i < tokens.length && !['VALUE', 'DEFAULT', 'INITIAL'].includes(tokens[i].upper)) {
          keyFields.push(tokens[i].upper);
          i++;
        }
      }
    } else {
      i++;
    }
  }

  return {
    name,
    rawName: rawName || name,
    typeKind,
    isTable,
    tableCategory,
    isRefTo,
    typeName,
    length,
    decimals,
    valueExpr,
    keyFields,
    obligatory,
    isCheckbox,
    lowerCase,
    noDisplay,
  };
}

function parseWriteStmt(tokens, line, col) {
  // Split into items separated by commas (keeping leading '/' newline flag and AT pos(len))
  const groups = splitTopLevelCommas(tokens);
  const items = [];
  for (const g of groups) {
    if (g.length === 0) continue;
    let newLine = false;
    let start = 0;
    if (g[0].type === 'PUNCT' && g[0].value === '/') {
      newLine = true;
      start = 1;
    } else if (g[0].upper === 'AT') {
      start = 1;
      if (g[start]?.value === '/') {
        newLine = true;
        start++;
      }
      // skip position token like 10 or 10(5)
      if (g[start]?.type === 'NUMBER') start++;
      if (g[start]?.value === '(') {
        while (start < g.length && g[start].value !== ')') start++;
        start++;
      }
    }
    const rest = g.slice(start);
    if (rest.length > 0) {
      items.push({ newLine, expr: parseExpression(rest) });
    } else if (newLine) {
      items.push({ newLine: true, expr: { type: 'LiteralExpr', valueType: 'STRING', value: '', line } });
    }
  }
  return { type: 'WriteStmt', items, line, col };
}

function parseReadTableStmt(tokens, line, col) {
  const tableName = tokens[0]?.upper;
  let target = null;
  let targetKind = 'INTO';
  let indexExpr = null;
  let withKey = [];

  const intoIdx = tokens.findIndex((t) => t.upper === 'INTO');
  const assignIdx = tokens.findIndex((t) => t.upper === 'ASSIGNING');
  const indexIdx = tokens.findIndex((t) => t.upper === 'INDEX');
  const withIdx = tokens.findIndex((t) => t.upper === 'WITH');

  if (intoIdx !== -1) {
    targetKind = 'INTO';
    target = tokens[intoIdx + 1]?.upper;
  } else if (assignIdx !== -1) {
    targetKind = 'ASSIGNING';
    target = tokens[assignIdx + 1]?.value;
  }

  if (indexIdx !== -1) {
    indexExpr = parseExpression([tokens[indexIdx + 1]]);
  }

  if (withIdx !== -1) {
    let k = withIdx + 1;
    if (tokens[k]?.upper === 'TABLE') k++;
    if (tokens[k]?.upper === 'KEY') k++;
    while (k < tokens.length) {
      const f = tokens[k]?.upper;
      if (tokens[k + 1]?.value === '=' && tokens[k + 2]) {
        withKey.push({ field: f, expr: parseExpression([tokens[k + 2]]) });
        k += 3;
      } else {
        k++;
      }
    }
  }

  return { type: 'ReadTableStmt', tableName, target, targetKind, indexExpr, withKey, line, col };
}

function parseFormSignature(tokens) {
  const res = { using: [], changing: [], tables: [] };
  let mode = null;
  let i = 0;
  while (i < tokens.length) {
    const u = tokens[i].upper;
    if (u === 'USING') { mode = 'using'; i++; continue; }
    if (u === 'CHANGING') { mode = 'changing'; i++; continue; }
    if (u === 'TABLES') { mode = 'tables'; i++; continue; }
    if (mode && tokens[i].type === 'IDENT') {
      const name = u;
      i++;
      let typeName = 'ANY';
      if (tokens[i]?.upper === 'TYPE' || tokens[i]?.upper === 'LIKE') {
        i++;
        typeName = tokens[i]?.upper || 'ANY';
        i++;
      }
      res[mode].push({ name, typeName });
    } else {
      i++;
    }
  }
  return res;
}

function parsePerformArgs(tokens) {
  const res = { using: [], changing: [], tables: [] };
  let mode = null;
  let i = 0;
  while (i < tokens.length) {
    const u = tokens[i].upper;
    if (u === 'USING') { mode = 'using'; i++; continue; }
    if (u === 'CHANGING') { mode = 'changing'; i++; continue; }
    if (u === 'TABLES') { mode = 'tables'; i++; continue; }
    if (mode) {
      res[mode].push(parseExpression([tokens[i]]));
    }
    i++;
  }
  return res;
}

function parseMethodSignature(stmt, isStatic) {
  const name = stmt[1]?.upper;
  const isForTesting = stmt.some((t, idx2) => t.upper === 'FOR' && stmt[idx2 + 1]?.upper === 'TESTING');
  const params = { importing: [], exporting: [], changing: [], returning: null };
  let mode = null;
  let i = 2;
  while (i < stmt.length) {
    const u = stmt[i].upper;
    if (u === 'IMPORTING') { mode = 'importing'; i++; continue; }
    if (u === 'EXPORTING') { mode = 'exporting'; i++; continue; }
    if (u === 'CHANGING') { mode = 'changing'; i++; continue; }
    if (u === 'RETURNING') { mode = 'returning'; i++; continue; }
    if (u === 'REDEFINITION') { i++; continue; }
    if (mode) {
      let pName = stmt[i].upper;
      if (pName === 'VALUE' && stmt[i + 1]?.value === '(') {
        pName = stmt[i + 2].upper;
        i += 4;
      } else {
        i++;
      }
      let typeName = 'ANY';
      let defaultExpr = null;
      if (stmt[i]?.upper === 'TYPE' || stmt[i]?.upper === 'LIKE') {
        i++;
        typeName = stmt[i]?.upper || 'ANY';
        i++;
      }
      if (stmt[i]?.upper === 'DEFAULT') {
        i++;
        defaultExpr = parseExpression([stmt[i]]);
        i++;
      }
      if (mode === 'returning') {
        params.returning = { name: pName, typeName };
      } else {
        params[mode].push({ name: pName, typeName, defaultExpr });
      }
    } else {
      i++;
    }
  }
  return { type: 'MethodSig', name, isStatic, isForTesting, params, line: stmt[0].line };
}

function parseNamedPairs(tokens) {
  const out = {};
  let i = 0;
  while (i < tokens.length) {
    if (tokens[i].type === 'IDENT' && tokens[i + 1]?.value === '=') {
      const k = tokens[i].upper;
      i += 2;
      const valToks = [];
      while (i < tokens.length && !(tokens[i].type === 'IDENT' && tokens[i + 1]?.value === '=')) {
        valToks.push(tokens[i++]);
      }
      out[k] = parseExpression(valToks);
    } else {
      i++;
    }
  }
  return out;
}

function parseCallSections(tokens) {
  const sections = { exporting: {}, importing: {}, changing: {}, tables: {} };
  const keys = ['EXPORTING', 'IMPORTING', 'CHANGING', 'TABLES', 'EXCEPTIONS'];
  let mode = null;
  let buf = [];

  const flush = () => {
    if (mode && sections[mode]) {
      sections[mode] = parseNamedPairs(buf);
    }
    buf = [];
  };

  for (const t of tokens) {
    if (t.type === 'IDENT' && keys.includes(t.upper)) {
      flush();
      mode = t.upper.toLowerCase();
    } else {
      buf.push(t);
    }
  }
  flush();
  return sections;
}

function splitByWord(tokens, word) {
  const out = [];
  let cur = [];
  for (const t of tokens) {
    if (t.type === 'IDENT' && t.upper === word) {
      if (cur.length) out.push(cur);
      cur = [];
    } else {
      cur.push(t);
    }
  }
  if (cur.length) out.push(cur);
  return out;
}
