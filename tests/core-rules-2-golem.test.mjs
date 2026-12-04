// CORE-RULES-2.md (the pacifist's path): the Peacekeeper's three milestones. stone-vow (a Golem held 5 turns): the
// Part-golem, no going back; golemhood (held 10): the Golem, Unbroken and Monster; stone-vow-broken (the hold lost):
// Broken Vow, the ascension gone. Monster also comes with the Lich and the Maw. Every name here is made up.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CORE_XP_TEMPLATE, normalizeRules, validateRules } from '../src/rules/ruleset.js';
import { reachMilestone, milestoneFor } from '../src/engine/milestones.js';

const rules = () => normalizeRules(CORE_XP_TEMPLATE);
function sheet(traits, race = 'Human') {
  const s = { traits: [...traits], race, calls: [] };
  s.deps = {
    traitNames: () => [...s.traits],
    applyChanges: (key, p) => {
      s.calls.push(p);
      // the race's own traits come and go with it (the sheet's setRace)
      const RACE = { 'Part-golem': ['Sluggish', 'Part stone disfigurement', 'Clubbish hands', 'Half-stone'], Golem: ['Construct', 'Sluggish'] };
      if (p.race) { s.traits = s.traits.filter(t => !(RACE[s.race] || []).includes(t)); s.race = p.race; s.traits.push(...(RACE[p.race] || [])); }
      for (const t of p.traits?.add || []) if (!s.traits.includes(t)) s.traits.push(t);
      for (const t of p.traits?.remove || []) s.traits = s.traits.filter(x => x !== t);
      return { ok: true };
    },
    playCutscene: () => Promise.resolve(''),
  };
  return s;
}
const reach = (r, s, name) => reachMilestone(r, { name, key: 'n1', who: 'Bram' }, s.deps);

test('the rules validate; an unless may name several traits', () => {
  assert.deepEqual(validateRules(CORE_XP_TEMPLATE), []);
  const m = rules().milestones.find(x => x.signal === 'stone-vow');
  assert.deepEqual(m.unless, ['Half-stone', 'Unbroken']);
  assert.deepEqual(rules().milestones.find(x => x.signal === 'the-last-supper').unless, ['Devoured']);
});

test('held 5 then 10: Part-golem (for good), then the Golem with Unbroken and Monster; each once', () => {
  const r = rules();
  const s = sheet(['Pacifist', 'Disarm Specialist', 'Grappler', 'Peacekeeper']);
  assert.deepEqual(reach(r, s, 'golemhood'), null, 'not before the step');
  assert.deepEqual(reach(r, s, 'stone-vow'), { conditions: ['Part-golem'] });
  assert.equal(s.race, 'Part-golem');
  assert.ok(s.traits.includes('Half-stone') && s.traits.includes('Peacekeeper'));
  assert.equal(reach(r, s, 'stone-vow'), null, 'no second step');
  assert.deepEqual(reach(r, s, 'golemhood'), { conditions: ['Golemhood'] });
  assert.equal(s.race, 'Golem');
  assert.ok(s.traits.includes('Unbroken') && s.traits.includes('Monster'));
  assert.ok(!s.traits.includes('Half-stone') && !s.traits.includes('Clubbish hands'));
  assert.equal(reach(r, s, 'stone-vow'), null, 'a golem never steps back to part golem');
  assert.equal(reach(r, s, 'stone-vow-broken'), null);
});

test('the hold lost after the step: Broken Vow, still part golem, the ascension gone for good', () => {
  const r = rules();
  const s = sheet(['Pacifist', 'Disarm Specialist', 'Grappler', 'Peacekeeper']);
  reach(r, s, 'stone-vow');
  assert.deepEqual(reach(r, s, 'stone-vow-broken'), { conditions: [] });
  assert.ok(s.traits.includes('Broken Vow'));
  assert.equal(s.race, 'Part-golem');
  assert.equal(reach(r, s, 'golemhood'), null);
  assert.equal(reach(r, s, 'stone-vow'), null);
});

test('Monster comes with every monstrous ascension: the Lich, the Maw and the Golem; max level counts Unbroken', () => {
  const r = rules();
  for (const sig of ['the-ritual', 'the-last-supper', 'golemhood']) assert.ok(r.milestones.find(m => m.signal === sig).changes.traits.add.includes('Monster'), sig);
  assert.match(String(r.maxLevel), /\{TRAIT_Unbroken\}/);
  assert.ok(milestoneFor(r, 'stone-vow', ['Peacekeeper']));
});
