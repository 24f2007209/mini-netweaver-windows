import { physicalSqlName, sanitizeIdentifier } from '../db/database.js';

/**
 * CDS Compiler & Lifecycle Service.
 * - Compiles CDS View Entities & Projection Views into real SQLite SQL Views (or parameterized SQL templates).
 * - Resolves Associations into LEFT OUTER JOINs when path expressions (_Assoc.Field) are projected.
 * - Merges active Metadata Extensions (DDLX) onto target CDS views.
 * - Integrates with Repository, Dependencies, Activation Logs, SE16, and Open SQL.
 */
export class CdsCompilerService {
  constructor({ db, repository, dependencies, activationLogs, validator, ddic }) {
    this.db = db;
    this.repository = repository;
    this.dependencies = dependencies;
    this.activationLogs = activationLogs;
    this.validator = validator;
    this.ddic = ddic;
  }

  saveCdsObject({ objType = 'DDLS', objName, packageName = '$TMP', description = '', source, createdBy = 'DEVELOPER' }) {
    const type = objType.toUpperCase() === 'DDLX' ? 'DDLX' : 'DDLS';
    const name = sanitizeIdentifier(objName);
    const saved = this.repository.saveObject({
      objType: type,
      objName: name,
      packageName,
      description,
      definition: { source },
      createdBy,
    });

    // Best-effort dependency extraction on save
    const check = this.validator.validate(type, name, source);
    if (check.dependencies.length > 0) {
      this.dependencies.setDependencies(type, name, check.dependencies);
    }
    return saved;
  }

  validateCds(objType, objName, source) {
    return this.validator.validate(objType, objName, source);
  }

  activate(objType, objName) {
    const type = objType.toUpperCase() === 'DDLX' ? 'DDLX' : 'DDLS';
    const name = sanitizeIdentifier(objName);
    const obj = this.repository.getObject(type, name);
    const runId = this.activationLogs.createRunId();

    if (!obj) {
      const msg = { severity: 'ERROR', code: 'ACT404', message: `${type} ${name} not found` };
      this.activationLogs.recordEntries(runId, type, name, [msg]);
      return { ok: false, runId, messages: [msg] };
    }

    const source = obj.definition?.source || '';
    const validation = this.validator.validate(type, name, source);
    if (!validation.ok) {
      this.repository.markError(type, name);
      this.activationLogs.recordEntries(runId, type, name, validation.messages);
      return { ok: false, runId, messages: validation.messages, object: this.repository.getObject(type, name) };
    }

    this.dependencies.setDependencies(type, name, validation.dependencies);

    if (type === 'DDLX') {
      const messages = [
        ...validation.messages,
        {
          severity: 'INFO',
          code: 'DDLX200',
          message: `Metadata extension ${name} activated for view ${validation.ast.targetView}`,
        },
      ];
      const activated = this.repository.markActivated(type, name, {
        activeDefinition: { source, ast: validation.ast },
        compiledSql: null,
      });
      this.activationLogs.recordEntries(runId, type, name, messages);
      return { ok: true, runId, messages, object: activated };
    }

    // Compile DDLS to real SQLite SQL
    try {
      const compiled = this.compileAstToSql(validation.ast);
      const sqlViewName = physicalSqlName(name);
      let ddl = compiled.selectSql;

      if (validation.ast.parameters.length === 0) {
        // Materialize as a real SQLite VIEW!
        ddl = `CREATE VIEW "${sqlViewName}" AS\n${compiled.selectSql};`;
        this.db.transaction(() => {
          this.db.exec(`DROP VIEW IF EXISTS "${sqlViewName}";`);
          this.db.exec(ddl);
        });
      } else {
        // Parameterized CDS view: validate SQL syntax with dummy NULL bindings via prepare()
        const testSql = compiled.selectSql.replace(/:\$[A-Za-z0-9_]+/g, 'NULL');
        this.db.prepare(`SELECT * FROM (${testSql}) LIMIT 0`).all();
      }

      const messages = [
        ...validation.messages,
        {
          severity: 'INFO',
          code: 'CDS200',
          message:
            validation.ast.parameters.length === 0
              ? `CDS view ${name} activated and SQL view "${sqlViewName}" created`
              : `Parameterized CDS view ${name} activated (${validation.ast.parameters.length} parameter(s))`,
        },
      ];

      const activated = this.repository.markActivated(type, name, {
        activeDefinition: {
          source,
          ast: validation.ast,
          selectSql: compiled.selectSql,
          paramOrder: compiled.paramOrder,
          resolvedFields: compiled.columns,
        },
        compiledSql: ddl,
      });
      this.activationLogs.recordEntries(runId, type, name, messages);
      return { ok: true, runId, messages, object: activated };
    } catch (err) {
      const errMsgs = [
        ...validation.messages,
        {
          severity: 'ERROR',
          code: 'CDS500',
          message: `SQL compilation/activation failed: ${err.message}`,
          location: 'SQL',
        },
      ];
      this.repository.markError(type, name);
      this.activationLogs.recordEntries(runId, type, name, errMsgs);
      return { ok: false, runId, messages: errMsgs, object: this.repository.getObject(type, name) };
    }
  }

