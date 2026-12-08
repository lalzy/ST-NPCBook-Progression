// SillyTavern context, settings, and chat metadata accessors.
import { MODULE, DEFAULTS } from './constants.js';

export const ctx = () => SillyTavern.getContext();

export function hasChat() {
  const c = ctx();
  return !!(c.chatId || (Array.isArray(c.chat) && c.chat.length > 0));
}

export function settings() {
  const all = ctx().extensionSettings;
  if (!all[MODULE] || typeof all[MODULE] !== 'object') all[MODULE] = {};
  const s = all[MODULE];
  for (const [k, v] of Object.entries(DEFAULTS)) {
    if (s[k] === undefined) s[k] = structuredClone(v);
  }
  return s;
}

export function saveSettings() {
  ctx().saveSettingsDebounced();
}
