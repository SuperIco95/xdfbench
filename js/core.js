const $ = i => document.getElementById(i);
let S = { tables: [] }, T = null, sel = new Set(), anchor = null, dragging = false, msgs = [];
document.addEventListener('mouseup', () => { dragging = false; });

let heatmap = localStorage.getItem('heatmap') === '1';
let showAxisArrows = localStorage.getItem('axisarrows') !== '0';
let showTableMeta = localStorage.getItem('tablemeta') === '1';
let showWarnBar = localStorage.getItem('warnbar') !== '0';

const TOOLBAR_TOOLS = ['copy_table', 'copy_sel', 'paste', 'math', 'smooth', 'interp', 'reset', 'graph', 'trace'];
let toolbarCfg = Object.fromEntries(TOOLBAR_TOOLS.map(k => [k, true]));
try {
  const savedTb = JSON.parse(localStorage.getItem('toolbarcfg') || 'null');
  if (savedTb && typeof savedTb === 'object') {
    for (const k of TOOLBAR_TOOLS) {
      if (typeof savedTb[k] === 'boolean') toolbarCfg[k] = savedTb[k];
    }
  }
} catch { }
const toolOn = k => toolbarCfg[k] !== false;

const NAV_ITEMS = ['compare', 'heatmap', 'undo_redo', 'changes', 'report', 'log', 'donate', 'chat', 'theme'];
let navCfg = Object.fromEntries(NAV_ITEMS.map(k => [k, true]));
try {
  const savedNav = JSON.parse(localStorage.getItem('navcfg') || 'null');
  if (savedNav && typeof savedNav === 'object') {
    for (const k of NAV_ITEMS) {
      if (typeof savedNav[k] === 'boolean') navCfg[k] = savedNav[k];
    }
  }
} catch { }
const navOn = k => navCfg[k] !== false;

let activeTab = 'edit'; // 'edit' | 'ref' | 'diff'
let showGraph = localStorage.getItem('showgraph') === '1';
const openFolders = new Set();
const saveView = () => {
  if (!S.name) return;
  try {
    localStorage.setItem('uistate', JSON.stringify({
      key: `${S.name}:${S.sha256}`,
      tableId: T?.id || '',
      activeTab,
      openFolders: [...openFolders],
      q: $('q').value,
      only: $('only').checked,
      onlyDiff: $('onlydiff').checked,
      onlyPinned: $('onlypinned').checked
    }));
  } catch { }
};
const clearView = () => { try { localStorage.removeItem('uistate'); } catch { } };

const el = (tag, text, cls) => {
  const e = document.createElement(tag);
  if (text !== undefined) e.textContent = text;
  if (cls) e.className = cls;
  return e;
};

let toastTimer;
function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
}

// Theme
const applyTheme = t => {
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem('theme', t); } catch { }
};
applyTheme(localStorage.getItem('theme') || 'dark');

// File input labels
function bindFileLabel(inputId, lblId, key, onUserPick) {
  $(inputId).onchange = e => {
    const f = $(inputId).files[0];
    const lbl = $(lblId);
    lbl.querySelector('span').textContent = f ? f.name : tr(key);
    lbl.classList.toggle('has-file', !!f);
    if (e && e.isTrusted && f && onUserPick) onUserPick();
  };
}

async function api(path, body) {
  const r = await fetch('/api/' + path, body && {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-App': '1' },
    body: JSON.stringify(body)
  });
  if (!r.ok) {
    const t = (await r.json().catch(() => ({}))).detail || r.statusText;
    alert(t);
    throw Error(t);
  }
  return (path === 'export' || path === 'export/excel' || path === 'export/json') ? r.blob() : r.json();
}

const b64 = f => new Promise(ok => {
  const r = new FileReader();
  r.onload = () => ok(r.result.split(',')[1]);
  r.readAsDataURL(f);
});

const ICONS = {
  Tables: '<svg class="t-icon tbl" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><rect x="1.5" y="2.5" width="13" height="11" rx="1.5"/><path d="M1.5 6h13M6 6v7.5M10.5 6v7.5M1.5 9.8h13"/></svg>',
  Scalars: '<svg class="t-icon scl" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M2 5h12M2 11h12"/><circle cx="10.5" cy="5" r="2.2" fill="currentColor"/><circle cx="5.5" cy="11" r="2.2" fill="currentColor"/></svg>',
  Flags: '<svg class="t-icon flg" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 14V2.5M3.5 3h8.5l-1.8 2.8L12 8.5H3.5"/></svg>'
};

const PIN_ICON = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M8 2l1.85 3.75 4.15.6-3 2.92.71 4.13L8 11.45 4.29 13.4 5 9.27 2 6.35l4.15-.6L8 2z"/></svg>';
function makePinBtn(t) {
  const b = el('button', undefined, 't-pin' + (t.pinned ? ' is-pinned' : ''));
  b.type = 'button';
  b.title = tr(t.pinned ? 'unpin_title' : 'pin_title');
  b.setAttribute('aria-pressed', t.pinned ? 'true' : 'false');
  b.innerHTML = PIN_ICON;
  b.onclick = async e => {
    e.stopPropagation();
    const want = !t.pinned;
    try {
      const s = await api('pins', { table_id: t.id, pinned: want });
      S = s;
      list();
      if (typeof refreshCtxEstimate === 'function') refreshCtxEstimate();
      toast(tr(want ? 'pinned_toast' : 'unpinned_toast', { name: t.title }));
    } catch { }
  };
  return b;
}

const COPY_ICON = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="5.5" y="5.5" width="8" height="8" rx="1.2"/><path d="M10.5 5.5V3.7a1.2 1.2 0 0 0-1.2-1.2H3.7a1.2 1.2 0 0 0-1.2 1.2v5.6a1.2 1.2 0 0 0 1.2 1.2h1.8"/></svg>';
function makeCopyNameBtn(name) {
  const b = el('button', undefined, 't-copy');
  b.type = 'button';
  b.title = tr('copy_name_title');
  b.innerHTML = COPY_ICON;
  b.onclick = async e => {
    e.stopPropagation();
    await navigator.clipboard.writeText(name);
    toast(tr('copied_name_toast', { name }));
  };
  return b;
}

const ax = v => typeof v === 'number' ? +v.toFixed(1) : v;
const tsv = v => v.map(r => r.join('\t')).join('\n');

function heatColor(val, min, max) {
  if (!heatmap || max === min) return '';
  const t = Math.max(0, Math.min(1, (val - min) / (max - min)));
  const hue = (1 - t) * 220; // 220 (blue) -> 0 (red)
  const light = document.documentElement.dataset.theme === 'light';
  return light ? `hsla(${hue}, 100%, 45%, 0.44)` : `hsla(${hue}, 95%, 48%, 0.34)`;
}

function cleanExt(raw) {
  const s = String(raw || '').trim().replace(/^\.+/, '').replace(/[^a-zA-Z0-9_-]/g, '');
  return s || 'txt';
}

let reportCfg = { enabled: false, ext: 'txt' };
try { reportCfg = { ...reportCfg, ...(JSON.parse(localStorage.getItem('reportcfg') || 'null') || {}) }; } catch { }
