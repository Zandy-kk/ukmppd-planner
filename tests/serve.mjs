// Local test server for the planner: node tests/serve.mjs  → http://localhost:4173
// Files are never cached, so a reload always shows the latest edit.
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mock } from './medcards-mock.mjs';
import { practiceMock } from './practice-mock.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const PORT = +process.env.PORT || 4173;

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost'); const { pathname } = url;
  if (pathname.startsWith('/mock/practice/')) return practiceMock(res, pathname);
  if (pathname.startsWith('/mock/')) return mock(req, res, url);
  const file = path.join(ROOT, pathname === '/' ? 'index.html' : decodeURIComponent(pathname));
  if (!file.startsWith(ROOT) || file.includes(`${path.sep}.`)) { res.writeHead(404).end(); return; }
  try {
    let body = await fs.readFile(file);
    // Here Medcards is always the stand-in, so testing can never reach the real one.
    if (pathname === '/js/config.js') body += `\nObject.assign(window.UKMPPD_CONFIG, { medcardsUrl: location.origin + '/mock', medcardsSupabaseUrl: location.origin + '/mock', medcardsAnonKey: 'mock', practiceUrl: location.origin + '/mock/practice' });\n`;
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' }).end(body);
  } catch { res.writeHead(404).end('Not found'); }
}).listen(PORT, '127.0.0.1', () => console.log(`Planner on http://localhost:${PORT}`));
