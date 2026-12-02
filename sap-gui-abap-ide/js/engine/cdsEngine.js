/**
 * Course 3 — Source-Based Dictionary Table DDL & CDS View Entity / DCL / Metadata Extension Engine.
 * Distinct DDL parser & semantic validator (NOT treated as plain SQL text).
 * Executes CDS views & DCL filters locally against LocalOpenSqlEngine.
 */

export const DEFAULT_CDS_OBJECTS = {
  ZI_TRAVEL: {
    kind: 'DDLS',
    name: 'ZI_TRAVEL',
    description: 'Basic Interface CDS View on /DMO/TRAVEL',
    source: `@AccessControl.authorizationCheck: #CHECK
@EndUserText.label: 'Travel Interface View'
@Metadata.allowExtensions: true
define root view entity ZI_TRAVEL
  as select from /DMO/TRAVEL as Travel
{
  key Travel.travel_id as TravelId,
  Travel.agency_id as AgencyId,
  Travel.customer_id as CustomerId,
  Travel.begin_date as BeginDate,
  Travel.end_date as EndDate,
  Travel.total_price as TotalPrice,
  Travel.currency_code as CurrencyCode,
  Travel.description as Description,
  case when Travel.status = 'A' then 'Accepted'
       when Travel.status = 'O' then 'Open'
       else 'Other' end as StatusText
}`,
  },
  ZI_FLIGHT_ASSOC: {
    kind: 'DDLS',
    name: 'ZI_FLIGHT_ASSOC',
    description: 'CDS View with Association to /DMO/CARRIER',
    source: `@AccessControl.authorizationCheck: #NOT_REQUIRED
@EndUserText.label: 'Flight View with Carrier Association'
define view entity ZI_FLIGHT_ASSOC
  as select from /DMO/FLIGHT as Flight
  association [0..1] to /DMO/CARRIER as _Carrier on $projection.CarrierId = _Carrier.carrier_id
{
  key Flight.carrier_id as CarrierId,
  key Flight.connection_id as ConnectionId,
  key Flight.flight_date as FlightDate,
  _Carrier.name as CarrierName,
  Flight.price as Price,
  Flight.currency_code as CurrencyCode,
  _Carrier
}`,
  },
  ZME_TRAVEL: {
    kind: 'DDLX',
    name: 'ZME_TRAVEL',
    description: 'UI Metadata Extension for ZI_TRAVEL',
    source: `@Metadata.layer: #CORE
annotate view ZI_TRAVEL with
{
  @UI.lineItem: [{ position: 10, label: 'Travel ID' }]
  TravelId;
  @UI.lineItem: [{ position: 20, label: 'Description' }]
  Description;
  @UI.lineItem: [{ position: 30, label: 'Total Price' }]
  TotalPrice;
}`,
  },
  ZDCL_TRAVEL: {
    kind: 'DCLS',
    name: 'ZDCL_TRAVEL',
    description: 'CDS Access Control Role for ZI_TRAVEL',
    source: `@EndUserText.label: 'Access Control for ZI_TRAVEL'
define role ZDCL_TRAVEL {
  grant select on ZI_TRAVEL
    where CurrencyCode = 'EUR' or CurrencyCode = 'USD';
}`,
  },
};

export class LocalCdsEngine {
  constructor(localDb, initialObjects = null) {
    this.localDb = localDb;
    this.objects = initialObjects ? structuredClone(initialObjects) : structuredClone(DEFAULT_CDS_OBJECTS);
  }

