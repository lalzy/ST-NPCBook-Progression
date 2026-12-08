// Batch 14 (CORE-RULES-2.md): the hidden milestones (The Ritual, Divinity) and the last level as a formula (10, 12 for a
// lich or a celestial), with the picks of levels 11 and 12.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CORE_XP_TEMPLATE, normalizeRules, validateRules } from '../../src/rules/ruleset.js';
import { defaultProgressionState, evaluateReadiness, maxLevelOf, buildFormulaVars } from '../../src/engine/state.js';
import { activeCategories, describeWaitingAdvancement, evaluateDraft, createDraft } from '../../src/engine/advance.js';
import { milestoneFor, reachMilestone } from '../../src/engine/milestones.js';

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
  for (const t of ['Incarnate', 'Living Doll', 'Devoured']) assert.equal(maxLevelOf(r, buildFormulaVars(st, r, computed(10, [t]))), 12, t);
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

test('level 12 with no ability the character can take: two traits instead of two spells, and two attributes (CORE-RULES.md)', () => {
  const st = defaultProgressionState(CORE_XP_TEMPLATE);
  st.level = 11; st.resources.xp = 99999;
  const at12 = (vars) => activeCategories(st, CORE_XP_TEMPLATE, computed(11, ['Lichdom']), vars).map(c => c.id).sort();
  assert.deepEqual(at12({ OPEN_ABILITIES: 0, OPEN_POSITIVE_TRAITS: 5 }), ['lvl12Attrs', 'lvl12Traits']);
  assert.deepEqual(at12({ OPEN_ABILITIES: 0, OPEN_POSITIVE_TRAITS: 0 }), ['lvl12Attrs'], 'neither open: two more attributes instead');
  assert.deepEqual(at12({ OPEN_ABILITIES: 3 }), ['lvl12Abilities', 'lvl12Attrs']);
  assert.deepEqual(at12({ OPEN_ABILITIES: -1 }), ['lvl12Abilities', 'lvl12Attrs'], 'not known (no sheet): the abilities stay');
  const t = normalizeRules(CORE_XP_TEMPLATE).categories.find(c => c.id === 'lvl12Traits');
  assert.equal(t.sharedPool, 'lvl12SpellsOrTraits', 'one pool with the spells: two of either');
  assert.deepEqual(t.entryKinds, ['positive']);
  // through the sheet's context: two traits and two attributes fill the level
  const ctx = { computed: computed(11, ['Lichdom']), openAbilities: 0, openTraits: { all: 5, positive: 5 } };
  assert.equal(evaluateDraft(st, { ...createDraft(), traits: ['Alert', 'Lucky'], attrs: { Vigor: 2 } }, CORE_XP_TEMPLATE, ctx).valid, true);
  assert.equal(evaluateDraft(st, { ...createDraft(), attrs: { Vigor: 2 } }, CORE_XP_TEMPLATE, ctx).valid, false, 'the two traits are still to pick');
  assert.equal(evaluateDraft(st, { ...createDraft(), traits: ['Alert'], attrs: { Vigor: 2 } }, CORE_XP_TEMPLATE, ctx).valid, false, 'two picks');
  const none = { ...ctx, openTraits: { all: 0, positive: 0 } };
  assert.equal(evaluateDraft(st, { ...createDraft(), attrs: { Vigor: 4 } }, CORE_XP_TEMPLATE, none).valid, true, 'neither open: four attributes');
  st.level = 10;
  assert.ok(!activeCategories(st, CORE_XP_TEMPLATE, computed(10, ['Lichdom']), { OPEN_ABILITIES: 0, OPEN_POSITIVE_TRAITS: 5 }).some(c => c.id === 'lvl12Traits'), 'level 12 only');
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
  assert.deepEqual(calls[1], ['patch', 'user', { race: 'Lich', ascension: true, level: 10, traits: { add: ['Lichdom', 'Monster'], remove: ['The Ritual'] } }]);
  const d = reachMilestone(r, { name: 'celestial-calling', key: 'n1', who: 'Ilse' }, { ...deps, traitNames: () => ['Blessed Virgin'] });
  assert.deepEqual(d, { conditions: ['Ascension'] });
  calls.length = 0;
  assert.deepEqual(reachMilestone(r, { name: 'war-gods-trial', key: 'u', who: 'Bo' }, { ...deps, traitNames: () => ["War God's Trial"] }), { conditions: ['War-god incarnation'] });
  // the trial is the killing blow on an awesome beast: the cutscene tells that, not a death
  assert.match(calls[0][1].prompt, /slays an awesome beast with its own hand/);
  assert.doesNotMatch(calls[0][1].prompt, /dies in battle/);
  assert.deepEqual(milestoneFor(r, 'express-shipping', ['Mail order bride!']).changes.traits, { add: ['Living Doll'], remove: ['Heavy-feet'] });
  assert.equal(milestoneFor(r, 'express-shipping', ['Mail order bride!']).changes.race, 'Russian Doll');
  assert.equal(milestoneFor(r, 'express-shipping', ['Mail order bride!', 'Living Doll']), null, 'delivered once: it keeps Mail order bride!');
  assert.equal(reachMilestone(r, { name: 'nothing', key: 'user', who: 'x' }, deps), null);
});
