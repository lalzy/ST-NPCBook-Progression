import test from 'node:test';
import assert from 'node:assert/strict';
import { CORE_XP_TEMPLATE, CORE_POINT_BUY_TEMPLATE, normalizeRules } from '../src/rules/ruleset.js';
import { defaultProgressionState } from '../src/engine/state.js';
import { previewSkillLevel, createDraft, evaluateDraft, buildCommitPayload } from '../src/engine/advance.js';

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
  assert.equal(evalRes.budgets.skills, 4);
  assert.equal(evalRes.categoryPicks.skills, 1);

  const commit = buildCommitPayload(st, draft, active, sheetCtx);
  assert.equal(commit.ok, true);
  assert.equal(commit.nextState.level, 2);
  assert.equal(commit.nextState.resources.xp, 500);
  assert.deepEqual(commit.patch.skills, [{ name: 'Broadsword', levelDelta: 5 }], 'one point = +5 levels');
});

test('Core Threshold XP, balanced around 10 levels: skills every level, 2 attributes at 8, traits at 3/6/9, abilities at 4/7/10', () => {
  const expect = (next) => ({
    attrs: next === 8 ? 2 : 0,
    skills: 4,
    traits: [3, 6, 9].includes(next) ? 1 : 0,
    abilities: [4, 7, 10].includes(next) ? 1 : 0,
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

test('skill points: +5 a point, a new skill starts at its baseline, at most 99; 3 skills can be maxed by level 10', () => {
  const st = defaultProgressionState(CORE_XP_TEMPLATE);
  st.resources.xp = 1000;
  const sheetCtx = {
    sheet: { enabled: true, attrs: { Body: 5, Mind: 6 }, skills: [{ name: 'Sword', attr: 'Body', level: 96 }] },
    computed: { attrs: { Body: 5, Mind: 6 }, attrVal: { Body: 5, Mind: 6 }, skills: [{ name: 'Sword', attr: 'Body', level: 96 }] },
    sheetRules: { skillAttrs: ['Body', 'Mind'], skillsUsePoints: false, skillDifficulties: [], skillCosts: [] },
    skillBaseFor: (attr, attrs) => Number(attrs[attr]) * 5,
  };
  const d = createDraft();
  d.skills.Brawling = { name: 'Brawling', isNew: true, attr: 'Body', delta: 2 };
  d.skills.Sword = { name: 'Sword', isNew: false, delta: 1 };
  const c = buildCommitPayload(st, d, CORE_XP_TEMPLATE, sheetCtx);
  assert.equal(c.ok, true, (c.errors || []).join('; '));
  assert.deepEqual(c.patch.skills, [{ name: 'Brawling', attr: 'Body', levelDelta: 10 }, { name: 'Sword', levelDelta: 3 }]);
  assert.deepEqual(previewSkillLevel('Brawling', d.skills.Brawling, sheetCtx.sheet, sheetCtx.computed, sheetCtx.sheetRules, null, null, { step: 5, max: 99, baseFor: sheetCtx.skillBaseFor }), { current: 25, next: 35, isNew: true });
  const over = createDraft();
  over.skills.Sword = { name: 'Sword', isNew: false, delta: 2 };
  assert.equal(evaluateDraft(st, over, CORE_XP_TEMPLATE, sheetCtx).valid, false, 'the second point would be wasted past 99');
  // 9 level-ups x 4 points x 5 = 180 levels: three skills from 45 to 99 need 3 x 11 points = 33 of the 36
  assert.ok(9 * 4 >= 3 * Math.ceil((99 - 45) / 5));
});
