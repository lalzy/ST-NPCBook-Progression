import test from 'node:test';
import assert from 'node:assert/strict';
import { evalFormula, formulaError } from '../src/rules/formula.js';
import { EMPTY_RULES, BLANK_TEMPLATE, CORE_XP_TEMPLATE, CORE_POINT_BUY_TEMPLATE, normalizeRules, validateRules } from '../src/rules/ruleset.js';
import { resetTestContext, settings } from '../src/core/context.js';
import { isDebugEnabled, debugLog, getDebugLogs, clearDebugLogs, buildDebugSnapshot } from '../src/core/debug.js';

test('evalFormula evaluates arithmetic, comparisons, functions, and braced variables', () => {
  const vars = { LEVEL: 3, XP: 1200, UNSPENT: 5, REST_ZONE: 1 };
  assert.equal(evalFormula('{LEVEL} * 500', vars), 1500);
  assert.equal(evalFormula('if({XP} >= {LEVEL} * 400, 1, 0)', vars), 1);
  assert.equal(evalFormula('floor({XP} / 500) + min(2, {UNSPENT})', vars), 4);
  assert.equal(evalFormula('{XP} >= 1000 and {REST_ZONE} == 1', vars), 1);
});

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

test('debug tools default to off and capture structured snapshots when enabled', () => {
  resetTestContext();
  clearDebugLogs();
  assert.equal(isDebugEnabled(), false);
  debugLog('ignored_event', { a: 1 });
  assert.equal(getDebugLogs().length, 0);

  settings().debug = true;
  assert.equal(isDebugEnabled(), true);
  debugLog('captured_event', { xp: 100 });
  assert.equal(getDebugLogs().length, 1);
  const snap = buildDebugSnapshot({ testMarker: true });
  assert.equal(snap.testMarker, true);
  assert.equal(snap.recentEvents.length, 1);
});
