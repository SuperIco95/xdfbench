// CSV Log Viewer & Map Trace overlay (client-side, zero dependencies)
let logData = null; // { name, cols, rows }
let logFileRef = null;
let logTraceOn = localStorage.getItem('logtrace') !== '0';
let logMapCols = { x: '', y: '', ch1: '', ch2: '', ch3: '' };

function detectCsvDelimiter(lines) {
  const sample = lines.slice(0, 8).join('\n');
  const counts = [',', ';', '\t'].map(d => [d, (sample.split(d).length - 1)]);
  counts.sort((a, b) => b[1] - a[1]);
  return counts[0][1] > 0 ? counts[0][0] : ',';
}

function splitCsvLine(line, delim) {
  const out = [];
  let cur = '', inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQ && line[i + 1] === '"') { cur += '"'; i++; }
      else inQ = !inQ;
    } else if (ch === delim && !inQ) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function parseCsvLogText(text, name) {
  const rawLines = String(text || '').replace(/^\uFEFF/, '').replace(/\r/g, '').split('\n');
  const lines = rawLines.filter(l => {
    const t = l.trim();
    return t && !t.startsWith('#') && !t.startsWith('//');
  });
  if (lines.length < 2) return null;
  const delim = detectCsvDelimiter(lines);
  let hdrIdx = 0;
  for (let i = 0; i < Math.min(lines.length - 1, 10); i++) {
    const cells = splitCsvLine(lines[i], delim);
    const nonNum = cells.filter(c => c && !Number.isFinite(Number(c.replace(',', '.')))).length;
    if (cells.length >= 2 && nonNum >= 1) { hdrIdx = i; break; }
  }
  const cols = splitCsvLine(lines[hdrIdx], delim).map((c, idx) => c || `col_${idx + 1}`);
  const rows = [];
  for (let i = hdrIdx + 1; i < lines.length; i++) {
    const parts = splitCsvLine(lines[i], delim);
    if (parts.length < 2) continue;
    const nums = parts.map(p => {
      const s = p.replace(',', '.');
      const v = Number(s);
      return Number.isFinite(v) ? v : NaN;
    });
    if (nums.some(n => Number.isFinite(n))) rows.push(nums);
  }
  if (!rows.length) return null;
  const numCols = cols.filter((_, idx) => rows.some(r => Number.isFinite(r[idx])));
  if (!numCols.length) return null;
  return { name: name || 'log.csv', cols, numCols, rows };
}

function guessLogAxisCol(axisHint, cols, numCols) {
  if (!numCols.length) return '';
  const h = String(axisHint || '').toLowerCase();
  const patterns = [
    [['rpm', 'nmot', 'u/min', 'upm', 'speed', '1/min'], ['rpm', 'nmot', 'engine speed', 'speed']],
    [['rl', 'load', 'mg/str', 'g/s', 'maf', 'mshfm'], ['rl_w', 'rl', 'load', 'maf', 'air']],
    [['boost', 'mbar', 'hpa', 'kpa', 'psi', 'pvdk', 'pressure'], ['boost', 'pvdk', 'plsol', 'map', 'pressure']],
    [['afr', 'lambda', 'lamsoni', 'lamfa'], ['afr', 'lambda', 'lam']],
    [['ign', 'zw', 'timing', 'deg', 'kw'], ['zwist', 'zw', 'ign', 'timing', 'advance']],
    [['tps', 'wped', 'dk', 'throttle', '%'], ['wped', 'tps', 'throttle', 'dk']],
    [['temp', 'tmot', 'tans', 'iat', 'ect', '°c'], ['tmot', 'tans', 'iat', 'ect', 'temp']],
    [['volt', 'ub', 'v'], ['ub', 'volt', 'batt']],
  ];
  for (const [axisKeys, colKeys] of patterns) {
    if (axisKeys.some(k => h.includes(k))) {
      const hit = numCols.find(c => colKeys.some(ck => c.toLowerCase().includes(ck)));
      if (hit) return hit;
    }
  }
  return '';
}

function autoPickLogCols() {
  if (!logData) return;
  const nc = logData.numCols;
  if (!logMapCols.x || !nc.includes(logMapCols.x)) {
    logMapCols.x = guessLogAxisCol('rpm', logData.cols, nc) || nc[0] || '';
  }
  if (!logMapCols.y || !nc.includes(logMapCols.y)) {
    logMapCols.y = guessLogAxisCol('load', logData.cols, nc) || nc[1] || nc[0] || '';
  }
  if (!logMapCols.ch1 || !nc.includes(logMapCols.ch1)) {
    logMapCols.ch1 = guessLogAxisCol('afr', logData.cols, nc) || guessLogAxisCol('boost', logData.cols, nc) || nc[0] || '';
  }
  if (logMapCols.ch2 && !nc.includes(logMapCols.ch2)) logMapCols.ch2 = '';
  if (logMapCols.ch3 && !nc.includes(logMapCols.ch3)) logMapCols.ch3 = '';
}

