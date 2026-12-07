// CORE-RULES-2.md (the pacifist's path): the Peacekeeper's two milestones. golemhood (a Golem held 10 turns): the Golem,
// Unbroken and Monster; part-golem (the hold broken at 5 to 9): the Part-golem for good, the ascension gone. Monster also
// comes with the Lich and the Maw. Every name here is made up.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CORE_XP_TEMPLATE, normalizeRules, validateRules } from '../../src/rules/ruleset.js';
import { reachMilestone, milestoneFor } from '../../src/engine/milestones.js';

const rules = () => normalizeRules(CORE_XP_TEMPLATE);
function sheet(traits, race = 'Human') {
  const s = { traits: [...traits], race, calls: [] };
  s.deps = {
    traitNames: () => [...s.traits],
    applyChanges: (key, p) => {
      s.calls.push(p);
      // the race's own traits come and go with it (the sheet's setRace)
      const RACE = { 'Part-golem': ['Sluggish', 'Part stone disfigurement', 'Clubbish hands'], Golem: ['Construct', 'Sluggish'] };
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
  for (const sig of ['golemhood', 'part-golem']) assert.deepEqual(rules().milestones.find(x => x.signal === sig).unless, ['Unbroken', 'Part stone disfigurement']);
  assert.deepEqual(rules().milestones.find(x => x.signal === 'the-last-supper').unless, ['Devoured']);
});

test('held 10: the Golem with Unbroken and Monster, keeps Peacekeeper; once, and never part golem after', () => {
  const r = rules();
  const s = sheet(['Pacifist', 'Disarm Specialist', 'Grappler', 'Peacekeeper']);
  assert.deepEqual(reach(r, s, 'golemhood'), { conditions: ['Golemhood'] });
  assert.equal(s.race, 'Golem');
  assert.ok(s.traits.includes('Unbroken') && s.traits.includes('Monster') && s.traits.includes('Peacekeeper'));
  assert.equal(reach(r, s, 'golemhood'), null);
  assert.equal(reach(r, s, 'part-golem'), null);
});

test('the hold broken at 5 to 9: the Part-golem for good; the ascension is gone (no golemhood after)', () => {
  const r = rules();
  const s = sheet(['Pacifist', 'Disarm Specialist', 'Grappler', 'Peacekeeper']);
  assert.deepEqual(reach(r, s, 'part-golem'), { conditions: ['Part-golem'] });
  assert.equal(s.race, 'Part-golem');
  assert.ok(s.traits.includes('Clubbish hands') && s.traits.includes('Part stone disfigurement'));
  assert.ok(!s.traits.includes('Monster'));
  assert.equal(reach(r, s, 'golemhood'), null);
  assert.equal(reach(r, s, 'part-golem'), null);
});

test('Monster comes with every monstrous ascension: the Lich, the Maw and the Golem; max level counts Unbroken', () => {
  const r = rules();
  for (const sig of ['the-ritual', 'the-last-supper', 'golemhood']) assert.ok(r.milestones.find(m => m.signal === sig).changes.traits.add.includes('Monster'), sig);
  assert.match(String(r.maxLevel), /\{TRAIT_Unbroken\}/);
  assert.ok(milestoneFor(r, 'golemhood', ['Peacekeeper']));
  assert.equal(milestoneFor(r, 'golemhood', ['Pacifist']), null, 'needs Peacekeeper');
});

test('the Golem can fight: its ascension takes Pacifist away and gives Mana-drained (no magic)', () => {
  const t = rules().milestones.find(m => m.signal === 'golemhood').changes.traits;
  assert.ok(t.remove.includes('Pacifist'));
  assert.ok(t.add.includes('Mana-drained'));
});
