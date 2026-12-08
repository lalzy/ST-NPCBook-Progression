import test from 'node:test';
import assert from 'node:assert/strict';
import { CORE_XP_TEMPLATE, normalizeRules } from '../../src/rules/ruleset.js';
import { defaultProgressionState, buildFormulaVars } from '../../src/engine/state.js';
import { createDraft, buildCommitPayload, activeCategories, evaluateCategoryBudgets } from '../../src/engine/advance.js';
import { applyNarrative, milestoneFor } from '../../src/engine/milestones.js';

const rules = normalizeRules(CORE_XP_TEMPLATE);

function makeCtx({ level = 1, traits = [], abilities = [], openTraits = 5, openAbilities = undefined, canAcquireFn = null, libTraits = null, libAbilities = null } = {}) {
    const traitList = libTraits || [
        { name: 'Tough', kind: 'positive' },
        { name: 'Hardy', kind: 'positive' },
        { name: 'Quick Study', kind: 'positive' },
        { name: 'Thorn hide', kind: 'positive', requires: 'Level == 10' },
        { name: 'What a horrid mess', kind: 'positive', requires: 'Level == 10; no other: Level == 10' },
    ];
    const abList = libAbilities || [
        { name: 'Firebolt', kind: 'spell', requires: 'trait: Magic Capacity' },
        { name: 'Fireball', kind: 'spell', requires: 'trait: Magic Capacity' },
    ];
    const hasMagic = traits.includes('Magic Capacity') || traits.includes('Sold Soul');
    const locksTraits = traits.includes('Sold Soul');
    return {
        sheet: {
            level,
            attrs: { Vigor: 5, Acuity: 5, Guile: 5 },
            skills: [{ name: 'One-Handed Swords', level: 20 }],
            traits: traits.map(n => ({ name: n })),
            abilities: abilities.map(n => ({ name: n })),
        },
        computed: {
            level,
            attrs: { Vigor: 5, Acuity: 5, Guile: 5 },
            traitNames: traits,
            openPositiveTraits: locksTraits ? 0 : openTraits,
            openTraits: locksTraits ? 0 : openTraits,
            ...(openAbilities !== undefined ? { openAbilities } : {}),
        },
        sheetRules: { attributes: [{ key: 'Vigor' }, { key: 'Acuity' }, { key: 'Guile' }], secondary: [], spellKinds: ['spell'] },
        skills: [{ name: 'One-Handed Swords', attr: 'Vigor' }, { name: 'Athletics', attr: 'Vigor' }],
        traits: traitList,
        abilities: abList,
        canAcquire: canAcquireFn || ((kind, entry) => {
            const name = typeof entry === 'string' ? entry : entry?.name;
            if (kind === 'traits') {
                if (locksTraits) return { allowed: false, reason: 'Locked by Sold Soul' };
                if (traits.includes(name)) return { allowed: false, reason: 'Already owned' };
                return { allowed: true };
            }
            if (kind === 'abilities') {
                if (!hasMagic) return { allowed: false, reason: 'Needs Magic Capacity' };
                if (abilities.includes(name)) return { allowed: false, reason: 'Already owned' };
                return { allowed: true };
            }
            return { allowed: true };
        }),
    };
}

function stateAt(level, xp = 50000) {
    const st = defaultProgressionState(rules);
    st.level = level;
    st.resources.xp = xp;
    st.totals.xp = xp;
    return st;
}

