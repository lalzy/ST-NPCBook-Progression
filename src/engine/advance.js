// Pure advancement staging, budget/pick calculation, validation, and atomic commit payload builder.
import { evalFormula } from '../rules/formula.js';
import { normalizeRules } from '../rules/ruleset.js';
import { normalizeProgressionState, buildFormulaVars, evaluateReadiness } from './state.js';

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

  const nextLevel = r.trackLevel ? st.level + 1 : st.level;
  const pool = { ...st.resources };

  for (const [resKey, expr] of Object.entries(r.advanceCost || {})) {
    const cost = Math.max(0, evalFormula(expr, vars, 0));
    pool[resKey] = (Number(pool[resKey]) || 0) - cost;
  }

  const nextVars = { ...vars, LEVEL: nextLevel, Level: nextLevel, NEXT_LEVEL: nextLevel, NextLevel: nextLevel, PREV_LEVEL: st.level };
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

export function activeCategories(rawState, rawRules, sheetComputed = null) {
  const r = normalizeRules(rawRules);
  const st = normalizeProgressionState(rawState, r);
  const nextLevel = r.trackLevel ? st.level + 1 : st.level;
  const vars = {
    ...buildFormulaVars(st, r, sheetComputed),
    NEXT_LEVEL: nextLevel,
    NextLevel: nextLevel,
  };
  return r.categories.filter(cat => {
    if (!cat.availableWhen) return true;
    return evalFormula(cat.availableWhen, vars, 0) > 0;
  });
}

export function evaluateCategoryBudgets(cats, nextVars) {
  const budgets = {};
  const sharedBudgets = {};
  for (const cat of cats) {
    if (cat.budget !== '' && cat.budget !== null && cat.budget !== undefined) {
      const b = Math.max(0, Math.floor(evalFormula(cat.budget, nextVars, 0)));
      budgets[cat.id] = b;
      if (cat.sharedPool) {
        if (sharedBudgets[cat.sharedPool] === undefined) sharedBudgets[cat.sharedPool] = b;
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
  const { budgets } = evaluateCategoryBudgets(cats, vars);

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
  const { nextLevel, pool, vars } = previewPostAdvancePool(st, r, computed);
  const cats = activeCategories(st, r, computed);
  const { budgets, sharedBudgets } = evaluateCategoryBudgets(cats, vars);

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

  // Traits
  const traitCat = cats.find(c => c.kind === 'traits');
  const traitList = Array.isArray(d.traits) ? d.traits : [];
  if (traitList.length > 0 && !traitCat) {
    errors.push('Traits cannot be acquired in this advancement.');
  }
  if (traitCat) {
    checkCategoryLimit(traitCat, traitList.length);
    addCost(traitCat.cost, traitList.length);
  }

  // Abilities
  const abilityCat = cats.find(c => c.kind === 'abilities');
  const abilityList = Array.isArray(d.abilities) ? d.abilities : [];
  if (abilityList.length > 0 && !abilityCat) {
    errors.push('Abilities cannot be acquired in this advancement.');
  }
  if (abilityCat) {
    checkCategoryLimit(abilityCat, abilityList.length);
    addCost(abilityCat.cost, abilityList.length);
  }

  for (const [poolName, allowed] of Object.entries(sharedBudgets)) {
    const used = sharedPicksUsed[poolName] || 0;
    if (used > allowed) {
      const labels = cats.filter(c => c.sharedPool === poolName).map(c => c.label).join(' / ');
      errors.push(`${labels}: selected ${used}, ruleset allows ${allowed}.`);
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

  const nextState = copy(st);
  nextState.level = evalRes.nextLevel;
  nextState.advancements += 1;
  for (const [k, rem] of Object.entries(evalRes.remaining)) {
    nextState.resources[k] = Math.max(0, Number(rem) || 0);
  }
  nextState.history.push({
    at: Date.now(),
    fromLevel: st.level,
    toLevel: evalRes.nextLevel,
    patch: copy(patch),
  });
  if (nextState.history.length > 50) nextState.history = nextState.history.slice(-50);

  return { ok: true, patch, nextState, summary: evalRes };
}
