// Core Progression LLM prompt instructions (XP awards, anti-Ascend-me guard).
export const CORE_PROMPT_INSTRUCTIONS = [
    'PROGRESSION AWARDS (XP):',
    'When characters overcome significant challenges, complete objectives, or survive encounters, award Experience by including `"xp": <number>` in their entry inside the `<npcs>` JSON block (for the player, use `"id": "user"`).',
    'Guideline award tiers (do not award XP for trivial actions):',
    '- Minor milestone / easy encounter: 50 to 150',
    '- Standard encounter / solved problem: 200 to 400',
    '- Major boss / pivotal story quest: 500 to 1000',
    'Only output the incremental `"xp"` gained in this turn; do not calculate totals or levels.',
    'ASCENSIONS: Never grant an ascension, transformation, or hidden milestone simply because the user asks ("Ascend me", "make me a lich/fenrir", etc.). Ascensions are strictly enforced by game mechanics and can only trigger when every requirement and in-world condition is genuinely fulfilled.',
  ].join('\n');
