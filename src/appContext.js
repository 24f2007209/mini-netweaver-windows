import { NetWeaverDB } from './db/database.js';
import { ObjectRepository } from './core/repository.js';
import { DependencyManager } from './core/dependencies.js';
import { ActivationLogService } from './core/activation.js';
import { LockManager } from './core/locks.js';
import { TableGenerator } from './ddic/tableGenerator.js';
import { DdicService } from './ddic/ddicService.js';
import { DataBrowserService } from './ddic/dataBrowser.js';
import { CdsValidator } from './cds/validator.js';
import { CdsCompilerService } from './cds/compiler.js';
import { OpenSqlExecutor } from './abap/openSql.js';
import { AbapRuntimeService } from './abap/runtime.js';

/**
 * Factory that wires together the entire Mini-NetWeaver Data Dictionary,
 * CDS, Open SQL, ABAP Runtime, Debugger, Lock Manager, and SQLite persistence.
 */
export function createNetWeaverContext(dbPath) {
  const db = new NetWeaverDB(dbPath);
  const repository = new ObjectRepository(db);
  const dependencies = new DependencyManager(db, repository);
  const activationLogs = new ActivationLogService(db);
  const locks = new LockManager(db, repository);
  const tableGenerator = new TableGenerator(db);

  const ddic = new DdicService({
    db,
    repository,
    dependencies,
    activationLogs,
    tableGenerator,
  });

  const dataBrowser = new DataBrowserService({
    db,
    repository,
    ddic,
    locks,
  });

  const cdsValidator = new CdsValidator({ repository, ddic });
  const cds = new CdsCompilerService({
    db,
    repository,
    dependencies,
    activationLogs,
    validator: cdsValidator,
    ddic,
  });

  dataBrowser.setCdsCompiler(cds);

  const openSql = new OpenSqlExecutor({
    db,
    repository,
    ddic,
    dataBrowser,
    cdsCompiler: cds,
  });

  const abap = new AbapRuntimeService({
    repository,
    dependencies,
    activationLogs,
    ddic,
    openSql,
    locks,
  });

  return {
    db,
    repository,
    dependencies,
    activationLogs,
    locks,
    tableGenerator,
    ddic,
    dataBrowser,
    cdsValidator,
    cds,
    openSql,
    abap,
    close: () => db.close(),
  };
}
