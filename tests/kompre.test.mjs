// Plan version 4 (28 Dec 2026): Kompre UB on 6 Jan with three practice days before it, and error review only for TOs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPlan, touchedDays, materialize, events, priorityGaps, swapOptions, SUBJECTS } from '../js/schedule.js';
import { carryOver } from '../js/stats.js';

const on = (plan, date) => plan.find((d) => d.date === date);
const keys = (d) => d.steps.map((s) => s.key);

test('three Kompre practice days, then the exam', () => {
  const plan = buildPlan();
  assert.deepEqual(['2027-01-03', '2027-01-04', '2027-01-05', '2027-01-06'].map((d) => on(plan, d).type), ['kompre', 'kompre', 'kompre', 'kompreexam']);
  assert.equal(events().find((e) => e.id === 'kompre').date, '2027-01-06');
});

test('the Priority reviews that made room come back on 8 and 11 January, 15 TOs stay', () => {
  const plan = buildPlan();
  assert.deepEqual(['2027-01-07', '2027-01-08', '2027-01-11'].map((d) => [on(plan, d).type, ...on(plan, d).subjects]), [['review', 'OBGYN', 'PED'], ['review', 'HEMA', 'ENDO'], ['review', 'DERM', 'NEURO']]);
  assert.equal(plan.filter((d) => d.type === 'to').length, 15);
  assert.deepEqual(priorityGaps(plan), []);
});

test('every subject still has a question set after the Kompre', () => {
  const plan = buildPlan().filter((d) => d.date > '2027-01-06');
  for (const s of SUBJECTS) assert.ok(plan.some((d) => d.steps.some((x) => x.subj === s.id && x.kind === 'practice')), s.id);
});

test('Kompre days cannot be swapped or changed, also not by an older change', () => {
  const st = { planVersion: 3, keepDays: [], swaps: [{ a: '2027-01-04', b: '2027-01-07' }], modes: { '2027-01-05': { mode: 'light' }, '2027-01-02': { mode: 'light' } } };
  const plan = buildPlan(st);
  assert.equal(on(plan, '2027-01-04').type, 'kompre');
  assert.equal(on(plan, '2027-01-05').type, 'kompre');
  assert.deepEqual(on(plan, '2027-01-07').subjects, ['OBGYN', 'PED']);
  assert.equal(on(plan, '2027-01-02').displacedTo, '2027-01-10');
  assert.ok(!swapOptions(plan, '2027-01-07').some((d) => d.type !== 'review'));
});

test('8 or 11 January changed before the update stay as they were', () => {
  const st = { planVersion: 3, keepDays: ['2027-01-16'], overrides: { '2027-01-08': { type: 'drill', s1: 'CARD', s2: 'GI' }, '2027-01-09': { type: 'to' } } };
  assert.deepEqual(touchedDays(st), ['2027-01-08']); // 9 Jan was changed on top of version 3
  const plan = buildPlan(st);
  assert.deepEqual(on(plan, '2027-01-08').subjects, ['CARD', 'GI']);
  assert.equal(on(plan, '2027-01-16').type, 'to');
  assert.deepEqual(touchedDays({ ...st, planVersion: 4 }), []);
});

test('review + error log is only a step for TOs, from the first day to the last', () => {
  const withReview = (plan) => plan.filter((d) => d.steps.some((s) => /error log|error-log|review/i.test(s.title) && s.kind !== 'practice')).map((d) => d.type + (d.afterOfficial ? ' after official TO' : ''));
  assert.deepEqual([...new Set(withReview(buildPlan()))].sort(), ['drill after official TO', 'to']);
  assert.ok(buildPlan().filter((d) => d.type === 'to' && !d.official).every((d) => keys(d).includes('torev') && keys(d).includes('rev')));
  assert.ok(!withReview(buildPlan({ modes: { '2026-12-29': { mode: 'questions' } } })).includes('qonly'));
});

test('a day logged before the change no longer waits for the review', () => {
  const d = on(buildPlan(), '2026-12-22');
  const log = { done: { lec: true, 'q:RHEUM': true, anki: true }, snap: { type: d.type, subjects: d.subjects, lecture: d.lecture, title: d.title } };
  assert.deepEqual(keys(materialize(d, log)), ['lec', 'q:RHEUM', 'anki']);
});

test('unfinished Kompre questions are not carried past the exam', () => {
  const plan = buildPlan();
  assert.ok(!carryOver(plan, {}, '2027-01-07', materialize).some((x) => x.date >= '2027-01-03' && x.date <= '2027-01-06'));
});

test('each Kompre day is one timed set, that day\u2019s banks, then the wrong ones; every bank comes once', () => {
  const days = ['2027-01-03', '2027-01-04', '2027-01-05'].map((d) => on(buildPlan(), d));
  days.forEach((d, i) => {
    assert.deepEqual(keys(d).slice(0, 3), ['kset', 'kbank', 'kwrong']);
    assert.match(d.steps[0].title, new RegExp(`set ${i + 1}$`));
    assert.deepEqual(d.targets.q, [100, 100]);
    assert.match(d.steps[0].detail, /100 .*120 minutes/);
    assert.equal(d.steps[0].hours, 2);
    assert.match(d.steps[1].detail, /PDF/);
  });
  const banks = days.flatMap((d) => d.steps[1].detail.split(' · ')[0].split(', '));
  assert.deepEqual([...banks].sort(), ['Anak', 'Bedah', 'Emergensi & Anestesi', 'Etik & Forensik', 'IKM & Statistik', 'IPD', 'Ilmu Dasar', 'Kardio', 'Kulit & Kelamin', 'Mata', 'Neuro', 'Obgyn', 'Paru', 'Psikiatri', 'Rehab Medik', 'THT']);
  const h = days.map((d) => d.steps.reduce((n, x) => n + x.hours, 0));
  assert.deepEqual(h, [7, 7, 6.25], 'the longer set takes its time from the banks; the day before the exam is the lightest');
});
