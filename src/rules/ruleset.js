import { CORE_CATEGORIES } from '../core/constants/levels.js';
import { CORE_MILESTONES } from '../core/constants/milestones.js';
import { CORE_PROMPT_INSTRUCTIONS } from '../core/constants/prompts.js';

// Ruleset schema, normalization, and built-in starter templates (zero hardcoded RPG assumptions).
import { formulaError } from './formula.js';

const KEY_RX = /^[A-Za-z_][A-Za-z0-9_]*$/;
export const CATEGORY_KINDS = ['attributes', 'secondary', 'skills', 'traits', 'abilities'];

export const EMPTY_RULES = {
  name: 'Empty',
  buttonLabel: 'Advance',
  modalTitle: 'Character Advancement',
  trackLevel: false,
  startLevel: 1,
  maxLevel: null,
  // false: everything an advance gives must be allocated before it can be confirmed (Core, D&D); true: what is left
  // is kept for the next advance (GURPS-style)
  carryOver: false,
  resources: [],
  gates: [],
  advanceCondition: '',
  advanceCost: {},
  autoGrants: {
    attrs: {},
    sec: {},
    resources: {},
    notes: '',
  },
  categories: [],
  // hidden milestones (engine/milestones.js): a signal another extension sends (Combat Mode's effect `signal`) that
  // changes the character for good, with a cutscene (NPC Book's playCutscene). Only while progression is on
  milestones: [],
  // respecs (engine/advance.js): a level-up that takes this trait sends the character back to its first level instead
  respecs: [],
  trackerKeys: [],
  promptInstructions: '',
};

export const BLANK_TEMPLATE = {
  ...structuredClone(EMPTY_RULES),
  name: 'Blank',
};

// an ascension's Experience: exactly what the next level (11) costs, on top of what it has (none when it has enough)
const ASCENSION_XP = '{LEVEL} * 1000 - {xp}';

export const CORE_XP_TEMPLATE = {
  name: 'Core Threshold XP',
  buttonLabel: 'Level Up',
  modalTitle: 'Level Up',
  trackLevel: true,
  startLevel: 1,
  // balanced around 10 levels. Skill points each level (+10 with the Quick Study trait; 1 point = +1 skill level, a new
  // skill costs 1 and starts at its baseline 5), and on top of them:
  //   2: 20 · 3: 20, +1 attribute or +1 ability · 4: 20, +1 trait · 5: 50, +1 attribute · 6: 30 · 7: 30, +1 trait or
  //   +1 ability · 8: 50, +2 attributes · 9: 40, +1 attribute or +1 ability · 10: 50, +2 attributes and (+1 ability or +1 trait).
  // The level is the character sheet's (it owns it: this raises it); without a sheet, the level kept here.
  // Traits on a level-up are positive only (negative ones are taken when the character is made). Everything must be
  // allocated: nothing carries over. Learned picked on a level-up brings two more abilities; at level 4 with no positive
  // trait left to take, the trait is +1 attribute (at 7 and 10 the ability is left).
  // 10, two more (11 and 12) after an ascension (The Ritual: a lich, Blessed Virgin: a celestial, War God's Trial: the war god
  // incarnate, Mail order bride!: a Russian doll, The Last Supper: the Maw): the milestones below put on their trait
  maxLevel: '10 + 2 * min(1, {TRAIT_Lichdom} + {TRAIT_Ascended} + {TRAIT_Incarnate} + {TRAIT_Living_Doll} + {TRAIT_Devoured} + {TRAIT_Unbroken} + {TRAIT_Lycanthropy})',
  carryOver: false,
  resources: [
    { key: 'xp', label: 'Experience', trackTotal: true, initial: 0, step: 50, perAdvance: '0' },
  ],
  gates: [],
  advanceCondition: '{xp} >= {LEVEL} * 1000',
  advanceCost: { xp: '{LEVEL} * 1000' },
  autoGrants: {
    attrs: {},
    sec: {},
    resources: {},
    notes: '',
  },
  categories: CORE_CATEGORIES,
  milestones: CORE_MILESTONES,
  respecs: [{ trait: 'What a horrid mess', again: 'Are you... Serious?', grant: { xp: '{LEVEL} * ({LEVEL} - 1) * 500' } }],
  trackerKeys: ['xp'],
  promptInstructions: CORE_PROMPT_INSTRUCTIONS,
};

