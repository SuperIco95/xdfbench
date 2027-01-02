function updateInspector(tableEl) {
  const insp = $('inspector');
  if (!insp || !T || !T.new.length) return;
  if (!sel.size) {
    insp.textContent = tr('inspector_hint');
    return;
  }
  const coords = [...sel].map(k => k.split(',').map(Number));
  if (coords.length === 1) {
    const [r, c] = coords[0];
    const cur = T.new[r][c], orig = T.old[r][c];
    const f = v => v.toFixed(T.dp);
    let diffHtml = '';
    if (cur !== orig) {
      const pct = orig ? ((cur - orig) / Math.abs(orig) * 100).toFixed(1) + '%' : 'n/a';
      diffHtml = `<span>${tr('orig_label')}: <b>${f(orig)}</b> (${pct})</span>`;
    }
    insp.innerHTML = `<span>${tr('cell_label')} <b>[${r}, ${c}]</b></span>` +
      `<span>X: <b>${ax(T.x[c])}</b> · Y: <b>${ax(T.y[r])}</b></span>` +
      `<span>${tr('value_label')}: <b>${f(cur)}</b> ${T.unit || ''}</span>` + diffHtml;
  } else {
    const vals = coords.map(([r, c]) => T.new[r][c]);
    const min = Math.min(...vals), max = Math.max(...vals);
    const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
    const f = v => v.toFixed(T.dp);
    insp.innerHTML = `<span>${tr('selected_label')}: <b>${vals.length}</b> ${tr('cells_word')}</span>` +
      `<span>${tr('min_label')}: <b>${f(min)}</b></span>` +
      `<span>${tr('max_label')}: <b>${f(max)}</b></span>` +
      `<span>${tr('avg_label')}: <b>${f(avg)}</b></span>`;
  }
  if (tableEl) {
    [...tableEl.rows].slice(1).forEach((trEl, i) =>
      [...trEl.cells].slice(1).forEach((td, j) => td.classList.toggle('sel', sel.has(i + ',' + j)))
    );
  }
  if (redrawGraphFn) redrawGraphFn();
}

