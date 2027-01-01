// Opens a practice set: text and pictures come down before the clock starts and stay on this device,
// so a lost connection or a reload during the set does no harm.
import { store, PRACTICE_CACHE } from './store.js';
import { checkSet } from './quiz.js';

const address = (path) => `${location.origin}/practice-on-device/${store.user ? store.user.id : 'local'}/${path}`;
const cache = async () => { try { return window.caches ? await caches.open(PRACTICE_CACHE) : null; } catch { return null; } };
const keep = async (path, body) => { const c = await cache(); if (c) await c.put(address(path), new Response(body)).catch((e) => console.warn('Could not keep a copy', e)); };
const kept = async (path) => { const c = await cache(); return c ? (await c.match(address(path))) || null : null; };
const within = (ms, work) => Promise.race([work, new Promise((_, no) => setTimeout(() => no(Object.assign(new Error('slow'), { code: 'offline' })), ms))]);

// running: an attempt is under way, so the copy on this device comes first. Otherwise the newest version does.
export async function openSet(n, running) {
  const file = `set${n}.json`;
  const mine = async () => { const r = await kept(file); return r ? checkSet(await r.json()) : null; };
  if (running) { const s = await mine().catch(() => null); if (s) return s; }
  try {
    const s = checkSet(await within(20000, store.fetchSet(n)));
    await keep(file, JSON.stringify(s)); return s;
  } catch (e) {
    const s = e.code === 'missing' || e.code === 'signin' ? null : await mine().catch(() => null);
    if (s) return s;
    throw e;
  }
}

// name -> address the page can show. Missing ones are left out and can be asked for again.
const shown = new Map();
export const picture = (name) => shown.get(name) || null;
export async function loadPictures(names, onProgress = () => {}) {
  const todo = [...new Set(names)].filter((x) => !shown.has(x)); let done = 0;
  const one = async (name) => {
    try {
      const old = await kept(`img/${name}`);
      const blob = old ? await old.blob() : await within(20000, store.fetchPicture(name));
      if (!old) await keep(`img/${name}`, blob);
      shown.set(name, URL.createObjectURL(blob));
    } catch (e) { console.warn('Picture not loaded', name, e); }
    onProgress(++done, todo.length);
  };
  const queue = [...todo];
  await Promise.all(Array.from({ length: 4 }, async () => { while (queue.length) await one(queue.shift()); }));
  return todo.filter((x) => !shown.has(x));
}