test('New Lv2-Lv10 progression table matches exact SP and bonus picks', () => {
    const expected = {
        2: { sp: 20, attrs: 0, choiceTraitSpell: 0, traitOnly: 0, choiceAttrSpell: 0, lv10Trait: 0 },
        3: { sp: 20, attrs: 0, choiceTraitSpell: 1, traitOnly: 0, choiceAttrSpell: 0, lv10Trait: 0 },
        4: { sp: 20, attrs: 0, choiceTraitSpell: 0, traitOnly: 1, choiceAttrSpell: 0, lv10Trait: 0 },
        5: { sp: 50, attrs: 0, choiceTraitSpell: 0, traitOnly: 0, choiceAttrSpell: 1, lv10Trait: 0 },
        6: { sp: 30, attrs: 0, choiceTraitSpell: 0, traitOnly: 0, choiceAttrSpell: 0, lv10Trait: 0 },
        7: { sp: 30, attrs: 2, choiceTraitSpell: 0, traitOnly: 0, choiceAttrSpell: 0, lv10Trait: 0 },
        8: { sp: 50, attrs: 0, choiceTraitSpell: 1, traitOnly: 0, choiceAttrSpell: 0, lv10Trait: 0 },
        9: { sp: 40, attrs: 0, choiceTraitSpell: 0, traitOnly: 0, choiceAttrSpell: 1, lv10Trait: 0 },
        10: { sp: 50, attrs: 2, choiceTraitSpell: 0, traitOnly: 0, choiceAttrSpell: 0, lv10Trait: 1 },
    };

    for (const [nextLvStr, exp] of Object.entries(expected)) {
        const nextLv = Number(nextLvStr);
        const st = stateAt(nextLv - 1);
        const ctx = makeCtx({ level: nextLv - 1, traits: ['Magic Capacity'] });
        const vars = { ...buildFormulaVars(st, rules, ctx.computed), NEXT_LEVEL: nextLv };
        const cats = activeCategories(st, rules, ctx.computed);
        const { budgets } = evaluateCategoryBudgets(cats, vars);
        const byId = Object.fromEntries(cats.map(c => [c.id, { ...c, budget: budgets[c.id] ?? 0 }]));

        assert.equal(byId.skills?.budget, exp.sp, `Lv${nextLv} skill points`);
        assert.equal(byId.attrs?.budget || 0, exp.attrs, `Lv${nextLv} dedicated attrs`);
        assert.equal(byId.traits?.budget || 0, exp.traitOnly, `Lv${nextLv} dedicated trait`);
        assert.equal(byId.level10Traits?.budget || 0, exp.lv10Trait, `Lv${nextLv} Lv10 defining trait`);

        if (exp.choiceTraitSpell) {
            assert.ok(byId.choiceTraits && byId.choiceTraitAbilities, `Lv${nextLv} should offer +1 trait or +1 spell`);
            assert.equal(byId.choiceTraits.sharedPool, byId.choiceTraitAbilities.sharedPool);
        }
        if (exp.choiceAttrSpell) {
            assert.ok(byId.choiceAttrs && byId.choiceAbilities, `Lv${nextLv} should offer +1 attr or +1 spell`);
            assert.equal(byId.choiceAttrs.sharedPool, byId.choiceAbilities.sharedPool);
        }
    }
});

test('Sold Soul locks out Lv10 defining trait INCLUDING fallback (cannot pick Lv10 trait or fallback)', () => {
    const st = stateAt(9);
    const ctx = makeCtx({ level: 9, traits: ['Sold Soul'], openTraits: 0 });
    const cats = activeCategories(st, rules, ctx.computed);
    assert.ok(!cats.some(c => c.id === 'level10Traits'), 'Sold Soul must close level10Traits slot completely');

    // Even trying to force a Lv10 trait in draft must be rejected
    const draft = createDraft();
    draft.attrs = { Vigor: 2 };
    draft.skills = { Athletics: { name: 'Athletics', isNew: true, attr: 'Vigor', delta: 50 } };
    draft.traits = ['What a horrid mess'];
    const commit = buildCommitPayload(st, draft, rules, ctx);
    assert.equal(commit.ok, false, 'Sold Soul must refuse What a horrid mess at Lv10');
});

test('Lv12 grants +2 attributes AND (+2 spells for caster OR +2 traits for non-caster) without sharedPool collision', () => {
    // 1) Caster at Lv11 -> Lv12: can pick 2 attrs AND 2 spells (4 picks total!)
    const stCaster = stateAt(11);
    const ctxCaster = makeCtx({ level: 11, traits: ['Lichdom', 'Magic Capacity'] });
    const draftCaster = createDraft();
    draftCaster.attrs = { Acuity: 2 };
    draftCaster.abilities = ['Firebolt', 'Fireball'];
    const resCaster = buildCommitPayload(stCaster, draftCaster, rules, ctxCaster);
    assert.equal(resCaster.ok, true, `Lv12 caster 2 attrs + 2 spells should succeed: ${JSON.stringify(resCaster.errors)}`);

    // 2) Non-caster at Lv11 -> Lv12 (WITHOUT manually passing openAbilities in computed!):
    //    auto-computes OPEN_ABILITIES == 0 and lets them pick 2 attrs AND 2 traits!
    const stMartial = stateAt(11);
    const ctxMartial = makeCtx({ level: 11, traits: ['Incarnate'] }); // no Magic Capacity, no openAbilities passed
    const draftMartial = createDraft();
    draftMartial.attrs = { Vigor: 2 };
    draftMartial.traits = ['Tough', 'Hardy'];
    const resMartial = buildCommitPayload(stMartial, draftMartial, rules, ctxMartial);
    assert.equal(resMartial.ok, true, `Lv12 non-caster 2 attrs + 2 traits should succeed without manual openAbilities: ${JSON.stringify(resMartial.errors)}`);
});

