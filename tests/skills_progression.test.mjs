import test from 'node:test';
import assert from 'node:assert/strict';
import { CORE_XP_TEMPLATE, CORE_POINT_BUY_TEMPLATE, normalizeRules } from '../src/rules/ruleset.js';
import { defaultProgressionState } from '../src/engine/state.js';
import { previewSkillLevel, createDraft, evaluateDraft, buildCommitPayload, describeWaitingAdvancement } from '../src/engine/advance.js';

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
      attrs: { Body: 5, Mind: 5, Personality: 5, ST: 15, DX: 14, IQ: 10, HT: 10 },
      skills: [{ name: 'Broadsword', attr: 'DX', diff: 'A', pts: 20, level: 16 }],
    },
    computed: {
      attrs: { Body: 5, Mind: 5, Personality: 5, ST: 15, DX: 14, IQ: 10, HT: 10 },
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
  draft.skills['Broadsword'] = { name: 'Broadsword', isNew: false, delta: 1 };

  // Pass already-normalized rules (as advanceModal.js does)
  const active = normalizeRules(CORE_XP_TEMPLATE);
  const evalRes = evaluateDraft(st, draft, active, sheetCtx);
  assert.equal(evalRes.valid, true, `Unexpected errors: ${evalRes.errors.join('; ')}`);
  assert.deepEqual(evalRes.errors, []);
  assert.equal(evalRes.budgets.skills, 18);
  assert.equal(evalRes.categoryPicks.skills, 1);

  const commit = buildCommitPayload(st, draft, active, sheetCtx);
  assert.equal(commit.ok, true);
  assert.equal(commit.nextState.level, 2);
  assert.equal(commit.nextState.resources.xp, 500);
  assert.deepEqual(commit.patch.skills, [{ name: 'Broadsword', levelDelta: 1 }], 'one point = +1 level');
});

test('Core Threshold XP, balanced around 10 levels: skills every level, 2 attributes at 8, traits at 3/6/9, an ability or attribute at 4/7/10', () => {
  const expect = (next) => ({
    attrs: next === 8 ? 2 : 0,
    skills: 18,
    traits: [3, 6, 9].includes(next) ? 1 : 0,
    abilities: [4, 7, 10].includes(next) ? 1 : 0,
    milestoneAttrs: [4, 7, 10].includes(next) ? 1 : 0,
  });
  for (let lvl = 1; lvl <= 9; lvl++) {
    const st = defaultProgressionState(CORE_XP_TEMPLATE);
    st.level = lvl;
    st.resources.xp = lvl * 1000;
    const res = evaluateDraft(st, createDraft(), CORE_XP_TEMPLATE);
    const e = expect(lvl + 1);
    for (const k of Object.keys(e)) assert.equal(res.budgets[k] ?? 0, e[k], `${lvl} -> ${lvl + 1}: ${k}`);
  }
  assert.equal(normalizeRules(CORE_XP_TEMPLATE).maxLevel, 10);
});

test('skill points: +1 a point, a new skill costs 1 point and starts at its baseline, at most 99', () => {
  const st = defaultProgressionState(CORE_XP_TEMPLATE);
  st.resources.xp = 1000;
  const sheetCtx = {
    sheet: { enabled: true, attrs: { Body: 5, Mind: 6 }, skills: [{ name: 'Sword', attr: 'Body', level: 96 }] },
    computed: { attrs: { Body: 5, Mind: 6 }, attrVal: { Body: 5, Mind: 6 }, skills: [{ name: 'Sword', attr: 'Body', level: 96 }] },
    sheetRules: { skillAttrs: ['Body', 'Mind'], skillsUsePoints: false, skillDifficulties: [], skillCosts: [] },
    skillBaseFor: (attr, attrs) => Number(attrs[attr]) * 5,
  };
  const opts = { step: 1, max: 99, baseFor: sheetCtx.skillBaseFor, newCost: 1 };
  const prev = (name, delta, isNew) => previewSkillLevel(name, { name, isNew, attr: 'Body', delta }, sheetCtx.sheet, sheetCtx.computed, sheetCtx.sheetRules, null, null, opts);
  assert.deepEqual(prev('Brawling', 1, true), { current: 25, next: 25, isNew: true }, '1 point learns it at its baseline');
  assert.deepEqual(prev('Brawling', 6, true), { current: 25, next: 30, isNew: true }, 'each point after that +1');
  const d = createDraft();
  d.skills.Brawling = { name: 'Brawling', isNew: true, attr: 'Body', delta: 6 };
  d.skills.Sword = { name: 'Sword', isNew: false, delta: 3 };
  const c = buildCommitPayload(st, d, CORE_XP_TEMPLATE, sheetCtx);
  assert.equal(c.ok, true, (c.errors || []).join('; '));
  assert.deepEqual(c.patch.skills, [{ name: 'Brawling', attr: 'Body', levelDelta: 5 }, { name: 'Sword', levelDelta: 3 }]);
  assert.equal(c.summary.spent.xp ?? 0, 0);
  assert.equal(c.summary.categoryPicks.skills, 9);
  const over = createDraft();
  over.skills.Sword = { name: 'Sword', isNew: false, delta: 4 };
  assert.equal(evaluateDraft(st, over, CORE_XP_TEMPLATE, sheetCtx).valid, false, 'the fourth point would go past 99');
  const tooMany = createDraft();
  tooMany.skills.Brawling = { name: 'Brawling', isNew: true, attr: 'Body', delta: 19 };
  assert.equal(evaluateDraft(st, tooMany, CORE_XP_TEMPLATE, sheetCtx).valid, false, '18 points a level');
  // 9 level-ups x 18 = 162 points: two skills from 25 to 99 take 2 x 74 = 148, 14 left over
  assert.equal(9 * 18 - 2 * (99 - 25), 14);
});

test('levels 4, 7 and 10: one milestone, an ability or +1 attribute (shared pool)', () => {
  for (const lvl of [3, 6, 9]) {
    const st = defaultProgressionState(CORE_XP_TEMPLATE);
    st.level = lvl;
    st.resources.xp = lvl * 1000;
    assert.deepEqual(describeWaitingAdvancement(st, CORE_XP_TEMPLATE).lines, ['+1 Attribute or Ability', '+18 Skill Points']);
    const attr = createDraft();
    attr.attrs.Body = 1;
    assert.equal(evaluateDraft(st, attr, CORE_XP_TEMPLATE).valid, true, `+1 attribute at ${lvl + 1}`);
    const spell = createDraft();
    spell.abilities = ['Fireball'];
    assert.equal(evaluateDraft(st, spell, CORE_XP_TEMPLATE).valid, true, `+1 ability at ${lvl + 1}`);
    const both = createDraft();
    both.attrs.Body = 1;
    both.abilities = ['Fireball'];
    assert.equal(evaluateDraft(st, both, CORE_XP_TEMPLATE).valid, false, 'one or the other');
    const two = createDraft();
    two.attrs.Body = 1;
    two.attrs.Mind = 1;
    assert.equal(evaluateDraft(st, two, CORE_XP_TEMPLATE).valid, false, 'one attribute');
  }
  const st = defaultProgressionState(CORE_XP_TEMPLATE);
  st.level = 7;
  st.resources.xp = 7000;
  const two = createDraft();
  two.attrs.Body = 2;
  assert.equal(evaluateDraft(st, two, CORE_XP_TEMPLATE).valid, true, 'level 8 still gives +2 attributes');
});
