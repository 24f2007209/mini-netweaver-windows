import { sanitizeIdentifier } from '../db/database.js';
import { isValidDdicType, DDIC_TYPES } from './types.js';

/**
 * ABAP Dictionary (SE11) Service.
 * Manages Domains (DOMA), Data Elements (DTEL), Structures (STRU),
 * Table Types (TTYP), Transparent Tables (TABL), Search Helps (SHLP), and Lock Objects (ENQU).
 */
export class DdicService {
  constructor({ db, repository, dependencies, activationLogs, tableGenerator }) {
    this.db = db;
    this.repository = repository;
    this.dependencies = dependencies;
    this.activationLogs = activationLogs;
    this.tableGenerator = tableGenerator;
  }

  saveDdicObject({ objType, objName, packageName = '$TMP', description = '', definition, createdBy = 'DEVELOPER' }) {
    const type = this.repository.validateType(objType);
    const name = sanitizeIdentifier(objName);
    const normalized = this._normalizeDefinition(type, definition);
    const saved = this.repository.saveObject({
      objType: type,
      objName: name,
      packageName,
      description,
      definition: normalized,
      createdBy,
    });

    // Update dependency graph immediately on save so where-used works even for inactive objects
    const deps = this.extractDependencies(type, normalized);
    this.dependencies.setDependencies(type, name, deps);
    return saved;
  }

