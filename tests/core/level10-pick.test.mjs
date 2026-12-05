// Level 10's trait is a level 10 perk only (CORE-RULES-2.md): the category entryRequires ('Level == 10'). Every other
// trait is refused there; at levels 7 and 11 any positive trait goes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CORE_XP_TEMPLATE, normalizeRules } from '../../src/rules/ruleset.js';
import { defaultProgressionState } from '../../src/engine/state.js';
import { evaluateDraft, createDraft, hasClause } from '../../src/engine/advance.js';

const LIB = { 'Signature School (Fire)': 'Level == 10; trait: Magic Capacity; skill: Fire Magic', 'Iron Will': 'Personality >= 8', Archmage: 'Mind >= 12; Level == 10; 3 of: x' };
const sheetCtx = { entryRequires: (kind, name) => (kind === 'traits' && name in LIB ? LIB[name] : null), traitKind: () => 'positive' };
const at = (lvl, traits) => {
  const st = defaultProgressionState(CORE_XP_TEMPLATE);
  st.level = lvl;
  st.resources.xp = lvl * 1000;
  return evaluateDraft(st, { ...createDraft(), traits }, CORE_XP_TEMPLATE, sheetCtx);
};

test('hasClause: a clause of a requirement text, spaces and case aside', () => {
  assert.equal(hasClause('Mind >= 12; Level == 10; 3 of: x', 'Level == 10'), true);
  assert.equal(hasClause('level==10', 'Level == 10'), false, 'its spaces count as one, not none');
  assert.equal(hasClause('LEVEL  ==  10', 'Level == 10'), true);
  assert.equal(hasClause('Level == 11', 'Level == 10'), false);
  assert.equal(hasClause('', 'Level == 10'), false);
});

test('level 10: only a level 10 perk as the trait; levels 7 and 11: any positive trait', () => {
  const r = normalizeRules(CORE_XP_TEMPLATE);
  assert.equal(r.categories.find(c => c.id === 'level10Traits').entryRequires, 'Level == 10');
  const msg = (res) => res.errors.join('\n');
  assert.doesNotMatch(msg(at(9, ['Signature School (Fire)'])), /takes only traits/);
  assert.doesNotMatch(msg(at(9, ['Archmage'])), /takes only traits/);
  assert.match(msg(at(9, ['Iron Will'])), /"Iron Will": this advancement takes only traits that ask Level == 10/);
  assert.doesNotMatch(msg(at(6, ['Iron Will'])), /takes only traits/);
});
