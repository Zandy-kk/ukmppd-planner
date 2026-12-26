// Plan version 3 (26 Dec 2026): every subject comes back after its lecture, one mapping TO before the review week.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPlan, touchedDays, SUBJECTS } from '../js/schedule.js';

const on = (plan, date) => plan.find((d) => d.date === date);
const DRILLS = { '2027-01-09': ['PULM', 'SURG'], '2027-01-16': ['ENT', 'OPH'], '2027-01-21': ['NEPH', 'PED'], '2027-01-30': ['RHEUM', 'PSY'], '2027-02-06': ['FOR', 'PH'] };

test('the five new drill days have the agreed subjects', () => {
  const plan = buildPlan();
  for (const [date, subjects] of Object.entries(DRILLS)) {
    assert.equal(on(plan, date).type, 'drill', date);
    assert.deepEqual(on(plan, date).subjects, subjects, date);
  }
});

test('Sat 2 Jan is the first TO, the rest of the review week stays as it was', () => {
  const plan = buildPlan();
  assert.equal(plan.find((d) => d.type === 'to').date, '2027-01-02');
  assert.deepEqual(['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07'].map((d) => on(plan, d).subjects), [['HEMA', 'INF'], ['ENDO', 'NEPH'], ['DERM', 'NEURO'], ['OBGYN', 'PED']]);
  assert.equal(on(plan, '2027-01-03').type, 'light');
});

test('every subject has a question set of its own after 1 January', () => {
  const plan = buildPlan().filter((d) => d.date > '2027-01-01');
  for (const s of SUBJECTS) assert.ok(plan.some((d) => d.steps.some((x) => x.key === `q:${s.id}` || (d.type === 'taper' && x.subj === s.id))), s.id);
});

test('lecture days from 28 Dec ask for 40–50 questions, the week before keeps 60–80', () => {
  const plan = buildPlan();
  for (const d of ['2026-12-28', '2026-12-31', '2027-01-01']) assert.deepEqual(on(plan, d).targets.q, [40, 50], d);
  assert.deepEqual(on(plan, '2026-12-24').targets.q, [60, 80]);
});

test('days changed before the update keep the old plan', () => {
  const st = { planVersion: 2, modes: { '2027-01-09': { mode: 'light' } }, overrides: { '2027-01-16': { type: 'drill', s1: 'CARD', s2: 'GI' }, '2027-01-30': { qFactor: 0.6 } }, swaps: [{ a: '2027-01-02', b: '2027-01-05' }] };
  assert.deepEqual(touchedDays(st).sort(), ['2027-01-02', '2027-01-09', '2027-01-16']);
  const plan = buildPlan(st);
  assert.deepEqual(on(plan, '2027-01-02').subjects, ['ENDO', 'NEPH']);
  assert.deepEqual(on(plan, '2027-01-05').subjects, ['CARD', 'GI']);
  assert.deepEqual(on(plan, '2027-01-16').subjects, ['CARD', 'GI']);
  assert.deepEqual(on(plan, '2027-01-30').subjects, ['RHEUM', 'PSY']); // only its question target was changed
});

test('a change made after the update starts from the new plan', () => {
  const st = { planVersion: 3, keepDays: [], swaps: [{ a: '2027-01-09', b: '2027-01-16' }] };
  assert.deepEqual(on(buildPlan(st), '2027-01-09').subjects, ['ENT', 'OPH']);
  const back = buildPlan({ planVersion: 3, keepDays: [], overrides: { '2027-01-09': { type: 'to' } } });
  assert.equal(on(back, '2027-01-09').type, 'to');
});