  /**
   * Syntax & semantic validation for any DDIC object.
   */
  validate(objType, objName, definition = null) {
    const type = this.repository.validateType(objType);
    const name = sanitizeIdentifier(objName);
    const obj = this.repository.getObject(type, name);
    const def = definition ? this._normalizeDefinition(type, definition) : obj?.definition;
    const messages = [];

    if (!def) {
      messages.push({ severity: 'ERROR', code: 'DDIC001', message: `${type} ${name} not found` });
      return { ok: false, messages };
    }

    if (type === 'DOMA') {
      if (!isValidDdicType(def.dataType)) {
        messages.push({
          severity: 'ERROR',
          code: 'DOMA001',
          message: `Invalid DDIC data type "${def.dataType}"`,
          location: 'dataType',
        });
      }
      if (def.length < 0 || def.length > 1000) {
        messages.push({
          severity: 'ERROR',
          code: 'DOMA002',
          message: `Invalid length ${def.length} (must be 0..1000)`,
          location: 'length',
        });
      }
      if (def.decimals < 0 || def.decimals > 14) {
        messages.push({
          severity: 'ERROR',
          code: 'DOMA003',
          message: `Invalid decimals ${def.decimals}`,
          location: 'decimals',
        });
      }
      if (def.valueTable) {
        const vt = this.repository.getObject('TABL', def.valueTable);
        if (!vt || vt.status !== 'ACTIVE') {
          messages.push({
            severity: 'WARNING',
            code: 'DOMA004',
            message: `Value table ${def.valueTable} does not exist or is not active yet`,
            location: 'valueTable',
          });
        }
      }
      for (const iv of def.valueRange?.intervals || []) {
        if (iv.low === undefined || iv.high === undefined || iv.low === '' || iv.high === '') {
          messages.push({
            severity: 'ERROR',
            code: 'DOMA005',
            message: `Value range interval must specify both low and high bounds`,
            location: 'valueRange.intervals',
          });
        }
      }
    } else if (type === 'DTEL') {
      if (def.domain) {
        const dom = this.repository.getObject('DOMA', def.domain);
        if (!dom) {
          messages.push({
            severity: 'ERROR',
            code: 'DTEL001',
            message: `Referenced domain ${def.domain} does not exist`,
            location: 'domain',
          });
        } else if (dom.status !== 'ACTIVE') {
          messages.push({
            severity: 'ERROR',
            code: 'DTEL002',
            message: `Referenced domain ${def.domain} is ${dom.status} (must be ACTIVE)`,
            location: 'domain',
          });
        }
      } else if (!isValidDdicType(def.dataType)) {
        messages.push({
          severity: 'ERROR',
          code: 'DTEL003',
          message: `Data element must reference an active Domain or valid built-in type`,
          location: 'dataType',
        });
      }
      if (def.searchHelp) {
        const sh = this.repository.getObject('SHLP', def.searchHelp);
        if (!sh) {
          messages.push({
            severity: 'WARNING',
            code: 'DTEL004',
            message: `Attached search help ${def.searchHelp} does not exist yet`,
            location: 'searchHelp',
          });
        }
      }
    } else if (type === 'STRU' || type === 'TABL') {
      if (!Array.isArray(def.fields) || def.fields.length === 0) {
        messages.push({
          severity: 'ERROR',
          code: `${type}001`,
          message: `${type} ${name} must define at least one field`,
          location: 'fields',
        });
      }

      const seenFields = new Set();
      let keyCount = 0;

      for (const f of def.fields || []) {
        if (f.includeStructure) {
          const inc = this.repository.getObject('STRU', f.includeStructure);
          if (!inc || inc.status !== 'ACTIVE') {
            messages.push({
              severity: 'ERROR',
              code: `${type}002`,
              message: `Included structure ${f.includeStructure} does not exist or is not ACTIVE`,
              location: `Include ${f.includeStructure}`,
            });
          } else {
            for (const incField of inc.activeDefinition.fields || []) {
              if (seenFields.has(incField.name)) {
                messages.push({
                  severity: 'ERROR',
                  code: `${type}003`,
                  message: `Duplicate field ${incField.name} from included structure ${f.includeStructure}`,
                  location: `Field ${incField.name}`,
                });
              }
              seenFields.add(incField.name);
            }
          }
          continue;
        }

        try {
          const fname = sanitizeIdentifier(f.name);
          if (seenFields.has(fname)) {
            messages.push({
              severity: 'ERROR',
              code: `${type}004`,
              message: `Duplicate field name ${fname}`,
              location: `Field ${fname}`,
            });
          }
          seenFields.add(fname);
        } catch (err) {
          messages.push({
            severity: 'ERROR',
            code: `${type}005`,
            message: err.message,
            location: `Field ${f.name}`,
          });
        }

        if (f.isKey) keyCount++;

        if (f.dataElement) {
          const dtel = this.repository.getObject('DTEL', f.dataElement);
          if (!dtel) {
            messages.push({
              severity: 'ERROR',
              code: `${type}006`,
              message: `Field ${f.name} references missing data element ${f.dataElement}`,
              location: `Field ${f.name}`,
            });
          } else if (dtel.status !== 'ACTIVE') {
            messages.push({
              severity: 'ERROR',
              code: `${type}007`,
              message: `Field ${f.name} references inactive data element ${f.dataElement}`,
              location: `Field ${f.name}`,
            });
          }
        } else if (!isValidDdicType(f.dataType)) {
          messages.push({
            severity: 'ERROR',
            code: `${type}008`,
            message: `Field ${f.name} must specify a Data Element or valid built-in DDIC type`,
            location: `Field ${f.name}`,
          });
        }
      }

      if (type === 'TABL') {
        if (keyCount === 0) {
          messages.push({
            severity: 'ERROR',
            code: 'TABL010',
            message: `Transparent table ${name} must have at least one primary key field`,
            location: 'fields',
          });
        }

        // Foreign key validation
        for (const fk of def.foreignKeys || []) {
          const checkTab = this.repository.getObject('TABL', fk.checkTable);
          if (!checkTab || checkTab.status !== 'ACTIVE') {
            messages.push({
              severity: 'ERROR',
              code: 'TABL011',
              message: `Foreign key check table ${fk.checkTable} does not exist or is not ACTIVE`,
              location: `FK ${fk.field} -> ${fk.checkTable}`,
            });
            continue;
          }
          const checkFields = this.resolveTableFields(fk.checkTable);
          const checkFieldNames = new Set(checkFields.map((cf) => cf.name));
          const checkKeyNames = checkFields.filter((cf) => cf.isKey).map((cf) => cf.name);

          if (!Array.isArray(fk.mappings) || fk.mappings.length === 0) {
            messages.push({
              severity: 'ERROR',
              code: 'TABL012',
              message: `Foreign key to ${fk.checkTable} must define field mappings`,
              location: `FK ${fk.checkTable}`,
            });
            continue;
          }

          for (const m of fk.mappings) {
            if (!seenFields.has(sanitizeIdentifier(m.field))) {
              messages.push({
                severity: 'ERROR',
                code: 'TABL013',
                message: `Foreign key source field ${m.field} not found in table ${name}`,
                location: `FK ${m.field}`,
              });
            }
            if (!checkFieldNames.has(sanitizeIdentifier(m.checkField))) {
              messages.push({
                severity: 'ERROR',
                code: 'TABL014',
                message: `Foreign key target field ${m.checkField} not found in check table ${fk.checkTable}`,
                location: `FK ${m.checkField}`,
              });
            }
          }

          const mappedTargets = new Set(fk.mappings.map((m) => sanitizeIdentifier(m.checkField)));
          const coversPk = checkKeyNames.every((k) => mappedTargets.has(k));
          if (!coversPk) {
            messages.push({
              severity: 'ERROR',
              code: 'TABL015',
              message: `Foreign key to ${fk.checkTable} must map all primary key fields (${checkKeyNames.join(', ')})`,
              location: `FK ${fk.checkTable}`,
            });
          }
        }
      }
    } else if (type === 'TTYP') {
      if (!def.lineType) {
        messages.push({ severity: 'ERROR', code: 'TTYP001', message: 'Table type must specify a lineType', location: 'lineType' });
      } else {
        const target = this.repository.findByName(def.lineType, ['STRU', 'TABL', 'DTEL']);
        if (!target || target.status !== 'ACTIVE') {
          messages.push({
            severity: 'ERROR',
            code: 'TTYP002',
            message: `Line type ${def.lineType} does not exist or is not ACTIVE`,
            location: 'lineType',
          });
        }
      }
      if (!['STANDARD', 'SORTED', 'HASHED'].includes(def.accessMode)) {
        messages.push({
          severity: 'ERROR',
          code: 'TTYP003',
          message: `Invalid access mode "${def.accessMode}" (use STANDARD, SORTED, or HASHED)`,
          location: 'accessMode',
        });
      }
    } else if (type === 'SHLP') {
      if (!def.selectionMethod) {
        messages.push({
          severity: 'ERROR',
          code: 'SHLP001',
          message: 'Search help must specify a selectionMethod (active table or CDS view)',
          location: 'selectionMethod',
        });
      } else {
        const src = this.repository.findByName(def.selectionMethod, ['TABL', 'DDLS']);
        if (!src || src.status !== 'ACTIVE') {
          messages.push({
            severity: 'ERROR',
            code: 'SHLP002',
            message: `Selection method ${def.selectionMethod} does not exist or is not ACTIVE`,
            location: 'selectionMethod',
          });
        }
      }
      if (!Array.isArray(def.parameters) || def.parameters.length === 0) {
        messages.push({
          severity: 'ERROR',
          code: 'SHLP003',
          message: 'Search help must define at least one parameter',
          location: 'parameters',
        });
      }
    } else if (type === 'ENQU') {
      if (!name.startsWith('EZ') && !name.startsWith('EY') && !name.startsWith('E')) {
        messages.push({
          severity: 'WARNING',
          code: 'ENQU001',
          message: `SAP lock objects conventionally start with EZ or EY (got ${name})`,
          location: 'objName',
        });
      }
      const primary = def.primaryTable ? this.repository.getObject('TABL', def.primaryTable) : null;
      if (!primary || primary.status !== 'ACTIVE') {
        messages.push({
          severity: 'ERROR',
          code: 'ENQU002',
          message: `Primary table ${def.primaryTable || '(empty)'} does not exist or is not ACTIVE`,
          location: 'primaryTable',
        });
      }
      if (!['E', 'S', 'X'].includes(def.lockMode)) {
        messages.push({
          severity: 'ERROR',
          code: 'ENQU003',
          message: `Invalid lock mode "${def.lockMode}" (must be E, S, or X)`,
          location: 'lockMode',
        });
      }
    }

    const hasError = messages.some((m) => m.severity === 'ERROR');
    return { ok: !hasError, messages };
  }

