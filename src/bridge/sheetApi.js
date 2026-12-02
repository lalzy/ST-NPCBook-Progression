// Clean adapter over window.NPCBookSheet (API v2) with safe fallbacks when Sheet isn't loaded.

let overrideApi = null;

export function setMockSheetApi(api) {
  overrideApi = api;
}

export function sheetApi() {
  if (overrideApi) return overrideApi;
  const api = globalThis.window?.NPCBookSheet;
  if (!api) return null; // not loaded (yet)
  if (!(Number(api.apiVersion) >= 2)) throw new Error('Progression needs the character sheet API 2 or newer.');
  return api;
}

export function isSheetApiReady() {
  return Boolean(sheetApi());
}

export function getCharacterSheet(key) {
  return sheetApi()?.getSheet?.(key) ?? null;
}

export function getCharacterComputed(key) {
  return sheetApi()?.getComputed?.(key) ?? null;
}

export function getSheetRules() {
  return sheetApi()?.getRules?.() ?? {
    attributes: [],
    secondary: [],
    skillAttrs: [],
    skillsUsePoints: false,
    skillDifficulties: [],
    skillCosts: [],
    skillCostEach: null,
    resourceNames: [],
  };
}

export function getSheetLibrary(kind) {
  return sheetApi()?.getLibrary?.(kind) ?? [];
}

export function canAcquireFromSheet(key, kind, entryOrName, vars = {}) {
  const api = sheetApi();
  if (!api?.canAcquire) return { allowed: true };
  return api.canAcquire(key, kind, entryOrName, vars);
}

export function applySheetChanges(key, patch) {
  const api = sheetApi();
  if (!api?.applyChanges) {
    return { ok: false, error: 'NPC Book Character Sheet (v1.10+) is not loaded.' };
  }
  return api.applyChanges(key, patch);
}

export async function openSheetCreator(kind) {
  const api = sheetApi();
  if (!api?.openCreator) return null;
  return await api.openCreator(kind);
}

export function buildSheetContext(key) {
  const api = sheetApi();
  return {
    sheet: getCharacterSheet(key),
    computed: getCharacterComputed(key),
    sheetRules: getSheetRules(),
    skillLevelFor: api?.skillLevelFor || null,
    skillPointsFor: api?.skillPointsFor || null,
    skillBaseFor: api?.skillBaseFor || null,
  };
}