  deleteCdsObject(objType, objName) {
    const type = objType.toUpperCase() === 'DDLX' ? 'DDLX' : 'DDLS';
    const name = sanitizeIdentifier(objName);
    const check = this.dependencies.validateDeletion(type, name);
    if (!check.canDelete) {
      return { ok: false, error: check.message, dependents: check.dependents };
    }
    if (type === 'DDLS') {
      const sqlViewName = physicalSqlName(name);
      this.db.exec(`DROP VIEW IF EXISTS "${sqlViewName}";`);
    }
    this.repository.deleteObject(type, name);
    return { ok: true };
  }

  /**
   * Build an executable SQL query + bound parameter list + merged DDLX UI metadata for a CDS view.
   */
  buildExecutableQuery(viewName, paramValues = {}) {
    const clean = sanitizeIdentifier(viewName);
    const obj = this.repository.getObject('DDLS', clean);
    if (!obj || obj.status !== 'ACTIVE') {
      throw new Error(`CDS view ${clean} does not exist or is not ACTIVE`);
    }
    const active = obj.activeDefinition;
    const ast = active.ast;
    const paramOrder = active.paramOrder || [];

    let sql = active.selectSql;
    const boundParams = [];

    if (ast.parameters.length === 0) {
      // Query the actual materialized SQLite VIEW!
      sql = `SELECT * FROM "${physicalSqlName(clean)}"`;
    } else {
      // Replace :$param placeholders with ? in exact occurrence order
      const normalizedVals = {};
      for (const [k, v] of Object.entries(paramValues || {})) {
        normalizedVals[k.toLowerCase()] = v;
      }
      sql = active.selectSql.replace(/:\$([A-Za-z0-9_]+)/g, (_, pName) => {
        const key = pName.toLowerCase();
        if (normalizedVals[key] === undefined) {
          throw new Error(`Missing required CDS parameter "${pName}" for view ${clean}`);
        }
        boundParams.push(normalizedVals[key]);
        return '?';
      });
    }

    const metadata = this.getEffectiveMetadata(clean);
    const columns = (active.resolvedFields || []).map((c) => ({
      ...c,
      annotations: metadata.elementAnnotations[c.name] || c.annotations || [],
    }));

    return { sql, params: boundParams, columns, metadata, paramOrder };
  }

  /**
   * Merge CDS view annotations with any active DDLX Metadata Extensions targeting this view.
   */
  getEffectiveMetadata(viewName) {
    const clean = sanitizeIdentifier(viewName);
    const obj = this.repository.getObject('DDLS', clean);
    if (!obj || !obj.activeDefinition) {
      return { viewAnnotations: [], elementAnnotations: {}, extensions: [] };
    }

    const ast = obj.activeDefinition.ast;
    const viewAnnotations = [...(ast.annotations || [])];
    const elementAnnotations = {};

    for (const el of ast.elements || []) {
      if (el.isExposedAssoc) continue;
      const colName = el.name.toUpperCase();
      elementAnnotations[colName] = [...(el.annotations || [])];
    }

    // Find all active DDLX targeting this view
    const allDdlx = this.repository.listObjects({ objType: 'DDLX', status: 'ACTIVE' });
    const applied = [];
    for (const ext of allDdlx) {
      const extAst = ext.activeDefinition?.ast;
      if (extAst && extAst.targetView === clean) {
        applied.push(ext.objName);
        for (const el of extAst.elements || []) {
          const colName = el.field.toUpperCase();
          if (!elementAnnotations[colName]) elementAnnotations[colName] = [];
          elementAnnotations[colName].push(
            ...el.annotations.map((a) => ({ ...a, sourceExtension: ext.objName }))
          );
        }
      }
    }

    return { viewAnnotations, elementAnnotations, extensions: applied };
  }