  /**
   * Activate a DDIC object: validate, persist dependencies, generate physical DB table (for TABL),
   * and log activation diagnostics.
   */
  activate(objType, objName) {
    const type = this.repository.validateType(objType);
    const name = sanitizeIdentifier(objName);
    const obj = this.repository.getObject(type, name);
    const runId = this.activationLogs.createRunId();

    if (!obj) {
      const msg = { severity: 'ERROR', code: 'ACT404', message: `${type} ${name} not found` };
      this.activationLogs.recordEntries(runId, type, name, [msg]);
      return { ok: false, runId, messages: [msg] };
    }

    const validation = this.validate(type, name, obj.definition);
    if (!validation.ok) {
      this.repository.markError(type, name);
      this.activationLogs.recordEntries(runId, type, name, validation.messages);
      return { ok: false, runId, messages: validation.messages, object: this.repository.getObject(type, name) };
    }

    const deps = this.extractDependencies(type, obj.definition);
    this.dependencies.setDependencies(type, name, deps);

    let compiledSql = null;
    const extraMessages = [...validation.messages];

    if (type === 'TABL') {
      try {
        const resolvedFields = this._resolveFieldsFromDef(obj.definition);
        const result = this.tableGenerator.syncPhysicalTable(name, resolvedFields, obj.definition.foreignKeys || []);
        compiledSql = result.ddl;
        extraMessages.push({
          severity: 'INFO',
          code: 'TABL200',
          message: `Physical database table ${result.sqlTable} ${result.action.toLowerCase()} successfully`,
          location: result.sqlTable,
        });
      } catch (err) {
        const errMsg = {
          severity: 'ERROR',
          code: 'TABL500',
          message: `Physical table generation failed: ${err.message}`,
          location: 'DDL',
        };
        extraMessages.push(errMsg);
        this.repository.markError(type, name);
        this.activationLogs.recordEntries(runId, type, name, extraMessages);
        return { ok: false, runId, messages: extraMessages, object: this.repository.getObject(type, name) };
      }
    } else {
      extraMessages.push({
        severity: 'INFO',
        code: 'ACT200',
        message: `${type} ${name} activated successfully`,
      });
    }

    const activated = this.repository.markActivated(type, name, {
      activeDefinition: obj.definition,
      compiledSql,
    });
    this.activationLogs.recordEntries(runId, type, name, extraMessages);

    return { ok: true, runId, messages: extraMessages, object: activated };
  }

