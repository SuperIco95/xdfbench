// Side-by-side 2D comparison & read-only File 2 selection/copy helpers
let refSel = new Set(), refAnchor = null, refDragging = false;
let refTableId = null;
let lastActiveGrid = 'edit'; // 'edit' | 'ref'

document.addEventListener('mouseup', () => { refDragging = false; });

function syncRefSelectionState() {
  const id = T?.id || null;
  if (id !== refTableId) {
    refTableId = id;
    refSel.clear();
    refAnchor = null;
    lastActiveGrid = 'edit';
  }
}

function refSelectionTSV(R) {
  if (!R?.values?.length) return '';
  if (!refSel.size) return tsv(R.values.map(r => r.map(v => v.toFixed(T.dp))));
  const coords = [...refSel].map(k => k.split(',').map(Number));
  const rMin = Math.min(...coords.map(a => a[0])), rMax = Math.max(...coords.map(a => a[0]));
  const cMin = Math.min(...coords.map(a => a[1])), cMax = Math.max(...coords.map(a => a[1]));
  const lines = [];
  for (let r = rMin; r <= rMax; r++) {
    const row = [];
    for (let c = cMin; c <= cMax; c++) {
      row.push(refSel.has(r + ',' + c) ? R.values[r][c].toFixed(T.dp) : '');
    }
    lines.push(row.join('\t'));
  }
  return lines.join('\n');
}

function updateRefHighlight(refTbl) {
  if (!refTbl) return;
  [...refTbl.rows].slice(1).forEach((trEl, i) =>
    [...trEl.cells].slice(1).forEach((td, j) => td.classList.toggle('sel', refSel.has(i + ',' + j)))
  );
}

function buildRefTable(R) {
  syncRefSelectionState();
  const refTbl = el('table', undefined, 'map ref-map');
  const flat = R.values.flat();
  const min = Math.min(...flat), max = Math.max(...flat);
  const h = refTbl.insertRow();
  h.append(el('th', 'Y \\ X'), ...R.x.map(x => el('th', ax(x))));

  const selectRect = (r1, c1, r2, c2) => {
    refSel.clear();
    for (let i = Math.min(r1, r2); i <= Math.max(r1, r2); i++)
      for (let j = Math.min(c1, c2); j <= Math.max(c1, c2); j++)
        refSel.add(i + ',' + j);
  };

  R.values.forEach((row, r) => {
    const trEl = refTbl.insertRow();
    trEl.append(el('th', ax(R.y[r])));
    row.forEach((n, c) => {
      const d = trEl.insertCell();
      const k = r + ',' + c;
      d.textContent = n.toFixed(T.dp);
      const cur = T.new?.[r]?.[c];
      d.title = cur !== undefined
        ? tr('ref_cell_tooltip', { f2: n.toFixed(T.dp), f1: cur.toFixed(T.dp) })
        : tr('ref_readonly_badge');
      if (heatmap) d.style.backgroundColor = heatColor(n, min, max);
      if (R.difference?.[r]?.[c]) d.classList.add('diff-mark');
      if (refSel.has(k)) d.classList.add('sel');

      d.onmousedown = e => {
        if (e.button !== 0) return;
        lastActiveGrid = 'ref';
        refDragging = true;
        if (e.shiftKey && refAnchor) {
          selectRect(refAnchor[0], refAnchor[1], r, c);
        } else {
          refSel = new Set([k]);
          refAnchor = [r, c];
        }
        updateRefHighlight(refTbl);
      };
      d.onmouseenter = () => {
        if (!refDragging || !refAnchor) return;
        selectRect(refAnchor[0], refAnchor[1], r, c);
        updateRefHighlight(refTbl);
      };
    });
  });
  return refTbl;
}

async function copyRefToFile1(R, all = false) {
  if (!T || T.readonly || !R?.values?.length) return;
  const maxR = T.new.length, maxC = T.new[0]?.length || 0;
  const cells = [];
  if (all) {
    for (let r = 0; r < Math.min(R.values.length, maxR); r++) {
      for (let c = 0; c < Math.min(R.values[r].length, maxC); c++) {
        cells.push({ row: r, col: c, value: R.values[r][c] });
      }
    }
  } else {
    if (!refSel.size) return toast(tr('sbs_select_ref_toast'));
    for (const k of refSel) {
      const [r, c] = k.split(',').map(Number);
      if (r >= 0 && r < maxR && c >= 0 && c < maxC && R.values[r]?.[c] !== undefined) {
        cells.push({ row: r, col: c, value: R.values[r][c] });
      }
    }
  }
  if (!cells.length) return toast(tr('sbs_no_overlap_toast'));
  await edit(cells);
  toast(tr('sbs_copied_to_f1_toast', { count: cells.length }));
}

function buildRefActions(R) {
  const acts = el('div', undefined, 'sbs-acts');
  const copyTsvBtn = el('button', tr('copy_sel_btn'));
  copyTsvBtn.onclick = async () => {
    const txt = refSelectionTSV(R);
    if (!txt) return;
    await navigator.clipboard.writeText(txt);
    toast(tr('copied_sel_toast', { count: refSel.size || R.values.flat().length }));
  };
  const copySelBtn = el('button', tr('sbs_copy_sel_btn'));
  copySelBtn.disabled = !!T.readonly;
  copySelBtn.title = tr('sbs_copy_sel_title');
  copySelBtn.onclick = () => copyRefToFile1(R, false);

  const copyAllBtn = el('button', tr('sbs_copy_all_btn'));
  copyAllBtn.disabled = !!T.readonly;
  copyAllBtn.title = tr('sbs_copy_all_title');
  copyAllBtn.onclick = () => copyRefToFile1(R, true);

  acts.append(copySelBtn, copyAllBtn, copyTsvBtn);
  return acts;
}

function buildSideBySide(editWrap, R) {
  const container = el('div', undefined, 'sbs-wrap');

  const leftPane = el('div', undefined, 'sbs-pane');
  const leftHead = el('div', undefined, 'sbs-head');
  const leftTitle = el('div', undefined, 'sbs-title');
  leftTitle.append(el('b', S.name || tr('tab_edit')), el('span', tr('sbs_editable_badge'), 'badge sbs-edit-badge'));
  leftHead.append(leftTitle);
  leftPane.append(leftHead, editWrap);

  const rightPane = el('div', undefined, 'sbs-pane ref-pane');
  const rightHead = el('div', undefined, 'sbs-head');
  const rightTitle = el('div', undefined, 'sbs-title');
  rightTitle.append(el('b', S.ref || tr('tab_ref')), el('span', tr('ref_readonly_badge'), 'badge'));
  rightHead.append(rightTitle, buildRefActions(R));
  const refWrap = el('div', undefined, 'grid-wrap');
  refWrap.append(buildRefTable(R));
  rightPane.append(rightHead, refWrap);

  container.append(leftPane, rightPane);
  return container;
}

