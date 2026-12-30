/* Export dropdown menu (.bin and .xlsx) */
const expWrap = $('exp_wrap');
const expBtn = $('exp');
const expMenu = $('exp_menu');

const closeExpMenu = () => {
  if (expMenu) expMenu.hidden = true;
};

if (expBtn && expMenu) {
  expBtn.onclick = e => {
    e.stopPropagation();
    if (expBtn.disabled) return;
    expMenu.hidden = !expMenu.hidden;
  };
  document.addEventListener('click', e => {
    if (expWrap && !expWrap.contains(e.target)) closeExpMenu();
  });
}

$('exp_bin').onclick = async () => {
  closeExpMenu();
  const chg = S.tables.filter(t => t.changed);
  const totalCells = chg.reduce((a, t) => a + t.changed, 0);
  if (!confirm(tr('export_checksum_confirm', { tables: chg.length, cells: totalCells }))) return;
  const a = el('a');
  a.href = URL.createObjectURL(await api('export', { ack: true }));
  a.download = S.name.replace(/\.bin$/i, '') + '_modified.bin';
  a.click();
  if (reportCfg.enabled && chg.length) await exportChangesReport();
};

$('exp_xlsx').onclick = async () => {
  closeExpMenu();
  if (!S.name) return;
  try {
    toast(tr('export_xlsx_busy'));
    const blob = await api('export/excel', {});
    const a = el('a');
    a.href = URL.createObjectURL(blob);
    a.download = S.name.replace(/\.bin$/i, '') + '_tables.xlsx';
    a.click();
    toast(tr('export_xlsx_done'));
  } catch (e) {
    toast(e.message || String(e), true);
  }
};