export const CORE_POINT_BUY_TEMPLATE = {
  name: 'Core Point-Buy',
  buttonLabel: 'Allocate Points',
  modalTitle: 'Spend Character Points',
  trackLevel: false,
  startLevel: 1,
  maxLevel: null,
  // unspent points stay for later
  carryOver: true,
  resources: [
    { key: 'points', label: 'Unspent Points', trackTotal: true, initial: 0, step: 1, perAdvance: '0' },
  ],
  gates: [
    { key: 'rest_zone', label: 'Safe / Rest Zone', default: true },
  ],
  advanceCondition: '{points} > 0 and {rest_zone} == 1',
  advanceCost: {},
  autoGrants: {
    attrs: {},
    sec: {},
    resources: {},
    notes: '',
  },
  categories: [
    {
      id: 'attrs',
      kind: 'attributes',
      label: 'Attributes',
      unitLabel: 'Attribute',
      availableWhen: '',
      minDelta: 0,
      maxPerAdvance: 5,
      cost: { points: 10 },
    },
    {
      id: 'sec',
      kind: 'secondary',
      label: 'Secondary Stats',
      unitLabel: 'Secondary Stat',
      availableWhen: '',
      minDelta: 0,
      maxPerAdvance: 5,
      cost: { points: 2 },
    },
    {
      id: 'skills',
      kind: 'skills',
      label: 'Skills',
      unitLabel: 'Skill',
      availableWhen: '',
      allowExisting: true,
      allowNew: true,
      minDelta: 0,
      maxPerAdvance: 10,
      // 1 point = +1 skill level; a new skill takes 1 point and starts at its baseline (Core: 5)
      levelStep: 1,
      levelMax: 99,
      newSkillCost: 1,
      useSheetSkillCosts: true,
      cost: { points: 1 },
    },
    {
      id: 'traits',
      kind: 'traits',
      label: 'Traits',
      unitLabel: 'Trait',
      availableWhen: '',
      maxPicks: 5,
      cost: { points: 5 },
    },
    {
      // Learned bought here: its two spells are free (filled before the paid ones)
      id: 'learned',
      kind: 'abilities',
      label: 'Learned: Spells',
      unitLabel: 'Spell',
      availableWhen: '{PICKED_TRAIT_Learned} > 0',
      budget: '2 * {PICKED_TRAIT_Learned}',
      maxPicks: 2,
      cost: {},
    },
    {
      id: 'abilities',
      kind: 'abilities',
      label: 'Abilities',
      unitLabel: 'Ability',
      availableWhen: '',
      maxPicks: 5,
      cost: { points: 5 },
    },
  ],
  trackerKeys: ['points', 'rest_zone'],
  promptInstructions: [
    'PROGRESSION AWARDS (CHARACTER POINTS & REST ZONES):',
    'At the conclusion of a scene, training montage, or completed objective, award Character Points via `"points": <number>` in the character\'s `<npcs>` JSON entry (use `"id": "user"` for the player).',
    'Award scale: 1 point for minor progress, 2-3 points for completing a chapter/quest, 4-5 points for major accomplishments.',
    'If the party enters or leaves a safe haven / rest area where training is possible, you may include `"rest_zone": true` or `"rest_zone": false`.',
  ].join('\n'),
};

export const BUILTIN_TEMPLATES = {
  'blank': BLANK_TEMPLATE,
  'core-xp': CORE_XP_TEMPLATE,
  'core-point-buy': CORE_POINT_BUY_TEMPLATE,
};

const cleanKey = (k) => {
  const s = String(k ?? '').trim();
  return KEY_RX.test(s) ? s : '';
};

function normalizeCostMap(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw)) {
    const key = cleanKey(k);
    if (!key) continue;
    if (typeof v === 'number' && Number.isFinite(v)) out[key] = v;
    else if (typeof v === 'string' && v.trim() !== '') out[key] = v.trim();
  }
  return out;
}

function normalizeNumMap(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw)) {
    const key = cleanKey(k);
    const n = Number(v);
    if (key && Number.isFinite(n) && n !== 0) out[key] = Math.round(n);
  }
  return out;
}

function positiveIntOrNull(val) {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : null;
}

