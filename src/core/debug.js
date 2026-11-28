// Runtime diagnostics & debug log (active only when settings().debug is true).
import { VERSION } from './constants.js';
import { settings } from './context.js';
import { activeTemplateId, activeRules } from './settings.js';

const MAX_LOGS = 80;
const logs = [];

export function isDebugEnabled() {
  return Boolean(settings().debug);
}

export function debugLog(event, detail = {}) {
  if (!isDebugEnabled()) return;
  const entry = {
    at: new Date().toISOString(),
    event,
    detail: JSON.parse(JSON.stringify(detail ?? {})),
  };
  logs.push(entry);
  if (logs.length > MAX_LOGS) logs.splice(0, logs.length - MAX_LOGS);
  console.debug(`[NPC Book - Progression v${VERSION}] ${event}`, entry.detail);
}

export function getDebugLogs() {
  return logs.slice();
}

export function clearDebugLogs() {
  logs.length = 0;
}

export function buildDebugSnapshot(extra = {}) {
  const r = activeRules();
  return {
    version: VERSION,
    enabled: Boolean(settings().enabled),
    debug: isDebugEnabled(),
    activeTemplateId: activeTemplateId(),
    activeRulesName: r.name,
    trackLevel: r.trackLevel,
    advanceCondition: r.advanceCondition,
    advanceCost: r.advanceCost,
    resources: r.resources,
    gates: r.gates,
    categories: r.categories.map(c => ({
      id: c.id,
      kind: c.kind,
      label: c.label,
      availableWhen: c.availableWhen,
      budget: c.budget,
      sharedPool: c.sharedPool,
      maxPicks: c.maxPicks,
      maxPerAdvance: c.maxPerAdvance,
      cost: c.cost,
    })),
    trackerKeys: r.trackerKeys,
    ...extra,
    recentEvents: logs.slice(-15),
  };
}
