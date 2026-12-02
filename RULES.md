# Ruleset schema (NPC Book - Progression)

Rulesets are edited in **Extensions → TTRPG Rules → Progression** (the shared rules panel of the TTRPG extensions: New, Duplicate, Rename, Delete, Import, Export, Save). A ruleset is one JSON object. Every number is a **formula** (see README → *How a ruleset describes progression* for the variables and functions). Unknown keys are ignored. Missing keys take the defaults below.

## Top level

| Key | Default | Meaning |
|---|---|---|
| `name` | the template's name | Ignored in the box: the template's own name (New, Duplicate, Rename) is used. |
| `buttonLabel` | `"Advance"` | The button that opens the advancement window. |
| `modalTitle` | `"Character Advancement"` | The window's title. |
| `trackLevel` | `false` | `true`: characters have a level, and each advance raises it by 1. |
| `startLevel` | `1` | The level a new character has. |
| `maxLevel` | `null` | The highest level (`null`: no limit). |
| `resources` | `[]` | What characters earn. See *Resources*. |
| `gates` | `[]` | On/off switches used in formulas. See *Gates*. |
| `advanceCondition` | `""` | Formula: an advance is allowed when it is above 0 (`""`: always). |
| `advanceCost` | `{}` | `{ resourceKey: formula }`: what an advance spends. |
| `autoGrants` | `{ attrs:{}, sec:{}, resources:{}, notes:"" }` | Given on every advance without a choice: attribute and secondary-stat deltas (numbers), resource grants (formulas), and a note shown in the window. |
| `categories` | `[]` | What the player picks on an advance. See *Categories*. |
| `trackerKeys` | resource and gate keys | Keys the AI may write for a character in the `<npcs>` block. |
| `promptInstructions` | `""` | Text added to the prompt so the AI knows how to award resources. |

## Resources
`{ key, label, trackTotal, initial, step, perAdvance }`
- `key`: a name for formulas (letters, digits and `_`).
- `trackTotal`: keep a lifetime total as `{TOTAL_<key>}`.
- `initial`: starting value.
- `step`: the +/- step in the UI.
- `perAdvance`: formula granted on each advance.

## Gates
`{ key, label, default }`: a switch (1 or 0 in formulas) the player or the AI turns on and off, such as "in a safe place".

## Categories
`{ id, kind, label, unitLabel, availableWhen, budget, sharedPool, maxPicks, cost, allowedKeys, minDelta, maxPerAdvance, … }`

| Key | Meaning |
|---|---|
| `kind` | `attributes`, `secondary`, `skills`, `traits` or `abilities`. |
| `availableWhen` | Formula: the category is open on this advance when it is above 0 (`""`: always). |
| `budget` | Formula: how many picks or points this advance gives (`""`: no limit, cost-based). |
| `sharedPool` | Categories with the same pool name share one budget (e.g. "a trait or an ability"). |
| `maxPicks` | The most entries that can be picked in one advance (`null`: no limit). |
| `cost` | `{ resourceKey: formula }` per point or pick (point-buy rulesets). |
| `allowedKeys` | Attributes / secondary stats only: the keys that can be raised (empty: all). |
| `minDelta`, `maxPerAdvance` | The range of one change in one advance (per attribute, per skill). |

Skills only:

| Key | Default | Meaning |
|---|---|---|
| `allowNew` | `true` | New skills can be learned (from the sheet's skills library). |
| `allowExisting` | `true` | Skills the character has can be raised. |
| `levelStep` | `1` | How many skill levels one point raises (e.g. `5` on a 1-99 scale). |
| `levelMax` | `null` | The highest level a skill can reach. A point that would be wasted past it is refused. |
| `newSkillCost` | `0` | Points a new skill takes to be learned at its starting level (Core: `1`). Points past that raise it by `levelStep`. |
| `useSheetSkillCosts` | `false` | With a sheet whose rules use skill points: price skills with the sheet's own point table. |

A new skill starts at the level the Character Sheet's rules give a newly learned skill (`skillBase` there). Its first `newSkillCost` points learn it at that level; every point after that is added to it (Core: 1 point = the skill at 20, 6 points = 25).

Traits and abilities are picked from the sheet's libraries. An entry is offered only when the sheet's `canAcquire` allows it: its `requires` are met, and a trait is not marked non-earnable.

## Examples
- Something every level: `budget: "4"`.
- Only at certain levels: `availableWhen: "{NEXT_LEVEL} % 3 == 0"` (3, 6, 9…), or `"{NEXT_LEVEL} == 4 or {NEXT_LEVEL} == 7"`.
- More at one level: `budget: "if({NEXT_LEVEL} == 8, 2, 0)"`.
- XP thresholds: `advanceCondition: "{xp} >= {LEVEL} * 1000"`, `advanceCost: { "xp": "{LEVEL} * 1000" }`.

The built-in Core templates' own numbers (the 10-level balance and the Core starting character) are documented with the default ruleset (`default-ruleset/CORE-RULES.md`).
