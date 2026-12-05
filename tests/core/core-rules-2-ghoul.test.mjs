// CORE-RULES-2.md (the ghoul's path): The Last Supper's narrative milestone. The story reports each limb the ghoul cut
// off itself and ate ("self_devoured"); three of them, having had all four limbs, make it the Maw. Never in a fight.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CORE_XP_TEMPLATE, normalizeRules, validateRules } from '../../src/rules/ruleset.js';
import { normalizeProgressionState } from '../../src/engine/state.js';
import { applyNarrative, narrativeKeys, narrativeInstructions, milestoneFor } from '../../src/engine/milestones.js';

const rules = () => normalizeRules(CORE_XP_TEMPLATE);

/** A pretend sheet: its traits change with the patches the milestone applies. */
function sheet(traits) {
  const s = { traits: [...traits], calls: [] };
  s.deps = {
    traitNames: () => [...s.traits],
    applyChanges: (key, p) => {
      s.calls.push(['patch', key, p]);
      for (const t of p.traits?.add || []) if (!s.traits.includes(t)) s.traits.push(t);
      for (const t of p.traits?.remove || []) s.traits = s.traits.filter(x => x !== t);
      if (p.race) s.race = p.race;
      return { ok: true };
    },
    playCutscene: (o) => { s.calls.push(['cutscene', o]); return Promise.resolve(''); },
  };
  return s;
}

test('the rules: a narrative milestone, its key and its instruction (only for those with The Last Supper)', () => {
  const r = rules();
  assert.deepEqual(validateRules(CORE_XP_TEMPLATE), []);
  const m = r.milestones.find(x => x.signal === 'the-last-supper');
  assert.equal(m.trait, 'The Last Supper');
  assert.equal(m.narrative.key, 'self_devoured');
  assert.equal(m.narrative.count, 3);
  assert.deepEqual(narrativeKeys(r), ['self_devoured']);
  assert.equal(narrativeInstructions(r, [{ name: 'Mara', traitNames: ['Gourmet'] }]), '', 'nobody with the trait: nothing told');
  const told = narrativeInstructions(r, [{ name: 'Grub', traitNames: ['The Last Supper'] }, { name: 'Mara', traitNames: [] }]);
  assert.match(told, /Grub/);
  assert.doesNotMatch(told, /Mara/);
  assert.equal(narrativeInstructions(r, [{ name: 'Grub', traitNames: ['The Last Supper', 'Devoured'] }]), '', 'the Maw: never again');
});

test('three limbs it cut off and ate: the Maw (the cutscene, the race, Devoured); each limb marks the sheet', () => {
  const r = rules();
  const s = sheet(['Gourmet', 'Endless Hunger', 'The Last Supper']);
  const st = normalizeProgressionState(null, r);
  assert.equal(applyNarrative(r, st, { self_devoured: 'left leg' }, { key: 'n1', who: 'Grub' }, s.deps), true);
  assert.deepEqual(st.narrative['the-last-supper'], ['leg']);
  assert.ok(s.traits.includes('Missing Leg'));
  applyNarrative(r, st, { self_devoured: 'right leg' }, { key: 'n1', who: 'Grub' }, s.deps);
  assert.deepEqual(st.narrative['the-last-supper'], ['leg', 'leg']);
  assert.equal(s.race, undefined, 'two limbs: not yet');
  applyNarrative(r, st, { self_devoured: 'its left arm' }, { key: 'n1', who: 'Grub' }, s.deps);
  assert.equal(s.race, 'Maw');
  assert.ok(s.traits.includes('Devoured') && s.traits.includes('The Last Supper'), 'keeps The Last Supper');
  assert.ok(!s.traits.includes('Missing Arm') && !s.traits.includes('Missing Leg'), 'no limbs left to miss');
  assert.ok(s.calls.some(c => c[0] === 'cutscene' && /Grub/.test(c[1].prompt)));
  assert.deepEqual(st.narrative['the-last-supper'], []);
  // the Maw: no further steps
  const before = s.calls.length;
  assert.equal(applyNarrative(r, st, { self_devoured: 'arm' }, { key: 'n1', who: 'Grub' }, s.deps), false);
  assert.equal(s.calls.length, before);
});

test('it must have had all four limbs: a limb lost some other way starts the steps over; at most two of each', () => {
  const r = rules();
  const lost = sheet(['Gourmet', 'Endless Hunger', 'The Last Supper', 'Missing Arm']);
  const st = normalizeProgressionState(null, r);
  for (const x of ['leg', 'leg', 'arm']) applyNarrative(r, st, { self_devoured: x }, { key: 'u', who: 'Grub' }, lost.deps);
  assert.notEqual(lost.race, 'Maw', 'an arm was gone before: the steps never add up');
  // three legs can't be eaten
  const s = sheet(['Gourmet', 'Endless Hunger', 'The Last Supper']);
  const st2 = normalizeProgressionState(null, r);
  for (const x of ['leg', 'leg', 'leg']) applyNarrative(r, st2, { self_devoured: x }, { key: 'u', who: 'Grub' }, s.deps);
  assert.deepEqual(st2.narrative['the-last-supper'], ['leg', 'leg']);
  // without the trait: nothing
  const plain = sheet(['Gourmet']);
  const st3 = normalizeProgressionState(null, r);
  assert.equal(applyNarrative(r, st3, { self_devoured: 'leg' }, { key: 'u', who: 'Bo' }, plain.deps), false);
  assert.equal(plain.calls.length, 0);
  // the steps live in the state (they roll back with swipes) and survive normalizing
  assert.deepEqual(normalizeProgressionState(JSON.parse(JSON.stringify(st2)), r).narrative['the-last-supper'], ['leg', 'leg']);
  assert.equal(milestoneFor(r, 'the-last-supper', ['The Last Supper', 'Devoured']), null);
});
