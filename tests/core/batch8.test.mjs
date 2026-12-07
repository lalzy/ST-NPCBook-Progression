import test from 'node:test';
import assert from 'node:assert/strict';
import { CORE_XP_TEMPLATE } from '../../src/rules/ruleset.js';
import { defaultProgressionState, buildFormulaVars, evaluateReadiness, levelOf } from '../../src/engine/state.js';
import { createDraft, evaluateDraft, buildCommitPayload } from '../../src/engine/advance.js';

const lore = (n) => { const d = createDraft(); d.skills.Lore = { name: 'Lore', isNew: false, delta: n }; return d; };

test('the level is the sheet\'s: read from the computed sheet, raised there by the level-up', () => {
  const st = defaultProgressionState(CORE_XP_TEMPLATE);
  st.resources.xp = 4000;
  const computed = { level: 4, traitNames: [] };
  assert.equal(levelOf(st, computed), 4);
  assert.equal(buildFormulaVars(st, CORE_XP_TEMPLATE, computed).Level, 4);
  assert.equal(evaluateReadiness(st, CORE_XP_TEMPLATE, computed).ready, true, '4000 XP reaches level 5');
  const d = lore(50);
  d.attrs.Vigor = 1;
  const c = buildCommitPayload(st, d, CORE_XP_TEMPLATE, { computed });
  assert.equal(c.ok, true, (c.errors || []).join('; '));
  assert.equal(c.patch.level, 5);
  assert.equal(c.nextState.history.at(-1).fromLevel, 4);
  assert.equal(c.nextState.history.at(-1).toLevel, 5);
  assert.equal(evaluateReadiness(st, CORE_XP_TEMPLATE, { level: 10 }).atMaxLevel, true);
});

test('without a sheet, Progression keeps the level itself', () => {
  const st = defaultProgressionState(CORE_XP_TEMPLATE);
  st.resources.xp = 1000;
  const c = buildCommitPayload(st, lore(20), CORE_XP_TEMPLATE);
  assert.equal(c.ok, true, (c.errors || []).join('; '));
  assert.equal(c.patch.level, undefined);
  assert.equal(c.nextState.level, 2);
});

test('Archmage picked on a level-up opens six abilities', () => {
  const st = defaultProgressionState(CORE_XP_TEMPLATE);
  st.resources.xp = 9000;
  const computed = { level: 9, traitNames: [] };
  const d = lore(50);
  d.attrs.Acuity = 2;
  d.traits = ['Archmage'];
  const res = evaluateDraft(st, d, CORE_XP_TEMPLATE, { computed });
  assert.equal(res.budgets.archmage, 6);
  assert.equal(res.valid, false, 'the six abilities must be picked');
  d.abilities = ['A', 'B', 'C', 'D', 'E', 'F'];
  const ok = evaluateDraft(st, d, CORE_XP_TEMPLATE, { computed });
  assert.equal(ok.valid, true, ok.errors.join('; '));
});
