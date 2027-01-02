// AI Settings
const URLS = { lm: 'http://127.0.0.1:1234/v1', openai: 'https://api.openai.com/v1', anthropic: 'https://api.anthropic.com/v1', openrouter: 'https://openrouter.ai/api/v1', custom: '' };
let store = { prov: 'lm', all: {} };
try { store = JSON.parse(localStorage.getItem('ai')) || store; } catch {}
let draft;

const SETTINGS_TABS = ['general', 'ai', 'prompt', 'reports', 'system'];
function setSettingsTab(tab) {
  const next = SETTINGS_TABS.includes(tab) ? tab : 'general';
  for (const btn of document.querySelectorAll('[data-set-tab]')) {
    const on = btn.dataset.setTab === next;
    btn.classList.toggle('active', on);
    btn.setAttribute('aria-selected', on ? 'true' : 'false');
  }
  for (const panel of document.querySelectorAll('[data-set-panel]')) {
    panel.hidden = panel.dataset.setPanel !== next;
  }
  try { localStorage.setItem('settingsTab', next); } catch {}
}
for (const btn of document.querySelectorAll('[data-set-tab]')) {
  btn.onclick = () => setSettingsTab(btn.dataset.setTab);
}

function updateCtxModeHint() {
  $('ctx_mode_hint').textContent = $('ctx_mode').value === 'lite' ? tr('ai_ctx_lite_hint') : tr('ai_ctx_full_hint');
}

function setStatus(text, kind) {
  const st = $('status');
  st.textContent = text;
  st.classList.remove('ok', 'err');
  if (kind) st.classList.add(kind);
}

function fill() {
  const c = draft.all[draft.prov] || {};
  $('url').value = c.url ?? URLS[draft.prov];
  $('model').value = c.model || '';
  $('key').value = c.key || '';
  $('keep').checked = !!c.keep;
  $('temp').value = c.temperature ?? '0.2';
  $('ctx_mode').value = c.context_mode === 'lite' ? 'lite' : 'full';
  updateCtxModeHint();
  $('keyrow').hidden = draft.prov === 'lm';
  setStatus('');
  $('model_sel').hidden = true;
  $('model_sel').replaceChildren();
}
const read = () => ({
  provider: draft.prov,
  url: $('url').value.trim(),
  model: $('model').value.trim(),
  key: draft.prov === 'lm' ? '' : $('key').value.trim(),
  keep: $('keep').checked,
  temperature: $('temp').value,
  context_mode: $('ctx_mode').value === 'lite' ? 'lite' : 'full'
});
const cfg = () => ({ provider: store.prov, ...(store.all[store.prov] || { url: URLS[store.prov], model: '', temperature: '0.2' }) });
const who = () => $('who').textContent = cfg().model
  ? tr('ai_status', { model: cfg().model, mode: store.prov === 'lm' ? tr('ai_local') : tr('ai_cloud') })
  : tr('ai_not_configured');

