function makeTableItem(t) {
  const cls = ['t-item'];
  if (t.pinned) cls.push('pinned');
  if (t.changed) cls.push('mod');
  if (T && T.id === t.id) cls.push('active');
  const d = el('div', undefined, cls.join(' '));
  d.title = `${t.title} (${t.type || 'Tables'})${t.readonly ? ` · Read-only: ${t.readonly}` : ''}`;
  const main = el('span', undefined, 't-main');
  main.innerHTML = ICONS[t.type] || ICONS.Tables;
  main.append(el('span', t.title, 't-name'));
  const badges = el('span', undefined, 't-badges');
  if (t.readonly) badges.append(el('span', 'RO', 'badge'));
  if (t.differs) badges.append(el('span', '≠', 'badge diff'));
  if (t.changed) badges.append(el('span', String(t.changed), 'badge mod'));
  badges.append(makePinBtn(t), makeCopyNameBtn(t.title));
  d.append(main, badges);
  d.onclick = () => { sel.clear(); anchor = null; activeTab = 'edit'; open_(t.id); };
  return d;
}

function list() {
  const q = $('q').value.toLowerCase().trim();
  const changedTotal = S.tables.filter(t => t.changed).length;
  const pinnedTotal = S.tables.filter(t => t.pinned).length;
  if ($('only_lbl')) $('only_lbl').hidden = !changedTotal;
  if (!changedTotal) $('only').checked = false;
  if ($('onlypinned_lbl')) $('onlypinned_lbl').hidden = !pinnedTotal;
  if (!pinnedTotal) $('onlypinned').checked = false;
  const only = $('only').checked;
  const onlyDiff = $('onlydiff').checked;
  const onlyPinned = $('onlypinned').checked;
  const filtered = S.tables.filter(t => {
    if (!t.title.toLowerCase().includes(q)) return false;
    if (only && !t.changed) return false;
    if (onlyDiff && !t.differs) return false;
    if (onlyPinned && !q && !t.pinned) return false;
    return true;
  });
  $('tcount').textContent = tr('table_count', { shown: filtered.length, total: S.tables.length });
  $('mcount').textContent = changedTotal ? tr('changed_count', { count: changedTotal }) : '';

  const mode = $('groupby').value;
  if (mode === 'flat') {
    $('list').replaceChildren(...filtered.map(makeTableItem));
    return;
  }

  const groups = new Map();
  const add = (k, t) => {
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(t);
  };
  for (const t of filtered) {
    if (mode === 'type') {
      add(t.type || 'Tables', t);
    } else {
      const cats = t.cats && t.cats.length ? t.cats : [tr('no_category')];
      for (const c of cats) add(c, t);
    }
  }

  let entries = Array.from(groups.entries());
  if (mode === 'cat' && S.cat_order && S.cat_order.length) {
    const order = new Map(S.cat_order.map((c, i) => [c, i]));
    const uncat = tr('no_category');
    entries.sort(([a], [b]) => {
      if (a === uncat && b !== uncat) return 1;
      if (b === uncat && a !== uncat) return -1;
      const ia = order.has(a) ? order.get(a) : Infinity;
      const ib = order.has(b) ? order.get(b) : Infinity;
      return ia - ib;
    });
  }

  const nodes = [];
  for (const [gname, items] of entries) {
    const det = el('details', undefined, 'grp-folder');
    const forceOpen = !!(q || only || onlyPinned);
    det.open = forceOpen || openFolders.has(mode + ':' + gname);
    det.ontoggle = () => {
      if (forceOpen) return;
      const key = mode + ':' + gname;
      if (det.open) openFolders.add(key);
      else openFolders.delete(key);
      saveView();
    };
    const sum = el('summary');
    const title = el('span', `${det.open ? '📂' : '📁'} ${gname}`, 'grp-title');
    det.addEventListener('toggle', () => {
      title.textContent = `${det.open ? '📂' : '📁'} ${gname}`;
    });
    const badges = el('span', undefined, 't-badges');
    const chg = items.filter(t => t.changed).length;
    const dif = items.filter(t => t.differs).length;
    if (dif) badges.append(el('span', '≠', 'badge diff'));
    if (chg) badges.append(el('span', String(chg), 'badge mod'));
    badges.append(el('span', String(items.length), 'badge'));
    sum.append(title, badges);

    const wrap = el('div', undefined, 'grp-items');
    wrap.append(...items.map(makeTableItem));
    det.append(sum, wrap);
    nodes.push(det);
  }
  $('list').replaceChildren(...nodes);
}
