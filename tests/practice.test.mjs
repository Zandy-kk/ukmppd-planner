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

// ----- pausing -----
const at = (m) => T0 + m * MIN;
const DAY = 24 * 60;

test('pause: the clock stands still, also for days and after a reload, and goes on with exactly the time that was left', () => {
  let a = Q.pause(start(), at(30));
  assert.equal(Q.paused(a), true);
  assert.equal(Q.timeLeft(a, at(30)), 90 * MIN);
  a = JSON.parse(JSON.stringify(a));
  assert.equal(Q.timeLeft(a, at(5 * DAY)), 90 * MIN);
  a = Q.resume(a, at(5 * DAY));
  assert.equal(Q.paused(a), false);
  assert.equal(Q.timeLeft(a, at(5 * DAY)), 90 * MIN);
  assert.equal(Q.timeLeft(a, at(5 * DAY + 20)), 70 * MIN);
  assert.equal(Q.endsAt(a), at(5 * DAY + 90));
});

test('a paused set does not finish, and nothing in it changes', () => {
  const a = Q.pause(Q.answer(start(), 'X1', 0, at(1)), at(30));
  assert.equal(Q.finish(a, qs, at(5 * DAY)), a);
  assert.equal(Q.answer(a, 'X1', 2, at(31)), a);
  assert.equal(Q.flag(a, 'X1', at(31)), a);
  assert.equal(Q.pause(a, at(40)), a, 'pausing twice changes nothing');
});

test('pausing only works while time runs; resuming only when paused', () => {
  const a = start(), done = Q.finish(a, qs, at(5));
  assert.equal(Q.pause(a, at(120)), a);
  assert.equal(Q.pause(done, at(6)), done);
  assert.equal(Q.resume(a, at(6)), a);
  assert.equal(Q.resume(done, at(6)), done);
});

test('the result counts working time only and knows the pauses', () => {
  let a = Q.resume(Q.pause(start(), at(30)), at(50));
  a = Q.resume(Q.pause(a, at(60)), at(75));
  const early = Q.finish(a, qs, at(85));
  assert.equal(Q.timeUsed(early), 50 * MIN);
  assert.equal(early.auto, false);
  assert.deepEqual(Q.pauses(early), { times: 2, ms: 35 * MIN });
  const late = Q.finish(a, qs, at(3 * DAY)); // closed without a pause: ends when the working time is used up
  assert.equal(late.finished, at(155));
  assert.equal(late.auto, true);
  assert.equal(Q.timeUsed(late), 120 * MIN);
});

test('an attempt without pause data works as before', () => {
  const a = start();
  assert.ok(!('p' in a));
  assert.equal(Q.paused(a), false);
  assert.equal(Q.endsAt(a), at(120));
  assert.deepEqual(Q.pauses(Q.finish(a, qs, at(9))), { times: 0, ms: 0 });
  assert.ok(!('p' in Q.mergeAttempts(a, Q.answer(a, 'X1', 0, at(1)))));
});

// Both orders must give the same, and merging again must change nothing.
const both = (x, y) => {
  const m = Q.mergeAttempts(x, y), n = Q.mergeAttempts(y, x);
  assert.ok(Q.same(m, n), 'the order does not matter');
  for (const again of [Q.mergeAttempts(m, x), Q.mergeAttempts(y, m), Q.mergeAttempts(m, m)]) assert.ok(Q.same(again, m), 'merging again changes nothing');
  return m;
};
const ids = (a) => ['X1', 'X2', 'X3', 'X4'].map((id) => Q.chosen(a, id));

test('two devices: a pause reaches the other copy, and a resume too; no answer is lost', () => {
  const base = Q.answer(start(), 'X1', 0, at(10));
  const other = Q.answer(base, 'X2', 1, at(20));
  const stopped = Q.pause(base, at(30));
  const m = both(stopped, other);
  assert.equal(Q.paused(m), true);
  assert.equal(Q.timeLeft(m, at(DAY)), 90 * MIN);
  assert.deepEqual(ids(m), [0, 1, null, null]);
  const on = Q.answer(Q.resume(m, at(DAY)), 'X3', 2, at(DAY + 5));
  const r = both(stopped, on);
  assert.equal(Q.paused(r), false);
  assert.equal(Q.timeLeft(r, at(DAY + 10)), 80 * MIN);
  assert.deepEqual(ids(r), [0, 1, 2, null]);
});

test('two devices: work elsewhere ends a pause the other device did not know of, so it gives no extra time', () => {
  const stopped = Q.pause(start(), at(30));
  let worked = Q.answer(start(), 'X1', 0, at(31));
  worked = Q.flag(Q.answer(worked, 'X2', 1, at(40)), 'X3', at(50));
  const m = both(stopped, worked);
  assert.equal(Q.paused(m), false);
  assert.equal(Q.timeLeft(m, at(60)), 61 * MIN);
  // Also when the pause was ended later on the first device.
  assert.equal(Q.timeLeft(both(Q.resume(stopped, at(55)), worked), at(60)), 61 * MIN);
});

