import test from 'node:test';
import assert from 'node:assert/strict';
import { resetTestContext, settings } from '../src/core/context.js';
import { selectTemplate } from '../src/core/settings.js';
import { buildProgressionInstructions } from '../src/prompt/instructions.js';

test('buildProgressionInstructions returns active ruleset instructions only when enabled and chat is open', () => {
  resetTestContext();
  assert.equal(buildProgressionInstructions(), '');

  const stCtx = { chatId: 'chat-1', chat: [{}], extensionSettings: {} };
  globalThis.SillyTavern = { getContext: () => stCtx };
  selectTemplate('core-xp');
  const xpPrompt = buildProgressionInstructions();
  assert.equal(xpPrompt.includes('"xp"'), true);

  selectTemplate('core-point-buy');
  const pbPrompt = buildProgressionInstructions();
  assert.equal(pbPrompt.includes('"points"'), true);

  settings().enabled = false;
  assert.equal(buildProgressionInstructions(), '');
  delete globalThis.SillyTavern;
});
