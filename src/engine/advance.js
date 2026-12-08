// Pure advancement staging, budget/pick calculation, validation, and atomic commit payload builder.
import { evalFormula } from '../rules/formula.js';
import { normalizeRules } from '../rules/ruleset.js';
import { normalizeProgressionState, buildFormulaVars, evaluateReadiness, traitVar, levelOf } from './state.js';

const copy = (o) => JSON.parse(JSON.stringify(o ?? null));
const lc = (s) => String(s ?? '').trim().toLowerCase();
const given = (v) => v !== '' && v !== null && v !== undefined && Number.isFinite(Number(v));

export function createDraft() {
  return {
    attrs: {},       // { [attrKey]: delta }
    sec: {},         // { [secKey]: stepDelta }
    skills: {},      // { [skillName]: { name, isNew, attr, diff, delta } }
    traits: [],      // [name, ...]
    abilities: [],   // [name, ...]
  };
}

export function previewPostAdvancePool(rawState, rawRules, sheetComputed = null) {
  const r = normalizeRules(rawRules);
  const st = normalizeProgressionState(rawState, r);
  const vars = buildFormulaVars(st, r, sheetComputed);

  const level = levelOf(st, sheetComputed);
  const nextLevel = r.trackLevel ? level + 1 : level;
  const pool = { ...st.resources };

  for (const [resKey, expr] of Object.entries(r.advanceCost || {})) {
    const cost = Math.max(0, evalFormula(expr, vars, 0));
    pool[resKey] = (Number(pool[resKey]) || 0) - cost;
  }

  const nextVars = { ...vars, LEVEL: nextLevel, Level: nextLevel, NEXT_LEVEL: nextLevel, NextLevel: nextLevel, PREV_LEVEL: level };
  for (const res of r.resources) {
    if (res.perAdvance) {
      const grant = evalFormula(res.perAdvance, nextVars, 0);
      if (Number.isFinite(grant) && grant !== 0) {
        pool[res.key] = (Number(pool[res.key]) || 0) + grant;
      }
    }
  }

  for (const [resKey, expr] of Object.entries(r.autoGrants?.resources || {})) {
    const grant = evalFormula(expr, nextVars, 0);
    if (Number.isFinite(grant) && grant !== 0) {
      pool[resKey] = (Number(pool[resKey]) || 0) + grant;
    }
  }

  return { nextLevel, pool, vars: nextVars };
}

/**
 * Formula names that depend on this advance's picks and on what the sheet still offers:
 *   PICKED_TRAIT_<name>   1 for each trait picked in this draft (a category the trait opens: Learned's abilities)
 *   OPEN_TRAITS           library traits the character can still take (-1: not known, no sheet)
 *   OPEN_POSITIVE_TRAITS  the same, without the negative ones (a trait whose kind is 'negative')
 *   OPEN_ABILITIES        library abilities the character can take now (-1: not known, no sheet)
 */
export function draftVars(draft, sheetCtx = {}) {
  const vars = {};
  for (const name of Array.isArray(draft?.traits) ? draft.traits : []) vars[`PICKED_${traitVar(name)}`] = 1;
  const open = sheetCtx?.openTraits;
  let openAll = Number.isFinite(open?.all) ? open.all : (Number.isFinite(sheetCtx?.computed?.openTraits) ? sheetCtx.computed.openTraits : -1);
  let openPos = Number.isFinite(open?.positive) ? open.positive : (Number.isFinite(sheetCtx?.computed?.openPositiveTraits) ? sheetCtx.computed.openPositiveTraits : -1);
  if (openPos < 0 && Array.isArray(sheetCtx?.traits) && typeof sheetCtx?.canAcquire === 'function') {
    let all = 0, pos = 0;
    for (const t of sheetCtx.traits) {
      if (sheetCtx.canAcquire('traits', t)?.allowed) { all++; if (t.kind !== 'negative') pos++; }
    }
    openAll = all;
    openPos = pos;
  }
  let openAb = Number.isFinite(sheetCtx?.openAbilities) ? sheetCtx.openAbilities : (Number.isFinite(sheetCtx?.computed?.openAbilities) ? sheetCtx.computed.openAbilities : -1);
  if (openAb < 0 && Array.isArray(sheetCtx?.abilities) && typeof sheetCtx?.canAcquire === 'function') {
    let n = 0;
    for (const a of sheetCtx.abilities) {
      if (sheetCtx.canAcquire('abilities', a)?.allowed) n++;
    }
    openAb = n;
  }
  vars.OPEN_TRAITS = openAll;
  vars.OPEN_POSITIVE_TRAITS = openPos;
  vars.OPEN_ABILITIES = openAb;
  return vars;
}

