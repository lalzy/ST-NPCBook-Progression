// Audited bug (changelog-2.md): levelMax caps the skill's own level, not the sheet's computed one (traits, armor).
import test from 'node:test';
import assert from 'node:assert/strict';
import { CORE_XP_TEMPLATE } from '../../src/rules/ruleset.js';
import { defaultProgressionState } from '../../src/engine/state.js';
import { previewSkillLevel, createDraft, evaluateDraft } from '../../src/engine/advance.js';

const ctxWith = (raw, computed) => ({
  sheet: { enabled: true, attrs: { Vigor: 5 }, skills: [{ name: 'Athletics', attr: 'Vigor', level: raw }] },
  computed: { attrs: { Vigor: 5 }, attrVal: { Vigor: 5 }, skills: [{ name: 'Athletics', attr: 'Vigor', level: computed }] },
  sheetRules: { skillAttrs: ['Vigor'], skillsUsePoints: false, skillDifficulties: [], skillCosts: [] },
  skillBaseFor: (attr, attrs) => Number(attrs[attr]) * 5,
});

test('levelMax 99: Plate (Athletics -15) does not let the raw level past 99, Nimble (+10) does not stop it at 89', () => {
  const st = defaultProgressionState(CORE_XP_TEMPLATE);
  st.resources.xp = 1000;
  const opts = (c) => ({ step: 1, max: 99, baseFor: c.skillBaseFor, newCost: 1 });
  const plate = ctxWith(97, 82);
  assert.deepEqual(previewSkillLevel('Athletics', { delta: 1 }, plate.sheet, plate.computed, plate.sheetRules, null, null, opts(plate)), { current: 97, next: 98, isNew: false });
  const past = createDraft(); past.skills.Athletics = { name: 'Athletics', isNew: false, delta: 3 };
  assert.ok(evaluateDraft(st, past, CORE_XP_TEMPLATE, plate).errors.some(e => /past its maximum/.test(e)), 'wearing plate: 97 + 3 is past 99');
  const nimble = ctxWith(89, 99);
  const up = createDraft(); up.skills.Athletics = { name: 'Athletics', isNew: false, delta: 5 };
  assert.ok(!evaluateDraft(st, up, CORE_XP_TEMPLATE, nimble).errors.some(e => /past its maximum/.test(e)), 'Nimble: 89 + 5 is 94, under 99');
});
