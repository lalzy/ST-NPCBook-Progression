// The active ruleset: the rules templates (the shared block, src/ui/rulesTemplates.js) in this extension's settings.
// Built-ins (Core Threshold XP, Core Point-Buy, Blank) come from code and are never stored.
import { settings } from './context.js';
import { BUILTIN_TEMPLATES, normalizeRules } from '../rules/ruleset.js';
import { templateRules } from '../ui/rulesTemplates.js';

/** Built-in templates in the shared shape; the first is used when nothing else is active. */
export const BUILT_INS = Object.entries(BUILTIN_TEMPLATES)
  .sort(([a], [b]) => (a === 'core-xp' ? -1 : b === 'core-xp' ? 1 : 0))
  .map(([id, rules]) => ({ id, name: rules.name, rules }));

/** The rules templates: { active, items: { [id]: { name, rules } } } (settings() makes them). */
export const templateStore = () => settings().rulesTemplates;

let activeRulesCache = null;

export function activeTemplateId() {
  const st = templateStore();
  return BUILT_INS.some(b => b.id === st.active) || st.items[st.active] ? st.active : BUILT_INS[0].id;
}

/** The active template's rules (raw), named after the template. */
function activeRaw() {
  const id = activeTemplateId();
  const st = templateStore();
  const name = BUILT_INS.find(b => b.id === id)?.name || st.items[id]?.name;
  return { ...templateRules(st, BUILT_INS, id), name };
}

export function activeRules() {
  if (!activeRulesCache) activeRulesCache = normalizeRules(activeRaw());
  return activeRulesCache;
}

/** Read the active template again (at start, and when another template is picked or saved). */
export function applyActiveRules(overrideRules = null) {
  activeRulesCache = normalizeRules(overrideRules || activeRaw());
  return activeRulesCache;
}

/** Make template `id` the active one (tests; the panel does it through the shared block). */
export function selectTemplate(id) {
  templateStore().active = String(id);
  return applyActiveRules();
}
