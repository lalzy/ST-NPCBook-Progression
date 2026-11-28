// Pure progression state normalization, variable context builder, and readiness evaluation.
import { evalFormula } from '../rules/formula.js';
import { normalizeRules } from '../rules/ruleset.js';

const copy = (o) => JSON.parse(JSON.stringify(o ?? null));

/**
 * Create a fresh progression state object for a character instance from `rules`.
 */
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
    level: r.startLevel,
    resources,
    totals,
    gates,
    advancements: 0,
    history: [],
  };
}

/**
 * Normalize an existing progression state against `rules`, preserving stored progress
 * while backfilling newly added resources or gates.
 */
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
    history: Array.isArray(rawState.history) ? copy(rawState.history).slice(-50) : [],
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
  return st;
}

/**
 * Build the flat numeric variable map used by ruleset formulas and Character Sheet `canAcquire`.
 * Includes {LEVEL}, {ADVANCEMENTS}, every resource key, {TOTAL_<key>}, every gate (1 or 0),
 * and optional sheet attributes ({A_<key>}) / computed stats.
 */
export function buildFormulaVars(rawState, rawRules, sheetComputed = null) {
  const r = normalizeRules(rawRules);
  const st = normalizeProgressionState(rawState, r);
  const vars = {
    LEVEL: st.level,
    Level: st.level,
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
  }

  return vars;
}

/**
 * Evaluate whether a character is currently eligible to advance / spend progression resources.
 * Returns { ready: boolean, atMaxLevel: boolean, blockedByGate: string | null }.
 */
export function evaluateReadiness(rawState, rawRules, sheetComputed = null) {
  const r = normalizeRules(rawRules);
  const st = normalizeProgressionState(rawState, r);

  if (r.trackLevel && r.maxLevel !== null && st.level >= r.maxLevel) {
    return { ready: false, atMaxLevel: true, blockedByGate: null };
  }

  const vars = buildFormulaVars(st, r, sheetComputed);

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
