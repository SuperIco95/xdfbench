let docsList = [];
function renderDocsSummary() {
  const lbl = $('docs_sum_lbl');
  if (!lbl) return;
  if (!docsList.length) {
    lbl.textContent = tr('docs_menu_btn');
  } else {
    const en = docsList.filter(d => d.enabled).length;
    lbl.textContent = tr('docs_menu_count', { enabled: en, total: docsList.length });
  }
}
function renderDocs() {
  renderDocsSummary();
  const box = $('doc_list');
  if (!box) return;
  box.replaceChildren(...docsList.map(d => {
    const kind = (d.kind === 'json' || String(d.name || '').toLowerCase().endsWith('.json')) ? 'json' : 'pdf';
    const row = el('div', undefined, `doc-item ${kind}` + (d.enabled ? '' : ' off'));
    const cb = el('input');
    cb.type = 'checkbox';
    cb.checked = !!d.enabled;
    cb.title = tr('docs_use_title');
    cb.onchange = async () => {
      docsList = await api('docs/toggle', { name: d.name, enabled: cb.checked });
      renderDocs();
    };
    const badge = el('span', kind.toUpperCase(), `doc-badge ${kind}`);
    const disp = d.display_name || d.name;
    const unit = kind === 'json' ? 'ch' : 'p';
    const lbl = el('span', `${disp} (${d.pages}${unit})`, 'doc-name');
    lbl.title = `${kind.toUpperCase()} · ${disp} · ${d.name} · ${d.pages} ${kind === 'json' ? 'chunks' : 'pages'}`;
    const ren = el('button', '✎', 'ghost');
    ren.type = 'button';
    ren.title = tr('docs_rename_title');
    ren.onclick = async () => {
      const next = prompt(tr('docs_rename_prompt', { name: d.name }), disp);
      if (next === null || !next.trim()) return;
      docsList = await api('docs/rename', { name: d.name, display_name: next.trim() });
      renderDocs();
      toast(tr('docs_renamed_toast', { name: next.trim() }));
    };
    const del = el('button', '✕', 'ghost danger');
    del.type = 'button';
    del.onclick = async () => {
      if (!confirm(tr('docs_delete_confirm', { name: disp }))) return;
      docsList = await api('docs/delete', { name: d.name });
      renderDocs();
      toast(tr('docs_deleted_toast'));
    };
    row.append(cb, badge, lbl, ren, del);
    return row;
  }));
}
async function loadDocs() {
  try { docsList = await api('docs'); renderDocs(); } catch (e) { console.error(e); }
}
async function uploadDocFile(inputEl) {
  const f = inputEl.files[0];
  if (!f) return;
  const kind = f.name.toLowerCase().endsWith('.json') ? 'json' : 'pdf';
  const lbl = $('doc_add_lbl');
  lbl.textContent = tr(kind === 'json' ? 'docs_indexing_json' : 'docs_indexing');
  try {
    const res = await api('docs/upload', { name: f.name, data: await b64(f) });
    docsList = res.docs || [];
    renderDocs();
    toast(tr(res.kind === 'json' ? 'docs_indexed_json_toast' : 'docs_indexed_toast', { name: res.name, pages: res.pages }));
  } finally {
    inputEl.value = '';
    lbl.textContent = tr('docs_add_btn');
  }
}
$('doc_file').onchange = () => uploadDocFile($('doc_file'));
