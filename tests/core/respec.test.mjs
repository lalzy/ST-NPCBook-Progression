// The level 10 fallback's respec (CORE-RULES-2.md, rules.respecs): taking What a horrid mess on the level-up to 10 sends
// the character back to level 1 (the sheet's reset; this level-up's picks are not applied) with the Experience its
// levels cost. Once in a lifetime: taken again, it is Are you... Serious? instead.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CORE_XP_TEMPLATE, normalizeRules } from '../../src/rules/ruleset.js';
import { defaultProgressionState, normalizeProgressionState } from '../../src/engine/state.js';
import { buildCommitPayload, createDraft } from '../../src/engine/advance.js';

const MESS = 'What a horrid mess';
const draft = (traits) => ({ ...createDraft(), traits, skills: { Blades: { delta: 50 } }, attrs: { Vigor: 2 } });
const ctx = (level) => ({ computed: { level, attrs: {}, values: {}, traitNames: [] }, entryRequires: () => 'Level == 10; no other: Level == 10', traitKind: () => 'positive' });

test('What a horrid mess, the first time: reset to level 1, the Experience of levels 1 to 9 back, the picks not applied', () => {
  const r = normalizeRules(CORE_XP_TEMPLATE);
  assert.deepEqual(r.respecs, [{ trait: MESS, again: 'Are you... Serious?', grant: { xp: '{LEVEL} * ({LEVEL} - 1) * 500' } }]);
  const st = { ...defaultProgressionState(r), resources: { xp: 9200 }, advancements: 8, history: [{ fromLevel: 8, toLevel: 9 }] };
  const c = buildCommitPayload(st, draft([MESS]), CORE_XP_TEMPLATE, ctx(9));
  assert.equal(c.ok, true, (c.errors || []).join('\n'));
  assert.equal(c.respec, MESS);
  assert.deepEqual(c.patch, { reset: true });
  assert.equal(c.nextState.resources.xp, 9200 + 36000, 'levels 1 to 8 cost 36000; the 9200 it has pays for 9 to 10 again');
  assert.deepEqual(c.nextState.respecsUsed, [MESS]);
  assert.equal(c.nextState.advancements, 0);
  assert.deepEqual(normalizeProgressionState(c.nextState, r).respecsUsed, [MESS], 'kept');
});

test('taken again after the respec: Are you... Serious? in its place, an ordinary level-up', () => {
  const st = { ...defaultProgressionState(CORE_XP_TEMPLATE), resources: { xp: 9000 }, respecsUsed: [MESS] };
  const c = buildCommitPayload(st, draft([MESS]), CORE_XP_TEMPLATE, ctx(9));
  assert.equal(c.ok, true, (c.errors || []).join('\n'));
  assert.equal(c.respec, undefined);
  assert.deepEqual(c.patch.traits.add, ['Are you... Serious?']);
  assert.equal(c.patch.level, 10);
});
