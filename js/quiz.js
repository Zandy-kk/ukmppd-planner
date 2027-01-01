// Rules of the practice window: time, answers, score, and what happens when two devices worked on the same set.
// Pure functions, no screen and no storage. An attempt is saved in the log of the set's day (day.kset):
// { set, minutes, started, a: { questionId: [option, when] }, f: { questionId: [0|1, when] }, finished, auto, score }

const MIN = 60000;
const isNum = (v) => Number.isInteger(v);
const deadline = (att) => att.started + att.minutes * MIN;

export function checkSet(set) {
  const qs = set && set.questions;
  const ok = qs && Array.isArray(qs) && qs.length && set.minutes > 0
    && qs.every((q) => q.id && q.stem && Array.isArray(q.options) && q.options.length > 1 && isNum(q.answer) && q.options[q.answer] !== undefined)
    && new Set(qs.map((q) => q.id)).size === qs.length;
  if (!ok) throw new Error('This set is incomplete.');
  return set;
}

// ----- time: always counted from the start by the clock, so a reload or a locked phone changes nothing -----
export const newAttempt = ({ set, minutes }, now) => ({ set, minutes, started: now, a: {}, f: {} });
export const timeLeft = (att, now) => Math.max(0, Math.min(att.minutes * MIN, deadline(att) - now));
export const timeUsed = (att) => att.finished - att.started;
export function clock(ms) {
  const s = Math.ceil(ms / 1000), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), p = (n) => String(n).padStart(2, '0');
  return h ? `${h}:${p(m)}:${p(s % 60)}` : `${m}:${p(s % 60)}`;
}

// ----- answers and flags -----
export const chosen = (att, id) => (att.a[id] ? att.a[id][0] : null);
export const flagged = (att, id) => !!(att.f[id] && att.f[id][0]);
const open = (att, now) => !att.finished && timeLeft(att, now) > 0;
export const answer = (att, id, option, now) => (open(att, now) ? { ...att, a: { ...att.a, [id]: [option, now] } } : att);
export const flag = (att, id, now) => (open(att, now) ? { ...att, f: { ...att.f, [id]: [flagged(att, id) ? 0 : 1, now] } } : att);
export const unanswered = (att, questions) => questions.filter((q) => chosen(att, q.id) === null);

// ----- result -----
export function finish(att, questions, now) {
  if (att.finished) return att;
  const score = { q: questions.length, c: 0, subj: {} };
  for (const q of questions) {
    const s = score.subj[q.subject] || (score.subj[q.subject] = [0, 0]); s[1]++;
    if (chosen(att, q.id) === q.answer) { s[0]++; score.c++; }
  }
  return { ...att, finished: Math.min(now, deadline(att)), auto: now >= deadline(att), score };
}
export function pick(att, questions, filter) {
  if (filter === 'wrong') return questions.filter((q) => chosen(att, q.id) !== q.answer);
  if (filter === 'flagged') return questions.filter((q) => flagged(att, q.id));
  return questions;
}
export const bankName = (att) => `Kompre set ${att.set}`;
// The log entry of a finished set: same form as a score typed in by hand.
export function record(log, att) {
  const sets = Array.isArray(log.sets) ? log.sets : []; const bank = bankName(att);
  return {
    kset: att, done: { ...(log.done || {}), kset: true },
    sets: sets.some((s) => s.bank === bank) ? sets : [...sets, { kind: 'set', q: att.score.q, c: att.score.c, subj: '', bank }],
  };
}

// ----- two devices -----
const newest = (x = {}, y = {}) => {
  const out = { ...x };
  for (const [id, v] of Object.entries(y)) if (!out[id] || v[1] > out[id][1]) out[id] = v;
  return out;
};
export function mergeAttempts(x, y) {
  if (!x || !y) return x || y;
  if (x.finished && y.finished) return y.finished < x.finished ? y : x;
  if (x.finished || y.finished) return x.finished ? x : y;
  return { ...x, started: Math.min(x.started, y.started), a: newest(x.a, y.a), f: newest(x.f, y.f) };
}
// The planner keeps the newest copy of a day as a whole. An attempt is too valuable for that: it is put together from both.
export function mergeDay(winner, other) {
  const att = mergeAttempts(winner.kset, other && other.kset);
  if (!att || att === winner.kset) return winner;
  // The winning copy did not know the set was finished yet: add the score and the tick as well.
  return { ...winner, ...(att.finished && !(winner.kset && winner.kset.finished) ? record(winner, att) : { kset: att }) };
}
// Equal content; the database returns keys in its own order.
export function same(x, y) {
  if (x === y) return true;
  if (!x || !y || typeof x !== 'object' || typeof y !== 'object') return false;
  const k = Object.keys(x);
  return Array.isArray(x) === Array.isArray(y) && k.length === Object.keys(y).length && k.every((i) => i in y && same(x[i], y[i]));
}

// ----- redo round: untimed, the key is shown after each answer, nothing of it goes into the score -----
export const newRedo = (questions) => ({ ids: questions.map((q) => q.id), a: {} });
export const redoAnswer = (redo, id, option) => (id in redo.a ? redo : { ...redo, a: { ...redo.a, [id]: option } });
export function redoResult(redo, questions) {
  const key = Object.fromEntries(questions.map((q) => [q.id, q.answer])); const ids = redo.ids.filter((id) => id in redo.a);
  const wrong = ids.filter((id) => redo.a[id] !== key[id]);
  return { total: redo.ids.length, answered: ids.length, right: ids.length - wrong.length, wrong };
}
