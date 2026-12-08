// Clean adapter over window.NPCBookSheet (API v2) with safe fallbacks when Sheet isn't loaded.

export function sheetApi() {
  const api = globalThis.window?.NPCBookSheet;
  if (!api) return null; // not loaded (yet)
  if (!(Number(api.apiVersion) >= 2)) throw new Error('Progression needs the character sheet API 2 or newer.');
  return api;
}

export function getCharacterSheet(key) {
  return sheetApi()?.getSheet?.(key) ?? null;
}

/** The sheet's computed values, with `traitNames` (its traits: the {TRAIT_<name>} formula variables). */
export function getCharacterComputed(key) {
  const c = sheetApi()?.getComputed?.(key) ?? null;
  if (!c) return null;
  return { ...c, traitNames: (getCharacterSheet(key)?.traits || []).map(t => t?.name).filter(Boolean) };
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

/**
 * Can a level-up ever give this library entry (Sheet API getRequirements' `earnable`)? An ability that is not a spell when
 * the sheet's rules split spells (spellKinds) is earned, never picked. No Sheet API: true.
 */
export function earnableOnSheet(kind, entry) {
  const r = sheetApi()?.getRequirements?.(kind, entry);
  return r ? r.earnable !== false : true;
}

/** `patch`: the level-up's staged changes (draftPatch): checked as if they were on the sheet already (Sheet API v2.7). */
export function canAcquireFromSheet(key, kind, entryOrName, vars = {}, patch = null) {
  const api = sheetApi();
  if (!api?.canAcquire) return { allowed: true };
  return api.canAcquire(key, kind, entryOrName, vars, patch ? { patch } : {});
}

export function applySheetChanges(key, patch) {
  const api = sheetApi();
  if (!api?.applyChanges) {
    return { ok: false, error: 'NPC Book Character Sheet (v1.10+) is not loaded.' };
  }
  return api.applyChanges(key, patch);
}

/** The sheet's Playmode is on (Sheet API v2.6): nothing new is made by hand, so no "+ Create New". */
export function sheetPlaymode() {
  return !!sheetApi()?.playmode?.();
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
    openTraits: openTraits(key),
    openAbilities: openAbilities(key),
    // a library trait's kind ('positive' | 'negative'), or '' when the library has no such trait
    // a library entry's requirements text (a category's entryRequires), or null when the library has no such entry
    entryRequires: (kind, name) => { const e = getSheetLibrary(kind).find(t => String(t?.name ?? '').trim().toLowerCase() === String(name ?? '').trim().toLowerCase()); return e ? String(e.requires ?? '') : null; },
    traitKind: (name) => traitKindOf(getSheetLibrary('traits').find(t => String(t?.name ?? '').trim().toLowerCase() === String(name ?? '').trim().toLowerCase())),
  };
}

/** A trait's kind: 'negative', else 'positive' ('' for none). */
export const traitKindOf = (t) => (t ? (String(t.kind ?? '').toLowerCase() === 'negative' ? 'negative' : 'positive') : '');

/** How many library traits the character can still take, and how many of them aren't negative (null: no sheet). */
function openTraits(key) {
  if (!sheetApi()?.canAcquire) return null;
  const open = getSheetLibrary('traits').filter(t => canAcquireFromSheet(key, 'traits', t).allowed);
  return { all: open.length, positive: open.filter(t => String(t?.kind ?? '').toLowerCase() !== 'negative').length };
}

/** How many earnable library abilities (spells) the character can take now (its requirements met), or null (no sheet). */
function openAbilities(key) {
  if (!sheetApi()?.canAcquire) return null;
  return getSheetLibrary('abilities').filter(a => earnableOnSheet('abilities', a) && canAcquireFromSheet(key, 'abilities', a).allowed).length;
}