  deleteDdicObject(objType, objName) {
    const type = this.repository.validateType(objType);
    const name = sanitizeIdentifier(objName);
    const check = this.dependencies.validateDeletion(type, name);
    if (!check.canDelete) {
      return { ok: false, error: check.message, dependents: check.dependents };
    }
    if (type === 'TABL') {
      this.tableGenerator.dropPhysicalTable(name);
    }
    this.repository.deleteObject(type, name);
    return { ok: true };
  }

  /**
   * Resolve full field metadata for an active (or working) table or structure,
   * expanding included structures, Data Elements, Domains, value ranges, labels, and search helps.
   */
  resolveTableFields(objName, { objType = 'TABL', useWorking = false } = {}) {
    const obj = this.repository.getObject(objType, objName);
    if (!obj) return [];
    const def = useWorking ? obj.definition : obj.activeDefinition || obj.definition;
    return this._resolveFieldsFromDef(def);
  }

  _resolveFieldsFromDef(def) {
    const resolved = [];
    for (const f of def.fields || []) {
      if (f.includeStructure) {
        const inc = this.repository.getObject('STRU', f.includeStructure);
        const incDef = inc?.activeDefinition || inc?.definition;
        if (incDef) {
          const incFields = this._resolveFieldsFromDef(incDef);
          for (const inf of incFields) {
            resolved.push({ ...inf, includedFrom: f.includeStructure });
          }
        }
        continue;
      }

      let dataType = f.dataType || 'CHAR';
      let length = Number(f.length ?? 0);
      let decimals = Number(f.decimals ?? 0);
      let lowercase = Boolean(f.lowercase);
      let sign = f.sign !== false;
      let domain = null;
      let valueRange = null;
      let valueTable = null;
      let searchHelp = f.searchHelp || null;
      let labels = {
        short: f.name,
        medium: f.name,
        long: f.description || f.name,
        heading: f.name,
      };
      let documentation = f.description || '';

      if (f.dataElement) {
        const dtel = this.repository.getObject('DTEL', f.dataElement);
        const dDef = dtel?.activeDefinition || dtel?.definition;
        if (dDef) {
          labels = {
            short: dDef.labels?.short || f.name,
            medium: dDef.labels?.medium || f.name,
            long: dDef.labels?.long || dtel.description || f.name,
            heading: dDef.labels?.heading || dDef.labels?.medium || f.name,
          };
          documentation = dDef.documentation || dtel.description || '';
          searchHelp = searchHelp || dDef.searchHelp || null;

          if (dDef.domain) {
            domain = dDef.domain;
            const dom = this.repository.getObject('DOMA', dDef.domain);
            const domDef = dom?.activeDefinition || dom?.definition;
            if (domDef) {
              dataType = domDef.dataType;
              length = Number(domDef.length ?? DDIC_TYPES[dataType]?.defaultLength ?? 10);
              decimals = Number(domDef.decimals ?? 0);
              lowercase = Boolean(domDef.lowercase);
              sign = domDef.sign !== false;
              valueRange = domDef.valueRange || null;
              valueTable = domDef.valueTable || null;
            }
          } else {
            dataType = dDef.dataType || 'CHAR';
            length = Number(dDef.length ?? DDIC_TYPES[dataType]?.defaultLength ?? 10);
            decimals = Number(dDef.decimals ?? 0);
          }
        }
      } else {
        length = length || DDIC_TYPES[dataType]?.defaultLength || 10;
      }

      resolved.push({
        name: sanitizeIdentifier(f.name),
        dataElement: f.dataElement || null,
        domain,
        dataType,
        length,
        decimals,
        lowercase,
        sign,
        isKey: Boolean(f.isKey),
        notNull: Boolean(f.notNull || f.isKey),
        description: f.description || labels.long,
        labels,
        documentation,
        valueRange,
        valueTable,
        searchHelp,
      });
    }
    return resolved;
  }

