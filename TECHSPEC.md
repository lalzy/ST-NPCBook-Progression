# Technical Spec

Pure Node-testable rules/engine modules + Sheet API v2 adapter.

## 1.2.0
- Skill categories: `levelStep`, `levelMax` (normalizeRules). `previewSkillLevel(..., opts)` takes `{ step, max, baseFor }`; a new skill's current level is `baseFor(attr, computed.attrVal)` (the sheet API's `skillBaseFor`, Sheet API v2 + Character Sheet 1.15). `evaluateDraft` refuses a point that would be wasted past `levelMax`. `buildCommitPayload` sends `levelDelta = next - current` (points × step, capped).
- `buildSheetContext` passes `skillBaseFor`. The modal shows points (and the levels they add) and disables + at the cap.
- `CORE_XP_TEMPLATE`: maxLevel 10, attrs at 8 (2), skills 4 a level (step 5, max 99), traits at 3/6/9, abilities at 4/7/10 (separate pools).
