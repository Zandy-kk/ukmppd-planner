// The practice window: timer, scoring, resuming on another device. All questions here are invented.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as Q from '../js/quiz.js';

const MIN = 60000, T0 = Date.UTC(2027, 0, 3, 1, 0, 0);
const qs = [
  { n: 1, id: 'X1', subject: 'Mata', options: ['a', 'b', 'c'], answer: 0 },
  { n: 2, id: 'X2', subject: 'Mata', options: ['a', 'b', 'c'], answer: 1 },
  { n: 3, id: 'X3', subject: 'Paru', options: ['a', 'b', 'c'], answer: 2 },
  { n: 4, id: 'X4', subject: 'Paru', options: ['a', 'b', 'c'], answer: 0 },
];
const start = () => Q.newAttempt({ set: 1, minutes: 120 }, T0);

test('the countdown follows the clock: nothing stops it, and it never goes below zero', () => {
  const a = start();
  assert.equal(Q.timeLeft(a, T0), 120 * MIN);
  assert.equal(Q.timeLeft(JSON.parse(JSON.stringify(a)), T0 + 50 * MIN), 70 * MIN); // reloaded in between
  assert.equal(Q.timeLeft(a, T0 + 500 * MIN), 0);
  assert.equal(Q.clock(120 * MIN), '2:00:00');
  assert.equal(Q.clock(9 * MIN + 5000), '9:05');
  assert.equal(Q.clock(0), '0:00');
});

test('answers can be changed while time runs, and not after time is up or after finishing', () => {
  let a = Q.answer(start(), 'X1', 2, T0 + MIN);
  a = Q.answer(a, 'X1', 0, T0 + 2 * MIN);
  assert.equal(Q.chosen(a, 'X1'), 0);
  assert.equal(Q.chosen(Q.answer(a, 'X1', 1, T0 + 120 * MIN), 'X1'), 0);
  const done = Q.finish(a, qs, T0 + 3 * MIN);
  assert.equal(Q.chosen(Q.answer(done, 'X1', 1, T0 + 4 * MIN), 'X1'), 0);
});

test('a flag can be set and taken off', () => {
  let a = Q.flag(start(), 'X2', T0 + 1);
  assert.equal(Q.flagged(a, 'X2'), true);
  a = Q.flag(a, 'X2', T0 + 2);
  assert.equal(Q.flagged(a, 'X2'), false);
});

test('finishing early: score, time used, score per subject; unanswered counts as not right', () => {
  let a = Q.answer(start(), 'X1', 0, T0 + 1);
  a = Q.answer(a, 'X2', 0, T0 + 2); a = Q.answer(a, 'X3', 2, T0 + 3);
  assert.deepEqual(Q.unanswered(a, qs).map((q) => q.n), [4]);
  const d = Q.finish(a, qs, T0 + 45 * MIN);
  assert.deepEqual(d.score, { q: 4, c: 2, subj: { Mata: [1, 2], Paru: [1, 2] } });
  assert.equal(Q.timeUsed(d), 45 * MIN);
  assert.equal(d.auto, false);
  assert.deepEqual(Q.finish(d, qs, T0 + 60 * MIN), d, 'the first result stays');
});

test('time up while the page was closed: the set ends at 120 minutes, not when it is opened again', () => {
  const d = Q.finish(Q.answer(start(), 'X1', 0, T0 + MIN), qs, T0 + 300 * MIN);
  assert.equal(Q.timeUsed(d), 120 * MIN);
  assert.equal(d.auto, true);
  assert.equal(d.score.c, 1);
});

test('review filters: wrong (not answered included), flagged, all', () => {
  let a = Q.answer(start(), 'X1', 0, T0 + 1); a = Q.answer(a, 'X2', 0, T0 + 2); a = Q.flag(a, 'X1', T0 + 3);
  const n = (f) => Q.pick(a, qs, f).map((q) => q.n);
  assert.deepEqual(n('wrong'), [2, 3, 4]);
  assert.deepEqual(n('flagged'), [1]);
  assert.deepEqual(n('all'), [1, 2, 3, 4]);
});

test('two devices: the newest answer per question wins and none is lost', () => {
  const base = Q.answer(start(), 'X1', 0, T0 + 1);
  const phone = Q.answer(Q.answer(base, 'X2', 1, T0 + 5), 'X1', 2, T0 + 6);
  const laptop = Q.flag(Q.answer(base, 'X3', 2, T0 + 4), 'X3', T0 + 7);
  for (const m of [Q.mergeAttempts(phone, laptop), Q.mergeAttempts(laptop, phone)]) {
    assert.deepEqual(['X1', 'X2', 'X3', 'X4'].map((id) => Q.chosen(m, id)), [2, 1, 2, null]);
    assert.equal(Q.flagged(m, 'X3'), true);
  }
});