  /**
   * Resolve any DDIC / CDS type by name for ABAP DATA ... TYPE ... declarations.
   */
  resolveType(typeName) {
    const clean = sanitizeIdentifier(typeName);
    if (isValidDdicType(clean)) {
      return { kind: 'BUILTIN', name: clean, dataType: clean };
    }
    const obj = this.repository.findByName(clean, ['TABL', 'STRU', 'TTYP', 'DTEL', 'DOMA', 'DDLS']);
    if (!obj || obj.status !== 'ACTIVE') return null;

    if (obj.objType === 'TABL' || obj.objType === 'STRU') {
      return {
        kind: 'STRUCTURE',
        objType: obj.objType,
        name: obj.objName,
        fields: this.resolveTableFields(obj.objName, { objType: obj.objType }),
      };
    }
    if (obj.objType === 'TTYP') {
      const def = obj.activeDefinition;
      return {
        kind: 'TABLE_TYPE',
        objType: 'TTYP',
        name: obj.objName,
        accessMode: def.accessMode,
        keyFields: def.keyFields || [],
        lineType: this.resolveType(def.lineType),
      };
    }
    if (obj.objType === 'DTEL') {
      const fake = this._resolveFieldsFromDef({ fields: [{ name: clean, dataElement: clean }] })[0];
      return { kind: 'ELEMENTARY', objType: 'DTEL', name: obj.objName, field: fake };
    }
    if (obj.objType === 'DOMA') {
      const def = obj.activeDefinition;
      return { kind: 'ELEMENTARY', objType: 'DOMA', name: obj.objName, field: { name: clean, ...def } };
    }
    if (obj.objType === 'DDLS') {
      return {
        kind: 'CDS_VIEW',
        objType: 'DDLS',
        name: obj.objName,
        fields: obj.activeDefinition?.resolvedFields || [],
      };
    }
    return null;
  }

