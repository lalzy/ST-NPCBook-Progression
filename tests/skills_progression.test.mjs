import test from 'node:test';
import assert from 'node:assert/strict';
import { CORE_XP_TEMPLATE, CORE_POINT_BUY_TEMPLATE, normalizeRules } from '../src/rules/ruleset.js';
import { defaultProgressionState } from '../src/engine/state.js';
import { createDraft, evaluateDraft, buildCommitPayload } from '../src/engine/advance.js';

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
  assert.equal(evalRes.budgets.skills, 2);
  assert.equal(evalRes.categoryPicks.skills, 1);

  const commit = buildCommitPayload(st, draft, active, sheetCtx);
  assert.equal(commit.ok, true);
  assert.equal(commit.nextState.level, 2);
  assert.equal(commit.nextState.resources.xp, 500);
  assert.deepEqual(commit.patch.skills, [{ name: 'Broadsword', levelDelta: 1 }]);
});

test('Core Threshold XP grants 1 attribute budget on every even target level (1->2, 3->4, 5->6) and 0 on odd (2->3, 4->5)', () => {
  const expectedAttrBudget = {
    1: 1, // 1 -> 2 (even)
    2: 0, // 2 -> 3 (odd)
    3: 1, // 3 -> 4 (even)
    4: 0, // 4 -> 5 (odd)
    5: 1, // 5 -> 6 (even)
  };

  for (const [lvlStr, expBudget] of Object.entries(expectedAttrBudget)) {
    const lvl = Number(lvlStr);
    const st = defaultProgressionState(CORE_XP_TEMPLATE);
    st.level = lvl;
    st.resources.xp = lvl * 1000;

    const draft = createDraft();
    if (expBudget > 0) draft.attrs = { DX: 1 };
    else draft.skills['Broadsword'] = { name: 'Broadsword', isNew: false, delta: 1 };

    const res = evaluateDraft(st, draft, CORE_XP_TEMPLATE);
    assert.equal(res.valid, true, `Level ${lvl} -> ${lvl + 1} failed: ${res.errors.join('; ')}`);
    assert.equal(res.budgets.attrs ?? 0, expBudget, `Level ${lvl} -> ${lvl + 1} expected attrs budget ${expBudget}, got ${res.budgets.attrs}`);
  }
});
