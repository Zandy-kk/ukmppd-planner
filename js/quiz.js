// Rules of the practice window: time, answers, score, and what happens when two devices worked on the same set.
// Pure functions, no screen and no storage. An attempt is saved in the log of the set's day (day.kset):
// { set, minutes, started, a: { questionId: [option, when] }, f: { questionId: [0|1, when] }, finished, auto, score,
//   p: { pausedAt: resumedAt, or 0 while it is still paused } }   p is missing when there never was a pause.

const MIN = 60000;
const isNum = (v) => Number.isInteger(v);

export function checkSet(set) {
  const qs = set && set.questions;
  const ok = qs && Array.isArray(qs) && qs.length && set.minutes > 0
    && qs.every((q) => q.id && q.stem && Array.isArray(q.options) && q.options.length > 1 && isNum(q.answer) && q.options[q.answer] !== undefined)
    && new Set(qs.map((q) => q.id)).size === qs.length;
  if (!ok) throw new Error('This set is incomplete.');
  return set;
}

// Why the strongest wrong option is wrong. Anything that does not point at a wrong option is left out.
export function trap(q) {
  const { option, text } = q.trap || {};
  return isNum(option) && option !== q.answer && q.options[option] !== undefined && typeof text === 'string' && text.trim() ? { option, text } : null;
}

// ----- pauses -----
const marks = (att) => Object.entries(att.p || {}).flatMap(([from, to]) => [Number(from), to]);
const stamps = (att) => [...Object.values(att.a), ...Object.values(att.f)].map((v) => v[1]);
// Pauses in order, overlapping ones (from two devices) joined, so no minute is given back twice.
function spans(att) {
  const out = [];
  for (const [from, to] of Object.entries(att.p || {}).map(([k, v]) => [Number(k), v || Infinity]).sort((x, y) => x[0] - y[0])) {
    const last = out[out.length - 1];
    if (last && from <= last[1]) last[1] = Math.max(last[1], to); else out.push([from, to]);
  }
  return out;
}
const rested = (att, until) => spans(att).reduce((sum, [from, to]) => sum + Math.max(0, Math.min(to, until) - from), 0);
export const paused = (att) => !att.finished && Object.values(att.p || {}).includes(0);
// Later than everything already in the attempt, so a clock that is a little off cannot put a pause before older work.
export const pause = (att, now) => (open(att, now) ? { ...att, p: { ...att.p, [Math.max(now, ...[...marks(att), ...stamps(att)].map((t) => t + 1))]: 0 } } : att);
export function resume(att, now) {
  if (!paused(att)) return att;
  const at = Math.max(now, ...marks(att));
  return { ...att, p: Object.fromEntries(Object.entries(att.p).map(([from, to]) => [from, to || at])) };
}
export function pauses(att) {
  const real = spans(att).filter(([from, to]) => to > from);
  return { times: real.length, ms: real.reduce((sum, [from, to]) => sum + to - from, 0) };
}

// ----- time: counted by the clock from the start, without the pauses; a reload or a locked phone changes nothing -----
export const newAttempt = ({ set, minutes }, now) => ({ set, minutes, started: now, a: {}, f: {} });
export function timeLeft(att, now) {
  const t = stamp(att, now);
  return Math.max(0, Math.min(att.minutes * MIN, att.started + att.minutes * MIN + rested(att, t) - t));
}
export const endsAt = (att) => att.started + att.minutes * MIN + rested(att, Infinity); // of a running attempt
export const timeUsed = (att) => att.finished - att.started - rested(att, att.finished);
export function clock(ms) {
  const s = Math.ceil(ms / 1000), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), p = (n) => String(n).padStart(2, '0');
  return h ? `${h}:${p(m)}:${p(s % 60)}` : `${m}:${p(s % 60)}`;
}

