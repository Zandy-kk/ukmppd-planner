// The link with Medcards: topic search, which misses still have to be sent, and what happens offline.
import test from 'node:test';
import assert from 'node:assert/strict';
import { subjectOf, searchTopics, cleanStatus, cleanTopics, pendingMisses, createMedcards } from '../js/medcards.js';
import { SUBJECT, studyDay } from '../js/schedule.js';
import { suggestions, recallDue } from '../js/stats.js';

const T = (deck, topic, words = '') => ({ id: `${deck}|${topic}`, deck, deckName: deck, topic, words, cards: 3 });
const TOPICS = [T('nefro-reumato', 'GNAPS', 'glomerulonefritis akut pasca streptokokus'), T('nefro-reumato', 'Sindrom nefrotik', 'proteinuria edema'), T('kardiologi', 'Endokarditis infektif', 'Duke'), T('pediatri', 'Demam rematik akut', 'Jones streptokokus')];

test('every Medcards deck lands on a planner subject', () => {
  for (const d of 'bedah dv endokrin forensik geh hematologi ikm infeksi-tropis kardiologi mata nefro-reumato neurologi obgyn pediatri psikiatri pulmonologi tht'.split(' ')) assert.ok(SUBJECT[subjectOf(d, 'x')], d);
  assert.equal(subjectOf('nefro-reumato', 'GNAPS'), 'NEPH');
  assert.equal(subjectOf('nefro-reumato', 'Artritis gout'), 'RHEUM');
  assert.equal(subjectOf('nefro-reumato', 'Lupus eritematosus sistemik'), 'RHEUM');
  assert.equal(subjectOf('campuran', 'x'), '');
});

test('two or three letters find a topic, name matches first', () => {
  assert.equal(searchTopics(TOPICS, 'gn')[0].topic, 'GNAPS');
  assert.deepEqual(searchTopics(TOPICS, 'strep').map((t) => t.topic).sort(), ['Demam rematik akut', 'GNAPS']);
  assert.equal(searchTopics(TOPICS, 'duke')[0].topic, 'Endokarditis infektif');
  assert.equal(searchTopics(TOPICS, 'nefrotik sindrom')[0].topic, 'Sindrom nefrotik');
  assert.deepEqual(searchTopics(TOPICS, 'g'), []);
  assert.deepEqual(searchTopics(TOPICS, 'zzz'), []);
});

test('a short abbreviation finds its topic before names that only contain the letters', () => {
  const list = [
    T('pulmonologi', 'Tumor Pancoast', 'Kanker paru Respirasi'), T('obgyn', 'Antenatal Care', 'ANC kehamilan normal terpadu buku KIA'),
    T('obgyn', 'Ketuban pecah dini (KPD)', 'PROM'), T('obgyn', 'Kehamilan ektopik (KET)', 'hamil di luar kandungan ectopic'),
    T('pulmonologi', 'Kriteria Light', 'Efusi pleura'), T('kardiologi', 'Hipertensi esensial', 'HT tekanan darah tinggi'),
    T('bedah', 'Iskemia tungkai akut', 'ALI acute limb ischemia'), T('nefro-reumato', 'ISK pada kehamilan', 'amoksisilin'), T('nefro-reumato', 'Pielonefritis akut (ISK)', 'pyelonephritis'),
  ];
  const names = (q) => searchTopics(list, q).map((t) => t.topic);
  assert.deepEqual(names('ANC'), ['Antenatal Care', 'Tumor Pancoast']);
  assert.deepEqual(names('KET'), ['Kehamilan ektopik (KET)', 'Ketuban pecah dini (KPD)']);
  assert.deepEqual(names('HT'), ['Hipertensi esensial', 'Kriteria Light']);
  assert.deepEqual(names('ISK'), ['ISK pada kehamilan', 'Pielonefritis akut (ISK)', 'Iskemia tungkai akut']);
});

test('topic search order: whole words first, then beginnings, then letters inside a word', () => {
  const list = [T('x', 'Rabun', 'zabcz'), T('x', 'Zabcz'), T('x', 'Beta', 'abcd'), T('x', 'Beta abcd'), T('x', 'Gamma', 'abc'), T('x', 'Abcd'), T('x', 'Delta (ABC)'), T('x', 'ABC delta')];
  assert.deepEqual(searchTopics(list, 'abc').map((t) => `${t.topic}/${t.words}`), ['ABC delta/', 'Delta (ABC)/', 'Abcd/', 'Gamma/abc', 'Beta abcd/', 'Beta/abcd', 'Zabcz/', 'Rabun/zabcz']);
});

