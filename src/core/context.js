// Safe SillyTavern context, settings, and chat metadata accessors (works in browser and Node tests).
import { MODULE, DEFAULTS } from './constants.js';
import { isTemplateStore } from '../ui/rulesTemplates.js';

let scratchSettings = null;
let scratchChatMeta = {};

export function ctx() {
  return typeof SillyTavern !== 'undefined' ? SillyTavern.getContext() : null; // null: tests
}

export function hasChat() {
  const c = ctx();
  return !!(c && (c.chatId || (Array.isArray(c.chat) && c.chat.length > 0)));
}

export function settings() {
  const c = ctx();
  if (c?.extensionSettings) {
    if (!c.extensionSettings[MODULE] || typeof c.extensionSettings[MODULE] !== 'object') {
      c.extensionSettings[MODULE] = {};
    }
    const s = c.extensionSettings[MODULE];
    for (const [k, v] of Object.entries(DEFAULTS)) {
      if (s[k] === undefined) s[k] = structuredClone(v);
    }
    if (!isTemplateStore(s.rulesTemplates)) s.rulesTemplates = { active: 'core-xp', items: {} };
    return s;
  }
  if (!scratchSettings) scratchSettings = structuredClone(DEFAULTS);
  if (!isTemplateStore(scratchSettings.rulesTemplates)) scratchSettings.rulesTemplates = { active: 'core-xp', items: {} };
  return scratchSettings;
}

export function saveSettings() {
  const c = ctx();
  if (c) c.saveSettingsDebounced(); // no context: tests
}

export function chatMeta() {
  const c = ctx();
  if (c?.chatMetadata) return c.chatMetadata;
  return scratchChatMeta;
}

export function resetTestContext() {
  scratchSettings = structuredClone(DEFAULTS);
  scratchChatMeta = {};
}
