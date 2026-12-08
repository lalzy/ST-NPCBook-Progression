// Floating rules-driven Advancement Popup Modal with Minimize / Maximize / Restore / Close window controls,
// categorized Skill Picker modal, and the Level 10 Apex Two-Act Rite.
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
  classifySkillCategory,
  isAscensionTrait,
  archetypeTitleOf,
  planLevel10Reachability,
} from '../engine/apex.js';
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
  let apexAct = 1; // Level 10 Two-Act Rite: 1 = Final Refinements (Attrs/Skills), 2 = Claim Defining Trait
  let skillPickerOpen = false;
  let skillPickerTab = 'all';
  let skillPickerQuery = '';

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

  function renderSkillPickerOverlay(skillCat, learnable, catBudget, catUsed) {
    if (!skillPickerOpen || !skillCat) return '';
    const remBudget = (catBudget !== null && catBudget !== undefined) ? Math.max(0, catBudget - catUsed) : Infinity;
    const atCap = remBudget <= 0;
    const hasMagic = learnable.some(sk => classifySkillCategory(sk) === 'magic');
    const tabs = [
      { id: 'all', label: 'All', count: learnable.length },
      { id: 'combat', label: 'Combat', count: learnable.filter(sk => classifySkillCategory(sk) === 'combat').length },
      { id: 'skills', label: 'Skills', count: learnable.filter(sk => classifySkillCategory(sk) === 'skills').length },
      ...(hasMagic ? [{ id: 'magic', label: 'Magic', count: learnable.filter(sk => classifySkillCategory(sk) === 'magic').length }] : []),
    ];
    if (!tabs.some(t => t.id === skillPickerTab)) skillPickerTab = 'all';

    const q = lc(skillPickerQuery);
    const filtered = learnable
      .filter(sk => skillPickerTab === 'all' || classifySkillCategory(sk) === skillPickerTab)
      .filter(sk => !q || lc(sk.name).includes(q) || lc(sk.effect).includes(q) || lc(sk.attr).includes(q))
      .sort((a, b) => String(a.name).localeCompare(String(b.name)));

    const rows = filtered.map(sk => {
      const cat = classifySkillCategory(sk);
      const color = /^#[0-9a-f]{6}$/i.test(String(sk.color || '').trim()) ? sk.color.trim() : '';
      const borderStyle = color ? ` style="border-color:${color};box-shadow:0 0 6px ${color}33"` : '';
      return `
        <div class="npcb-prog-skpick-card"${borderStyle}>
          <div class="npcb-prog-skpick-info">
            <div class="npcb-prog-skpick-head">
              <b>${esc(sk.name)}</b>
              ${sk.attr ? `<span class="npcb-prog-skpick-attr">${esc(sk.attr)}</span>` : ''}
              <span class="npcb-prog-skpick-cat">${esc(cat)}</span>
            </div>
            ${sk.effect ? `<div class="npcb-prog-desc">${esc(sk.effect)}</div>` : ''}
          </div>
          <button type="button" class="menu_button" data-act="pick-new-skill" data-name="${esc(sk.name)}" ${atCap ? 'disabled' : ''}>
            <i class="fa-solid fa-plus"></i> Learn
          </button>
        </div>
      `;
    }).join('');

    return `
      <div class="npcb-prog-submodal-backdrop" data-act="close-skill-picker-bg">
        <div class="npcb-prog-submodal" role="dialog" aria-label="Learn New Skill">
          <div class="npcb-prog-submodal-head">
            <div>
              <h4><i class="fa-solid fa-book-open"></i> Learn New Skill</h4>
              <small class="npcb-prog-dim">${Number.isFinite(remBudget) ? `${remBudget} skill point${remBudget === 1 ? '' : 's'} remaining` : 'Select skills to learn'}</small>
            </div>
            <button type="button" class="npcb-prog-winbtn" data-act="close-skill-picker" title="Close"><i class="fa-solid fa-xmark"></i></button>
          </div>
          <div class="npcb-prog-skpick-tabs">
            ${tabs.map(t => `
              <button type="button" class="npcb-prog-skpick-tab${skillPickerTab === t.id ? ' active' : ''}" data-act="skill-picker-tab" data-tab="${t.id}">
                ${esc(t.label)} <span class="npcb-prog-skpick-cnt">${t.count}</span>
              </button>
            `).join('')}
          </div>
          <div class="npcb-prog-addbar">
            <input type="text" class="text_pole" data-role="skill-picker-search" placeholder="Search skills..." value="${esc(skillPickerQuery)}">
            ${sheetPlaymode() ? '' : '<button type="button" class="menu_button" data-act="create-new" data-kind="skills">+ Create New</button>'}
          </div>
          <div class="npcb-prog-skpick-list">
            ${rows || '<div class="npcb-prog-dim">No eligible skills in this category.</div>'}
          </div>
          <div class="npcb-prog-submodal-foot">
            <button type="button" class="menu_button npcb-prog-confirm" data-act="close-skill-picker">Done</button>
          </div>
        </div>
      </div>
    `;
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
    const staged = draftPatch(draft, r, sCtx);
    const cats = evalRes.cats || activeCategories(st, r, computed);

    // Detect Level 10 Apex Two-Act Rite
    const lv10Cat = cats.find(c => c.kind === 'traits' && (c.id === 'level10Traits' || hasClause(c.entryRequires, 'Level == 10')));
    const isApex = r.trackLevel && evalRes.nextLevel === 10 && !!lv10Cat;

    const attrCat = cats.find(c => c.kind === 'attributes') || null;
    const skillCat = cats.find(c => c.kind === 'skills') || null;
    const attrBudget = attrCat ? (attrCat.sharedPool ? evalRes.sharedBudgets[attrCat.sharedPool] : evalRes.budgets[attrCat.id]) : 0;
    const attrUsed = attrCat ? (attrCat.sharedPool ? (evalRes.sharedPicksUsed[attrCat.sharedPool] || 0) : (evalRes.categoryPicks[attrCat.id] || 0)) : 0;
    const skillBudget = skillCat ? (skillCat.sharedPool ? evalRes.sharedBudgets[skillCat.sharedPool] : evalRes.budgets[skillCat.id]) : 0;
    const skillUsed = skillCat ? (skillCat.sharedPool ? (evalRes.sharedPicksUsed[skillCat.sharedPool] || 0) : (evalRes.categoryPicks[skillCat.id] || 0)) : 0;

    // Precompute learnable skills for both the skill panel and the Skill Picker modal
    const libSkills = getSheetLibrary('skills');
    const sheetSkills = sheet.skills || [];
    const allSkillNames = new Set([
      ...sheetSkills.map(s => s.name),
      ...Object.keys(draft.skills),
    ]);
    const learnableSkills = skillCat?.allowNew
      ? libSkills.filter(sk => !allSkillNames.has(sk.name) && canAcquireFromSheet(charKey, 'skills', sk, evalRes.vars, staged).allowed)
      : [];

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

    const renderStandardCategory = (cat) => {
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
        const showQuickSteps = !cat.useSheetSkillCosts && (Number(cat.levelStep) || 1) === 1 && cat.levelMax !== null && cat.levelMax !== undefined;
        const remSp = (catBudget !== null && catBudget !== undefined) ? Math.max(0, catBudget - catUsed) : Infinity;

        const existingRows = [...allSkillNames].map(name => {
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
          const mastered = cat.levelMax !== null && prev.next >= cat.levelMax;
          const add5 = showQuickSteps ? Math.min(5, remSp, Math.max(0, cat.levelMax - prev.next), Math.max(0, cat.maxPerAdvance - stEntry.delta)) : 0;
          return `
            <div class="npcb-prog-item${mastered ? ' npcb-prog-item-max' : ''}">
              <div class="npcb-prog-item-info">
                <b>${esc(name)} ${!existing ? '<span class="npcb-prog-tag">NEW</span>' : ''}${mastered ? ' <span class="npcb-prog-tag npcb-prog-tag-max">MAX</span>' : ''}</b>
                <small>${subNote}</small>
              </div>
              <div class="npcb-prog-stepper">
                ${showQuickSteps ? `<button type="button" class="menu_button npcb-prog-step-sm" data-cat="skill" data-name="${esc(name)}" data-dir="-5" ${disableSub ? 'disabled' : ''}>-5</button>` : ''}
                <button type="button" class="menu_button" data-cat="skill" data-name="${esc(name)}" data-dir="-1" ${disableSub ? 'disabled' : ''}>−</button>
                <span class="npcb-prog-val ${stEntry.delta > 0 ? 'npcb-prog-changed' : ''}">${prev.next}</span>
                <button type="button" class="menu_button" data-cat="skill" data-name="${esc(name)}" data-dir="1" ${atCap ? 'disabled' : ''}>+</button>
                ${showQuickSteps ? `<button type="button" class="menu_button npcb-prog-step-sm" data-cat="skill" data-name="${esc(name)}" data-dir="${add5}" ${atCap || add5 <= 0 ? 'disabled' : ''} title="Add 5 points">+5</button>` : ''}
              </div>
            </div>
          `;
        }).join('');

        const learnBar = cat.allowNew ? `
          <div class="npcb-prog-addbar">
            <button type="button" class="menu_button npcb-prog-open-skpick" data-act="open-skill-picker" ${catBudget !== null && catBudget !== undefined && catUsed >= catBudget ? 'disabled' : ''}>
              <i class="fa-solid fa-plus"></i> Learn New Skill <span class="npcb-prog-dim">(${learnableSkills.length} available)</span>
            </button>
            ${sheetPlaymode() ? '' : '<button type="button" class="menu_button" data-act="create-new" data-kind="skills">+ Create New</button>'}
          </div>
        ` : '';

        return `<section class="npcb-prog-panel"><h4>${esc(cat.label)} ${budgetTag}</h4>${existingRows}${learnBar}</section>`;
      }

      if (cat.kind === 'traits' || cat.kind === 'abilities') {
        const kind = cat.kind;
        const kindCats = cats.filter(c => c.kind === kind);
        if (kindCats[0] !== cat) return '';
        const selected = draft[kind] || [];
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

        const notPicked = lib.filter(entry =>
          !selected.some(n => lc(n) === lc(entry.name)) &&
          !(entry.requiresExtension && !(entry.requiresExtension === 'NPCBookShopsAndQuests' ? (window.NPCBookShopsAndQuests || window.NPCBookShops) : window[entry.requiresExtension])) &&
          !(kind === 'traits' && evalRes.nextLevel < 10 && /\bLevel\s*==\s*10\b/i.test(String(entry.requires ?? '')))
        );
        const kindsOk = kind === 'traits' ? kindCats.flatMap(c => (c.entryKinds?.length ? c.entryKinds : ['positive', 'negative'])) : null;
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
    };

    // --- Level 10 Apex Act II Coronation Gallery ---
    const renderApexAct2 = () => {
      const libTraits = getSheetLibrary('traits');
      const kindsOk = lv10Cat.entryKinds?.length ? lv10Cat.entryKinds : ['positive'];
      const selected = draft.traits || [];
      const crownedName = selected[0] || '';

      const allLv10 = libTraits.filter(entry =>
        !(entry.requiresExtension && !(entry.requiresExtension === 'NPCBookShopsAndQuests' ? (window.NPCBookShopsAndQuests || window.NPCBookShops) : window[entry.requiresExtension])) &&
        kindsOk.includes(traitKindOf(entry)) &&
        hasClause(entry.requires, lv10Cat.entryRequires || 'Level == 10')
      );

      const unlocked = [];
      const reachable = [];

      const canAcquireAdapter = (kind, entry, vars, patch) => canAcquireFromSheet(charKey, kind, entry, vars, patch);

      for (const entry of allLv10) {
        const isCrowned = lc(crownedName) === lc(entry.name);
        const nowOk = isCrowned || canAcquireFromSheet(charKey, 'traits', entry, evalRes.vars, staged).allowed;
        if (nowOk) {
          unlocked.push(entry);
        } else {
          // Only show if reachable by changing Attributes/Skills within our Level 10 budget!
          const plan = planLevel10Reachability(entry, {
            sheet,
            computed,
            sheetRules,
            rules: r,
            sCtx,
            evalVars: evalRes.vars,
            currentDraft: draft,
            attrCat,
            skillCat,
            attrBudget,
            skillBudget,
            libSkills,
            canAcquire: canAcquireAdapter,
          });
          if (plan) reachable.push({ entry, plan });
        }
      }

      // If any other Lv10 trait is unlocked, keep "What a horrid mess" at the bottom
      unlocked.sort((a, b) => {
        const aMess = lc(a.name) === 'what a horrid mess' ? 1 : 0;
        const bMess = lc(b.name) === 'what a horrid mess' ? 1 : 0;
        return (aMess - bMess) || String(a.name).localeCompare(String(b.name));
      });
      reachable.sort((a, b) => String(a.entry.name).localeCompare(String(b.entry.name)));

      // Store plans on a local map for Quick-Fit click handler
      overlay._apexPlans = new Map(reachable.map(({ entry, plan }) => [entry.name, plan]));

      const stagedAttrsSummary = (sheetRules.attributes || [])
        .map(a => `<span>${esc(a.label || a.key)} <b>${(Number(sheet.attrs?.[a.key]) || 0) + (Number(draft.attrs[a.key]) || 0)}</b></span>`)
        .join(' · ');

      // Resolve a used respec trait (e.g. What a horrid mess -> Are you... Serious?) for display
      const resolveRespecEntry = (entry) => {
        const rs = (r.respecs || []).find(x => lc(x.trait) === lc(entry?.name));
        if (!rs) return { shown: entry, isRespecFirst: false, isRespecAgain: false };
        const used = (st.respecsUsed || []).some(n => lc(n) === lc(rs.trait));
        if (used && rs.again) {
          const againLib = libTraits.find(t => lc(t.name) === lc(rs.again));
          return {
            shown: againLib ? { ...againLib, requires: entry.requires } : { ...entry, name: rs.again },
            isRespecFirst: false,
            isRespecAgain: true,
          };
        }
        return { shown: entry, isRespecFirst: !used, isRespecAgain: false };
      };

      const cardHtml = (entry, plan = null) => {
        const isCrowned = lc(crownedName) === lc(entry.name);
        const isAsc = isAscensionTrait(entry);
        const { shown, isRespecFirst, isRespecAgain } = resolveRespecEntry(entry);
        const archTitle = (isAsc || isRespecFirst || isRespecAgain) ? null : archetypeTitleOf(shown);
        const displayTitle = archTitle || shown.name;
        const showTraitSub = archTitle && lc(archTitle) !== lc(shown.name);
        const cls = [
          'npcb-apex-card',
          isAsc ? 'npcb-apex-asc' : 'npcb-apex-def',
          isCrowned ? 'npcb-apex-crowned' : '',
          plan ? 'npcb-apex-reach' : '',
        ].filter(Boolean).join(' ');

        const badge = isAsc
          ? '<span class="npcb-apex-pill npcb-apex-pill-asc">Ascension Key</span>'
          : isRespecFirst
            ? '<span class="npcb-apex-pill npcb-apex-pill-asc">One-Time Respec</span>'
            : isRespecAgain
              ? '<span class="npcb-apex-pill npcb-apex-pill-def">Fallback</span>'
              : '<span class="npcb-apex-pill npcb-apex-pill-def">Archetype</span>';

        const statusBadge = isCrowned
          ? '<span class="npcb-apex-status-crowned"><i class="fa-solid fa-crown"></i> Crowned</span>'
          : plan
            ? `<span class="npcb-apex-status-gap">Needs ${esc(plan.missingLabels.join(' · '))}</span>`
            : '<span class="npcb-apex-status-ok">● Unlocked</span>';

        const actionBtn = plan
          ? `<button type="button" class="menu_button npcb-apex-fit-btn" data-act="apex-quickfit" data-name="${esc(entry.name)}">
               <i class="fa-solid fa-bolt"></i> ${plan.isRealloc ? 'Refit Stats' : 'Quick-Fit'}
             </button>`
          : `<button type="button" class="menu_button ${isCrowned ? 'npcb-prog-confirm' : 'npcb-apex-crown-btn'}" data-act="apex-crown" data-name="${esc(entry.name)}">
               ${isCrowned ? '<i class="fa-solid fa-crown"></i> Crowned' : (isAsc ? 'Claim Key' : isRespecFirst ? 'Respec to Lv1' : isRespecAgain ? 'Claim' : 'Claim Archetype')}
             </button>`;

        return `
          <article class="${cls}">
            <div class="npcb-apex-card-top">
              <div class="npcb-apex-card-title">
                <div class="npcb-apex-pills">${badge} ${statusBadge}</div>
                <h5>${esc(displayTitle)}</h5>
                ${showTraitSub ? `<small class="npcb-prog-dim">Trait: ${esc(shown.name)}</small>` : ''}
              </div>
              ${actionBtn}
            </div>
            ${String(shown.lore || '').trim() ? `<div class="npcb-apex-lore">"${esc(shown.lore)}"</div>` : ''}
            ${String(shown.description || shown.effect || '').trim() ? `<div class="npcb-apex-desc">${esc(shown.description || shown.effect)}</div>` : ''}
            ${String(entry.requires || '').trim() ? `<div class="npcb-apex-req"><small class="npcb-prog-dim">Requires: ${esc(entry.requires)}</small></div>` : ''}
          </article>
        `;
      };

      // Bonus ability categories triggered by the crowned Lv10 trait (e.g., Archmage: 6 spells!)
      const bonusAbCats = cats.filter(c => c.kind === 'abilities');
      const bonusAbHtml = bonusAbCats.length ? `<div class="npcb-apex-bonus">${renderStandardCategory(bonusAbCats[0])}</div>` : '';

      return `
        <div class="npcb-apex-stage">
          <div class="npcb-apex-stagedbar">
            <div class="npcb-apex-stagedstats">
              <span class="npcb-prog-dim">Staged Peak:</span> ${stagedAttrsSummary}
            </div>
            <button type="button" class="menu_button" data-act="apex-act" data-act-num="1">
              <i class="fa-solid fa-arrow-left"></i> Adjust Attributes &amp; Skills
            </button>
          </div>

          <section class="npcb-apex-section">
            <div class="npcb-apex-sechead">
              <h4><i class="fa-solid fa-crown"></i> Available Now (${unlocked.length})</h4>
              <small class="npcb-prog-dim">Choose the Archetype that defines you at your peak (or an Ascension Key if eligible).</small>
            </div>
            <div class="npcb-apex-grid">
              ${unlocked.length
                ? unlocked.map(e => cardHtml(e, null)).join('')
                : '<div class="npcb-prog-dim">None unlocked with your current Attributes &amp; Skills — check the reachable traits below or adjust your stats in Act I.</div>'}
            </div>
          </section>

          ${reachable.length ? `
            <section class="npcb-apex-section npcb-apex-section-reach">
              <div class="npcb-apex-sechead">
                <h4><i class="fa-solid fa-bolt"></i> Unlockable by Adjusting Attributes &amp; Skills (${reachable.length})</h4>
                <small class="npcb-prog-dim">Reachable within your Level 10 budget. Click <b>Quick-Fit</b> to automatically allocate the required points.</small>
              </div>
              <div class="npcb-apex-grid">
                ${reachable.map(({ entry, plan }) => cardHtml(entry, plan)).join('')}
              </div>
            </section>
          ` : ''}

          ${bonusAbHtml}
        </div>
      `;
    };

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

    const errBanner = (!isApex || apexAct === 2) && evalRes.errors.length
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

    const levelBadge = isApex
      ? `<span class="npcb-prog-badge-lvl npcb-apex-badge-lvl">LEVEL ${levelOf(st, computed)} → 10 · MAX</span>`
      : (r.trackLevel ? `<span class="npcb-prog-badge-lvl">LEVEL ${levelOf(st, computed)} → ${evalRes.nextLevel}</span>` : '');

    const crownedName = (draft.traits || [])[0] || '';
    const crownedRs = (r.respecs || []).find(x => lc(x.trait) === lc(crownedName) && (st.respecsUsed || []).some(n => lc(n) === lc(x.trait)) && x.again);
    const crownedEffective = crownedRs ? crownedRs.again : crownedName;
    const crownedDisplay = crownedEffective ? (archetypeTitleOf(crownedEffective) || crownedEffective) : '';
    const act1Done = (!attrCat || attrUsed >= attrBudget) && (!skillCat || skillUsed >= skillBudget);

    const apexStepperHtml = isApex ? `
      <div class="npcb-apex-stepper">
        <button type="button" class="npcb-apex-step${apexAct === 1 ? ' active' : ''}" data-act="apex-act" data-act-num="1">
          <span class="npcb-apex-step-num">1</span>
          <span>Act I: Final Refinements</span>
          <small>${act1Done ? '✓' : `(${Math.max(0, (attrBudget || 0) - attrUsed)}A, ${Math.max(0, (skillBudget || 0) - skillUsed)}SP)`}</small>
        </button>
        <span class="npcb-prog-dim">→</span>
        <button type="button" class="npcb-apex-step${apexAct === 2 ? ' active' : ''}" data-act="apex-act" data-act-num="2">
          <span class="npcb-apex-step-num">2</span>
          <span>Act II: Claim Your Archetype</span>
          <small>${crownedDisplay ? `★ ${esc(crownedDisplay)}` : 'Choose 1'}</small>
        </button>
      </div>
    ` : '';

    let bodyContentHtml = '';
    if (isApex) {
      if (apexAct === 1) {
        const act1Cats = cats.filter(c => c.kind !== 'traits' && c.kind !== 'abilities');
        bodyContentHtml = `
          <div class="npcb-prog-grid">
            ${act1Cats.map(renderStandardCategory).join('')}
            ${autoCard}
          </div>
        `;
      } else {
        bodyContentHtml = renderApexAct2();
      }
    } else {
      bodyContentHtml = `
        <div class="npcb-prog-grid">
          ${cats.map(renderStandardCategory).join('')}
          ${autoCard}
        </div>
      `;
    }

    const footerPrimaryHtml = (isApex && apexAct === 1)
      ? `<button type="button" class="menu_button npcb-prog-confirm npcb-apex-next-btn" data-act="apex-act" data-act-num="2">
           Continue to Act II: Claim Archetype <i class="fa-solid fa-arrow-right"></i>
         </button>`
      : `<button type="button" class="menu_button npcb-prog-confirm" data-act="confirm" ${!evalRes.valid ? 'disabled' : ''}>
           ${isApex ? (crownedDisplay ? `★ Seal Level 10 as ${esc(crownedDisplay)}` : 'Choose an Archetype to Seal') : 'Confirm Advancement'}
         </button>`;

    const skillPickerHtml = renderSkillPickerOverlay(skillCat, learnableSkills, skillBudget, skillUsed);

    overlay.innerHTML = `
      <div class="npcb-prog-shell${isApex ? ' npcb-apex-shell' : ''}">
        <div class="npcb-prog-mhead${isApex ? ' npcb-apex-mhead' : ''}">
          <div class="npcb-prog-mtitle">
            <h3>${isApex ? `<i class="fa-solid fa-crown npcb-apex-ico"></i> ${esc(charName)} — Define Your Peak` : `${esc(r.modalTitle)} — ${esc(charName)}`}</h3>
            ${levelBadge}
          </div>
          <div class="npcb-prog-budget">${budgetParts.join(' &nbsp;|&nbsp; ') || 'Free Advancement'}</div>
          ${winControlsHtml()}
          ${apexStepperHtml}
        </div>

        <div class="npcb-prog-body">
          ${bodyContentHtml}
          ${errBanner}
          ${debugCard}
        </div>

        <div class="npcb-prog-mfoot">
          <button type="button" class="menu_button" data-act="reset">Reset</button>
          <button type="button" class="menu_button" data-act="close">Cancel</button>
          ${footerPrimaryHtml}
        </div>
        ${skillPickerHtml}
      </div>
    `;

    bindWindowControls();

    overlay.querySelector('[data-act="reset"]')?.addEventListener('click', () => {
      draft = createDraft();
      apexAct = 1;
      render();
    });

    overlay.querySelectorAll('[data-act="apex-act"]').forEach(btn => {
      btn.addEventListener('click', () => {
        apexAct = Number(btn.dataset.actNum) === 2 ? 2 : 1;
        render();
      });
    });

    overlay.querySelectorAll('[data-act="apex-crown"]').forEach(btn => {
      btn.addEventListener('click', () => {
        const name = btn.dataset.name;
        const already = (draft.traits || []).some(n => lc(n) === lc(name));
        draft.traits = already ? [] : [name];
        render();
      });
    });

    overlay.querySelectorAll('[data-act="apex-quickfit"]').forEach(btn => {
      btn.addEventListener('click', () => {
        const name = btn.dataset.name;
        const plan = overlay._apexPlans?.get(name);
        if (!plan?.fitDraft) return;
        draft = JSON.parse(JSON.stringify(plan.fitDraft));
        draft.traits = [name];
        render();
      });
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
        if (!dir) return;
        const existing = (sheet.skills || []).find(s => lc(s.name) === lc(name));
        const cur = draft.skills[name] || { name, isNew: !existing, delta: 0 };
        const remSp = (skillBudget !== null && skillBudget !== undefined) ? Math.max(0, skillBudget - skillUsed) : Infinity;
        let step = dir;
        if (step > 0) step = Math.min(step, remSp);
        if (step < 0) step = Math.max(step, -cur.delta);
        if (!step) return;
        cur.delta += step;
        if (cur.delta <= 0 && cur.isNew) delete draft.skills[name];
        else if (cur.delta === 0) delete draft.skills[name];
        else draft.skills[name] = cur;
        render();
      });
    });

    // Skill Picker Modal controls
    overlay.querySelector('[data-act="open-skill-picker"]')?.addEventListener('click', () => {
      skillPickerOpen = true;
      skillPickerTab = 'all';
      skillPickerQuery = '';
      render();
      overlay.querySelector('[data-role="skill-picker-search"]')?.focus();
    });

    overlay.querySelectorAll('[data-act="close-skill-picker"]').forEach(btn => {
      btn.addEventListener('click', () => {
        skillPickerOpen = false;
        render();
      });
    });

    overlay.querySelector('[data-act="close-skill-picker-bg"]')?.addEventListener('click', (e) => {
      if (e.target.dataset.act === 'close-skill-picker-bg') {
        skillPickerOpen = false;
        render();
      }
    });

    overlay.querySelectorAll('[data-act="skill-picker-tab"]').forEach(btn => {
      btn.addEventListener('click', () => {
        skillPickerTab = btn.dataset.tab || 'all';
        render();
      });
    });

    overlay.querySelector('[data-role="skill-picker-search"]')?.addEventListener('input', (e) => {
      skillPickerQuery = e.target.value;
      const pos = e.target.selectionStart;
      render();
      const inp = overlay.querySelector('[data-role="skill-picker-search"]');
      if (inp) { inp.focus(); inp.setSelectionRange(pos, pos); }
    });

    overlay.querySelectorAll('[data-act="pick-new-skill"]').forEach(btn => {
      btn.addEventListener('click', () => {
        const name = btn.dataset.name;
        if (!name) return;
        draft.skills[name] = { name, isNew: true, delta: 1 };
        render();
      });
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
        const pos = inp.selectionStart;
        const kind = inp.dataset.kind;
        render();
        const nextInp = overlay.querySelector(`[data-role="search-lib"][data-kind="${kind}"]`);
        if (nextInp) { nextInp.focus(); nextInp.setSelectionRange(pos, pos); }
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
      if (commit.respec) globalThis.toastr?.warning?.(`${charName} took ${commit.respec}: reverted to Level 1 (keeping Level 1 creation & EXP). Level up 2–10 again!`, 'Progression');
      else if (isApex && crownedDisplay) globalThis.toastr?.success?.(`${charName} reached Level 10 — ${crownedDisplay}!`, 'Apex Reached');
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
