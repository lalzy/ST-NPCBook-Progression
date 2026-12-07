// An ascension's Experience (CORE-RULES-2.md): every ascension milestone grants exactly what level 11 costs (milestone
// grant), so the character can take level 11 at once. Not the Part-golem (the ascension lost).
import test from 'node:test';
import assert from 'node:assert/strict';
import { CORE_XP_TEMPLATE, normalizeRules } from '../../src/rules/ruleset.js';
import { defaultProgressionState, evaluateReadiness, normalizeProgressionState } from '../../src/engine/state.js';
import { reachMilestone, applyNarrative } from '../../src/engine/milestones.js';

const computed = (level, traitNames = []) => ({ level, attrs: {}, values: {}, traitNames });

test('every ascension grants exactly the Experience level 11 costs; the Part-golem none', () => {
  const r = normalizeRules(CORE_XP_TEMPLATE);
  const asc = { 'the-ritual': 'The Ritual', 'celestial-calling': 'Blessed Virgin', 'war-gods-trial': "War God's Trial", 'express-shipping': 'Mail order bride!', golemhood: 'Peacekeeper' };
  const after = { 'the-ritual': 'Lichdom', 'celestial-calling': 'Ascended', 'war-gods-trial': 'Incarnate', 'express-shipping': 'Living Doll', golemhood: 'Unbroken' };
  for (const [signal, trait] of Object.entries(asc)) {
    for (const had of [0, 3250, 12000]) {
      let saved = null;
      const st0 = { ...defaultProgressionState(r), resources: { xp: had } };
      const deps = {
        traitNames: () => [trait], applyChanges: () => ({ ok: true }), playCutscene: () => null,
        computed: () => computed(10, [trait, after[signal]]), getState: () => structuredClone(st0), setState: (k, s) => { saved = s; },
      };
      reachMilestone(r, { name: signal, key: 'user', who: 'Ash' }, deps);
      if (had >= 10000) { assert.equal(saved, null, `${signal}: it already has enough`); continue; }
      assert.equal(saved.resources.xp, 10000, signal);
      assert.equal(evaluateReadiness(saved, r, computed(10, [after[signal]])).ready, true, `${signal}: level 11 is open`);
    }
  }
  let saved = null;
  reachMilestone(r, { name: 'part-golem', key: 'user', who: 'Ash' }, { traitNames: () => ['Peacekeeper'], applyChanges: () => ({ ok: true }), computed: () => computed(10), getState: () => defaultProgressionState(r), setState: (k, s) => { saved = s; } });
  assert.equal(saved, null, 'the Part-golem: no ascension, no Experience');
});

test('a narrative ascension (the Maw) grants it on the progression the tracker holds', () => {
  const r = normalizeRules(CORE_XP_TEMPLATE);
  const data = normalizeProgressionState({ resources: { xp: 400 } }, r);
  data.narrative = { 'the-last-supper': ['arm', 'leg'] };
  let traits = ['The Last Supper'];
  const deps = {
    traitNames: () => traits, applyChanges: (k, p) => { if (p.traits?.add) traits = [...traits, ...p.traits.add]; return { ok: true }; }, playCutscene: () => null,
    computed: () => computed(10, traits), getState: () => { throw new Error('not read: the tracker holds it'); }, setState: () => { throw new Error('not written: the tracker writes it'); },
  };
  assert.equal(applyNarrative(r, data, { self_devoured: 'leg' }, { key: 'n1', who: 'Ash', texts: ['Ash gnaws on his own left leg.'] }, deps), true);
  assert.equal(data.resources.xp, 10000);
});
