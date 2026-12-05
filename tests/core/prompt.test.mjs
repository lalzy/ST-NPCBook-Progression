import test from 'node:test';
import assert from 'node:assert/strict';
import { settings } from '../../src/core/context.js';
import { freshContext } from '../setup-st.mjs';
import { templateStore, applyActiveRules } from '../../src/core/settings.js';

// the active template, as the shared rules-templates block sets it
const use = (id) => { templateStore().active = id; applyActiveRules(); };
import { buildProgressionInstructions } from '../../src/prompt/instructions.js';

test('buildProgressionInstructions returns active ruleset instructions only when enabled and chat is open', () => {
  freshContext();
  assert.equal(buildProgressionInstructions(), '');

  freshContext({ chatId: 'chat-1', chat: [{}] });
  use('core-xp');
  const xpPrompt = buildProgressionInstructions();
  assert.equal(xpPrompt.includes('"xp"'), true);

  use('core-point-buy');
  const pbPrompt = buildProgressionInstructions();
  assert.equal(pbPrompt.includes('"points"'), true);

  settings().enabled = false;
  assert.equal(buildProgressionInstructions(), '');
  freshContext();
});
