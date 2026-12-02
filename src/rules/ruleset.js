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
  trackerKeys: [],
  promptInstructions: '',
};

export const BLANK_TEMPLATE = {
  ...structuredClone(EMPTY_RULES),
  name: 'Blank',
};

export const CORE_XP_TEMPLATE = {
  name: 'Core Threshold XP',
  buttonLabel: 'Level Up',
  modalTitle: 'Level Up',
  trackLevel: true,
  startLevel: 1,
  // balanced around 10 levels: every level 18 skill points (1 point = +1 skill level, a new skill costs 1 and starts at
  // its baseline 20), +2 attributes at 8, a trait at 3, 6 and 9, and at 4, 7 and 10 one milestone: an ability or an
  // attribute (a shared pool, so characters without spells still get something)
  maxLevel: 10,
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
  categories: [
    {
      id: 'attrs',
      kind: 'attributes',
      label: 'Attributes',
      unitLabel: 'Attribute',
      availableWhen: '{NEXT_LEVEL} == 8',
      budget: 'if({NEXT_LEVEL} == 8, 2, 0)',
      minDelta: 0,
      maxPerAdvance: 2,
      cost: {},
    },
    {
      id: 'milestoneAttrs',
      kind: 'attributes',
      label: 'Milestone: Attribute',
      unitLabel: 'Attribute',
      availableWhen: '{NEXT_LEVEL} == 4 or {NEXT_LEVEL} == 7 or {NEXT_LEVEL} == 10',
      budget: '1',
      sharedPool: 'milestone',
      minDelta: 0,
      maxPerAdvance: 1,
      cost: {},
    },
    {
      id: 'skills',
      kind: 'skills',
      label: 'Skills',
      unitLabel: 'Skill Point',
      availableWhen: '',
      budget: '18',
      allowExisting: true,
      allowNew: true,
      minDelta: 0,
      maxPerAdvance: 18,
      levelStep: 1,
      levelMax: 99,
      newSkillCost: 1,
      useSheetSkillCosts: false,
      cost: {},
    },
    {
      id: 'traits',
      kind: 'traits',
      label: 'Traits',
      unitLabel: 'Trait',
      availableWhen: '{NEXT_LEVEL} % 3 == 0',
      budget: 'if({NEXT_LEVEL} % 3 == 0, 1, 0)',
      maxPicks: 1,
      cost: {},
    },
    {
      id: 'abilities',
      kind: 'abilities',
      label: 'Milestone: Ability',
      unitLabel: 'Ability',
      availableWhen: '{NEXT_LEVEL} == 4 or {NEXT_LEVEL} == 7 or {NEXT_LEVEL} == 10',
      budget: '1',
      sharedPool: 'milestone',
      maxPicks: 1,
      cost: {},
    },
  ],
  trackerKeys: ['xp'],
  promptInstructions: [
    'PROGRESSION AWARDS (XP):',
    'When characters overcome significant challenges, complete objectives, or survive encounters, award Experience by including `"xp": <number>` in their entry inside the `<npcs>` JSON block (for the player, use `"id": "user"`).',
    'Guideline award tiers (do not award XP for trivial actions):',
    '- Minor milestone / easy encounter: 50 to 150',
    '- Standard encounter / solved problem: 200 to 400',
    '- Major boss / pivotal story quest: 500 to 1000',
    'Only output the incremental `"xp"` gained in this turn; do not calculate totals or levels.',
  ].join('\n'),
};

export const CORE_POINT_BUY_TEMPLATE = {
  name: 'Core Point-Buy',
  buttonLabel: 'Allocate Points',
  modalTitle: 'Spend Character Points',
  trackLevel: false,
  startLevel: 1,
  maxLevel: null,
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
      // 1 point = +1 skill level; a new skill takes 1 point and starts at its baseline (Core: 20)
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
  const startLvl = Number(src.startLevel);
  out.startLevel = Number.isFinite(startLvl) && startLvl >= 0 ? Math.floor(startLvl) : 1;
  const maxLvl = Number(src.maxLevel);
  out.maxLevel = src.maxLevel !== null && src.maxLevel !== '' && Number.isFinite(maxLvl) && maxLvl >= out.startLevel
    ? Math.floor(maxLvl)
    : null;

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

  return out;
}

export function validateRules(raw) {
  const errors = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return ['Ruleset must be a JSON object.'];
  }
  const r = normalizeRules(raw);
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