  /**
   * Compile CDS AST -> SQLite SELECT statement.
   */
  compileAstToSql(ast) {
    const paramOrder = [];
    const srcSqlTable = physicalSqlName(ast.source.name);
    const srcAlias = ast.source.alias ? ast.source.alias.toLowerCase() : ast.source.name.toLowerCase();

    // Map projection alias -> expression SQL (so $projection.Field works in ON clauses)
    const projectionExprMap = new Map();
    const usedAssocAliases = new Set();

    // Detect which associations are dereferenced in select list or where clause (e.g. _Customer.name1)
    const scanForAssocPaths = (tokens) => {
      for (let i = 0; i < tokens.length - 2; i++) {
        if (tokens[i].type === 'IDENT' && tokens[i].value.startsWith('_') && tokens[i + 1].value === '.') {
          usedAssocAliases.add(tokens[i].value.toLowerCase());
        }
      }
    };
    for (const el of ast.elements) scanForAssocPaths(el.exprTokens);
    scanForAssocPaths(ast.whereTokens);
    scanForAssocPaths(ast.groupByTokens);
    scanForAssocPaths(ast.havingTokens);

    // Compile select elements
    const selectCols = [];
    const columns = [];

    for (const el of ast.elements) {
      if (el.isExposedAssoc) continue; // Exposed associations/compositions are metadata, not SQL columns

      const exprSql = this._compileTokens(el.exprTokens, {
        paramOrder,
        projectionExprMap,
        srcAlias,
      });
      const colName = el.name.toUpperCase();
      const sqlAlias = colName.toLowerCase();
      projectionExprMap.set(colName, exprSql);
      selectCols.push(`  ${exprSql} AS "${sqlAlias}"`);

      // Derive label from @EndUserText.label if present
      const labelAnn = (el.annotations || []).find((a) => a.key.toLowerCase() === 'endusertext.label');
      const label = labelAnn ? String(labelAnn.value) : el.name;

      columns.push({
        name: colName,
        isKey: el.isKey,
        labels: { short: label, medium: label, long: label, heading: label },
        annotations: el.annotations || [],
      });
    }

    if (selectCols.length === 0) {
      throw new Error('CDS view must project at least one concrete field');
    }

    const fromLines = [`FROM "${srcSqlTable}" AS "${srcAlias}"`];

    // Explicit joins
    for (const j of ast.joins) {
      const targetSql = physicalSqlName(j.target);
      const jAlias = (j.alias || j.target).toLowerCase();
      const onSql = this._compileTokens(j.onTokens, { paramOrder, projectionExprMap, srcAlias });
      fromLines.push(`${j.joinType} JOIN "${targetSql}" AS "${jAlias}" ON ${onSql}`);
    }

    // Materialize LEFT OUTER JOINs for associations whose path expressions are used
    for (const assoc of ast.associations) {
      const aAlias = (assoc.alias || assoc.target).toLowerCase();
      if (!usedAssocAliases.has(aAlias)) continue;
      const targetSql = physicalSqlName(assoc.target);
      const onSql = this._compileTokens(assoc.onTokens, { paramOrder, projectionExprMap, srcAlias });
      fromLines.push(`LEFT OUTER JOIN "${targetSql}" AS "${aAlias}" ON ${onSql}`);
    }

    const parts = [`SELECT\n${selectCols.join(',\n')}`, fromLines.join('\n')];

    if (ast.whereTokens.length > 0) {
      const whereSql = this._compileTokens(ast.whereTokens, { paramOrder, projectionExprMap, srcAlias });
      parts.push(`WHERE ${whereSql}`);
    }

    if (ast.groupByTokens.length > 0) {
      const groupSql = this._compileTokens(ast.groupByTokens, { paramOrder, projectionExprMap, srcAlias });
      parts.push(`GROUP BY ${groupSql}`);
    }

    if (ast.havingTokens.length > 0) {
      const havingSql = this._compileTokens(ast.havingTokens, { paramOrder, projectionExprMap, srcAlias });
      parts.push(`HAVING ${havingSql}`);
    }

    return {
      selectSql: parts.join('\n'),
      paramOrder,
      columns,
    };
  }

