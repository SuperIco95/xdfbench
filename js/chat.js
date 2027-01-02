function proposal(p) {
  const box = $('prop');
  box.replaceChildren(el('h4', tr('prop_title')), el('p', p.notes));
  const picks = p.rows.map(x => {
    const row = el('label', undefined, 'prop-row');
    const i = el('input');
    i.type = 'checkbox';
    i.checked = true;
    const txt = el('span', `${x.title} [${x.row},${x.col}]: ${x.current} → ${x.value} (${tr('prop_asked')} ${x.requested}). ${x.reason}`);
    row.append(i, txt);
    box.append(row);
    return [i, x];
  });
  const go = async all => {
    const rows = picks.filter(([i]) => all || i.checked).map(a => a[1]);
    if (!rows.length) return;
    const s = await api('apply', {
      rev: p.rev,
      changes: rows.map(x => ({ table_id: x.table_id, cells: [{ row: x.row, col: x.col, value: x.requested }] }))
    });
    box.replaceChildren();
    await refresh(s);
    toast(tr('prop_applied_toast', { count: rows.length }));
  };
  const acts = el('div', undefined, 'prop-actions');
  const bAll = el('button', tr('prop_apply_all'), 'primary'); bAll.onclick = () => go(true);
  const bSel = el('button', tr('prop_apply_sel')); bSel.onclick = () => go(false);
  const bRej = el('button', tr('prop_reject'), 'danger'); bRej.onclick = () => box.replaceChildren();
  acts.append(bAll, bSel, bRej);
  box.append(acts);
}

// Markdown renderer
function md(src) {
  const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const inline = s => s.split(/(`[^`]+`)/).map((p, i) =>
    i % 2 ? '<code>' + p.slice(1, -1) + '</code>' : p.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\*(?!\s)([^*]+?)\*/g, '<i>$1</i>')
  ).join('');
  let out = '', lst = '', code = null, rows = [];
  const close = () => {
    if (lst) { out += `</${lst}>`; lst = ''; }
    if (rows.length) {
      out += '<table>' + rows.map(r => '<tr>' + r.map(c => '<td>' + inline(c) + '</td>').join('') + '</tr>').join('') + '</table>';
      rows = [];
    }
  };
  for (const line of esc(src).split('\n')) {
    let m;
    if (line.trim().startsWith('```')) {
      if (code === null) { close(); code = []; }
      else { out += '<pre>' + code.join('\n') + '</pre>'; code = null; }
      continue;
    }
    if (code !== null) { code.push(line); continue; }
    if (/^\s*\|.*\|\s*$/.test(line)) {
      if (lst) close();
      const c = line.trim().slice(1, -1).split('|').map(x => x.trim());
      if (!c.every(x => /^:?-+:?$/.test(x))) rows.push(c);
      continue;
    }
    if (m = line.match(/^\s*(?:([*+-])|\d+[.)])\s+(.*)/)) {
      const kind = m[1] ? 'ul' : 'ol';
      if (lst !== kind) { close(); lst = kind; const n = parseInt(line.trim()); out += kind === 'ol' ? `<ol start=${n}>` : '<ul>'; }
      out += '<li>' + inline(m[2]) + '</li>';
      continue;
    }
    close();
    if (m = line.match(/^#{1,6}\s+(.*)/)) out += '<p><b>' + inline(m[1]) + '</b></p>';
    else if (line.trim()) out += '<p>' + inline(line) + '</p>';
  }
  close();
  if (code !== null) out += '<pre>' + code.join('\n') + '</pre>';
  return out;
}

const down = () => $('scroll').scrollTop = $('scroll').scrollHeight;
function say(cls, text) {
  const d = el('div', undefined, cls);
  if (cls === 'ai') d.innerHTML = md(text);
  else d.textContent = text;
  $('log').append(d);
  down();
  return d;
}

$('msg').onkeydown = e => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!ctl) $('send').click(); }
  else if (e.key === 'Escape' && ctl) $('send').click();
};
let ctl = null, rid = '';