const clauseKey = (x) => String(x ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
/** Does a requirement text (clauses split by ';') have this clause ('Level == 10'), spaces and case aside? */
export const hasClause = (requires, clause) => !!clauseKey(clause) && String(requires ?? '').split(';').some(x => clauseKey(x) === clauseKey(clause));

/** A category's pool: its sharedPool, else its own id (what carryOver banks by). */
export const poolOf = (cat) => cat.sharedPool || cat.id;

/**
 * The categories open on this advance. With carryOver rules, a category that isn't open by its availableWhen but has
 * points banked is open too, flagged `bankedOnly` (it gives only what was banked, not its own budget).
 */
export function activeCategories(rawState, rawRules, sheetComputed = null, extraVars = null) {
  const r = normalizeRules(rawRules);
  const st = normalizeProgressionState(rawState, r);
  const level = levelOf(st, sheetComputed);
  const nextLevel = r.trackLevel ? level + 1 : level;
  const vars = {
    ...buildFormulaVars(st, r, sheetComputed),
    ...(extraVars || draftVars(null)),
    NEXT_LEVEL: nextLevel,
    NextLevel: nextLevel,
  };
  const out = [];
  for (const cat of r.categories) {
    if (!cat.availableWhen || evalFormula(cat.availableWhen, vars, 0) > 0) out.push(cat);
    else if ((st.banked[poolOf(cat)] || 0) > 0) out.push({ ...cat, bankedOnly: true });
  }
  return out;
}

/** Each category's budget on this advance (null: no budget), plus what is banked for its pool (carryOver). */
export function evaluateCategoryBudgets(cats, nextVars, banked = {}) {
  const budgets = {};
  const sharedBudgets = {};
  for (const cat of cats) {
    if (cat.budget !== '' && cat.budget !== null && cat.budget !== undefined) {
      const own = cat.bankedOnly ? 0 : Math.max(0, Math.floor(evalFormula(cat.budget, nextVars, 0)));
      const b = own + (Number(banked?.[poolOf(cat)]) || 0);
      budgets[cat.id] = b;
      if (cat.sharedPool) {
        if (sharedBudgets[cat.sharedPool] === undefined || sharedBudgets[cat.sharedPool] < b) sharedBudgets[cat.sharedPool] = b;
      }
    } else {
      budgets[cat.id] = null;
    }
  }
  return { budgets, sharedBudgets };
}

export function describeWaitingAdvancement(rawState, rawRules, sheetComputed = null) {
  const r = normalizeRules(rawRules);
  const st = normalizeProgressionState(rawState, r);
  const { nextLevel, pool, vars } = previewPostAdvancePool(st, r, sheetComputed);
  const cats = activeCategories(st, r, sheetComputed);
  const { budgets } = evaluateCategoryBudgets(cats, vars, st.banked);

  const lines = [];

  for (const [k, d] of Object.entries(r.autoGrants?.attrs || {})) {
    lines.push(`${d > 0 ? '+' : ''}${d} ${k}`);
  }
  for (const [k, d] of Object.entries(r.autoGrants?.sec || {})) {
    lines.push(`${d > 0 ? '+' : ''}${d} ${k}`);
  }

  const seenPools = new Set();
  for (const cat of cats) {
    if (cat.sharedPool) {
      if (seenPools.has(cat.sharedPool)) continue;
      seenPools.add(cat.sharedPool);
    }
    const b = budgets[cat.id];
    if (b !== null) {
      if (b > 0) {
        // a shared pool: one budget for all its categories ("+1 Attribute or Ability")
        const units = cat.sharedPool ? cats.filter(c => c.sharedPool === cat.sharedPool).map(c => c.unitLabel || c.label) : [cat.unitLabel || cat.label];
        lines.push(`+${b} ${units.map(u => (b === 1 || u.endsWith('s') ? u : `${u}s`)).join(' or ')}`);
      }
    } else if (Object.keys(cat.cost || {}).length > 0) {
      const costParts = Object.entries(cat.cost).map(([rk, expr]) => {
        const val = evalFormula(expr, vars, 0);
        const rLabel = r.resources.find(x => x.key === rk)?.label || rk;
        return `${val} ${rLabel}`;
      });
      lines.push(`${cat.label} (${costParts.join(', ')})`);
    } else if (typeof cat.maxPicks === 'number' && cat.maxPicks > 0) {
      const unit = cat.unitLabel || cat.label;
      const plural = cat.maxPicks === 1 || unit.endsWith('s') ? unit : `${unit}s`;
      lines.push(`+${cat.maxPicks} ${plural}`);
    } else {
      lines.push(cat.label);
    }
  }

  if (r.autoGrants?.notes) {
    lines.push(r.autoGrants.notes);
  }

  return { nextLevel, pool, lines };
}

function defaultDiffName(sheetRules) {
  const first = sheetRules?.skillDifficulties?.[0];
  return first?.name || first?.key || '';
}

function diffModifier(sheetRules, diffName) {
  const target = lc(diffName);
  if (!target) return 0;
  const hit = (sheetRules?.skillDifficulties || []).find(d => lc(d?.name || d?.key) === target);
  return Number(hit?.base) || 0;
}

/**
 * The sheet patch (Sheet API applyChanges) of a level-up draft: its attributes, secondary stats, skills and picks,
 * without the level. buildCommitPayload sends it; the modal checks prerequisites against it (the staged draft, not the
 * sheet as it was before the level-up). Valid or not.
 */
export function draftPatch(draft, rawRules, sheetCtx = {}) {
  const r = normalizeRules(rawRules);
  const d = draft || createDraft();
  const patch = {};

  const attrs = { ...r.autoGrants.attrs };
  for (const [k, rawDelta] of Object.entries(d.attrs || {})) {
    const delta = Math.round(Number(rawDelta) || 0);
    if (delta) attrs[k] = (attrs[k] || 0) + delta;
  }
  if (Object.keys(attrs).length) {
    patch.attrs = attrs;
    patch.mode = 'delta';
  }

  const sec = { ...r.autoGrants.sec };
  for (const [k, rawDelta] of Object.entries(d.sec || {})) {
    const delta = Math.round(Number(rawDelta) || 0);
    if (delta) sec[k] = (sec[k] || 0) + delta;
  }
  if (Object.keys(sec).length) {
    patch.sec = sec;
    patch.secMode = 'delta';
  }

  const sheet = sheetCtx.sheet || null;
  const computed = sheetCtx.computed || null;
  const sheetRules = sheetCtx.sheetRules || {};
  const skills = [];

  for (const [name, entry] of Object.entries(d.skills || {})) {
    const delta = Math.round(Number(entry?.delta) || 0);
    if (!delta) continue;
    const ch = { name };
    if (entry.attr) ch.attr = entry.attr;
    if (entry.diff) ch.diff = entry.diff;

    const existing = (sheet?.skills || []).find(s => lc(s.name) === lc(name));
    const hasPts = given(existing?.points) || given(existing?.pts);
    if (sheetRules.skillsUsePoints && existing && !hasPts && given(existing.level)) {
      const attrKey = existing.attr || entry.attr || sheetRules.skillAttrs?.[0] || '';
      const attrVal = Number(computed?.attrs?.[attrKey] ?? sheet?.attrs?.[attrKey]);
      if (Number.isFinite(attrVal)) {
        const curRel = Number(existing.level) - attrVal;
        ch.setLevel = curRel + delta;
      } else {
        ch.levelDelta = delta;
      }
    } else if (!sheetRules.skillsUsePoints && skillCatOf(r)) {
      // a point raises the skill by the category's levelStep, never past levelMax
      const cat = skillCatOf(r);
      const pv = previewSkillLevel(name, entry, sheet, computed, sheetRules, null, sheetCtx.skillLevelFor, { step: cat.levelStep, max: cat.levelMax, baseFor: sheetCtx.skillBaseFor, newCost: cat.newSkillCost });
      ch.levelDelta = Number.isFinite(pv.next - pv.current) ? pv.next - pv.current : delta * cat.levelStep;
    } else {
      ch.levelDelta = delta;
    }
    skills.push(ch);
  }
  if (skills.length) patch.skills = skills;

  if (Array.isArray(d.traits) && d.traits.length) {
    patch.traits = { add: [...d.traits] };
  }

  if (Array.isArray(d.abilities) && d.abilities.length) {
    patch.abilities = { add: [...d.abilities] };
  }

  return patch;
}

/**
 * A skill's level now and after the draft's points. opts: { step (levels a point buys, the category's levelStep),
 * max (levelMax), baseFor (the sheet's skillBaseFor: the level a new skill starts at), newCost (the category's
 * newSkillCost: points a new skill takes to be learned at its baseline, before points raise it) }.
 */
export function previewSkillLevel(name, entry, sheet, computed, sheetRules, skillLibEntry = null, skillLevelFor = null, opts = {}) {
  const existing = (sheet?.skills || []).find(s => lc(s.name) === lc(name));
  const compSk = (computed?.skills || []).find(s => lc(s.name) === lc(name));
  const delta = Math.round(Number(entry?.delta) || 0);
  const step = Number(opts.step) > 0 ? Number(opts.step) : 1;
  const max = Number.isFinite(opts.max) ? opts.max : null;
  const newCost = Number(opts.newCost) > 0 ? Number(opts.newCost) : 0;
  const cap = (n) => (max !== null ? Math.min(n, max) : n);

  // the skill's own (raw) level: what levelMax caps. The sheet's computed level adds its traits' and worn armor's
  // modifiers (Plate: Athletics -15, Nimble: +10), which neither raise nor lower the cap
  if (existing && given(existing.level) && !compSk?.fromPoints) {
    const cur = Number(existing.level);
    return { current: cur, next: cap(cur + delta * step), isNew: false };
  }
  if (compSk && given(compSk.level)) {
    const cur = Number(compSk.level);
    return { current: cur, next: cap(cur + delta * step), isNew: !existing };
  }
  if (existing && given(existing.level)) {
    const cur = Number(existing.level);
    return { current: cur, next: cap(cur + delta * step), isNew: false };
  }
  // a new skill starts at the sheet's baseline (Core rules: its attribute x 5)
  if (!sheetRules?.skillsUsePoints && typeof opts.baseFor === 'function') {
    const a = entry?.attr || existing?.attr || skillLibEntry?.attr || sheetRules?.skillAttrs?.[0] || '';
    const base = opts.baseFor(a, computed?.attrVal || computed?.attrs || sheet?.attrs || {});
    if (Number.isFinite(base)) return { current: base, next: cap(base + Math.max(0, delta - (existing ? 0 : newCost)) * step), isNew: !existing };
  }

  const attrKey = entry?.attr || existing?.attr || skillLibEntry?.attr || sheetRules?.skillAttrs?.[0] || '';
  const diff = entry?.diff || existing?.diff || skillLibEntry?.diff || defaultDiffName(sheetRules);
  const attrVal = Number(computed?.attrs?.[attrKey] ?? sheet?.attrs?.[attrKey]);
  const dBase = diffModifier(sheetRules, diff);

  if (Number.isFinite(attrVal)) {
    if (sheetRules?.skillsUsePoints && typeof skillLevelFor === 'function') {
      const firstPts = sheetRules.skillCosts?.[0]?.pts ?? 1;
      const lowRel = skillLevelFor(diff, firstPts);
      const baseRel = Number.isFinite(lowRel) ? lowRel : dBase;
      const cur = attrVal + baseRel - 1;
      return { current: cur, next: attrVal + baseRel + Math.max(0, delta - 1), isNew: !existing };
    }
    const cur = attrVal + dBase;
    return { current: cur, next: cur + delta, isNew: !existing };
  }

  return { current: 0, next: delta, isNew: !existing };
}

export function evaluateDraft(rawState, draft, rawRules, sheetCtx = {}) {
  const r = normalizeRules(rawRules);
  const st = normalizeProgressionState(rawState, r);
  const d = draft || createDraft();
  const sheet = sheetCtx.sheet || null;
  const computed = sheetCtx.computed || null;
  const sheetRules = sheetCtx.sheetRules || {};
  const skillPointsFor = typeof sheetCtx.skillPointsFor === 'function' ? sheetCtx.skillPointsFor : null;

  const readiness = evaluateReadiness(st, r, computed);
  const preview = previewPostAdvancePool(st, r, computed);
  const { nextLevel, pool } = preview;
  const dv = draftVars(d, sheetCtx);
  const vars = { ...preview.vars, ...dv };
  const cats = activeCategories(st, r, computed, dv);
  const { budgets, sharedBudgets } = evaluateCategoryBudgets(cats, vars, st.banked);

  const spent = {};
  for (const res of r.resources) spent[res.key] = 0;

  const categoryPicks = {};
  const sharedPicksUsed = {};
  const errors = [];

  if (!readiness.ready) {
    errors.push(readiness.blockedByGate
      ? `Blocked by gate: ${readiness.blockedByGate}`
      : 'Character does not meet advancement requirements.');
  }

  const addCost = (costMap, multiplier = 1, extraVars = {}) => {
    if (!multiplier) return;
    const v = { ...vars, ...extraVars };
    for (const [resKey, expr] of Object.entries(costMap || {})) {
      const unit = Math.max(0, evalFormula(expr, v, 0));
      spent[resKey] = (spent[resKey] || 0) + unit * multiplier;
    }
  };

  const checkCategoryLimit = (cat, picks) => {
    categoryPicks[cat.id] = picks;
    if (typeof cat.maxPicks === 'number' && cat.maxPicks > 0 && picks > cat.maxPicks) {
      errors.push(`${cat.label}: selected ${picks}, max allowed is ${cat.maxPicks}.`);
    }
    if (cat.sharedPool) {
      sharedPicksUsed[cat.sharedPool] = (sharedPicksUsed[cat.sharedPool] || 0) + picks;
    } else if (budgets[cat.id] !== null && picks > budgets[cat.id]) {
      errors.push(`${cat.label}: selected ${picks}, ruleset allows ${budgets[cat.id]}.`);
    }
  };

  // Attributes
  const attrCat = cats.find(c => c.kind === 'attributes');
  let attrPicks = 0;
  for (const [k, rawDelta] of Object.entries(d.attrs || {})) {
    const delta = Math.round(Number(rawDelta) || 0);
    if (!delta) continue;
    if (!attrCat) {
      errors.push('Attributes cannot be changed in this advancement.');
      continue;
    }
    if (attrCat.allowedKeys.length && !attrCat.allowedKeys.includes(k)) {
      errors.push(`Attribute "${k}" is not eligible.`);
    }
    if (delta < attrCat.minDelta || delta > attrCat.maxPerAdvance) {
      errors.push(`Attribute ${k} change (${delta}) exceeds allowed range (${attrCat.minDelta}..${attrCat.maxPerAdvance}).`);
    }
    attrPicks += Math.abs(delta);
    addCost(attrCat.cost, Math.abs(delta));
  }
  if (attrCat) checkCategoryLimit(attrCat, attrPicks);

  // Secondary stats
  const secCat = cats.find(c => c.kind === 'secondary');
  let secPicks = 0;
  for (const [k, rawDelta] of Object.entries(d.sec || {})) {
    const delta = Math.round(Number(rawDelta) || 0);
    if (!delta) continue;
    if (!secCat) {
      errors.push('Secondary stats cannot be changed in this advancement.');
      continue;
    }
    if (secCat.allowedKeys.length && !secCat.allowedKeys.includes(k)) {
      errors.push(`Secondary stat "${k}" is not eligible.`);
    }
    if (delta < secCat.minDelta || delta > secCat.maxPerAdvance) {
      errors.push(`Secondary stat ${k} change (${delta}) exceeds allowed range (${secCat.minDelta}..${secCat.maxPerAdvance}).`);
    }
    secPicks += Math.abs(delta);
    addCost(secCat.cost, Math.abs(delta));
  }
  if (secCat) checkCategoryLimit(secCat, secPicks);

  // Skills
  const skillCat = cats.find(c => c.kind === 'skills');
  let skillPicks = 0;
  for (const [name, entry] of Object.entries(d.skills || {})) {
    const delta = Math.round(Number(entry?.delta) || 0);
    if (!delta) continue;
    if (!skillCat) {
      errors.push('Skills cannot be changed in this advancement.');
      continue;
    }
    if (entry.isNew && !skillCat.allowNew) {
      errors.push('Learning new skills is disabled in this ruleset.');
    }
    if (!entry.isNew && !skillCat.allowExisting) {
      errors.push('Raising existing skills is disabled in this ruleset.');
    }
    if (delta < skillCat.minDelta || delta > skillCat.maxPerAdvance) {
      errors.push(`Skill ${name} change (${delta}) exceeds allowed range.`);
    }
    if (skillCat.levelMax !== null && delta > 0) {
      const pv = previewSkillLevel(name, entry, sheet, computed, sheetRules, null, sheetCtx.skillLevelFor, { step: skillCat.levelStep, baseFor: sheetCtx.skillBaseFor, newCost: skillCat.newSkillCost });
      const last = previewSkillLevel(name, { ...entry, delta: delta - 1 }, sheet, computed, sheetRules, null, sheetCtx.skillLevelFor, { step: skillCat.levelStep, baseFor: sheetCtx.skillBaseFor, newCost: skillCat.newSkillCost });
      if (Number.isFinite(pv.next) && pv.next > skillCat.levelMax && last.next >= skillCat.levelMax) {
        errors.push(`Skill ${name} would go past its maximum (${skillCat.levelMax}).`);
      }
    }
    skillPicks += Math.abs(delta);

    if (skillCat.useSheetSkillCosts && sheetRules.skillsUsePoints && skillPointsFor) {
      const existing = (sheet?.skills || []).find(s => lc(s.name) === lc(name));
      const diff = entry.diff || existing?.diff || defaultDiffName(sheetRules);
      const curPts = Number(existing?.points ?? existing?.pts) || 0;
      const curRel = (given(existing?.points) || given(existing?.pts))
        ? (sheetCtx.skillLevelFor ? sheetCtx.skillLevelFor(diff, curPts) : null)
        : null;
      const startRel = curRel === null ? -1 : curRel;
      const targetRel = startRel + delta;
      const targetPts = Math.max(0, skillPointsFor(diff, targetRel));
      const ptDiff = Math.max(0, targetPts - curPts);
      const primaryRes = Object.keys(skillCat.cost)[0] || r.resources[0]?.key;
      if (primaryRes) spent[primaryRes] = (spent[primaryRes] || 0) + ptDiff;
    } else {
      addCost(skillCat.cost, Math.abs(delta));
    }
  }
  if (skillCat) checkCategoryLimit(skillCat, skillPicks);

  // Traits and abilities: one list each. With more than one open category of the kind (Learned's two abilities next to
  // a milestone ability), the picks fill the categories in their order, each up to what it allows; the last one takes the rest
  const picksOf = (kind, list, label) => {
    const kindCats = cats.filter(c => c.kind === kind);
    if (list.length > 0 && !kindCats.length) errors.push(`${label} cannot be acquired in this advancement.`);
    let left = list.length;
    kindCats.forEach((cat, i) => {
      let room = Infinity;
      if (cat.sharedPool) room = Math.max(0, (sharedBudgets[cat.sharedPool] ?? 0) - (sharedPicksUsed[cat.sharedPool] || 0));
      else if (budgets[cat.id] !== null && budgets[cat.id] !== undefined) room = budgets[cat.id];
      if (typeof cat.maxPicks === 'number' && cat.maxPicks > 0) room = Math.min(room, cat.maxPicks);
      const take = i === kindCats.length - 1 ? left : Math.min(left, room);
      left -= take;
      checkCategoryLimit(cat, take);
      addCost(cat.cost, take);
    });
  };
  const traitList = Array.isArray(d.traits) ? d.traits : [];
  picksOf('traits', traitList, 'Traits');
  // the kinds of trait the open trait categories take (entryKinds: a level-up takes positive ones only)
  const kindsOk = cats.filter(c => c.kind === 'traits').flatMap(c => (c.entryKinds?.length ? c.entryKinds : ['positive', 'negative']));
  if (sheetCtx?.traitKind) for (const name of traitList) {
    const k = sheetCtx.traitKind(name);
    if (k && !kindsOk.includes(k)) errors.push(`Trait "${name}" is ${k}: this advancement takes ${[...new Set(kindsOk)].join(' or ')} traits only.`);
  }
  // entryRequires: when every open category of the kind asks a clause, a pick must have one of them in its requirements
  for (const [kind, list] of [['traits', traitList], ['abilities', Array.isArray(d.abilities) ? d.abilities : []]]) {
    const kc = cats.filter(c => c.kind === kind);
    if (!kc.length || !kc.every(c => c.entryRequires) || !sheetCtx?.entryRequires) continue;
    for (const name of list) {
      const req = sheetCtx.entryRequires(kind, name);
      if (req !== null && !kc.some(c => hasClause(req, c.entryRequires))) errors.push(`"${name}": this advancement takes only ${kind} that ask ${[...new Set(kc.map(c => c.entryRequires))].join(' or ')}.`);
    }
  }
  const abilityList = Array.isArray(d.abilities) ? d.abilities : [];
  picksOf('abilities', abilityList, 'Abilities');

  for (const [poolName, allowed] of Object.entries(sharedBudgets)) {
    const used = sharedPicksUsed[poolName] || 0;
    if (used > allowed) {
      const labels = cats.filter(c => c.sharedPool === poolName).map(c => c.label).join(' / ');
      errors.push(`${labels}: selected ${used}, ruleset allows ${allowed}.`);
    }
  }

  // what is left in each budgeted pool: kept for the next advance (carryOver), else it must all be allocated first
  const unallocated = {};
  for (const cat of cats) {
    const pk = poolOf(cat);
    if (pk in unallocated) continue;
    const allowed = cat.sharedPool ? sharedBudgets[cat.sharedPool] : budgets[cat.id];
    if (allowed === null || allowed === undefined) continue;
    const used = cat.sharedPool ? (sharedPicksUsed[cat.sharedPool] || 0) : (categoryPicks[cat.id] || 0);
    unallocated[pk] = Math.max(0, allowed - used);
  }
  if (!r.carryOver) {
    for (const [pk, left] of Object.entries(unallocated)) {
      if (left <= 0) continue;
      const group = cats.filter(c => poolOf(c) === pk);
      const units = group.map(c => c.unitLabel || c.label).join(' or ');
      errors.push(`${group.map(c => c.label).join(' / ')}: ${left} ${units} left to allocate.`);
    }
  }

  const remaining = {};
  for (const [k, avail] of Object.entries(pool)) {
    const rem = (Number(avail) || 0) - (Number(spent[k]) || 0);
    remaining[k] = rem;
    if (rem < 0) {
      const label = r.resources.find(x => x.key === k)?.label || k;
      errors.push(`Insufficient ${label} (${rem}).`);
    }
  }

  const totalStaged = attrPicks + secPicks + skillPicks + traitList.length + abilityList.length;
  const hasAutoGrants = Object.keys(r.autoGrants.attrs).length > 0 || Object.keys(r.autoGrants.sec).length > 0;
  if (!r.trackLevel && totalStaged === 0 && !hasAutoGrants) {
    errors.push('Select at least one advancement to apply.');
  }

  return {
    valid: errors.length === 0,
    errors,
    nextLevel,
    pool,
    spent,
    remaining,
    categoryPicks,
    budgets,
    sharedBudgets,
    sharedPicksUsed,
    unallocated,
    cats,
    vars,
  };
}

const skillCatOf = (r) => r.categories.find(c => c.kind === 'skills') || null;

export function buildCommitPayload(rawState, draft, rawRules, sheetCtx = {}) {
  const r = normalizeRules(rawRules);
  const st = normalizeProgressionState(rawState, r);
  const d = draft || createDraft();
  const evalRes = evaluateDraft(st, d, r, sheetCtx);

  if (!evalRes.valid) {
    return { ok: false, errors: evalRes.errors };
  }

  const patch = draftPatch(d, r, sheetCtx);
  const computed = sheetCtx.computed || null;

  // the level: the sheet's (it owns it), else Progression's own (no sheet)
  const fromLevel = levelOf(st, computed);

  // a respec trait (rules.respecs) taken: once in a lifetime the character goes back to its first level instead (the
  // sheet reset, this level-up's picks not applied), with the grant; after that the trait taken is its `again`
  const lcName = (x) => String(x ?? '').trim().toLowerCase();
  for (const rs of r.respecs || []) {
    if (!(d.traits || []).some(n => lcName(n) === lcName(rs.trait))) continue;
    if (st.respecsUsed.some(n => lcName(n) === lcName(rs.trait))) {
      if (rs.again && patch.traits?.add) patch.traits.add = patch.traits.add.map(n => (lcName(n) === lcName(rs.trait) ? rs.again : n));
      continue;
    }
    const vars = buildFormulaVars(st, r, computed);
    const reset = copy(st);
    for (const [k, f] of Object.entries(rs.grant || {})) {
      const add = Math.max(0, Math.round(evalFormula(f, vars, 0)));
      reset.resources[k] = (Number(reset.resources[k]) || 0) + add;
      if (r.resources.find(x => x.key === k)?.trackTotal) reset.totals[k] = (Number(reset.totals[k]) || 0) + add;
    }
    reset.respecsUsed = [...reset.respecsUsed, rs.trait];
    reset.advancements = 0;
    reset.banked = {};
    reset.history = [];
    if (!computed) reset.level = r.startLevel;
    const undoHistory = (st.history || []).filter(h => h && h.patch && !h.patch.reset).map(h => copy(h));
    const resetPatch = undoHistory.length ? { reset: true, undoHistory } : { reset: true };
    return { ok: true, patch: resetPatch, nextState: reset, summary: evalRes, respec: rs.trait };
  }
  if (patch.attrs && Object.keys(patch.attrs).length) patch.trackEarnedAttrs = true;
  if (computed) { if (evalRes.nextLevel !== fromLevel) patch.level = evalRes.nextLevel; }
  const nextState = copy(st);
  if (!computed) nextState.level = evalRes.nextLevel;
  nextState.advancements += 1;
  // carryOver: what was not allocated waits for the next advance (none is lost); otherwise all of it was allocated
  nextState.banked = {};
  if (r.carryOver) {
    for (const [pk, left] of Object.entries(evalRes.unallocated)) if (left > 0) nextState.banked[pk] = left;
  }
  for (const [k, rem] of Object.entries(evalRes.remaining)) {
    nextState.resources[k] = Math.max(0, Number(rem) || 0);
  }
  nextState.history.push({
    at: Date.now(),
    fromLevel,
    toLevel: evalRes.nextLevel,
    patch: copy(patch),
  });
  if (nextState.history.length > 50) nextState.history = nextState.history.slice(-50);

  return { ok: true, patch, nextState, summary: evalRes };
}
