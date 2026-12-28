// Every Priority subject must get at least one real review or drill day, or the app must say it can't.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPlan, priorityGaps, nextFocusDay } from '../js/schedule.js';

// What Elsa would actually study: the subjects that have their own question set on review and drill days.
const focusDays = (plan, id, from = '') => plan
  .filter((d) => ['review', 'drill'].includes(d.type) && d.date >= from && d.steps.some((s) => s.key === `q:${id}`))
  .map((d) => d.date);
const pri = (...ids) => Object.fromEntries(ids.map((id) => [id, 'P']));
const count = (plan, type) => plan.filter((d) => d.type === type).length;

const TIER_SETS = [
  pri('PH'), pri('PH', 'PSY'), pri('PH', 'PSY', 'OPH', 'FOR', 'ENT'),
  { CARD: 'M', HEMA: 'M', ENDO: 'M', DERM: 'M', PH: 'P' },
];
const STARTS = ['2026-12-01', '2026-12-21', '2027-01-04', '2027-01-08', '2027-01-14'];

for (const startDate of STARTS) for (const tiers of TIER_SETS) {
  test(`plan from ${startDate} with ${Object.keys(tiers).filter((k) => tiers[k] === 'P').join('+')} as Priority`, () => {
    const plan = buildPlan({ startDate, tiers });
    const P = ['CARD', 'HEMA', 'ENDO', 'DERM', 'PH', 'PSY', 'OPH', 'FOR', 'ENT'].filter((id) => (tiers[id] || (['CARD', 'HEMA', 'ENDO', 'DERM'].includes(id) ? 'P' : 'M')) === 'P');
    // two subjects a day, but only one next to the official try-out review
    const slots = plan.filter((d) => ['review', 'drill'].includes(d.type)).reduce((n, d) => n + (d.afterOfficial ? 1 : 2), 0);
    const without = P.filter((id) => !focusDays(plan, id).length);
    assert.equal(without.length, Math.max(0, P.length - slots), `no day for ${without}`);
    assert.deepEqual(priorityGaps(plan, { tiers }).sort(), without.sort());
  });
}

test('the number of full try-outs stays the same', () => {
  for (const startDate of STARTS) {
    assert.equal(count(buildPlan({ startDate, tiers: TIER_SETS[2] }), 'to'), count(buildPlan({ startDate }), 'to'));
  }
  assert.equal(count(buildPlan(), 'to'), 15);
});

test('a subject made Priority on 14 Jan gets a day after that, not one in the past', () => {
  const st = { tiers: pri('PH', 'PSY'), tierSince: { PH: '2027-01-14', PSY: '2027-01-14' } };
  const plan = buildPlan(st);
  for (const id of ['PH', 'PSY']) {
    assert.ok(focusDays(plan, id, '2027-01-14').length, id);
    assert.equal(nextFocusDay(plan, id, '2027-01-14'), focusDays(plan, id, '2027-01-14')[0]);
  }
  for (const id of ['CARD', 'HEMA', 'ENDO', 'DERM']) assert.ok(focusDays(plan, id).length, id);
  assert.deepEqual(priorityGaps(plan, st), []);
});

// These three rules are about a plan with no drill day left after 3 Feb, so 6 Feb stays a TO here.
const keepDays = ['2027-02-06'];

test('too late for a day of its own: the app is told instead of promising it', () => {
  const st = { keepDays, tiers: pri('PH'), tierSince: { PH: '2027-02-05' } };
  const plan = buildPlan(st);
  assert.deepEqual(priorityGaps(plan, st), ['PH']);
  assert.equal(nextFocusDay(plan, 'PH', '2027-02-05'), null);
});

test('only as many as fit when there are more Priority subjects than places', () => {
  const st = { keepDays, tiers: pri('PH', 'PSY', 'OPH'), tierSince: { PH: '2027-02-01', PSY: '2027-02-01', OPH: '2027-02-01' } };
  assert.equal(priorityGaps(buildPlan(st), st).length, 1); // one drill day left (3 Feb) = two places
});

test('turning a try-out day into a drill day gives it to the Priority subject that had none', () => {
  const st = { keepDays, tiers: pri('PH'), tierSince: { PH: '2027-02-04' }, overrides: { '2027-02-05': { type: 'drill' } } };
  const plan = buildPlan(st);
  assert.deepEqual(focusDays(plan, 'PH', '2027-02-04'), ['2027-02-05']);
  assert.deepEqual(priorityGaps(plan, st), []);
});

test('turning a drill day into a try-out moves its Priority subjects to another day', () => {
  const st = { startDate: '2027-01-08', overrides: { '2027-01-20': { type: 'to' } } }; // 20 Jan is the only HEMA drill
  assert.ok(focusDays(buildPlan(st), 'HEMA').length);
});

test('days Elsa chose herself are never rewritten', () => {
  const st = { tiers: pri('PH', 'PSY', 'OPH', 'FOR', 'ENT'), startDate: '2027-01-08', overrides: { '2027-01-13': { type: 'drill', s1: 'GI', s2: 'INF' } } };
  const day = buildPlan(st).find((d) => d.date === '2027-01-13');
  assert.deepEqual(day.subjects, ['GI', 'INF']);
});

test('the plan is unchanged when every Priority subject already has a day', () => {
  const at = Object.fromEntries(buildPlan().map((d) => [d.date, (d.subjects || []).join('+')]));
  assert.equal(at['2027-01-13'], 'CARD+GI');
  assert.equal(at['2027-01-20'], 'HEMA+INF');
  assert.equal(at['2027-02-03'], 'CARD+OBGYN');
});