const TRASH_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path><path d="M10 11v6"></path><path d="M14 11v6"></path><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"></path></svg>';
let chatsList = [], curChatId = null, chatEntries = [];
function renderChatsSelect() {
  const cntEl = $('chat_all_count');
  if (cntEl) cntEl.textContent = String(chatsList.length);
  const listEl = $('chat_list');
  if (!listEl) return;
  if (!chatsList.length) {
    listEl.replaceChildren(el('div', tr('chat_new_opt'), 'chat-list-empty'));
    return;
  }
  const rows = chatsList.map(c => {
    const row = el('div', undefined, 'chat-item' + (c.id === curChatId ? ' active' : ''));
    row.setAttribute('role', 'button');
    row.tabIndex = 0;
    row.onclick = () => openChat(c.id);
    row.onkeydown = e => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openChat(c.id);
      }
    };
    const main = el('div', undefined, 'chat-item-main');
    main.append(el('span', c.title, 'chat-item-title'));
    const tag = c.car || c.bin || '';
    if (tag) main.append(el('span', tag, 'chat-item-tag'));
    const delBtn = el('button', undefined, 'chat-item-del');
    delBtn.type = 'button';
    delBtn.title = tr('chat_del_title');
    delBtn.setAttribute('aria-label', tr('chat_del_title'));
    delBtn.innerHTML = TRASH_SVG;
    delBtn.onclick = async e => {
      e.stopPropagation();
      if (!confirm(tr('chat_delete_confirm'))) return;
      try {
        chatsList = await api('chats/delete', { id: c.id });
        if (curChatId === c.id) openChat(null);
        else renderChatsSelect();
        toast(tr('chat_deleted_toast'));
      } catch (err) { console.error(err); }
    };
    row.append(main, delBtn);
    return row;
  });
  listEl.replaceChildren(...rows);
}

function formatDuration(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
  if (m > 0) return `${m}m ${String(s).padStart(2, '0')}s`;
  return `${s}s`;
}

function renderChatLog() {
  $('log').replaceChildren();
  $('prop').replaceChildren();
  for (const entry of chatEntries) {
    if (entry.role === 'user') {
      say('me', entry.content);
    } else {
      const d = el('div', undefined, 'ai');
      if (entry.think) {
        const box = el('details', undefined, 'think');
        const label = entry.thinkMs ? `Thought for ${formatDuration(entry.thinkMs)}` : 'Thinking';
        const head = el('summary', label);
        const thought = el('div');
        thought.innerHTML = md(entry.think);
        box.append(head, thought);
        d.append(box);
      }
      const out = el('div');
      out.innerHTML = md(entry.content || '');
      d.append(out);
      $('log').append(d);
    }
  }
  down();
}

function openChat(id) {
  const found = id ? chatsList.find(c => c.id === id) : null;
  if (found) {
    curChatId = found.id;
    chatEntries = (found.messages || []).map(m => ({ role: m.role, content: m.content || '', think: m.think || '', thinkMs: m.thinkMs || 0 }));
    msgs = chatEntries.map(m => ({ role: m.role, content: m.content }));
    try { localStorage.setItem('lastchat', curChatId); } catch {}
  } else {
    curChatId = null;
    chatEntries = [];
    msgs = [];
    try { localStorage.removeItem('lastchat'); } catch {}
  }
  renderChatsSelect();
  renderChatLog();
  lastCtx = { ...lastCtx, used: null };
  refreshCtxEstimate();
}

