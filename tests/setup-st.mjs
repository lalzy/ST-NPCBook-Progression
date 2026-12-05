// Tests run without a browser: a SillyTavern context like the one the extension gets in SillyTavern (no chat open,
// empty extension settings). freshContext() starts a new one; `extra` adds to it (a chat: { chatId, chat }).
export function freshContext(extra = {}) {
  const c = { extensionSettings: {}, chatMetadata: {}, chat: [], saveSettingsDebounced() {}, saveMetadata() {}, ...extra };
  globalThis.SillyTavern = { getContext: () => c };
  return c;
}
freshContext();
