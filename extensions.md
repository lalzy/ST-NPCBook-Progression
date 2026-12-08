# Building on NPC Book - Progression (`window.NPCBookProgression`)

NPC Book - Progression owns **character advancement rulesets, earned progression resources (XP / character points), level-up allocation, milestones, and respecs**. It runs independently of combat and dice rolling, and optionally integrates with character sheets, scene trackers, and combat signals when those extensions are present.

## Getting the API

`window.NPCBookProgression` is attached on extension startup (`jQuery` ready):

```js
const prog = window.NPCBookProgression;
if (prog?.isEnabled()) {
    const rules = prog.activeRules();
}
```

## Public API (`window.NPCBookProgression`)

| Member | Signature / Value | Description |
|---|---|---|
| `version` | `string` | Extension version string. |
| `activeRules()` | `() → Ruleset` | Returns the active normalized progression ruleset (see `RULES.md`). |
| `isEnabled()` | `() → boolean` | Returns `true` while progression is enabled in settings. Other extensions (such as Character Sheet Playmode) read this to know whether advancement is active. |
| `debug.snapshot()` | `() → object` | Returns a diagnostic snapshot of active rules and current progression state. |
| `debug.logs()` | `() → LogEntry[]` | Returns recent progression debug log entries. |
| `debug.clear()` | `() → void` | Clears the progression debug log buffer. |

## Document Events

| Event | `e.detail` | When |
|---|---|---|
| `npcb-prog:rules-changed` | `null` | Dispatched when the active progression ruleset is saved or switched. |
| `npcb-prog:enabled-changed` | `{ enabled: boolean }` | Dispatched when Progression is toggled on or off in settings. |
| `npcb-prog:debug-changed` | `{ debug: boolean }` | Dispatched when debug logging is toggled in settings. |

## Optional Cross-Extension Hooks (Consumed)

Progression does not require any combat or dice extension. When other extensions are installed, it connects strictly through their public APIs:
- **NPC Book (`window.NPCBook`)**: Registers tracker `entryKeys`, narrative milestone `instructions`, `fromTracker` / `onTrackerEntry` handlers, and a fallback scene tab (or uses `playCutscene` for milestone cutscenes).
- **Character Sheet (`window.NPCBookSheet`)**: Reads computed stats/requirements (`getComputed`, `canAcquire`, `getRequirements`), applies level-ups/respecs (`applyChanges`), and mounts its UI section via `registerOverview` when available.
- **Combat Mode (`window.CombatMode.api`)**: Listens to the optional `signal` ask hook (`api.on('signal', ...)`) to resolve combat-triggered milestones while `isEnabled()` is `true`.