  extractDependencies(objType, def) {
    const deps = [];
    if (objType === 'DOMA') {
      if (def.valueTable) deps.push({ targetType: 'TABL', targetName: def.valueTable, relation: 'VALUE_TABLE' });
    } else if (objType === 'DTEL') {
      if (def.domain) deps.push({ targetType: 'DOMA', targetName: def.domain, relation: 'REFERENCES' });
      if (def.searchHelp) deps.push({ targetType: 'SHLP', targetName: def.searchHelp, relation: 'SEARCH_HELP' });
    } else if (objType === 'STRU' || objType === 'TABL') {
      for (const f of def.fields || []) {
        if (f.includeStructure) {
          deps.push({ targetType: 'STRU', targetName: f.includeStructure, relation: 'INCLUDES' });
        }
        if (f.dataElement) {
          deps.push({ targetType: 'DTEL', targetName: f.dataElement, relation: 'REFERENCES' });
        }
        if (f.searchHelp) {
          deps.push({ targetType: 'SHLP', targetName: f.searchHelp, relation: 'SEARCH_HELP' });
        }
      }
      if (objType === 'TABL') {
        for (const fk of def.foreignKeys || []) {
          if (fk.checkTable) {
            deps.push({ targetType: 'TABL', targetName: fk.checkTable, relation: 'FOREIGN_KEY' });
          }
        }
      }
    } else if (objType === 'TTYP') {
      if (def.lineType) {
        const target = this.repository.findByName(def.lineType, ['STRU', 'TABL', 'DTEL']);
        deps.push({
          targetType: target ? target.objType : 'STRU',
          targetName: def.lineType,
          relation: 'LINE_TYPE',
        });
      }
    } else if (objType === 'SHLP') {
      if (def.selectionMethod) {
        const target = this.repository.findByName(def.selectionMethod, ['TABL', 'DDLS']);
        deps.push({
          targetType: target ? target.objType : 'TABL',
          targetName: def.selectionMethod,
          relation: 'SELECTION_METHOD',
        });
      }
    } else if (objType === 'ENQU') {
      if (def.primaryTable) {
        deps.push({ targetType: 'TABL', targetName: def.primaryTable, relation: 'LOCKS' });
      }
      for (const sec of def.secondaryTables || []) {
        deps.push({ targetType: 'TABL', targetName: sec, relation: 'LOCKS' });
      }
    }
    return deps;
  }