test('two devices: both resumed the same pause, the first resume counts; pauses at the same time count once', () => {
  const stopped = Q.pause(start(), at(30));
  assert.equal(Q.timeLeft(both(Q.resume(stopped, at(60)), Q.resume(stopped, at(80))), at(90)), 60 * MIN);
  const x = Q.resume(Q.pause(start(), at(30)), at(60)), y = Q.resume(Q.pause(start(), at(40)), at(60));
  assert.equal(Q.timeLeft(both(x, y), at(60)), 90 * MIN);
});

test('two devices: the last act decides, a resume ends an older pause and a newer pause stays', () => {
  const resumed = Q.resume(Q.pause(start(), at(30)), at(60));
  assert.equal(Q.paused(both(resumed, Q.pause(start(), at(50)))), false);
  const m = both(resumed, Q.pause(start(), at(70)));
  assert.equal(Q.paused(m), true);
  assert.equal(Q.timeLeft(m, at(DAY)), 80 * MIN);
});

test('a copy that ran out unattended does not end a set that was paused elsewhere', () => {
  const base = Q.answer(start(), 'X1', 0, at(10));
  const ranOut = Q.finish(base, qs, at(DAY));
  assert.equal(ranOut.auto, true);
  const stopped = Q.pause(base, at(30));
  const m = both(stopped, ranOut);
  assert.ok(!m.finished && !m.score && !('auto' in m));
  assert.equal(Q.timeLeft(m, at(2 * DAY)), 90 * MIN);
  // Resumed in the meantime, and finished with the time that was given back.
  const on = Q.resume(stopped, at(100));
  assert.ok(!both(on, ranOut).finished);
  const done = Q.finish(Q.answer(on, 'X2', 1, at(150)), qs, at(160));
  assert.deepEqual(both(done, ranOut), done);
});

test('a finish by hand, or after working on to the end, stays although the other copy was paused', () => {
  const stopped = Q.pause(start(), at(30));
  const byHand = Q.finish(Q.answer(start(), 'X1', 0, at(20)), qs, at(40));
  assert.deepEqual(both(stopped, byHand), byHand);
  const toTheEnd = Q.finish(Q.answer(Q.answer(start(), 'X1', 0, at(33)), 'X2', 1, at(118)), qs, at(121));
  assert.deepEqual(both(stopped, toTheEnd), toTheEnd);
});

test('syncing a day: when a mistaken end is taken back, its score and tick go too, and nothing else', () => {
  const other = { kind: 'set', q: 20, c: 10, subj: '', bank: 'Other' };
  const log = { energy: 3, sets: [other], done: { anki: true }, kset: start() };
  const ranOut = { ...log, ...Q.record(log, Q.finish(start(), qs, at(DAY))) };
  const stopped = { done: {}, kset: Q.pause(start(), at(30)) };
  const m = Q.mergeDay(ranOut, stopped);
  assert.equal(Q.paused(m.kset), true);
  assert.deepEqual([m.sets, m.done, m.energy], [[other], { anki: true }, 3]);
  // The real result replaces the score of the mistaken one.
  const real = Q.finish(Q.answer(Q.resume(stopped.kset, at(60)), 'X1', 0, at(70)), qs, at(80));
  const f = Q.mergeDay(ranOut, { ...stopped, ...Q.record(stopped, real) });
  assert.deepEqual(f.sets, [other, { kind: 'set', q: 4, c: 1, subj: '', bank: 'Kompre set 1' }]);
  assert.deepEqual(f.done, { anki: true, kset: true });
});

test('two devices that both ran out at the same time agree on one result: the one with more answers', () => {
  const few = Q.finish(Q.answer(start(), 'X1', 0, at(50)), qs, at(130));
  const more = Q.finish(Q.answer(Q.answer(start(), 'X1', 1, at(20)), 'X2', 1, at(30)), qs, at(140));
  assert.deepEqual(both(few, more), more);
});

test('a pause from a device whose clock is ahead shows the same time left here', () => {
  const a = Q.pause(start(), at(30));
  assert.equal(Q.timeLeft(a, at(28)), 90 * MIN);
  assert.equal(Q.timeLeft(Q.resume(a, at(28)), at(28)), 90 * MIN);
});

test('why not: the strongest wrong option, only when it really points at a wrong option', () => {
  const q = { ...qs[0], trap: { option: 1, text: 'Karena b hanya mirip.' } };
  assert.deepEqual(Q.trap(q), { option: 1, text: 'Karena b hanya mirip.' });
  assert.equal(Q.trap(qs[0]), null, 'no field');
  const t = 'x';
  for (const bad of [null, 'text', [], {}, { text: t }, { option: 0, text: t }, { option: 3, text: t }, { option: -1, text: t }, { option: '1', text: t }, { option: 1.5, text: t }, { option: 1 }, { option: 1, text: '  ' }, { option: 1, text: 5 }]) {
    assert.equal(Q.trap({ ...qs[0], trap: bad }), null, JSON.stringify(bad));
    assert.ok(Q.checkSet({ set: 1, minutes: 120, questions: [{ ...qs[0], stem: 's', trap: bad }] }), 'the set still opens');
  }
});
