import test from 'node:test';
import assert from 'node:assert/strict';
import { CORE_XP_TEMPLATE, CORE_POINT_BUY_TEMPLATE, normalizeRules } from '../../src/rules/ruleset.js';
import { defaultProgressionState } from '../../src/engine/state.js';
import { previewSkillLevel, createDraft, evaluateDraft, buildCommitPayload, describeWaitingAdvancement } from '../../src/engine/advance.js';

test('reproduces exact debug snapshot: User at 1500 XP with Broadsword (pts: 20, level: 16) advances cleanly', () => {
  const st = {
    version: 1,
    level: 1,
    resources: { xp: 1500 },
    totals: { xp: 1500 },
    gates: {},
    advancements: 0,
    history: [],
  };

  const sheetCtx = {
    sheet: {
      enabled: true,
      attrs: { Vigor: 5, Acuity: 5, Guile: 5, ST: 15, DX: 14, IQ: 10, HT: 10 },
      skills: [{ name: 'Broadsword', attr: 'DX', diff: 'A', pts: 20, level: 16 }],
    },
    computed: {
      level: 1,
      attrs: { Vigor: 5, Acuity: 5, Guile: 5, ST: 15, DX: 14, IQ: 10, HT: 10 },
      skills: [{ name: 'Broadsword', attr: 'DX', diff: 'A', pts: 20, level: 16 }],
    },
    sheetRules: {
      attributes: [{ key: 'DX', label: 'DX' }],
      skillAttrs: ['DX'],
      skillsUsePoints: false,
      skillDifficulties: [],
      skillCosts: [],
    },
  };

  const draft = createDraft();
  draft.skills['Broadsword'] = { name: 'Broadsword', isNew: false, delta: 20 };

  // Pass already-normalized rules (as advanceModal.js does)
  const active = normalizeRules(CORE_XP_TEMPLATE);
  const evalRes = evaluateDraft(st, draft, active, sheetCtx);
  assert.equal(evalRes.valid, true, `Unexpected errors: ${evalRes.errors.join('; ')}`);
  assert.deepEqual(evalRes.errors, []);
  assert.equal(evalRes.budgets.skills, 20);
  assert.equal(evalRes.categoryPicks.skills, 20);

  const commit = buildCommitPayload(st, draft, active, sheetCtx);
  assert.equal(commit.ok, true);
  assert.equal(commit.patch.level, 2, 'the sheet owns the level: the level-up raises it there');
  assert.equal(commit.nextState.level, 1, "Progression's own level is for characters without a sheet");
  assert.equal(commit.nextState.resources.xp, 500);
  assert.deepEqual(commit.patch.skills, [{ name: 'Broadsword', levelDelta: 20 }], 'one point = +1 level');
});

test('Core Threshold XP, balanced around 10 levels: the level table', () => {
  // skills 20/20/20/50/30/30/50/40/50 · 3 trait or spell · 4 trait · 5 attr or spell · 7 2 attrs
  // · 8 trait or spell · 9 attr or spell · 10 2 attrs and the Lv10 defining trait (CORE-RULES.md)
  const expect = (next) => ({
    attrs: [7, 10].includes(next) ? 2 : 0,
    choiceAttrs: [5, 9].includes(next) ? 1 : 0,
    choiceAbilities: [5, 9].includes(next) ? 1 : 0,
    skills: { 2: 20, 3: 20, 4: 20, 5: 50, 6: 30, 7: 30, 8: 50, 9: 40, 10: 50 }[next],
    traits: next === 4 ? 1 : 0,
    choiceTraits: [3, 8].includes(next) ? 1 : 0,
    level10Traits: next === 10 ? 1 : 0,
    choiceTraitAbilities: [3, 8].includes(next) ? 1 : 0,
  });
  for (let lvl = 1; lvl <= 9; lvl++) {
    const st = defaultProgressionState(CORE_XP_TEMPLATE);
    st.level = lvl;
    st.resources.xp = lvl * 1000;
    const res = evaluateDraft(st, createDraft(), CORE_XP_TEMPLATE);
    const e = expect(lvl + 1);
    for (const k of Object.keys(e)) assert.equal(res.budgets[k] ?? 0, e[k], `${lvl} -> ${lvl + 1}: ${k}`);
  }
  assert.equal(normalizeRules(CORE_XP_TEMPLATE).maxLevel, '10 + 2 * min(1, {TRAIT_Lichdom} + {TRAIT_Ascended} + {TRAIT_Incarnate} + {TRAIT_Living_Doll} + {TRAIT_Devoured} + {TRAIT_Unbroken} + {TRAIT_Lycanthropy})', 'level 10 the last (12 for a lich or a celestial: batch14.test.mjs)');
});