  _normalizeDefinition(objType, raw = {}) {
    if (objType === 'DOMA') {
      return {
        dataType: String(raw.dataType || 'CHAR').toUpperCase(),
        length: Number(raw.length ?? 10),
        decimals: Number(raw.decimals ?? 0),
        lowercase: Boolean(raw.lowercase),
        sign: raw.sign !== false,
        valueTable: raw.valueTable ? sanitizeIdentifier(raw.valueTable) : null,
        valueRange: {
          fixedValues: (raw.valueRange?.fixedValues || []).map((fv) => ({
            value: String(fv.value ?? ''),
            description: String(fv.description ?? ''),
          })),
          intervals: (raw.valueRange?.intervals || []).map((iv) => ({
            low: String(iv.low ?? ''),
            high: String(iv.high ?? ''),
            description: String(iv.description ?? ''),
          })),
        },
      };
    }

    if (objType === 'DTEL') {
      return {
        domain: raw.domain ? sanitizeIdentifier(raw.domain) : null,
        dataType: raw.domain ? null : String(raw.dataType || 'CHAR').toUpperCase(),
        length: raw.domain ? null : Number(raw.length ?? 10),
        decimals: raw.domain ? null : Number(raw.decimals ?? 0),
        labels: {
          short: String(raw.labels?.short || ''),
          medium: String(raw.labels?.medium || ''),
          long: String(raw.labels?.long || ''),
          heading: String(raw.labels?.heading || ''),
        },
        documentation: String(raw.documentation || ''),
        searchHelp: raw.searchHelp ? sanitizeIdentifier(raw.searchHelp) : null,
      };
    }

    if (objType === 'STRU' || objType === 'TABL') {
      const fields = (raw.fields || []).map((f) => {
        if (f.includeStructure) {
          return { includeStructure: sanitizeIdentifier(f.includeStructure) };
        }
        return {
          name: sanitizeIdentifier(f.name),
          isKey: Boolean(f.isKey),
          notNull: Boolean(f.notNull || f.isKey),
          dataElement: f.dataElement ? sanitizeIdentifier(f.dataElement) : null,
          dataType: f.dataElement ? null : String(f.dataType || 'CHAR').toUpperCase(),
          length: f.dataElement ? null : Number(f.length ?? 10),
          decimals: f.dataElement ? null : Number(f.decimals ?? 0),
          description: String(f.description || ''),
          searchHelp: f.searchHelp ? sanitizeIdentifier(f.searchHelp) : null,
        };
      });

      if (objType === 'STRU') {
        return { fields };
      }

      return {
        deliveryClass: raw.deliveryClass || 'A',
        tableCategory: 'TRANSP',
        fields,
        foreignKeys: (raw.foreignKeys || []).map((fk) => ({
          field: sanitizeIdentifier(fk.field || fk.mappings?.[0]?.field || 'KEY'),
          checkTable: sanitizeIdentifier(fk.checkTable),
          cardinality: fk.cardinality || 'N:1',
          mappings: (fk.mappings || []).map((m) => ({
            field: sanitizeIdentifier(m.field),
            checkField: sanitizeIdentifier(m.checkField),
          })),
        })),
        technicalSettings: {
          dataClass: raw.technicalSettings?.dataClass || 'APPL0',
          sizeCategory: Number(raw.technicalSettings?.sizeCategory ?? 0),
          buffering: raw.technicalSettings?.buffering || 'NONE', // NONE, SINGLE, GENERIC, FULL
          logging: Boolean(raw.technicalSettings?.logging),
        },
      };
    }

    if (objType === 'TTYP') {
      return {
        lineType: sanitizeIdentifier(raw.lineType),
        accessMode: String(raw.accessMode || 'STANDARD').toUpperCase(),
        keyType: String(raw.keyType || 'DEFAULT').toUpperCase(),
        keyFields: (raw.keyFields || []).map((k) => sanitizeIdentifier(k)),
      };
    }

    if (objType === 'SHLP') {
      return {
        selectionMethod: sanitizeIdentifier(raw.selectionMethod),
        dialogType: raw.dialogType || 'D', // D = Display immediately, A = Dialog depends on set of values
        parameters: (raw.parameters || []).map((p) => ({
          field: sanitizeIdentifier(p.field),
          isImport: Boolean(p.isImport),
          isExport: p.isExport !== false,
          listPos: Number(p.listPos ?? 1),
          selPos: Number(p.selPos ?? 1),
        })),
      };
    }

    if (objType === 'ENQU') {
      return {
        primaryTable: sanitizeIdentifier(raw.primaryTable),
        secondaryTables: (raw.secondaryTables || []).map((t) => sanitizeIdentifier(t)),
        lockMode: String(raw.lockMode || 'E').toUpperCase(),
        lockParameters: (raw.lockParameters || []).map((p) => sanitizeIdentifier(p)),
      };
    }

    return raw;
  }
}
