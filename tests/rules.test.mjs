import test from 'node:test';
import assert from 'node:assert/strict';
import { evalFormula, formulaError } from '../src/rules/formula.js';
import { EMPTY_RULES, BLANK_TEMPLATE, CORE_XP_TEMPLATE, CORE_POINT_BUY_TEMPLATE, normalizeRules, validateRules } from '../src/rules/ruleset.js';

test('evalFormula evaluates arithmetic, comparisons, functions, and braced variables', () => {
  const vars = { LEVEL: 3, XP: 1200, UNSPENT: 5, REST_ZONE: 1 };
  assert.equal(evalFormula('{LEVEL} * 500', vars), 1500);
  assert.equal(evalFormula('if({XP} >= {LEVEL} * 400, 1, 0)', vars), 1);
  assert.equal(evalFormula('floor({XP} / 500) + min(2, {UNSPENT})', vars), 4);
  assert.equal(evalFormula('{XP} >= 1000 and {REST_ZONE} == 1', vars), 1);
});

test('evalFormula returns fallback on unknown variables, division by zero, or syntax errors', () => {
  assert.equal(evalFormula('{UNKNOWN} + 1', { LEVEL: 1 }, null), null);
  assert.equal(evalFormula('10 / 0', {}, 0), 0);
  assert.notEqual(formulaError('({LEVEL} + '), null);
  assert.equal(formulaError('({LEVEL} + 1) * 100'), null);
});

test('normalizeRules ships empty/blank defaults with zero hardcoded RPG assumptions', () => {
  const empty = normalizeRules(EMPTY_RULES);
  assert.equal(empty.resources.length, 0);
  assert.equal(empty.categories.length, 0);
  assert.equal(empty.advanceCondition, '');
  assert.equal(empty.promptInstructions, '');

  const blank = normalizeRules(BLANK_TEMPLATE);
  assert.equal(blank.name, 'Blank');
  assert.deepEqual(validateRules(CORE_XP_TEMPLATE), []);
  assert.deepEqual(validateRules(CORE_POINT_BUY_TEMPLATE), []);
});