export function normalizeRules(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const out = structuredClone(EMPTY_RULES);

  if (typeof src.name === 'string' && src.name.trim()) out.name = src.name.trim();
  if (typeof src.buttonLabel === 'string' && src.buttonLabel.trim()) out.buttonLabel = src.buttonLabel.trim();
  if (typeof src.modalTitle === 'string' && src.modalTitle.trim()) out.modalTitle = src.modalTitle.trim();

  out.trackLevel = Boolean(src.trackLevel);
  out.carryOver = Boolean(src.carryOver);
  const startLvl = Number(src.startLevel);
  out.startLevel = Number.isFinite(startLvl) && startLvl >= 0 ? Math.floor(startLvl) : 1;
  // the last level: a number, or a formula of the character's variables ("10 + 2 * {TRAIT_Lichdom}"); null = none
  const maxLvl = Number(src.maxLevel);
  out.maxLevel = src.maxLevel !== null && src.maxLevel !== undefined && String(src.maxLevel).trim() !== '' && Number.isFinite(maxLvl)
    ? (maxLvl >= out.startLevel ? Math.floor(maxLvl) : null)
    : typeof src.maxLevel === 'string' && src.maxLevel.trim() ? src.maxLevel.trim() : null;

  const seenRes = new Set();
  for (const r of Array.isArray(src.resources) ? src.resources : []) {
    if (!r || typeof r !== 'object') continue;
    const key = cleanKey(r.key);
    if (!key || seenRes.has(key)) continue;
    seenRes.add(key);
    const init = Number(r.initial);
    const step = Number(r.step);
    out.resources.push({
      key,
      label: typeof r.label === 'string' && r.label.trim() ? r.label.trim() : key,
      trackTotal: Boolean(r.trackTotal),
      initial: Number.isFinite(init) ? init : 0,
      step: Number.isFinite(step) && step > 0 ? step : 1,
      perAdvance: typeof r.perAdvance === 'number' || typeof r.perAdvance === 'string' ? String(r.perAdvance).trim() : '0',
    });
  }

  const seenGates = new Set();
  for (const g of Array.isArray(src.gates) ? src.gates : []) {
    if (!g || typeof g !== 'object') continue;
    const key = cleanKey(g.key);
    if (!key || seenGates.has(key) || seenRes.has(key)) continue;
    seenGates.add(key);
    out.gates.push({
      key,
      label: typeof g.label === 'string' && g.label.trim() ? g.label.trim() : key,
      default: Boolean(g.default),
    });
  }

  out.advanceCondition = typeof src.advanceCondition === 'string' ? src.advanceCondition.trim() : '';
  out.advanceCost = normalizeCostMap(src.advanceCost);

  const ag = src.autoGrants && typeof src.autoGrants === 'object' ? src.autoGrants : {};
  out.autoGrants = {
    attrs: normalizeNumMap(ag.attrs),
    sec: normalizeNumMap(ag.sec),
    resources: normalizeCostMap(ag.resources),
    notes: typeof ag.notes === 'string' ? ag.notes.trim() : '',
  };

  const seenCats = new Set();
  for (const c of Array.isArray(src.categories) ? src.categories : []) {
    if (!c || typeof c !== 'object') continue;
    const id = cleanKey(c.id);
    const kind = String(c.kind ?? '').trim().toLowerCase();
    if (!id || seenCats.has(id) || !CATEGORY_KINDS.includes(kind)) continue;
    seenCats.add(id);

    const minD = Number(c.minDelta);
    const maxP = Number(c.maxPerAdvance);
    const allowedKeys = Array.isArray(c.allowedKeys)
      ? c.allowedKeys.map(x => String(x ?? '').trim()).filter(Boolean)
      : [];

    out.categories.push({
      id,
      kind,
      label: typeof c.label === 'string' && c.label.trim() ? c.label.trim() : id,
      unitLabel: typeof c.unitLabel === 'string' && c.unitLabel.trim() ? c.unitLabel.trim() : '',
      availableWhen: typeof c.availableWhen === 'string' ? c.availableWhen.trim() : '',
      budget: typeof c.budget === 'number' || typeof c.budget === 'string' ? String(c.budget).trim() : '',
      sharedPool: cleanKey(c.sharedPool),
      allowedKeys,
      allowExisting: c.allowExisting !== false,
      allowNew: c.allowNew !== false,
      minDelta: Number.isFinite(minD) ? Math.floor(minD) : 0,
      maxPerAdvance: Number.isFinite(maxP) && maxP > 0 ? Math.floor(maxP) : 99,
      maxPicks: positiveIntOrNull(c.maxPicks),
      // traits: the kinds of trait it may take (['positive'], ['negative']; [] = any)
      entryKinds: (Array.isArray(c.entryKinds) ? c.entryKinds : []).map(x => String(x ?? '').trim().toLowerCase()).filter(x => x === 'positive' || x === 'negative'),
      // traits and abilities: only library entries whose own requirements have this clause ('Level == 10': the level 10
      // perks); '' = any
      entryRequires: typeof c.entryRequires === 'string' ? c.entryRequires.trim() : '',
      useSheetSkillCosts: Boolean(c.useSheetSkillCosts),
      // skills: how many skill levels one point raises (Core d100: 1), and the highest level a skill can reach
      levelStep: Number(c.levelStep) > 0 ? Math.floor(Number(c.levelStep)) : 1,
      // skills: points a new skill takes to be learned at its baseline (Core d100: 1); points past that raise it
      newSkillCost: Number(c.newSkillCost) > 0 ? Math.floor(Number(c.newSkillCost)) : 0,
      levelMax: Number.isFinite(Number(c.levelMax)) && c.levelMax !== null && c.levelMax !== '' ? Math.floor(Number(c.levelMax)) : null,
      cost: normalizeCostMap(c.cost),
    });
  }

  const explicitKeys = Array.isArray(src.trackerKeys)
    ? src.trackerKeys.map(cleanKey).filter(Boolean)
    : [];
  out.trackerKeys = explicitKeys.length
    ? [...new Set(explicitKeys)]
    : [...seenRes, ...seenGates];

  out.promptInstructions = typeof src.promptInstructions === 'string' ? src.promptInstructions.trim() : '';
  out.milestones = (Array.isArray(src.milestones) ? src.milestones : []).map(normalizeMilestone).filter(Boolean);
  // respecs: { trait, again, grant }. trait: a level-up that takes it resets the character instead (the sheet's
  // applyChanges reset: a fresh first level of its race) and grant ({ resource key: formula }, the level before it)
  // goes to its progression; once in a lifetime. again: the trait it takes in its place after that ('' = it just has it)
  out.respecs = (Array.isArray(src.respecs) ? src.respecs : []).map(x => (x && String(x.trait ?? '').trim() ? {
    trait: String(x.trait).trim(),
    again: String(x.again ?? '').trim(),
    grant: Object.fromEntries(Object.entries(x.grant && typeof x.grant === 'object' ? x.grant : {}).map(([k, f]) => [String(k).trim(), String(f ?? '').trim()]).filter(([k, f]) => k && f)),
  } : null)).filter(Boolean);

  return out;
}

