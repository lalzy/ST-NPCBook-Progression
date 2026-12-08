// Helpers for the Level 10 Apex Two-Act Rite (reachability planning & quick-fit) and Skill Picker categorization.
import { createDraft, draftPatch, previewSkillLevel } from './advance.js';

const lc = (s) => String(s ?? '').trim().toLowerCase();

const COMBAT_SKILL_RE = /\b(sword|dagger|axe|mace|polearm|bow|crossbow|throw|brawl|shield|athletic|unarmed|melee|ranged|parry|dodge|combat|weapon|spear|staff|flail|club|hammer)/i;

/**
 * Categorize a library skill for the Level-Up Skill Picker modal:
 *   'magic'  — magic schools (name ends with "Magic", or has a school hex color)
 *   'combat' — weapon, defense, brawling, shield, athletics skills
 *   'skills' — general / social / utility / knowledge skills
 */
export function classifySkillCategory(sk) {
  if (!sk) return 'skills';
  const cat = lc(sk.category);
  if (cat === 'magic' || cat === 'spells' || cat === 'spell') return 'magic';
  if (cat === 'combat' || cat === 'weapon' || cat === 'weapons') return 'combat';
  if (cat === 'skills' || cat === 'general' || cat === 'social') return 'skills';
  const name = String(sk.name || '').trim();
  if (/ magic$/i.test(name) || /^#[0-9a-f]{6}$/i.test(String(sk.color || '').trim())) return 'magic';
  if (COMBAT_SKILL_RE.test(name) || /\b(dodge|parry|block)\b/i.test(String(sk.effects || ''))) return 'combat';
  return 'skills';
}

/**
 * Determine whether a Level 10 trait is an Ascension Key (unlocks Lv11-12 paths) vs a standard Defining Trait.
 */
export function isAscensionTrait(entry) {
  if (!entry) return false;
  if (entry.hidden) return true;
  const name = lc(typeof entry === 'string' ? entry : entry.name);
  return [
    'lycanthropy',
    'blessed virgin',
    'peacekeeper',
    'mail order bride!',
    'the last supper',
    "war god's trial",
    'the ritual',
  ].includes(name);
}

/** Mortal Level 10 Archetype titles (matches Character Sheet archetypes.js; Ascension traits are intentionally excluded). */
export const ARCHETYPE_TITLES = {
  'by the power of my quil!': 'Bard',
  'it is glowing!': 'Paladin',
  'death to all mages!': 'Mage-Slayer',
  'wild wild west': 'Deadshot',
  'archmage': 'Archmage',
  'assassin': 'Assassin',
  'not my table!': 'Sniper',
  'it was so fluffy...': 'Juggernaut',
  'bridge-cover': 'Vanguard',
  'let me just put that back...': 'Field Surgeon',
  'thorn-hide': 'Briarheart',
  'regenerating': 'Undying',
  'signature school (fire)': 'Pyromancer',
  'signature school (cold)': 'Cryomancer',
  'signature school (shock)': 'Stormcaller',
  'signature school (primal)': 'Druid',
  'signature school (arcane)': 'Arcanist',
  'signature school (necrotic)': 'Necromancer',
  'signature school (holy)': 'Priest',
  'commander': 'The Commander',
  'keikaku': 'Tactician',
  'killing monsters...': 'Monster Hunter',
  'mad science!': 'Alchemist',
  'the ancients!': 'Studious',
  'constantine': 'Vampire Slayer',
  'booom!': 'Madness Incarnate',
};

/**
 * Display Archetype title for a Level 10 trait, or null if it is an Ascension trait (ascended veto) or has no archetype title.
 */
export function archetypeTitleOf(entry) {
  if (!entry || isAscensionTrait(entry)) return null;
  const name = typeof entry === 'string' ? entry : entry.name;
  return ARCHETYPE_TITLES[lc(name)] || null;
}

/**
 * Given a Level 10 trait that is NOT currently unlocked with the staged draft, determine whether it COULD be unlocked
 * by reallocating the available Level 10 Attribute and Skill budgets (without violating any non-stat prerequisites).
 *
 * Returns null if impossible (must NOT be shown in Act II), or:
 *   { needAttrs, needSkills, missingLabels, fitDraft, isRealloc }
 */
export function planLevel10Reachability(entry, ctx) {
  const {
    sheet,
    computed,
    sheetRules,
    rules,
    sCtx,
    evalVars,
    currentDraft,
    attrCat,
    skillCat,
    attrBudget,
    skillBudget,
    libSkills = [],
    canAcquire,
  } = ctx;

  if (!entry || typeof canAcquire !== 'function') return null;

  const reqStr = String(entry.requires ?? '').trim();
  if (!reqStr) return null;

  const attrKeys = (sheetRules?.attributes || []).map(a => a.key);
  const attrKeyByLc = new Map(attrKeys.map(k => [lc(k), k]));
  const baseAttrVal = (k) => Number(sheet?.attrs?.[k]) || 0;

  const baseSkillLevel = (name) => {
    const existing = (sheet?.skills || []).find(s => lc(s.name) === lc(name));
    const libSk = libSkills.find(s => lc(s.name) === lc(name)) || null;
    if (!existing && !libSk) return { exists: false, level: 0, libSk: null };
    const pv = previewSkillLevel(
      existing?.name || libSk?.name || name,
      { name: existing?.name || libSk?.name || name, isNew: !existing, delta: 0 },
      sheet,
      computed,
      sheetRules,
      libSk,
      sCtx?.skillLevelFor,
      {
        step: skillCat?.levelStep || 1,
        max: skillCat?.levelMax ?? null,
        baseFor: sCtx?.skillBaseFor,
        newCost: skillCat?.newSkillCost || 0,
      },
    );
    return { exists: !!existing, name: existing?.name || libSk?.name || name, level: Number(pv.current) || 0, libSk };
  };

  const pointsForSkillTarget = (name, target) => {
    const info = baseSkillLevel(name);
    if (!info.exists && !skillCat?.allowNew) return null;
    if (info.exists && !skillCat?.allowExisting) return null;
    if (!info.exists && !info.libSk) return null;
    if (skillCat?.levelMax !== null && skillCat?.levelMax !== undefined && target > skillCat.levelMax) return null;

    const step = Number(skillCat?.levelStep) > 0 ? Number(skillCat.levelStep) : 1;
    const newCost = info.exists ? 0 : (Number(skillCat?.newSkillCost) > 0 ? Number(skillCat.newSkillCost) : 0);
    if (info.exists && info.level >= target) return { name: info.name, isNew: false, delta: 0 };

    const deficit = Math.max(0, target - info.level);
    const delta = newCost + Math.ceil(deficit / step);
    if (skillCat?.maxPerAdvance && delta > skillCat.maxPerAdvance) return null;
    return { name: info.name, isNew: !info.exists, delta };
  };

  const maxAttr = Number.isFinite(attrBudget) ? attrBudget : 0;
  const maxSkill = Number.isFinite(skillBudget) ? skillBudget : 0;

  const needAttrs = {};
  const needSkills = {}; // { [canonicalName]: { name, isNew, delta } }

  const clauses = reqStr.split(';').map(s => s.trim()).filter(Boolean);
  for (const clause of clauses) {
    const alts = clause.split('|').map(s => s.trim()).filter(Boolean);
    if (!alts.length) continue;

    // Parse allocatable attribute / skill alternatives in this OR-clause
    const parsedAlts = [];
    let hasNonStatAlt = false;
    for (const alt of alts) {
      // Attribute: "Vigor >= 10" or "Vigor > 9"
      const mAttr = /^([A-Za-z_][A-Za-z0-9_]*)\s*(>=|>)\s*(\d+)$/.exec(alt);
      if (mAttr && attrKeyByLc.has(lc(mAttr[1]))) {
        const key = attrKeyByLc.get(lc(mAttr[1]));
        const target = mAttr[2] === '>' ? Number(mAttr[3]) + 1 : Number(mAttr[3]);
        const gap = Math.max(0, target - baseAttrVal(key));
        parsedAlts.push({ kind: 'attr', key, target, gap });
        continue;
      }
      // Skill: "skill: Stealth >= 99"
      const mSkill = /^skill\s*:\s*(.+?)\s*(>=|>)\s*(\d+)$/i.exec(alt);
      if (mSkill) {
        const skName = mSkill[1].trim();
        const target = mSkill[2] === '>' ? Number(mSkill[3]) + 1 : Number(mSkill[3]);
        const plan = pointsForSkillTarget(skName, target);
        parsedAlts.push({ kind: 'skill', skName, target, plan });
        continue;
      }
      hasNonStatAlt = true;
    }

    if (!parsedAlts.length) continue; // pure trait/level/race clause — verified by canAcquire below

    // If any alternative is already satisfied at base (0 cost), no allocation needed for this clause
    if (parsedAlts.some(a => (a.kind === 'attr' && a.gap === 0) || (a.kind === 'skill' && a.plan && a.plan.delta === 0))) {
      continue;
    }

    // If there's a non-stat alternative alongside stat ones, skip forcing allocation unless needed
    if (hasNonStatAlt) continue;

    // Pick the cheapest feasible alternative in this OR-clause
    let best = null;
    for (const alt of parsedAlts) {
      if (alt.kind === 'attr') {
        if (!attrCat) continue;
        if (attrCat.allowedKeys?.length && !attrCat.allowedKeys.includes(alt.key)) continue;
        if (alt.gap > (attrCat.maxPerAdvance ?? maxAttr)) continue;
        const cost = alt.gap;
        if (!best || cost < best.cost) best = { ...alt, cost };
      } else if (alt.kind === 'skill' && alt.plan) {
        const cost = alt.plan.delta;
        if (!best || cost < best.cost) best = { ...alt, cost };
      }
    }

    if (!best) return null; // none of the OR-alternatives can be met

    if (best.kind === 'attr') {
      needAttrs[best.key] = Math.max(needAttrs[best.key] || 0, best.gap);
    } else if (best.kind === 'skill') {
      const prev = needSkills[best.plan.name];
      if (!prev || best.plan.delta > prev.delta) needSkills[best.plan.name] = best.plan;
    }
  }

  const totalNeedAttr = Object.values(needAttrs).reduce((a, b) => a + b, 0);
  const totalNeedSkill = Object.values(needSkills).reduce((a, b) => a + b.delta, 0);
  if (totalNeedAttr > maxAttr || totalNeedSkill > maxSkill) return null;

  // Build a fitDraft: preserve currentDraft allocations where they fit alongside the needed stats; otherwise refit from base
  const curAttrUsed = Object.values(currentDraft?.attrs || {}).reduce((a, b) => a + Math.abs(Number(b) || 0), 0);
  const curSkillUsed = Object.values(currentDraft?.skills || {}).reduce((a, b) => a + Math.abs(Number(b?.delta) || 0), 0);

  let addAttrFromCur = 0;
  for (const [k, reqD] of Object.entries(needAttrs)) {
    addAttrFromCur += Math.max(0, reqD - (Number(currentDraft?.attrs?.[k]) || 0));
  }
  let addSkillFromCur = 0;
  for (const [name, plan] of Object.entries(needSkills)) {
    addSkillFromCur += Math.max(0, plan.delta - (Number(currentDraft?.skills?.[name]?.delta) || 0));
  }

  const fitsOnCurrent = (curAttrUsed + addAttrFromCur <= maxAttr) && (curSkillUsed + addSkillFromCur <= maxSkill);
  const fitDraft = createDraft();
  if (fitsOnCurrent && currentDraft) {
    fitDraft.attrs = { ...(currentDraft.attrs || {}) };
    fitDraft.sec = { ...(currentDraft.sec || {}) };
    fitDraft.skills = JSON.parse(JSON.stringify(currentDraft.skills || {}));
    fitDraft.abilities = [...(currentDraft.abilities || [])];
  }
  for (const [k, reqD] of Object.entries(needAttrs)) {
    if ((Number(fitDraft.attrs[k]) || 0) < reqD) fitDraft.attrs[k] = reqD;
  }
  for (const [name, plan] of Object.entries(needSkills)) {
    const curD = Number(fitDraft.skills[name]?.delta) || 0;
    if (curD < plan.delta) fitDraft.skills[name] = { name: plan.name, isNew: plan.isNew, delta: plan.delta };
  }

  // Final ground-truth verification against the real Sheet API canAcquire!
  const candidatePatch = draftPatch(fitDraft, rules, sCtx);
  const check = canAcquire('traits', entry, evalVars, candidatePatch);
  if (!check?.allowed) return null;

  // Compute human-readable missing gaps relative to the CURRENT staged draft
  const missingLabels = [];
  for (const [k, reqD] of Object.entries(needAttrs)) {
    const gap = Math.max(0, reqD - (Number(currentDraft?.attrs?.[k]) || 0));
    if (gap > 0) missingLabels.push(`+${gap} ${k}`);
  }
  for (const [name, plan] of Object.entries(needSkills)) {
    const gap = Math.max(0, plan.delta - (Number(currentDraft?.skills?.[name]?.delta) || 0));
    if (gap > 0) missingLabels.push(`+${gap} ${name}`);
  }

  return {
    needAttrs,
    needSkills,
    missingLabels,
    fitDraft,
    isRealloc: !fitsOnCurrent,
  };
}
