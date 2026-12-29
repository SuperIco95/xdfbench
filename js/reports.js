let lastParsedReport = null;
function splitCSVLine(line) {
  const out = [];
  let cur = '', inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQ) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') inQ = false;
      else cur += ch;
    } else {
      if (ch === '"') inQ = true;
      else if (ch === ',') { out.push(cur); cur = ''; }
      else cur += ch;
    }
  }
  out.push(cur);
  return out;
}

function parseChangesReport(raw) {
  const text = String(raw || '').replace(/^\uFEFF/, '').replace(/\r/g, '');
  const lines = text.split('\n');
  const meta = { file: '', sha: '', date: '' };
  const map = new Map();
  const getTable = (title, unit = '') => {
    const key = title + '\0' + unit;
    if (!map.has(key)) map.set(key, { title, unit, cells: [] });
    return map.get(key);
  };

  // Detect CSV format
  const firstNonEmpty = lines.find(l => l.trim()) || '';
  if (/^Table,Row,Col,X,Y,Original,New,Delta/i.test(firstNonEmpty.trim())) {
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i].trim();
      if (!l || /^Table,Row,Col,/i.test(l)) continue;
      const p = splitCSVLine(l);
      if (p.length < 8) continue;
      getTable(p[0], p[8] || '').cells.push({
        r: p[1], c: p[2], x: p[3], y: p[4], orig: p[5], val: p[6], delta: p[7]
      });
    }
    return { meta, tables: [...map.values()] };
  }

  let cur = null;
  for (const line of lines) {
    const s = line.trim();
    if (!s) continue;
    let m;
    // Metadata (TXT or Markdown)
    if ((m = s.match(/^(?:-\s*\*\*)?File:(?:\*\*)?\s*(.+)$/i))) { meta.file = m[1].trim(); continue; }
    if ((m = s.match(/^(?:-\s*\*\*)?SHA-256:(?:\*\*)?\s*`?([^`]+)`?$/i))) { meta.sha = m[1].trim(); continue; }
    if ((m = s.match(/^(?:-\s*\*\*)?Date:(?:\*\*)?\s*(.+)$/i))) { meta.date = m[1].trim(); continue; }
    // Markdown section header: ## Title (unit) — N cells
    if ((m = s.match(/^##\s+(.+?)(?:\s+\(([^)]*)\))?\s+[—–-]\s+\d+\s+cells?$/i))) {
      cur = getTable(m[1].trim(), (m[2] || '').trim()); continue;
    }
    // TXT section header: [Title] (unit) - N cells
    if ((m = s.match(/^\[(.+?)\](?:\s+\(([^)]*)\))?\s+-\s+\d+\s+cells?$/i))) {
      cur = getTable(m[1].trim(), (m[2] || '').trim()); continue;
    }
    // Markdown table row: | r | c | x | y | orig | val | delta |
    if (cur && s.startsWith('|') && s.endsWith('|')) {
      const p = s.slice(1, -1).split('|').map(x => x.trim());
      if (p.length >= 7 && !isNaN(Number(p[0])) && !isNaN(Number(p[1]))) {
        cur.cells.push({ r: p[0], c: p[1], x: p[2], y: p[3], orig: p[4], val: p[5], delta: p[6] });
      }
      continue;
    }
    // TXT cell row: [r,c] X=... Y=...: orig -> val (delta)
    if (cur && (m = s.match(/^\[(\d+),\s*(\d+)\]\s+X=(\S+)\s+Y=(\S+):\s+(\S+)\s*->\s*(\S+)\s*\(([^)]+)\)$/))) {
      cur.cells.push({ r: m[1], c: m[2], x: m[3], y: m[4], orig: m[5], val: m[6], delta: m[7] });
    }
  }
  return { meta, tables: [...map.values()].filter(t => t.cells.length) };
}

function summarizeTableCells(cells) {
  let up = 0, dn = 0, mn = Infinity, mx = -Infinity, sum = 0, count = 0;
  for (const c of cells) {
    const d = parseFloat(String(c.delta).replace(',', '.'));
    if (!Number.isFinite(d)) continue;
    if (d > 0) up++; else if (d < 0) dn++;
    if (d < mn) mn = d;
    if (d > mx) mx = d;
    sum += d; count++;
  }
  const fmt = n => (n >= 0 ? '+' : '') + (+n.toFixed(4));
  return { up, dn, min: count ? fmt(mn) : '0', max: count ? fmt(mx) : '0', avg: count ? fmt(sum / count) : '0' };
}

function formatSummaryText(parsed) {
  const totalCells = parsed.tables.reduce((a, t) => a + t.cells.length, 0);
  const lines = [tr('rep_dlg_title')];
  if (parsed.meta.file) lines.push(`${tr('rep_file_lbl')}: ${parsed.meta.file}`);
  if (parsed.meta.date) lines.push(`${tr('rep_date_lbl')}: ${parsed.meta.date}`);
  if (parsed.meta.sha) lines.push(`${tr('rep_sha_lbl')}: ${parsed.meta.sha}`);
  lines.push(`${tr('rep_tables_lbl')}: ${parsed.tables.length} | ${tr('rep_cells_lbl')}: ${totalCells}`);
  lines.push('');
  for (const t of parsed.tables) {
    const st = summarizeTableCells(t.cells);
    const parts = [tr('changes_cells', { count: t.cells.length })];
    if (st.up) parts.push(tr('rep_delta_up', { n: st.up }));
    if (st.dn) parts.push(tr('rep_delta_dn', { n: st.dn }));
    parts.push(tr('rep_delta_range', { min: st.min, max: st.max }));
    parts.push(tr('rep_avg_lbl', { avg: st.avg }));
    lines.push(`• ${t.title}${t.unit ? ` (${t.unit})` : ''}: ${parts.join(', ')}`);
  }
  return lines.join('\n');
}

function renderReportSummary(parsed, rawText) {
  const body = $('rep_body');
  if (!parsed.tables.length) {
    lastParsedReport = null;
    $('rep_copy').disabled = true;
    const msg = el('p', tr('rep_raw_lbl'), 'chg-summary');
    const pre = el('pre', rawText, 'rep-raw');
    body.replaceChildren(msg, pre);
    return;
  }
  lastParsedReport = parsed;
  $('rep_copy').disabled = false;

  const totalCells = parsed.tables.reduce((a, t) => a + t.cells.length, 0);
  const metaRow = el('div', undefined, 'rep-meta');
  const addMeta = (lbl, val) => {
    const p = el('span', `${lbl}: `, 'pill');
    p.append(el('b', String(val)));
    metaRow.append(p);
  };
  if (parsed.meta.file) addMeta(tr('rep_file_lbl'), parsed.meta.file);
  if (parsed.meta.date) addMeta(tr('rep_date_lbl'), parsed.meta.date);
  if (parsed.meta.sha) addMeta(tr('rep_sha_lbl'), parsed.meta.sha);
  addMeta(tr('rep_tables_lbl'), parsed.tables.length);
  addMeta(tr('rep_cells_lbl'), totalCells);

  const nodes = [metaRow];
  for (const t of parsed.tables) {
    const st = summarizeTableCells(t.cells);
    const det = el('details', undefined, 'rep-card');
    const sum = el('summary');
    const head = el('div', undefined, 'rep-head');
    head.append(el('span', `${t.title}${t.unit ? ` (${t.unit})` : ''}`, 'rep-title'));
    head.append(el('span', tr('changes_cells', { count: t.cells.length }), 'badge mod'));

    const stats = el('div', undefined, 'rep-stats');
    if (st.up) stats.append(el('span', tr('rep_delta_up', { n: st.up }), 'rep-up'));
    if (st.dn) stats.append(el('span', tr('rep_delta_dn', { n: st.dn }), 'rep-dn'));
    stats.append(el('span', tr('rep_delta_range', { min: st.min, max: st.max })));
    stats.append(el('span', tr('rep_avg_lbl', { avg: st.avg })));
    sum.append(head, stats);

    const tblWrap = el('div', undefined, 'rep-tbl-wrap');
    const tbl = el('table', undefined, 'rep-tbl');
    const hr = tbl.insertRow();
    for (const h of [tr('rep_col_row'), tr('rep_col_col'), 'X', 'Y', tr('rep_col_orig'), tr('rep_col_new'), tr('rep_col_delta')]) {
      hr.append(el('th', h));
    }
    for (const c of t.cells) {
      const trEl = tbl.insertRow();
      const dNum = parseFloat(String(c.delta).replace(',', '.'));
      const dCell = el('td', c.delta, dNum > 0 ? 'rep-up' : dNum < 0 ? 'rep-dn' : '');
      trEl.append(el('td', c.r), el('td', c.c), el('td', c.x), el('td', c.y), el('td', c.orig), el('td', c.val), dCell);
    }
    tblWrap.append(tbl);
    det.append(sum, tblWrap);
    nodes.push(det);
  }
  body.replaceChildren(...nodes);
}

$('rep_btn').onclick = () => $('reportdlg').showModal();
$('rep_close').onclick = () => $('reportdlg').close();
$('rep_file').onchange = async () => {
  const f = $('rep_file').files[0];
  $('rep_file_lbl').querySelector('span').textContent = f ? f.name : tr('rep_pick_lbl');
  $('rep_file_lbl').classList.toggle('has-file', !!f);
  if (!f) return;
  const txt = await f.text();
  renderReportSummary(parseChangesReport(txt), txt);
};
$('rep_copy').onclick = async () => {
  if (!lastParsedReport) return;
  await navigator.clipboard.writeText(formatSummaryText(lastParsedReport));
  toast(tr('rep_copied_toast'));
};
