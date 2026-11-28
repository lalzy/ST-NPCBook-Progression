import test from 'node:test';
import assert from 'node:assert/strict';
import { CORE_XP_TEMPLATE, CORE_POINT_BUY_TEMPLATE } from '../src/rules/ruleset.js';
import { defaultProgressionState } from '../src/engine/state.js';
import { createDraft, evaluateDraft, buildCommitPayload, activeCategories, describeWaitingAdvancement } from '../src/engine/advance.js';

test('Core XP resources contain only xp, while category allowances are strictly enforced by ruleset', () => {
  let st = defaultProgressionState(CORE_XP_TEMPLATE);
  assert.deepEqual(Object.keys(st.resources), ['xp']);

  // Level 1 -> 2: grants +1 Attribute and +2 Skill Ranks; Abilities locked until level 3
  st.resources.xp = 1000;
  const waiting2 = describeWaitingAdvancement(st, CORE_XP_TEMPLATE);
  assert.deepEqual(waiting2.lines, ['+1 Attribute', '+2 Skill Ranks']);

  const catsLvl2 = activeCategories(st, CORE_XP_TEMPLATE).map(c => c.id);
  assert.equal(catsLvl2.includes('attrs'), true);
  assert.equal(catsLvl2.includes('abilities'), false);

  // Level 2 -> 3: grants +2 Skill Ranks and +1 Ability / Trait (shared pool)
  st.level = 2;
  st.resources.xp = 2000;
  const waiting3 = describeWaitingAdvancement(st, CORE_XP_TEMPLATE);
  assert.deepEqual(waiting3.lines, ['+2 Skill Ranks', '+1 Ability / Trait']);

  // Picking BOTH an ability and a trait violates sharedPool = 1
  const overShared = createDraft();
  overShared.abilities = ['Fireball'];
  overShared.traits = ['Alert'];
  assert.equal(evaluateDraft(st, overShared, CORE_XP_TEMPLATE).valid, false);

  const validDraft = createDraft();
  validDraft.skills['Stealth'] = { name: 'Stealth', isNew: false, delta: 2 };
  validDraft.abilities = ['Fireball'];

  const commit = buildCommitPayload(st, validDraft, CORE_XP_TEMPLATE);
  assert.equal(commit.ok, true);
  assert.equal(commit.nextState.level, 3);
  assert.equal(commit.nextState.resources.xp, 0);
  assert.deepEqual(commit.patch.abilities, { add: ['Fireball'] });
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
