// Link to Medcards (the flashcard app). It has its own account and database, separate from the planner's.
// The planner reads today's card status and the topic list, and sends which topics were missed.
// Medcards sets the rules (goal, finished, streak); this file only carries them.

const CACHE = 'ukmppd.medcards';
const AUTH_KEY = 'ukmppd.medcards.auth';

// Medcards deck → planner subject. One deck covers two planner subjects, see subjectOf.
export const DECK_SUBJECT = {
  bedah: 'SURG', dv: 'DERM', endokrin: 'ENDO', forensik: 'FOR', geh: 'GI', hematologi: 'HEMA', ikm: 'PH', 'infeksi-tropis': 'INF',
  kardiologi: 'CARD', mata: 'OPH', 'nefro-reumato': 'NEPH', neurologi: 'NEURO', obgyn: 'OBGYN', pediatri: 'PED', psikiatri: 'PSY', pulmonologi: 'PULM', tht: 'ENT',
};
const RHEUM = /re?h?eumat|art(h)?ritis|osteoart|osteopor|gout|pirai|urikemi|uricemi|lupus|\b(sle|les|ra|oa|cppd)\b|spond[iy]l|ankilos|sklerosis sistemik|skleroderma|scleroderma|sj[oö]gren|miositis|myositis|vas[ck]ulitis|arteritis|polimialgia|fibromialgia|beh[cç]et|antifosfolipid|antiphospholipid/i;
export function subjectOf(deck, topic = '') {
  if (deck === 'nefro-reumato' && RHEUM.test(topic)) return 'RHEUM';
  return DECK_SUBJECT[deck] || '';
}

const norm = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const plain = (s) => ` ${norm(s).replace(/[^a-z0-9]+/g, ' ').trim()} `;
// How well one typed word fits, lower is better. Whole words beat parts of words, so abbreviations (ANC, KET, HT) find their own topic.
function fit(name, rest, w) {
  if (name.startsWith(` ${w} `)) return 0;
  if (name.includes(` ${w} `)) return 1;
  if (name.startsWith(` ${w}`)) return 2;
  if (rest.includes(` ${w} `)) return 3;
  if (name.includes(` ${w}`)) return 4;
  if (rest.includes(` ${w}`)) return 5;
  return name.includes(w) ? 6 : rest.includes(w) ? 7 : Infinity;
}
// Every typed word must appear somewhere; equal scores put the shortest name first.
export function searchTopics(topics, query, limit = 8) {
  const words = norm(query).split(/[^a-z0-9]+/).filter(Boolean);
  if (words.join('').length < 2) return [];
  const out = [];
  for (const t of topics) {
    const name = plain(t.topic), rest = plain(t.words) + plain(t.deckName);
    const score = words.reduce((n, w) => n + fit(name, rest, w), 0);
    if (score < Infinity) out.push({ t, score, len: t.topic.length });
  }
  return out.sort((a, b) => a.score - b.score || a.len - b.len || a.t.topic.localeCompare(b.t.topic)).slice(0, limit).map((x) => x.t);
}

const num = (v) => (Number.isFinite(+v) ? Math.max(0, +v) : 0);
export function cleanStatus(s) {
  if (!s || typeof s !== 'object' || !/^\d{4}-\d{2}-\d{2}$/.test(s.day) || !Number.isFinite(s.done)) return null;
  const k = s.streak || {};
  return { day: s.day, done: num(s.done), goal: num(s.goal), due: num(s.due), newLeft: num(s.newLeft), minutes: num(s.minutes), finished: s.finished === true,
    streak: { current: num(k.current), todayCounts: k.todayCounts === true, cardsToGo: num(k.cardsToGo), restoresLeft: num(k.restoresLeft) } };
}
export function cleanTopics(list) {
  if (!Array.isArray(list)) return null;
  return list.filter((t) => t && typeof t.id === 'string' && typeof t.topic === 'string' && t.id && t.topic)
    .map((t) => ({ id: t.id, deck: String(t.deck ?? ''), deckName: String(t.deckName ?? t.deck ?? ''), topic: t.topic, words: String(t.words ?? '') }));
}

// What Medcards still has to hear. items = every miss with a topic, deleted ones included.
const keyOf = (x) => `${x.on}|${x.topic}`;
export function pendingMisses(items, sent = [], gone = []) {
  const S = new Set(sent), G = new Set(gone), live = new Map(), dead = new Map();
  items.forEach((x) => { if (x.topic && x.on) (x.deleted ? dead : live).set(keyOf(x), { topic: x.topic, on: x.on }); });
  return {
    add: [...live].filter(([k]) => !S.has(k)).map(([, v]) => v),
    remove: [...dead].filter(([k]) => !live.has(k) && !G.has(k)).map(([, v]) => v),
  };
}

const blank = () => ({ uid: null, email: '', expired: false, status: null, topics: [], topicsDay: '', sent: [], gone: [] });

