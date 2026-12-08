// Extensions -> NPC Book - Progression settings panel (Enabled, Debug toggle, Injection drawer). The ruleset templates are in
// Progression's section of NPC Book's TTRPG Rules drawer (NPCBook.ttrpgRules, NPC Book API 27).
import { MACRO_INSTR, TITLE, VERSION } from '../core/constants.js';
import { settings, saveSettings } from '../core/context.js';
import { buildDebugSnapshot, clearDebugLogs } from '../core/debug.js';
import { BUILT_INS, templateStore, applyActiveRules } from '../core/settings.js';
import { BLANK_TEMPLATE, validateRules } from '../rules/ruleset.js';
import { buildProgressionInstructions } from '../prompt/instructions.js';
import { updateAutoInjection } from '../prompt/injection.js';
import { installProgressionPmEntry, renderPmStatus } from '../prompt/promptManager.js';
import { refreshSceneBadges } from './sceneBadge.js';

const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

export function mountSettingsPanel() {
  const $ = globalThis.jQuery;
  if (!$) return;
  const host = $('#extensions_settings2').length ? $('#extensions_settings2') : $('#extensions_settings');
  if (!host.length || $('#npcb_prog_settings').length) return;

  host.append(`
    <div id="npcb_prog_settings" class="npcb-prog-settings">
      <div class="inline-drawer">
        <div class="inline-drawer-toggle inline-drawer-header">
          <b><i class="fa-solid fa-arrow-up-right-dots"></i> ${esc(TITLE)} <small class="npcb-prog-dim">v${esc(VERSION)}</small></b>
          <div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
        </div>
        <div class="inline-drawer-content">
          <div class="npcb-prog-row">
            <label class="checkbox_label">
              <input type="checkbox" id="npcb_prog_enabled"> Enabled
            </label>
            <label class="checkbox_label">
              <input type="checkbox" id="npcb_prog_debug"> Debug tools
            </label>
          </div>

          <div id="npcb_prog_debug_box" class="npcb-prog-debug-panel" style="display:none">
            <div class="npcb-prog-row">
              <b>Debug Snapshot (v${esc(VERSION)})</b>
              <span style="flex:1"></span>
              <button type="button" class="menu_button" id="npcb_prog_dbg_refresh">Refresh</button>
              <button type="button" class="menu_button" id="npcb_prog_dbg_copy">Copy JSON</button>
              <button type="button" class="menu_button" id="npcb_prog_dbg_clear">Clear log</button>
            </div>
            <pre id="npcb_prog_dbg_pre" class="npcb-prog-dbg-pre"></pre>
          </div>

          <div class="inline-drawer npcb-prog-sec">
            <div class="inline-drawer-toggle inline-drawer-header">
              <span><i class="fa-solid fa-syringe fa-fw"></i> Injection (<code>{{${MACRO_INSTR}}}</code>)</span>
              <div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
            </div>
            <div class="inline-drawer-content">
              <div class="npcb-prog-field">
                <span>Mode</span>
                <select id="npcb_prog_inject_mode" class="text_pole">
                  <option value="pm">Prompt Manager entry / macro</option>
                  <option value="auto">Auto inject at depth</option>
                </select>
              </div>
              <div id="npcb_prog_pm_opts">
                <div class="npcb-prog-row">
                  <div class="menu_button" id="npcb_prog_install_pm"><i class="fa-solid fa-plus"></i> Add entry to Prompt Manager</div>
                  <div class="menu_button" id="npcb_prog_preview"><i class="fa-solid fa-eye"></i> Preview prompt</div>
                </div>
                <div id="npcb_prog_pm_status" class="npcb-prog-small"></div>
              </div>
              <div id="npcb_prog_auto_opts" style="display:none">
                <div class="npcb-prog-row">
                  <label>Position
                    <select id="npcb_prog_pos" class="text_pole">
                      <option value="1">In chat @ depth</option>
                      <option value="0">After main prompt</option>
                      <option value="2">Before main prompt</option>
                    </select>
                  </label>
                  <label>Depth<input id="npcb_prog_depth" type="number" min="0" max="10000" class="text_pole"></label>
                  <label>Role
                    <select id="npcb_prog_role" class="text_pole">
                      <option value="0">System</option>
                      <option value="1">User</option>
                      <option value="2">Assistant</option>
                    </select>
                  </label>
                </div>
              </div>
            </div>
          </div>

          <small>Ruleset templates: Extensions → <b>TTRPG Rules</b> → Progression.</small>
        </div>
      </div>
    </div>
  `);

  const s = settings();

  function renderDebugBox() {
    const on = Boolean(s.debug);
    $('#npcb_prog_debug').prop('checked', on);
    $('#npcb_prog_debug_box').toggle(on);
    if (on) {
      $('#npcb_prog_dbg_pre').text(JSON.stringify(buildDebugSnapshot(), null, 2));
    }
  }

  $('#npcb_prog_enabled').prop('checked', Boolean(s.enabled)).on('change', function () {
    s.enabled = this.checked;
    saveSettings();
    updateAutoInjection();
    refreshSceneBadges();
    renderDebugBox();
    document.dispatchEvent(new CustomEvent('npcb-prog:rules-changed'));
    document.dispatchEvent(new CustomEvent('npcb-prog:enabled-changed', { detail: { enabled: s.enabled } }));
  });

  $('#npcb_prog_debug').on('change', function () {
    s.debug = this.checked;
    saveSettings();
    renderDebugBox();
    document.dispatchEvent(new CustomEvent('npcb-prog:debug-changed', { detail: { debug: s.debug } }));
  });

  $('#npcb_prog_dbg_refresh').on('click', () => renderDebugBox());
  $('#npcb_prog_dbg_clear').on('click', () => { clearDebugLogs(); renderDebugBox(); });
  $('#npcb_prog_dbg_copy').on('click', async () => {
    try {
      await navigator.clipboard?.writeText(JSON.stringify(buildDebugSnapshot(), null, 2));
      globalThis.toastr?.success?.('Debug snapshot copied to clipboard.', TITLE);
    } catch { /* ignore */ }
  });

  function syncInjectMode() {
    const mode = s.injectMode || 'pm';
    $('#npcb_prog_inject_mode').val(mode);
    $('#npcb_prog_pm_opts').toggle(mode === 'pm');
    $('#npcb_prog_auto_opts').toggle(mode === 'auto');
    renderPmStatus();
  }

  $('#npcb_prog_inject_mode').on('change', function () {
    s.injectMode = this.value;
    saveSettings();
    syncInjectMode();
    updateAutoInjection();
    renderDebugBox();
  });

  $('#npcb_prog_pos').val(String(s.instrPosition)).on('change', function () {
    s.instrPosition = Number(this.value);
    saveSettings();
    updateAutoInjection();
  });

  $('#npcb_prog_depth').val(String(s.instrDepth)).on('change', function () {
    s.instrDepth = Number(this.value);
    saveSettings();
    updateAutoInjection();
  });

  $('#npcb_prog_role').val(String(s.instrRole)).on('change', function () {
    s.instrRole = Number(this.value);
    saveSettings();
    updateAutoInjection();
  });

  $('#npcb_prog_install_pm').on('click', () => installProgressionPmEntry());

  $('#npcb_prog_preview').on('click', () => {
    const text = buildProgressionInstructions() || '(Empty — enable the extension and ensure the active ruleset has promptInstructions.)';
    globalThis.toastr?.info?.(`<pre style="white-space:pre-wrap;max-height:50vh;overflow:auto">${esc(text)}</pre>`, `${TITLE} — Prompt Preview`, { timeOut: 15000 });
  });

  // the ruleset templates: Progression's section of NPC Book's TTRPG Rules drawer, once NPC Book is up
  const mountTemplates = (api) => api.ttrpgRules.mountTemplates({
    section: { id: 'progression', label: 'Progression', icon: 'fa-arrow-up-right-dots', order: 40 },
    title: 'Ruleset templates',
    prefix: 'npcb_prog',
    intro: 'How characters advance: resources (XP…), the advance condition and cost, and what each category costs. See RULES.md.',
    builtIns: BUILT_INS,
    newRules: () => structuredClone(BLANK_TEMPLATE),
    store: templateStore,
    save: saveSettings,
    validate: (rules) => validateRules(rules),
    apply: () => {
      applyActiveRules();
      updateAutoInjection();
      refreshSceneBadges();
      renderDebugBox();
      document.dispatchEvent(new CustomEvent('npcb-prog:rules-changed'));
      return '';
    },
    exportName: 'progression-rules',
  });
  if (window.NPCBook) mountTemplates(window.NPCBook);
  else document.addEventListener('npcbook:ready', (e) => mountTemplates(e.detail), { once: true });

  syncInjectMode();
  renderDebugBox();
}
