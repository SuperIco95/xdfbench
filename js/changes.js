async function openChangesDialog() {
  const chg = S.tables.filter(t => t.changed);
  const totalCells = chg.reduce((a, t) => a + t.changed, 0);
  $('chg_summary').textContent = chg.length
    ? tr('changes_summary', { tables: chg.length, cells: totalCells })
    : tr('changes_none');
  const listEl = $('chg_list');
  listEl.replaceChildren(...chg.map(t => {
    const row = el('div', undefined, 'chg-row');
    const info = el('div', undefined, 'chg-info');
    info.append(el('div', t.title, 'chg-title'), el('div', tr('changes_cells', { count: t.changed }), 'chg-meta'));
    const acts = el('div', undefined, 'chg-acts');
    const openBtn = el('button', tr('changes_open_btn'));
    openBtn.onclick = () => { $('changesdlg').close(); sel.clear(); anchor = null; activeTab = 'edit'; open_(t.id); };
    const rstBtn = el('button', tr('changes_restore_btn'), 'danger');
    rstBtn.onclick = async () => {
      if (!confirm(tr('changes_restore_confirm', { title: t.title }))) return;
      const v = await api('table/' + encodeURIComponent(t.id));
      const cells = [];
      v.new.forEach((rArr, r) => rArr.forEach((val, c) => {
        if (val !== v.old[r][c]) cells.push({ row: r, col: c, value: v.old[r][c] });
      }));
      if (cells.length) {
        const changes = [{ table_id: t.id, cells }];
        const p = await api('preview', { changes });
        await refresh(await api('apply', { changes, rev: p.rev }));
        toast(tr('changes_restored_toast', { title: t.title }));
      }
      openChangesDialog();
    };
    acts.append(openBtn, rstBtn);
    row.append(info, acts);
    return row;
  }));
  $('chg_export').disabled = !S.name;
  const rExt = cleanExt(reportCfg.ext);
  $('chg_report').disabled = !chg.length;
  $('chg_report').textContent = tr('changes_report_btn', { ext: rExt });
  if (!$('changesdlg').open) $('changesdlg').showModal();
}

async function exportChangesReport() {
  const chg = S.tables.filter(t => t.changed);
  if (!chg.length) return;
  const ext = cleanExt(reportCfg.ext);
  const low = ext.toLowerCase();
  const stamp = new Date().toISOString().replace('T', ' ').slice(0, 19);
  const totalCells = chg.reduce((a, t) => a + t.changed, 0);
  const entries = [];
  for (const t of chg) {
    const v = await api('table/' + encodeURIComponent(t.id));
    const cells = [];
    v.new.forEach((row, r) => row.forEach((val, c) => {
      const orig = v.old[r][c];
      if (val !== orig) {
        cells.push({ r, c, x: ax(v.x[c]), y: ax(v.y[r]), orig: orig.toFixed(v.dp), val: val.toFixed(v.dp), delta: ((val - orig) >= 0 ? '+' : '') + (val - orig).toFixed(v.dp) });
      }
    }));
    entries.push({ title: v.title, unit: v.unit || '', cells });
  }
  let content = '', mime = 'text/plain;charset=utf-8';
  if (low === 'csv') {
    mime = 'text/csv;charset=utf-8';
    const q = s => `"${String(s).replace(/"/g, '""')}"`;
    const lines = ['Table,Row,Col,X,Y,Original,New,Delta,Unit'];
    for (const e of entries) {
      for (const c of e.cells) lines.push([q(e.title), c.r, c.c, c.x, c.y, c.orig, c.val, c.delta, q(e.unit)].join(','));
    }
    content = lines.join('\n') + '\n';
  } else if (low === 'md') {
    mime = 'text/markdown;charset=utf-8';
    const lines = [
      `# XDF Bench Changes Report`,
      ``,
      `- **File:** ${S.name}`,
      `- **SHA-256:** \`${S.sha256}\``,
      `- **Date:** ${stamp}`,
      `- **Summary:** ${chg.length} tables modified (${totalCells} cells total)`,
      ``
    ];
    for (const e of entries) {
      lines.push(`## ${e.title}${e.unit ? ` (${e.unit})` : ''} — ${e.cells.length} cells`);
      lines.push(``);
      lines.push(`| Row | Col | X | Y | Original | New | Delta |`);
      lines.push(`| ---: | ---: | ---: | ---: | ---: | ---: | ---: |`);
      for (const c of e.cells) lines.push(`| ${c.r} | ${c.c} | ${c.x} | ${c.y} | ${c.orig} | ${c.val} | ${c.delta} |`);
      lines.push(``);
    }
    content = lines.join('\n');
  } else {
    const lines = [
      `XDF Bench Changes Report`,
      `File: ${S.name}`,
      `SHA-256: ${S.sha256}`,
      `Date: ${stamp}`,
      `Summary: ${chg.length} tables modified (${totalCells} cells total)`,
      ``
    ];
    for (const e of entries) {
      lines.push(`[${e.title}]${e.unit ? ` (${e.unit})` : ''} - ${e.cells.length} cells`);
      for (const c of e.cells) lines.push(`  [${c.r},${c.c}] X=${c.x} Y=${c.y}: ${c.orig} -> ${c.val} (${c.delta})`);
      lines.push(``);
    }
    content = lines.join('\n');
  }
  const a = el('a');
  a.href = URL.createObjectURL(new Blob([content], { type: mime }));
  a.download = S.name.replace(/\.bin$/i, '') + '_changes.' + ext;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast(tr('changes_report_toast', { ext }));
}

$('changes_btn').onclick = openChangesDialog;
$('chg_close').onclick = () => $('changesdlg').close();
$('chg_report').onclick = exportChangesReport;
$('chg_export').onclick = () => { $('changesdlg').close(); $('exp_bin').click(); };
