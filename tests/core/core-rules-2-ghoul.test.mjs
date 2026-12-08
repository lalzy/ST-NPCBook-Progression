// CORE-RULES-2.md (the ghoul's path): The Last Supper's narrative milestone. The story reports each limb the ghoul cut
// off itself and ate ("self_devoured"); three of them, having had all four limbs, make it the Maw. Never in a fight.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CORE_XP_TEMPLATE, normalizeRules, validateRules } from '../../src/rules/ruleset.js';
import { normalizeProgressionState } from '../../src/engine/state.js';
import { applyNarrative, narrativeKeys, narrativeInstructions, milestoneFor, matchedSteps } from '../../src/engine/milestones.js';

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
  assert.deepEqual(narrativeKeys(r), ['self_devoured', 'devoured_human'], 'the Maw\'s and the Fenrir\'s (Feral) narrative keys');
  assert.equal(narrativeInstructions(r, [{ name: 'Mara', traitNames: ['Gourmet'] }]), '', 'nobody with the trait: nothing told');
  const told = narrativeInstructions(r, [{ name: 'Grub', traitNames: ['The Last Supper'] }, { name: 'Mara', traitNames: [] }]);
  assert.match(told, /Grub/);
  assert.doesNotMatch(told, /Mara/);
  assert.equal(narrativeInstructions(r, [{ name: 'Grub', traitNames: ['The Last Supper', 'Devoured'] }]), '', 'the Maw: never again');
});

/** One reply for Grub: the story text and the tracker's report of the limb. */
const said = (limb, who = 'Grub') => ({ texts: [`${who} cuts it off and eats ${who === 'I' ? 'my' : 'his own'} ${limb}.`] });

test('the state machine: a limb counts only when the messages say it ate its own AND the tracker reports it', () => {
  const r = rules();
  const m = r.milestones.find(x => x.signal === 'the-last-supper');
  assert.equal(m.narrative.confirm, 'both');
  assert.deepEqual(matchedSteps(m.narrative, ['I eat my arm']).map(v => v.value), ['arm'], '"I eat my arm": step arm eaten');
  assert.deepEqual(matchedSteps(m.narrative, ['Grub devours his own severed left leg.']).map(v => v.value), ['leg']);
  assert.deepEqual(matchedSteps(m.narrative, ['I eat his arm', 'Grub eats the guard\'s leg', 'I cut off my arm']), [], 'not its own, or not eaten');
  const s = sheet(['Gourmet', 'Endless Hunger', 'The Last Supper']);
  const st = normalizeProgressionState(null, r);
  assert.equal(applyNarrative(r, st, { self_devoured: 'arm' }, { key: 'n1', who: 'Grub' }, s.deps), false, 'the tracker alone: no');
  assert.equal(applyNarrative(r, st, { mood: 'calm' }, { key: 'n1', who: 'Grub', texts: ['I eat my arm'] }, s.deps), false, 'the message alone: no');
  assert.equal(applyNarrative(r, st, { self_devoured: 'leg' }, { key: 'n1', who: 'Grub', texts: ['I eat my arm'] }, s.deps), false, 'they must name the same limb');
  assert.equal(applyNarrative(r, st, { self_devoured: 'arm' }, { key: 'n1', who: 'Grub', texts: ['I eat my arm'] }, s.deps), true, 'both: the arm');
  assert.deepEqual(st.narrative['the-last-supper'], ['arm']);
});

test('one arm and both legs, its own: the Maw (the cutscene, the race, Devoured); each limb marks the sheet', () => {
  const r = rules();
  const s = sheet(['Gourmet', 'Endless Hunger', 'The Last Supper']);
  const st = normalizeProgressionState(null, r);
  assert.equal(applyNarrative(r, st, { self_devoured: 'left leg' }, { key: 'n1', who: 'Grub', ...said('left leg') }, s.deps), true);
  assert.deepEqual(st.narrative['the-last-supper'], ['leg']);
  assert.ok(s.traits.includes('Missing Leg'));
  applyNarrative(r, st, { self_devoured: 'right leg' }, { key: 'n1', who: 'Grub', ...said('right leg') }, s.deps);
  assert.deepEqual(st.narrative['the-last-supper'], ['leg', 'leg']);
  assert.equal(s.race, undefined, 'two limbs: not yet');
  applyNarrative(r, st, { self_devoured: 'its left arm' }, { key: 'n1', who: 'Grub', ...said('left arm') }, s.deps);
  assert.equal(s.race, 'Maw');
  assert.ok(s.traits.includes('Devoured') && s.traits.includes('The Last Supper'), 'keeps The Last Supper');
  assert.ok(!s.traits.includes('Missing Arm') && !s.traits.includes('Missing Leg'), 'no limbs left to miss');
  assert.ok(s.calls.some(c => c[0] === 'cutscene' && /Grub/.test(c[1].prompt)));
  assert.deepEqual(st.narrative['the-last-supper'], []);
  // the Maw: no further steps
  const before = s.calls.length;
  assert.equal(applyNarrative(r, st, { self_devoured: 'arm' }, { key: 'n1', who: 'Grub', ...said('arm') }, s.deps), false);
  assert.equal(s.calls.length, before);
});

test('it must have had all four limbs: a limb lost some other way starts the steps over; one arm and two legs at most', () => {
  const r = rules();
  const lost = sheet(['Gourmet', 'Endless Hunger', 'The Last Supper', 'Missing Arm']);
  const st = normalizeProgressionState(null, r);
  for (const x of ['leg', 'leg', 'arm']) applyNarrative(r, st, { self_devoured: x }, { key: 'u', who: 'Grub', ...said(x) }, lost.deps);
  assert.notEqual(lost.race, 'Maw', 'an arm was gone before: the steps never add up');
  // three legs can't be eaten, nor two arms
  const s = sheet(['Gourmet', 'Endless Hunger', 'The Last Supper']);
  const st2 = normalizeProgressionState(null, r);
  for (const x of ['leg', 'leg', 'leg', 'arm', 'arm']) if (s.race !== 'Maw') applyNarrative(r, st2, { self_devoured: x }, { key: 'u', who: 'Grub', ...said(x) }, s.deps);
  assert.equal(s.race, 'Maw', 'the extra leg did nothing; the arm made it');
  const s2 = sheet(['Gourmet', 'Endless Hunger', 'The Last Supper']);
  const st4 = normalizeProgressionState(null, r);
  for (const x of ['arm', 'arm', 'leg']) applyNarrative(r, st4, { self_devoured: x }, { key: 'u', who: 'Grub', ...said(x) }, s2.deps);
  assert.deepEqual(st4.narrative['the-last-supper'], ['arm', 'leg'], 'a second arm does not count');
  // without the trait: nothing
  const plain = sheet(['Gourmet']);
  const st3 = normalizeProgressionState(null, r);
  assert.equal(applyNarrative(r, st3, { self_devoured: 'leg' }, { key: 'u', who: 'Bo', ...said('leg', 'Bo') }, plain.deps), false);
  assert.equal(plain.calls.length, 0);
  // the steps live in the state (they roll back with swipes) and survive normalizing
  assert.deepEqual(normalizeProgressionState(JSON.parse(JSON.stringify(st4)), r).narrative['the-last-supper'], ['arm', 'leg']);
  assert.equal(milestoneFor(r, 'the-last-supper', ['The Last Supper', 'Devoured']), null);
});
