// Builds {{progressionInstructions}} from the active ruleset template.
import { settings, hasChat } from '../core/context.js';
import { activeRules } from '../core/settings.js';

export function buildProgressionInstructions(overrideRules = null) {
  const s = settings();
  if (!s.enabled || !hasChat()) return '';
  const r = overrideRules || activeRules();
  const body = String(r?.promptInstructions ?? '').trim();
  if (!body) return '';
  return body;
}