async function open_(id) {
  redrawGraphFn = null;
  T = await api('table/' + encodeURIComponent(id));
  if (T.new.length === 1 && T.new[0]?.length === 1 && !sel.size) {
    sel = new Set(['0,0']);
    anchor = [0, 0];
  }
  list(); // update active item highlight
  saveView();
  const m = $('main');

  const card = el('div', undefined, 'tbl-card');
  const hdr = el('div', undefined, 'tbl-hdr');
  const hdrMain = el('div', undefined, 'tbl-hdr-main');
  const titleRow = el('div', undefined, 'tbl-title-row');
  titleRow.append(el('h3', T.title));
  hdrMain.append(titleRow);
  if (T.desc) hdrMain.append(el('p', T.desc, 'tbl-desc'));
  hdr.append(hdrMain);
  if (showTableMeta) {
    const pills = el('div', undefined, 'meta-pills');
    const addPill = (k, v, cls = '') => {
      const p = el('span', `${k}: `, 'pill ' + cls);
      p.append(el('b', String(v)));
      pills.append(p);
    };
    addPill(tr('size_label'), `${T.new.length}×${T.new[0]?.length || 0}`);
    addPill(tr('unit_label'), T.unit || '—');
    addPill(tr('math_label'), T.math || 'X');
    if (T.readonly) addPill(tr('readonly_label'), T.readonly, 'ro');
    hdr.append(pills);
  }
  card.append(hdr);

  const tb = el('div', undefined, 'toolbar');
  if (toolOn('copy_table')) {
    const copyBtn = el('button', tr('copy_tunerpro'));
    copyBtn.disabled = !T.new.length;
    copyBtn.onclick = async () => {
      await navigator.clipboard.writeText(tsv(T.new));
      toast(tr('copied_toast'));
    };
    tb.append(copyBtn);
  }

  if (toolOn('copy_sel')) {
    const copySelBtn = el('button', tr('copy_sel_btn'));
    copySelBtn.disabled = !T.new.length;
    copySelBtn.title = tr('copy_sel_title');
    copySelBtn.onclick = copySelection;
    tb.append(copySelBtn);
  }

  if (toolOn('paste')) {
    const pasteBtn = el('button', tr('paste_sel_btn'));
    pasteBtn.disabled = !!T.readonly || !T.new.length;
    pasteBtn.title = tr('paste_sel_title');
    pasteBtn.onclick = pasteFromClipboard;
    tb.append(pasteBtn);
  }

  if (toolOn('math')) {
    const v = el('input');
    v.type = 'number';
    v.step = 'any';
    v.placeholder = tr('amount_placeholder');
    tb.append(v);

    for (const [n, f, tip] of [
      ['+', (a, b) => a + b],
      ['-', (a, b) => a - b],
      ['*', (a, b) => a * b],
      ['=', (a, b) => b],
      ['+%', (a, b) => a * (1 + b / 100), tr('pct_plus_title')],
      ['-%', (a, b) => a * (1 - b / 100), tr('pct_minus_title')]
    ]) {
      const b = el('button', n);
      b.disabled = !!T.readonly;
      if (tip) b.title = tip;
      b.onclick = () => {
        if (v.value === '' || !sel.size) return toast(tr('select_cells_toast'));
        edit([...sel].map(k => {
          const [r, c] = k.split(',').map(Number);
          return { row: r, col: c, value: f(T.new[r][c], +v.value) };
        }));
      };
      tb.append(b);
    }
  }

  if (toolOn('smooth')) {
    const smoothBtn = el('button', tr('smooth_btn'));
    smoothBtn.disabled = !!T.readonly || (T.new.length * (T.new[0]?.length || 0) < 2);
    smoothBtn.title = tr('smooth_title');
    smoothBtn.onclick = smoothSelection;
    tb.append(smoothBtn);
  }

  if (toolOn('interp')) {
    const interpBtn = el('button', tr('interp_btn'));
    interpBtn.disabled = !!T.readonly || (T.new.length * (T.new[0]?.length || 0) < 3);
    interpBtn.title = tr('interp_title');
    interpBtn.onclick = interpolateSelection;
    tb.append(interpBtn);
  }

  if (toolOn('reset')) {
    const rstBtn = el('button', tr('reset_orig_btn'));
    rstBtn.disabled = !!T.readonly;
    rstBtn.title = tr('reset_orig_title');
    rstBtn.onclick = () => {
      if (!sel.size) return toast(tr('select_reset_toast'));
      edit([...sel].map(k => {
        const [r, c] = k.split(',').map(Number);
        return { row: r, col: c, value: T.old[r][c] };
      }));
    };
    tb.append(rstBtn);
  }

  const R = T.ref;
  const canGraph = T.new.length * (T.new[0]?.length || 0) > 1;
  if (canGraph && toolOn('graph')) {
    const gBtn = el('button', tr('tab_graph'), showGraph ? 'active-btn' : '');
    gBtn.onclick = () => {
      showGraph = !showGraph;
      try { localStorage.setItem('showgraph', showGraph ? '1' : '0'); } catch {}
      open_(T.id);
    };
    tb.append(gBtn);
  }
  if (typeof logData !== 'undefined' && logData && canGraph && toolOn('trace')) {
    const tBtn = el('button', tr('log_trace_btn'), logTraceOn ? 'active-btn' : '');
    tBtn.title = tr('log_trace_btn_title');
    tBtn.onclick = () => {
      logTraceOn = !logTraceOn;
      try { localStorage.setItem('logtrace', logTraceOn ? '1' : '0'); } catch {}
      open_(T.id);
    };
    tb.append(tBtn);
  }
  const tabDefs = [['edit', tr('tab_edit')]];
  if (R?.values) tabDefs.push(['side', tr('tab_side')], ['ref', tr('tab_ref')]);
  if (R?.difference && R?.cells) tabDefs.push(['diff', tr('tab_diff')]);
  if (!tabDefs.some(([k]) => k === activeTab)) activeTab = 'edit';
  if (tabDefs.length > 1) {
    const tabs = el('div', undefined, 'tabs');
    for (const [key, label] of tabDefs) {
      const b = el('button', label, activeTab === key ? 'active' : '');
      b.onclick = () => { activeTab = key; open_(T.id); };
      tabs.append(b);
    }
    tb.append(tabs);
  }
  if (tb.childNodes.length) card.append(tb);

  const insp = el('div', undefined, 'inspector');
  insp.id = 'inspector';

  const wrap = el('div', undefined, 'grid-wrap');
  const g = el('table', undefined, 'map');

  const isEditableView = activeTab === 'edit' || (activeTab === 'side' && R?.values);
  if (isEditableView) {
    const flat = T.new.flat();
    const min = Math.min(...flat), max = Math.max(...flat);
    const h = g.insertRow();
    h.append(el('th', 'Y \\ X'), ...T.x.map(x => el('th', ax(x))));
    T.new.forEach((row, r) => {
      const trEl = g.insertRow();
      trEl.append(el('th', ax(T.y[r])));
      row.forEach((n, c) => {
        const o = T.old[r][c], d = trEl.insertCell(), k = r + ',' + c;
        const f = val => val.toFixed(T.dp);
        d.textContent = f(n);
        d.title = tr('cell_tooltip', { orig: f(o), cur: f(n) });
        if (n !== o) d.classList.add('mod');
        if (heatmap) d.style.backgroundColor = heatColor(n, min, max);
        if (sel.has(k)) d.classList.add('sel');
        if (T.ref?.difference?.[r]?.[c]) d.classList.add('diff-mark');

        const selectRect = (r1, c1, r2, c2) => {
          sel.clear();
          for (let i = Math.min(r1, r2); i <= Math.max(r1, r2); i++)
            for (let j = Math.min(c1, c2); j <= Math.max(c1, c2); j++)
              sel.add(i + ',' + j);
        };

        d.onmousedown = e => {
          if (e.button !== 0 || d.querySelector('input')) return;
          lastActiveGrid = 'edit';
          dragging = true;
          if (e.shiftKey && anchor) {
            selectRect(anchor[0], anchor[1], r, c);
          } else {
            sel = new Set([k]);
            anchor = [r, c];
          }
          updateInspector(g);
        };
        d.onmouseenter = () => {
          if (!dragging || !anchor) return;
          selectRect(anchor[0], anchor[1], r, c);
          updateInspector(g);
        };

        d.ondblclick = () => startInlineEdit(d, r, c, n);
      });
    });
  } else if (activeTab === 'ref' && R?.values) {
    wrap.append(buildRefTable(R));
    lastActiveGrid = 'ref';
  } else if (activeTab === 'diff' && R?.difference) {
    const h = g.insertRow();
    h.append(el('th', 'Y \\ X'), ...R.x.map(x => el('th', ax(x))));
    R.difference.forEach((row, r) => {
      const trEl = g.insertRow();
      trEl.append(el('th', ax(R.y[r])));
      row.forEach(n => {
        const d = trEl.insertCell();
        d.textContent = (n > 0 ? '+' : '') + n.toFixed(T.dp);
        if (n) d.classList.add('mod');
      });
    });
  }

  if (activeTab !== 'ref') wrap.append(g);
  const nodes = [card];

  if (T.range && !T.readonly && isEditableView && T.new.length === 1 && T.new[0].length === 1) {
    const [sMin, sMax, sStep] = T.range;
    const sBox = el('div', undefined, 'scalar-box');
    const rng = el('input');
    rng.type = 'range';
    rng.min = sMin;
    rng.max = sMax;
    rng.step = sStep || 'any';
    rng.value = T.new[0][0];
    const numIn = el('input');
    numIn.type = 'number';
    numIn.step = 'any';
    numIn.value = T.new[0][0].toFixed(T.dp);
    const applySc = el('button', tr('scalar_apply'), 'primary');
    rng.oninput = () => { numIn.value = (+rng.value).toFixed(T.dp); };
    rng.onchange = () => { if (+rng.value !== T.new[0][0]) edit([{ row: 0, col: 0, value: +rng.value }]); };
    numIn.oninput = () => { rng.value = numIn.value; };
    numIn.onkeydown = e => { if (e.key === 'Enter') applySc.click(); };
    applySc.onclick = () => { if (numIn.value !== '') edit([{ row: 0, col: 0, value: +numIn.value }]); };
    sBox.append(el('span', String(sMin), 'scalar-bound'), rng, el('span', String(sMax), 'scalar-bound'), numIn, applySc);
    nodes.push(sBox);
  }

  const gridNode = (showAxisArrows && activeTab !== 'side' && (T.new.length > 1 || (T.new[0]?.length || 0) > 1))
    ? wrapWithAxisArrows(wrap, activeTab === 'ref' && R?.values ? R : T)
    : wrap;
  if (activeTab === 'ref' && R?.values) {
    nodes.push(buildRefActions(R), gridNode);
  } else if (activeTab === 'side' && R?.values) {
    nodes.push(buildSideBySide(wrap, R));
  } else {
    nodes.push(gridNode);
  }
  if (showGraph && canGraph) {
    const graphNode = renderGraph(T);
    if (graphPos) nodes.push(insp, graphNode);
    else nodes.push(graphNode, insp);
  } else {
    nodes.push(insp);
  }

  if (R) {
    const msgsMap = {
      same: tr('ref_same'),
      different: tr('ref_diff', { cells: R.cells }) + (R.axes_differ ? tr('ref_axes_diff') : ''),
      'different size': tr('ref_diff_size'),
      'missing in file 2': tr('ref_missing'),
      'cannot be decoded': tr('ref_undecodable')
    };
    nodes.push(el('div', msgsMap[R.status], 'pill'));
  }

  m.replaceChildren(...nodes);
  if (isEditableView && typeof computeMapTrace === 'function') {
    const trace = computeMapTrace(T);
    if (trace) applyTraceToTable(g, trace);
  }
  updateInspector(g);
}

