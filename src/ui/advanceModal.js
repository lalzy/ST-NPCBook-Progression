// Floating rules-driven Advancement Popup Modal with Minimize / Maximize / Restore / Close window controls.
import { EXT_ID, VERSION } from '../core/constants.js';
import { isDebugEnabled, debugLog, buildDebugSnapshot } from '../core/debug.js';
import { activeRules } from '../core/settings.js';
import { normalizeProgressionState, levelOf } from '../engine/state.js';
import {
  createDraft,
  activeCategories,
  evaluateDraft,
  buildCommitPayload,
  previewSkillLevel,
  draftPatch,
  hasClause,
} from '../engine/advance.js';
import {
  getSheetLibrary,
  canAcquireFromSheet,
  earnableOnSheet,
  traitKindOf,
  applySheetChanges,
  openSheetCreator,
  sheetPlaymode,
  buildSheetContext,
} from '../bridge/sheetApi.js';
import { refreshSceneBadges } from './sceneBadge.js';

const MODAL_ID = 'npcb_prog_modal';

const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

const lc = (s) => String(s ?? '').trim().toLowerCase();

function getCharName(charKey) {
  const npcApi = globalThis.window?.NPCBook;
  if (!npcApi) return charKey;
  if (charKey === 'user') return npcApi.getScene?.()?.userName || 'You';
  return npcApi.getInstance?.(charKey)?.name || charKey;
}

function getCharProgState(charKey, rules) {
  const npcApi = globalThis.window?.NPCBook;
  const raw = charKey === 'user'
    ? (npcApi?.getUser?.()?.ext?.[EXT_ID] ?? npcApi?.getPersonaData?.(EXT_ID))
    : npcApi?.getInstance?.(charKey)?.ext?.[EXT_ID];
  return normalizeProgressionState(raw, rules);
}

function costLabel(costMap, rules) {
  const parts = [];
  for (const [k, expr] of Object.entries(costMap || {})) {
    const label = rules.resources.find(x => x.key === k)?.label || k;
    parts.push(`${expr} ${label}`);
  }
  return parts.length ? `[Cost: ${parts.join(', ')}]` : '';
}

export function closeAdvanceModal() {
  document.getElementById(MODAL_ID)?.remove();
}

