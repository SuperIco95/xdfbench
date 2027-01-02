initI18n().then(async () => {
  await Promise.all([refresh(), loadChats(), loadDocs()]);
  if (!S.name) { clearView(); return; }
  try {
    const u = JSON.parse(localStorage.getItem('uistate') || 'null');
    if (!u || u.key !== `${S.name}:${S.sha256}`) return;
    openFolders.clear();
    for (const k of u.openFolders || []) openFolders.add(k);
    if (typeof u.q === 'string') $('q').value = u.q;
    $('only').checked = !!u.only;
    $('onlydiff').checked = !!(u.onlyDiff && S.ref);
    $('onlypinned').checked = !!u.onlyPinned;
    activeTab = u.activeTab || 'edit';
    list();
    if (u.tableId && S.tables.some(t => t.id === u.tableId)) await open_(u.tableId);
  } catch {}
});
