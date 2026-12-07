import test from 'node:test';
import assert from 'node:assert/strict';
import { CORE_XP_TEMPLATE, CORE_POINT_BUY_TEMPLATE } from '../../src/rules/ruleset.js';
import { defaultProgressionState } from '../../src/engine/state.js';
import { createDraft, evaluateDraft, buildCommitPayload, activeCategories } from '../../src/engine/advance.js';

const atLevel = (lvl) => { const st = defaultProgressionState(CORE_XP_TEMPLATE); st.level = lvl; st.resources.xp = lvl * 1000; return st; };
const skills20 = (d) => { d.skills.Stealth = { name: 'Stealth', isNew: false, delta: 20 }; return d; };

test('Learned picked on a level-up opens two abilities, which must be picked', () => {
  const st = atLevel(3);
  const d = skills20(createDraft());
  d.traits = ['Learned'];
  const ev = evaluateDraft(st, d, CORE_XP_TEMPLATE);
  assert.ok(ev.cats.some(c => c.id === 'learned'));
  assert.equal(ev.valid, false, 'two abilities left to allocate');
  d.abilities = ['Firebolt', 'Heal'];
  const commit = buildCommitPayload(st, d, CORE_XP_TEMPLATE);
  assert.equal(commit.ok, true, (commit.errors || []).join('; '));
  assert.deepEqual(commit.patch.abilities, { add: ['Firebolt', 'Heal'] });
  d.abilities = ['Firebolt', 'Heal', 'Blink'];
  assert.equal(evaluateDraft(st, d, CORE_XP_TEMPLATE).valid, false, 'only two');
});

test('without Learned no ability at a trait level', () => {
  const d = skills20(createDraft());
  d.traits = ['Alert'];
  d.abilities = ['Firebolt'];
  assert.equal(evaluateDraft(atLevel(3), d, CORE_XP_TEMPLATE).valid, false);
});

test('no positive trait open: the trait slot is +1 attribute', () => {
  const st = atLevel(3);
  const ctx = { openTraits: { all: 4, positive: 0 } };
  const d = skills20(createDraft());
  const ev = evaluateDraft(st, d, CORE_XP_TEMPLATE, ctx);
  assert.deepEqual(ev.cats.map(c => c.id), ['skills', 'traitAttrs']);
  assert.equal(ev.valid, false, 'the attribute must be allocated');
  d.traits = ['Clumsy'];
  assert.equal(evaluateDraft(st, d, CORE_XP_TEMPLATE, ctx).valid, false, 'no negative trait forced (or allowed) instead');
  d.traits = [];
  d.attrs = { Vigor: 1 };
  const commit = buildCommitPayload(st, d, CORE_XP_TEMPLATE, ctx);
  assert.equal(commit.ok, true, (commit.errors || []).join('; '));
  assert.deepEqual(commit.patch.attrs, { Vigor: 1 });
  // a positive trait open: the trait slot as before
  assert.deepEqual(activeCategories(st, CORE_XP_TEMPLATE, null, { OPEN_POSITIVE_TRAITS: 3 }).map(c => c.id), ['skills', 'traits']);
});

test('point-buy: Learned bought gives two free abilities, then abilities cost points', () => {
  const st = defaultProgressionState(CORE_POINT_BUY_TEMPLATE);
  st.resources.points = 5; st.gates.rest_zone = true;
  const d = createDraft();
  d.traits = ['Learned'];
  d.abilities = ['Firebolt', 'Heal'];
  const ev = evaluateDraft(st, d, CORE_POINT_BUY_TEMPLATE);
  assert.equal(ev.valid, true, ev.errors.join('; '));
  assert.equal(ev.spent.points, 5, 'only the trait is paid');
  d.abilities.push('Blink');
  assert.equal(evaluateDraft(st, d, CORE_POINT_BUY_TEMPLATE).valid, false, 'a third ability costs 5 more');
});
