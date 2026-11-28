// Scene card popover 'Progression' tab for NPCs and User:
// - Clickable [Experience: #/##] pill that opens an inline integer override field (auto-saves immediately on change).
// - Displays what advancement grants/picks are waiting based strictly on the active ruleset.
import { EXT_ID } from '../core/constants.js';
import { activeRules } from '../core/settings.js';
import { evalFormula } from '../rules/formula.js';
import { normalizeProgressionState, buildFormulaVars, evaluateReadiness } from '../engine/state.js';
import { setResourceValue, setGateValue } from '../engine/tracker.js';
import { describeWaitingAdvancement } from '../engine/advance.js';
import { getCharacterComputed } from '../bridge/sheetApi.js';
import { openAdvanceModal } from './advanceModal.js';
import { refreshSceneBadges } from './sceneBadge.js';

const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

function replaceDraft(target, nextState) {
  if (!target || typeof target !== 'object') return;
  for (const k of Object.keys(target)) delete target[k];
  Object.assign(target, JSON.parse(JSON.stringify(nextState)));
}

function persistState(charKey, nextState) {
  const npcApi = globalThis.window?.NPCBook;
  if (!npcApi?.setExtData) return;
  const scope = charKey === 'user' ? 'user' : 'instance';
  npcApi.setExtData(charKey, EXT_ID, nextState, { scope });
  refreshSceneBadges();
}

