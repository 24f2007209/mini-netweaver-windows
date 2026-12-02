import { sanitizeIdentifier } from '../db/database.js';
import { parseCds } from './parser.js';

/**
 * CDS Semantic Validator.
 * Parses CDS source (DDLS or DDLX), validates references against active Repository objects,
 * validates parameters, aggregations, and extracts outgoing dependencies.
 */
export class CdsValidator {
  constructor({ repository, ddic }) {
    this.repository = repository;
    this.ddic = ddic;
  }

  validate(objType, objName, source) {
    const messages = [];
    let ast = null;

    try {
      ast = parseCds(source);
    } catch (err) {
      messages.push({
        severity: 'ERROR',
        code: 'CDS001',
        message: `Syntax error: ${err.message}`,
        location: err.line ? `Line ${err.line}, Col ${err.col}` : '',
      });
      return { ok: false, ast: null, messages, dependencies: [] };
    }

    const expectedName = sanitizeIdentifier(objName);
    const deps = [];

    if (objType === 'DDLX') {
      if (ast.kind !== 'DDLX') {
        messages.push({
          severity: 'ERROR',
          code: 'DDLX001',
          message: 'Metadata extension must use "annotate view <NAME> with { ... }"',
        });
        return { ok: false, ast, messages, dependencies: [] };
      }

      const target = this.repository.getObject('DDLS', ast.targetView);
      if (!target) {
        messages.push({
          severity: 'ERROR',
          code: 'DDLX002',
          message: `Annotated target CDS view ${ast.targetView} does not exist`,
          location: ast.targetView,
        });
      } else {
        if (target.status !== 'ACTIVE') {
          messages.push({
            severity: 'ERROR',
            code: 'DDLX003',
            message: `Annotated target CDS view ${ast.targetView} is not ACTIVE`,
            location: ast.targetView,
          });
        }
        const allowExt = (target.activeDefinition?.ast?.annotations || []).find(
          (a) => a.key.toLowerCase() === 'metadata.allowextensions'
        );
        if (!allowExt || allowExt.value !== true) {
          messages.push({
            severity: 'WARNING',
            code: 'DDLX004',
            message: `Target view ${ast.targetView} does not declare @Metadata.allowExtensions: true`,
            location: ast.targetView,
          });
        }
        deps.push({ targetType: 'DDLS', targetName: ast.targetView, relation: 'EXTENDS' });
      }

      const hasError = messages.some((m) => m.severity === 'ERROR');
      return { ok: !hasError, ast, messages, dependencies: deps };
    }

    // DDLS validation
    if (ast.kind !== 'DDLS') {
      messages.push({
        severity: 'ERROR',
        code: 'CDS002',
        message: 'DDLS source must define a CDS view entity or projection view',
      });
      return { ok: false, ast, messages, dependencies: [] };
    }

    if (ast.viewName !== expectedName) {
      messages.push({
        severity: 'ERROR',
        code: 'CDS003',
        message: `View name "${ast.viewName}" does not match repository object name "${expectedName}"`,
        location: ast.viewName,
      });
    }

    // Check primary source
    const primarySrc = this.repository.findByName(ast.source.name, ['TABL', 'DDLS']);
    if (!primarySrc) {
      messages.push({
        severity: 'ERROR',
        code: 'CDS004',
        message: `Data source ${ast.source.name} does not exist in repository`,
        location: ast.source.name,
      });
    } else if (primarySrc.status !== 'ACTIVE') {
      messages.push({
        severity: 'ERROR',
        code: 'CDS005',
        message: `Data source ${ast.source.name} (${primarySrc.objType}) is ${primarySrc.status} (must be ACTIVE)`,
        location: ast.source.name,
      });
    } else {
      deps.push({
        targetType: primarySrc.objType,
        targetName: primarySrc.objName,
        relation: ast.viewKind === 'PROJECTION' ? 'PROJECTS' : 'REFERENCES',
      });
    }

    // Check joins
    for (const j of ast.joins) {
      const target = this.repository.findByName(j.target, ['TABL', 'DDLS']);
      if (!target || target.status !== 'ACTIVE') {
        messages.push({
          severity: 'ERROR',
          code: 'CDS006',
          message: `Join target ${j.target} does not exist or is not ACTIVE`,
          location: j.target,
        });
      } else {
        deps.push({ targetType: target.objType, targetName: target.objName, relation: 'JOINS' });
      }
    }

    // Check associations
    for (const assoc of ast.associations) {
      const target = this.repository.findByName(assoc.target, ['TABL', 'DDLS']);
      if (!target || target.status !== 'ACTIVE') {
        messages.push({
          severity: 'ERROR',
          code: 'CDS007',
          message: `Association target ${assoc.target} does not exist or is not ACTIVE`,
          location: assoc.target,
        });
      } else {
        deps.push({ targetType: target.objType, targetName: target.objName, relation: 'ASSOCIATES' });
      }
    }

    // Check compositions
    for (const comp of ast.compositions) {
      const target = this.repository.findByName(comp.target, ['DDLS', 'TABL']);
      if (!target || target.status !== 'ACTIVE') {
        messages.push({
          severity: 'ERROR',
          code: 'CDS008',
          message: `Composition target ${comp.target} does not exist or is not ACTIVE`,
          location: comp.target,
        });
      } else {
        deps.push({ targetType: target.objType, targetName: target.objName, relation: 'COMPOSES' });
      }
    }

    // Check declared parameters vs referenced $parameters.<name>
    const declaredParams = new Set(ast.parameters.map((p) => p.name.toLowerCase()));
    const allTokens = [
      ...ast.elements.flatMap((e) => e.exprTokens),
      ...ast.whereTokens,
      ...ast.havingTokens,
    ];
    for (let i = 0; i < allTokens.length - 2; i++) {
      if (
        allTokens[i].type === 'IDENT' &&
        allTokens[i].value.toLowerCase() === '$parameters' &&
        allTokens[i + 1].value === '.'
      ) {
        const pName = allTokens[i + 2].value.toLowerCase();
        if (!declaredParams.has(pName)) {
          messages.push({
            severity: 'ERROR',
            code: 'CDS009',
            message: `Reference to undeclared parameter "$parameters.${allTokens[i + 2].value}"`,
            location: `Line ${allTokens[i].line}`,
          });
        }
      }
    }

    // Check aggregations vs GROUP BY
    const aggFuncs = new Set(['sum', 'count', 'avg', 'min', 'max']);
    const hasAgg = ast.elements.some((el) =>
      el.exprTokens.some((t, idx) => t.type === 'IDENT' && aggFuncs.has(t.value.toLowerCase()) && el.exprTokens[idx + 1]?.value === '(')
    );
    const hasNonAggCol = ast.elements.some(
      (el) =>
        !el.isExposedAssoc &&
        !el.exprTokens.some((t, idx) => t.type === 'IDENT' && aggFuncs.has(t.value.toLowerCase()) && el.exprTokens[idx + 1]?.value === '(')
    );
    if (hasAgg && hasNonAggCol && ast.groupByTokens.length === 0) {
      messages.push({
        severity: 'ERROR',
        code: 'CDS010',
        message: 'CDS view mixes aggregate functions with non-aggregated fields but has no GROUP BY clause',
        location: 'GROUP BY',
      });
    }

    const hasError = messages.some((m) => m.severity === 'ERROR');
    return { ok: !hasError, ast, messages, dependencies: deps };
  }
}
