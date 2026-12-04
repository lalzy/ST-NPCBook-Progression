// Hidden milestones (rules.milestones): another extension sends a signal (Combat Mode's effect `signal`, through its ask
// "signal"), and a milestone of that name, for a character with its trait, happens: the cutscene (NPC Book's
// playCutscene, not awaited: it comes on top of whatever is open and goes away by itself), the sheet's changes at once
// (applyChanges: the race, the level, traits), and what the fight does now (conditions on the character: Combat's
// transformation). Only while progression is on. Nothing of it is shown before it happens (the trait is hidden).
const lc = (s) => String(s ?? '').trim().toLowerCase();
/** Does a character with these trait names fall under the milestone's unless (any one of its traits)? */
const barred = (m, names) => (Array.isArray(m.unless) ? m.unless : m.unless ? [m.unless] : []).some(u => (names || []).some(n => lc(n) === lc(u)));

/** The milestone for signal `name` that a character with these traits reaches (has its trait, not its unless), or null. */
export function milestoneFor(rules, name, traitNames = []) {
  const have = new Set((traitNames || []).map(lc));
  return (rules?.milestones || []).find(m => lc(m.signal) === lc(name) && (!m.trait || have.has(lc(m.trait))) && !barred(m, traitNames)) || null;
}

/** A cutscene prompt with {{name}} put in. */
export const cutscenePrompt = (text, name) => String(text ?? '').replace(/\{\{\s*name\s*\}\}/gi, String(name || 'the character'));

/**
 * Signal `name` for character `key` (displayed as `who`): the milestone happens. deps: { traitNames(key), applyChanges(key,
 * patch), playCutscene({ title, prompt, name }) }. Returns { conditions, text } for Combat Mode (the conditions to put on
 * now), or null when no milestone answers it.
 */
export function reachMilestone(rules, { name, key, who }, deps) {
  if (!key) return null;
  const m = milestoneFor(rules, name, deps.traitNames?.(key) || []);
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
  return { conditions: [...m.combat.conditions] };
}

// ── narrative milestones (milestones[].narrative): reached from the story, not from a fight ──
// The story LLM reports a step in the character's <npcs> entry (the milestone's tracker key); Progression keeps the steps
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
 * One tracker entry for character `key` (shown as `who`): the narrative steps it reports. `data`: Progression's state
 * for the character (normalized), changed in place. deps: as reachMilestone. Returns true when anything changed.
 */
export function applyNarrative(rules, data, entry, { key, who }, deps) {
  if (!entry || typeof entry !== 'object' || !key) return false;
  let changed = false;
  const lcEntry = Object.fromEntries(Object.entries(entry).map(([k, v]) => [lc(k), v]));
  for (const m of rules?.milestones || []) {
    const n = m.narrative;
    if (!n) continue;
    const steps = reported(n, lcEntry[lc(n.key)]);
    if (!steps.length) continue;
    const names0 = deps.traitNames?.(key) || [];
    if ((m.trait && !has(names0, m.trait)) || barred(m, names0)) continue;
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
        reachMilestone(rules, { name: m.signal, key, who }, deps);
        done = [];
        break;
      }
    }
    data.narrative[m.signal] = done;
  }
  return changed;
}
