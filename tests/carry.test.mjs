// Carried-over work: older question sets can become one mixed set, a missed lecture always comes first.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPlan, materialize } from '../js/schedule.js';
import { carryOver, combineSets } from '../js/stats.js';

const plan = buildPlan(); const today = '2026-12-26';
const all = (date, except = []) => ({ done: Object.fromEntries(plan.find((d) => d.date === date).steps.filter((s) => !except.includes(s.key)).map((s) => [s.key, true])) });
const from12Dec = () => {
  const logs = Object.fromEntries(plan.filter((d) => d.date < today).map((d) => [d.date, all(d.date)]));
  logs['2026-12-12'] = all('2026-12-12', ['q:DERM', 'q:GI', 'q:NEPH']);
  logs['2026-12-13'] = all('2026-12-13', ['mix']);
  logs['2026-12-19'] = all('2026-12-19', ['q:NEURO', 'q:OBGYN', 'q:PED']);
  logs['2026-12-25'] = all('2026-12-25', ['lec']);
  return logs;
};
const apply = (logs, patches) => { const out = { ...logs }; for (const [d, p] of Object.entries(patches)) out[d] = { ...(out[d] || {}), ...p }; return out; };

test('a missed lecture is listed before older question sets', () => {
  assert.equal(carryOver(plan, from12Dec(), today, materialize)[0].title, 'Rewatch lecture · ENT');
});

test('seven old sets become one mixed set of 60 questions, the lecture stays', () => {
  const logs = apply(from12Dec(), combineSets(plan, from12Dec(), today, materialize));
  const items = carryOver(plan, logs, today, materialize);
  assert.deepEqual(items.map((i) => i.kind), ['lecture', 'combo']);
  assert.equal(items[1].q, 60); assert.equal(items[1].hours, 1); assert.equal(items[1].count, 7);
  assert.deepEqual(items[1].subjects, ['DERM', 'GI', 'NEPH', 'NEURO', 'OBGYN', 'PED']);
});

test('the mixed set stays listed on later days until it is done', () => {
  const logs = apply(from12Dec(), combineSets(plan, from12Dec(), today, materialize));
  assert.ok(carryOver(plan, logs, '2026-12-28', materialize).some((i) => i.kind === 'combo'));
  logs[today] = { ...logs[today], done: { combo: true } };
  assert.ok(!carryOver(plan, logs, '2026-12-28', materialize).some((i) => i.kind === 'combo'));
});

test('undo brings every old set back and touches nothing you dropped yourself', () => {
  const logs = from12Dec(); logs['2026-12-12'].dropped = { 'q:GI': true };
  const before = carryOver(plan, logs, today, materialize);
  const joined = apply(logs, combineSets(plan, logs, today, materialize));
  const undone = apply(joined, combineSets.undo(joined, today));
  assert.deepEqual(carryOver(plan, undone, today, materialize), before);
});

test('one old set is left as it is', () => {
  const logs = Object.fromEntries(plan.filter((d) => d.date < today).map((d) => [d.date, all(d.date)]));
  logs['2026-12-19'] = all('2026-12-19', ['q:PED']);
  assert.equal(combineSets(plan, logs, today, materialize), null);
});

test('combining again on the same day adds to the set that is still open', () => {
  const logs = from12Dec(); const later = logs['2026-12-19']; logs['2026-12-19'] = all('2026-12-19');
  const once = apply(logs, combineSets(plan, logs, today, materialize));
  once['2026-12-19'] = later;
  const twice = apply(once, combineSets(plan, once, today, materialize));
  assert.equal(carryOver(plan, twice, today, materialize).find((i) => i.kind === 'combo').count, 7);
});