  _compileTokens(tokens, { paramOrder, projectionExprMap, srcAlias }) {
    const out = [];
    let i = 0;

    while (i < tokens.length) {
      const t = tokens[i];

      // $parameters.p_name -> :$p_name
      if (t.type === 'IDENT' && t.value.toLowerCase() === '$parameters' && tokens[i + 1]?.value === '.') {
        const pName = tokens[i + 2].value.toLowerCase();
        paramOrder.push(pName);
        out.push(`:$${pName}`);
        i += 3;
        continue;
      }

      // $projection.Field -> resolved expression from select list
      if (t.type === 'IDENT' && t.value.toLowerCase() === '$projection' && tokens[i + 1]?.value === '.') {
        const fName = tokens[i + 2].value.toUpperCase();
        const mapped = projectionExprMap.get(fName) || `"${srcAlias}"."${fName.toLowerCase()}"`;
        out.push(mapped);
        i += 3;
        continue;
      }

      // concat(a, b, c) -> (a || b || c) in SQLite
      if (t.type === 'IDENT' && t.value.toLowerCase() === 'concat' && tokens[i + 1]?.value === '(') {
        const { args, nextIndex } = this._extractFuncArgs(tokens, i + 2);
        const compiledArgs = args.map((argToks) =>
          this._compileTokens(argToks, { paramOrder, projectionExprMap, srcAlias })
        );
        out.push(`(${compiledArgs.join(' || ')})`);
        i = nextIndex;
        continue;
      }

      // substring(str, start, len) -> substr(str, start, len)
      if (t.type === 'IDENT' && t.value.toLowerCase() === 'substring' && tokens[i + 1]?.value === '(') {
        const { args, nextIndex } = this._extractFuncArgs(tokens, i + 2);
        const compiledArgs = args.map((argToks) =>
          this._compileTokens(argToks, { paramOrder, projectionExprMap, srcAlias })
        );
        out.push(`substr(${compiledArgs.join(', ')})`);
        i = nextIndex;
        continue;
      }

      // cast(expr as abap.dec(15,2)) -> CAST(expr AS REAL)
      if (t.type === 'IDENT' && t.value.toLowerCase() === 'cast' && tokens[i + 1]?.value === '(') {
        const { innerTokens, nextIndex } = this._extractParenTokens(tokens, i + 2);
        const asIdx = innerTokens.findIndex((tk) => tk.type === 'IDENT' && tk.value.toLowerCase() === 'as');
        if (asIdx > 0) {
          const exprPart = this._compileTokens(innerTokens.slice(0, asIdx), {
            paramOrder,
            projectionExprMap,
            srcAlias,
          });
          const typeTokens = innerTokens.slice(asIdx + 1).map((tk) => tk.value.toLowerCase()).join('');
          let sqlType = 'TEXT';
          if (typeTokens.includes('int')) sqlType = 'INTEGER';
          else if (typeTokens.includes('dec') || typeTokens.includes('curr') || typeTokens.includes('quan') || typeTokens.includes('fltp')) {
            sqlType = 'REAL';
          }
          out.push(`CAST(${exprPart} AS ${sqlType})`);
          i = nextIndex;
          continue;
        }
      }

      // Qualified identifier: alias.field
      if (t.type === 'IDENT' && tokens[i + 1]?.value === '.' && tokens[i + 2]?.type === 'IDENT') {
        const qAlias = t.value.toLowerCase();
        const qField = tokens[i + 2].value.toLowerCase();
        out.push(`"${qAlias}"."${qField}"`);
        i += 3;
        continue;
      }

      if (t.type === 'STRING') {
        out.push(`'${t.value.replace(/'/g, "''")}'`);
        i++;
        continue;
      }

      if (t.type === 'NUMBER') {
        out.push(t.value);
        i++;
        continue;
      }

      if (t.type === 'IDENT') {
        const lower = t.value.toLowerCase();
        const sqlKeywords = new Set([
          'and', 'or', 'not', 'in', 'is', 'null', 'like', 'between',
          'case', 'when', 'then', 'else', 'end', 'distinct',
          'sum', 'count', 'avg', 'min', 'max', 'upper', 'lower', 'coalesce', 'abs', 'round', 'length',
        ]);
        if (sqlKeywords.has(lower)) {
          out.push(lower.toUpperCase());
        } else {
          out.push(`"${lower}"`);
        }
        i++;
        continue;
      }

      out.push(t.value);
      i++;
    }

    return out.join(' ').replace(/\s+\(/g, '(').replace(/\(\s+/g, '(').replace(/\s+\)/g, ')').replace(/\s+,/g, ',');
  }

  _extractFuncArgs(tokens, startIdx) {
    const args = [];
    let current = [];
    let depth = 0;
    let i = startIdx;
    while (i < tokens.length) {
      const t = tokens[i];
      if (t.value === '(') {
        depth++;
        current.push(t);
      } else if (t.value === ')') {
        if (depth === 0) {
          if (current.length) args.push(current);
          return { args, nextIndex: i + 1 };
        }
        depth--;
        current.push(t);
      } else if (t.value === ',' && depth === 0) {
        args.push(current);
        current = [];
      } else {
        current.push(t);
      }
      i++;
    }
    return { args, nextIndex: i };
  }

  _extractParenTokens(tokens, startIdx) {
    const innerTokens = [];
    let depth = 0;
    let i = startIdx;
    while (i < tokens.length) {
      const t = tokens[i];
      if (t.value === '(') {
        depth++;
        innerTokens.push(t);
      } else if (t.value === ')') {
        if (depth === 0) return { innerTokens, nextIndex: i + 1 };
        depth--;
        innerTokens.push(t);
      } else {
        innerTokens.push(t);
      }
      i++;
    }
    return { innerTokens, nextIndex: i };
  }
}