function startInlineEdit(td, r, c, currentVal) {
  if (T.readonly || td.querySelector('input')) return;
  const inp = el('input', undefined, 'cell-edit');
  inp.type = 'text';
  inp.inputMode = 'decimal';
  const formatted = currentVal.toFixed(T.dp);
  inp.value = formatted;
  const origText = td.textContent;
  td.textContent = '';
  td.append(inp);
  inp.focus();
  inp.select();

  let done = false;
  const finish = commit => {
    if (done) return;
    done = true;
    const raw = inp.value.trim().replace(',', '.');
    const val = Number(raw);
    if (commit && raw !== '' && Number.isFinite(val) && (raw !== formatted || val !== currentVal)) {
      edit([{ row: r, col: c, value: val }]).catch(() => { td.textContent = origText; });
    } else {
      td.textContent = origText;
    }
  };
  inp.onkeydown = e => {
    if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); finish(true); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(false); }
  };
  inp.onblur = () => finish(true);
}

// Keyboard navigation & Undo/Redo shortcuts
document.addEventListener('keydown', e => {
  const tag = document.activeElement?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

  if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'z' || e.code === 'KeyZ')) {
    e.preventDefault();
    if (e.shiftKey) $('redo').click();
    else $('undo').click();
    return;
  }
  if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || e.code === 'KeyY')) {
    e.preventDefault();
    $('redo').click();
    return;
  }

  if (!T || (activeTab !== 'edit' && activeTab !== 'side') || !T.new.length) return;
  if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'c' || e.code === 'KeyC') && !getSelection().toString()) {
    if (lastActiveGrid === 'ref' && T.ref?.values) {
      const txt = refSelectionTSV(T.ref);
      if (txt) {
        e.preventDefault();
        navigator.clipboard.writeText(txt).then(() => toast(tr('copied_sel_toast', { count: refSel.size || T.ref.values.flat().length })));
      }
      return;
    }
    if (sel.size) { e.preventDefault(); copySelection(); }
    return;
  }
  const g = document.querySelector('table.map:not(.ref-map)');
  if (!g) return;

  if ((e.key === 'Enter' || e.key === 'F2') && anchor) {
    e.preventDefault();
    const [r, c] = anchor;
    const td = g.rows[r + 1]?.cells[c + 1];
    if (td) startInlineEdit(td, r, c, T.new[r][c]);
    return;
  }

  const dirs = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
  if (dirs[e.key]) {
    e.preventDefault();
    const [dr, dc] = dirs[e.key];
    const [ar, ac] = anchor || [0, 0];
    const nr = Math.max(0, Math.min(T.new.length - 1, ar + dr));
    const nc = Math.max(0, Math.min(T.new[0].length - 1, ac + dc));
    if (!e.shiftKey) sel.clear();
    sel.add(nr + ',' + nc);
    anchor = [nr, nc];
    updateInspector(g);
    g.rows[nr + 1]?.cells[nc + 1]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
});

