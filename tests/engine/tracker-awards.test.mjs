// Tracker awards and manual overrides (src/engine/tracker.js): only the rule-set's tracker keys are read.
import test from 'node:test';
import assert from 'node:assert/strict';
import { applyTrackerAwards, setResourceValue, setGateValue } from '../../src/engine/tracker.js';
import { defaultProgressionState, evaluateReadiness } from '../../src/engine/state.js';

const RULES = {
  name: 'Test', trackLevel: false,
  resources: [{ key: 'points', label: 'Points', trackTotal: true, initial: 2 }, { key: 'gold', label: 'Gold', trackTotal: false, initial: 0 }],
  gates: [{ key: 'rest_zone', label: 'Rest', default: false }],
  trackerKeys: ['points', 'rest_zone', 'gold'],
  advanceCondition: '{points} >= 5 and {rest_zone} == 1',
  categories: [],
};

test('resources: deltas added (never below 0); totals count only gains of a resource that tracks them', () => {
  let st = defaultProgressionState(RULES);
  assert.deepEqual(st.resources, { points: 2, gold: 0 });
  let r = applyTrackerAwards(st, { id: 'x', points: '3', gold: 10 }, RULES);
  assert.equal(r.changed, true);
  assert.deepEqual(r.state.resources, { points: 5, gold: 10 });
  assert.equal(r.state.totals.points, 5, 'the total starts at the initial 2');
  assert.equal('gold' in r.state.totals, false, 'gold does not track a total');
  r = applyTrackerAwards(r.state, { points: -9 }, RULES);
  assert.equal(r.state.resources.points, 0);
  assert.equal(r.state.totals.points, 5, 'a loss is not taken off the total');
  assert.equal(applyTrackerAwards(r.state, { points: 0 }, RULES).changed, false);
  assert.equal(applyTrackerAwards(r.state, { points: 'lots' }, RULES).changed, false);
});

test('keys: case, spaces and dashes don\'t matter; a nested "progression" object is read; unknown keys ignored', () => {
  const st = defaultProgressionState(RULES);
  const r = applyTrackerAwards(st, { POINTS: 1, progression: { 'rest-zone': 'enter', hp: 5 }, xp: 100 }, RULES);
  assert.deepEqual(r.state.resources, { points: 3, gold: 0 });
  assert.equal(r.state.gates.rest_zone, true);
  assert.equal('xp' in r.state.resources, false);
});

test('gates: true / false words, numbers and booleans; anything else changes nothing', () => {
  const st = defaultProgressionState(RULES);
  for (const v of [true, 1, 'yes', 'On', 'entered', 'TRUE']) assert.equal(applyTrackerAwards(st, { rest_zone: v }, RULES).state.gates.rest_zone, true, String(v));
  const open = setGateValue(st, 'rest_zone', true, RULES);
  for (const v of [false, 0, 'no', 'off', 'leave', 'left']) assert.equal(applyTrackerAwards(open, { rest_zone: v }, RULES).state.gates.rest_zone, false, String(v));
  const r = applyTrackerAwards(st, { rest_zone: 'perhaps' }, RULES);
  assert.equal(r.changed, false);
  assert.equal(applyTrackerAwards(open, { rest_zone: 'yes' }, RULES).changed, false, 'already open: no change');
});

test('no entry: nothing read; tracker keys left out: every resource and gate is a key; a key not listed is ignored', () => {
  const st = defaultProgressionState(RULES);
  assert.equal(applyTrackerAwards(st, null, RULES).changed, false);
  const all = applyTrackerAwards(st, { gold: 5, rest_zone: true }, { ...RULES, trackerKeys: [] });
  assert.deepEqual([all.state.resources.gold, all.state.gates.rest_zone], [5, true]);
  const some = applyTrackerAwards(st, { gold: 5, points: 1 }, { ...RULES, trackerKeys: ['points'] });
  assert.deepEqual(some.state.resources, { points: 3, gold: 0 });
  assert.deepEqual(applyTrackerAwards(st, { gold: 5 }, { ...RULES, trackerKeys: ['Not A Key!'] }).state.resources.gold, 5, 'invalid keys are dropped: then every key counts');
});

test('manual overrides (the scene tab): setResourceValue (≥ 0, numbers only), setGateValue; then readiness', () => {
  let st = defaultProgressionState(RULES);
  st = setResourceValue(st, 'points', 6, RULES);
  assert.equal(st.resources.points, 6);
  assert.equal(setResourceValue(st, 'points', 'x', RULES).resources.points, 6);
  assert.equal(setResourceValue(st, 'gold', -3, RULES).resources.gold, 0);
  assert.equal(setResourceValue(st, 'gold', '12', RULES).resources.gold, 12);
  assert.equal(setResourceValue(st, 'gold', 'x', RULES).resources.gold, 0);
  assert.equal(evaluateReadiness(st, RULES).ready, false, 'the gate is closed');
  st = setGateValue(st, 'rest_zone', 'anything', RULES);
  assert.equal(st.gates.rest_zone, true);
  assert.equal(evaluateReadiness(st, RULES).ready, true);
});