function syncLogUI(file) {
  const has = !!file;
  const logLbl = $('log_file_lbl');
  if (logLbl) {
    logLbl.querySelector('span').textContent = has ? file.name : tr('log_pick_lbl');
    logLbl.classList.toggle('has-file', has);
  }
  if (!has && $('log_file')) $('log_file').value = '';
}

async function loadLogFromFile(file) {
  if (!file) {
    logData = null;
    logFileRef = null;
    logMapCols = { x: '', y: '', ch1: '', ch2: '', ch3: '' };
    syncLogUI(null);
    if (T) open_(T.id);
    if ($('logdlg')?.open) renderLogDialog();
    return;
  }
  const text = await file.text();
  const parsed = parseCsvLogText(text, file.name);
  if (!parsed) {
    logData = null;
    logFileRef = null;
    syncLogUI(null);
    toast(tr('log_parse_err'));
    if ($('logdlg')?.open) renderLogDialog();
    return;
  }
  logData = parsed;
  logFileRef = file;
  logMapCols = { x: '', y: '', ch1: '', ch2: '', ch3: '' };
  autoPickLogCols();
  syncLogUI(file);
  toast(tr('log_loaded_toast', { name: parsed.name, rows: parsed.rows.length }));
  if (T) open_(T.id);
  if ($('logdlg')?.open) renderLogDialog();
}

