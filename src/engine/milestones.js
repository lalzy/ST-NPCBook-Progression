// Hidden milestones (rules.milestones): another extension sends a signal (Combat Mode's effect `signal`, through its ask
// "signal"), and a milestone of that name, for a character with its trait, happens: the cutscene (NPC Book's
// playCutscene, not awaited: it comes on top of whatever is open and goes away by itself), the sheet's changes at once
// (applyChanges: the race, the level, traits), and what the fight does now (conditions on the character: Combat's
// transformation). Only while progression is on. Nothing of it is shown before it happens (the trait is hidden).
import { buildFormulaVars, normalizeProgressionState } from './state.js';
import { evalFormula } from '../rules/formula.js';

const lc = (s) => String(s ?? '').trim().toLowerCase();
/** Does a character with these trait names fall under the milestone's unless (any one of its traits)? */
const barred = (m, names) => (Array.isArray(m.unless) ? m.unless : m.unless ? [m.unless] : []).some(u => (names || []).some(n => lc(n) === lc(u)));
/** Does a character match the milestone's optional race (by explicit race or by having the race's own trait)? */
const raceMatches = (m, race, names) => !m.race || lc(race) === lc(m.race) || (names || []).some(n => lc(n) === lc(m.race));

/** The milestone for signal `name` that a character with these traits reaches (has its trait, not its unless), or null. */
export function milestoneFor(rules, name, traitNames = [], race = '') {
  const have = new Set((traitNames || []).map(lc));
  return (rules?.milestones || []).find(m => lc(m.signal) === lc(name) && (!m.trait || have.has(lc(m.trait))) && raceMatches(m, race, traitNames) && !barred(m, traitNames)) || null;
}

/** A cutscene prompt with {{name}} put in. */
export const cutscenePrompt = (text, name) => String(text ?? '').replace(/\{\{\s*name\s*\}\}/gi, String(name || 'the character'));

/**
 * A milestone's grant ({ resource key: formula }): each formula, worked out on the character's progression after the
 * sheet's changes ({LEVEL}, {xp}…), is added to that resource (never less than 0). `state`: the character's progression
 * to change in place; without it, deps.getState(key) is read and deps.setState(key, state) written.
 */
function grantResources(rules, m, key, deps, state) {
  const own = !state;
  const st = state || normalizeProgressionState(deps.getState?.(key), rules);
  const vars = buildFormulaVars(st, rules, deps.computed?.(key) || null);
  let any = false;
  for (const [k, f] of Object.entries(m.grant)) {
    const add = Math.max(0, Math.round(evalFormula(f, vars, 0)));
    if (!add) continue;
    st.resources[k] = (Number(st.resources[k]) || 0) + add;
    if ((rules?.resources || []).find(r => r.key === k)?.trackTotal) st.totals[k] = (Number(st.totals[k]) || 0) + add;
    any = true;
  }
  if (any && own) deps.setState?.(key, st);
}

/**
 * Signal `name` for character `key` (displayed as `who`): the milestone happens. deps: { traitNames(key), applyChanges(key,
 * patch), playCutscene({ title, prompt, name }), computed(key), getState(key), setState(key, state) }. `state`: the
 * character's progression, when the caller holds it (a narrative step): the grant goes on it. Returns { conditions,
 * text } for Combat Mode (the conditions to put on now), or null when no milestone answers it.
 */
export function reachMilestone(rules, { name, key, who }, deps, state = null) {
  if (!key) return null;
  const m = milestoneFor(rules, name, deps.traitNames?.(key) || [], deps.race?.(key) || '');
  if (!m) return null;
  if (m.cutscene) {
    try {
      const p = deps.playCutscene?.({ title: m.cutscene.title, prompt: cutscenePrompt(m.cutscene.prompt, who), name: who });
      if (p && typeof p.catch === 'function') p.catch(e => console.warn('[Progression] cutscene failed', e));
    } catch (e) { console.warn('[Progression] cutscene failed', e); }
  }
  if (m.changes) {
    const r = deps.applyChanges?.(key, m.changes);
    if (r && r.ok === false) console.warn(`[Progression] milestone ${m.signal}: the sheet refused the changes`, r.error);
  }
  if (m.grant) grantResources(rules, m, key, deps, state);
  return { conditions: [...m.combat.conditions] };
}

// ── narrative milestones (milestones[].narrative): reached from the story, not from a fight ──
// A state machine over the story: the reply's messages are checked with the rule-set's patterns (match: "I eat my arm"),
// and the story LLM reports a step in the character's <npcs> entry (the milestone's tracker key); `confirm` says which
// of the two a step needs (Core: both, so neither a stray phrase nor a wrong report alone counts). Progression keeps the steps
// in its own data for that character (state.narrative, by signal: it rolls back with swipes), applies each step's sheet
// changes, and when enough steps are there the milestone happens (reachMilestone: the cutscene, the sheet's changes).
// The LLM is told about the key only while a character with the milestone's trait is in the scene.