let lastCtx = { used: null, limit: null, input: 0 };
const fmtTok = n => n >= 1000 ? (n >= 100000 ? Math.round(n / 1000) + 'k' : (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k') : String(n);
function renderCtxBar() {
  const bar = $('ctx_bar');
  if (!bar) return;
  const hasUsed = lastCtx.used !== null && lastCtx.used !== undefined;
  const used = hasUsed ? Math.max(0, lastCtx.used) : 0;
  const limit = lastCtx.limit ? Math.max(1, parseInt(lastCtx.limit, 10)) : 0;
  const fill = $('ctx_fill');
  const track = fill.parentElement;
  if (limit > 0) {
    if (hasUsed) {
      const left = Math.max(0, limit - used);
      const pct = Math.min(100, Math.round((used / limit) * 100));
      $('ctx_txt').textContent = tr('ctx_used', { used: fmtTok(used), limit: fmtTok(limit), pct });
      $('ctx_left').textContent = tr('ctx_left', { left: fmtTok(left) });
      fill.style.width = pct + '%';
      fill.classList.toggle('warn', pct >= 75 && pct < 90);
      fill.classList.toggle('crit', pct >= 90);
    } else {
      $('ctx_txt').textContent = tr('ctx_wait', { limit: fmtTok(limit) });
      $('ctx_left').textContent = '';
      fill.style.width = '0%';
      fill.classList.remove('warn', 'crit');
    }
    if (track) track.hidden = false;
  } else {
    $('ctx_txt').textContent = hasUsed ? tr('ctx_used_only', { used: fmtTok(used) }) : tr('ctx_wait_only');
    $('ctx_left').textContent = '';
    if (track) track.hidden = true;
    fill.style.width = '0%';
    fill.classList.remove('warn', 'crit');
  }
}
let ctxTimer = null;
async function refreshCtxEstimate() {
  if (!$('ctx_bar')) return;
  try {
    const draft = $('msg').value.trim();
    const previewMsgs = draft ? [...msgs, { role: 'user', content: draft }] : msgs;
    const r = await fetch('/api/context', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-App': '1' },
      body: JSON.stringify({ messages: previewMsgs, active: T && T.id, car: carText(), log: '', config: cfg() })
    });
    if (!r.ok) return;
    const j = await r.json();
    if (!ctl) {
      lastCtx = { ...lastCtx, input: j.input || 0, limit: j.limit || null };
      renderCtxBar();
    }
  } catch {}
}
$('msg').addEventListener('input', () => {
  if (ctl) return;
  clearTimeout(ctxTimer);
  ctxTimer = setTimeout(refreshCtxEstimate, 350);
});

async function saveCurrentChat() {
  if (!chatEntries.length) return false;
  const isNew = !curChatId;
  if (isNew) curChatId = 'c_' + Date.now();
  const existing = chatsList.find(c => c.id === curChatId);
  const firstUser = chatEntries.find(e => e.role === 'user')?.content || 'Chat';
  const title = existing?.title || firstUser.replace(/\s+/g, ' ').trim().slice(0, 48);
  const carName = cars.list[cars.active]?.name || existing?.car || '';
  const payload = {
    id: curChatId,
    title,
    updated: Date.now(),
    bin: S.name || existing?.bin || '',
    car: carName,
    messages: chatEntries
  };
  try {
    chatsList = await api('chats/save', payload);
    localStorage.setItem('lastchat', curChatId);
    renderChatsSelect();
    return isNew;
  } catch (e) { console.error(e); return false; }
}

async function autoTitleChat(cid, userText, aiText) {
  if (!cid || !cfg().model) return;
  try {
    const r = await fetch('/api/chats/title', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-App': '1' },
      body: JSON.stringify({ id: cid, config: cfg(), user: userText, assistant: aiText })
    });
    if (!r.ok) return;
    const j = await r.json();
    if (j.title && Array.isArray(j.chats)) {
      chatsList = j.chats;
      renderChatsSelect();
    }
  } catch {}
}

async function loadChats() {
  try {
    chatsList = await api('chats');
    const last = localStorage.getItem('lastchat') || '';
    if (last && chatsList.some(c => c.id === last)) openChat(last);
    else renderChatsSelect();
  } catch (e) { console.error(e); }
}

$('chat_new').onclick = () => { openChat(null); $('msg').focus(); };