test('a login page or half an answer is not taken for a status', () => {
  assert.equal(cleanStatus('<html>'), null);
  assert.equal(cleanStatus({ day: '2027-01-13' }), null);
  assert.equal(cleanTopics({ error: 'x' }), null);
  assert.deepEqual(cleanTopics([null, { id: 1 }, TOPICS[0]]).map((t) => t.id), ['nefro-reumato|GNAPS']);
});

test('misses: only what Medcards has not heard, and an undo is sent as a removal', () => {
  const a = { topic: 'x|A', on: '2027-01-10' }, b = { topic: 'x|B', on: '2027-01-10' };
  assert.deepEqual(pendingMisses([a, b], ['2027-01-10|x|A']), { add: [b], remove: [] });
  assert.deepEqual(pendingMisses([{ ...a, deleted: true }], ['2027-01-10|x|A']), { add: [], remove: [a] });
  assert.deepEqual(pendingMisses([{ ...a, deleted: true }], [], ['2027-01-10|x|A']), { add: [], remove: [] });
  assert.deepEqual(pendingMisses([{ ...a, deleted: true }, a], []), { add: [a], remove: [] }, 'removed and added again on the same day');
});

function setup({ net = { up: true }, items = [], store = new Map() } = {}) {
  const calls = []; const session = { access_token: 'tok' };
  const status = { day: '2027-01-13', done: 34, goal: 100, due: 12, newLeft: 5, minutes: 20, finished: false, streak: { current: 12, todayCounts: true, cardsToGo: 0, restoresLeft: 2 } };
  const fetchFn = async (url, o) => {
    if (!net.up) throw new TypeError('Failed to fetch');
    const path = url.replace('https://m.test', ''); calls.push([path, o.body ? JSON.parse(o.body) : null, o.headers.Authorization]);
    if (net.code) return { ok: false, status: net.code, json: async () => ({ error: 'x' }) };
    if (o.body && net.refuse && JSON.parse(o.body).add.some((x) => x.topic === net.refuse)) return { ok: false, status: 400, json: async () => ({ error: 'unknown topic' }) };
    return { ok: true, status: 200, json: async () => (path === '/api/planner' ? status : path.endsWith('topics') ? TOPICS : { ok: true }) };
  };
  const signOuts = [];
  const createClient = (_u, _k, o) => ({ opts: o, auth: {
    getSession: async () => ({ data: { session }, error: null }), refreshSession: async () => ({ data: { session: null }, error: { status: 400 } }),
    signInWithPassword: async ({ email }) => ({ data: { user: { id: 'u1', email } }, error: null }), signOut: async (x) => { signOuts.push(x); } } });
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
  const make = () => createMedcards({ cfg: { medcardsUrl: 'https://m.test/', medcardsSupabaseUrl: 'https://s.test', medcardsAnonKey: 'k' }, storage, createClient, fetchFn, misses: () => items, today: () => '2027-01-13' });
  return { m: make(), make, calls, net, items, status, signOuts };
}
const posts = (calls) => calls.filter(([p]) => p.endsWith('missed')).map(([, b]) => b);

test('signing in brings the status, topics and streak, and sends earlier misses', async () => {
  const s = setup({ items: [{ topic: 'x|A', on: '2027-01-12' }] });
  assert.equal(s.m.connected, false); assert.equal(s.m.status('2027-01-13'), null);
  await s.m.signIn('e@example.test', 'pw');
  assert.equal(s.m.status('2027-01-13').done, 34); assert.equal(s.m.topics.length, 4);
  assert.equal(s.m.streak('2027-01-13', '2027-01-12').current, 12);
  assert.equal(s.m.status('2027-01-14'), null, 'yesterday’s status says nothing about today');
  assert.deepEqual(posts(s.calls), [{ add: [{ topic: 'x|A', on: '2027-01-12' }], remove: [] }]);
  assert.ok(s.calls.every(([, , a]) => a === 'Bearer tok'));
  await s.m.refresh(); assert.equal(posts(s.calls).length, 1, 'not sent twice');
});

