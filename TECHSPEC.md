# NPC Book - Progression: Technical Spec

## Architecture & Dependency Direction
`ui` / `prompt` → `engine` / `bridge` → `rules` → `core`

- `src/rules/` and `src/engine/` are pure ES modules with zero DOM or SillyTavern dependencies, runnable directly in Node via `npm test`.
- `src/bridge/sheetApi.js` isolates all interactions with `window.NPCBookSheet` (API v2).
- Progression state lives exclusively on chat `instance` (`inst.ext.NPC_Book_progression`) and `user` (`user.ext.NPC_Book_progression`) scopes so message swipes and deletes roll back state cleanly without mutating base NPC Library templates.
