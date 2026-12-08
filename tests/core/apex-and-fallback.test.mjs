import test from 'node:test';
import assert from 'node:assert/strict';
import { CORE_XP_TEMPLATE } from '../../src/rules/ruleset.js';
import { normalizeProgressionState } from '../../src/engine/state.js';
import { activeCategories, evaluateDraft, createDraft, buildCommitPayload } from '../../src/engine/advance.js';
import { classifySkillCategory, planLevel10Reachability } from '../../src/engine/apex.js';

const CORE = CORE_XP_TEMPLATE;

function stateAtLevel(level) {
  const st = normalizeProgressionState({ level, resources: { xp: 999999 }, totals: { xp: 999999 } }, CORE);
  return st;
}

test('Level-up fallback: Lv3, Lv9, Lv11 fall back to +1 Attribute when no traits AND no spells are eligible', () => {
  for (const fromLvl of [2, 8, 10]) {
    const st = stateAtLevel(fromLvl);
    const sheetCtx = {
      computed: { level: fromLvl, attrs: { Vigor: 5, Acuity: 5, Guile: 5 }, traitNames: fromLvl >= 10 ? ['Ascended'] : [] },
      sheet: { attrs: { Vigor: 5, Acuity: 5, Guile: 5 }, skills: [], traits: fromLvl >= 10 ? [{ name: 'Ascended' }] : [], abilities: [] },
      sheetRules: { attributes: [{ key: 'Vigor' }, { key: 'Acuity' }, { key: 'Guile' }] },
      openTraits: { all: 0, positive: 0 },
      openAbilities: 0,
    };
    const ev = evaluateDraft(st, createDraft(), CORE, sheetCtx);
    const ids = ev.cats.map(c => c.id);
    assert.ok(!ids.includes('choiceTraits'), `Lv${fromLvl + 1} should not open choiceTraits when 0 open traits`);
    assert.ok(!ids.includes('choiceTraitAbilities'), `Lv${fromLvl + 1} should not open choiceTraitAbilities when 0 open abilities`);
    assert.ok(ids.includes('choiceTraitFallbackAttrs'), `Lv${fromLvl + 1} must open choiceTraitFallbackAttrs`);
    assert.equal(ev.budgets.choiceTraitFallbackAttrs, 1);

    // Committing +1 Vigor (plus skill points if <= 10) must succeed
    const d = createDraft();
    d.attrs.Vigor = 1;
    if (ev.budgets.skills) d.skills.Stealth = { name: 'Stealth', isNew: true, delta: ev.budgets.skills };
    const commit = buildCommitPayload(st, d, CORE, sheetCtx);
    assert.equal(commit.ok, true, `Lv${fromLvl + 1} fallback commit failed: ${commit.errors?.join('; ')}`);
  }
});

test('Level-up fallback: Lv5 and Lv8 hide empty Spell option when 0 spells are eligible, leaving Attribute open', () => {
  for (const fromLvl of [4, 7]) {
    const st = stateAtLevel(fromLvl);
    const sheetCtx = {
      computed: { level: fromLvl, attrs: { Vigor: 5, Acuity: 5, Guile: 5 }, traitNames: [] },
      openTraits: { all: 5, positive: 5 },
      openAbilities: 0,
    };
    const cats = activeCategories(st, CORE, sheetCtx.computed, { OPEN_POSITIVE_TRAITS: 5, OPEN_ABILITIES: 0 });
    assert.ok(cats.some(c => c.id === 'choiceAttrs'));
    assert.ok(!cats.some(c => c.id === 'choiceAbilities'));
  }
});

test('Level-up fallback: Lv12 grants 4 Attributes (2 base + 2 fallback) when 0 spells AND 0 traits are eligible', () => {
  const st = stateAtLevel(11);
  const sheetCtx = {
    computed: { level: 11, attrs: { Vigor: 8, Acuity: 8, Guile: 8 }, traitNames: ['Ascended'] },
    sheet: { attrs: { Vigor: 8, Acuity: 8, Guile: 8 }, skills: [], traits: [{ name: 'Ascended' }], abilities: [] },
    sheetRules: { attributes: [{ key: 'Vigor' }, { key: 'Acuity' }, { key: 'Guile' }] },
    openTraits: { all: 0, positive: 0 },
    openAbilities: 0,
  };
  const ev = evaluateDraft(st, createDraft(), CORE, sheetCtx);
  assert.ok(!ev.cats.some(c => c.id === 'lvl12Abilities'));
  assert.ok(!ev.cats.some(c => c.id === 'lvl12Traits'));
  assert.equal(ev.budgets.lvl12Attrs, 4);
});