/**
 * One milestone: { signal, trait, cutscene: { title, prompt }, changes, combat: { conditions }, narrative }, or null without a signal.
 *   signal    the signal's name (Combat Mode's effect `signal`)
 *   trait     only for a character with this trait ('' = anyone)
 *   unless    never for a character with this trait, or any of these traits (one the milestone gave: it happens once)
 *   cutscene  NPC Book's playCutscene: a title, and the prompt the story LLM narrates it from ({{name}}: the character)
 *   changes   the character sheet's applyChanges patch (race, level, traits { add, remove }…), applied at once
 *   grant     { resource key: formula }: added to the character's progression resources after the changes ({LEVEL}, {xp}…;
 *             never below 0). Core: an ascension's Experience, exactly what level 11 costs
 *   combat    what the fight does now: conditions (rules conditions of Combat Mode) on the character
 *   narrative reached from the story instead of a signal (normalizeNarrative)
 */
function normalizeMilestone(m) {
  if (!m || typeof m !== 'object') return null;
  const signal = String(m.signal ?? '').trim();
  if (!signal) return null;
  const cs = m.cutscene && typeof m.cutscene === 'object' ? m.cutscene : null;
  const names = (v) => (Array.isArray(v) ? v : v ? [v] : []).map(x => String(x ?? '').trim()).filter(Boolean);
  return {
    signal,
    trait: String(m.trait ?? '').trim(),
    race: String(m.race ?? '').trim(),
    unless: names(m.unless),
    cutscene: cs && String(cs.prompt ?? '').trim() ? { title: String(cs.title ?? '').trim(), prompt: String(cs.prompt).trim() } : null,
    changes: m.changes && typeof m.changes === 'object' ? structuredClone(m.changes) : null,
    grant: m.grant && typeof m.grant === 'object' && Object.keys(m.grant).length
      ? Object.fromEntries(Object.entries(m.grant).map(([k, f]) => [String(k).trim(), String(f ?? '').trim()]).filter(([k, f]) => k && f)) : null,
    combat: { conditions: names(m.combat?.conditions) },
    narrative: normalizeNarrative(m.narrative),
  };
}

