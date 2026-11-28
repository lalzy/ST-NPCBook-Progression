// Displays a glowing '+' badge on scene-bar character cards (both User and NPCs) whose progression is ready.
import { EXT_ID } from '../core/constants.js';
import { settings } from '../core/context.js';
import { activeRules } from '../core/settings.js';
import { evaluateReadiness } from '../engine/state.js';
import { getCharacterComputed } from '../bridge/sheetApi.js';

function isCharacterReady(npcApi, id) {
  const s = settings();
  if (!s.enabled) return false;
  const r = activeRules();

  if (id === 'user') {
    const u = npcApi.getUser?.();
    const prog = u?.ext?.[EXT_ID] ?? npcApi.getPersonaData?.(EXT_ID);
    return evaluateReadiness(prog, r, getCharacterComputed('user')).ready;
  }

  const inst = npcApi.getInstance?.(id);
  if (!inst || inst.dead) return false;
  const prog = inst.ext?.[EXT_ID];
  return evaluateReadiness(prog, r, getCharacterComputed(id)).ready;
}

function syncCardBadge(card, ready, label) {
  let badge = card.querySelector('.npcb-prog-badge');
  if (ready) {
    if (!badge) {
      badge = document.createElement('span');
      badge.className = 'npcb-prog-badge';
      badge.textContent = '+';
      card.appendChild(badge);
    }
    badge.title = label;
  } else if (badge) {
    badge.remove();
  }
}

export function refreshSceneBadges() {
  const npcApi = globalThis.window?.NPCBook;
  if (!npcApi) return;
  const label = activeRules().buttonLabel || 'Advancement ready';

  // 1. User card lives inside #npcb_roster .npcb-user-slot .npcb-user-card (no data-id attribute)
  const userCard = document.querySelector('#npcb_roster .npcb-user-slot .npcb-user-card');
  if (userCard) {
    syncCardBadge(userCard, isCharacterReady(npcApi, 'user'), label);
  }

  // 2. NPC cards live inside #npcb_roster .npcb-roster-cards .npcb-card[data-id]
  const npcCards = document.querySelectorAll('#npcb_roster .npcb-roster-cards .npcb-card[data-id]');
  for (const card of npcCards) {
    const id = card.getAttribute('data-id');
    if (!id) continue;
    syncCardBadge(card, isCharacterReady(npcApi, id), label);
  }
}

let observer = null;

export function observeSceneBar() {
  if (observer || typeof MutationObserver === 'undefined') return;
  observer = new MutationObserver(() => refreshSceneBadges());
  observer.observe(document.body, { childList: true, subtree: true });
  refreshSceneBadges();
}