document.addEventListener('paste', e => {
  const tag = document.activeElement?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
  if (!T || T.readonly || (activeTab !== 'edit' && activeTab !== 'side') || !T.new.length) return;
  const txt = e.clipboardData?.getData('text/plain');
  if (txt) { e.preventDefault(); pasteText(txt); }
});

document.addEventListener('copy', e => {
  const tag = document.activeElement?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
  if (!T || getSelection().toString()) return;
  if ((activeTab === 'ref' || (activeTab === 'side' && lastActiveGrid === 'ref')) && T.ref?.values) {
    const txt = refSelectionTSV(T.ref);
    if (txt && e.clipboardData) {
      e.preventDefault();
      e.clipboardData.setData('text/plain', txt);
      toast(tr('copied_sel_toast', { count: refSel.size || T.ref.values.flat().length }));
    }
    return;
  }
  if ((activeTab !== 'edit' && activeTab !== 'side') || !T.new.length || !sel.size) return;
  const txt = selectionTSV();
  if (txt && e.clipboardData) {
    e.preventDefault();
    e.clipboardData.setData('text/plain', txt);
    toast(tr('copied_sel_toast', { count: sel.size }));
  }
});

function selectionTSV() {
  if (!T || !T.new.length || !sel.size) return '';
  const coords = [...sel].map(k => k.split(',').map(Number));
  const rMin = Math.min(...coords.map(a => a[0])), rMax = Math.max(...coords.map(a => a[0]));
  const cMin = Math.min(...coords.map(a => a[1])), cMax = Math.max(...coords.map(a => a[1]));
  const lines = [];
  for (let r = rMin; r <= rMax; r++) {
    const row = [];
    for (let c = cMin; c <= cMax; c++) {
      row.push(sel.has(r + ',' + c) ? T.new[r][c].toFixed(T.dp) : '');
    }
    lines.push(row.join('\t'));
  }
  return lines.join('\n');
}

