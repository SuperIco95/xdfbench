let L = {}, curLang = localStorage.getItem('lang') || 'en', availLangs = [];
const tr = (k, vars) => {
  let s = L[k] ?? k;
  if (vars) for (const [a, b] of Object.entries(vars)) s = s.replaceAll('{' + a + '}', b);
  return s;
};
function updateChangesBtn() {
  const chgTables = S.tables.filter(t => t.changed).length;
  $('changes_btn').textContent = chgTables ? `${tr('changes_btn')} (${chgTables})` : tr('changes_btn');
}
function applyI18n() {
  document.querySelectorAll('[data-i18n]').forEach(e => { e.textContent = tr(e.dataset.i18n); });
  document.querySelectorAll('[data-i18n-placeholder]').forEach(e => { e.placeholder = tr(e.dataset.i18nPlaceholder); });
  document.querySelectorAll('[data-i18n-title]').forEach(e => { e.title = tr(e.dataset.i18nTitle); });
  $('xf').onchange(); $('bf').onchange(); $('xf2').onchange(); $('bf2').onchange();
  if (typeof syncLogUI === 'function') syncLogUI(logFileRef);
  who(); showCars(); updateChangesBtn(); renderChatsSelect(); renderDocsSummary();
  if (typeof renderCtxBar === 'function') renderCtxBar();
}
async function loadLang(code) {
  L = await api('lang/' + encodeURIComponent(code));
  curLang = code;
  try { localStorage.setItem('lang', code); } catch {}
  applyI18n();
}
async function initI18n() {
  try {
    availLangs = await api('langs');
    $('lang_sel').replaceChildren(...availLangs.map(l => {
      const o = el('option', l.name); o.value = l.code; return o;
    }));
    const target = availLangs.some(l => l.code === curLang) ? curLang : (availLangs.find(l => l.code === 'en')?.code || availLangs[0]?.code || 'en');
    if (availLangs.length) {
      $('lang_sel').value = target;
      await loadLang(target);
    }
  } catch (e) { console.error(e); }
}