test('skill points: +1 a point, a new skill costs 1 point and starts at its baseline, at most 99', () => {
  const st = defaultProgressionState(CORE_XP_TEMPLATE);
  st.resources.xp = 1000;
  const sheetCtx = {
    sheet: { enabled: true, attrs: { Vigor: 5, Acuity: 6 }, skills: [{ name: 'Sword', attr: 'Vigor', level: 96 }] },
    computed: { attrs: { Vigor: 5, Acuity: 6 }, attrVal: { Vigor: 5, Acuity: 6 }, skills: [{ name: 'Sword', attr: 'Vigor', level: 96 }] },
    sheetRules: { skillAttrs: ['Vigor', 'Acuity'], skillsUsePoints: false, skillDifficulties: [], skillCosts: [] },
    skillBaseFor: (attr, attrs) => Number(attrs[attr]) * 5,
  };
  const opts = { step: 1, max: 99, baseFor: sheetCtx.skillBaseFor, newCost: 1 };
  const prev = (name, delta, isNew) => previewSkillLevel(name, { name, isNew, attr: 'Vigor', delta }, sheetCtx.sheet, sheetCtx.computed, sheetCtx.sheetRules, null, null, opts);
  assert.deepEqual(prev('Brawling', 1, true), { current: 25, next: 25, isNew: true }, '1 point learns it at its baseline');
  assert.deepEqual(prev('Brawling', 6, true), { current: 25, next: 30, isNew: true }, 'each point after that +1');
  const d = createDraft();
  d.skills.Brawling = { name: 'Brawling', isNew: true, attr: 'Vigor', delta: 17 };
  d.skills.Sword = { name: 'Sword', isNew: false, delta: 3 };
  const c = buildCommitPayload(st, d, CORE_XP_TEMPLATE, sheetCtx);
  assert.equal(c.ok, true, (c.errors || []).join('; '));
  assert.deepEqual(c.patch.skills, [{ name: 'Brawling', attr: 'Vigor', levelDelta: 16 }, { name: 'Sword', levelDelta: 3 }]);
  assert.equal(c.summary.spent.xp ?? 0, 0);
  assert.equal(c.summary.categoryPicks.skills, 20);
  const over = createDraft();
  over.skills.Sword = { name: 'Sword', isNew: false, delta: 4 };
  assert.equal(evaluateDraft(st, over, CORE_XP_TEMPLATE, sheetCtx).valid, false, 'the fourth point would go past 99');
  const tooMany = createDraft();
  tooMany.skills.Brawling = { name: 'Brawling', isNew: true, attr: 'Vigor', delta: 21 };
  assert.equal(evaluateDraft(st, tooMany, CORE_XP_TEMPLATE, sheetCtx).valid, false, '20 points at level 2');
  // with the Character Sheet's Core rules (30 skill points at level 1): 30 + 20+20+20+50+30+30+50+40+50 = 340
  assert.equal(30 + [20, 20, 20, 50, 30, 30, 50, 40, 50].reduce((a, b) => a + b, 0), 340);
});