// Chat send/stream
$('send').onclick = async () => {
  if (ctl) {
    fetch('/api/stop', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-App': '1' }, body: JSON.stringify({ rid }) });
    return ctl.abort();
  }
  const text = $('msg').value.trim();
  if (!text) return;
  if (!cfg().model) return $('gear').click();

  ctl = new AbortController();
  rid = String(Math.random());
  $('send').textContent = tr('stop_btn');
  $('send').classList.replace('primary', 'danger');

  const next = [...msgs, { role: 'user', content: text }];
  chatEntries.push({ role: 'user', content: text, think: '' });
  say('me', text);
  $('msg').value = '';
  const wait = say('ai', '');
  let think = '', answer = '', proposed = null, turnMsgs = [], done = false, queued = false, lastThink = '', lastShown = '';
  const thinkStart = Date.now();
  let thinkMs = 0, thinkDone = false;
  const box = el('details', undefined, 'think'), head = el('summary'), thought = el('div'), out = el('div');
  const spinHead = el('span', undefined, 'spinner'); spinHead.setAttribute('aria-hidden', 'true');
  const headTxt = el('span', 'Thinking (0s)');
  head.append(spinHead, headTxt);
  box.append(head, thought); box.hidden = true;
  const spinOut = el('span', undefined, 'spinner lg'); spinOut.setAttribute('aria-hidden', 'true');
  const outBody = el('div');
  out.append(spinOut, outBody);
  wait.replaceChildren(box, out);

  const stopTimer = () => {
    if (thinkDone) return;
    thinkDone = true;
    thinkMs = Date.now() - thinkStart;
    clearInterval(timerId);
    headTxt.textContent = `Thought for ${formatDuration(thinkMs)}`;
  };
  const timerId = setInterval(() => {
    if (!thinkDone) headTxt.textContent = `Thinking (${formatDuration(Date.now() - thinkStart)})`;
  }, 1000);

  const paint = () => {
    queued = false;
    const sc = $('scroll'), stick = sc.scrollHeight - sc.scrollTop - sc.clientHeight < 60;
    let inline = '';
    const shown = answer.replace(/<think>([\s\S]*?)(<\/think>|$)/g, (_, x) => { inline += x; return ''; });
    const all = think + inline;
    box.hidden = !all;
    if (all !== lastThink) { thought.innerHTML = md(all); lastThink = all; }
    const stillSpinning = !done;
    if (!stillSpinning) stopTimer();
    spinHead.hidden = !stillSpinning;
    spinOut.hidden = !stillSpinning || !!all || !!shown.trim();
    if (shown !== lastShown) { outBody.innerHTML = md(shown); lastShown = shown; }
    if (stick) down();
  };

  const on = e => {
    if (e.t === 'think') think += e.d;
    else if (e.t === 'text') answer += e.d;
    else if (e.t === 'tool') { think += `\n[${e.d}]\n`; if (answer && !answer.endsWith('\n')) answer += '\n\n'; }
    else if (e.t === 'pins') {
      const pinSet = new Set(Array.isArray(e.pinned) ? e.pinned : []);
      S.pinned = [...pinSet];
      for (const t of S.tables || []) t.pinned = pinSet.has(t.id);
      list();
    }
    else if (e.t === 'usage') { lastCtx = { ...lastCtx, used: e.used ?? null }; renderCtxBar(); }
    else if (e.t === 'input_est') { lastCtx = { ...lastCtx, input: e.tokens || 0 }; renderCtxBar(); }
    else if (e.t === 'error') throw Error(e.d);
    else if (e.t === 'done') { done = true; proposed = e.proposal; turnMsgs = Array.isArray(e.turn_msgs) ? e.turn_msgs : []; }
    if (!queued) { queued = true; requestAnimationFrame(paint); }
  };

  try {
    const f = typeof logFileRef !== 'undefined' ? logFileRef : null;
    const r = await fetch('/api/chat', {
      signal: ctl.signal,
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-App': '1' },
      body: JSON.stringify({ rid, messages: next, active: T && T.id, car: carText(), log: f ? await f.text() : '', config: cfg() })
    });
    if (!r.ok) throw Error((await r.json().catch(() => ({}))).detail || r.statusText);
    const reader = r.body.getReader(), dec = new TextDecoder();
    let buf = '';
    for (;;) {
      const { value, done: end } = await reader.read();
      if (end) break;
      buf += dec.decode(value, { stream: true });
      const lines = buf.split('\n');
      buf = lines.pop();
      for (const l of lines) if (l) on(JSON.parse(l));
    }
    if (!done) throw Error(tr('stream_interrupted'));
    paint();
    const cleanAnswer = answer.replace(/<think>[\s\S]*?<\/think>/g, '').trim();
    let inlineThink = '';
    answer.replace(/<think>([\s\S]*?)(<\/think>|$)/g, (_, x) => { inlineThink += x; return ''; });
    const fullThink = (think + inlineThink).trim();
    msgs = [...next, ...turnMsgs, { role: 'assistant', content: cleanAnswer }];
    chatEntries.push({ role: 'assistant', content: cleanAnswer, think: fullThink, thinkMs });
    const wasNew = await saveCurrentChat();
    if (wasNew && curChatId) autoTitleChat(curChatId, text, cleanAnswer);
    if (proposed) { proposal(proposed); down(); }
  } catch (e) {
    done = true; paint();
    spinHead.hidden = true;
    spinOut.hidden = true;
    chatEntries.pop(); // don't persist failed/aborted user turn
    wait.append(el('p', e.name === 'AbortError' ? tr('stopped_msg') : e.message));
    if (!$('msg').value) $('msg').value = text;
    down();
  } finally {
    stopTimer();
    ctl = null;
    $('send').textContent = tr('send_btn');
    $('send').classList.replace('danger', 'primary');
    $('msg').focus();
  }
};

// Toggleable top drawer tabs (Chat/Car & Docs)
(() => {
  const drawers = [
    ['chat_menu_btn', 'chat_menu_panel'],
    ['docs_menu_btn', 'docs_menu_panel'],
  ];
  const setOpen = (btnId, panelId, open) => {
    const btn = $(btnId), panel = $(panelId);
    if (!btn || !panel) return;
    panel.classList.toggle('open', open);
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
  };
  for (const [btnId, panelId] of drawers) {
    const btn = $(btnId);
    if (!btn) continue;
    btn.onclick = () => {
      const willOpen = !$(panelId).classList.contains('open');
      for (const [ob, op] of drawers) {
        if (ob !== btnId) setOpen(ob, op, false);
      }
      setOpen(btnId, panelId, willOpen);
    };
  }
  const allToggle = $('chat_all_toggle');
  const allPanel = $('chat_all_panel');
  if (allToggle && allPanel) {
    allToggle.onclick = () => {
      const open = allPanel.classList.toggle('open');
      allToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    };
  }
})();