async function copySelection() {
  if (!T || !T.new.length) return;
  if (!sel.size) return toast(tr('select_cells_toast'));
  await navigator.clipboard.writeText(selectionTSV());
  toast(tr('copied_sel_toast', { count: sel.size }));
}

function pasteText(raw) {
  if (!T || T.readonly || !T.new.length) return;
  if (!anchor && !sel.size) return toast(tr('paste_no_anchor_toast'));
  const start = anchor || [...sel][0].split(',').map(Number);
  const rows = raw.replace(/\r/g, '').trimEnd().split('\n').map(l => l.split(/\t|;/));
  const R = T.new.length, C = T.new[0].length;
  const cells = [];
  rows.forEach((line, dr) => {
    line.forEach((tok, dc) => {
      const r = start[0] + dr, c = start[1] + dc;
      if (r < 0 || r >= R || c < 0 || c >= C) return;
      const s = tok.trim().replace(',', '.');
      if (s === '') return;
      const val = Number(s);
      if (Number.isFinite(val)) cells.push({ row: r, col: c, value: val });
    });
  });
  if (!cells.length) return toast(tr('paste_empty_toast'));
  edit(cells).then(() => toast(tr('paste_applied_toast', { count: cells.length })));
}

async function pasteFromClipboard() {
  try {
    const txt = await navigator.clipboard.readText();
    pasteText(txt);
  } catch {
    toast(tr('paste_err_toast'));
  }
}

function smoothSelection() {
  if (!T || T.readonly || !T.new.length) return;
  if (!sel.size) return toast(tr('smooth_select_toast'));
  const R = T.new.length, C = T.new[0].length;
  const snap = T.new;
  const cells = [];
  for (const k of sel) {
    const [r, c] = k.split(',').map(Number);
    let sum = snap[r][c] * 2, w = 2;
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (!dr && !dc) continue;
        const nr = r + dr, nc = c + dc;
        if (nr >= 0 && nr < R && nc >= 0 && nc < C) {
          const wt = (!dr || !dc) ? 1 : 0.5;
          sum += snap[nr][nc] * wt;
          w += wt;
        }
      }
    }
    cells.push({ row: r, col: c, value: sum / w });
  }
  edit(cells);
}

