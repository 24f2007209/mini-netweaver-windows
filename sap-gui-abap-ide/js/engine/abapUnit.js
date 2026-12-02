import { AbapExecutionController } from './runtime.js';

/**
 * Local ABAP Unit Test Runner (Course 2, Unit 1).
 * Discovers classes declared with FOR TESTING, executes setup() -> test methods -> teardown(),
 * captures CL_ABAP_UNIT_ASSERT failures, and returns a structured pass/fail report.
 */
export function runAbapUnitTests({ source, programName = 'Z_UNIT_TEST', languageMode = 'ABAP_CLOUD', localDb, dictionary, functionModules, programs }) {
  const start = Date.now();
  const ctrl = new AbapExecutionController({
    source,
    programName,
    languageMode,
    localDb,
    dictionary,
    functionModules,
    programs,
  });

  const analysis = ctrl.compile();
  if (!analysis.ok) {
    return {
      ok: false,
      total: 0,
      passed: 0,
      failed: 1,
      durationMs: Date.now() - start,
      results: [
        {
          className: programName,
          methodName: 'COMPILE',
          status: 'FAIL',
          message: analysis.diagnostics[0]?.message || 'Compilation failed',
          line: analysis.diagnostics[0]?.line || 1,
        },
      ],
    };
  }

  // Hoist class definitions & implementations
  ctrl.start();
  const results = [];

  for (const [clsName, cls] of ctrl.classes.entries()) {
    if (!cls.def?.isForTesting) continue;

    // Collect all methods declared FOR TESTING
    const testMethods = [];
    for (const sec of ['PUBLIC', 'PROTECTED', 'PRIVATE']) {
      for (const m of cls.def.sections[sec] || []) {
        if (m.type === 'MethodSig' && m.isForTesting) {
          testMethods.push(m.name);
        }
      }
    }

    for (const testMethod of testMethods) {
      const t0 = Date.now();
      try {
        const instance = ctrl._instantiateClass(clsName, {}, cls.def.line);
        const setup = ctrl._findMethodInHierarchy(clsName, 'SETUP');
        if (setup) {
          ctrl._executeMethodBodySync(setup.className, setup.method, setup.sig, instance, { positional: [], named: {} }, setup.method.line);
        }

        const tm = ctrl._findMethodInHierarchy(clsName, testMethod);
        if (!tm) throw new Error(`Test method ${testMethod} has no implementation`);
        ctrl._executeMethodBodySync(tm.className, tm.method, tm.sig, instance, { positional: [], named: {} }, tm.method.line);

        const teardown = ctrl._findMethodInHierarchy(clsName, 'TEARDOWN');
        if (teardown) {
          ctrl._executeMethodBodySync(teardown.className, teardown.method, teardown.sig, instance, { positional: [], named: {} }, teardown.method.line);
        }

        results.push({
          className: clsName,
          methodName: testMethod,
          status: 'PASS',
          message: 'All assertions passed',
          durationMs: Date.now() - t0,
        });
      } catch (err) {
        results.push({
          className: clsName,
          methodName: testMethod,
          status: 'FAIL',
          message: err.message,
          line: err.line || 1,
          durationMs: Date.now() - t0,
        });
      }
    }
  }

  const passed = results.filter((r) => r.status === 'PASS').length;
  const failed = results.filter((r) => r.status === 'FAIL').length;

  return {
    ok: failed === 0 && results.length > 0,
    total: results.length,
    passed,
    failed,
    durationMs: Date.now() - start,
    results,
  };
}
