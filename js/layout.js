$('donate_btn').onclick = () => $('donatedlg').showModal();
$('donate_close').onclick = () => $('donatedlg').close();
$('hm_btn').classList.toggle('active-btn', heatmap);
$('hm_btn').onclick = () => {
  heatmap = !heatmap;
  try { localStorage.setItem('heatmap', heatmap ? '1' : '0'); } catch { }
  $('hm_btn').classList.toggle('active-btn', heatmap);
  if (T) open_(T.id);
};

$('groupby').value = localStorage.getItem('groupby') || 'cat';
$('groupby').onchange = () => {
  try { localStorage.setItem('groupby', $('groupby').value); } catch { }
  list();
};

$('theme_btn').onclick = () => {
  applyTheme(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light');
  if (T && heatmap) open_(T.id);
};

const autoLoadMain = () => {
  if ($('xf').files[0] && $('bf').files[0]) $('load').click();
};
const autoLoadCmp = () => {
  if ($('xf2').files[0] && $('bf2').files[0]) $('cmp').click();
};
bindFileLabel('xf', 'xf_lbl', 'pick_xdf', autoLoadMain);
bindFileLabel('bf', 'bf_lbl', 'pick_bin', autoLoadMain);
bindFileLabel('xf2', 'xf2_lbl', 'pick_xdf_opt', autoLoadCmp);
bindFileLabel('bf2', 'bf2_lbl', 'pick_bin', autoLoadCmp);

$('cmp_btn').onclick = $('refname').onclick = () => $('cmpdlg').showModal();
$('cmpclose').onclick = () => $('cmpdlg').close();
$('xf2_clear').onclick = () => { $('xf2').value = ''; $('xf2').onchange(); };
$('bf2_clear').onclick = () => { $('bf2').value = ''; $('bf2').onchange(); };

async function refresh(s) {
  S = s || await api('state');
  $('warn_txt').textContent = tr('warn_body') + (S.xdf_checksum ? tr('warn_xdf_cs') : '');
  $('filemeta').textContent = S.name ? `${S.name} · ${S.size.toLocaleString()} B · SHA-256 ${S.sha256}` : tr('no_file_loaded');
  const hasMain = !!S.name;
  $('xf_lbl').hidden = hasMain;
  $('bf_lbl').hidden = hasMain;
  $('load').hidden = hasMain;
  $('main_pill').hidden = !hasMain;
  if (hasMain) $('mainname').textContent = S.name;
  $('undo').hidden = !hasMain;
  $('redo').hidden = !hasMain;
  $('edit_sep').hidden = !hasMain;
  $('exp_sep').hidden = !hasMain;
  $('changes_btn').hidden = !hasMain;
  $('exp_wrap').hidden = !hasMain;
  $('exp').disabled = !hasMain;
  if (!hasMain && $('exp_menu')) $('exp_menu').hidden = true;
  if (!hasMain && $('main_menu')) $('main_menu').hidden = true;
  updateChangesBtn();
  const hasRef = !!S.ref;
  $('cmp_btn').hidden = hasRef;
  $('cmp_pill').hidden = !hasRef;
  $('onlydiff_lbl').hidden = !(S.name && hasRef);
  if (!(S.name && hasRef)) $('onlydiff').checked = false;
  if (hasRef) {
    const diffs = S.tables.filter(t => t.differs).length;
    $('refname').textContent = S.name
      ? tr('compare_pill', { name: S.ref, diffs })
      : tr('compare_pill_no_main', { name: S.ref });
  }
  list();
  if (T && S.tables.some(t => t.id === T.id)) await open_(T.id);
  if (typeof refreshCtxEstimate === 'function') refreshCtxEstimate();
}

// Resizable sidebars (nav & chat)
let showChat = localStorage.getItem('showchat') !== '0';
const applyShowChat = () => {
  document.body.classList.toggle('no-chat', !showChat);
  $('chat_btn').classList.toggle('active-btn', showChat);
};
applyShowChat();
$('chat_btn').onclick = () => {
  showChat = !showChat;
  try { localStorage.setItem('showchat', showChat ? '1' : '0'); } catch { }
  applyShowChat();
};
$('chat_edge').onclick = $('chat_btn').onclick;
const navWidth = w => {
  const maxW = showChat ? innerWidth - 520 : innerWidth - 260;
  w = Math.max(190, Math.min(w, maxW));
  document.body.style.setProperty('--nav', w + 'px');
  return w;
};
try { const nw = +localStorage.getItem('navw'); if (nw) navWidth(nw); } catch { }
$('nav_grip').onpointerdown = e => {
  e.preventDefault();
  const g = $('nav_grip');
  g.setPointerCapture(e.pointerId);
  g.onpointermove = m => {
    const w = navWidth(m.clientX);
    try { localStorage.setItem('navw', w); } catch { }
  };
  g.onlostpointercapture = () => g.onpointermove = null;
};

const width = w => {
  w = Math.max(290, Math.min(w, innerWidth - 500));
  document.body.style.setProperty('--chat', w + 'px');
  return w;
};
try { const w = +localStorage.getItem('chatw'); if (w) width(w); } catch { }
$('grip').onpointerdown = e => {
  e.preventDefault();
  const g = $('grip');
  g.setPointerCapture(e.pointerId);
  g.onpointermove = m => {
    const w = width(innerWidth - m.clientX);
    try { localStorage.setItem('chatw', w); } catch { }
  };
  g.onlostpointercapture = () => g.onpointermove = null;
};

const msgHeight = h => {
  h = Math.max(52, Math.min(h, Math.round(innerHeight * 0.5)));
  $('msg').style.height = h + 'px';
  return h;
};
try { const mh = +localStorage.getItem('msgh'); if (mh) msgHeight(mh); } catch { }
$('bar_grip').onpointerdown = e => {
  e.preventDefault();
  const g = $('bar_grip'), startY = e.clientY, startH = $('msg').getBoundingClientRect().height;
  g.setPointerCapture(e.pointerId);
  g.onpointermove = m => {
    const h = msgHeight(startH + (startY - m.clientY));
    try { localStorage.setItem('msgh', h); } catch { }
  };
  g.onlostpointercapture = () => g.onpointermove = null;
};

// Main actions
$('load').onclick = async () => {
  const x = $('xf').files[0], b = $('bf').files[0];
  if (!x || !b) return alert(tr('choose_both_files'));
  const s = await api('load', { xdf: await b64(x), bin: await b64(b), name: b.name });
  T = null;
  $('main').innerHTML = `<div class="empty-state"><h2>${tr('loaded_title')}</h2><p>${tr('loaded_desc')}</p></div>`;
  refresh(s);
  toast(tr('loaded_toast'));
};
$('unload').onclick = async () => {
  if (!confirm(tr('close_main_confirm'))) return;
  clearView();
  const s = await api('clear', {});
  T = null; sel.clear(); anchor = null;
  $('xf').value = $('bf').value = '';
  $('xf').onchange(); $('bf').onchange();
  $('main').innerHTML = `<div class="empty-state"><h2>${tr('empty_title')}</h2><p>${tr('empty_desc')}</p></div>`;
  refresh(s);
  toast(tr('unloaded_toast'));
};

const mainMenu = $('main_menu');
const mainMenuBtn = $('main_menu_btn');
const closeMainMenu = () => { if (mainMenu) mainMenu.hidden = true; };
if (mainMenuBtn && mainMenu) {
  mainMenuBtn.onclick = e => {
    e.stopPropagation();
    mainMenu.hidden = !mainMenu.hidden;
  };
  document.addEventListener('click', e => {
    if (!$('main_pill').contains(e.target)) closeMainMenu();
  });
}
$('swap_xdf').onclick = () => {
  closeMainMenu();
  $('swap_xdf_file').value = '';
  $('swap_xdf_file').click();
};
$('swap_bin').onclick = () => {
  closeMainMenu();
  $('swap_bin_file').value = '';
  $('swap_bin_file').click();
};
$('swap_xdf_file').onchange = async e => {
  const x = e.target.files[0];
  e.target.value = '';
  if (!x) return;
  const s = await api('load', { xdf: await b64(x) });
  sel.clear(); anchor = null;
  if (T && !s.tables.some(t => t.id === T.id)) {
    T = null;
    $('main').innerHTML = `<div class="empty-state"><h2>${tr('loaded_title')}</h2><p>${tr('loaded_desc')}</p></div>`;
  }
  await refresh(s);
  toast(tr('xdf_swapped_toast'));
};
$('swap_bin_file').onchange = async e => {
  const b = e.target.files[0];
  e.target.value = '';
  if (!b) return;
  if (S.tables.some(t => t.changed) && !confirm(tr('swap_bin_confirm'))) return;
  const s = await api('load', { bin: await b64(b), name: b.name });
  sel.clear(); anchor = null;
  if (!T) {
    $('main').innerHTML = `<div class="empty-state"><h2>${tr('loaded_title')}</h2><p>${tr('loaded_desc')}</p></div>`;
  }
  await refresh(s);
  toast(tr('bin_swapped_toast'));
};
$('undo').onclick = async () => { await refresh(await api('history/undo', {})); toast('Undo'); };
$('redo').onclick = async () => { await refresh(await api('history/redo', {})); toast('Redo'); };
$('q').oninput = $('only').onchange = $('onlydiff').onchange = () => { list(); saveView(); };
$('q_clear').onclick = () => { $('q').value = ''; list(); $('q').focus(); };
$('cmp').onclick = async () => {
  const x = $('xf2').files[0], b = $('bf2').files[0];
  if (!b) return alert(tr('choose_cmp_bin'));
  await refresh(await api('compare', { xdf: x ? await b64(x) : '', bin: await b64(b), name: b.name }));
  $('cmpdlg').close();
  toast(tr('cmp_loaded_toast'));
};
$('uncmp').onclick = async () => {
  $('xf2').value = $('bf2').value = '';
  $('xf2').onchange(); $('bf2').onchange();
  await refresh(await api('compare/clear', {}));
  toast(tr('cmp_cleared_toast'));
};
