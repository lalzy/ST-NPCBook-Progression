import test from 'node:test';
import assert from 'node:assert/strict';
import { evalFormula, formulaError } from '../../src/rules/formula.js';
import { EMPTY_RULES, BLANK_TEMPLATE, CORE_XP_TEMPLATE, CORE_POINT_BUY_TEMPLATE, normalizeRules, validateRules } from '../../src/rules/ruleset.js';
import { settings } from '../../src/core/context.js';
import { freshContext } from '../setup-st.mjs';
import { isDebugEnabled, debugLog, getDebugLogs, clearDebugLogs, buildDebugSnapshot } from '../../src/core/debug.js';


test('normalizeRules preserves null maxPicks across repeated normalization passes', () => {
  const once = normalizeRules(CORE_XP_TEMPLATE);
  const twice = normalizeRules(once);
  const skillCat = twice.categories.find(c => c.id === 'skills');
  assert.equal(skillCat.maxPicks, null);
  assert.equal(skillCat.budget, 'if({NEXT_LEVEL} == 5 or {NEXT_LEVEL} == 8 or {NEXT_LEVEL} == 10, 50, if({NEXT_LEVEL} == 9, 40, if({NEXT_LEVEL} >= 6, 30, 20))) + 10 * {TRAIT_Quick_Study}');
  assert.equal(skillCat.levelStep, 1);
  assert.equal(skillCat.newSkillCost, 1);
  assert.deepEqual(validateRules(CORE_XP_TEMPLATE), []);
  assert.deepEqual(validateRules(CORE_POINT_BUY_TEMPLATE), []);
});