test('two devices: the earliest start counts, and a finished set is not opened again', () => {
  const late = Q.newAttempt({ set: 1, minutes: 120 }, T0 + 10 * MIN);
  assert.equal(Q.mergeAttempts(late, start()).started, T0);
  const open = Q.answer(start(), 'X2', 1, T0 + 9);
  const done = Q.finish(Q.answer(start(), 'X1', 0, T0 + 1), qs, T0 + MIN);
  assert.deepEqual(Q.mergeAttempts(open, done), done);
  assert.deepEqual(Q.mergeAttempts(done, open), done);
  const second = Q.finish(open, qs, T0 + 5 * MIN);
  assert.deepEqual(Q.mergeAttempts(second, done), done);
  assert.deepEqual(Q.mergeAttempts(null, open), open);
});

test('a finished set is logged like a practice set and ticks its step, once', () => {
  const d = Q.finish(Q.answer(start(), 'X1', 0, T0 + 1), qs, T0 + MIN);
  const log = { energy: 4, sets: [{ kind: 'set', q: 20, c: 10, subj: '', bank: 'Other' }], done: { anki: true } };
  const once = { ...log, ...Q.record(log, d) };
  assert.deepEqual(once.sets, [log.sets[0], { kind: 'set', q: 4, c: 1, subj: '', bank: 'Kompre set 1' }]);
  assert.deepEqual(once.done, { anki: true, kset: true });
  assert.equal(once.energy, 4);
  assert.deepEqual({ ...once, ...Q.record(once, d) }, once);
});

test('syncing a day: an older copy of the day cannot wipe answers or the result', () => {
  const mine = { kset: Q.answer(start(), 'X1', 0, T0 + 9), done: {} };
  const theirs = { kset: start(), done: { anki: true }, energy: 3 };
  const m = Q.mergeDay(theirs, mine);
  assert.equal(Q.chosen(m.kset, 'X1'), 0);
  assert.equal(m.energy, 3);
  const fin = Q.finish(mine.kset, qs, T0 + MIN);
  const f = Q.mergeDay(theirs, { ...mine, ...Q.record(mine, fin) });
  assert.equal(f.sets.length, 1);
  assert.deepEqual(f.done, { anki: true, kset: true });
});

test('syncing a day: a score removed by hand does not come back, and other days are left alone', () => {
  const fin = Q.finish(start(), qs, T0 + MIN);
  const full = Q.record({}, fin);
  assert.deepEqual(Q.mergeDay({ ...full, sets: [] }, full).sets, []);
  const day = { done: { lec: true } };
  assert.equal(Q.mergeDay(day, { done: {} }), day);
  assert.equal(Q.mergeDay(day, undefined), day);
});

test('the same content in another key order counts as the same', () => {
  assert.ok(Q.same({ a: 1, b: { c: [1, 2], d: null } }, { b: { d: null, c: [1, 2] }, a: 1 }));
  assert.ok(!Q.same({ a: 1 }, { a: 2 }));
});

test('redo round: only the wrong ones, answers stay until the round ends, the first score is untouched', () => {
  const d = Q.finish(Q.answer(start(), 'X1', 0, T0 + 1), qs, T0 + MIN);
  let r = Q.newRedo(Q.pick(d, qs, 'wrong'));
  assert.deepEqual(r.ids, ['X2', 'X3', 'X4']);
  r = Q.redoAnswer(r, 'X2', 1); r = Q.redoAnswer(r, 'X3', 0); r = Q.redoAnswer(r, 'X3', 2);
  assert.equal(r.a.X3, 0, 'the first choice counts, because the key is shown after it');
  assert.deepEqual(Q.redoResult(r, qs), { total: 3, answered: 2, right: 1, wrong: ['X3'] });
  assert.equal(d.score.c, 1);
});

test('a set is checked before it is used', () => {
  const ok = { set: 1, minutes: 120, questions: qs.map((q) => ({ ...q, stem: 's' })) };
  assert.equal(Q.checkSet(ok), ok);
  for (const bad of [null, {}, { ...ok, questions: [] }, { ...ok, minutes: 0 }, { ...ok, questions: [{ ...ok.questions[0], answer: 7 }] }, { ...ok, questions: [ok.questions[0], ok.questions[0]] }]) assert.throws(() => Q.checkSet(bad));
});
