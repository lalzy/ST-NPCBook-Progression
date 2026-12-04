# Ruleset schema (NPC Book - Progression)

Rulesets are edited in **Extensions → TTRPG Rules → Rules → Progression** (the shared rules panel of the TTRPG extensions: New, Duplicate, Rename, Delete, Import, Export, Save). A ruleset is one JSON object. Every number is a **formula** (see README → *How a ruleset describes progression* for the variables and functions). Unknown keys are ignored. Missing keys take the defaults below.

## Top level

| Key | Default | Meaning |
|---|---|---|
| `name` | the template's name | Ignored in the box: the template's own name (New, Duplicate, Rename) is used. |
| `buttonLabel` | `"Advance"` | The button that opens the advancement window. |
| `modalTitle` | `"Character Advancement"` | The window's title. |
| `trackLevel` | `false` | `true`: characters have a level, and each advance raises it by 1. The level is the **character sheet's** (Sheet API v2.5: its `level`, which the sheet's Overview shows): Progression reads it there and a level-up sets it there. Without the character sheet, Progression keeps the level itself. |
| `startLevel` | `1` | The level a new character has when there is no character sheet (with one, the sheet's rules decide: `levels.start`). |
| `maxLevel` | `null` | The highest level (`null`: no limit). A number, or a formula of the character's variables (`"10 + 2 * {TRAIT_Lichdom}"`: 12 with that trait). At it, the Progression section (the character sheet's Overview tab; Progression's own tab without the sheet) shows no level-up button and nothing waiting. |
| `carryOver` | `false` | `false`: every budget an advance gives (skill points, a trait pick…) must be allocated before **Confirm Advancement** can be pressed (Core, D&D). `true`: what is left is kept for the next advance, added to that category's budget, even at a level where the category is otherwise closed (GURPS). |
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
| `entryKinds` | `traits` only: the trait kinds it may take (`["positive"]`, `["negative"]`; `[]`: any). The window lists only those, and the advance refuses another kind. |
| `cost` | `{ resourceKey: formula }` per point or pick (point-buy rulesets). |
| `allowedKeys` | Attributes / secondary stats only: the keys that can be raised (empty: all). |
| `minDelta`, `maxPerAdvance` | The range of one change in one advance (per attribute, per skill). |

Skills only:

| Key | Default | Meaning |
|---|---|---|
| `allowNew` | `true` | New skills can be learned (from the sheet's skills library). |
| `allowExisting` | `true` | Skills the character has can be raised. |
| `levelStep` | `1` | How many skill levels one point raises (e.g. `5` on a 1-99 scale). |
| `levelMax` | `null` | The highest level a skill can reach. A point that would be wasted past it is refused. It caps the skill's **own level** (what was trained), not the sheet's computed one: a trait's or worn armor's modifier to the skill (Nimble +10, Plate's Athletics -15) neither stops it early nor lets it past. With a `skillCosts` table (levels from points) the sheet's level is used. |
| `newSkillCost` | `0` | Points a new skill takes to be learned at its starting level (Core: `1`). Points past that raise it by `levelStep`. |
| `useSheetSkillCosts` | `false` | With a sheet whose rules use skill points: price skills with the sheet's own point table. |

A new skill starts at the level the Character Sheet's rules give a newly learned skill (`skillBase` there). Its first `newSkillCost` points learn it at that level; every point after that is added to it (Core: 1 point = the skill at 5, 6 points = 10).

Traits and abilities are picked from the sheet's libraries. An entry is offered only when the sheet's `canAcquire` allows it: its `requires` are met, and a trait is not marked non-earnable. The requirements are checked against the sheet **with this level-up's picks so far** (an attribute raised, a skill bought, a trait picked a moment ago), so a trait that needs one of them opens as soon as it is picked.

## Traits in formulas
`{TRAIT_<name>}` is 1 when the character's sheet has that trait, else 0 (spaces and other signs become `_`: *Quick Study* is `{TRAIT_Quick_Study}`). A trait the sheet doesn't have needs no setup. The Core skills budget is `25 + 10 * {TRAIT_Quick_Study}`: the trait counts from the first level-up after it is taken.

`{PICKED_TRAIT_<name>}` is 1 while that trait is picked in this level-up (it changes as you pick): a category that opens with it, such as Learned's two abilities: `availableWhen: "{PICKED_TRAIT_Learned} > 0"`, `budget: "2 * {PICKED_TRAIT_Learned}"`.

`{OPEN_TRAITS}` and `{OPEN_POSITIVE_TRAITS}`: how many library traits the character can still take (the sheet's `canAcquire`), all of them / without the negative ones (`kind: "negative"`); `-1` when it isn't known (no sheet). Core Threshold XP closes its trait slot when `{OPEN_POSITIVE_TRAITS}` is 0 and gives +1 attribute instead (`traitAttrs`).

Several open categories of the same kind (two of `abilities`) are one list in the window: the picks fill them in their order, each up to its budget (or `maxPicks`), and the last one takes the rest (its cost, its errors). Put a free category before a paid one so the free picks go first.

## Examples
- Something every level: `budget: "25"`.
- Only at certain levels: `availableWhen: "{NEXT_LEVEL} % 3 == 0"` (3, 6, 9…), or `"{NEXT_LEVEL} == 4 or {NEXT_LEVEL} == 7"`.
- More at one level: `budget: "if({NEXT_LEVEL} == 8, 2, 0)"`.
- XP thresholds: `advanceCondition: "{xp} >= {LEVEL} * 1000"`, `advanceCost: { "xp": "{LEVEL} * 1000" }`.

The built-in Core templates' own numbers (the 10-level balance and the Core starting character) are documented with the default ruleset (`default-ruleset/CORE-RULES.md`).

## Milestones (`milestones`, `[]`)

Hidden turning points another extension signals. Combat Mode's trigger effect `signal` comes through its ask `signal`. Only while progression is on.

| Field | Meaning |
|---|---|
| `signal` | The signal's name (Core: `the-ritual`, `divinity`). |
| `trait` | Only for a character with this trait (`''` = anyone). |
| `cutscene` | `{ title, prompt }`: NPC Book's `playCutscene` (API 24). The story LLM narrates `prompt` (`{{name}}`: the character) on top of everything until it is closed. It is not awaited. |
| `changes` | The character sheet's `applyChanges` patch, applied at once (`race`, `level`, `traits: { add, remove }`…). |
| `combat` | `{ conditions }`: rules conditions of Combat Mode put on the character in the fight now (its transformation). |
