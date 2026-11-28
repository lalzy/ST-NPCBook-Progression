// Extensions -> NPC Book - Progression settings panel (Enabled, Debug toggle, Injection drawer, Ruleset Templates editor).
import { MACRO_INSTR, TITLE, VERSION } from '../core/constants.js';
import { settings, saveSettings } from '../core/context.js';
import { buildDebugSnapshot, clearDebugLogs } from '../core/debug.js';
import {
  listTemplates,
  getTemplateRaw,
  isBuiltinTemplate,
  activeTemplateId,
  selectTemplate,
  createCustomTemplate,
  saveCustomTemplate,
  renameCustomTemplate,
  deleteCustomTemplate,
} from '../core/settings.js';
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

          <div class="inline-drawer npcb-prog-sec">
            <div class="inline-drawer-toggle inline-drawer-header">
              <span><i class="fa-solid fa-sliders fa-fw"></i> Ruleset templates</span>
              <div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
            </div>
            <div class="inline-drawer-content">
              <div class="npcb-prog-row">
                <select id="npcb_prog_tpl_select" class="text_pole" style="flex:1"></select>
                <button type="button" class="menu_button" id="npcb_prog_tpl_new" title="New blank template"><i class="fa-solid fa-file"></i></button>
                <button type="button" class="menu_button" id="npcb_prog_tpl_dup" title="Duplicate template"><i class="fa-solid fa-copy"></i></button>
                <button type="button" class="menu_button" id="npcb_prog_tpl_ren" title="Rename template"><i class="fa-solid fa-pen"></i></button>
                <button type="button" class="menu_button" id="npcb_prog_tpl_del" title="Delete template"><i class="fa-solid fa-trash"></i></button>
              </div>
              <div id="npcb_prog_tpl_readonly" class="npcb-prog-warn npcb-prog-small" style="display:none">
                Built-in template (read-only). Click <b>Duplicate</b> to create an editable copy.
              </div>
              <textarea id="npcb_prog_rules_box" class="text_pole" rows="14" spellcheck="false"></textarea>
              <div id="npcb_prog_rules_errors" class="npcb-prog-err npcb-prog-small"></div>
              <div class="npcb-prog-row">
                <button type="button" class="menu_button" id="npcb_prog_tpl_import"><i class="fa-solid fa-file-import"></i> Import</button>
                <button type="button" class="menu_button" id="npcb_prog_tpl_export"><i class="fa-solid fa-file-export"></i> Export</button>
                <span style="flex:1"></span>
                <button type="button" class="menu_button" id="npcb_prog_tpl_revert">Revert</button>
                <button type="button" class="menu_button" id="npcb_prog_tpl_save">Save</button>
              </div>
              <input type="file" id="npcb_prog_tpl_file" accept=".json" style="display:none">
            </div>
          </div>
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

  function renderTemplateEditor() {
    const curId = activeTemplateId();
    const list = listTemplates();
    const sel = $('#npcb_prog_tpl_select');
    sel.html(list.map(t => `<option value="${esc(t.id)}" ${t.id === curId ? 'selected' : ''}>${esc(t.name)}${t.builtin ? ' (built-in)' : ''}</option>`).join(''));

    const builtin = isBuiltinTemplate(curId);
    const raw = getTemplateRaw(curId);
    $('#npcb_prog_tpl_readonly').toggle(builtin);
    $('#npcb_prog_tpl_ren, #npcb_prog_tpl_del, #npcb_prog_tpl_save').prop('disabled', builtin);
    $('#npcb_prog_rules_box').val(JSON.stringify(raw, null, 2)).prop('readonly', builtin);
    $('#npcb_prog_rules_errors').text('');
    renderDebugBox();
  }

  $('#npcb_prog_tpl_select').on('change', function () {
    selectTemplate(this.value);
    renderTemplateEditor();
    updateAutoInjection();
    refreshSceneBadges();
    document.dispatchEvent(new CustomEvent('npcb-prog:rules-changed'));
  });

  $('#npcb_prog_tpl_new').on('click', () => {
    const name = globalThis.prompt?.('New ruleset template name:', 'My Progression Rules');
    if (!name) return;
    createCustomTemplate(name, getTemplateRaw('blank'));
    renderTemplateEditor();
    updateAutoInjection();
    refreshSceneBadges();
    document.dispatchEvent(new CustomEvent('npcb-prog:rules-changed'));
  });

  $('#npcb_prog_tpl_dup').on('click', () => {
    const cur = getTemplateRaw(activeTemplateId());
    const name = globalThis.prompt?.('Duplicate template as:', `${cur.name} (Copy)`);
    if (!name) return;
    createCustomTemplate(name, cur);
    renderTemplateEditor();
    updateAutoInjection();
    refreshSceneBadges();
    document.dispatchEvent(new CustomEvent('npcb-prog:rules-changed'));
  });

  $('#npcb_prog_tpl_ren').on('click', () => {
    const curId = activeTemplateId();
    const cur = getTemplateRaw(curId);
    const name = globalThis.prompt?.('Rename template:', cur.name);
    if (!name) return;
    renameCustomTemplate(curId, name);
    renderTemplateEditor();
  });

  $('#npcb_prog_tpl_del').on('click', () => {
    const curId = activeTemplateId();
    if (isBuiltinTemplate(curId)) return;
    deleteCustomTemplate(curId);
    renderTemplateEditor();
    updateAutoInjection();
    refreshSceneBadges();
    document.dispatchEvent(new CustomEvent('npcb-prog:rules-changed'));
  });

  $('#npcb_prog_tpl_revert').on('click', () => renderTemplateEditor());

  $('#npcb_prog_tpl_save').on('click', () => {
    const curId = activeTemplateId();
    try {
      const parsed = JSON.parse($('#npcb_prog_rules_box').val());
      const res = saveCustomTemplate(curId, parsed);
      $('#npcb_prog_rules_errors').html(res.errors.map(e => `<div>• ${esc(e)}</div>`).join(''));
      if (res.ok) {
        updateAutoInjection();
        refreshSceneBadges();
        renderDebugBox();
        document.dispatchEvent(new CustomEvent('npcb-prog:rules-changed'));
        globalThis.toastr?.success?.('Ruleset saved.', TITLE);
      }
    } catch (e) {
      $('#npcb_prog_rules_errors').text(`JSON syntax error: ${e.message}`);
    }
  });

  $('#npcb_prog_tpl_export').on('click', () => {
    const cur = getTemplateRaw(activeTemplateId());
    const blob = new Blob([JSON.stringify(cur, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${cur.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });

  $('#npcb_prog_tpl_import').on('click', () => $('#npcb_prog_tpl_file').click());
  $('#npcb_prog_tpl_file').on('change', async function () {
    const file = this.files?.[0];
    this.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const name = parsed.name || file.name.replace(/\.json$/i, '');
      const res = createCustomTemplate(name, parsed);
      renderTemplateEditor();
      $('#npcb_prog_rules_errors').html(res.errors.map(e => `<div>• ${esc(e)}</div>`).join(''));
      updateAutoInjection();
      refreshSceneBadges();
      document.dispatchEvent(new CustomEvent('npcb-prog:rules-changed'));
      globalThis.toastr?.success?.(`Imported "${name}".`, TITLE);
    } catch (e) {
      globalThis.toastr?.error?.(`Import failed: ${e.message}`, TITLE);
    }
  });

  syncInjectMode();
  renderTemplateEditor();
}
