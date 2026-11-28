// AI <npcs> tracker entry parser and manual override helpers (instance-scoped).
import { normalizeRules } from '../rules/ruleset.js';
import { normalizeProgressionState } from './state.js';

const cleanKey = (k) => String(k ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');

function parseBool(v) {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  const s = String(v ?? '').trim().toLowerCase();
  if (['true', 'yes', '1', 'on', 'enter', 'entered'].includes(s)) return true;
  if (['false', 'no', '0', 'off', 'leave', 'left'].includes(s)) return false;
  return null;
}

/**
 * Apply an AI `<npcs>` tracker entry (or greeting entry) to a character's progression state.
 * Only processes keys listed in `rules.trackerKeys` (or a nested `entry.progression` object).
 * Returns `{ state, changed: boolean }`.
 */
export function applyTrackerAwards(rawState, entry, rawRules) {
  const r = normalizeRules(rawRules);
  const st = normalizeProgressionState(rawState, r);
  if (!entry || typeof entry !== 'object') return { state: st, changed: false };

  const allowed = new Set(r.trackerKeys.map(cleanKey));
  if (!allowed.size) return { state: st, changed: false };

  const resByNorm = new Map(r.resources.map(res => [cleanKey(res.key), res]));
  const gateByNorm = new Map(r.gates.map(g => [cleanKey(g.key), g]));

  const candidates = { ...entry };
  if (entry.progression && typeof entry.progression === 'object' && !Array.isArray(entry.progression)) {
    Object.assign(candidates, entry.progression);
  }

  let changed = false;
  for (const [rawK, rawV] of Object.entries(candidates)) {
    const norm = cleanKey(rawK);
    if (!allowed.has(norm)) continue;

    const res = resByNorm.get(norm);
    if (res) {
      const delta = Number(rawV);
      if (Number.isFinite(delta) && delta !== 0) {
        st.resources[res.key] = Math.max(0, (Number(st.resources[res.key]) || 0) + delta);
        if (res.trackTotal && delta > 0) {
          st.totals[res.key] = (Number(st.totals[res.key]) || 0) + delta;
        }
        changed = true;
      }
      continue;
    }

    const gate = gateByNorm.get(norm);
    if (gate) {
      const b = parseBool(rawV);
      if (b !== null && st.gates[gate.key] !== b) {
        st.gates[gate.key] = b;
        changed = true;
      }
    }
  }

  return { state: st, changed };
}

/**
 * Manual override: add or subtract `delta` from a resource (clamped at 0).
 */
export function adjustResource(rawState, resourceKey, delta, rawRules) {
  const r = normalizeRules(rawRules);
  const st = normalizeProgressionState(rawState, r);
  const d = Number(delta);
  if (!Number.isFinite(d) || d === 0) return st;

  const res = r.resources.find(x => x.key === resourceKey);
  const cur = Number(st.resources[resourceKey]) || 0;
  const next = Math.max(0, cur + d);
  st.resources[resourceKey] = next;

  if (res?.trackTotal && d > 0) {
    st.totals[resourceKey] = (Number(st.totals[resourceKey]) || 0) + d;
  }
  return st;
}

/**
 * Manual override: set an exact value for a resource.
 */
export function setResourceValue(rawState, resourceKey, value, rawRules) {
  const r = normalizeRules(rawRules);
  const st = normalizeProgressionState(rawState, r);
  const v = Number(value);
  if (!Number.isFinite(v)) return st;
  st.resources[resourceKey] = Math.max(0, v);
  return st;
}

/**
 * Manual override: toggle or set a contextual gate (e.g. `rest_zone`).
 */
export function setGateValue(rawState, gateKey, value, rawRules) {
  const r = normalizeRules(rawRules);
  const st = normalizeProgressionState(rawState, r);
  st.gates[gateKey] = Boolean(value);
  return st;
}
