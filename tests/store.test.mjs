// Syncing with a stand-in for the database: a stale copy of a day must never cost answers of a practice set.
import test from 'node:test';
import assert from 'node:assert/strict';

const DAY = '2027-01-03', T0 = Date.UTC(2027, 0, 3, 1);
const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
globalThis.document = { addEventListener() {}, visibilityState: 'visible' };
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true });
const remote = { day_logs: [], sent: [], sets: [{ set_no: 1, minutes: 120, questions: [] }] };
const from = (table) => {
  const q = {
    select: () => q, eq: () => q,
    maybeSingle: async () => ({ data: table === 'kompre_sets' ? remote.sets[0] : null, error: null }),
    upsert: async (rows) => { if (table === 'day_logs') { remote.sent.push(...structuredClone(rows)); rows.forEach((r) => { remote.day_logs = [...remote.day_logs.filter((x) => x.day !== r.day), structuredClone(r)]; }); } return { error: null }; },
    then: (ok) => ok({ data: table === 'day_logs' ? structuredClone(remote.day_logs) : [], error: null }),
  };
  return q;
};
const user = { id: 'u1' };
const downloads = [];
globalThis.window = {
  UKMPPD_CONFIG: { supabaseUrl: 'https://x.test', supabaseAnonKey: 'k' }, addEventListener() {},
  supabase: { createClient: () => ({ from, storage: { from: (b) => ({ download: async (p) => { downloads.push(`${b}/${p}`); return { data: 'blob', error: null }; } }) }, auth: { getSession: async () => ({ data: { session: { user } } }), onAuthStateChange() {} } }) },
};
globalThis.setInterval = () => 0;
const { store } = await import('../js/store.js');
await store.init(); await store.sync();

const attempt = (a) => ({ set: 1, minutes: 120, started: T0, a, f: {} });

test('another device saved an older copy of the day later: the answers here survive and are sent back', async () => {
  store.updateDay(DAY, { kset: attempt({ X1: [0, T0 + 1], X2: [1, T0 + 2] }) });
  await store.push();
  remote.day_logs = [{ day: DAY, data: { energy: 4, kset: attempt({ X1: [0, T0 + 1], X3: [2, T0 + 3] }) }, updated_at: new Date(Date.now() + 5000).toISOString() }];
  remote.sent = [];
  await store.sync();
  assert.deepEqual(Object.keys(store.day(DAY).kset.a).sort(), ['X1', 'X2', 'X3']);
  assert.equal(store.day(DAY).energy, 4);
  assert.deepEqual(Object.keys(remote.sent[0].data.kset.a).sort(), ['X1', 'X2', 'X3']);
  assert.ok(remote.sent[0].updated_at > new Date(Date.now() + 4000).toISOString(), 'newer than the copy it replaces, or the other device would ignore it');
});

test('nothing is sent when both copies already agree', async () => {
  remote.sent = [];
  await store.sync(); await store.sync();
  assert.equal(remote.sent.length, 0);
});

test('an answer given while the previous one is being sent is not forgotten', async () => {
  store.updateDay(DAY, { energy: 1 });
  const sending = store.push();
  store.updateDay(DAY, { energy: 2 });
  await sending; await store.push();
  assert.equal(remote.sent.at(-1).data.energy, 2);
});

test('a set and its pictures come from the private table and the folder of the signed-in user', async () => {
  assert.equal((await store.fetchSet(1)).set, 1);
  assert.equal(await store.fetchPicture('a.webp'), 'blob');
  assert.deepEqual(downloads, ['kompre/u1/a.webp']);
  remote.sets = [];
  await assert.rejects(store.fetchSet(1), (e) => e.code === 'missing');
});