function interpolateSelection() {
  if (!T || T.readonly || !T.new.length) return;
  if (sel.size < 3) return toast(tr('interp_select_toast'));
  const coords = [...sel].map(k => k.split(',').map(Number));
  const rMin = Math.min(...coords.map(a => a[0])), rMax = Math.max(...coords.map(a => a[0]));
  const cMin = Math.min(...coords.map(a => a[1])), cMax = Math.max(...coords.map(a => a[1]));
  const dr = rMax - rMin, dc = cMax - cMin;
  if (dr === 0 && dc < 2) return toast(tr('interp_select_toast'));
  if (dc === 0 && dr < 2) return toast(tr('interp_select_toast'));
  if (dr > 0 && dc > 0 && (dr < 1 || dc < 1)) return toast(tr('interp_select_toast'));

  const snap = T.new;
  const cells = [];
  if (dr === 0) {
    const v0 = snap[rMin][cMin], v1 = snap[rMin][cMax];
    for (let c = cMin + 1; c < cMax; c++) {
      if (!sel.has(rMin + ',' + c)) continue;
      const t = (c - cMin) / dc;
      cells.push({ row: rMin, col: c, value: v0 + (v1 - v0) * t });
    }
  } else if (dc === 0) {
    const v0 = snap[rMin][cMin], v1 = snap[rMax][cMin];
    for (let r = rMin + 1; r < rMax; r++) {
      if (!sel.has(r + ',' + cMin)) continue;
      const t = (r - rMin) / dr;
      cells.push({ row: r, col: cMin, value: v0 + (v1 - v0) * t });
    }
  } else {
    const v00 = snap[rMin][cMin], v01 = snap[rMin][cMax];
    const v10 = snap[rMax][cMin], v11 = snap[rMax][cMax];
    for (let r = rMin; r <= rMax; r++) {
      const ty = (r - rMin) / dr;
      for (let c = cMin; c <= cMax; c++) {
        if ((r === rMin || r === rMax) && (c === cMin || c === cMax)) continue;
        if (!sel.has(r + ',' + c)) continue;
        const tx = (c - cMin) / dc;
        const top = v00 + (v01 - v00) * tx;
        const bot = v10 + (v11 - v10) * tx;
        cells.push({ row: r, col: c, value: top + (bot - top) * ty });
      }
    }
  }
  if (!cells.length) return toast(tr('interp_select_toast'));
  edit(cells).then(() => toast(tr('interp_applied_toast', { count: cells.length })));
}

async function edit(cells) {
  const changes = [{ table_id: T.id, cells }];
  const p = await api('preview', { changes });
  await refresh(await api('apply', { changes, rev: p.rev }));
}

function wrapWithAxisArrows(gridWrap, src) {
  const xs = src.x || [], ys = src.y || [];
  const fmtRange = arr => {
    const nums = arr.filter(v => typeof v === 'number' && Number.isFinite(v));
    if (!nums.length) return '';
    return `${ax(Math.min(...nums))}–${ax(Math.max(...nums))}`;
  };
  const outer = el('div', undefined, 'map-axes-wrap');
  let xName = src.x_name || T.x_name || '';
  let yName = src.y_name || T.y_name || '';
  let xUnit = src.x_unit || T.x_unit || '';
  let yUnit = src.y_unit || T.y_unit || '';
  // Guard against XDF files where axis units/names are swapped relative to numeric ranges
  const isRpm = s => /u\/min|rpm|1\/min/i.test(s || '');
  const isLoadPct = s => /%|load|ped/i.test(s || '');
  const maxNum = arr => {
    const nums = arr.filter(v => typeof v === 'number' && Number.isFinite(v));
    return nums.length ? Math.max(...nums) : 0;
  };
  const xMax = maxNum(xs), yMax = maxNum(ys);
  if ((isRpm(yUnit) && isLoadPct(xUnit) && xMax >= 1000 && yMax < 500) ||
      (isRpm(xUnit) && isLoadPct(yUnit) && yMax >= 1000 && xMax < 500)) {
    [xUnit, yUnit] = [yUnit, xUnit];
    [xName, yName] = [yName, xName];
  }
  const xLabel = [xName, xUnit && !xName.toLowerCase().includes(xUnit.toLowerCase()) ? `(${xUnit})` : ''].filter(Boolean).join(' ');
  const yLabel = [yName, yUnit && !yName.toLowerCase().includes(yUnit.toLowerCase()) ? `(${yUnit})` : ''].filter(Boolean).join(' ');
  const hasX = xs.length > 1 && xLabel;
  const hasY = ys.length > 1 && yLabel;
  if (hasX) {
    const top = el('div', undefined, 'axis-arrow axis-x');
    if (!hasY) top.classList.add('no-y');
    top.append(el('span', '←', 'axis-arr'), el('span', xLabel, 'axis-lbl'), el('span', '→', 'axis-arr'));
    outer.append(top);
  }
  const mid = el('div', undefined, 'map-axes-mid');
  if (hasY) {
    const left = el('div', undefined, 'axis-arrow axis-y');
    left.append(el('span', '↑', 'axis-arr'), el('span', yLabel, 'axis-lbl'), el('span', '↓', 'axis-arr'));
    mid.append(left);
  }
  mid.append(gridWrap);
  outer.append(mid);
  return outer;
}