let defaultPrompt = '';
$('gear').onclick = () => openSettings();
async function openSettings(tab) {
  draft = structuredClone(store);
  $('prov').value = draft.prov;
  $('lang_sel').value = curLang;
  $('theme_sel').value = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
  $('report_enabled').checked = !!reportCfg.enabled;
  $('warn_bar').checked = !!showWarnBar;
  const navBlock = $('nav_items_block');
  const navToggle = $('nav_items_toggle');
  if (navBlock && navToggle) {
    navBlock.classList.remove('open');
    navToggle.setAttribute('aria-expanded', 'false');
    navToggle.onclick = () => {
      const open = navBlock.classList.toggle('open');
      navToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    };
  }
  const updateNavCount = () => {
    const cnt = $('nav_items_count');
    if (!cnt) return;
    const on = NAV_ITEMS.filter(k => {
      const chk = $('nav_' + k);
      return chk ? chk.checked : navOn(k);
    }).length;
    cnt.textContent = `${on}/${NAV_ITEMS.length}`;
  };
  const navGrid = $('nav_items_grid');
  if (navGrid) {
    navGrid.replaceChildren(...NAV_ITEMS.map(k => {
      const lbl = el('label', undefined, 'set-tool-chip');
      const chk = el('input');
      chk.type = 'checkbox';
      chk.id = 'nav_' + k;
      chk.checked = navOn(k);
      chk.onchange = updateNavCount;
      lbl.append(chk, el('span', tr('nav_item_' + k)));
      return lbl;
    }));
  }
  updateNavCount();
  $('axis_arrows').checked = !!showAxisArrows;
  $('table_meta').checked = !!showTableMeta;
  const toolsBlock = $('toolbar_tools_block');
  const toolsToggle = $('toolbar_tools_toggle');
  if (toolsBlock && toolsToggle) {
    toolsBlock.classList.remove('open');
    toolsToggle.setAttribute('aria-expanded', 'false');
    toolsToggle.onclick = () => {
      const open = toolsBlock.classList.toggle('open');
      toolsToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    };
  }
  const updateToolsCount = () => {
    const cnt = $('toolbar_tools_count');
    if (!cnt) return;
    const on = TOOLBAR_TOOLS.filter(k => {
      const chk = $('tb_' + k);
      return chk ? chk.checked : toolOn(k);
    }).length;
    cnt.textContent = `${on}/${TOOLBAR_TOOLS.length}`;
  };
  const toolsGrid = $('toolbar_tools_grid');
  if (toolsGrid) {
    toolsGrid.replaceChildren(...TOOLBAR_TOOLS.map(k => {
      const lbl = el('label', undefined, 'set-tool-chip');
      const chk = el('input');
      chk.type = 'checkbox';
      chk.id = 'tb_' + k;
      chk.checked = toolOn(k);
      chk.onchange = updateToolsCount;
      lbl.append(chk, el('span', tr('tb_tool_' + k)));
      return lbl;
    }));
  }
  updateToolsCount();
  $('report_ext').value = ['txt', 'md', 'csv'].includes(cleanExt(reportCfg.ext)) ? cleanExt(reportCfg.ext) : 'txt';
  let savedTab = 'general';
  try { savedTab = localStorage.getItem('settingsTab') || 'general'; } catch {}
  setSettingsTab(typeof tab === 'string' ? tab : savedTab);
  fill();
  $('dlg').showModal();
  try {
    const pr = await api('prompt');
    $('sys_prompt').value = pr.prompt || '';
    defaultPrompt = pr.default || '';
  } catch {}
}
$('prompt_reset').onclick = () => { if (defaultPrompt) $('sys_prompt').value = defaultPrompt; };
$('prov').onchange = () => { draft.all[draft.prov] = read(); draft.prov = $('prov').value; fill(); };
$('ctx_mode').onchange = updateCtxModeHint;
$('closeset').onclick = () => $('dlg').close();
$('closeset_x').onclick = () => $('dlg').close();
$('restart_srv').onclick = async () => {
  if (!confirm(tr('restart_srv_confirm'))) return;
  try {
    await api('restart', {});
  } catch (e) {
    toast(e.message || String(e), true);
    return;
  }
  $('dlg').close();
  toast(tr('restart_srv_toast'));
  const start = Date.now();
  setTimeout(async function poll() {
    if (Date.now() - start > 20000) return;
    try {
      const r = await fetch('/api/state', {cache: 'no-store'});
      if (r.ok) { location.reload(); return; }
    } catch (_) {}
    setTimeout(poll, 400);
  }, 600);
};
$('saveset').onclick = async () => {
  draft.all[draft.prov] = read();
  store = draft;
  const disk = structuredClone(store);
  for (const c of Object.values(disk.all)) if (!c.keep) delete c.key;
  try { localStorage.setItem('ai', JSON.stringify(disk)); } catch {}
  reportCfg = { enabled: $('report_enabled').checked, ext: cleanExt($('report_ext').value) };
  try { localStorage.setItem('reportcfg', JSON.stringify(reportCfg)); } catch {}
  const pickedTheme = $('theme_sel').value === 'light' ? 'light' : 'dark';
  const prevTheme = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
  if (pickedTheme !== prevTheme) applyTheme(pickedTheme);
  showWarnBar = $('warn_bar').checked;
  try { localStorage.setItem('warnbar', showWarnBar ? '1' : '0'); } catch {}
  if (typeof applyWarnBar === 'function') applyWarnBar();
  for (const k of NAV_ITEMS) {
    const chk = $('nav_' + k);
    if (chk) navCfg[k] = chk.checked;
  }
  try { localStorage.setItem('navcfg', JSON.stringify(navCfg)); } catch {}
  if (typeof applyNavBar === 'function') applyNavBar();
  showAxisArrows = $('axis_arrows').checked;
  try { localStorage.setItem('axisarrows', showAxisArrows ? '1' : '0'); } catch {}
  showTableMeta = $('table_meta').checked;
  try { localStorage.setItem('tablemeta', showTableMeta ? '1' : '0'); } catch {}
  for (const k of TOOLBAR_TOOLS) {
    const chk = $('tb_' + k);
    if (chk) toolbarCfg[k] = chk.checked;
  }
  try { localStorage.setItem('toolbarcfg', JSON.stringify(toolbarCfg)); } catch {}
  if (T) open_(T.id);
  try { await api('prompt', { prompt: $('sys_prompt').value }); } catch {}
  const pickedLang = $('lang_sel').value;
  if (pickedLang && pickedLang !== curLang) {
    await loadLang(pickedLang);
    await refresh();
  } else {
    who();
  }
  if (typeof refreshCtxEstimate === 'function') refreshCtxEstimate();
  $('dlg').close();
  toast(tr('settings_saved_toast'));
};
$('model_sel').onchange = () => {
  if ($('model_sel').value) $('model').value = $('model_sel').value;
};
$('test').onclick = async () => {
  setStatus(tr('testing_status'));
  try {
    const r = await fetch('/api/models', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-App': '1' },
      body: JSON.stringify({ config: read() })
    });
    const j = await r.json();
    if (!r.ok) throw Error(j.detail);
    const ms = $('model_sel');
    ms.replaceChildren(
      ...[{ v: '', l: tr('ai_model_pick_opt') }, ...j.map(m => ({ v: m, l: m }))].map(x => {
        const o = el('option', x.l); o.value = x.v; return o;
      })
    );
    ms.hidden = !j.length;
    if (!$('model').value && j.length) $('model').value = j[0];
    if (j.includes($('model').value)) ms.value = $('model').value;
    else ms.value = '';
    setStatus(tr('test_ok_status', { count: j.length }), 'ok');
  } catch (e) {
    setStatus(e.message, 'err');
  }
};
who();