/** The Core skill points of the level-up to `next`. */
const SKILL_PTS = { 2: 20, 3: 20, 4: 20, 5: 50, 6: 30, 7: 30, 8: 50, 9: 40, 10: 50 };
/** A draft with the skill points of the level-up from `lvl` spent (Core: everything must be allocated). */
const withSkills = (lvl) => { const d = createDraft(); d.skills.Lore = { name: 'Lore', isNew: false, delta: SKILL_PTS[lvl + 1] }; return d; };

const at = (lvl) => { const st = defaultProgressionState(CORE_XP_TEMPLATE); st.level = lvl; st.resources.xp = lvl * 1000; return st; };
const withSkillsN = (n) => { const d = createDraft(); d.skills.Lore = { name: 'Lore', isNew: false, delta: n }; return d; };

test('levels 5 and 9: +1 attribute or +1 spell (one pool)', () => {
  for (const lvl of [4, 8]) {
    const st = at(lvl);
    assert.deepEqual(describeWaitingAdvancement(st, CORE_XP_TEMPLATE).lines, ['+1 Attribute or Spell', `+${SKILL_PTS[lvl + 1]} Skill Points`]);
    const attr = withSkills(lvl);
    attr.attrs.Vigor = 1;
    assert.equal(evaluateDraft(st, attr, CORE_XP_TEMPLATE).valid, true, `+1 attribute at ${lvl + 1}`);
    const spell = withSkills(lvl);
    spell.abilities = ['Fireball'];
    assert.equal(evaluateDraft(st, spell, CORE_XP_TEMPLATE).valid, true, `+1 spell at ${lvl + 1}`);
    const both = withSkills(lvl);
    both.attrs.Vigor = 1;
    both.abilities = ['Fireball'];
    assert.equal(evaluateDraft(st, both, CORE_XP_TEMPLATE).valid, false, 'one or the other');
  }
});

test('levels 3 and 8: +1 trait or +1 spell; 7 +2 attributes; 10 +2 attributes and the Lv10 trait; 6 30 skill points only', () => {
  for (const lvl of [2, 7]) {
    assert.deepEqual(describeWaitingAdvancement(at(lvl), CORE_XP_TEMPLATE).lines, [`+${SKILL_PTS[lvl + 1]} Skill Points`, '+1 Trait or Spell']);
    const tr = withSkills(lvl);
    tr.traits = ['Alert'];
    assert.equal(evaluateDraft(at(lvl), tr, CORE_XP_TEMPLATE).valid, true, `a trait at ${lvl + 1}: ${evaluateDraft(at(lvl), tr, CORE_XP_TEMPLATE).errors}`);
    const ab = withSkills(lvl);
    ab.abilities = ['Fireball'];
    assert.equal(evaluateDraft(at(lvl), ab, CORE_XP_TEMPLATE).valid, true, `a spell at ${lvl + 1}`);
    const both = withSkills(lvl);
    both.traits = ['Alert'];
    both.abilities = ['Fireball'];
    assert.equal(evaluateDraft(at(lvl), both, CORE_XP_TEMPLATE).valid, false, 'one or the other');
  }
  const seven = withSkills(6);
  seven.attrs.Acuity = 2;
  assert.equal(evaluateDraft(at(6), seven, CORE_XP_TEMPLATE).valid, true, '+2 attributes at 7');
  const ten = withSkills(9);
  ten.attrs.Vigor = 2;
  ten.traits = ['Alert'];
  assert.equal(evaluateDraft(at(9), ten, CORE_XP_TEMPLATE).valid, true, `+2 attributes and the Lv10 trait at 10: ${evaluateDraft(at(9), ten, CORE_XP_TEMPLATE).errors}`);
  assert.equal(evaluateDraft(at(5), withSkillsN(30), CORE_XP_TEMPLATE).valid, true, '30 skill points at 6');
  assert.deepEqual(describeWaitingAdvancement(at(5), CORE_XP_TEMPLATE).lines, ['+30 Skill Points']);
  assert.deepEqual(describeWaitingAdvancement(at(1), CORE_XP_TEMPLATE).lines, ['+20 Skill Points']);
});

