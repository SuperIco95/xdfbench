// AI Settings
const URLS = { lm: 'http://127.0.0.1:1234/v1', openai: 'https://api.openai.com/v1', anthropic: 'https://api.anthropic.com/v1', openrouter: 'https://openrouter.ai/api/v1', custom: '' };
let store = { prov: 'lm', all: {} };
try { store = JSON.parse(localStorage.getItem('ai')) || store; } catch {}
let draft;

function updateCtxModeHint() {
  $('ctx_mode_hint').textContent = $('ctx_mode').value === 'lite' ? tr('ai_ctx_lite_hint') : tr('ai_ctx_full_hint');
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
  $('status').textContent = '';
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
$('who').onclick = async e => {
  e.preventDefault();
  e.stopPropagation();
  await openSettings();
};
$('gear').onclick = openSettings;
async function openSettings() {
  draft = structuredClone(store);
  $('prov').value = draft.prov;
  $('lang_sel').value = curLang;
  $('report_enabled').checked = !!reportCfg.enabled;
  $('report_ext').value = ['txt', 'md', 'csv'].includes(cleanExt(reportCfg.ext)) ? cleanExt(reportCfg.ext) : 'txt';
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
  $('status').textContent = tr('testing_status');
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
    $('status').textContent = tr('test_ok_status', { count: j.length });
  } catch (e) {
    $('status').textContent = e.message;
  }
};
who();