test('classifySkillCategory separates combat, skills, and magic accurately', () => {
  assert.equal(classifySkillCategory({ name: 'One-Handed Swords', attr: 'Vigor' }), 'combat');
  assert.equal(classifySkillCategory({ name: 'Athletics', attr: 'Vigor', effects: 'dodge' }), 'combat');
  assert.equal(classifySkillCategory({ name: 'Stealth', attr: 'Vigor' }), 'skills');
  assert.equal(classifySkillCategory({ name: 'First Aid', attr: 'Acuity' }), 'skills');
  assert.equal(classifySkillCategory({ name: 'Fire Magic', attr: 'Acuity', color: '#e53935' }), 'magic');
});

test('planLevel10Reachability shows reachable traits with Quick-Fit and excludes impossible traits', () => {
  const sheet = {
    level: 9,
    attrs: { Vigor: 9, Acuity: 8, Guile: 6 },
    skills: [
      { name: 'Stealth', level: 88 },
      { name: 'Bows', level: 92 },
    ],
    traits: [],
  };
  const sheetRules = { attributes: [{ key: 'Vigor' }, { key: 'Acuity' }, { key: 'Guile' }] };
  const attrCat = CORE.categories.find(c => c.id === 'attrs');
  const skillCat = CORE.categories.find(c => c.id === 'skills');

  // Simple mock canAcquire checking Vigor/Acuity/Stealth/Bows/Strategist against base + patch
  const canAcquire = (_kind, entry, _vars, patch) => {
    const vig = sheet.attrs.Vigor + (patch?.attrs?.Vigor || 0);
    const acu = sheet.attrs.Acuity + (patch?.attrs?.Acuity || 0);
    const skMap = Object.fromEntries(sheet.skills.map(s => [s.name, s.level]));
    for (const s of patch?.skills || []) skMap[s.name] = (skMap[s.name] || 5) + (s.levelDelta || 0);
    if (entry.name === 'Assassin') return { allowed: vig >= 10 && acu >= 8 && (skMap.Stealth || 0) >= 99 };
    if (entry.name === 'Regenerating') return { allowed: vig >= 14 };
    if (entry.name === 'Keikaku') return { allowed: false }; // missing Strategist trait
    if (entry.name === 'Gangster') return { allowed: vig >= 8 && ((skMap.Bows || 0) >= 99 || (skMap.Throwing || 0) >= 99) };
    return { allowed: false };
  };

  const baseCtx = {
    sheet,
    computed: { level: 9, attrs: sheet.attrs, skills: sheet.skills },
    sheetRules,
    rules: CORE,
    sCtx: { sheet, computed: { level: 9, attrs: sheet.attrs, skills: sheet.skills }, sheetRules },
    evalVars: { Level: 10 },
    currentDraft: createDraft(),
    attrCat,
    skillCat,
    attrBudget: 2,
    skillBudget: 50,
    libSkills: [{ name: 'Stealth' }, { name: 'Bows' }, { name: 'Throwing' }],
    canAcquire,
  };

  // Reachable: Assassin (+1 Vigor, +11 Stealth)
  const assPlan = planLevel10Reachability({ name: 'Assassin', requires: 'Level == 10; Vigor >= 10; Acuity >= 8; skill: Stealth >= 99' }, baseCtx);
  assert.ok(assPlan, 'Assassin should be reachable');
  assert.equal(assPlan.fitDraft.attrs.Vigor, 1);
  assert.equal(assPlan.fitDraft.skills.Stealth.delta, 11);
  assert.deepEqual(assPlan.missingLabels, ['+1 Vigor', '+11 Stealth']);

  // Reachable OR-clause: Gangster picks Bows (+7) over Throwing (not owned)
  const gangPlan = planLevel10Reachability({ name: 'Gangster', requires: 'Level == 10; Vigor >= 8; skill: Bows >= 99 | skill: Throwing >= 99' }, baseCtx);
  assert.ok(gangPlan, 'Gangster should be reachable via Bows');
  assert.equal(gangPlan.fitDraft.skills.Bows.delta, 7);

  // Impossible stat gap: Regenerating (Vigor >= 14, needs +5 but budget is +2) -> null
  const regPlan = planLevel10Reachability({ name: 'Regenerating', requires: 'Level == 10; Vigor >= 14' }, baseCtx);
  assert.equal(regPlan, null, 'Regenerating is impossible and must NOT be shown');

  // Impossible missing trait: Keikaku -> null
  const keiPlan = planLevel10Reachability({ name: 'Keikaku', requires: 'Level == 10; Acuity >= 10; trait: Strategist' }, baseCtx);
  assert.equal(keiPlan, null, 'Keikaku is missing Strategist and must NOT be shown');
});