test('a level-up takes positive traits only (negative ones are for making the character)', () => {
  const ctx = { traitKind: (n) => (n === 'Clumsy' ? 'negative' : 'positive') };
  const neg = withSkills(3);
  neg.traits = ['Clumsy'];
  const res = evaluateDraft(at(3), neg, CORE_XP_TEMPLATE, ctx);
  assert.equal(res.valid, false);
  assert.ok(res.errors.some(e => /Clumsy.*negative/.test(e)), res.errors.join('; '));
  const pos = withSkills(3);
  pos.traits = ['Alert'];
  assert.equal(evaluateDraft(at(3), pos, CORE_XP_TEMPLATE, ctx).valid, true);
  assert.deepEqual(normalizeRules(CORE_XP_TEMPLATE).categories.find(c => c.id === 'traits').entryKinds, ['positive']);
});

test('Core: nothing carries over, so everything given must be allocated before the advance is confirmed', () => {
  const st = defaultProgressionState(CORE_XP_TEMPLATE);
  st.level = 3;
  st.resources.xp = 3000;
  const d = createDraft();
  d.skills.Lore = { name: 'Lore', isNew: false, delta: 15 };
  const res = evaluateDraft(st, d, CORE_XP_TEMPLATE);
  assert.equal(res.valid, false);
  assert.deepEqual(res.errors, ['Skills: 5 Skill Point left to allocate.', 'Traits: 1 Trait left to allocate.']);
  d.skills.Lore.delta = 20;
  d.traits = ['Alert'];
  const c = buildCommitPayload(st, d, CORE_XP_TEMPLATE);
  assert.equal(c.ok, true, (c.errors || []).join('; '));
  assert.deepEqual(c.nextState.banked, {});
});

test('carryOver: what is not allocated is kept for the next advance, even in a category closed then', () => {
  const rules = { ...CORE_XP_TEMPLATE, carryOver: true };
  let st = defaultProgressionState(rules);
  st.level = 3;
  st.resources.xp = 3000;
  const d = createDraft();
  d.skills.Lore = { name: 'Lore', isNew: false, delta: 10 };
  const c = buildCommitPayload(st, d, rules);
  assert.equal(c.ok, true, (c.errors || []).join('; '));
  assert.deepEqual(c.nextState.banked, { skills: 10, traits: 1 });
  st = c.nextState;
  st.resources.xp = 4000;
  const res = evaluateDraft(st, createDraft(), rules);
  assert.equal(res.budgets.skills, 60, '50 + 10 kept');
  assert.equal(res.budgets.traits, 1, 'the trait kept from level 4, though level 5 gives none');
  assert.deepEqual(describeWaitingAdvancement(st, rules).lines, ['+1 Attribute or Spell', '+60 Skill Points', '+1 Trait']);
  assert.equal(normalizeRules(CORE_POINT_BUY_TEMPLATE).carryOver, true);
  assert.equal(normalizeRules(CORE_XP_TEMPLATE).carryOver, false);
});

test('Quick Study: +10 skill points on each level-up while the sheet has the trait ({TRAIT_Quick_Study})', () => {
  const st = defaultProgressionState(CORE_XP_TEMPLATE);
  st.resources.xp = 1000;
  assert.equal(evaluateDraft(st, createDraft(), CORE_XP_TEMPLATE, { computed: { traitNames: ['Alert'] } }).budgets.skills, 20);
  assert.equal(evaluateDraft(st, createDraft(), CORE_XP_TEMPLATE, { computed: { traitNames: ['Quick Study'] } }).budgets.skills, 30);
});

test('max level: no advance waits', () => {
  const st = defaultProgressionState(CORE_XP_TEMPLATE);
  st.level = 10;
  st.resources.xp = 99999;
  assert.equal(evaluateDraft(st, createDraft(), CORE_XP_TEMPLATE).valid, false);
});
