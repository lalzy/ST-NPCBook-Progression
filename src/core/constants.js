// Core constants for NPC Book - Progression.
export const MODULE = 'NPC_Book_progression';
export const EXT_ID = 'NPC_Book_progression';
export const SHEET_EXT_ID = 'NPC_Book_character_sheet';
export const TITLE = 'NPC Book - Progression';
export const VERSION = '1.1.2';

export const MACRO_INSTR = 'progressionInstructions';
export const PM_INSTR_ID = 'npcb_prog_instructions';
export const INJECT_INSTR_KEY = 'npcb_prog_instr';

export const DEFAULTS = {
  enabled: true,
  debug: false,
  injectMode: 'pm', // 'pm' (Prompt Manager macro) | 'auto' (auto-inject at depth)
  instrPosition: 1, // 0: after main, 1: in-chat @ depth, 2: before main
  instrDepth: 4,
  instrRole: 0,     // 0: system, 1: user, 2: assistant
  rulesTemplates: null, // { active, items: { [id]: { name, rules } } } (shared block); built-ins are never stored
};
