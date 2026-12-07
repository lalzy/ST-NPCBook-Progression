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
  maxLevel: '10 + 2 * min(1, {TRAIT_Lichdom} + {TRAIT_Ascended} + {TRAIT_Incarnate} + {TRAIT_Living_Doll} + {TRAIT_Devoured} + {TRAIT_Unbroken})',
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
  categories: [
    {
      id: 'attrs',
      kind: 'attributes',
      label: 'Attributes',
      unitLabel: 'Attribute',
      availableWhen: '{NEXT_LEVEL} == 5 or {NEXT_LEVEL} == 8 or {NEXT_LEVEL} == 10',
      budget: 'if({NEXT_LEVEL} == 5, 1, 2)',
      minDelta: 0,
      maxPerAdvance: 2,
      cost: {},
    },
    {
      // levels 3 and 9: an attribute or an ability (one pool)
      id: 'choiceAttrs',
      kind: 'attributes',
      label: 'Attribute or Ability: Attribute',
      unitLabel: 'Attribute',
      availableWhen: '{NEXT_LEVEL} == 3 or {NEXT_LEVEL} == 9',
      budget: '1',
      sharedPool: 'attrOrAbility',
      minDelta: 0,
      maxPerAdvance: 1,
      cost: {},
    },
    {
      id: 'skills',
      kind: 'skills',
      label: 'Skills',
      unitLabel: 'Skill Point',
      // none at 11 and 12 (a lich's or a celestial's levels: their picks only)
      availableWhen: '{NEXT_LEVEL} <= 10',
      // 20 at levels 2-4, 50 at 5, 30 at 6-7, 50 at 8, 40 at 9, 50 at 10
      budget: 'if({NEXT_LEVEL} == 5 or {NEXT_LEVEL} == 8 or {NEXT_LEVEL} == 10, 50, if({NEXT_LEVEL} == 9, 40, if({NEXT_LEVEL} >= 6, 30, 20))) + 10 * {TRAIT_Quick_Study}',
      allowExisting: true,
      allowNew: true,
      minDelta: 0,
      maxPerAdvance: 99,
      levelStep: 1,
      levelMax: 99,
      newSkillCost: 1,
      useSheetSkillCosts: false,
      cost: {},
    },
    {
      // level 4: a trait (positive only: negative traits are taken when the character is made, never on a level-up);
      // only while a positive trait can still be taken (OPEN_POSITIVE_TRAITS -1: not known, the slot stays)
      id: 'traits',
      kind: 'traits',
      label: 'Traits',
      unitLabel: 'Trait',
      availableWhen: '{NEXT_LEVEL} == 4 and {OPEN_POSITIVE_TRAITS} != 0',
      budget: '1',
      maxPicks: 1,
      entryKinds: ['positive'],
      cost: {},
    },
    {
      // level 4 with no positive trait left to take (Sold Soul, or all of them taken): +1 attribute instead
      id: 'traitAttrs',
      kind: 'attributes',
      label: 'No trait open: Attribute',
      unitLabel: 'Attribute',
      availableWhen: '{NEXT_LEVEL} == 4 and {OPEN_POSITIVE_TRAITS} == 0',
      budget: '1',
      minDelta: 0,
      maxPerAdvance: 1,
      cost: {},
    },
    {
      // levels 7 and 11: a trait or an ability (one pool); with no positive trait open, the ability
      id: 'choiceTraits',
      kind: 'traits',
      label: 'Trait or Ability: Trait',
      unitLabel: 'Trait',
      availableWhen: '({NEXT_LEVEL} == 7 or {NEXT_LEVEL} == 11) and {OPEN_POSITIVE_TRAITS} != 0',
      budget: '1',
      sharedPool: 'traitOrAbility',
      maxPicks: 1,
      entryKinds: ['positive'],
      cost: {},
    },
    {
      // level 10: the trait (or the ability, one pool) is a level 10 perk only (a trait asking level 10), so the most
      // important pick can't be spent on anything less
      id: 'level10Traits',
      kind: 'traits',
      label: 'Trait or Ability: Level 10 trait',
      unitLabel: 'Trait',
      availableWhen: '{NEXT_LEVEL} == 10',
      budget: '1',
      sharedPool: 'traitOrAbility',
      maxPicks: 1,
      entryKinds: ['positive'],
      entryRequires: 'Level == 10',
      cost: {},
    },
    {
      // Learned picked on this level-up: two spells with it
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
      // Archmage picked on this level-up: six spells with it
      id: 'archmage',
      kind: 'abilities',
      label: 'Archmage: Spells',
      unitLabel: 'Spell',
      availableWhen: '{PICKED_TRAIT_Archmage} > 0',
      budget: '6 * {PICKED_TRAIT_Archmage}',
      maxPicks: 6,
      cost: {},
    },
    {
      id: 'choiceAbilities',
      kind: 'abilities',
      label: 'Attribute or Ability: Ability',
      unitLabel: 'Ability',
      availableWhen: '{NEXT_LEVEL} == 3 or {NEXT_LEVEL} == 9',
      budget: '1',
      sharedPool: 'attrOrAbility',
      maxPicks: 1,
      cost: {},
    },
    {
      id: 'choiceTraitAbilities',
      kind: 'abilities',
      label: 'Trait or Ability: Ability',
      unitLabel: 'Ability',
      availableWhen: '{NEXT_LEVEL} == 7 or {NEXT_LEVEL} == 10 or {NEXT_LEVEL} == 11',
      budget: '1',
      sharedPool: 'traitOrAbility',
      maxPicks: 1,
      cost: {},
    },
    {
      // level 12 (an ascended character's last): two attributes or two abilities (one pool); two traits for the abilities
      // when no ability can be taken
      id: 'lvl12Attrs',
      kind: 'attributes',
      label: 'Attributes or Abilities: Attributes',
      unitLabel: 'Attribute',
      availableWhen: '{NEXT_LEVEL} == 12',
      budget: '2',
      sharedPool: 'attrsOrAbilities',
      minDelta: 0,
      maxPerAdvance: 2,
      cost: {},
    },
    {
      id: 'lvl12Abilities',
      kind: 'abilities',
      label: 'Attributes or Abilities: Abilities',
      unitLabel: 'Ability',
      availableWhen: '{NEXT_LEVEL} == 12 and {OPEN_ABILITIES} != 0',
      budget: '2',
      sharedPool: 'attrsOrAbilities',
      maxPicks: 2,
      cost: {},
    },
    {
      // level 12 with no ability the character can take (Core's abilities are spells: no magic, none): two traits
      // instead of the two abilities (OPEN_ABILITIES -1: not known, the abilities stay)
      id: 'lvl12Traits',
      kind: 'traits',
      label: 'Attributes or Traits: Traits',
      unitLabel: 'Trait',
      availableWhen: '{NEXT_LEVEL} == 12 and {OPEN_ABILITIES} == 0',
      budget: '2',
      sharedPool: 'attrsOrAbilities',
      maxPicks: 2,
      entryKinds: ['positive'],
      cost: {},
    },
  ],
  // the hidden paths past level 10 (Core traits The Ritual and Blessed Virgin, whose Combat effects send these signals):
  // the cutscene, then the character changes for good (the sheet), and in the fight the condition (Combat's transformation)
  milestones: [
    {
      signal: 'the-ritual',
      trait: 'The Ritual',
      cutscene: {
        title: 'The Ritual',
        prompt: 'Narrate, as a standalone cutscene of two to four vivid paragraphs, the moment {{name}}\'s ritual completes: the last of the ten lives ends, and {{name}}\'s own flesh is ripped apart in an excruciating, gory unmaking. What is left rises as a lich, undead and terrible, with everything {{name}} knew still in its mind. Write only the scene.',
      },
      changes: { race: 'Lich', level: 10, traits: { add: ['Lichdom', 'Monster'], remove: ['The Ritual'] } },
      grant: { xp: ASCENSION_XP },
      combat: { conditions: ['Lichdom'] },
    },
    {
      signal: 'celestial-calling',
      // Blessed Virgin (hidden) carries the calling; raised up, it is a Celestial (the race brings Divinity: Maiden Song)
      trait: 'Blessed Virgin',
      cutscene: {
        title: 'Divinity',
        prompt: 'Narrate, as a standalone cutscene of two to four vivid paragraphs, the moment {{name}}\'s celestial patron is won over and raises {{name}} up: holy light, a body remade, wings, a voice like a choir. {{name}} becomes a celestial, with everything {{name}} knew still in its mind. Write only the scene.',
      },
      changes: { race: 'Celestial', level: 10, traits: { add: ['Ascended'], remove: ['Blessed Virgin'] } },
      grant: { xp: ASCENSION_XP },
      combat: { conditions: ['Ascension'] },
    },
    {
      signal: 'war-gods-trial',
      trait: "War God's Trial",
      cutscene: {
        title: "War God's Trial",
        prompt: 'Narrate, as a standalone cutscene of two to four vivid paragraphs, the moment {{name}} slays an awesome beast with its own hand, and the war god, having judged {{name}} worthy, claims it: {{name}} becomes the war god incarnate, a god of battle made flesh, with everything {{name}} knew still in its mind. Write only the scene.',
      },
      changes: { race: 'War God Incarnate', level: 10, traits: { add: ['Incarnate'], remove: ["War God's Trial"] } },
      grant: { xp: ASCENSION_XP },
      combat: { conditions: ['War-god incarnation'] },
    },
    {
      signal: 'express-shipping',
      trait: 'Mail order bride!',
      // Mail order bride! stays on the doll (its Initiative 99): delivered once, it is never delivered again
      unless: 'Living Doll',
      cutscene: {
        title: 'Mail order bride!',
        prompt: 'Narrate, as a standalone, absurd and funny cutscene of two to four paragraphs, how {{name}} flees alone, leaving the whole party behind mid-fight, so fast and so free that reality files {{name}} as a parcel: {{name}} is delivered, stamped and gift-wrapped, and unboxes as a living Russian doll, lovely, hollow and weightless on its feet, with everything {{name}} knew still in its mind. Write only the scene.',
      },
      changes: { race: 'Russian Doll', level: 10, traits: { add: ['Living Doll'], remove: ['Heavy-feet'] } },
      grant: { xp: ASCENSION_XP },
      combat: { conditions: ['Dollhood'] },
    },
    // The Last Supper (the ghoul's level-10 trait): a narrative milestone, reached from the story, never in a fight.
    // Having had all four limbs, it cuts off three of its own (both legs and an arm, or an arm and both legs…) by its
    // own hand and eats them: the Maw. Each limb is a step the story LLM reports ("self_devoured"), told about the key
    // only while a character with The Last Supper is in the scene. A limb lost some other way (a Missing Arm / Missing
    // Leg it didn't eat) starts the steps over: it must have had them all
    {
      signal: 'the-last-supper',
      trait: 'The Last Supper',
      // the Maw keeps The Last Supper: once devoured, never again
      unless: 'Devoured',
      // the state machine: a limb counts when the reply's messages say it ate its own arm or leg ("I eat my arm") AND
      // the story LLM's tracker reports that limb gone in the same reply. One arm and both legs, its own
      narrative: {
        key: 'self_devoured',
        instruction: 'Only when {{name}}, by its own free and sane choice, cuts off one of its own limbs with its own hand and then eats it: add `"self_devoured": "arm"` or `"self_devoured": "leg"` to {{name}}\'s entry, once for that limb. Never for a limb lost any other way, and never for anyone else\'s.',
        count: 3,
        values: [
          { value: 'arm', max: 1, intact: 'Missing Arm', changes: { traits: { add: ['Missing Arm'] } } },
          { value: 'leg', max: 2, intact: 'Missing Leg', changes: { traits: { add: ['Missing Leg'] } } },
        ],
        match: [
          String.raw`\b(?:eat|eats|ate|eaten|eating|devour\w*|consum\w*|gnaw\w*|chew\w*|swallow\w*|gobble\w*|feast\w* on)\b[^.!?\n]{0,40}?\b(?:my(?:\s+own)?|(?:his|her|its|their)\s+own)\s+(?:(?:left|right|severed|cut-off|cut off|torn-off|bloody)\s+)*(?<value>arm|leg)s?\b`,
        ],
        confirm: 'both',
      },
      cutscene: {
        title: 'The Last Supper',
        prompt: 'Narrate, as a standalone cutscene of two to four vivid, grotesque paragraphs, the moment {{name}} swallows the last of its own limbs and the endless hunger finally turns inward and remakes it: the body folds in on itself, eyes and limbs gone, until all that is left is one gigantic mouth ringed with hundreds of razor teeth, a Maw, with everything {{name}} knew still in its mind and nothing in it but hunger. Write only the scene.',
      },
      changes: { race: 'Maw', level: 10, traits: { add: ['Devoured', 'Monster'], remove: ['Missing Arm', 'Missing Leg'] } },
      grant: { xp: ASCENSION_XP },
    },
    // the Peacekeeper (the pacifist's level-10 trait): checked on its hold of a Golem. Held 10 of the Golem's turns, it
    // becomes a Golem (Unbroken, Monster). The hold broken after 5 turns or more but before 10 (the Golem broke free or
    // died): it is left a Part-golem for good, and the ascension is gone. Once either happens, never again
    {
      signal: 'golemhood',
      trait: 'Peacekeeper',
      unless: ['Unbroken', 'Part stone disfigurement'],
      cutscene: {
        title: 'Golemhood',
        prompt: 'Narrate, as a standalone cutscene of two to four vivid paragraphs, the moment {{name}}\'s hold on the golem finally outlasts it: the golem goes still under {{name}}\'s hands, unharmed, and stone creeps through {{name}}\'s own body until no flesh is left. {{name}} rises as a golem, a giant of living stone that never wanted to hurt anyone, with everything {{name}} knew still in its mind. Write only the scene.',
      },
      changes: { race: 'Golem', level: 10, traits: { add: ['Unbroken', 'Monster', 'Mana-drained'], remove: ['Pacifist'] } },
      grant: { xp: ASCENSION_XP },
      combat: { conditions: ['Golemhood'] },
    },
    {
      signal: 'part-golem',
      trait: 'Peacekeeper',
      unless: ['Unbroken', 'Part stone disfigurement'],
      cutscene: {
        title: 'Broken Hold',
        prompt: 'Narrate, as a standalone cutscene of two to four vivid paragraphs, the moment {{name}}\'s hold on the golem breaks before the end: the stone that had begun to creep into {{name}}\'s body stops halfway and sets for good, grey skin, hands thickened into clubs of rock, a face half cracked stone. {{name}} is left neither flesh nor golem, and knows the chance is gone. Write only the scene.',
      },
      changes: { race: 'Part-golem' },
      combat: { conditions: ['Part-golem'] },
    },
  ],
  // the level 10 fallback (Core trait What a horrid mess, when no other level 10 perk is open): once in a lifetime, taking
  // it resets the sheet to a fresh level 1 of its race (every spec gone) and gives back the Experience its levels cost,
  // to level up again to 10. Taken again, it is Are you... Serious? instead (nothing)
  respecs: [
    { trait: 'What a horrid mess', again: 'Are you... Serious?', grant: { xp: '{LEVEL} * ({LEVEL} - 1) * 500' } },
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