  /**
   * Parse & activate source-based ABAP Dictionary table DDL:
   * define table zemployee { key client : abap.clnt not null; key emp_id : abap.char(10); ... }
   */
  activateTableDdl(source) {
    const labelMatch = source.match(/@EndUserText\.label\s*:\s*'([^']*)'/i);
    const headerMatch = source.match(/define\s+table\s+([A-Za-z0-9_/]+)\s*\{([\s\S]*?)\}/i);
    if (!headerMatch) {
      return { ok: false, error: 'Invalid table DDL. Expected: define table <name> { key col : abap.char(10); ... }' };
    }
    const tableName = headerMatch[1].toUpperCase();
    const body = headerMatch[2];
    const lines = body
      .split(';')
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('//'));

    const columns = [];
    for (const line of lines) {
      const cleaned = line.replace(/@[A-Za-z0-9_.]+(?:\s*:\s*[^\n]+)?/g, '').trim();
      if (!cleaned) continue;
      const m = cleaned.match(/^(key\s+)?([A-Za-z0-9_]+)\s*:\s*([A-Za-z0-9_.]+)(?:\((\d+)(?:,\s*(\d+))?\))?/i);
      if (!m) return { ok: false, error: `Invalid column definition: "${cleaned}"` };
      const isKey = Boolean(m[1]);
      const colName = m[2].toUpperCase();
      const rawType = m[3].toUpperCase();
      const length = Number(m[4] || 10);
      let abapType = 'C';
      if (rawType.includes('INT')) abapType = 'I';
      else if (rawType.includes('DEC') || rawType.includes('CURR') || rawType.includes('QUAN')) abapType = 'P';
      else if (rawType.includes('NUMC')) abapType = 'N';
      else if (rawType.includes('DATS')) abapType = 'D';
      else if (rawType.includes('STR')) abapType = 'STRING';
      columns.push({ name: colName, type: abapType, length, key: isKey, ddlType: rawType });
    }

    if (columns.length === 0) return { ok: false, error: 'Table DDL must define at least one column' };
    this.localDb.createTable(tableName, labelMatch ? labelMatch[1] : `DDL Table ${tableName}`, columns, []);
    return { ok: true, tableName, columns };
  }

  /**
   * Parse & validate CDS View Entity (DDLS), Metadata Extension (DDLX), DCL (DCLS), or View Extension.
   */
  parseAndValidate(source) {
    const clean = source.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '').trim();
    const annotations = [...clean.matchAll(/@([A-Za-z0-9_.]+)\s*:\s*([^\n]+)/g)].map((m) => ({
      key: m[1],
      value: m[2].trim(),
    }));

    // Metadata extension
    const ddlxMatch = clean.match(/\bannotate\s+view\s+([A-Za-z0-9_/]+)\s+with\s*\{([\s\S]*)\}/i);
    if (ddlxMatch) {
      const target = ddlxMatch[1].toUpperCase();
      const fields = [...ddlxMatch[2].matchAll(/([A-Za-z0-9_]+)\s*;/g)].map((m) => m[1].toUpperCase());
      return { ok: true, kind: 'DDLX', target, fields, annotations };
    }

    // DCL Access Control
    const dclMatch = clean.match(/\bdefine\s+role\s+([A-Za-z0-9_/]+)\s*\{([\s\S]*)\}/i);
    if (dclMatch) {
      const roleName = dclMatch[1].toUpperCase();
      const grantMatch = dclMatch[2].match(/\bgrant\s+select\s+on\s+([A-Za-z0-9_/]+)(?:\s+where\s+([^;]+))?/i);
      if (!grantMatch) return { ok: false, error: 'DCL role must contain "grant select on <View>"' };
      return {
        ok: true,
        kind: 'DCLS',
        name: roleName,
        target: grantMatch[1].toUpperCase(),
        whereClause: grantMatch[2]?.trim() || '',
        annotations,
      };
    }

    // View Extension
    const extMatch = clean.match(/\bextend\s+view\s+entity\s+([A-Za-z0-9_/]+)\s+with\s*\{([\s\S]*)\}/i);
    if (extMatch) {
      return { ok: true, kind: 'EXTEND', target: extMatch[1].toUpperCase(), annotations };
    }

    // CDS View Entity / Projection View
    const viewMatch = clean.match(
      /\bdefine\s+(?:root\s+)?view\s+(?:entity\s+)?([A-Za-z0-9_/]+)([\s\S]*?)\bas\s+(select\s+from|projection\s+on)\s+([A-Za-z0-9_/]+)(?:\s+as\s+([A-Za-z0-9_]+))?([\s\S]*?)\{([\s\S]*?)\}([\s\S]*)$/i
    );
    if (!viewMatch) {
      return { ok: false, error: 'Invalid CDS syntax. Expected: define [root] view entity <NAME> as select from <SRC> { ... }' };
    }

    const name = viewMatch[1].toUpperCase();
    const paramBlock = viewMatch[2] || '';
    const isProjection = viewMatch[3].toLowerCase().startsWith('projection');
    const sourceTable = viewMatch[4].toUpperCase();
    const sourceAlias = (viewMatch[5] || sourceTable).toUpperCase();
    const assocBlock = viewMatch[6] || '';
    const elemBlock = viewMatch[7] || '';
    const tailBlock = viewMatch[8] || '';

    // Parse parameters
    const parameters = [...paramBlock.matchAll(/([A-Za-z0-9_]+)\s*:\s*([A-Za-z0-9_.()]+)/g)]
      .filter((m) => !['with', 'parameters'].includes(m[1].toLowerCase()))
      .map((m) => ({ name: m[1].toUpperCase(), type: m[2] }));

    // Parse associations
    const associations = [
      ...assocBlock.matchAll(/association\s*\[([^\]]+)\]\s+to\s+([A-Za-z0-9_/]+)\s+as\s+(_[A-Za-z0-9_]+)\s+on\s+([^\n]+)/gi),
    ].map((m) => ({
      cardinality: m[1],
      target: m[2].toUpperCase(),
      alias: m[3].toUpperCase(),
      on: m[4].trim(),
    }));

    // Parse select elements
    const elements = elemBlock
      .split(',')
      .map((e) => e.replace(/@[A-Za-z0-9_.]+(?:\s*:\s*[^\n]+)?/g, '').trim())
      .filter(Boolean)
      .map((raw) => {
        const isKey = /^key\s+/i.test(raw);
        const body = raw.replace(/^key\s+/i, '').trim();
        if (/^_[A-Za-z0-9_]+$/.test(body)) {
          return { isKey: false, isExposedAssoc: true, expr: body, alias: body.toUpperCase() };
        }
        const asMatch = body.match(/^([\s\S]+?)\s+as\s+([A-Za-z0-9_]+)$/i);
        const expr = asMatch ? asMatch[1].trim() : body;
        const alias = (asMatch ? asMatch[2] : body.split('.').pop()).toUpperCase();
        return { isKey, isExposedAssoc: false, expr, alias };
      });

    // Check data source exists in localDb or CDS views
    if (!this.localDb.getTables()[sourceTable] && !this.objects[sourceTable]) {
      return { ok: false, error: `Data source "${sourceTable}" not found in local tables or CDS views` };
    }

    return {
      ok: true,
      kind: 'DDLS',
      name,
      isProjection,
      sourceTable,
      sourceAlias,
      parameters,
      associations,
      elements,
      tailBlock: tailBlock.trim(),
      annotations,
    };
  }

  /**
   * Execute a CDS View Entity locally (resolving associations, CASE expressions, parameters, and DCL roles).
   */
  previewView(viewName, paramValues = {}) {
    const obj = this.objects[viewName.toUpperCase()];
    if (!obj) throw new Error(`CDS object ${viewName} not found`);
    const parsed = this.parseAndValidate(obj.source);
    if (!parsed.ok) throw new Error(parsed.error);

    let baseRows;
    if (this.localDb.getTables()[parsed.sourceTable]) {
      baseRows = this.localDb.getTables()[parsed.sourceTable].rows.map((r) => ({ ...r }));
    } else if (this.objects[parsed.sourceTable]) {
      baseRows = this.previewView(parsed.sourceTable, paramValues).rows;
    } else {
      throw new Error(`Unknown CDS source ${parsed.sourceTable}`);
    }

    // Materialize rows with lazy association lookup
    const projectedRows = baseRows.map((row) => {
      const assocCache = {};
      const out = {};
      for (const el of parsed.elements) {
        if (el.isExposedAssoc) continue;
        out[el.alias] = this._evalCdsExpr(el.expr, row, out, parsed, assocCache, paramValues);
      }
      return out;
    });

    // Apply any active DCL role targeting this view
    let finalRows = projectedRows;
    const dclRoles = Object.values(this.objects).filter((o) => o.kind === 'DCLS');
    for (const role of dclRoles) {
      const pRole = this.parseAndValidate(role.source);
      if (pRole.ok && pRole.target === parsed.name && pRole.whereClause) {
        finalRows = finalRows.filter((r) => this._evalSimpleDclWhere(pRole.whereClause, r));
      }
    }

    return {
      viewName: parsed.name,
      columns: parsed.elements.filter((e) => !e.isExposedAssoc).map((e) => ({ name: e.alias, isKey: e.isKey })),
      annotations: parsed.annotations,
      associations: parsed.associations,
      rows: finalRows,
    };
  }

  _evalCdsExpr(expr, row, projectedSoFar, parsed, assocCache, paramValues) {
    // CASE WHEN ... THEN ... ELSE ... END
    if (/^case\b/i.test(expr)) {
      const whens = [...expr.matchAll(/when\s+([A-Za-z0-9_.]+)\s*=\s*'([^']*)'\s+then\s+'([^']*)'/gi)];
      for (const w of whens) {
        const col = w[1].split('.').pop().toUpperCase();
        if (String(row[col] ?? '') === w[2]) return w[3];
      }
      const elseM = expr.match(/else\s+'([^']*)'/i);
      return elseM ? elseM[1] : '';
    }

    // $parameters.p_x
    if (/^\$parameters\./i.test(expr)) {
      const pName = expr.split('.')[1].toUpperCase();
      return paramValues[pName] ?? paramValues[pName.toLowerCase()] ?? '';
    }

    // Association path: _Carrier.name
    if (expr.startsWith('_') && expr.includes('.')) {
      const [aAlias, aField] = expr.split('.');
      const assoc = parsed.associations.find((a) => a.alias === aAlias.toUpperCase());
      if (assoc && this.localDb.getTables()[assoc.target]) {
        if (!(assoc.alias in assocCache)) {
          const onM = assoc.on.match(/\$projection\.([A-Za-z0-9_]+)\s*=\s*_[A-Za-z0-9_]+\.([A-Za-z0-9_]+)/i);
          if (onM) {
            const leftVal = projectedSoFar[onM[1].toUpperCase()];
            const rightCol = onM[2].toUpperCase();
            assocCache[assoc.alias] =
              this.localDb.getTables()[assoc.target].rows.find((r) => String(r[rightCol]) === String(leftVal)) || {};
          } else {
            assocCache[assoc.alias] = {};
          }
        }
        return assocCache[assoc.alias][aField.toUpperCase()] ?? '';
      }
    }

    // Simple field or alias.field
    const col = expr.split('.').pop().toUpperCase();
    return row[col] ?? '';
  }

  _evalSimpleDclWhere(whereClause, row) {
    const orParts = whereClause.split(/\bor\b/i);
    return orParts.some((part) => {
      const m = part.trim().match(/([A-Za-z0-9_]+)\s*=\s*'([^']*)'/);
      if (!m) return true;
      return String(row[m[1].toUpperCase()] ?? '') === m[2];
    });
  }
}