// ----- answers and flags -----
export const chosen = (att, id) => (att.a[id] ? att.a[id][0] : null);
export const flagged = (att, id) => !!(att.f[id] && att.f[id][0]);
const open = (att, now) => !att.finished && !paused(att) && timeLeft(att, now) > 0;
const stamp = (att, now) => Math.max(now, ...marks(att)); // never inside a pause
export const answer = (att, id, option, now) => (open(att, now) ? { ...att, a: { ...att.a, [id]: [option, stamp(att, now)] } } : att);
export const flag = (att, id, now) => (open(att, now) ? { ...att, f: { ...att.f, [id]: [flagged(att, id) ? 0 : 1, stamp(att, now)] } } : att);
export const unanswered = (att, questions) => questions.filter((q) => chosen(att, q.id) === null);

// ----- result -----
export function finish(att, questions, now) {
  if (att.finished || paused(att)) return att;
  const score = { q: questions.length, c: 0, subj: {} };
  for (const q of questions) {
    const s = score.subj[q.subject] || (score.subj[q.subject] = [0, 0]); s[1]++;
    if (chosen(att, q.id) === q.answer) { s[0]++; score.c++; }
  }
  const end = endsAt(att);
  return { ...att, finished: Math.min(now, end), auto: now >= end, score };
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
// All pauses of both copies. A pause ends at the first sign of work after it, on either device: an answer, a flag or a
// resume. So a device that did not know of the pause and worked on gives no extra time, and one that lay idle costs none.
function mergePauses(x, y) {
  const signs = [...stamps(x), ...stamps(y), ...[x, y].flatMap((att) => Object.values(att.p || {}).filter(Boolean))];
  const out = {};
  for (const from of new Set([...Object.keys(x.p || {}), ...Object.keys(y.p || {})])) {
    const ends = [x, y].map((att) => att.p && att.p[from]).filter(Boolean).concat(signs.filter((t) => t > Number(from)));
    out[from] = ends.length ? ends.reduce((m, t) => Math.min(m, t)) : 0;
  }
  return out;
}
// A copy that ran out by itself, unused since a pause it did not know of: the set was not over.
function ranOutUnseen(att, all) {
  const unknown = Object.keys(all.p || {}).filter((from) => !(att.p && from in att.p)).map(Number);
  return att.auto && unknown.length > 0 && !stamps(att).some((t) => t > Math.min(...unknown)) && timeLeft(all, att.finished) > 0;
}
// The first end counts. At the same moment: more answers, then the newest answer, then anything both devices see alike.
function firstEnd(x, y) {
  const order = [[x.finished, y.finished], [stamps(y).length, stamps(x).length], [Math.max(0, ...stamps(y)), Math.max(0, ...stamps(x))]].find(([m, n]) => m !== n);
  return (order ? order[0] < order[1] : JSON.stringify(Object.entries(x.a).sort()) <= JSON.stringify(Object.entries(y.a).sort())) ? x : y;
}
export function mergeAttempts(x, y) {
  if (!x || !y) return x || y;
  const { finished, auto, score, p, ...base } = x; const rests = mergePauses(x, y);
  const all = { ...base, started: Math.min(x.started, y.started), a: newest(x.a, y.a), f: newest(x.f, y.f), ...(Object.keys(rests).length ? { p: rests } : {}) };
  const ends = [x, y].filter((att) => att.finished && !ranOutUnseen(att, all));
  return ends.length ? ends.reduce(firstEnd) : all;
}
// The planner keeps the newest copy of a day as a whole. An attempt is too valuable for that: it is put together from both.
export function mergeDay(winner, other) {
  const att = mergeAttempts(winner.kset, other && other.kset);
  if (!att || att === winner.kset) return winner;
  const had = winner.kset && winner.kset.finished;
  // The winning copy did not know the set was finished yet: add the score and the tick as well.
  if (att.finished && !had) return { ...winner, ...record(winner, att) };
  if (!had) return { ...winner, kset: att };
  // It had another result: correct its score, or take score and tick back when the set is not over after all.
  const bank = bankName(att), sets = Array.isArray(winner.sets) ? winner.sets : [];
  if (att.finished) return { ...winner, kset: att, sets: sets.map((s) => (s.bank === bank ? { ...s, q: att.score.q, c: att.score.c } : s)) };
  const { kset, ...done } = winner.done || {};
  return { ...winner, kset: att, sets: sets.filter((s) => s.bank !== bank), done };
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
