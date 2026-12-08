import test from 'node:test';
import assert from 'node:assert/strict';
import { CORE_XP_TEMPLATE, CORE_POINT_BUY_TEMPLATE } from '../../src/rules/ruleset.js';
import { defaultProgressionState } from '../../src/engine/state.js';
import { createDraft, evaluateDraft, buildCommitPayload, activeCategories, describeWaitingAdvancement } from '../../src/engine/advance.js';

test('Core XP resources contain only xp, while category allowances are strictly enforced by ruleset', () => {
  let st = defaultProgressionState(CORE_XP_TEMPLATE);
  assert.deepEqual(Object.keys(st.resources), ['xp']);

  // Level 1 -> 2: only skill points
  st.resources.xp = 1000;
  assert.deepEqual(describeWaitingAdvancement(st, CORE_XP_TEMPLATE).lines, ['+20 Skill Points']);
  const cats2 = activeCategories(st, CORE_XP_TEMPLATE).map(c => c.id);
  assert.deepEqual(cats2, ['skills']);

  // Level 3 -> 4: skill points and a trait
  st.level = 3;
  st.resources.xp = 3000;
  assert.deepEqual(describeWaitingAdvancement(st, CORE_XP_TEMPLATE).lines, ['+20 Skill Points', '+1 Trait']);
  const noAbility = createDraft();
  noAbility.abilities = ['Fireball'];
  assert.equal(evaluateDraft(st, noAbility, CORE_XP_TEMPLATE).valid, false, 'no ability at level 4');
  const twoTraits = createDraft();
  twoTraits.traits = ['Alert', 'Tough'];
  assert.equal(evaluateDraft(st, twoTraits, CORE_XP_TEMPLATE).valid, false);

  const validDraft = createDraft();
  validDraft.skills['Stealth'] = { name: 'Stealth', isNew: false, delta: 20 };
  validDraft.traits = ['Alert'];
  const commit = buildCommitPayload(st, validDraft, CORE_XP_TEMPLATE);
  assert.equal(commit.ok, true, (commit.errors || []).join('; '));
  assert.equal(commit.nextState.level, 4);
  assert.equal(commit.nextState.resources.xp, 0);
  assert.deepEqual(commit.patch.traits, { add: ['Alert'] });

  // Level 6 -> 7: +2 attributes (CORE-RULES.md)
  st.level = 6;
  st.resources.xp = 6000;
  assert.deepEqual(describeWaitingAdvancement(st, CORE_XP_TEMPLATE).lines, ['+2 Attributes', '+30 Skill Points']);
});

test('point-buy rejects overspending budget and builds atomic patch when valid', () => {
  let st = defaultProgressionState(CORE_POINT_BUY_TEMPLATE);
  st.resources.points = 15;

  const overDraft = createDraft();
  overDraft.attrs = { ST: 2 }; // 2 * 10 = 20 > 15
  assert.equal(evaluateDraft(st, overDraft, CORE_POINT_BUY_TEMPLATE).valid, false);

  const validDraft = createDraft();
  validDraft.attrs = { ST: 1 }; // 10 pts
  validDraft.traits = ['Alert']; // 5 pts
  const commit = buildCommitPayload(st, validDraft, CORE_POINT_BUY_TEMPLATE);
  assert.equal(commit.ok, true);
  assert.equal(commit.nextState.resources.points, 0);
  assert.deepEqual(commit.patch.attrs, { ST: 1 });
  assert.deepEqual(commit.patch.traits, { add: ['Alert'] });
});
