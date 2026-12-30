/* Export to JSON and selective diff-based Import JSON dialog */
(() => {
  let pendingData = null;
  let pendingDiff = null;

  const dlg = $('jsonimpdlg');
  const fileIn = $('imp_json_file');
  const listEl = $('json_imp_list');
  const sumEl = $('json_imp_summary');
  const warnEl = $('json_imp_warn');
  const skipEl = $('json_imp_skipped');
  const applyBtn = $('json_imp_apply');

  const getChecks = () => [...listEl.querySelectorAll('input[type="checkbox"][data-tid]')];

  function updateApplyState() {
    const checked = getChecks().filter(c => c.checked);
    const cellCount = checked.reduce((a, c) => a + Number(c.dataset.count || 0), 0);
    applyBtn.disabled = !checked.length;
    applyBtn.textContent = tr('json_imp_apply_count', { tables: checked.length, cells: cellCount });
  }

  function renderPreview(diff) {
    sumEl.textContent = tr('json_imp_summary', {
      tables: diff.tables.length,
      cells: diff.total_cells,
      fmt: diff.format === 'full' ? 'full JSON' : 'patch JSON',
    });

    const warns = [];
    if (diff.sha256_mismatch) {
      warns.push(tr('json_imp_sha_warn', { src: diff.source_bin || '?', srcSha: diff.source_sha256, curSha: diff.current_sha256 }));
    }
    const oldMm = diff.tables.reduce((a, t) => a + (t.old_mismatches || 0), 0);
    if (oldMm > 0) {
      warns.push(tr('json_imp_old_warn', { count: oldMm }));
    }
    warnEl.hidden = !warns.length;
    warnEl.textContent = warns.join(' ');

    listEl.innerHTML = '';
    if (!diff.tables.length) {
      listEl.append(el('p', tr('json_imp_no_changes'), 'rep-empty'));
    } else {
      for (const t of diff.tables) {
        const card = el('div', undefined, 'json-imp-card');
        const head = el('div', undefined, 'json-imp-head');
        const chk = el('input');
        chk.type = 'checkbox';
        chk.checked = true;
        chk.dataset.tid = t.id;
        chk.dataset.count = String(t.count);
        chk.onchange = updateApplyState;

        const titleWrap = el('label', undefined, 'json-imp-title');
        titleWrap.append(chk, el('b', t.title), el('span', ` (${t.id})`, 'muted'));

        const meta = el('span', tr('json_imp_table_meta', { count: t.count, size: t.size }), 'json-imp-meta');
        const toggle = el('button', '▸', 'ghost json-imp-toggle');
        toggle.type = 'button';

        head.append(titleWrap, meta, toggle);
        card.append(head);

        const body = el('div', undefined, 'json-imp-cells');
        body.hidden = true;
        const maxShow = 60;
        for (const c of t.cells.slice(0, maxShow)) {
          const line = el('div', undefined, 'json-imp-cell-row' + (c.old_mismatch ? ' is-warn' : ''));
          const coord = `[${c.y}, ${c.x}]`;
          const delta = c.value - c.current;
          const dStr = (delta >= 0 ? '+' : '') + Number(delta.toFixed(4));
          line.textContent = `${coord}: ${c.current} → ${c.value} (${dStr})${t.unit ? ' ' + t.unit : ''}${c.old_mismatch ? ' ⚠' : ''}`;
          body.append(line);
        }
        if (t.cells.length > maxShow) {
          body.append(el('div', tr('json_imp_more_cells', { more: t.cells.length - maxShow }), 'muted'));
        }
        toggle.onclick = () => {
          body.hidden = !body.hidden;
          toggle.textContent = body.hidden ? '▸' : '▾';
        };
        card.append(body);
        listEl.append(card);
      }
    }

    if (diff.skipped && diff.skipped.length) {
      skipEl.hidden = false;
      skipEl.textContent = tr('json_imp_skipped', {
        items: diff.skipped.map(s => `${s.title || s.ref} (${s.reason})`).join('; '),
      });
    } else {
      skipEl.hidden = true;
      skipEl.textContent = '';
    }

    updateApplyState();
  }

  const expJsonBtn = $('exp_json');
  if (expJsonBtn) {
    expJsonBtn.onclick = async () => {
      closeExpMenu();
      if (!S.name) return;
      try {
        toast(tr('export_json_busy'));
        const blob = await api('export/json', {});
        const a = el('a');
        a.href = URL.createObjectURL(blob);
        a.download = S.name.replace(/\.bin$/i, '') + '_tables.json';
        a.click();
        toast(tr('export_json_done'));
      } catch (e) {
        toast(e.message || String(e), true);
      }
    };
  }

  const impJsonBtn = $('imp_json');
  if (impJsonBtn && fileIn) {
    impJsonBtn.onclick = () => {
      closeExpMenu();
      if (!S.name) return;
      fileIn.value = '';
      fileIn.click();
    };
    fileIn.onchange = async () => {
      const f = fileIn.files && fileIn.files[0];
      if (!f) return;
      try {
        const text = await f.text();
        const data = JSON.parse(text);
        const diff = await api('import/json/preview', { data });
        pendingData = data;
        pendingDiff = diff;
        renderPreview(diff);
        dlg.showModal();
      } catch (e) {
        toast(e.message || String(e), true);
      }
    };
  }

  $('json_imp_all').onclick = () => {
    getChecks().forEach(c => { c.checked = true; });
    updateApplyState();
  };
  $('json_imp_none').onclick = () => {
    getChecks().forEach(c => { c.checked = false; });
    updateApplyState();
  };
  $('json_imp_close').onclick = () => dlg.close();

  applyBtn.onclick = async () => {
    if (!pendingData || !pendingDiff) return;
    const ids = getChecks().filter(c => c.checked).map(c => c.dataset.tid);
    if (!ids.length) return;
    try {
      applyBtn.disabled = true;
      const nextState = await api('import/json/apply', {
        rev: pendingDiff.rev,
        data: pendingData,
        table_ids: ids,
      });
      dlg.close();
      await refresh(nextState);
      toast(tr('json_imp_done', { tables: ids.length }));
    } catch (e) {
      toast(e.message || String(e), true);
      updateApplyState();
    }
  };
})();
