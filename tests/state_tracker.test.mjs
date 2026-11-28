import test from 'node:test';
import assert from 'node:assert/strict';
import { CORE_XP_TEMPLATE, CORE_POINT_BUY_TEMPLATE } from '../src/rules/ruleset.js';
import { defaultProgressionState, evaluateReadiness } from '../src/engine/state.js';
import { applyTrackerAwards, adjustResource, setGateValue } from '../src/engine/tracker.js';

test('threshold XP progression evaluates readiness and deducts only when threshold met', () => {
  let st = defaultProgressionState(CORE_XP_TEMPLATE);
  assert.equal(st.level, 1);
  assert.equal(evaluateReadiness(st, CORE_XP_TEMPLATE).ready, false);

  const award1 = applyTrackerAwards(st, { id: 'seraphina', xp: 600 }, CORE_XP_TEMPLATE);
  assert.equal(award1.changed, true);
  assert.equal(evaluateReadiness(award1.state, CORE_XP_TEMPLATE).ready, false);

  const award2 = applyTrackerAwards(award1.state, { id: 'seraphina', xp: 450 }, CORE_XP_TEMPLATE);
  assert.equal(award2.state.resources.xp, 1050);
  assert.equal(evaluateReadiness(award2.state, CORE_XP_TEMPLATE).ready, true);
});

test('point-buy progression respects gates and manual overrides', () => {
  let st = defaultProgressionState(CORE_POINT_BUY_TEMPLATE);
  assert.equal(evaluateReadiness(st, CORE_POINT_BUY_TEMPLATE).ready, false);

  st = adjustResource(st, 'points', 10, CORE_POINT_BUY_TEMPLATE);
  assert.equal(evaluateReadiness(st, CORE_POINT_BUY_TEMPLATE).ready, true);

  st = setGateValue(st, 'rest_zone', false, CORE_POINT_BUY_TEMPLATE);
  const blocked = evaluateReadiness(st, CORE_POINT_BUY_TEMPLATE);
  assert.equal(blocked.ready, false);
  assert.equal(blocked.blockedByGate, 'Safe / Rest Zone');
});
