// Local test server for the planner: node tests/serve.mjs  → http://localhost:4173
// Files are never cached, so a reload always shows the latest edit.
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const PORT = +process.env.PORT || 4173;

http.createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  const file = path.join(ROOT, pathname === '/' ? 'index.html' : decodeURIComponent(pathname));
  if (!file.startsWith(ROOT) || file.includes(`${path.sep}.`)) { res.writeHead(404).end(); return; }
  try {
    const body = await fs.readFile(file);
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' }).end(body);
  } catch { res.writeHead(404).end('Not found'); }
}).listen(PORT, '127.0.0.1', () => console.log(`Planner on http://localhost:${PORT}`));