/**
 * A narrative milestone's story steps, or null: the milestone is reached from the story (NPC Book's tracker), not from
 * a fight's signal. { key, instruction, count, values: [{ value, max, intact, changes }] }
 *   key          the tracker key the story LLM writes in the character's <npcs> entry
 *   instruction  what the LLM is told about the key ({{name}}: the character). Told only while a character with the
 *                milestone's trait is in the scene, and only about those characters
 *   count        how many steps reach the milestone
 *   values       what a step can be: a reported text that contains `value` counts as that step, at most `max` times
 *                (0 = no limit). `changes`: the sheet's applyChanges patch for each such step (a limb gone). `intact`:
 *                a trait the sheet must not have unless the steps of this value put it there: a sheet that has it
 *                otherwise (the limb was lost some other way) starts the steps over
 *   match        the state machine's patterns: regular expressions (text, case ignored) run over the messages of the
 *                reply (the player's message and the reply itself; NPC Book's onTrackerEntry `text`). A match's named
 *                group `value` (or its first group) names the step ("I eat my arm" → arm). [] = none
 *   confirm      how a step is counted: 'tracker' (the tracker key alone; the default without `match`), 'both' (a
 *                pattern on the messages AND the tracker key, both naming that value in the same reply: the default
 *                with `match`), 'either' (a pattern, else the tracker key)
 */
function normalizeNarrative(n) {
  if (!n || typeof n !== 'object') return null;
  const key = cleanKey(n.key);
  if (!key) return null;
  const values = (Array.isArray(n.values) ? n.values : []).map(v => (v && typeof v === 'object' ? {
    value: String(v.value ?? '').trim().toLowerCase(),
    max: Number(v.max) > 0 ? Math.floor(Number(v.max)) : 0,
    intact: String(v.intact ?? '').trim(),
    changes: v.changes && typeof v.changes === 'object' ? structuredClone(v.changes) : null,
  } : null)).filter(v => v && v.value);
  if (!values.length) return null;
  const match = (Array.isArray(n.match) ? n.match : n.match ? [n.match] : []).map(x => String(x ?? '').trim()).filter(x => {
    try { new RegExp(x, 'i'); return !!x; } catch { return false; }
  });
  const confirm = ['tracker', 'both', 'either'].includes(String(n.confirm ?? '').trim()) ? String(n.confirm).trim() : (match.length ? 'both' : 'tracker');
  return {
    key,
    instruction: String(n.instruction ?? '').trim(),
    count: Number(n.count) > 0 ? Math.floor(Number(n.count)) : 1,
    values,
    match,
    confirm,
  };
}

export function validateRules(raw) {
  const errors = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return ['Ruleset must be a JSON object.'];
  }
  for (const m of Array.isArray(raw.milestones) ? raw.milestones : []) {
    for (const x of Array.isArray(m?.narrative?.match) ? m.narrative.match : m?.narrative?.match ? [m.narrative.match] : []) {
      try { new RegExp(String(x), 'i'); } catch (e) { errors.push(`milestones ${m.signal}: narrative.match ${x}: ${e.message}`); }
    }
  }
  const r = normalizeRules(raw);
  if (typeof r.maxLevel === 'string') {
    const err = formulaError(r.maxLevel);
    if (err) errors.push(`maxLevel: ${err}`);
  }
  if (r.advanceCondition) {
    const err = formulaError(r.advanceCondition);
    if (err) errors.push(`advanceCondition: ${err}`);
  }
  for (const [k, expr] of Object.entries(r.advanceCost)) {
    const err = formulaError(expr);
    if (err) errors.push(`advanceCost.${k}: ${err}`);
  }
  for (const res of r.resources) {
    if (res.perAdvance) {
      const err = formulaError(res.perAdvance);
      if (err) errors.push(`resources.${res.key}.perAdvance: ${err}`);
    }
  }
  for (const cat of r.categories) {
    if (cat.availableWhen) {
      const err = formulaError(cat.availableWhen);
      if (err) errors.push(`categories.${cat.id}.availableWhen: ${err}`);
    }
    if (cat.budget) {
      const err = formulaError(cat.budget);
      if (err) errors.push(`categories.${cat.id}.budget: ${err}`);
    }
    for (const [k, expr] of Object.entries(cat.cost)) {
      const err = formulaError(expr);
      if (err) errors.push(`categories.${cat.id}.cost.${k}: ${err}`);
    }
  }
  return errors;
}
