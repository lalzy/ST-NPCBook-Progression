// Pure progression state normalization, variable context builder, and readiness evaluation.
import { evalFormula } from '../rules/formula.js';
import { normalizeRules } from '../rules/ruleset.js';

const copy = (o) => JSON.parse(JSON.stringify(o ?? null));

/** A trait's formula variable: "Quick Study" → TRAIT_Quick_Study (1 when the sheet has it; unknown ones are 0). */
export const traitVar = (name) => `TRAIT_${String(name ?? '').trim().replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '')}`;

/**
 * The character's level. The character sheet owns it (its `level`, in the computed sheet): Progression reads it from
 * there and raises it there. Without a sheet (Progression on its own), the level kept in Progression's state.
 */
export function levelOf(st, sheetComputed = null) {
  const n = Number(sheetComputed?.level);
  return sheetComputed && Number.isFinite(n) ? Math.floor(n) : st.level;
}

export function defaultProgressionState(rawRules) {
  const r = normalizeRules(rawRules);
  const resources = {};
  const totals = {};
  for (const res of r.resources) {
    resources[res.key] = Number(res.initial) || 0;
    if (res.trackTotal) totals[res.key] = Number(res.initial) || 0;
  }
  const gates = {};
  for (const g of r.gates) {
    gates[g.key] = Boolean(g.default);
  }
  return {
    version: 1,
    level: r.startLevel, // only without a character sheet (the sheet owns the level: levelOf)
    resources,
    totals,
    gates,
    advancements: 0,
    // carryOver rules: what was left unallocated, by pool (a category's id, or its sharedPool), added to the next advance
    banked: {},
    history: [],
    // narrative milestones (rules.milestones[].narrative): what the story has reported so far, by the milestone's signal
    narrative: {},
    respecsUsed: [], // the respec traits already used (rules.respecs: once in a lifetime)
  };
}

export function normalizeProgressionState(rawState, rawRules) {
  const r = normalizeRules(rawRules);
  const base = defaultProgressionState(r);
  if (!rawState || typeof rawState !== 'object') return base;

  const st = {
    version: 1,
    level: Number.isFinite(Number(rawState.level)) ? Math.floor(Number(rawState.level)) : base.level,
    resources: { ...base.resources },
    totals: { ...base.totals },
    gates: { ...base.gates },
    advancements: Math.max(0, Math.floor(Number(rawState.advancements) || 0)),
    banked: {},
    history: Array.isArray(rawState.history) ? copy(rawState.history).slice(-50) : [],
    narrative: {},
    respecsUsed: Array.isArray(rawState.respecsUsed) ? rawState.respecsUsed.map(x => String(x ?? '').trim()).filter(Boolean) : [],
  };

  if (rawState.resources && typeof rawState.resources === 'object') {
    for (const [k, v] of Object.entries(rawState.resources)) {
      const n = Number(v);
      if (Number.isFinite(n)) st.resources[k] = n;
    }
  }
  if (rawState.totals && typeof rawState.totals === 'object') {
    for (const [k, v] of Object.entries(rawState.totals)) {
      const n = Number(v);
      if (Number.isFinite(n)) st.totals[k] = n;
    }
  }
  if (rawState.gates && typeof rawState.gates === 'object') {
    for (const [k, v] of Object.entries(rawState.gates)) {
      st.gates[k] = Boolean(v);
    }
  }
  if (rawState.narrative && typeof rawState.narrative === 'object') {
    for (const [k, v] of Object.entries(rawState.narrative)) {
      if (Array.isArray(v)) st.narrative[k] = v.map(x => String(x ?? '').trim().toLowerCase()).filter(Boolean);
    }
  }
  if (r.carryOver && rawState.banked && typeof rawState.banked === 'object') {
    for (const [k, v] of Object.entries(rawState.banked)) {
      const n = Math.floor(Number(v));
      if (n > 0) st.banked[k] = n;
    }
  }
  return st;
}

export function buildFormulaVars(rawState, rawRules, sheetComputed = null) {
  const r = normalizeRules(rawRules);
  const st = normalizeProgressionState(rawState, r);
  const level = levelOf(st, sheetComputed);
  const vars = {
    LEVEL: level,
    Level: level,
    ADVANCEMENTS: st.advancements,
  };

  for (const res of r.resources) {
    const cur = Number(st.resources[res.key]) || 0;
    const tot = Number(st.totals[res.key] ?? cur) || 0;
    vars[res.key] = cur;
    vars[`TOTAL_${res.key}`] = tot;
  }
  for (const [k, v] of Object.entries(st.resources)) {
    if (vars[k] === undefined && Number.isFinite(Number(v))) vars[k] = Number(v);
  }

  for (const g of r.gates) {
    vars[g.key] = st.gates[g.key] ? 1 : 0;
  }
  for (const [k, v] of Object.entries(st.gates)) {
    if (vars[k] === undefined) vars[k] = v ? 1 : 0;
  }

  if (sheetComputed && typeof sheetComputed === 'object') {
    for (const [k, v] of Object.entries(sheetComputed.attrs || {})) {
      if (Number.isFinite(Number(v))) vars[`A_${k}`] = Number(v);
    }
    for (const [k, v] of Object.entries(sheetComputed.values || {})) {
      if (Number.isFinite(Number(v))) vars[`S_${k}`] = Number(v);
    }
    for (const name of sheetComputed.traitNames || []) vars[traitVar(name)] = 1;
  }

  return vars;
}

/** The last level for this character: rules.maxLevel, a number or a formula of `vars` ({TRAIT_Lichdom}); null = none. */
export function maxLevelOf(rules, vars) {
  const m = rules?.maxLevel;
  if (m === null || m === undefined) return null;
  if (typeof m === 'number') return m;
  const v = evalFormula(m, vars, NaN);
  return Number.isFinite(v) ? Math.floor(v) : null;
}

export function evaluateReadiness(rawState, rawRules, sheetComputed = null) {
  const r = normalizeRules(rawRules);
  const st = normalizeProgressionState(rawState, r);

  const vars = buildFormulaVars(st, r, sheetComputed);
  const maxLevel = maxLevelOf(r, vars);
  if (r.trackLevel && maxLevel !== null && levelOf(st, sheetComputed) >= maxLevel) {
    return { ready: false, atMaxLevel: true, blockedByGate: null };
  }

  if (r.advanceCondition) {
    const ok = evalFormula(r.advanceCondition, vars, 0) > 0;
    const failedGate = r.gates.find(g => !st.gates[g.key]);
    return {
      ready: ok,
      atMaxLevel: false,
      blockedByGate: !ok && failedGate ? failedGate.label : null,
    };
  }

  const failedGate = r.gates.find(g => !st.gates[g.key]);
  if (failedGate) {
    return { ready: false, atMaxLevel: false, blockedByGate: failedGate.label };
  }

  const costEntries = Object.entries(r.advanceCost || {});
  if (costEntries.length > 0) {
    const canAfford = costEntries.every(([k, expr]) => {
      const need = evalFormula(expr, vars, 0);
      return (Number(st.resources[k]) || 0) >= need;
    });
    return { ready: canAfford, atMaxLevel: false, blockedByGate: null };
  }

  const hasAnyResource = r.resources.some(res => (Number(st.resources[res.key]) || 0) > 0);
  return {
    ready: hasAnyResource || r.categories.length > 0,
    atMaxLevel: false,
    blockedByGate: null,
  };
}