function nearestIdx(arr, val) {
  let best = 0, bestD = Infinity;
  for (let i = 0; i < arr.length; i++) {
    const num = Number(arr[i]);
    if (!Number.isFinite(num)) continue;
    const d = Math.abs(num - val);
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}

function computeMapTrace(table) {
  if (!logData || !logTraceOn || !table || !table.new.length) return null;
  const R = table.new.length, C = table.new[0]?.length || 0;
  if (R * C < 2) return null;
  const xNum = table.x.every(v => Number.isFinite(Number(v)));
  const yNum = table.y.every(v => Number.isFinite(Number(v)));
  if (C > 1 && !xNum) return null;
  if (R > 1 && !yNum) return null;

  const xCol = logMapCols.x;
  const yCol = logMapCols.y;
  const xi = C > 1 ? logData.cols.indexOf(xCol) : -1;
  const yi = R > 1 ? logData.cols.indexOf(yCol) : -1;
  if ((C > 1 && xi < 0) || (R > 1 && yi < 0)) return null;

  const hits = Array.from({ length: R }, () => new Array(C).fill(0));
  let maxHit = 0, totalHits = 0;
  for (const row of logData.rows) {
    let c = 0, r = 0;
    if (C > 1) {
      const xv = row[xi];
      if (!Number.isFinite(xv)) continue;
      c = nearestIdx(table.x, xv);
    }
    if (R > 1) {
      const yv = row[yi];
      if (!Number.isFinite(yv)) continue;
      r = nearestIdx(table.y, yv);
    }
    hits[r][c]++;
    totalHits++;
    if (hits[r][c] > maxHit) maxHit = hits[r][c];
  }
  return maxHit > 0 ? { hits, maxHit, totalHits } : null;
}

function applyTraceToTable(tableEl, trace) {
  if (!tableEl || !trace) return;
  const { hits, maxHit } = trace;
  const light = document.documentElement.dataset.theme === 'light';
  hits.forEach((row, r) => {
    row.forEach((cnt, c) => {
      if (!cnt) return;
      const td = tableEl.rows[r + 1]?.cells[c + 1];
      if (!td) return;
      td.classList.add('trace-hit');
      const alpha = 0.08 + 0.32 * (cnt / maxHit);
      if (!heatmap) {
        td.style.backgroundColor = light
          ? `rgba(16, 185, 129, ${alpha.toFixed(3)})`
          : `rgba(16, 185, 129, ${(alpha * 0.9).toFixed(3)})`;
      }
      const badge = el('span', `×${cnt}`, 'trace-badge');
      td.append(badge);
      td.title = (td.title ? td.title + ' | ' : '') + tr('log_trace_tip', { count: cnt });
    });
  });
}

function drawLogChart() {
  const cv = $('log_canvas');
  const statsBox = $('log_stats');
  if (!cv || !statsBox) return;
  const ctx = cv.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  const rect = cv.getBoundingClientRect();
  const w = Math.max(260, Math.round(rect.width || 620));
  const h = Math.max(160, Math.round(rect.height || 220));
  cv.width = w * dpr;
  cv.height = h * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  statsBox.replaceChildren();

  if (!logData) return;
  const light = document.documentElement.dataset.theme === 'light';
  const gridCol = light ? 'rgba(15,23,42,0.1)' : 'rgba(255,255,255,0.08)';
  const txtCol = light ? '#475569' : '#94a3b8';
  const palette = ['#3b82f6', '#10b981', '#f59e0b'];
  const picked = [logMapCols.ch1, logMapCols.ch2, logMapCols.ch3].filter((c, i, a) => c && a.indexOf(c) === i);
  if (!picked.length) return;

  const padL = 10, padR = 10, padT = 10, padB = 22;
  const pw = w - padL - padR, ph = h - padT - padB;
  ctx.strokeStyle = gridCol;
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    const y = padT + (ph * i) / 4;
    ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(padL + pw, y); ctx.stroke();
  }

  const n = logData.rows.length;
  picked.forEach((colName, sIdx) => {
    const ci = logData.cols.indexOf(colName);
    if (ci < 0) return;
    const vals = logData.rows.map(r => r[ci]);
    const valid = vals.filter(v => Number.isFinite(v));
    if (!valid.length) return;
    const mn = Math.min(...valid), mx = Math.max(...valid);
    const avg = valid.reduce((a, b) => a + b, 0) / valid.length;
    const span = mx - mn || 1;
    const col = palette[sIdx % palette.length];

    ctx.strokeStyle = col;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    let started = false;
    for (let i = 0; i < n; i++) {
      const v = vals[i];
      if (!Number.isFinite(v)) { started = false; continue; }
      const x = padL + (n > 1 ? (i / (n - 1)) * pw : pw / 2);
      const y = padT + ph - ((v - mn) / span) * ph;
      if (!started) { ctx.moveTo(x, y); started = true; }
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    const pill = el('span', undefined, 'log-stat-pill');
    const sw = el('span', undefined, 'log-swatch');
    sw.style.background = col;
    pill.append(sw, el('b', colName), `  min ${mn.toFixed(2)} · avg ${avg.toFixed(2)} · max ${mx.toFixed(2)}`);
    statsBox.append(pill);
  });

  ctx.fillStyle = txtCol;
  ctx.font = '11px system-ui';
  ctx.textAlign = 'left';
  ctx.fillText('0', padL, h - 6);
  ctx.textAlign = 'right';
  ctx.fillText(String(n - 1), padL + pw, h - 6);
}

function fillLogSelect(selEl, cols, val, allowEmpty) {
  const opts = allowEmpty ? [{ v: '', l: '—' }] : [];
  for (const c of cols) opts.push({ v: c, l: c });
  selEl.replaceChildren(...opts.map(o => {
    const opt = el('option', o.l);
    opt.value = o.v;
    return opt;
  }));
  selEl.value = val || '';
}

function renderLogDialog() {
  const body = $('log_body');
  const empty = $('log_empty');
  if (!logData) {
    empty.hidden = false;
    body.hidden = true;
    return;
  }
  empty.hidden = true;
  body.hidden = false;
  $('log_meta').replaceChildren(
    el('span', `${tr('log_file_lbl')}: `, 'pill'),
    el('span', `${tr('log_rows_lbl')}: `, 'pill'),
    el('span', `${tr('log_cols_lbl')}: `, 'pill')
  );
  const pills = $('log_meta').children;
  pills[0].append(el('b', logData.name));
  pills[1].append(el('b', String(logData.rows.length)));
  pills[2].append(el('b', String(logData.numCols.length)));

  $('log_trace_chk').checked = logTraceOn;
  fillLogSelect($('log_x_col'), logData.numCols, logMapCols.x, false);
  fillLogSelect($('log_y_col'), logData.numCols, logMapCols.y, false);
  fillLogSelect($('log_ch1'), logData.numCols, logMapCols.ch1, false);
  fillLogSelect($('log_ch2'), logData.numCols, logMapCols.ch2, true);
  fillLogSelect($('log_ch3'), logData.numCols, logMapCols.ch3, true);
  requestAnimationFrame(drawLogChart);
}

function openLogViewer() {
  renderLogDialog();
  $('logdlg').showModal();
  if (logData) requestAnimationFrame(drawLogChart);
}

$('log_btn').onclick = openLogViewer;
$('log_close').onclick = () => $('logdlg').close();
$('log_clear').onclick = () => {
  loadLogFromFile(null);
};
$('log_file').onchange = async e => {
  const f = e.target.files[0];
  if (!f) return;
  await loadLogFromFile(f);
};
$('log_trace_chk').onchange = () => {
  logTraceOn = $('log_trace_chk').checked;
  try { localStorage.setItem('logtrace', logTraceOn ? '1' : '0'); } catch {}
  if (T) open_(T.id);
};
for (const [id, key, redrawMap] of [
  ['log_x_col', 'x', true],
  ['log_y_col', 'y', true],
  ['log_ch1', 'ch1', false],
  ['log_ch2', 'ch2', false],
  ['log_ch3', 'ch3', false],
]) {
  $(id).onchange = () => {
    logMapCols[key] = $(id).value;
    drawLogChart();
    if (redrawMap && T) open_(T.id);
  };
}