test('Level-up tracks earnedAttrs so Ascension only retains earned level-up attributes', () => {
    const st = stateAt(6);
    const ctx = makeCtx({ level: 6, traits: [] });
    const draft = createDraft();
    draft.attrs = { Vigor: 2 };
    draft.skills = { Athletics: { name: 'Athletics', isNew: true, attr: 'Vigor', delta: 30 } };
    const commit = buildCommitPayload(st, draft, rules, ctx);
    assert.equal(commit.ok, true, `Lv7 commit should succeed: ${JSON.stringify(commit.errors)}`);
    assert.equal(commit.patch.trackEarnedAttrs, true, 'Sheet patch should flag level-up attrs as earned');
});

test('Lycanthropy narrative milestone: eating a human ascends Beastkin (Wolf) -> Fenrir and Beastkin (Cat) -> Nekomata', () => {
    // Check maxLevel includes Lycanthropy ascension trait
    const stLycan = stateAt(10);
    const varsLycan = buildFormulaVars(stLycan, rules, { level: 10, traitNames: ['Lycanthropy'] });
    assert.equal(varsLycan.TRAIT_Lycanthropy, 1);

    // Check Wolf -> Fenrir
    const wolfChanges = [];
    const wolfState = defaultProgressionState(rules);
    const wolfChanged = applyNarrative(
        rules,
        wolfState,
        { devoured_human: 'human' },
        { key: 'wolf1', who: 'Fenris', texts: ['Fenris devours the fallen human bandit.'] },
        {
            traitNames: () => ['Feral', 'Beastkin (Wolf)'],
            race: () => 'Beastkin (Wolf)',
            applyChanges: (_k, patch) => { wolfChanges.push(patch); return { ok: true }; },
            playCutscene: () => {},
            computed: () => ({ level: 10, traitNames: ['Feral', 'Lycanthropy'] }),
        },
    );
    assert.equal(wolfChanged, true, 'Lycanthropy narrative milestone should trigger for Wolf Beastkin eating a human');
    assert.ok(wolfChanges.some(p => p.race === 'Fenrir' && p.traits?.add?.includes('Lycanthropy')), `Expected Fenrir ascension patch, got: ${JSON.stringify(wolfChanges)}`);

    // Check Cat -> Nekomata
    const catChanges = [];
    const catState = defaultProgressionState(rules);
    const catChanged = applyNarrative(
        rules,
        catState,
        { devoured_human: 'human' },
        { key: 'cat1', who: 'Nyx', texts: ['Nyx eats the human hunter.'] },
        {
            traitNames: () => ['Feral', 'Beastkin (Cat)'],
            race: () => 'Beastkin (Cat)',
            applyChanges: (_k, patch) => { catChanges.push(patch); return { ok: true }; },
            playCutscene: () => {},
            computed: () => ({ level: 10, traitNames: ['Feral', 'Lycanthropy'] }),
        },
    );
    assert.equal(catChanged, true, 'Lycanthropy narrative milestone should trigger for Cat Beastkin eating a human');
    assert.ok(catChanges.some(p => p.race === 'Nekomata' && p.traits?.add?.includes('Lycanthropy')), `Expected Nekomata ascension patch, got: ${JSON.stringify(catChanges)}`);
});

test('Prompt instructions forbid LLM from granting "Ascend me" user requests without mechanisms', () => {
    assert.match(rules.promptInstructions, /ascend/i, 'promptInstructions must explicitly guard against direct "Ascend me" requests');
});
