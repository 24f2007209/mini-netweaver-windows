import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createNetWeaverContext } from './appContext.js';
import { seedDemoEcosystem } from './db/seed.js';
import { DDIC_TYPES } from './ddic/types.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, '..', 'public');
const ROOT_DIR = path.resolve(__dirname, '..');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.md': 'text/markdown; charset=utf-8',
};

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      if (chunks.length === 0) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch (err) {
        reject(new Error(`Invalid JSON body: ${err.message}`));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}

export function createServer({ dbPath = undefined } = {}) {
  const ctx = createNetWeaverContext(dbPath);
  seedDemoEcosystem(ctx);

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathname = url.pathname;
    const method = req.method.toUpperCase();

    try {
      // ==================== API ROUTES ====================
      if (pathname.startsWith('/api/')) {
        // Health & System Overview
        if (method === 'GET' && pathname === '/api/system/info') {
          return sendJson(res, 200, {
            ok: true,
            dbPath: ctx.db.dbPath,
            ddicTypes: Object.keys(DDIC_TYPES),
            physicalObjects: ctx.db.listPhysicalTables(),
            objectCounts: ctx.repository.listObjects().reduce((acc, o) => {
              acc[o.objType] = (acc[o.objType] || 0) + 1;
              return acc;
            }, {}),
            activeLocksCount: ctx.locks.listLocks().length,
          });
        }

        // Repository listing & lookup
        if (method === 'GET' && pathname === '/api/repository/objects') {
          const objType = url.searchParams.get('type') || null;
          const search = url.searchParams.get('search') || null;
          const status = url.searchParams.get('status') || null;
          return sendJson(res, 200, { ok: true, objects: ctx.repository.listObjects({ objType, search, status }) });
        }

        // Single object GET: /api/repository/objects/:type/:name
        const objMatch = pathname.match(/^\/api\/repository\/objects\/([^/]+)\/([^/]+)$/);
        if (objMatch && method === 'GET') {
          const objType = decodeURIComponent(objMatch[1]).toUpperCase();
          const objName = decodeURIComponent(objMatch[2]).toUpperCase();
          const obj = ctx.repository.getObject(objType, objName);
          if (!obj) return sendJson(res, 404, { ok: false, error: `${objType} ${objName} not found` });
          const resolvedFields =
            objType === 'TABL' || objType === 'STRU'
              ? ctx.ddic.resolveTableFields(objName, { objType, useWorking: true })
              : null;
          const metadata = objType === 'DDLS' && obj.status === 'ACTIVE' ? ctx.cds.getEffectiveMetadata(objName) : null;
          return sendJson(res, 200, {
            ok: true,
            object: obj,
            resolvedFields,
            metadata,
            dependencies: ctx.dependencies.getDependencies(objType, objName),
            whereUsed: ctx.dependencies.getWhereUsed(objType, objName),
          });
        }

        // ==================== SE11 DDIC ROUTES ====================
        if (method === 'POST' && pathname === '/api/ddic/save') {
          const body = await readJsonBody(req);
          const saved = ctx.ddic.saveDdicObject(body);
          return sendJson(res, 200, { ok: true, object: saved });
        }

        if (method === 'POST' && pathname === '/api/ddic/validate') {
          const body = await readJsonBody(req);
          const result = ctx.ddic.validate(body.objType, body.objName, body.definition);
          return sendJson(res, 200, { ...result });
        }

        if (method === 'POST' && pathname === '/api/ddic/activate') {
          const body = await readJsonBody(req);
          const result = ctx.ddic.activate(body.objType, body.objName);
          return sendJson(res, result.ok ? 200 : 400, result);
        }

        if (method === 'DELETE' && pathname.startsWith('/api/ddic/')) {
          const [, , , rawType, rawName] = pathname.split('/');
          const result = ctx.ddic.deleteDdicObject(decodeURIComponent(rawType), decodeURIComponent(rawName));
          return sendJson(res, result.ok ? 200 : 409, result);
        }

        // Search Help F4 execution
        const shlpMatch = pathname.match(/^\/api\/ddic\/search-help\/([^/]+)$/);
        if (shlpMatch && method === 'POST') {
          const body = await readJsonBody(req);
          const result = ctx.dataBrowser.executeSearchHelp(decodeURIComponent(shlpMatch[1]), body.filters || {});
          return sendJson(res, 200, { ok: true, ...result });
        }

        // ==================== LOCK MANAGER (SM12 / ENQU) ====================
        if (method === 'GET' && pathname === '/api/locks') {
          const table = url.searchParams.get('table') || null;
          return sendJson(res, 200, { ok: true, locks: ctx.locks.listLocks(table) });
        }
        if (method === 'POST' && pathname === '/api/locks/enqueue') {
          const body = await readJsonBody(req);
          const resLock = ctx.locks.enqueue(body);
          return sendJson(res, resLock.ok ? 200 : 409, resLock);
        }
        if (method === 'POST' && pathname === '/api/locks/dequeue') {
          const body = await readJsonBody(req);
          const resLock = ctx.locks.dequeue(body);
          return sendJson(res, 200, resLock);
        }

        // ==================== SE16 DATA BROWSER ROUTES ====================
        const se16Match = pathname.match(/^\/api\/se16\/([^/]+)$/);
        if (se16Match && method === 'POST') {
          const body = await readJsonBody(req);
          const result = ctx.dataBrowser.browse(decodeURIComponent(se16Match[1]), body);
          return sendJson(res, 200, { ok: true, ...result });
        }
        const se16InsertMatch = pathname.match(/^\/api\/se16\/([^/]+)\/insert$/);
        if (se16InsertMatch && method === 'POST') {
          const body = await readJsonBody(req);
          const row = ctx.dataBrowser.insertRow(decodeURIComponent(se16InsertMatch[1]), body.row || body, {
            owner: body.owner || 'DEVELOPER',
          });
          return sendJson(res, 200, { ok: true, row });
        }
        const se16UpdateMatch = pathname.match(/^\/api\/se16\/([^/]+)\/update$/);
        if (se16UpdateMatch && method === 'POST') {
          const body = await readJsonBody(req);
          const row = ctx.dataBrowser.updateRow(
            decodeURIComponent(se16UpdateMatch[1]),
            body.keyValues || {},
            body.changes || {},
            { owner: body.owner || 'DEVELOPER' }
          );
          return sendJson(res, 200, { ok: true, row });
        }
        const se16DeleteMatch = pathname.match(/^\/api\/se16\/([^/]+)\/delete$/);
        if (se16DeleteMatch && method === 'POST') {
          const body = await readJsonBody(req);
          const result = ctx.dataBrowser.deleteRow(decodeURIComponent(se16DeleteMatch[1]), body.keyValues || {}, {
            owner: body.owner || 'DEVELOPER',
          });
          return sendJson(res, 200, { ok: true, ...result });
        }

        // ==================== CDS ROUTES ====================
        if (method === 'POST' && pathname === '/api/cds/save') {
          const body = await readJsonBody(req);
          const saved = ctx.cds.saveCdsObject(body);
          return sendJson(res, 200, { ok: true, object: saved });
        }
        if (method === 'POST' && pathname === '/api/cds/validate') {
          const body = await readJsonBody(req);
          const result = ctx.cds.validateCds(body.objType || 'DDLS', body.objName, body.source || '');
          return sendJson(res, 200, result);
        }
        if (method === 'POST' && pathname === '/api/cds/activate') {
          const body = await readJsonBody(req);
          const result = ctx.cds.activate(body.objType || 'DDLS', body.objName);
          return sendJson(res, result.ok ? 200 : 400, result);
        }
        if (method === 'DELETE' && pathname.startsWith('/api/cds/')) {
          const [, , , rawType, rawName] = pathname.split('/');
          const result = ctx.cds.deleteCdsObject(decodeURIComponent(rawType), decodeURIComponent(rawName));
          return sendJson(res, result.ok ? 200 : 409, result);
        }

        // ==================== ABAP & DEBUGGER ROUTES ====================
        if (method === 'POST' && pathname === '/api/abap/save') {
          const body = await readJsonBody(req);
          const saved = ctx.abap.saveProgram(body);
          return sendJson(res, 200, { ok: true, object: saved });
        }
        if (method === 'POST' && pathname === '/api/abap/validate') {
          const body = await readJsonBody(req);
          const result = ctx.abap.validateProgram(body.objName, body.source || '');
          return sendJson(res, 200, result);
        }
        if (method === 'POST' && pathname === '/api/abap/activate') {
          const body = await readJsonBody(req);
          const result = ctx.abap.activateProgram(body.objName);
          return sendJson(res, result.ok ? 200 : 400, result);
        }
        if (method === 'POST' && pathname === '/api/abap/run') {
          const body = await readJsonBody(req);
          const result = ctx.abap.runProgram(body.objName, {
            parameters: body.parameters || {},
            owner: body.owner || 'DEVELOPER',
            sourceOverride: body.source ?? null,
          });
          return sendJson(res, 200, { ok: !result.error, result });
        }
        if (method === 'POST' && pathname === '/api/abap/debug/start') {
          const body = await readJsonBody(req);
          const state = ctx.abap.startDebugSession(body.objName, {
            breakpoints: body.breakpoints || [],
            parameters: body.parameters || {},
            owner: body.owner || 'DEVELOPER',
            sourceOverride: body.source ?? null,
          });
          return sendJson(res, 200, { ok: true, state });
        }
        if (method === 'POST' && pathname === '/api/abap/debug/step') {
          const body = await readJsonBody(req);
          const state = ctx.abap.stepDebugSession(body.sessionId);
          return sendJson(res, 200, { ok: true, state });
        }
        if (method === 'POST' && pathname === '/api/abap/debug/continue') {
          const body = await readJsonBody(req);
          const state = ctx.abap.continueDebugSession(body.sessionId, { breakpoints: body.breakpoints });
          return sendJson(res, 200, { ok: true, state });
        }
        if (method === 'POST' && pathname === '/api/abap/debug/stop') {
          const body = await readJsonBody(req);
          ctx.abap.stopDebugSession(body.sessionId);
          return sendJson(res, 200, { ok: true });
        }

        // ==================== DEPENDENCY VIEWER & ACTIVATION LOGS ====================
        if (method === 'GET' && pathname === '/api/dependencies/graph') {
          const objType = url.searchParams.get('type') || null;
          const objName = url.searchParams.get('name') || null;
          return sendJson(res, 200, { ok: true, graph: ctx.dependencies.getDependencyGraph(objType, objName) });
        }

        if (method === 'GET' && pathname === '/api/activation/logs') {
          const objType = url.searchParams.get('type') || null;
          const objName = url.searchParams.get('name') || null;
          const severity = url.searchParams.get('severity') || null;
          return sendJson(res, 200, {
            ok: true,
            logs: ctx.activationLogs.listLogs({ objType, objName, severity }),
          });
        }
        if (method === 'DELETE' && pathname === '/api/activation/logs') {
          ctx.activationLogs.clearLogs();
          return sendJson(res, 200, { ok: true });
        }

        // Compatibility matrix markdown
        if (method === 'GET' && pathname === '/api/compatibility-matrix') {
          const mdPath = path.join(ROOT_DIR, 'COMPATIBILITY_MATRIX.md');
          const content = fs.existsSync(mdPath) ? fs.readFileSync(mdPath, 'utf8') : '';
          return sendJson(res, 200, { ok: true, markdown: content });
        }

        return sendJson(res, 404, { ok: false, error: `Unknown API route: ${method} ${pathname}` });
      }

      // ==================== STATIC FRONTEND FILES ====================
      const safeRel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
      const fullPath = path.resolve(PUBLIC_DIR, safeRel);
      const relCheck = path.relative(PUBLIC_DIR, fullPath);
      const isInsidePublic = !relCheck.startsWith('..') && !path.isAbsolute(relCheck);
      if (!isInsidePublic || !fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
        const fallback = path.join(PUBLIC_DIR, 'index.html');
        if (fs.existsSync(fallback)) {
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          return fs.createReadStream(fallback).pipe(res);
        }
        res.writeHead(404);
        return res.end('Not found');
      }

      const ext = path.extname(fullPath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
      fs.createReadStream(fullPath).pipe(res);
    } catch (err) {
      sendJson(res, 400, { ok: false, error: err.message });
    }
  });

  return { server, ctx };
}

// Start server when run directly (case-insensitive drive/path check on Windows)
const entryPath = process.argv[1] ? path.resolve(process.argv[1]) : '';
const currentPath = fileURLToPath(import.meta.url);
const isDirectRun =
  process.platform === 'win32'
    ? entryPath.toLowerCase() === currentPath.toLowerCase()
    : entryPath === currentPath;

if (isDirectRun) {
  const port = Number(process.env.PORT || 3080);
  const { server, ctx } = createServer();
  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`[ERROR] Port ${port} is already in use. Stop the other process or set PORT=3081 before starting.`);
      process.exit(1);
    }
    console.error('[ERROR] Server error:', err.message);
    process.exit(1);
  });
  server.listen(port, () => {
    console.log(`Mini-NetWeaver Workbench running at http://localhost:${port}`);
  });
  const shutdown = () => {
    server.close(() => {
      try { ctx.close(); } catch {}
      process.exit(0);
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
