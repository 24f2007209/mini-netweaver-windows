import { tokenizeCds, CdsSyntaxError } from './lexer.js';

/**
 * Recursive-Descent Parser for SAP ABAP CDS:
 * - CDS View Entities (define [root] view entity ... as select from ...)
 * - CDS Projection Views (define [root] view entity ... as projection on ...)
 * - CDS Joins (inner, left outer, right outer)
 * - CDS Associations (association [min..max] to ... as _Alias on ...)
 * - CDS Compositions (composition [min..max] of ... as _Alias)
 * - CDS Parameters (with parameters p1 : abap.char(10), ...)
 * - Calculated Fields, Aggregations, CASE WHEN, CAST, Path Expressions
 * - CDS Annotations (@Key.subkey: value)
 * - CDS Metadata Extensions (annotate view ... with { ... })
 */
export function parseCds(source) {
  const tokens = tokenizeCds(source);
  let pos = 0;

  const peek = (offset = 0) => tokens[pos + offset] || tokens[tokens.length - 1];
  const next = () => tokens[pos++];
  const isWord = (word, offset = 0) => {
    const t = peek(offset);
    return t.type === 'IDENT' && t.value.toLowerCase() === word.toLowerCase();
  };
  const isPunct = (ch, offset = 0) => {
    const t = peek(offset);
    return (t.type === 'PUNCT' || t.type === 'OP') && t.value === ch;
  };
  const expectWord = (word) => {
    if (!isWord(word)) {
      const t = peek();
      throw new CdsSyntaxError(`Expected "${word}", got "${t.value || 'EOF'}"`, t.line, t.col);
    }
    return next();
  };
  const expectPunct = (ch) => {
    if (!isPunct(ch)) {
      const t = peek();
      throw new CdsSyntaxError(`Expected "${ch}", got "${t.value || 'EOF'}"`, t.line, t.col);
    }
    return next();
  };
  const expectIdent = (label = 'identifier') => {
    const t = peek();
    if (t.type !== 'IDENT') {
      throw new CdsSyntaxError(`Expected ${label}, got "${t.value || 'EOF'}"`, t.line, t.col);
    }
    return next();
  };

  function parseAnnotations() {
    const annotations = [];
    while (isPunct('@')) {
      const start = next(); // @
      let key = expectIdent('annotation key').value;
      while (isPunct('.')) {
        next();
        key += '.' + expectIdent('annotation subkey').value;
      }
      let value = true;
      if (isPunct(':')) {
        next();
        value = parseAnnotationValue();
      }
      annotations.push({ key, value, line: start.line, col: start.col });
    }
    return annotations;
  }

  function parseAnnotationValue() {
    if (isPunct('[')) {
      next();
      const arr = [];
      while (!isPunct(']') && peek().type !== 'EOF') {
        arr.push(parseAnnotationValue());
        if (isPunct(',')) next();
      }
      expectPunct(']');
      return arr;
    }
    if (isPunct('{')) {
      next();
      const obj = {};
      while (!isPunct('}') && peek().type !== 'EOF') {
        let k = expectIdent('annotation property').value;
        while (isPunct('.')) {
          next();
          k += '.' + expectIdent('annotation property').value;
        }
        expectPunct(':');
        obj[k] = parseAnnotationValue();
        if (isPunct(',')) next();
      }
      expectPunct('}');
      return obj;
    }
    if (isPunct('#')) {
      next();
      return '#' + expectIdent('enum value').value;
    }
    const t = peek();
    if (t.type === 'STRING') return next().value;
    if (t.type === 'NUMBER') return Number(next().value);
    if (t.type === 'IDENT') {
      const w = next().value;
      if (w.toLowerCase() === 'true') return true;
      if (w.toLowerCase() === 'false') return false;
      return w;
    }
    throw new CdsSyntaxError(`Invalid annotation value "${t.value}"`, t.line, t.col);
  }

  function parseTypeRef() {
    let typeName = expectIdent('type name').value;
    while (isPunct('.')) {
      next();
      typeName += '.' + expectIdent('type subname').value;
    }
    const args = [];
    if (isPunct('(')) {
      next();
      while (!isPunct(')') && peek().type !== 'EOF') {
        const t = next();
        args.push(t.value);
        if (isPunct(',')) next();
      }
      expectPunct(')');
    }
    return { typeName, args };
  }

  function parseParameters() {
    const params = [];
    if (isWord('with') && isWord('parameters', 1)) {
      next();
      next();
      while (peek().type !== 'EOF' && !isWord('as')) {
        const paramAnn = parseAnnotations();
        const name = expectIdent('parameter name').value;
        expectPunct(':');
        const typeRef = parseTypeRef();
        params.push({ name, typeRef, annotations: paramAnn });
        if (isPunct(',')) next();
        else break;
      }
    }
    return params;
  }

  function parseCardinality() {
    if (!isPunct('[')) return { min: '0', max: '1' };
    next();
    let min = next().value;
    let max = min;
    if (isPunct('..')) {
      next();
      max = next().value;
    }
    expectPunct(']');
    return { min, max };
  }

  function parseConditionTokens(stopWords) {
    const parts = [];
    let depth = 0;
    while (peek().type !== 'EOF') {
      const t = peek();
      if (depth === 0) {
        if (isPunct('{') || isPunct(';') || isPunct(',')) break;
        if (t.type === 'IDENT' && stopWords.includes(t.value.toLowerCase())) break;
      }
      if (isPunct('(')) depth++;
      if (isPunct(')')) {
        if (depth === 0) break;
        depth--;
      }
      parts.push(next());
    }
    return parts;
  }

  function parseExpressionTokens(stopWords = ['as', 'when', 'then', 'else', 'end']) {
    const parts = [];
    let depth = 0;
    let caseDepth = 0;
    while (peek().type !== 'EOF') {
      const t = peek();
      if (t.type === 'IDENT' && t.value.toLowerCase() === 'case') {
        caseDepth++;
        parts.push(next());
        continue;
      }
      if (t.type === 'IDENT' && t.value.toLowerCase() === 'end' && caseDepth > 0) {
        caseDepth--;
        parts.push(next());
        continue;
      }
      if (depth === 0 && caseDepth === 0) {
        if (isPunct(',') || isPunct('}') || isPunct(';') || isPunct(':')) break;
        if (t.type === 'IDENT' && stopWords.includes(t.value.toLowerCase())) break;
      }
      if (isPunct('(')) depth++;
      if (isPunct(')')) {
        if (depth === 0) break;
        depth--;
      }
      parts.push(next());
    }
    return parts;
  }

  function parseMetadataExtension(headerAnnotations) {
    expectWord('annotate');
    if (isWord('view') || isWord('entity')) next();
    const targetView = expectIdent('target view name').value.toUpperCase();
    expectWord('with');
    expectPunct('{');

    const elements = [];
    while (!isPunct('}') && peek().type !== 'EOF') {
      const annotations = parseAnnotations();
      const field = expectIdent('element name').value;
      expectPunct(';');
      elements.push({ field, annotations });
    }
    expectPunct('}');

    return {
      kind: 'DDLX',
      targetView,
      annotations: headerAnnotations,
      elements,
    };
  }

  // Entry point
  const headerAnnotations = parseAnnotations();

  if (isWord('annotate')) {
    return parseMetadataExtension(headerAnnotations);
  }

  expectWord('define');
  let isRoot = false;
  if (isWord('root')) {
    next();
    isRoot = true;
  }
  expectWord('view');
  let isEntity = false;
  if (isWord('entity')) {
    next();
    isEntity = true;
  }

  const viewName = expectIdent('view name').value.toUpperCase();
  const parameters = parseParameters();

  // Optional: provider contract transactional_query
  let providerContract = null;
  if (isWord('provider') && isWord('contract', 1)) {
    next();
    next();
    providerContract = expectIdent('provider contract').value;
  }

  expectWord('as');

  let viewKind = 'VIEW_ENTITY';
  let sourceName = '';
  let sourceAlias = null;
  const joins = [];
  const associations = [];
  const compositions = [];

  if (isWord('projection')) {
    viewKind = 'PROJECTION';
    next();
    expectWord('on');
    sourceName = expectIdent('projection source').value.toUpperCase();
    if (isWord('as')) {
      next();
      sourceAlias = expectIdent('source alias').value;
    }
  } else {
    expectWord('select');
    expectWord('from');
    sourceName = expectIdent('data source').value.toUpperCase();
    // Optional parameterized source call: Z_VIEW( p_x : '1' )
    let sourceParams = null;
    if (isPunct('(')) {
      next();
      sourceParams = {};
      while (!isPunct(')') && peek().type !== 'EOF') {
        const pName = expectIdent('source param').value;
        expectPunct(':');
        const pValTokens = parseExpressionTokens([]);
        sourceParams[pName] = pValTokens;
        if (isPunct(',')) next();
      }
      expectPunct(')');
    }
    if (isWord('as')) {
      next();
      sourceAlias = expectIdent('source alias').value;
    }

    // Parse joins, associations, compositions before '{'
    const clauseStops = [
      'inner',
      'left',
      'right',
      'join',
      'association',
      'composition',
      'where',
      'group',
      'having',
    ];

    while (!isPunct('{') && peek().type !== 'EOF') {
      if (isWord('inner') || isWord('left') || isWord('right') || isWord('join')) {
        let joinType = 'INNER';
        if (isWord('inner')) {
          next();
          joinType = 'INNER';
        } else if (isWord('left')) {
          next();
          if (isWord('outer')) next();
          joinType = 'LEFT OUTER';
        } else if (isWord('right')) {
          next();
          if (isWord('outer')) next();
          joinType = 'RIGHT OUTER';
        }
        expectWord('join');
        const target = expectIdent('join target').value.toUpperCase();
        let alias = null;
        if (isWord('as')) {
          next();
          alias = expectIdent('join alias').value;
        }
        expectWord('on');
        const onTokens = parseConditionTokens(clauseStops);
        joins.push({ joinType, target, alias, onTokens });
      } else if (isWord('association')) {
        next();
        let cardinality = { min: '0', max: '1' };
        let isToParent = false;
        if (isPunct('[')) {
          cardinality = parseCardinality();
        }
        expectWord('to');
        if (isWord('parent')) {
          next();
          isToParent = true;
        }
        const target = expectIdent('association target').value.toUpperCase();
        let alias = null;
        if (isWord('as')) {
          next();
          alias = expectIdent('association alias').value;
        }
        let onTokens = [];
        if (isWord('on')) {
          next();
          onTokens = parseConditionTokens(clauseStops);
        }
        associations.push({ target, alias, cardinality, isToParent, onTokens });
      } else if (isWord('composition')) {
        next();
        const cardinality = parseCardinality();
        expectWord('of');
        const target = expectIdent('composition target').value.toUpperCase();
        let alias = null;
        if (isWord('as')) {
          next();
          alias = expectIdent('composition alias').value;
        }
        compositions.push({ target, alias, cardinality });
      } else {
        const t = peek();
        throw new CdsSyntaxError(`Unexpected token "${t.value}" in FROM/JOIN/ASSOCIATION clause`, t.line, t.col);
      }
    }
    // attach sourceParams if any
    if (sourceParams) {
      joins.sourceParams = sourceParams;
    }
  }

  // Element list { ... }
  expectPunct('{');
  const elements = [];
  while (!isPunct('}') && peek().type !== 'EOF') {
    const elemAnnotations = parseAnnotations();
    let isKey = false;
    if (isWord('key')) {
      next();
      isKey = true;
    }

    const exprTokens = parseExpressionTokens(['as']);
    if (exprTokens.length === 0) {
      const t = peek();
      throw new CdsSyntaxError(`Expected field or expression, got "${t.value}"`, t.line, t.col);
    }

    let alias = null;
    let redirectedTo = null;

    if (isWord('as')) {
      next();
      alias = expectIdent('element alias').value;
    } else if (isPunct(':')) {
      // Projection association redirection: _Items : redirected to composition child ZC_ITEM
      next();
      const redirTokens = [];
      while (!isPunct(',') && !isPunct('}') && peek().type !== 'EOF') {
        redirTokens.push(next().value);
      }
      redirectedTo = redirTokens.join(' ');
    }

    // Detect if this is an exposed association/composition (single identifier starting with _)
    const isExposedAssoc =
      exprTokens.length === 1 &&
      exprTokens[0].type === 'IDENT' &&
      exprTokens[0].value.startsWith('_') &&
      !alias;

    const derivedName =
      alias ||
      (exprTokens.length === 1
        ? exprTokens[0].value
        : exprTokens[exprTokens.length - 1].value);

    elements.push({
      isKey,
      exprTokens,
      alias,
      name: derivedName,
      annotations: elemAnnotations,
      isExposedAssoc,
      redirectedTo,
      line: exprTokens[0].line,
    });

    if (isPunct(',')) {
      next();
    } else if (!isPunct('}')) {
      const t = peek();
      throw new CdsSyntaxError(`Expected "," or "}", got "${t.value}"`, t.line, t.col);
    }
  }
  expectPunct('}');

  // Optional WHERE, GROUP BY, HAVING
  let whereTokens = [];
  let groupByTokens = [];
  let havingTokens = [];

  if (isWord('where')) {
    next();
    whereTokens = parseConditionTokens(['group', 'having']);
  }
  if (isWord('group')) {
    next();
    expectWord('by');
    groupByTokens = parseConditionTokens(['having']);
  }
  if (isWord('having')) {
    next();
    havingTokens = parseConditionTokens([]);
  }

  if (isPunct(';')) next();

  return {
    kind: 'DDLS',
    viewKind,
    isRoot,
    isEntity,
    viewName,
    providerContract,
    parameters,
    annotations: headerAnnotations,
    source: {
      name: sourceName,
      alias: sourceAlias,
      params: joins.sourceParams || null,
    },
    joins: Array.from(joins),
    associations,
    compositions,
    elements,
    whereTokens,
    groupByTokens,
    havingTokens,
  };
}
