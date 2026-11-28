// Registers {{progressionInstructions}} macro and manages Auto-inject at depth.
import { INJECT_INSTR_KEY, MACRO_INSTR, TITLE } from '../core/constants.js';
import { ctx, settings } from '../core/context.js';
import { buildProgressionInstructions } from './instructions.js';

export function updateAutoInjection() {
  const c = ctx();
  if (!c?.setExtensionPrompt) return;
  const s = settings();
  const auto = s.enabled && s.injectMode === 'auto';
  const text = auto ? buildProgressionInstructions() : '';
  c.setExtensionPrompt(
    INJECT_INSTR_KEY,
    text,
    Number(s.instrPosition) || 1,
    Number(s.instrDepth) || 4,
    false,
    Number(s.instrRole) || 0,
  );
}

export function registerProgressionMacro() {
  const c = ctx();
  if (!c) return;
  const desc = 'NPC Book - Progression: ruleset-defined instructions telling the LLM how to award XP/points.';
  const warned = new Set();
  const handler = () => {
    try {
      return buildProgressionInstructions();
    } catch (e) {
      console.error(`[${TITLE}] {{${MACRO_INSTR}}} failed`, e);
      if (!warned.has(MACRO_INSTR)) {
        warned.add(MACRO_INSTR);
        globalThis.toastr?.error?.(`{{${MACRO_INSTR}}} failed: ${e?.message || e}`, TITLE);
      }
      return '';
    }
  };

  try {
    if (c.macros?.register) {
      c.macros.register(MACRO_INSTR, { category: 'NPC Book', description, handler });
    } else if (c.registerMacro) {
      c.registerMacro(MACRO_INSTR, handler, desc);
    }
  } catch (e) {
    try {
      c.registerMacro?.(MACRO_INSTR, handler, desc);
    } catch (e2) {
      console.error(`[${TITLE}] macro registration failed`, e2);
    }
  }
}
