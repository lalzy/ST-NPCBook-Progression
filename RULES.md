# Ruleset schema (NPC Book - Progression)

Rulesets are edited in **Extensions → TTRPG Rules → Rules → Progression** (the shared rules panel of the TTRPG extensions: New, Duplicate, Rename, Delete, Import, Export, Save). A ruleset is one JSON object. Every numeric field that supports formulas uses the progression formula syntax (variables in `{NAME}`, arithmetic `+ - * / %`, comparisons, `and`/`or`/`not`, `if()`, `min()`, `max()`, `floor()`, `ceil()`, `round()`, `abs()`). Unknown keys are ignored. Missing keys take the defaults below.

## Top level

| Key | Default | Meaning |
|---|---|---|
| `name` | the template's name | Ignored in the JSON editor: the template's own name (New, Duplicate, Rename) is used. |
| `buttonLabel` | `"Advance"` | The button that opens the advancement window. |
| `modalTitle` | `"Character Advancement"` | The window's title. |
| `trackLevel` | `false` | `true`: characters have a level, and each advance raises it by 1. The level is owned by the **character sheet** (Sheet API v2.5: its `level`): Progression reads it there and a level-up sets it there. Without the character sheet, Progression keeps the level itself. |
| `startLevel` | `1` | The level a new character starts at when there is no character sheet (with one, the sheet's rules decide via `levels.start`). |
| `maxLevel` | `null` | The highest level (`null`: no limit). A number, or a formula of the character's variables (e.g. `"20"` or `"10 + 2 * {TRAIT_Ascended}"`). At it, the Progression section shows no level-up button and nothing waiting. |
| `carryOver` | `false` | `false`: every budget an advance gives (skill points, a feat/trait pick, etc.) must be allocated before **Confirm Advancement** can be pressed (e.g. D&D-style level-ups). `true`: unspent budget carries over to the next advance, added to that category's budget even at a level where the category is otherwise closed (e.g. GURPS-style point-buy). |
| `resources` | `[]` | What characters earn (XP, character points, etc.). See *Resources*. |
| `gates` | `[]` | On/off switches used in formulas. See *Gates*. |
| `advanceCondition` | `""` | Formula: an advance is allowed when it evaluates above 0 (`""`: always). |
| `advanceCost` | `{}` | `{ resourceKey: formula }`: what an advance spends. |
| `autoGrants` | `{ attrs:{}, sec:{}, resources:{}, notes:"" }` | Given on every advance without a choice: attribute and secondary-stat deltas (integers), resource grants (formulas), and a note shown in the window. |
| `categories` | `[]` | What the player picks on an advance. See *Categories*. |
| `milestones` | `[]` | Signal- or story-triggered character transformations. See *Milestones*. |
| `respecs` | `[]` | Traits that reset a character to level 1 and refund progression resources. See *Respecs*. |
| `trackerKeys` | resource and gate keys | Keys the AI may write for a character in the `<npcs>` block. |
| `promptInstructions` | `""` | Text added to the prompt so the AI knows how to award resources. |

## Resources
`{ key, label, trackTotal, initial, step, perAdvance }`
- `key`: identifier for formulas (letters, digits and `_`).
- `label`: display name (defaults to `key`).
- `trackTotal`: if `true`, keeps a lifetime total as `{TOTAL_<key>}`.
- `initial`: starting value (default `0`).
- `step`: the +/- step in the UI (default `1`).
- `perAdvance`: formula granted on each advance (default `"0"`).

## Gates
`{ key, label, default }`: a boolean switch (`1` or `0` in formulas) the player or the AI turns on and off, such as `"rest_zone"` ("in a safe place").

## Categories
`{ id, kind, label, unitLabel, availableWhen, budget, sharedPool, maxPicks, entryKinds, entryRequires, cost, allowedKeys, minDelta, maxPerAdvance, … }`

| Key | Default | Meaning |
|---|---|---|
| `id` | required | Unique identifier (`[A-Za-z_][A-Za-z0-9_]*`). |
| `kind` | required | `attributes`, `secondary`, `skills`, `traits`, or `abilities`. |
| `label` | `id` | Section heading in the advancement window. |
| `unitLabel` | `""` | Singular unit label for picks (e.g. `"Feat"`, `"Spell"`). |
| `availableWhen` | `""` | Formula: the category is open on this advance when it evaluates above 0 (`""`: always). |
| `budget` | `""` | Formula: how many picks or points this advance gives (`""`: no limit, cost-based). |
| `sharedPool` | `""` | Categories with the same pool name share one budget (e.g. `"choice"` for "a feat or an attribute boost"). |
| `maxPicks` | `null` | Maximum entries that can be picked in one advance (`null`: no limit). |
| `entryKinds` | `[]` | `traits` only: trait kinds it may take (`["positive"]`, `["negative"]`; `[]`: any). The window lists only those, and the advance refuses other kinds. |
| `entryRequires` | `""` | `traits` / `abilities`: a requirement clause (e.g. `"Level == 10"`); takes only library entries whose own `requires` contains that clause (split by `;`, spaces and case ignored). When every open category of that kind specifies one, the window lists only matching entries and refuses others. `""`: any. |
| `cost` | `{}` | `{ resourceKey: formula }` per point or pick (for point-buy rulesets). |
| `allowedKeys` | `[]` | Attributes / secondary stats only: keys that can be raised (empty: all). |
| `minDelta` | `0` | Minimum change per entry in one advance. |
| `maxPerAdvance` | `99` | Maximum change per entry in one advance (per attribute, per skill). |

Skills only:

| Key | Default | Meaning |
|---|---|---|
| `allowNew` | `true` | New skills can be learned (from the sheet's skills library). |
| `allowExisting` | `true` | Skills the character already has can be raised. |
| `levelStep` | `1` | How many skill levels one point raises (e.g. `1`, or `5` on a percentile scale). |
| `levelMax` | `null` | Highest level a skill can reach. Points past it are refused. Caps the skill's **own trained level**, not the sheet's computed value (modifiers from traits or gear neither stop it early nor push it past). When `useSheetSkillCosts` is used with a `skillCosts` table, the sheet's level is used. |
| `newSkillCost` | `0` | Points a new skill costs to be learned at its starting level (e.g. `1`). Points past that raise it by `levelStep`. |
| `useSheetSkillCosts` | `false` | With a sheet whose rules use a `skillCosts` point table: price skills using the sheet's own point table. |

A new skill starts at the level the Character Sheet's rules give a newly learned skill (`skillBase`). Its first `newSkillCost` points learn it at that level; every point after that raises it by `levelStep`.

Traits and abilities are picked from the sheet's libraries. An entry is offered only when the sheet's `canAcquire` allows it: its `requires` are met, and a trait is not marked non-earnable. Requirements are checked against the sheet **including this advance's picks so far** (an attribute raised, a skill bought, a trait picked earlier in the same window), so an entry whose prerequisite was just satisfied opens immediately.

## Formula variables for traits and pools
- `{TRAIT_<name>}`: `1` when the character's sheet has that trait, else `0` (spaces and punctuation become `_`, e.g. *Fast Learner* → `{TRAIT_Fast_Learner}`). Unlisted traits evaluate to `0` with no setup. Example: `budget: "4 + 2 * {TRAIT_Fast_Learner}"`.
- `{PICKED_TRAIT_<name>}`: `1` while that trait is currently selected in the open advancement window (updates live as you pick). Useful for bonus categories unlocked by picking a trait, e.g. `availableWhen: "{PICKED_TRAIT_Arcane_Initiate} > 0"`, `budget: "2 * {PICKED_TRAIT_Arcane_Initiate}"`.
- `{OPEN_TRAITS}` / `{OPEN_POSITIVE_TRAITS}`: how many library traits the character can still legally take (`canAcquire`), counting all traits or excluding `kind: "negative"`; `-1` when unknown (no sheet). Useful for fallback categories when no valid traits remain.
- `{OPEN_ABILITIES}`: how many library abilities the character can still legally take (`canAcquire`); `-1` when unknown (no sheet).

When several open categories share the same `kind` (e.g. two `abilities` categories), they appear as one combined list in the window: picks fill them in order, each up to its `budget` (or `maxPicks`), and the last one takes the remainder. Put a free/bonus category before a paid one so free picks are consumed first.

## Common formula patterns
- Fixed budget every level: `budget: "4"`.
- Only at certain levels: `availableWhen: "{NEXT_LEVEL} % 4 == 0"` (levels 4, 8, 12…), or `"{NEXT_LEVEL} == 4 or {NEXT_LEVEL} == 8"`.
- Conditional budget: `budget: "if({NEXT_LEVEL} == 8, 2, 0)"`.
- XP thresholds: `advanceCondition: "{xp} >= {LEVEL} * 1000"`, `advanceCost: { "xp": "{LEVEL} * 1000" }`.

## Milestones (`milestones`, `[]`)

Hidden turning points triggered by another extension's signal (such as Combat Mode's `signal` effect) or by story progression (`narrative`). Active only while progression is enabled.

| Field | Meaning |
|---|---|
| `signal` | Unique signal name (e.g. `"bloodline-awakening"`). |
| `trait` | Only fires for a character with this trait (`""` = anyone). |
| `race` | Only fires for a character of this race (`""` = any race). |
| `unless` | Never fires for a character with this trait, or any trait in the list (`""` / `[]` = no exclusion). Typically lists a trait granted by the milestone itself so it only fires once. |
| `cutscene` | `{ title, prompt }`: triggers NPC Book's `playCutscene` (API 24). The story LLM narrates `prompt` (`{{name}}` = character name) in an overlay until closed. Not awaited. |
| `changes` | Character Sheet `applyChanges` patch applied immediately (`race`, `level`, `traits: { add, remove }`, etc.). |
| `grant` | `{ resourceKey: formula }`: added to the character's progression resources right after `changes` (clamped at 0). Evaluated against the updated sheet variables (`{LEVEL}`, `{xp}`, `{TOTAL_xp}`, etc.). |
| `combat` | `{ conditions }`: Combat Mode rule condition names applied to the character in the active fight. |
| `narrative` | Story-driven trigger configuration instead of a combat signal (see below). |

### Narrative milestones (`narrative`)

A milestone with `narrative` triggers from the story rather than combat: the story LLM reports steps in the character's `<npcs>` entry (NPC Book's tracker), and once `count` steps accumulate, the milestone fires (`cutscene`, `changes`, `grant`). Progression claims `key` (`entryKeys`) and injects `instruction` **only while a character matching `trait` (and not `unless`) is in the scene, and only for those characters**. Step counts are stored per character under `narrative` (keyed by `signal`), so they roll back cleanly with message swipes.

