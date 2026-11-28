// Safe SillyTavern context, settings, and chat metadata accessors (works in browser and Node tests).
import { MODULE, DEFAULTS } from './constants.js';

let scratchSettings = null;
let scratchChatMeta = {};

export function ctx() {
  try {
    return globalThis.SillyTavern?.getContext?.() || null;
  } catch {
    return null;
  }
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
    if (!s.templates || typeof s.templates !== 'object') s.templates = {};
    return s;
  }
  if (!scratchSettings) scratchSettings = structuredClone(DEFAULTS);
  return scratchSettings;
}

export function saveSettings() {
  try {
    ctx()?.saveSettingsDebounced?.();
  } catch { /* ignore in tests */ }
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
