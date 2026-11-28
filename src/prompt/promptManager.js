// Chat Completion Prompt Manager entry installer & status checker for {{progressionInstructions}}.
import { MACRO_INSTR, PM_INSTR_ID, TITLE } from '../core/constants.js';

async function loadPromptManager() {
  for (const path of ['../../../../../../openai.js', '../../../../../openai.js']) {
    try {
      const mod = await import(path);
      if (mod?.promptManager) return mod.promptManager;
    } catch { /* try next depth */ }
  }
  return null;
}

function isPmReady(pm) {
  return Boolean(pm && pm.serviceSettings && pm.activeCharacter);
}

export async function getPmStatus() {
  const pm = await loadPromptManager();
  if (!isPmReady(pm)) return null;
  const exists = Boolean(pm.getPromptById(PM_INSTR_ID));
  const entry = pm.getPromptOrderEntry(pm.activeCharacter, PM_INSTR_ID);
  return { exists, placed: Boolean(entry), enabled: Boolean(entry?.enabled) };
}

export async function installProgressionPmEntry() {
  const pm = await loadPromptManager();
  if (!isPmReady(pm)) {
    globalThis.toastr?.warning?.(
      'Prompt Manager is not active. Switch to a Chat Completion API and open AI Response Configuration once, or use Auto inject.',
      TITLE,
    );
    return false;
  }

  const before = pm.getPromptOrderEntry(pm.activeCharacter, PM_INSTR_ID);
  if (!pm.getPromptById(PM_INSTR_ID)) {
    pm.addPrompt(
      {
        name: 'NPC Book — Progression Instructions',
        role: 'system',
        content: `{{${MACRO_INSTR}}}`,
        system_prompt: false,
        marker: false,
        injection_position: 0,
        injection_depth: 4,
        injection_order: 110,
        forbid_overrides: false,
      },
      PM_INSTR_ID,
    );
  }

  const prompt = pm.getPromptById(PM_INSTR_ID);
  pm.appendPrompt(prompt, pm.activeCharacter);
  const entry = pm.getPromptOrderEntry(pm.activeCharacter, PM_INSTR_ID);
  if (entry) entry.enabled = true;

  if (!before) {
    const order = pm.getPromptOrderForCharacter(pm.activeCharacter);
    const ours = order.find(e => e.identifier === PM_INSTR_ID);
    if (ours) {
      order.splice(order.indexOf(ours), 1);
      const chatIdx = order.findIndex(e => e.identifier === 'chatHistory');
      order.splice(chatIdx >= 0 ? chatIdx : order.length, 0, ours);
    }
  }

  pm.render?.();
  await pm.saveServiceSettings?.();
  globalThis.toastr?.success?.(
    `Added "NPC Book — Progression Instructions" ({{${MACRO_INSTR}}}) to Prompt Manager.`,
    TITLE,
  );
  await renderPmStatus();
  return true;
}

export async function renderPmStatus() {
  const el = globalThis.jQuery?.('#npcb_prog_pm_status');
  if (!el || !el.length) return;
  const st = await getPmStatus();
  if (!st) {
    el.html(`<span class="npcb-prog-warn">Prompt Manager not active (Chat Completion only). With Text Completion, put <code>{{${MACRO_INSTR}}}</code> in your Story String, or use Auto inject.</span>`);
    return;
  }
  const stateHtml = st.exists
    ? st.placed
      ? st.enabled
        ? '<b class="npcb-prog-ok">placed &amp; enabled</b>'
        : '<b class="npcb-prog-warn">placed but disabled</b>'
      : '<b class="npcb-prog-warn">not in prompt order</b>'
    : '<b class="npcb-prog-warn">missing</b>';
  el.html(`Macro <code>{{${MACRO_INSTR}}}</code>: ${stateHtml}`);
}
