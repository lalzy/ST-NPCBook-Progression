// Batch 14 (CORE-RULES-2.md): the hidden milestones (The Ritual, Divinity) and the last level as a formula (10, 12 for a
// lich or a celestial), with the picks of levels 11 and 12.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CORE_XP_TEMPLATE, normalizeRules, validateRules } from '../src/rules/ruleset.js';
import { defaultProgressionState, evaluateReadiness, maxLevelOf, buildFormulaVars } from '../src/engine/state.js';
import { activeCategories, describeWaitingAdvancement } from '../src/engine/advance.js';
import { milestoneFor, reachMilestone } from '../src/engine/milestones.js';

const computed = (level, traitNames = []) => ({ level, attrs: {}, values: {}, traitNames });

test('the last level: 10, and 12 with Lichdom or Ascended (a formula of the character\'s traits)', () => {
  const r = normalizeRules(CORE_XP_TEMPLATE);
  assert.equal(typeof r.maxLevel, 'string');
  assert.deepEqual(validateRules(CORE_XP_TEMPLATE), []);
  const st = defaultProgressionState(CORE_XP_TEMPLATE);
  st.resources.xp = 99999;
  assert.equal(maxLevelOf(r, buildFormulaVars(st, r, computed(10))), 10);
  assert.equal(maxLevelOf(r, buildFormulaVars(st, r, computed(10, ['Lichdom']))), 12);
  assert.equal(maxLevelOf(r, buildFormulaVars(st, r, computed(10, ['Ascended', 'Lichdom']))), 12);
  for (const t of ['Incarnate', 'Matryoshka', 'Devoured']) assert.equal(maxLevelOf(r, buildFormulaVars(st, r, computed(10, [t]))), 12, t);
  assert.equal(evaluateReadiness(st, CORE_XP_TEMPLATE, computed(10)).atMaxLevel, true);
  assert.equal(evaluateReadiness(st, CORE_XP_TEMPLATE, computed(10, ['Lichdom'])).ready, true);
  assert.equal(evaluateReadiness(st, CORE_XP_TEMPLATE, computed(12, ['Lichdom'])).atMaxLevel, true);
  assert.equal(normalizeRules({ maxLevel: 7 }).maxLevel, 7);
  assert.equal(normalizeRules({ maxLevel: '' }).maxLevel, null);
});

test('levels 11 and 12: a trait or an ability; then two attributes or two abilities; no skill points', () => {
  const st = defaultProgressionState(CORE_XP_TEMPLATE);
  st.level = 10; st.resources.xp = 99999;
  const c11 = activeCategories(st, CORE_XP_TEMPLATE, computed(10, ['Lichdom'])).map(c => c.id).sort();
  assert.deepEqual(c11, ['choiceTraitAbilities', 'choiceTraits']);
  st.level = 11;
  const c12 = activeCategories(st, CORE_XP_TEMPLATE, computed(11, ['Lichdom'])).map(c => c.id).sort();
  assert.deepEqual(c12, ['lvl12Abilities', 'lvl12Attrs']);
  const lines = describeWaitingAdvancement(st, CORE_XP_TEMPLATE, computed(11, ['Lichdom'])).lines.join(' ');
  assert.doesNotMatch(lines, /Skill/, lines);
});

test('milestones: the signal of a character with the trait; the cutscene, the sheet changed, the conditions for the fight', () => {
  const r = normalizeRules(CORE_XP_TEMPLATE);
  assert.equal(milestoneFor(r, 'the-ritual', ['Human']), null, 'only with The Ritual');
  assert.equal(milestoneFor(r, 'the-ritual', ['The Ritual']).changes.race, 'Lich');
  const calls = [];
  const deps = {
    traitNames: () => ['The Ritual'],
    applyChanges: (key, patch) => { calls.push(['patch', key, patch]); return { ok: true }; },
    playCutscene: (o) => { calls.push(['cutscene', o]); return Promise.resolve('text'); },
  };
  const a = reachMilestone(r, { name: 'the-ritual', key: 'user', who: 'Mara' }, deps);
  assert.deepEqual(a, { conditions: ['Lichdom'] });
  assert.equal(calls[0][0], 'cutscene');
  assert.match(calls[0][1].prompt, /Mara's own flesh/);
  assert.deepEqual(calls[1], ['patch', 'user', { race: 'Lich', level: 10, traits: { add: ['Lichdom', 'Monster'], remove: ['The Ritual'] } }]);
  const d = reachMilestone(r, { name: 'divinity', key: 'n1', who: 'Ilse' }, { ...deps, traitNames: () => ['Divinity'] });
  assert.deepEqual(d, { conditions: ['Ascension'] });
  assert.deepEqual(reachMilestone(r, { name: 'war-gods-trial', key: 'u', who: 'Bo' }, { ...deps, traitNames: () => ["War God's Trial"] }), { conditions: ['War-god incarnation'] });
  assert.deepEqual(milestoneFor(r, 'express-shipping', ['Mail order bride!']).changes.traits, { add: ['Matryoshka'], remove: ['Heavy-feet'] });
  assert.equal(milestoneFor(r, 'express-shipping', ['Mail order bride!']).changes.race, 'Russian Doll');
  assert.equal(milestoneFor(r, 'express-shipping', ['Mail order bride!', 'Matryoshka']), null, 'delivered once: it keeps Mail order bride!');
  assert.equal(reachMilestone(r, { name: 'nothing', key: 'user', who: 'x' }, deps), null);
});
