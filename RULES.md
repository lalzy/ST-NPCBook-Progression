# Ruleset Schema (NPC Book - Progression)

Configure rulesets under **Extensions → NPC Book - Progression → Ruleset templates**. Two starter templates (**Core Threshold XP** and **Core Point-Buy**) plus **Blank** are built in; duplicate any template to customize it.

## Formula Language
Formulas support numbers, `+ - * / %`, parentheses, comparisons (`< <= > >= == !=`), `and` / `or`, functions (`floor`, `ceil`, `round`, `min`, `max`, `abs`, `sqrt`, `if(cond, then, else)`), and braced variables:
- `{LEVEL}` — character's current level
- `{ADVANCEMENTS}` — number of completed advancements
- `{<resourceKey>}` — current balance of any resource defined in `resources` (e.g. `{xp}`, `{points}`)
- `{TOTAL_<resourceKey>}` — cumulative earned total when `trackTotal: true`
- `{<gateKey>}` — `1` when active, `0` when inactive (e.g. `{rest_zone}`)
- `{A_<attrKey>}` / `{S_<secKey>}` — live sheet attributes and computed secondary stats

## Top-Level Keys
| Key | Type | Meaning |
|---|---|---|
| `name` | string | Template display name. |
| `buttonLabel` | string | Label of the advancement button on character cards (e.g. `"Level Up"`, `"Allocate Points"`). |
| `modalTitle` | string | Title of the Advancement Modal. |
| `trackLevel` | boolean | When `true`, confirming an advancement increments `level` by 1. |
| `startLevel` | number | Starting level for new character instances (default `1`). |
| `maxLevel` | number \| null | Optional level cap (`null` = uncapped). |
| `resources` | array | `[{ key, label, trackTotal, initial, step, perAdvance }]`. `perAdvance` is a formula granted upon advancing (evaluated at the new level). |
| `gates` | array | `[{ key, label, default }]` boolean flags required before advancing (e.g. `rest_zone`). |
| `advanceCondition` | formula | Condition required to advance (e.g. `"{xp} >= {LEVEL} * 1000"`). |
| `advanceCost` | object | `{ [resourceKey]: formula }` deducted when advancing (e.g. `{ "xp": "{LEVEL} * 1000" }`). |
| `autoGrants` | object | `{ attrs: { ST: 1 }, sec: { HP: 2 }, resources: {}, notes: "..." }` applied automatically on advancement. |
| `categories` | array | Dynamic sections rendered in the Advancement Modal (see below). |
| `trackerKeys` | string[] | Keys the AI is allowed to emit in `<npcs>` JSON blocks (defaults to all `resources` and `gates` keys). |
| `promptInstructions` | string | Text output by `{{progressionInstructions}}` telling the LLM how to award resources/gates. |

## Category Keys (`categories[]`)
| Key | Values | Meaning |
|---|---|---|
| `id` | string | Unique identifier. |
| `kind` | `"attributes"` \| `"secondary"` \| `"skills"` \| `"traits"` \| `"abilities"` | Which sheet category this section modifies. |
| `label` | string | Section header in the modal. |
| `unitLabel` | string | Singular unit name shown in the waiting preview (e.g. `"Attribute"`, `"Skill Rank"`). |
| `budget` | formula | Ruleset-enforced pick allowance for this advancement (e.g. `"if(({LEVEL} + 1) % 2 == 0, 1, 0)"`). |
| `sharedPool` | string | Optional pool name allowing multiple categories (e.g. `abilities` and `traits`) to share a single ruleset pick allowance. |
| `availableWhen` | formula | Optional visibility/eligibility condition (e.g. `"{LEVEL} + 1 >= 3"`). |
| `allowedKeys` | string[] | Optional whitelist of attribute or secondary keys. |
| `allowExisting` / `allowNew` | boolean | For `skills`: whether existing skills can be raised or new skills learned. |
| `minDelta` / `maxPerAdvance` | number | Minimum and maximum step change per item in one advancement. |
| `maxPicks` | number \| null | Maximum total picks/steps allowed in this category per advancement. |
| `useSheetSkillCosts` | boolean | When `true` and Character Sheet uses a `skillCosts` table, delegates point-cost calculation to `NPCBookSheet.skillPointsFor`. |
| `cost` | object | `{ [resourceKey]: formula }` cost per step/pick. |