export function renderProgressionTab(host, ctx, editingResKey = null) {
  const charKey = ctx.kind === 'user' ? 'user' : ctx.id;
  const r = activeRules();

  const npcApi = globalThis.window?.NPCBook;
  const liveRaw = charKey === 'user'
    ? (npcApi?.getUser?.()?.ext?.[EXT_ID] ?? ctx.data)
    : (npcApi?.getInstance?.(charKey)?.ext?.[EXT_ID] ?? ctx.data);

  let st = normalizeProgressionState(liveRaw, r);
  const computed = getCharacterComputed(charKey);
  const vars = buildFormulaVars(st, r, computed);
  const readiness = evaluateReadiness(st, r, computed);
  const waiting = describeWaitingAdvancement(st, r, computed);

  // Sync NPC Book's popover draft in place so clicking NPC Book's Save preserves live progression state
  replaceDraft(ctx.data, st);

  // Render each earned progression resource (typically Experience or Unspent Points) as a clickable pill -> integer field
  const resourcePillsHtml = r.resources.map(res => {
    const curVal = Math.floor(Number(st.resources[res.key]) || 0);
    const threshold = r.advanceCost[res.key]
      ? Math.max(0, Math.floor(evalFormula(r.advanceCost[res.key], vars, 0)))
      : 0;

    if (editingResKey === res.key) {
      return `
        <div class="npcb-prog-res-edit">
          <span class="npcb-prog-lbl">${esc(res.label)}:</span>
          <input type="number" step="1" min="0" class="text_pole npcb-prog-int-input" data-res-input="${esc(res.key)}" value="${curVal}">
          ${threshold > 0 ? `<span class="npcb-prog-dim">/ ${threshold}</span>` : ''}
        </div>
      `;
    }

    const valueText = threshold > 0
      ? `${curVal} / ${threshold}`
      : `${curVal}${res.trackTotal && (st.totals[res.key] ?? curVal) !== curVal ? ` (Total: ${st.totals[res.key]})` : ''}`;

    return `
      <button type="button" class="npcb-prog-res-pill" data-act="edit-res" data-res="${esc(res.key)}" title="Click to set ${esc(res.label)}">
        <span>${esc(res.label)}: <b>${esc(valueText)}</b></span>
        <i class="fa-solid fa-pen npcb-prog-edit-ico"></i>
      </button>
    `;
  }).join('');

  const primaryRes = r.resources[0] || null;
  const primaryCost = primaryRes && r.advanceCost[primaryRes.key]
    ? Math.max(0, evalFormula(r.advanceCost[primaryRes.key], vars, 0))
    : 0;

  const pct = primaryRes && primaryCost > 0
    ? Math.max(0, Math.min(100, Math.round(((Number(st.resources[primaryRes.key]) || 0) / primaryCost) * 100)))
    : null;

  // What is waiting on advancement (strictly defined by the active ruleset)
  const waitingHeader = r.trackLevel
    ? `Waiting on Level ${waiting.nextLevel}`
    : 'Available on Advancement';

  const waitingHtml = waiting.lines.length
    ? `
      <div class="npcb-prog-section">
        <div class="npcb-prog-sub">${esc(waitingHeader)}</div>
        <ul class="npcb-prog-waiting">
          ${waiting.lines.map(line => `<li>${esc(line)}</li>`).join('')}
        </ul>
      </div>
    `
    : '';

  // Contextual gates (e.g., Safe / Rest Zone) if defined in the ruleset
  const gateRows = r.gates.map(g => {
    const on = Boolean(st.gates[g.key]);
    return `
      <label class="checkbox_label npcb-prog-gate">
        <input type="checkbox" data-gate="${esc(g.key)}" ${on ? 'checked' : ''}>
        <span>${esc(g.label)}</span>
      </label>
    `;
  }).join('');

  const btnLabel = r.buttonLabel || 'Advance';
  const statusNote = readiness.atMaxLevel
    ? '<div class="npcb-prog-note">Maximum level reached.</div>'
    : !readiness.ready && readiness.blockedByGate
      ? `<div class="npcb-prog-note">Requires: ${esc(readiness.blockedByGate)}</div>`
      : '';

  host.html(`
    <div class="npcb-prog-tab">
      <div class="npcb-prog-head">
        ${r.trackLevel ? `<span class="npcb-prog-lvl">Level ${st.level}</span>` : ''}
        <div class="npcb-prog-pills">${resourcePillsHtml || '<span class="npcb-prog-dim">No resources configured.</span>'}</div>
      </div>
      ${pct !== null ? `<div class="npcb-prog-bar"><div style="width:${pct}%"></div></div>` : ''}
      ${waitingHtml}
      ${gateRows ? `<div class="npcb-prog-section">${gateRows}</div>` : ''}
      ${statusNote}
      <button type="button" class="menu_button npcb-prog-adv-btn ${readiness.ready ? 'npcb-prog-ready' : ''}" data-act="open-advance">
        <i class="fa-solid fa-arrow-up-right-dots"></i> ${esc(btnLabel)}
      </button>
    </div>
  `);

  // Click [Experience: #/##] label -> open inline integer input
  host.find('[data-act="edit-res"]').on('click', function () {
    renderProgressionTab(host, ctx, this.dataset.res);
  });

  // Inline integer input -> commit and save immediately on change/Enter/blur without needing Save
  const inp = host.find('input[data-res-input]');
  if (inp.length) {
    inp.trigger('focus');
    inp[0].select?.();

    let committed = false;
    const commitInt = () => {
      if (committed) return;
      committed = true;
      const resKey = inp.attr('data-res-input');
      const raw = String(inp.val() ?? '').trim();
      const parsed = raw === '' ? 0 : Math.max(0, Math.floor(Number(raw) || 0));
      st = setResourceValue(st, resKey, parsed, r);
      replaceDraft(ctx.data, st);
      persistState(charKey, st);
      renderProgressionTab(host, ctx, null);
    };

    inp.on('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        commitInt();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        committed = true;
        renderProgressionTab(host, ctx, null);
      }
    });
    inp.on('change blur', commitInt);
  }

  host.find('input[data-gate]').on('change', function () {
    const gateKey = this.dataset.gate;
    st = setGateValue(st, gateKey, this.checked, r);
    replaceDraft(ctx.data, st);
    persistState(charKey, st);
    renderProgressionTab(host, ctx, null);
  });

  host.find('[data-act="open-advance"]').on('click', () => {
    openAdvanceModal(charKey, () => renderProgressionTab(host, ctx, null));
  });
}
