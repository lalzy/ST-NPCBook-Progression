# NPC Book - Progression (SillyTavern extension)

A modular, ruleset-driven character leveling and point-allocation extension for [NPC Book](https://github.com/lalzy/ST-NPC-Book) and [NPC Book Character Sheet](https://github.com/lalzy/ST-NPCBook-Character-Sheets).

## Requirements
- **NPC Book** (`window.NPCBook`)
- **NPC Book Character Sheet 1.10.0+** (`window.NPCBookSheet` API v2)

## Features
- **Zero Hardcoded RPG Rules:** Supports threshold leveling (`XP → Level`), pool/point-buy systems (e.g., GURPS character points), currency progression, or contextual gate-locked advancement (e.g., Rest Zones) via JSON ruleset templates.
- **Ruleset-Tied DM Macro (`{{progressionInstructions}}`):** Injects custom DM award rules into Prompt Manager or via Auto-inject so the LLM awards XP/points or toggles gates inside `<npcs>` JSON blocks without wasting tokens on threshold math.
- **Scene Bar Readiness Badge & Manual Overrides:** Displays a `+` badge on scene cards when a character can advance, and adds a **Progression** tab to every character popover with manual `-` / `+` override controls and gate toggles.
- **Rules-Driven Advancement Modal:** Dynamically renders Attribute, Secondary Stat, Skill, Trait, and Ability sections from the active ruleset, checks Character Sheet prerequisites (`canAcquire(..., { Level })`), delegates `+ Create New` to Character Sheet's native editors, and commits changes atomically via `NPCBookSheet.applyChanges()`.
- **Swipe-Safe & Instance-Only:** All progression history is stored per chat instance, rolling back cleanly when messages are swiped or deleted without modifying base NPC Library templates.

## Running Tests
```bash
npm test
```
