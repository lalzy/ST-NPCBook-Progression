// NPC Book - Progression: modular, ruleset-driven character leveling & advancement for SillyTavern.
// Entry point wiring settings, {{progressionInstructions}} macro/injection, NPC Book hooks, and Sheet API v2.
import { EXT_ID, TITLE, VERSION } from './src/core/constants.js';
import { ctx, settings } from './src/core/context.js';
import { debugLog, buildDebugSnapshot, getDebugLogs, clearDebugLogs } from './src/core/debug.js';
import { activeRules, applyActiveRules } from './src/core/settings.js';
import { defaultProgressionState } from './src/engine/state.js';
import { applyTrackerAwards } from './src/engine/tracker.js';
import { registerProgressionMacro, updateAutoInjection } from './src/prompt/injection.js';
import { mountSettingsPanel } from './src/ui/settingsPanel.js';
import { renderProgressionTab } from './src/ui/sceneTab.js';
import { observeSceneBar, refreshSceneBadges } from './src/ui/sceneBadge.js';

function buildNpcBookDefinition() {
  const r = activeRules();
  return {
    id: EXT_ID,
    label: 'Progression',
    defaultData: () => defaultProgressionState(activeRules()),
    entryKeys: r.trackerKeys,
    sceneTabs: [
      {
        id: 'progression',
        label: 'Progression',
        icon: 'fa-arrow-up-right-dots',
        kinds: ['char', 'user'],
        render(host, tabCtx) {
          renderProgressionTab(host, tabCtx);
        },
      },
    ],
    fromTracker(entry) {
      const { state, changed } = applyTrackerAwards(null, entry, activeRules());
      debugLog('tracker:fromTracker', { entry, changed, state });
      return changed ? state : defaultProgressionState(activeRules());
    },
    onTrackerEntry({ id, kind, data, entry }) {
      const { state, changed } = applyTrackerAwards(data, entry, activeRules());
      debugLog('tracker:onTrackerEntry', { id, kind, entry, changed, state });
      return changed ? state : undefined;
    },
  };
}

export function syncNpcBookRegistration() {
  const npcApi = globalThis.window?.NPCBook;
  if (!npcApi?.registerExtension) return;
  npcApi.registerExtension(buildNpcBookDefinition());
  refreshSceneBadges();
}

jQuery(() => {
  settings();
  applyActiveRules();
  mountSettingsPanel();
  registerProgressionMacro();
  updateAutoInjection();
  observeSceneBar();

  window.NPCBookProgression = {
    version: VERSION,
    activeRules,
    // is progression switched on (its settings)? Other extensions read it (the character sheet's view-only mode);
    // 'npcb-prog:enabled-changed' on document says when it changes
    isEnabled: () => Boolean(settings().enabled),
    debug: {
      snapshot: buildDebugSnapshot,
      logs: getDebugLogs,
      clear: clearDebugLogs,
    },
  };

  if (window.NPCBook?.registerExtension) {
    syncNpcBookRegistration();
  } else {
    document.addEventListener('npcbook:ready', () => syncNpcBookRegistration(), { once: true });
    setTimeout(() => {
      if (!window.NPCBook) {
        globalThis.toastr?.warning?.('NPC Book is not loaded. NPC Book - Progression requires NPC Book.', TITLE);
      }
    }, 6000);
  }

  document.addEventListener('npcb-prog:rules-changed', () => syncNpcBookRegistration());
  document.addEventListener('npcbook:message', () => refreshSceneBadges());
  document.addEventListener('npcbooksheet:changed', () => refreshSceneBadges());
  document.addEventListener('npcbooksheet:ready', () => refreshSceneBadges());

  const c = ctx();
  c.eventSource.on(c.event_types.CHAT_CHANGED, () => {
    updateAutoInjection();
    refreshSceneBadges();
  });
});
