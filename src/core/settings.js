// Settings and ruleset template management (Blank + Core templates + user custom templates).
import { settings, saveSettings } from './context.js';
import { BUILTIN_TEMPLATES, normalizeRules, validateRules } from '../rules/ruleset.js';

let activeRulesCache = null;

export function slugifyTemplateId(name) {
  const base = String(name ?? '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return base || 'custom-rules';
}

export function listTemplates() {
  const s = settings();
  const out = [];
  for (const [id, tpl] of Object.entries(BUILTIN_TEMPLATES)) {
    out.push({ id, name: tpl.name, builtin: true });
  }
  for (const [id, tpl] of Object.entries(s.templates || {})) {
    if (BUILTIN_TEMPLATES[id]) continue;
    out.push({ id, name: tpl?.name || id, builtin: false });
  }
  return out;
}

export function getTemplateRaw(id) {
  const s = settings();
  if (BUILTIN_TEMPLATES[id]) return structuredClone(BUILTIN_TEMPLATES[id]);
  if (s.templates && s.templates[id]) return structuredClone(s.templates[id]);
  return structuredClone(BUILTIN_TEMPLATES['core-xp']);
}

export function isBuiltinTemplate(id) {
  return Boolean(BUILTIN_TEMPLATES[id]);
}

export function activeTemplateId() {
  const s = settings();
  const id = String(s.activeTemplate || 'core-xp');
  if (BUILTIN_TEMPLATES[id] || s.templates?.[id]) return id;
  return 'core-xp';
}

export function activeRules() {
  if (!activeRulesCache) {
    activeRulesCache = normalizeRules(getTemplateRaw(activeTemplateId()));
  }
  return activeRulesCache;
}

export function applyActiveRules(overrideRules = null) {
  if (overrideRules) {
    activeRulesCache = normalizeRules(overrideRules);
    return activeRulesCache;
  }
  activeRulesCache = normalizeRules(getTemplateRaw(activeTemplateId()));
  return activeRulesCache;
}

export function selectTemplate(id) {
  const s = settings();
  s.activeTemplate = BUILTIN_TEMPLATES[id] || s.templates?.[id] ? id : 'core-xp';
  saveSettings();
  return applyActiveRules();
}

export function createCustomTemplate(name, baseObj) {
  const s = settings();
  const cleanName = String(name ?? '').trim() || 'Custom Rules';
  let id = slugifyTemplateId(cleanName);
  let n = 2;
  while (BUILTIN_TEMPLATES[id] || s.templates[id]) {
    id = `${slugifyTemplateId(cleanName)}-${n++}`;
  }
  const obj = structuredClone(baseObj && typeof baseObj === 'object' ? baseObj : BUILTIN_TEMPLATES['blank']);
  obj.name = cleanName;
  s.templates[id] = obj;
  s.activeTemplate = id;
  saveSettings();
  applyActiveRules();
  return { id, errors: validateRules(obj) };
}

export function saveCustomTemplate(id, rawObj) {
  const s = settings();
  if (BUILTIN_TEMPLATES[id]) return { ok: false, errors: ['Built-in templates cannot be overwritten. Duplicate it first.'] };
  const errors = validateRules(rawObj);
  const existingName = s.templates[id]?.name || id;
  const saved = structuredClone(rawObj);
  saved.name = existingName;
  s.templates[id] = saved;
  saveSettings();
  if (activeTemplateId() === id) applyActiveRules();
  return { ok: true, errors };
}

export function renameCustomTemplate(id, newName) {
  const s = settings();
  if (BUILTIN_TEMPLATES[id] || !s.templates[id]) return false;
  const clean = String(newName ?? '').trim();
  if (!clean) return false;
  s.templates[id].name = clean;
  saveSettings();
  if (activeTemplateId() === id) applyActiveRules();
  return true;
}

export function deleteCustomTemplate(id) {
  const s = settings();
  if (BUILTIN_TEMPLATES[id] || !s.templates[id]) return false;
  delete s.templates[id];
  if (s.activeTemplate === id) s.activeTemplate = 'core-xp';
  saveSettings();
  applyActiveRules();
  return true;
}
