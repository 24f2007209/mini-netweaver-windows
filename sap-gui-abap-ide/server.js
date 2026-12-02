import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, 'data');
const BACKUP_DIR = path.join(DATA_DIR, 'backups');
fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(BACKUP_DIR, { recursive: true });

const dbPath = path.join(DATA_DIR, 'abap-ide.db');
const db = new DatabaseSync(dbPath);
db.exec(`
  CREATE TABLE IF NOT EXISTS ide_kv (
    key TEXT PRIMARY KEY,
    value_json TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
};

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      try {
        resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {});
      } catch (e) {
        reject(e);
      }
    });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;

  try {
    // Persistent local SQLite workspace API
    if (pathname === '/api/workspace' && req.method === 'GET') {
      const row = db.prepare(`SELECT value_json FROM ide_kv WHERE key = 'workspace'`).get();
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      return res.end(row ? row.value_json : JSON.stringify(null));
    }

    if (pathname === '/api/workspace' && req.method === 'POST') {
      const body = await readBody(req);
      db.prepare(`INSERT OR REPLACE INTO ide_kv (key, value_json, updated_at) VALUES ('workspace', ?, datetime('now'))`).run(
        JSON.stringify(body)
      );
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      return res.end(JSON.stringify({ ok: true }));
    }

    if (pathname === '/api/workspace' && req.method === 'DELETE') {
      db.prepare(`DELETE FROM ide_kv WHERE key = 'workspace'`).run();
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      return res.end(JSON.stringify({ ok: true }));
    }

    // Health & SQLite integrity check
    if (pathname === '/api/health' && req.method === 'GET') {
      const check = db.prepare('PRAGMA integrity_check').get();
      const row = db.prepare(`SELECT value_json, updated_at FROM ide_kv WHERE key = 'workspace'`).get();
      let programCount = 0;
      if (row) {
        try { programCount = Object.keys(JSON.parse(row.value_json).programs || {}).length; } catch {}
      }
      const backups = fs.existsSync(BACKUP_DIR)
        ? fs.readdirSync(BACKUP_DIR).filter((f) => f.endsWith('.db')).sort().reverse()
        : [];
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      return res.end(JSON.stringify({
        ok: check?.integrity_check === 'ok',
        integrity: check?.integrity_check || 'unknown',
        dbPath,
        programCount,
        updatedAt: row?.updated_at || null,
        backupCount: backups.length,
        latestBackup: backups[0] || null,
      }));
    }

    // Local SQLite backup API (uses SQLite VACUUM INTO for lock-safe Windows backups)
    if (pathname === '/api/backup' && req.method === 'POST') {
      fs.mkdirSync(BACKUP_DIR, { recursive: true });
      const ts = new Date().toISOString().replace(/[:.]/g, '-');
      const filename = `abap-ide-backup-${ts}.db`;
      const destPath = path.join(BACKUP_DIR, filename);
      try {
        const escaped = destPath.replace(/'/g, "''");
        db.exec(`VACUUM INTO '${escaped}'`);
      } catch {
        fs.copyFileSync(dbPath, destPath);
      }
      const verifyDb = new DatabaseSync(destPath, { open: true });
      const check = verifyDb.prepare('PRAGMA integrity_check').get();
      verifyDb.close();
      const stat = fs.statSync(destPath);
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      return res.end(JSON.stringify({
        ok: check?.integrity_check === 'ok',
        filename,
        path: destPath,
        bytes: stat.size,
        integrity: check?.integrity_check || 'unknown',
      }));
    }

    if (pathname === '/api/backups' && req.method === 'GET') {
      fs.mkdirSync(BACKUP_DIR, { recursive: true });
      const files = fs.readdirSync(BACKUP_DIR)
        .filter((f) => f.endsWith('.db'))
        .sort()
        .reverse()
        .map((name) => {
          const full = path.join(BACKUP_DIR, name);
          const st = fs.statSync(full);
          return { name, path: full, bytes: st.size, mtime: st.mtime.toISOString() };
        });
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      return res.end(JSON.stringify({ ok: true, backups: files }));
    }

    // Serve static files from sap-gui-abap-ide/
    const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    const full = path.resolve(__dirname, rel);
    const relCheck = path.relative(__dirname, full);
    const isInsideRoot = !relCheck.startsWith('..') && !path.isAbsolute(relCheck);
    if (!isInsideRoot || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
      res.writeHead(404);
      return res.end('Not found');
    }

    const ext = path.extname(full).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    fs.createReadStream(full).pipe(res);
  } catch (err) {
    res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: false, error: err.message }));
  }
});

const PORT = Number(process.env.PORT || 4100);
server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`[ERROR] Port ${PORT} is already in use. Stop the other process or set PORT=4101 before starting.`);
    process.exit(1);
  }
  console.error('[ERROR] Server error:', err.message);
  process.exit(1);
});

server.listen(PORT, () => {
  console.log(`Classic SAP GUI ABAP IDE running locally at http://localhost:${PORT} (SQLite DB: ${dbPath})`);
});

function shutdown() {
  server.close(() => {
    try { db.close(); } catch {}
    process.exit(0);
  });
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