export function openAdvanceModal(charKey, onCommitted = null) {
  closeAdvanceModal();

  const r = activeRules();
  const st = getCharProgState(charKey, r);
  const charName = getCharName(charKey);
  let draft = createDraft();
  let searchFilter = { traits: '', abilities: '' };
  let win = 'normal';

  const overlay = document.createElement('div');
  overlay.id = MODAL_ID;
  overlay.className = 'npcb-prog-overlay npcb-prog-win-normal';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  document.body.appendChild(overlay);

  overlay.addEventListener('click', (e) => {
    if (e.target === overlay && win === 'normal') closeAdvanceModal();
  });

  function winControlsHtml() {
    const winBtn = (act, icon, title) =>
      `<button type="button" class="npcb-prog-winbtn" data-act="${act}" title="${title}" aria-label="${title}"><i class="fa-solid fa-${icon}"></i></button>`;
    return `
      <span class="npcb-prog-winbtns">
        ${win === 'min' ? winBtn('win-normal', 'window-restore', 'Restore') : winBtn('win-min', 'window-minimize', 'Minimize')}
        ${win === 'max' ? winBtn('win-normal', 'window-restore', 'Restore window size') : winBtn('win-max', 'window-maximize', 'Fullscreen')}
        ${winBtn('close', 'xmark', 'Close')}
      </span>
    `;
  }

  function applyWindowState() {
    overlay.classList.remove('npcb-prog-win-normal', 'npcb-prog-win-max', 'npcb-prog-win-min');
    overlay.classList.add(`npcb-prog-win-${win}`);
    overlay.setAttribute('aria-modal', win === 'min' ? 'false' : 'true');
  }

  function render() {
    applyWindowState();
    const sCtx = buildSheetContext(charKey);
    const sheet = sCtx.sheet;
    const computed = sCtx.computed;
    const sheetRules = sCtx.sheetRules;

    if (!sheet) {
      overlay.innerHTML = `
        <div class="npcb-prog-shell">
          <div class="npcb-prog-mhead">
            <div class="npcb-prog-mtitle">
              <h3>${esc(r.modalTitle)} — ${esc(charName)}</h3>
            </div>
            ${winControlsHtml()}
          </div>
          <div class="npcb-prog-body">
            <div class="npcb-prog-panel">
              <p>This character does not have an active Character Sheet enabled. Enable their sheet in NPC Book first.</p>
            </div>
          </div>
          <div class="npcb-prog-mfoot">
            <button type="button" class="menu_button" data-act="close">Close</button>
          </div>
        </div>
      `;
      bindWindowControls();
      return;
    }

    const evalRes = evaluateDraft(st, draft, r, sCtx);
    // prerequisites are checked against the staged draft (its attributes, skills and picks), not the sheet before it
    const staged = draftPatch(draft, r, sCtx);
    const cats = evalRes.cats || activeCategories(st, r, computed);

    const budgetParts = r.resources.map(res => {
      const rem = evalRes.remaining[res.key] ?? 0;
      return `${esc(res.label)}: <b class="${rem < 0 ? 'npcb-prog-err' : ''}">${rem}</b>`;
    });

    const seenPools = new Set();
    for (const cat of cats) {
      if (cat.sharedPool) {
        if (seenPools.has(cat.sharedPool)) continue;
        seenPools.add(cat.sharedPool);
        const allowed = evalRes.sharedBudgets[cat.sharedPool] ?? 0;
        const used = evalRes.sharedPicksUsed[cat.sharedPool] ?? 0;
        const rem = allowed - used;
        const lbl = cats.filter(c => c.sharedPool === cat.sharedPool).map(c => c.unitLabel || c.label).join(' or ');
        budgetParts.push(`${esc(lbl)}: <b class="${rem < 0 ? 'npcb-prog-err' : ''}">${rem} / ${allowed}</b>`);
      } else if (evalRes.budgets[cat.id] !== null && evalRes.budgets[cat.id] !== undefined) {
        const allowed = evalRes.budgets[cat.id];
        const used = evalRes.categoryPicks[cat.id] ?? 0;
        const rem = allowed - used;
        const lbl = cat.unitLabel || cat.label;
        budgetParts.push(`${esc(lbl)}: <b class="${rem < 0 ? 'npcb-prog-err' : ''}">${rem} / ${allowed}</b>`);
      }
    }

    const levelBadge = r.trackLevel
      ? `<span class="npcb-prog-badge-lvl">LEVEL ${levelOf(st, computed)} → ${evalRes.nextLevel}</span>`
      : '';

    const cardsHtml = cats.map(cat => {
      const cCost = costLabel(cat.cost, r);
      const catBudget = cat.sharedPool
        ? evalRes.sharedBudgets[cat.sharedPool]
        : evalRes.budgets[cat.id];
      const catUsed = cat.sharedPool
        ? (evalRes.sharedPicksUsed[cat.sharedPool] || 0)
        : (evalRes.categoryPicks[cat.id] || 0);
      const budgetTag = catBudget !== null && catBudget !== undefined
        ? `<small class="npcb-prog-dim">(${catUsed} / ${catBudget} used)</small>`
        : '';

      if (cat.kind === 'attributes') {
        const attrs = (sheetRules.attributes || []).filter(a => !cat.allowedKeys.length || cat.allowedKeys.includes(a.key));
        const rows = attrs.map(a => {
          const cur = Number(sheet.attrs?.[a.key]) || 0;
          const delta = Number(draft.attrs[a.key]) || 0;
          const next = cur + delta;
          const atCap = delta >= cat.maxPerAdvance || (catBudget !== null && catBudget !== undefined && catUsed >= catBudget);
          return `
            <div class="npcb-prog-item">
              <div class="npcb-prog-item-info">
                <b>${esc(a.label || a.key)} (${esc(a.key)})</b>
                <small>Current: ${cur} ${cCost}</small>
              </div>
              <div class="npcb-prog-stepper">
                <button type="button" class="menu_button" data-cat="attr" data-key="${esc(a.key)}" data-dir="-1" ${delta <= cat.minDelta ? 'disabled' : ''}>−</button>
                <span class="npcb-prog-val ${delta > 0 ? 'npcb-prog-changed' : ''}">${next}</span>
                <button type="button" class="menu_button" data-cat="attr" data-key="${esc(a.key)}" data-dir="1" ${atCap ? 'disabled' : ''}>+</button>
              </div>
            </div>
          `;
        }).join('');
        return `<section class="npcb-prog-panel"><h4>${esc(cat.label)} ${budgetTag}</h4>${rows || '<div class="npcb-prog-dim">No attributes defined in Character Sheet.</div>'}</section>`;
      }

      if (cat.kind === 'secondary') {
        const secs = (sheetRules.secondary || []).filter(s => !cat.allowedKeys.length || cat.allowedKeys.includes(s.key));
        const rows = secs.map(s => {
          const cur = computed?.values?.[s.key] ?? 0;
          const delta = Number(draft.sec[s.key]) || 0;
          const stepSize = Number(s.step) || 1;
          const next = cur + delta * stepSize;
          const atCap = delta >= cat.maxPerAdvance || (catBudget !== null && catBudget !== undefined && catUsed >= catBudget);
          return `
            <div class="npcb-prog-item">
              <div class="npcb-prog-item-info">
                <b>${esc(s.label || s.key)}</b>
                <small>Current: ${cur} ${cCost}</small>
              </div>
              <div class="npcb-prog-stepper">
                <button type="button" class="menu_button" data-cat="sec" data-key="${esc(s.key)}" data-dir="-1" ${delta <= cat.minDelta ? 'disabled' : ''}>−</button>
                <span class="npcb-prog-val ${delta > 0 ? 'npcb-prog-changed' : ''}">${next}</span>
                <button type="button" class="menu_button" data-cat="sec" data-key="${esc(s.key)}" data-dir="1" ${atCap ? 'disabled' : ''}>+</button>
              </div>
            </div>
          `;
        }).join('');
        return `<section class="npcb-prog-panel"><h4>${esc(cat.label)} ${budgetTag}</h4>${rows || '<div class="npcb-prog-dim">No secondary stats defined.</div>'}</section>`;
      }

      if (cat.kind === 'skills') {
        const libSkills = getSheetLibrary('skills');
        const sheetSkills = sheet.skills || [];
        const allNames = new Set([
          ...sheetSkills.map(s => s.name),
          ...Object.keys(draft.skills),
        ]);

        const existingRows = [...allNames].map(name => {
          const existing = sheetSkills.find(s => lc(s.name) === lc(name));
          const libSk = libSkills.find(s => lc(s.name) === lc(name)) || null;
          const stEntry = draft.skills[name] || { name, isNew: !existing, delta: 0 };
          const prev = previewSkillLevel(name, stEntry, sheet, computed, sheetRules, libSk, sCtx.skillLevelFor, { step: cat.levelStep, max: cat.levelMax, baseFor: sCtx.skillBaseFor, newCost: cat.newSkillCost });
          const disableSub = stEntry.delta <= cat.minDelta;
          const atCap = stEntry.delta >= cat.maxPerAdvance
            || (!existing && !cat.allowNew)
            || (existing && !cat.allowExisting)
            || (catBudget !== null && catBudget !== undefined && catUsed >= catBudget)
            || (cat.levelMax !== null && prev.next >= cat.levelMax);
          const subNote = cat.useSheetSkillCosts && sheetRules.skillsUsePoints
            ? 'Sheet point table'
            : (cCost || (stEntry.delta > 0 ? `+${stEntry.delta} point${stEntry.delta === 1 ? '' : 's'}${cat.levelStep > 1 ? ` (+${prev.next - prev.current})` : ''}` : `Current: ${prev.current}${cat.levelMax !== null ? ` / ${cat.levelMax}` : ''}`));
          return `
            <div class="npcb-prog-item">
              <div class="npcb-prog-item-info">
                <b>${esc(name)} ${!existing ? '<span class="npcb-prog-tag">NEW</span>' : ''}</b>
                <small>${subNote}</small>
              </div>
              <div class="npcb-prog-stepper">
                <button type="button" class="menu_button" data-cat="skill" data-name="${esc(name)}" data-dir="-1" ${disableSub ? 'disabled' : ''}>−</button>
                <span class="npcb-prog-val ${stEntry.delta > 0 ? 'npcb-prog-changed' : ''}">${prev.next}</span>
                <button type="button" class="menu_button" data-cat="skill" data-name="${esc(name)}" data-dir="1" ${atCap ? 'disabled' : ''}>+</button>
              </div>
            </div>
          `;
        }).join('');

        const learnable = libSkills.filter(sk => {
          if (allNames.has(sk.name)) return false;
          return canAcquireFromSheet(charKey, 'skills', sk, evalRes.vars, staged).allowed;
        });

        const learnBar = cat.allowNew ? `
          <div class="npcb-prog-addbar">
            <select class="text_pole" data-role="learn-skill-sel">
              <option value="">— Learn new skill from library —</option>
              ${learnable.map(sk => `<option value="${esc(sk.name)}">${esc(sk.name)}</option>`).join('')}
            </select>
            <button type="button" class="menu_button" data-act="add-skill" ${catBudget !== null && catBudget !== undefined && catUsed >= catBudget ? 'disabled' : ''}>Add</button>
            ${sheetPlaymode() ? '' : '<button type="button" class="menu_button" data-act="create-new" data-kind="skills">+ Create New</button>'}
          </div>
          <small class="npcb-prog-dim">${learnable.length} of ${libSkills.filter(sk => !allNames.has(sk.name)).length} new skills available with your traits, skills and attributes</small>
        ` : '';

        return `<section class="npcb-prog-panel"><h4>${esc(cat.label)} ${budgetTag}</h4>${existingRows}${learnBar}</section>`;
      }

      if (cat.kind === 'traits' || cat.kind === 'abilities') {
        const kind = cat.kind;
        // one list per kind: a second open category of the kind (Learned's abilities) adds its picks to the first's
        const kindCats = cats.filter(c => c.kind === kind);
        if (kindCats[0] !== cat) return '';
        const selected = draft[kind] || [];
        // abilities: only those a level-up can give (with the sheet's spellKinds: the spells; the rest are earned)
        const lib = kind === 'abilities' ? getSheetLibrary(kind).filter(e => earnableOnSheet(kind, e)) : getSheetLibrary(kind);
        const query = lc(searchFilter[kind]);
        const roomOf = (c) => {
          const b = c.sharedPool ? evalRes.sharedBudgets[c.sharedPool] : evalRes.budgets[c.id];
          const m = typeof c.maxPicks === 'number' && c.maxPicks > 0 ? c.maxPicks : Infinity;
          return Math.min(b === null || b === undefined ? Infinity : b, m);
        };
        const sharedOthers = (c) => c.sharedPool ? cats.filter(o => o.sharedPool === c.sharedPool && o.kind !== kind)
          .reduce((n, o) => n + (evalRes.categoryPicks[o.id] || 0), 0) : 0;
        const room = kindCats.reduce((n, c) => n + Math.max(0, roomOf(c) - sharedOthers(c)), 0);
        const atCap = selected.length >= room;
        const kindTag = kindCats.length > 1 && Number.isFinite(room)
          ? `<small class="npcb-prog-dim">(${selected.length} / ${room} used)</small>` : budgetTag;
        const kindLabel = kindCats.map(c => c.label).join(' + ');

        // every entry the character can take (whatever the search), then the search: all of them are listed (the list scrolls)
        // Lv1-9: hide Level 10 defining traits from the regular trait list (viewable in Archetypes tree instead)
        const notPicked = lib.filter(entry =>
          !selected.some(n => lc(n) === lc(entry.name)) &&
          !(entry.requiresExtension && !(entry.requiresExtension === 'NPCBookShopsAndQuests' ? (window.NPCBookShopsAndQuests || window.NPCBookShops) : window[entry.requiresExtension])) &&
          !(kind === 'traits' && evalRes.nextLevel < 10 && /\bLevel\s*==\s*10\b/i.test(String(entry.requires ?? '')))
        );
        // traits: only the kinds the open categories take (entryKinds: a level-up takes positive ones only)
        const kindsOk = kind === 'traits' ? kindCats.flatMap(c => (c.entryKinds?.length ? c.entryKinds : ['positive', 'negative'])) : null;
        // entryRequires: when every open category asks a clause (Core level 10: 'Level == 10'), only entries that have one
        const clauses = kindCats.every(c => c.entryRequires) ? kindCats.map(c => c.entryRequires) : null;
        const takeable = notPicked.filter(entry => (!kindsOk || kindsOk.includes(traitKindOf(entry))) && (!clauses || clauses.some(c => hasClause(entry.requires, c))) && canAcquireFromSheet(charKey, kind, entry, evalRes.vars, staged).allowed);
        const eligible = takeable
          .filter(entry => !query || lc(entry.name).includes(query) || lc(entry.lore).includes(query) || lc(entry.description).includes(query))
          .sort((a, b) => String(a.name).localeCompare(String(b.name)));
        const availLine = `<small class="npcb-prog-dim">${takeable.length} of ${notPicked.length} available with your traits, skills and attributes</small>`;

        const selectedChips = selected.map(name => `
          <span class="npcb-prog-chip">
            ${esc(name)}
            <button type="button" data-act="rm-pick" data-kind="${kind}" data-name="${esc(name)}">×</button>
          </span>
        `).join('');

        // the sheet's outline colors: a trait its own color (Core: the level 10 perks' purple), else green (positive) or red
        // (negative); an ability its own color (a spell's school)
        const outlineOf = (entry) => {
          const own = String(entry.color || '').trim();
          const c = kind === 'traits' && !/^#[0-9a-f]{6}$/i.test(own) ? (entry.kind === 'negative' ? '#e53935' : '#4caf50') : own;
          return /^#[0-9a-f]{6}$/i.test(c) ? ` style="border:1px solid ${c};box-shadow:0 0 4px ${c};border-radius:6px;padding:3px 6px"` : '';
        };
        const listRows = eligible.map(entry => `
          <div class="npcb-prog-pick-row"${outlineOf(entry)}>
            <div>
              <b>${esc(entry.name)}</b>${String(entry.lore || '').trim() ? `<small class="npcb-prog-dim"> | <i>${esc(entry.lore)}</i></small>` : ''}
              ${kind === 'traits' && String(entry.description || '').trim() ? `<div class="npcb-prog-desc">${esc(entry.description)}</div>` : ''}
            </div>
            <button type="button" class="menu_button" data-act="add-pick" data-kind="${kind}" data-name="${esc(entry.name)}" ${atCap ? 'disabled' : ''}>Select</button>
          </div>
        `).join('');

        return `
          <section class="npcb-prog-panel">
            <h4>${esc(kindLabel)} ${kindTag} <small class="npcb-prog-dim">${cCost}</small></h4>
            ${selectedChips ? `<div class="npcb-prog-chips">${selectedChips}</div>` : ''}
            <div class="npcb-prog-addbar">
              <input type="text" class="text_pole" data-role="search-lib" data-kind="${kind}" placeholder="Search ${kind} library..." value="${esc(searchFilter[kind])}">
              ${sheetPlaymode() ? '' : `<button type="button" class="menu_button" data-act="create-new" data-kind="${kind}">+ Create New</button>`}
            </div>
            ${availLine}
            <div class="npcb-prog-pick-list">${listRows || `<div class="npcb-prog-dim">No eligible ${kind} matching filter.</div>`}</div>
          </section>
        `;
      }

      return '';
    }).join('');

    const autoParts = [];
    for (const [k, d] of Object.entries(r.autoGrants.attrs || {})) autoParts.push(`${d > 0 ? '+' : ''}${d} ${k}`);
    for (const [k, d] of Object.entries(r.autoGrants.sec || {})) autoParts.push(`${d > 0 ? '+' : ''}${d} ${k}`);
    if (r.autoGrants.notes) autoParts.push(r.autoGrants.notes);

    const autoCard = autoParts.length ? `
      <section class="npcb-prog-panel">
        <h4>Automatic Grants</h4>
        <div class="npcb-prog-auto">${esc(autoParts.join(' · '))}</div>
      </section>
    ` : '';

    const errBanner = evalRes.errors.length
      ? `<div class="npcb-prog-errors">${evalRes.errors.map(e => `<div>• ${esc(e)}</div>`).join('')}</div>`
      : '';

    const debugCard = isDebugEnabled() ? `
      <details class="npcb-prog-panel npcb-prog-debug-panel" open>
        <summary style="cursor:pointer;font-weight:700">Debug · Advancement Inspector (v${esc(VERSION)})</summary>
        <pre class="npcb-prog-dbg-pre">${esc(JSON.stringify(buildDebugSnapshot({
          charKey,
          charName,
          progressionState: st,
          draft,
          evaluation: evalRes,
          sheetSummary: {
            attrs: sheet.attrs,
            skills: sheet.skills,
            traits: (sheet.traits || []).map(t => t.name),
            abilities: (sheet.abilities || []).map(a => a.name),
          },
        }), null, 2))}</pre>
      </details>
    ` : '';

    overlay.innerHTML = `
      <div class="npcb-prog-shell">
        <div class="npcb-prog-mhead">
          <div class="npcb-prog-mtitle">
            <h3>${esc(r.modalTitle)} — ${esc(charName)}</h3>
            ${levelBadge}
          </div>
          <div class="npcb-prog-budget">${budgetParts.join(' &nbsp;|&nbsp; ') || 'Free Advancement'}</div>
          ${winControlsHtml()}
        </div>

        <div class="npcb-prog-body">
          <div class="npcb-prog-grid">
            ${cardsHtml}
            ${autoCard}
          </div>
          ${errBanner}
          ${debugCard}
        </div>

        <div class="npcb-prog-mfoot">
          <button type="button" class="menu_button" data-act="reset">Reset</button>
          <button type="button" class="menu_button" data-act="close">Cancel</button>
          <button type="button" class="menu_button npcb-prog-confirm" data-act="confirm" ${!evalRes.valid ? 'disabled' : ''}>
            Confirm Advancement
          </button>
        </div>
      </div>
    `;

    bindWindowControls();

    overlay.querySelector('[data-act="reset"]')?.addEventListener('click', () => {
      draft = createDraft();
      render();
    });

    overlay.querySelectorAll('[data-cat="attr"]').forEach(btn => {
      btn.addEventListener('click', () => {
        const k = btn.dataset.key;
        const dir = Number(btn.dataset.dir);
        draft.attrs[k] = (Number(draft.attrs[k]) || 0) + dir;
        if (!draft.attrs[k]) delete draft.attrs[k];
        render();
      });
    });

    overlay.querySelectorAll('[data-cat="sec"]').forEach(btn => {
      btn.addEventListener('click', () => {
        const k = btn.dataset.key;
        const dir = Number(btn.dataset.dir);
        draft.sec[k] = (Number(draft.sec[k]) || 0) + dir;
        if (!draft.sec[k]) delete draft.sec[k];
        render();
      });
    });

    overlay.querySelectorAll('[data-cat="skill"]').forEach(btn => {
      btn.addEventListener('click', () => {
        const name = btn.dataset.name;
        const dir = Number(btn.dataset.dir);
        const existing = (sheet.skills || []).find(s => lc(s.name) === lc(name));
        const cur = draft.skills[name] || { name, isNew: !existing, delta: 0 };
        cur.delta += dir;
        if (cur.delta <= 0 && cur.isNew) delete draft.skills[name];
        else if (cur.delta === 0) delete draft.skills[name];
        else draft.skills[name] = cur;
        render();
      });
    });

    overlay.querySelector('[data-act="add-skill"]')?.addEventListener('click', () => {
      const sel = overlay.querySelector('[data-role="learn-skill-sel"]');
      const name = sel?.value;
      if (!name) return;
      draft.skills[name] = { name, isNew: true, delta: 1 };
      render();
    });

    overlay.querySelectorAll('[data-act="add-pick"]').forEach(btn => {
      btn.addEventListener('click', () => {
        const kind = btn.dataset.kind;
        const name = btn.dataset.name;
        if (!draft[kind].includes(name)) draft[kind].push(name);
        render();
      });
    });

    overlay.querySelectorAll('[data-act="rm-pick"]').forEach(btn => {
      btn.addEventListener('click', () => {
        const kind = btn.dataset.kind;
        const name = btn.dataset.name;
        draft[kind] = draft[kind].filter(n => n !== name);
        render();
      });
    });

    overlay.querySelectorAll('[data-role="search-lib"]').forEach(inp => {
      inp.addEventListener('input', () => {
        searchFilter[inp.dataset.kind] = inp.value;
        render();
      });
    });

    overlay.querySelectorAll('[data-act="create-new"]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const kind = btn.dataset.kind;
        const created = await openSheetCreator(kind);
        if (created?.name) {
          if (kind === 'skills') {
            draft.skills[created.name] = { name: created.name, isNew: true, delta: 1 };
          } else if (kind === 'traits' || kind === 'abilities') {
            if (!draft[kind].includes(created.name)) draft[kind].push(created.name);
          }
        }
        render();
      });
    });

    overlay.querySelector('[data-act="confirm"]')?.addEventListener('click', () => {
      const latestCtx = buildSheetContext(charKey);
      const commit = buildCommitPayload(st, draft, r, latestCtx);
      if (!commit.ok) {
        globalThis.toastr?.warning?.(commit.errors[0] || 'Invalid advancement.', 'Progression');
        return;
      }

      debugLog('advance:commit-attempt', { charKey, patch: commit.patch, nextState: commit.nextState });
      if (Object.keys(commit.patch).length > 0) {
        const res = applySheetChanges(charKey, commit.patch);
        debugLog('advance:sheet-result', res);
        if (!res.ok) {
          globalThis.toastr?.error?.(res.error || 'Failed to update Character Sheet.', 'Progression');
          return;
        }
      }

      const npcApi = globalThis.window?.NPCBook;
      const scope = charKey === 'user' ? 'user' : 'instance';
      npcApi?.setExtData?.(charKey, EXT_ID, commit.nextState, { scope });

      refreshSceneBadges();
      closeAdvanceModal();
      // a respec (rules.respecs): the character is back at its first level, every spec gone
      if (commit.respec) globalThis.toastr?.warning?.(`${charName} took ${commit.respec}: back to level 1, every spec gone. Level up again.`, 'Progression');
      else globalThis.toastr?.success?.(`${charName} advanced!`, 'Progression');
      if (typeof onCommitted === 'function') onCommitted();
    });
  }

  function bindWindowControls() {
    overlay.querySelectorAll('[data-act="close"]').forEach(el => el.addEventListener('click', closeAdvanceModal));
    overlay.querySelectorAll('[data-act="win-min"]').forEach(el => el.addEventListener('click', (e) => {
      e.stopPropagation();
      win = 'min';
      render();
    }));
    overlay.querySelectorAll('[data-act="win-max"]').forEach(el => el.addEventListener('click', (e) => {
      e.stopPropagation();
      win = 'max';
      render();
    }));
    overlay.querySelectorAll('[data-act="win-normal"]').forEach(el => el.addEventListener('click', (e) => {
      e.stopPropagation();
      win = 'normal';
      render();
    }));
    overlay.querySelector('.npcb-prog-mhead')?.addEventListener('dblclick', (e) => {
      if (e.target.closest('button')) return;
      win = win === 'max' ? 'normal' : 'max';
      render();
    });
  }

  render();
}