const has = (names, t) => (names || []).some(n => lc(n) === lc(t));

/** The tracker keys of the rules' narrative milestones. */
export const narrativeKeys = (rules) => [...new Set((rules?.milestones || []).filter(m => m.narrative).map(m => m.narrative.key))];

/**
 * The tracking-prompt lines for the narrative milestones of the characters present: [{ name, traitNames }]. One line
 * per milestone, naming only the characters that have its trait; '' when none.
 */
export function narrativeInstructions(rules, present = []) {
  const lines = [];
  for (const m of rules?.milestones || []) {
    const n = m.narrative;
    if (!n?.instruction) continue;
    const who = (present || []).filter(p => p?.name && (!m.trait || has(p.traitNames, m.trait)) && !barred(m, p.traitNames)).map(p => p.name);
    for (const name of [...new Set(who)]) lines.push(`- ${cutscenePrompt(n.instruction, name)}`);
  }
  return lines.join('\n');
}

/** The steps a tracker value reports: "leg", ["leg", "arm"], "her left arm" → ['leg'] / ['leg', 'arm'] / ['arm']. */
function reported(n, raw) {
  const list = Array.isArray(raw) ? raw : raw === undefined || raw === null || raw === '' || raw === false ? [] : [raw];
  const out = [];
  for (const x of list) {
    const s = lc(x);
    const v = n.values.find(y => s.includes(y.value));
    if (v) out.push(v);
  }
  return out;
}

/**
 * The steps the reply's messages show (the state machine's patterns, `narrative.match`): every match of every pattern
 * over every text, its named group `value` (or first group) as the step. `texts`: the messages' text.
 */
export function matchedSteps(n, texts = []) {
  const out = [];
  for (const src of n?.match || []) {
    let rx;
    try { rx = new RegExp(src, 'gi'); } catch { continue; }
    for (const text of (texts || []).map(x => String(x ?? '')).filter(Boolean)) {
      for (const m of text.matchAll(rx)) {
        const said = lc(m.groups?.value ?? m[1] ?? m[0]);
        const v = n.values.find(y => said.includes(y.value));
        if (v) out.push(v);
      }
    }
  }
  return out;
}

/**
 * The steps that count in one reply, by the narrative's `confirm`: 'tracker' the tracker key's, 'either' the patterns'
 * (else the tracker key's), 'both' only those the patterns and the tracker key both name (each value as many times as
 * both have it: "I eat my arm" with "self_devoured": "arm"; neither alone counts).
 */
function countedSteps(n, tracked, matched) {
  if (n.confirm === 'either') return matched.length ? matched : tracked;
  if (n.confirm !== 'both') return tracked;
  const left = [...matched];
  return tracked.filter(v => { const i = left.indexOf(v); if (i < 0) return false; left.splice(i, 1); return true; });
}

/**
 * One tracker entry for character `key` (shown as `who`): the narrative steps it reports. `data`: Progression's state
 * for the character (normalized), changed in place. `texts`: the reply's messages (the player's message and the reply
 * itself), for the narrative's patterns. deps: as reachMilestone. Returns true when anything changed.
 */
export function applyNarrative(rules, data, entry, { key, who, texts = [] }, deps) {
  if (!entry || typeof entry !== 'object' || !key) return false;
  let changed = false;
  const lcEntry = Object.fromEntries(Object.entries(entry).map(([k, v]) => [lc(k), v]));
  for (const m of rules?.milestones || []) {
    const n = m.narrative;
    if (!n) continue;
    const steps = countedSteps(n, reported(n, lcEntry[lc(n.key)]), matchedSteps(n, texts));
    if (!steps.length) continue;
    const names0 = deps.traitNames?.(key) || [];
    const race0 = deps.race?.(key) || '';
    if ((m.trait && !has(names0, m.trait)) || !raceMatches(m, race0, names0) || barred(m, names0)) continue;
    data.narrative = data.narrative || {};
    let done = Array.isArray(data.narrative[m.signal]) ? [...data.narrative[m.signal]] : [];
    for (const v of steps) {
      // intact: a trait the sheet has that no step of its value put there (lost some other way): the steps start over
      const names = deps.traitNames?.(key) || [];
      if (n.values.some(x => x.intact && has(names, x.intact) && !done.includes(x.value))) done = [];
      const counted = done.filter(x => x === v.value).length;
      if (v.max && counted >= v.max) continue;
      done.push(v.value);
      changed = true;
      if (v.changes) {
        const r = deps.applyChanges?.(key, v.changes);
        if (r && r.ok === false) console.warn(`[Progression] milestone ${m.signal}: the sheet refused a step's changes`, r.error);
      }
      if (done.length >= n.count) {
        reachMilestone(rules, { name: m.signal, key, who }, deps, data);
        done = [];
        break;
      }
    }
    data.narrative[m.signal] = done;
  }
  return changed;
}