test('offline: misses wait, survive a restart and go out later', async () => {
  const store = new Map(); const s = setup({ store }); await s.m.signIn('e@example.test', 'pw');
  s.net.up = false; s.items.push({ topic: 'x|B', on: '2027-01-13' });
  await s.m.refresh(); assert.equal(s.m.connected, true); assert.equal(s.m.waiting, 1); assert.equal(s.m.topics.length, 4, 'search still works');
  const again = s.make(); assert.equal(again.connected, true); assert.equal(again.waiting, 1);
  s.net.up = true; await again.refresh(); assert.equal(again.waiting, 0); assert.deepEqual(posts(s.calls).at(-1).add, [{ topic: 'x|B', on: '2027-01-13' }]);
});

test('the API not being there yet loses nothing and does not sign anyone out', async () => {
  const s = setup({ items: [{ topic: 'x|A', on: '2027-01-12' }], net: { up: true, code: 404 } });
  await s.m.signIn('e@example.test', 'pw');
  assert.equal(s.m.connected, true); assert.equal(s.m.waiting, 1); assert.equal(s.m.status('2027-01-13'), null);
});

test('one refused topic does not block the others', async () => {
  const s = setup({ items: [{ topic: 'x|old', on: '2027-01-12' }, { topic: 'x|A', on: '2027-01-12' }], net: { up: true, refuse: 'x|old' } });
  await s.m.signIn('e@example.test', 'pw');
  assert.equal(s.m.waiting, 0); assert.deepEqual(posts(s.calls).at(-1).add, [{ topic: 'x|A', on: '2027-01-12' }]);
});

test('401 asks to sign in again; disconnect leaves Medcards signed in elsewhere', async () => {
  const s = setup(); await s.m.signIn('e@example.test', 'pw');
  s.net.code = 401; await s.m.refresh(); assert.equal(s.m.expired, true); assert.equal(s.m.connected, false);
  await s.m.disconnect(); assert.equal(s.m.expired, false); assert.deepEqual(s.signOuts, [{ scope: 'local' }]);
});

test('the study day changes at 04:00 WITA', () => {
  assert.equal(studyDay(Date.parse('2027-01-13T03:59:00+08:00')), '2027-01-12');
  assert.equal(studyDay(Date.parse('2027-01-13T04:00:00+08:00')), '2027-01-13');
  assert.equal(studyDay(Date.parse('2027-01-13T23:59:00+08:00')), '2027-01-13');
});

test('a subject that keeps being missed is suggested for Priority', () => {
  const plan = [{ date: '2027-02-14', type: 'exam' }]; const mk = (subj, n, date = '2027-01-10') => Array.from({ length: n }, () => ({ subj, date }));
  const run = (errors, settings = {}) => suggestions(plan, {}, settings, '2027-01-13', (d) => d, { errors }).filter((s) => /^miss:/.test(s.key)).map((s) => s.accept.subj);
  assert.deepEqual(run([...mk('PSY', 8), ...mk('GI', 2), ...mk('PED', 2)]), ['PSY']);
  assert.deepEqual(run([...mk('PSY', 4), ...mk('GI', 1)]), [], 'too few to say anything');
  assert.deepEqual(run([...mk('CARD', 9), ...mk('GI', 3)]), [], 'already Priority');
  assert.deepEqual(run([...mk('PSY', 12, '2026-12-10')]), [], 'old misses do not count');
  assert.deepEqual(run(['GI', 'INF', 'NEPH', 'NEURO', 'PED', 'PULM'].flatMap((id) => mk(id, 6))), [], 'spread evenly is not a weak subject');
});

test('topics come back as cards in Medcards; typed misses stay in Review today', () => {
  const typed = { id: '1', note: 'Kriteria Duke', date: '2027-01-02' }, topic = { id: '2', note: 'GNAPS', topic: 'GNAPS', topicId: 'nefro-reumato|GNAPS', date: '2027-01-02' };
  assert.deepEqual(recallDue([typed, topic, { ...topic, id: '3', note: 'GNAPS: C3 turun' }], '2027-01-13').map((e) => e.id), ['1', '3']);
});
