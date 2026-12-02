import { physicalSqlName, sanitizeIdentifier } from '../db/database.js';
import { getInitialValue, getSqliteType } from './types.js';

/**
 * Physical Database Table Generator.
 * Compiles activated Transparent Table (TABL) definitions into real SQLite DDL
 * and executes physical CREATE TABLE / safe data-preserving table migrations.
 */
export class TableGenerator {
  constructor(db) {
    this.db = db;
  }

  /**
   * Generate SQLite CREATE TABLE DDL from resolved transparent table metadata.
   */
  generateDDL(tableName, resolvedFields, foreignKeys = []) {
    const sqlTable = physicalSqlName(tableName);
    const colDefs = [];
    const pkCols = [];

    for (const f of resolvedFields) {
      const colName = f.name.toLowerCase();
      const sqliteType = getSqliteType(f.dataType);
      const parts = [`"${colName}" ${sqliteType}`];
      if (f.isKey || f.notNull) {
        parts.push('NOT NULL');
        const initVal = getInitialValue(f.dataType);
        if (typeof initVal === 'number') {
          parts.push(`DEFAULT ${initVal}`);
        } else {
          parts.push(`DEFAULT '${String(initVal).replace(/'/g, "''")}'`);
        }
      }
      colDefs.push(`  ${parts.join(' ')}`);
      if (f.isKey) {
        pkCols.push(`"${colName}"`);
      }
    }

    if (pkCols.length > 0) {
      colDefs.push(`  PRIMARY KEY (${pkCols.join(', ')})`);
    }

    for (const fk of foreignKeys) {
      if (!fk.checkTable || !Array.isArray(fk.mappings) || fk.mappings.length === 0) continue;
      const localCols = fk.mappings.map((m) => `"${sanitizeIdentifier(m.field).toLowerCase()}"`).join(', ');
      const refCols = fk.mappings.map((m) => `"${sanitizeIdentifier(m.checkField).toLowerCase()}"`).join(', ');
      const refTable = physicalSqlName(fk.checkTable);
      colDefs.push(`  FOREIGN KEY (${localCols}) REFERENCES "${refTable}" (${refCols}) ON DELETE RESTRICT ON UPDATE CASCADE`);
    }

    return `CREATE TABLE "${sqlTable}" (\n${colDefs.join(',\n')}\n);`;
  }

  /**
   * Create or migrate the physical SQLite table in-place while preserving existing rows.
   */
  syncPhysicalTable(tableName, resolvedFields, foreignKeys = []) {
    const cleanName = sanitizeIdentifier(tableName);
    const sqlTable = physicalSqlName(cleanName);
    const ddl = this.generateDDL(cleanName, resolvedFields, foreignKeys);
    const newSchemaJson = JSON.stringify({ fields: resolvedFields, foreignKeys });

    const exists = this.db.physicalTableExists(sqlTable);

    if (!exists) {
      this.db.transaction(() => {
        this.db.exec(ddl);
        this.db
          .prepare(
            `INSERT OR REPLACE INTO _sys_physical_tables (table_name, sql_table_name, schema_json, updated_at)
             VALUES (?, ?, ?, datetime('now'))`
          )
          .run(cleanName, sqlTable, newSchemaJson);
      });
      return { action: 'CREATED', sqlTable, ddl };
    }

    // Check if schema actually changed
    const reg = this.db
      .prepare(`SELECT schema_json FROM _sys_physical_tables WHERE table_name = ?`)
      .get(cleanName);
    if (reg && reg.schema_json === newSchemaJson) {
      return { action: 'UNCHANGED', sqlTable, ddl };
    }

    // Safe data-preserving migration (SQLite standard table-rebuild pattern)
    const oldCols = this.db
      .prepare(`PRAGMA table_info("${sqlTable}")`)
      .all()
      .map((c) => c.name.toLowerCase());
    const newCols = resolvedFields.map((f) => f.name.toLowerCase());
    const commonCols = newCols.filter((c) => oldCols.includes(c));
    const backupTable = `${sqlTable}__mig_${Date.now()}`;

    this.db.exec('PRAGMA foreign_keys = OFF;');
    try {
      this.db.transaction(() => {
        this.db.exec(`ALTER TABLE "${sqlTable}" RENAME TO "${backupTable}";`);
        this.db.exec(ddl);
        if (commonCols.length > 0) {
          const colList = commonCols.map((c) => `"${c}"`).join(', ');
          this.db.exec(`INSERT INTO "${sqlTable}" (${colList}) SELECT ${colList} FROM "${backupTable}";`);
        }
        this.db.exec(`DROP TABLE "${backupTable}";`);
        this.db
          .prepare(
            `INSERT OR REPLACE INTO _sys_physical_tables (table_name, sql_table_name, schema_json, updated_at)
             VALUES (?, ?, ?, datetime('now'))`
          )
          .run(cleanName, sqlTable, newSchemaJson);
      });
    } finally {
      this.db.exec('PRAGMA foreign_keys = ON;');
    }

    return { action: 'MIGRATED', sqlTable, ddl, preservedColumns: commonCols };
  }

  dropPhysicalTable(tableName) {
    const cleanName = sanitizeIdentifier(tableName);
    const sqlTable = physicalSqlName(cleanName);
    this.db.transaction(() => {
      this.db.exec(`DROP TABLE IF EXISTS "${sqlTable}";`);
      this.db.prepare(`DELETE FROM _sys_physical_tables WHERE table_name = ?`).run(cleanName);
    });
  }
}
