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
import { reachMilestone, applyNarrative, narrativeKeys, narrativeInstructions } from './src/engine/milestones.js';
import { normalizeProgressionState } from './src/engine/state.js';
import { getCharacterComputed, getCharacterSheet, applySheetChanges } from './src/bridge/sheetApi.js';

function buildNpcBookDefinition() {
  const r = activeRules();
  return {
    id: EXT_ID,
    label: 'Progression',
    defaultData: () => defaultProgressionState(activeRules()),
    entryKeys: [...new Set([...r.trackerKeys, ...narrativeKeys(r)])],
    // narrative milestones: the tracker key is told only for the characters present that have the milestone's trait
    instructions: () => (settings().enabled ? narrativeInstructions(activeRules(), presentCharacters()) : ''),
    // with the character sheet, progression is a section of its Overview tab (Sheet API v2.4); only without it its own tab
    sceneTabs: overviewApi() ? [] : [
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
    onTrackerEntry({ id, kind, name, data, entry, text }) {
      const rules = activeRules();
      const { state, changed } = applyTrackerAwards(data, entry, rules);
      // the story's steps of a narrative milestone (only while progression is on)
      const st = changed ? state : normalizeProgressionState(data, rules);
      const key = kind === 'user' ? 'user' : id;
      // the reply's messages (NPC Book's text: the player's message and the reply) for the narrative's patterns
      const texts = [text?.user, text?.reply].filter(x => typeof x === 'string' && x.trim());
      const stepped = settings().enabled && applyNarrative(rules, st, entry, { key, who: name, texts }, milestoneDeps());
      debugLog('tracker:onTrackerEntry', { id, kind, entry, changed, stepped, state: st });
      return changed || stepped ? st : undefined;
    },
  };
}

/** What a milestone needs from the sheet and NPC Book (the trait names, the sheet's changes, the cutscene). */
const milestoneDeps = () => ({
  traitNames: (key) => getCharacterComputed(key)?.traitNames || [],
  race: (key) => getCharacterSheet(key)?.race || '',
  applyChanges: (key, patch) => applySheetChanges(key, patch),
  playCutscene: (o) => globalThis.window?.NPCBook?.playCutscene?.(o),
  // a milestone's grant (an ascension's Experience): the character's progression, read and written back
  computed: (key) => getCharacterComputed(key),
  getState: (key) => {
    const npc = globalThis.window?.NPCBook;
    return key === 'user' ? (npc?.getUser?.()?.ext?.[EXT_ID] ?? npc?.getPersonaData?.(EXT_ID)) : npc?.getInstance?.(key)?.ext?.[EXT_ID];
  },
  setState: (key, st) => {
    globalThis.window?.NPCBook?.setExtData?.(key, EXT_ID, st, { scope: key === 'user' ? 'user' : 'instance' });
    refreshSceneBadges();
  },
});

/** The characters of the scene the next prompt describes (you and the NPCs present): [{ name, traitNames }]. */
function presentCharacters() {
  const npc = globalThis.window?.NPCBook;
  const scene = npc?.getPromptScene?.() || npc?.getChatScene?.() || null;
  const out = [];
  const you = getCharacterComputed('user');
  if (you) out.push({ name: ctx()?.name1 || 'the player', traitNames: you.traitNames });
  const inst = scene?.instances || {};
  const ids = Array.isArray(scene?.active) ? scene.active : Object.keys(inst);
  for (const id of ids) {
    const c = getCharacterComputed(id);
    const name = (Array.isArray(inst) ? inst.find(x => x?.id === id) : inst[id])?.name || npc?.getInstance?.(id)?.name;
    if (c && name) out.push({ name, traitNames: c.traitNames });
  }
  return out;
}

/** The character sheet's Overview tab (Sheet API v2.4), or null. */
const overviewApi = () => (typeof globalThis.window?.NPCBookSheet?.registerOverview === 'function' ? globalThis.window.NPCBookSheet : null);

/** Progression's section on the sheet's Overview tab: experience and what is waiting (it stores its own data; the sheet shows the level). */
function registerOverviewSection() {
  overviewApi()?.registerOverview({
    id: EXT_ID,
    label: 'Progression',
    order: 10,
    render(host, { kind, id }) {
      renderProgressionTab(host, { kind, id, data: {}, inOverview: true });
    },
  });
}

export function syncNpcBookRegistration() {
  registerOverviewSection();
  const npcApi = globalThis.window?.NPCBook;
  if (!npcApi?.registerExtension) return;
  npcApi.registerExtension(buildNpcBookDefinition());
  refreshSceneBadges();
}

/**
 * Combat Mode's signals (its effect `signal`: The Ritual, Divinity): a milestone of the active rules answers them, while
 * progression is on. The cutscene is NPC Book's (playCutscene, API 24).
 */
function hookCombatSignals() {
  const attach = (cm) => cm?.api?.on?.('signal', (fight, s) => {
    if (!settings().enabled) return null;
    return reachMilestone(activeRules(), { name: s?.name, key: s?.npcId, who: s?.subject?.name }, milestoneDeps());
  });
  if (window.CombatMode?.api) attach(window.CombatMode);
  else document.addEventListener('combatmode:ready', (e) => attach(e.detail || window.CombatMode), { once: true });
}

jQuery(() => {
  settings();
  applyActiveRules();
  mountSettingsPanel();
  registerProgressionMacro();
  updateAutoInjection();
  observeSceneBar();
  hookCombatSignals();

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
  // the sheet came up after this extension: progression moves onto its Overview tab
  document.addEventListener('npcbooksheet:ready', () => { syncNpcBookRegistration(); refreshSceneBadges(); });

  const c = ctx();
  c.eventSource.on(c.event_types.CHAT_CHANGED, () => {
    updateAutoInjection();
    refreshSceneBadges();
  });
});
