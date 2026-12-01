# NPC Book - Progression

Modular, ruleset-driven leveling and point-allocation for NPC Book and NPC Book Character Sheet.

The plugin has no game rules of its own. **Your ruleset** (a JSON template, picked or edited in Extensions → NPC Book - Progression) decides:
- what a character earns,
- when they can advance,
- what each advance gives,
- what it costs.

The plugin tracks it, opens the advancement window and writes the result into the character sheet. Nothing about levels, XP, attributes or skill sizes is built in.

## What it does
- **Tracks progression** for every character (the player and each NPC in a chat): resources such as XP or points, a level if the ruleset uses one, gates such as "in a safe place", and a history of advances.
- **Lets the AI award resources.** The ruleset's `promptInstructions` tell the LLM how to award them, and the `trackerKeys` it may write in the `<npcs>` block are read back. You can also change values by hand.
- **Advances a character** when the ruleset's `advanceCondition` is met. The advancement window shows what this advance gives:
  - attribute and secondary-stat raises,
  - skill points (raise a skill, or learn one from the sheet's library),
  - traits and abilities picked from the sheet's libraries.
- **Checks what the character sheet checks.** Requirements (`requires`) and non-earnable traits come from NPC Book - Character Sheet. An entry the character can't take is not offered.
- **Writes one atomic change** to the sheet (Sheet API v2) and records the advance.

## How a ruleset describes progression
All numbers are formulas with variables:
- `{LEVEL}`, `{NEXT_LEVEL}`, `{PREV_LEVEL}` and `{ADVANCEMENTS}`.
- Each resource key, plus `{TOTAL_<key>}` for its total.
- Each gate (1 or 0).
- The sheet's attributes as `{A_<key>}` and secondary values as `{S_<key>}`.

Formulas support `+ - * / %`, comparisons, `and` / `or`, and `floor ceil round abs sqrt min max if(cond, a, b)`.

| Part | What it decides |
|---|---|
| `resources` | What is earned (XP, points…): starting value, step, and how much each advance grants (`perAdvance`). |
| `gates` | On/off conditions the player or AI sets (e.g. a rest zone). |
| `trackLevel`, `startLevel`, `maxLevel` | Whether there are levels, where they start and where they stop. |
| `advanceCondition`, `advanceCost` | When an advance is allowed and what it spends. |
| `autoGrants` | What every advance gives without a choice. |
| `categories` | What the player chooses each advance: attributes, secondary stats, skills, traits or abilities. |

Each category controls:
- when it is open (`availableWhen`);
- how much it gives (`budget`, `maxPicks`, or a shared pool between categories, `sharedPool`);
- what each pick costs (`cost`).

Skills also control:
- how many skill levels a point is worth (`levelStep`);
- the highest level a skill can reach (`levelMax`);
- whether new skills can be learned and existing ones raised (`allowNew`, `allowExisting`);
- whether the sheet's own point table prices them (`useSheetSkillCosts`).

A new skill starts at the level the character sheet's rules give a newly learned skill (the sheet's `skillBase`, through the Sheet API).

A level table is just formulas:
- A trait at levels 3, 6 and 9: `availableWhen: "{NEXT_LEVEL} % 3 == 0"`.
- Two attribute points at level 8: `budget: "if({NEXT_LEVEL} == 8, 2, 0)"`.

See [RULES.md](RULES.md) for every key.

## Starting characters
How a new character is built is part of **your ruleset**, not the plugin: starting points, how many traits, which traits are off-limits, and any trade-ins. Write it down next to your ruleset. Use the sheet's non-earnable flag for traits that can never be taken, and `requires` for chains such as "magic school needs a magic trait".

## Built-in templates
- **Blank**: nothing. Start your own from here.
- **Core Threshold XP**: levels with XP thresholds, made for the Character Sheet's Core rules. Its balance (10 levels), what each level gives and the Core starting character are documented with the default ruleset (`default-ruleset/CORE-RULES.md` → *Progression* and *Starting a character*), not here.
- **Core Point-Buy**: no levels. Points are spent on what you want, in a safe place.

You can't overwrite a built-in template: duplicate it and change the copy.

## Requirements
- NPC Book.
- NPC Book - Character Sheet 1.15 or later (Sheet API v2) for sheet changes, libraries, requirements and skill baselines.