// misses(): every planner miss with a topic · today(): the study day · onChange(): redraw
export function createMedcards({ cfg, storage, createClient, fetchFn, misses, today, onChange = () => {} }) {
  const base = String(cfg.medcardsUrl || '').replace(/\/$/, '');
  const available = !!(base && cfg.medcardsSupabaseUrl && cfg.medcardsAnonKey && createClient);
  let sb = null, c = blank(), problem = '', running = null, again = false, timer = null;
  try { c = { ...blank(), ...JSON.parse(storage.getItem(CACHE) || '{}') }; } catch { c = blank(); }
  const save = () => { try { storage.setItem(CACHE, JSON.stringify(c)); } catch (e) { console.warn('Medcards cache not saved', e); } };
  const client = () => sb || (sb = createClient(cfg.medcardsSupabaseUrl, cfg.medcardsAnonKey, { auth: { storageKey: AUTH_KEY, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } }));
  const expire = () => { c.expired = true; save(); };

  async function call(path, body) {
    const send = (token) => fetchFn(base + path, {
      method: body ? 'POST' : 'GET', cache: 'no-store',
      headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
      ...(globalThis.AbortSignal && AbortSignal.timeout ? { signal: AbortSignal.timeout(15000) } : {}),
    });
    const { data, error } = await client().auth.getSession();
    // No session without an error means it is really gone; an error is usually just no connection.
    if (!data || !data.session) { if (!error) expire(); throw new Error('no session'); }
    let res = await send(data.session.access_token);
    if (res.status === 401) {
      const r = await client().auth.refreshSession();
      if (r.data && r.data.session) res = await send(r.data.session.access_token);
      if (res.status === 401) { if (!r.error || r.error.status) expire(); throw new Error('signed out'); }
    }
    if (!res.ok) throw Object.assign(new Error(`Medcards answered ${res.status}`), { status: res.status });
    return res.json();
  }

  async function sendMisses() {
    const p = pendingMisses(misses(), c.sent, c.gone);
    const work = [...p.add.map((x) => ['add', x]), ...p.remove.map((x) => ['remove', x])];
    const mark = (part) => {
      const s = new Set(c.sent), g = new Set(c.gone);
      part.forEach(([kind, x]) => { const k = keyOf(x); if (kind === 'add') { s.add(k); g.delete(k); } else { g.add(k); s.delete(k); } });
      c.sent = [...s]; c.gone = [...g]; save();
    };
    const post = (part) => call('/api/planner/missed', { add: part.filter(([k]) => k === 'add').map(([, x]) => x), remove: part.filter(([k]) => k === 'remove').map(([, x]) => x) });
    for (let i = 0; i < work.length; i += 200) {
      const part = work.slice(i, i + 200);
      try { await post(part); mark(part); } catch (e) {
        if (e.status !== 400 && e.status !== 422) throw e;
        // One entry is refused (e.g. a topic that no longer exists): the others must still arrive.
        for (const one of part) { try { await post([one]); } catch (x) { if (x.status !== 400 && x.status !== 422) throw x; console.warn('Medcards refused a miss', one); } mark([one]); }
      }
    }
  }

  async function run() {
    try {
      const status = cleanStatus(await call('/api/planner'));
      if (!status) throw new Error('unexpected answer');
      c.status = status; save();
      if (c.topicsDay !== today() || !c.topics.length) {
        const topics = cleanTopics(await call('/api/planner/topics'));
        if (topics) { c.topics = topics; c.topicsDay = today(); save(); }
      }
      await sendMisses(); problem = '';
    } catch (e) { problem = e.message; if (!c.expired) console.info('Medcards not reached:', e.message); }
  }

  const M = {
    available, url: base,
    get connected() { return available && !!c.uid && !c.expired; },
    get expired() { return available && !!c.uid && c.expired; },
    get email() { return c.email; },
    get problem() { return problem; },
    get topics() { return c.uid ? c.topics : []; },
    get waiting() { const p = pendingMisses(misses(), c.sent, c.gone); return p.add.length + p.remove.length; },
    // Only the status of the day that is on screen counts; yesterday's "finished" says nothing about today.
    status(day) { return M.connected && c.status && c.status.day === day ? c.status : null; },
    streak(day, yesterday) { return M.connected && c.status && (c.status.day === day || c.status.day === yesterday) ? { ...c.status.streak, fresh: c.status.day === day } : null; },

    async signIn(email, password) {
      const { data, error } = await client().auth.signInWithPassword({ email, password });
      if (error) throw error;
      if (data.user.id !== c.uid) c = blank();
      Object.assign(c, { uid: data.user.id, email: data.user.email || email, expired: false }); save(); onChange();
      await M.refresh();
    },
    // This device only: Medcards itself stays signed in everywhere.
    async disconnect() {
      try { await client().auth.signOut({ scope: 'local' }); } catch (e) { console.warn(e); }
      c = blank(); problem = ''; try { storage.removeItem(CACHE); storage.removeItem(AUTH_KEY); } catch {} onChange();
    },
    async refresh() {
      if (!M.connected) return;
      if (running) { again = true; return running; }
      running = (async () => { do { again = false; await run(); } while (again && M.connected); })();
      try { await running; } finally { running = null; }
      onChange();
    },
    // After a miss is added or removed: send it shortly after, so several in a row go together.
    queue() { if (!M.connected || !M.waiting) return; clearTimeout(timer); timer = setTimeout(() => M.refresh(), 1500); },
  };
  return M;
}
