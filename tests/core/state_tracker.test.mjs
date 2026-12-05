import test from 'node:test';
import assert from 'node:assert/strict';
import { CORE_XP_TEMPLATE, CORE_POINT_BUY_TEMPLATE } from '../../src/rules/ruleset.js';
import { defaultProgressionState, evaluateReadiness } from '../../src/engine/state.js';
import { applyTrackerAwards, setResourceValue, setGateValue } from '../../src/engine/tracker.js';
import { createDraft, buildCommitPayload } from '../../src/engine/advance.js';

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

  // the deduction: refused below the threshold (nothing taken), and the threshold taken once it is met
  const draft = () => { const d = createDraft(); d.skills.Lore = { name: 'Lore', isNew: false, delta: 20 }; return d; };
  const early = buildCommitPayload(award1.state, draft(), CORE_XP_TEMPLATE);
  assert.equal(early.ok, false);
  assert.equal(award1.state.resources.xp, 600);
  const done = buildCommitPayload(award2.state, draft(), CORE_XP_TEMPLATE);
  assert.equal(done.ok, true, (done.errors || []).join('; '));
  assert.equal(done.nextState.resources.xp, 50);
  assert.equal(done.nextState.level, 2);
});

test('point-buy progression respects gates and manual overrides', () => {
  let st = defaultProgressionState(CORE_POINT_BUY_TEMPLATE);
  assert.equal(evaluateReadiness(st, CORE_POINT_BUY_TEMPLATE).ready, false);

  st = setResourceValue(st, 'points', 10, CORE_POINT_BUY_TEMPLATE);
  assert.equal(evaluateReadiness(st, CORE_POINT_BUY_TEMPLATE).ready, true);

  st = setGateValue(st, 'rest_zone', false, CORE_POINT_BUY_TEMPLATE);
  const blocked = evaluateReadiness(st, CORE_POINT_BUY_TEMPLATE);
  assert.equal(blocked.ready, false);
  assert.equal(blocked.blockedByGate, 'Safe / Rest Zone');
});