| Field | Meaning |
|---|---|
| `key` | Tracker key the LLM writes in `<npcs>` (e.g. `"oath_broken": "mercy"`). Value may be a string or an array of strings. |
| `instruction` | Prompt instruction telling the LLM when and how to write `key`, one line per eligible character (`{{name}}` = character name). |
| `count` | Number of steps required to trigger the milestone (default `1`). |
| `match` | Optional regex pattern(s) (string or array of strings, case-insensitive) run against the player's message and the reply. A named capture group `(?<value>...)` (or first capture group) extracts the step value. |
| `confirm` | How a step is counted: `"tracker"` (tracker key alone; default when `match` is empty), `"both"` (both a `match` regex on the messages **and** the tracker key report the same value in the same reply; default when `match` is set), or `"either"` (a `match` hit, else the tracker key). |
| `values` | `[{ value, max, intact, changes }]`: valid step values. A reported string containing `value` counts as that step. `max`: maximum times this value can count (`0` = unlimited). `changes`: optional Character Sheet `applyChanges` patch applied on each step. `intact`: optional trait name the sheet must not already have unless a step of this value added it (if present from another source, progress resets). |

## Respecs (`respecs`, `[]`)

`[{ trait, again, grant }]`. A level-up that selects `trait` resets the character instead: it calls the Character Sheet's `applyChanges` `reset` (returning to a fresh level 1 of its race; other picks in that level-up are discarded) and adds `grant` (`{ resourceKey: formula }`, evaluated against the level before reset) to its progression resources. Once per lifetime: Progression records `respecsUsed`, and taking `trait` again replaces it with `again` (`""` = takes `trait` normally) as an ordinary pick.
