// Track Ctrl key state for 3D graph point highlighting
let ctrlHeld = false;
const setCtrlHeld = v => {
  if (ctrlHeld === v) return;
  ctrlHeld = v;
  if (redrawGraphFn) redrawGraphFn();
};
document.addEventListener('keydown', e => {
  if (e.key === 'Control') setCtrlHeld(true);
});
document.addEventListener('keyup', e => {
  if (e.key === 'Control' || !e.ctrlKey) setCtrlHeld(false);
});
window.addEventListener('blur', () => setCtrlHeld(false));

let graphState = { yaw: -0.65, pitch: 0.55, zoom: 1 };
let graphPos = null;
try { graphPos = JSON.parse(localStorage.getItem('graphpos') || 'null'); } catch {}
const saveGraphPos = () => {
  try {
    if (graphPos) localStorage.setItem('graphpos', JSON.stringify(graphPos));
    else localStorage.removeItem('graphpos');
  } catch {}
};
let redrawGraphFn = null;
function placeInspector() {
  const insp = $('inspector');
  const gw = document.querySelector('#main .graph-wrap');
  if (!insp || !gw) return;
  if (graphPos) gw.before(insp);
  else gw.after(insp);
}
function renderGraph(t) {
  const wrap = el('div', undefined, 'graph-wrap');
  const bar = el('div', undefined, 'graph-bar');
  bar.title = tr('graph_drag_title');
  const rows = t.new.length, cols = t.new[0].length;
  const is2d = rows === 1 || cols === 1;
  const hint = el('span', tr(is2d ? 'graph_hint_2d' : 'graph_hint_3d'));
  const acts = el('div', undefined, 'graph-acts');
  if (!is2d) {
    const rst = el('button', tr('graph_reset_btn'));
    rst.onclick = () => { graphState = { yaw: -0.65, pitch: 0.55, zoom: 1 }; draw(); };
    acts.append(rst);
  }
  const dockBtn = el('button', tr('graph_dock_btn'));
  dockBtn.title = tr('graph_dock_title');
  dockBtn.hidden = !graphPos;
  dockBtn.onclick = () => {
    graphPos = null;
    saveGraphPos();
    wrap.classList.remove('floating');
    wrap.style.left = wrap.style.top = wrap.style.width = wrap.style.height = '';
    dockBtn.hidden = true;
    placeInspector();
    requestAnimationFrame(draw);
  };
  const closeBtn = el('button', '✕', 'ghost');
  closeBtn.title = tr('graph_close_title');
  closeBtn.onclick = () => {
    showGraph = false;
    try { localStorage.setItem('showgraph', '0'); } catch {}
    open_(t.id);
  };
  acts.append(dockBtn, closeBtn);
  bar.append(hint, acts);
  const cv = el('canvas', undefined, 'graph-canvas');
  wrap.append(bar, cv);

  // 8-direction Windows-style resize handles (active when floating)
  for (const dir of ['n', 's', 'e', 'w', 'nw', 'ne', 'sw', 'se']) {
    const h = el('div', undefined, 'g-rsz ' + dir);
    h.onpointerdown = e => {
      if (!graphPos) return;
      e.preventDefault();
      e.stopPropagation();
      const rect = wrap.getBoundingClientRect();
      const sx = e.clientX, sy = e.clientY;
      const oL = rect.left, oT = rect.top, oW = rect.width, oH = rect.height;
      const minW = 360, minH = 280;
      h.setPointerCapture(e.pointerId);
      h.onpointermove = m => {
        const dx = m.clientX - sx, dy = m.clientY - sy;
        let l = oL, tp = oT, w = oW, hh = oH;
        if (dir.includes('e')) w = Math.max(minW, Math.min(innerWidth - oL - 8, oW + dx));
        if (dir.includes('s')) hh = Math.max(minH, Math.min(innerHeight - oT - 8, oH + dy));
        if (dir.includes('w')) {
          const nw = Math.max(minW, Math.min(oL + oW - 8, oW - dx));
          l = oL + (oW - nw);
          w = nw;
        }
        if (dir.includes('n')) {
          const nh = Math.max(minH, Math.min(oT + oH - 8, oH - dy));
          tp = oT + (oH - nh);
          hh = nh;
        }
        graphPos = { left: Math.round(l), top: Math.round(tp), width: Math.round(w), height: Math.round(hh) };
        wrap.style.left = graphPos.left + 'px';
        wrap.style.top = graphPos.top + 'px';
        wrap.style.width = graphPos.width + 'px';
        wrap.style.height = graphPos.height + 'px';
        draw();
      };
      h.onlostpointercapture = () => { h.onpointermove = null; saveGraphPos(); };
    };
    wrap.append(h);
  }

  const applyPos = () => {
    if (!graphPos) return;
    wrap.classList.add('floating');
    const maxL = Math.max(8, innerWidth - (graphPos.width || 640) - 8);
    const maxT = Math.max(8, innerHeight - (graphPos.height || 480) - 8);
    graphPos.left = Math.max(8, Math.min(graphPos.left, maxL));
    graphPos.top = Math.max(8, Math.min(graphPos.top, maxT));
    wrap.style.left = graphPos.left + 'px';
    wrap.style.top = graphPos.top + 'px';
    if (graphPos.width) wrap.style.width = graphPos.width + 'px';
    if (graphPos.height) wrap.style.height = graphPos.height + 'px';
    dockBtn.hidden = false;
  };
  applyPos();

  bar.onpointerdown = e => {
    if (e.target.closest('button')) return;
    e.preventDefault();
    const rect = wrap.getBoundingClientRect();
    if (!graphPos) {
      graphPos = { left: rect.left, top: rect.top, width: Math.round(rect.width), height: Math.round(rect.height) };
      applyPos();
      placeInspector();
    }
    const startX = e.clientX, startY = e.clientY;
    const origL = graphPos.left, origT = graphPos.top;
    bar.setPointerCapture(e.pointerId);
    bar.onpointermove = m => {
      const r2 = wrap.getBoundingClientRect();
      graphPos.left = Math.max(8, Math.min(innerWidth - r2.width - 8, origL + (m.clientX - startX)));
      graphPos.top = Math.max(8, Math.min(innerHeight - r2.height - 8, origT + (m.clientY - startY)));
      wrap.style.left = graphPos.left + 'px';
      wrap.style.top = graphPos.top + 'px';
    };
    bar.onlostpointercapture = () => {
      bar.onpointermove = null;
      saveGraphPos();
    };
  };

  // Hardware limit clamp (from app.py view().range)
  const clampVal = v => t.range ? Math.max(t.range[0], Math.min(t.range[1], v)) : v;

  // Local working copy for smooth live drag preview before committing
  const work = t.new.map(r => r.slice());
  let lastPts = []; // [{ r, c, x, y }]
  let lastSelQuads = []; // [{ pts: [{x,y},...] }]
  let lastSelSegs = []; // [{ a: {x,y}, b: {x,y} }]
  let activeDrag = null; // { startY, span, targets: [{ r, c, startVal, curVal }] }

  const getColors = () => {
    const light = document.documentElement.dataset.theme === 'light';
    return {
      grid: light ? '#cbd5e1' : '#2d3345',
      axis: light ? '#64748b' : '#4b5563',
      text: light ? '#475569' : '#8f98b0',
      title: light ? '#0f172a' : '#e6e9f2',
      accent: light ? '#2563eb' : '#3b82f6',
      yAxis: light ? '#dc2626' : '#f87171',
      zAxis: light ? '#1d4ed8' : '#60a5fa',
      orig: '#64748b'
    };
  };

  function syncLiveTable(targets) {
    const tbl = document.querySelector('table.map:not(.ref-map)');
    if (!tbl || (activeTab !== 'edit' && activeTab !== 'side')) return;
    const flat = heatmap ? work.flat() : null;
    const mn = flat ? Math.min(...flat) : 0, mx = flat ? Math.max(...flat) : 0;
    for (const tg of targets) {
      const td = tbl.rows[tg.r + 1]?.cells[tg.c + 1];
      if (!td) continue;
      td.textContent = tg.curVal.toFixed(t.dp);
      td.classList.toggle('mod', tg.curVal !== t.old[tg.r][tg.c]);
    }
    if (heatmap) {
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const td = tbl.rows[r + 1]?.cells[c + 1];
          if (td) td.style.backgroundColor = heatColor(work[r][c], mn, mx);
        }
      }
    }
  }

  function draw() {
    const dpr = window.devicePixelRatio || 1;
    const W = Math.max(300, cv.clientWidth || 760);
    const H = Math.max(200, wrap.classList.contains('floating') ? (cv.clientHeight || 380) : 440);
    cv.width = W * dpr;
    cv.height = H * dpr;
    const ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const cl = getColors();
    lastPts = [];
    lastSelQuads = [];
    lastSelSegs = [];

    // Centered TunerPro-style title
    ctx.fillStyle = cl.title; ctx.font = 'bold 13px system-ui'; ctx.textAlign = 'center';
    ctx.fillText(t.title + (t.unit ? ` (${t.unit})` : ''), W / 2, 18);

    const activeSet = new Set(activeDrag ? activeDrag.targets.map(a => a.r + ',' + a.c) : []);

    if (is2d) {
      cv.style.cursor = activeDrag ? 'ns-resize' : 'default';
      const vals = rows === 1 ? work[0] : work.map(r => r[0]);
      const oldVals = rows === 1 ? t.old[0] : t.old.map(r => r[0]);
      const xs = rows === 1 ? t.x : t.y;
      const all = vals.concat(oldVals);
      let mn = Math.min(...all), mx = Math.max(...all);
      if (mn === mx) { mn -= 1; mx += 1; }
      const padL = 58, padR = 22, padT = 32, padB = 34;
      const gw = W - padL - padR, gh = H - padT - padB;
      const px = i => padL + (vals.length > 1 ? i / (vals.length - 1) : 0.5) * gw;
      const py = v => padT + (1 - (v - mn) / (mx - mn)) * gh;

      ctx.strokeStyle = cl.grid; ctx.lineWidth = 1; ctx.setLineDash([3, 3]);
      ctx.font = '11px system-ui'; ctx.fillStyle = cl.zAxis; ctx.textAlign = 'right';
      for (let i = 0; i <= 5; i++) {
        const val = mn + (mx - mn) * i / 5, y = py(val);
        ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(W - padR, y); ctx.stroke();
        ctx.fillText(val.toFixed(Math.min(t.dp, 2)), padL - 6, y + 4);
      }
      ctx.setLineDash([]);
      ctx.fillStyle = cl.text; ctx.textAlign = 'center';
      const step = Math.max(1, Math.ceil(xs.length / 8));
      for (let i = 0; i < xs.length; i += step) {
        ctx.fillText(String(ax(xs[i])), px(i), H - 12);
      }
      if (vals.some((v, i) => v !== oldVals[i])) {
        ctx.strokeStyle = cl.orig; ctx.lineWidth = 1.6; ctx.setLineDash([5, 4]);
        ctx.beginPath();
        oldVals.forEach((v, i) => i ? ctx.lineTo(px(i), py(v)) : ctx.moveTo(px(i), py(v)));
        ctx.stroke(); ctx.setLineDash([]);
      }
      ctx.strokeStyle = cl.accent; ctx.lineWidth = 2.4;
      ctx.beginPath();
      vals.forEach((v, i) => i ? ctx.lineTo(px(i), py(v)) : ctx.moveTo(px(i), py(v)));
      ctx.stroke();
      vals.forEach((v, i) => {
        const r = rows === 1 ? 0 : i, c = rows === 1 ? i : 0;
        const k = r + ',' + c;
        const x = px(i), y = py(v);
        lastPts.push({ r, c, x, y });
        const hot = activeSet.has(k) || sel.has(k);
        const showBlue = ctrlHeld && !t.readonly && hot;
        ctx.fillStyle = showBlue ? (activeSet.has(k) ? '#2563eb' : '#3b82f6') : (hot ? '#f59e0b' : cl.accent);
        const rad = hot ? 6 : (ctrlHeld && !t.readonly ? 4.2 : 3.5);
        ctx.beginPath(); ctx.arc(x, y, rad, 0, Math.PI * 2); ctx.fill();
        if (hot) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.6; ctx.stroke(); }
      });
      return;
    }

    // 3D surface plot (supports full overhead view up to pitch = ±π/2)
    cv.style.cursor = activeDrag ? 'ns-resize' : 'grab';
    const flat = work.flat();
    let mn = Math.min(...flat), mx = Math.max(...flat);
    if (mn === mx) { mn -= 1; mx += 1; }
    const { yaw, pitch, zoom } = graphState;
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    const scale = Math.min(W, H) * 0.44 * zoom;
    const proj = (r, c, val) => {
      const x = (c / (cols - 1)) - 0.5;
      const y = (r / (rows - 1)) - 0.5;
      const z = ((val - mn) / (mx - mn)) * 0.72 - 0.25;
      const xr = x * cy - y * sy;
      const yr = x * sy + y * cy;
      const zp = z * cp - yr * sp;
      const depth = -(z * sp + yr * cp);
      const persp = 2.6 / (2.6 + depth * 0.65);
      return { x: W / 2 + xr * scale * persp, y: H * 0.54 - zp * scale * persp, depth, z: (val - mn) / (mx - mn) };
    };

    // TunerPro-style base dashed grid (X and Y)
    ctx.strokeStyle = cl.grid; ctx.lineWidth = 0.8; ctx.setLineDash([3, 3]);
    for (let r = 0; r < rows; r++) {
      const a = proj(r, 0, mn), b = proj(r, cols - 1, mn);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
    for (let c = 0; c < cols; c++) {
      const a = proj(0, c, mn), b = proj(rows - 1, c, mn);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }

    // Back cage walls + horizontal dashed Z gridlines
    const corners = [[0, 0], [0, cols - 1], [rows - 1, cols - 1], [rows - 1, 0]];
    const cornerDepths = corners.map(([r, c]) => proj(r, c, mn).depth);
    let backIdx = 0;
    for (let i = 1; i < 4; i++) if (cornerDepths[i] > cornerDepths[backIdx]) backIdx = i;
    const prevIdx = (backIdx + 3) % 4, nextIdx = (backIdx + 1) % 4;
    const wallPairs = [[corners[prevIdx], corners[backIdx]], [corners[backIdx], corners[nextIdx]]];

    const zSteps = 5;
    for (let i = 0; i <= zSteps; i++) {
      const zv = mn + (mx - mn) * i / zSteps;
      for (const [cA, cB] of wallPairs) {
        const pa = proj(cA[0], cA[1], zv), pb = proj(cB[0], cB[1], zv);
        ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(pb.x, pb.y); ctx.stroke();
      }
    }
    ctx.setLineDash([]);
    ctx.strokeStyle = cl.axis; ctx.lineWidth = 1;
    for (const [r, c] of [corners[prevIdx], corners[backIdx], corners[nextIdx]]) {
      const b = proj(r, c, mn), top = proj(r, c, mx);
      ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(top.x, top.y); ctx.stroke();
    }

    // Z-axis tick labels on left and right vertical edges
    ctx.font = '10px system-ui'; ctx.fillStyle = cl.zAxis;
    const pLeft = proj(corners[prevIdx][0], corners[prevIdx][1], mn);
    const pRight = proj(corners[nextIdx][0], corners[nextIdx][1], mn);
    const leftEdge = pLeft.x <= pRight.x ? corners[prevIdx] : corners[nextIdx];
    const rightEdge = pLeft.x <= pRight.x ? corners[nextIdx] : corners[prevIdx];
    for (let i = 1; i <= zSteps; i++) {
      const zv = mn + (mx - mn) * i / zSteps;
      const lbl = zv.toFixed(Math.min(t.dp, 2));
      const pl = proj(leftEdge[0], leftEdge[1], zv);
      const pr = proj(rightEdge[0], rightEdge[1], zv);
      ctx.textAlign = 'right'; ctx.fillText(lbl, pl.x - 5, pl.y + 3);
      ctx.textAlign = 'left'; ctx.fillText(lbl, pr.x + 5, pr.y + 3);
    }

    // X-axis and Y-axis tick labels along base edges
    const xStep = Math.max(1, Math.ceil(cols / 8));
    const yStep = Math.max(1, Math.ceil(rows / 8));
    ctx.fillStyle = cl.text; ctx.textAlign = 'center';
    for (let c = 0; c < cols; c += xStep) {
      const p = proj(rows - 1, c, mn);
      ctx.fillText(String(ax(t.x[c])), p.x, p.y + 13);
    }
    ctx.fillStyle = cl.yAxis; ctx.textAlign = 'left';
    for (let r = 0; r < rows; r += yStep) {
      const p = proj(r, cols - 1, mn);
      ctx.fillText(String(ax(t.y[r])), p.x + 6, p.y + 4);
    }

    // Project surface points
    const pts = work.map((row, r) => row.map((v, c) => {
      const p = proj(r, c, v);
      lastPts.push({ r, c, x: p.x, y: p.y });
      return p;
    }));

    // Quads sorted back-to-front
    const quads = [];
    for (let r = 0; r < rows - 1; r++) {
      for (let c = 0; c < cols - 1; c++) {
        const p0 = pts[r][c], p1 = pts[r][c + 1], p2 = pts[r + 1][c + 1], p3 = pts[r + 1][c];
        const isSel = sel.size > 1 &&
          sel.has(r + ',' + c) &&
          sel.has(r + ',' + (c + 1)) &&
          sel.has((r + 1) + ',' + (c + 1)) &&
          sel.has((r + 1) + ',' + c);
        quads.push({
          pts: [p0, p1, p2, p3],
          depth: (p0.depth + p1.depth + p2.depth + p3.depth) / 4,
          z: (p0.z + p1.z + p2.z + p3.z) / 4,
          isSel
        });
      }
    }
    quads.sort((a, b) => b.depth - a.depth);
    const isLight = document.documentElement.dataset.theme === 'light';
    const showCtrl = ctrlHeld && !t.readonly;
    for (const q of quads) {
      const hue = (1 - q.z) * 220;
      ctx.beginPath();
      q.pts.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
      ctx.closePath();
      ctx.fillStyle = isLight
        ? `hsla(${hue}, 95%, 44%, 0.94)`
        : `hsla(${hue}, 88%, 46%, 0.92)`;
      ctx.fill();
      ctx.strokeStyle = isLight
        ? `hsla(${hue}, 80%, 22%, 0.9)`
        : `hsla(${hue}, 65%, 18%, 0.9)`;
      ctx.lineWidth = 0.9;
      ctx.stroke();

      if (q.isSel) {
        lastSelQuads.push(q);
        if (showCtrl) {
          ctx.fillStyle = isLight ? 'rgba(37, 99, 235, 0.34)' : 'rgba(59, 130, 246, 0.38)';
          ctx.fill();
          ctx.strokeStyle = isLight ? 'rgba(29, 78, 216, 0.9)' : 'rgba(96, 165, 250, 0.9)';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
      }
    }

    // Track (and draw when Ctrl is held) edges between adjacent selected cells (covers 1×N / N×1 strips too)
    if (sel.size > 1) {
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (!sel.has(r + ',' + c)) continue;
          if (c + 1 < cols && sel.has(r + ',' + (c + 1))) {
            lastSelSegs.push({ a: pts[r][c], b: pts[r][c + 1] });
          }
          if (r + 1 < rows && sel.has((r + 1) + ',' + c)) {
            lastSelSegs.push({ a: pts[r][c], b: pts[r + 1][c] });
          }
        }
      }
      if (showCtrl && lastSelSegs.length) {
        ctx.save();
        ctx.strokeStyle = isLight ? 'rgba(29, 78, 216, 0.85)' : 'rgba(96, 165, 250, 0.9)';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        for (const s of lastSelSegs) {
          ctx.moveTo(s.a.x, s.a.y);
          ctx.lineTo(s.b.x, s.b.y);
        }
        ctx.stroke();
        ctx.restore();
      }
    }

    // Draw points:
    // - When Ctrl is held (editable): all unselected points light up, selected points light up in blue on top.
    // - When Ctrl is released: all unselected points turn off; only selected cells remain lit.
    if (showCtrl) {
      ctx.fillStyle = isLight ? '#ffffff' : '#f1f5f9';
      ctx.strokeStyle = isLight ? 'rgba(15, 23, 42, 0.72)' : 'rgba(15, 23, 42, 0.88)';
      ctx.lineWidth = 1.2;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const k = r + ',' + c;
          if (sel.has(k) || activeSet.has(k)) continue;
          const hp = pts[r][c];
          ctx.beginPath(); ctx.arc(hp.x, hp.y, 3.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        }
      }
    }
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const k = r + ',' + c;
        if (!sel.has(k) && !activeSet.has(k)) continue;
        const hp = pts[r][c];
        if (showCtrl) {
          ctx.fillStyle = activeSet.has(k) ? '#2563eb' : '#3b82f6';
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.8;
          ctx.beginPath(); ctx.arc(hp.x, hp.y, activeSet.has(k) ? 6 : 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        } else {
          ctx.fillStyle = activeSet.has(k) ? '#f59e0b' : '#fbbf24';
          ctx.strokeStyle = '#fff';
          ctx.lineWidth = 1.6;
          ctx.beginPath(); ctx.arc(hp.x, hp.y, activeSet.has(k) ? 5.5 : 4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        }
      }
    }

    // Min / Max & limit footer
    ctx.fillStyle = cl.text; ctx.font = '10.5px system-ui'; ctx.textAlign = 'left';
    const lim = t.range ? ` · Limit: ${t.range[0].toFixed(Math.min(t.dp, 2))}..${t.range[1].toFixed(Math.min(t.dp, 2))}` : '';
    ctx.fillText(`Min: ${mn.toFixed(Math.min(t.dp, 2))} · Max: ${mx.toFixed(Math.min(t.dp, 2))} ${t.unit || ''}${lim}`, 10, H - 10);
  }

  redrawGraphFn = draw;

  const pointInPoly = (px, py, poly) => {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i].x, yi = poly[i].y;
      const xj = poly[j].x, yj = poly[j].y;
      if (((yi > py) !== (yj > py)) && (px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-12) + xi)) {
        inside = !inside;
      }
    }
    return inside;
  };

  const distToSeg = (px, py, a, b) => {
    const dx = b.x - a.x, dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    if (len2 === 0) return Math.hypot(px - a.x, py - a.y);
    const u = Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / len2));
    return Math.hypot(px - (a.x + u * dx), py - (a.y + u * dy));
  };

  const isInsideBlueSelection = (mx, my) => {
    for (const p of lastPts) {
      if (sel.has(p.r + ',' + p.c) && Math.hypot(p.x - mx, p.y - my) <= 18) return true;
    }
    for (const q of lastSelQuads) {
      if (pointInPoly(mx, my, q.pts)) return true;
    }
    for (const s of lastSelSegs) {
      if (distToSeg(mx, my, s.a, s.b) <= 12) return true;
    }
    return false;
  };

  const pickNearest = (mx, my) => {
    let best = null, bestD = 32;
    for (const p of lastPts) {
      const d = Math.hypot(p.x - mx, p.y - my);
      if (d < bestD) { bestD = d; best = p; }
    }
    return best;
  };

  let drag = null;
  cv.onpointerdown = e => {
    if (e.ctrlKey !== ctrlHeld) setCtrlHeld(e.ctrlKey);
    if (e.ctrlKey && !t.readonly) {
      const rect = cv.getBoundingClientRect();
      const mx = e.clientX - rect.left, my = e.clientY - rect.top;
      let coords = null;
      let refVal = null;
      if (sel.size > 1 && isInsideBlueSelection(mx, my)) {
        coords = [...sel].map(k => k.split(',').map(Number));
        const [r0, c0] = coords[0];
        refVal = work[r0][c0];
      } else {
        const hit = pickNearest(mx, my);
        if (hit) {
          const hitKey = hit.r + ',' + hit.c;
          sel = new Set([hitKey]);
          anchor = [hit.r, hit.c];
          coords = [[hit.r, hit.c]];
          refVal = work[hit.r][hit.c];
          updateInspector(document.querySelector('table.map'));
        }
      }
      if (coords) {
        const flat = work.flat();
        const mn = Math.min(...flat), mxV = Math.max(...flat);
        const span = Math.max(mxV - mn, t.range ? (t.range[1] - t.range[0]) * 0.25 : 0, Math.abs(refVal) * 0.2, 1);
        activeDrag = {
          startY: e.clientY, span,
          targets: coords.map(([r, c]) => ({ r, c, startVal: work[r][c], curVal: work[r][c] }))
        };
        const first = activeDrag.targets[0];
        hint.textContent = activeDrag.targets.length > 1
          ? `${activeDrag.targets.length} cells · Δ = 0`
          : `[${first.r}, ${first.c}] = ${first.curVal.toFixed(t.dp)} ${t.unit || ''}`;
        cv.setPointerCapture(e.pointerId);
        draw();
        return;
      }
    }
    if (!is2d) {
      drag = { x: e.clientX, y: e.clientY, yaw: graphState.yaw, pitch: graphState.pitch };
      cv.setPointerCapture(e.pointerId);
    }
  };
  cv.onpointermove = e => {
    if (activeDrag) {
      const dy = activeDrag.startY - e.clientY; // up = increase, down = decrease
      const delta = (dy / 180) * activeDrag.span;
      for (const tg of activeDrag.targets) {
        tg.curVal = clampVal(tg.startVal + delta);
        work[tg.r][tg.c] = tg.curVal;
      }
      syncLiveTable(activeDrag.targets);
      const first = activeDrag.targets[0];
      hint.textContent = activeDrag.targets.length > 1
        ? `${activeDrag.targets.length} cells · Δ = ${(delta >= 0 ? '+' : '') + delta.toFixed(t.dp)}`
        : `[${first.r}, ${first.c}] = ${first.curVal.toFixed(t.dp)} ${t.unit || ''}`;
      draw();
      return;
    }
    if (!drag) return;
    graphState.yaw = drag.yaw - (e.clientX - drag.x) * 0.008;
    graphState.pitch = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, drag.pitch + (e.clientY - drag.y) * 0.008));
    draw();
  };
  cv.onlostpointercapture = () => {
    if (activeDrag) {
      const changed = activeDrag.targets
        .filter(tg => tg.curVal !== tg.startVal)
        .map(tg => ({ row: tg.r, col: tg.c, value: tg.curVal }));
      activeDrag = null;
      hint.textContent = tr(is2d ? 'graph_hint_2d' : 'graph_hint_3d');
      if (changed.length) {
        edit(changed);
      } else {
        draw();
      }
    }
    drag = null;
  };
  if (!is2d) {
    cv.addEventListener('wheel', e => {
      e.preventDefault();
      e.stopPropagation();
      const factor = e.deltaY > 0 ? 0.9 : 1.1;
      graphState.zoom = Math.max(0.5, Math.min(3.0, graphState.zoom * factor));
      draw();
    }, { passive: false });
  }
  const ro = new ResizeObserver(() => {
    if (!cv.isConnected) { ro.disconnect(); return; }
    if (wrap.classList.contains('floating') && graphPos) {
      const r = wrap.getBoundingClientRect();
      if (r.width >= 300 && r.height >= 240) {
        graphPos.width = Math.round(r.width);
        graphPos.height = Math.round(r.height);
        saveGraphPos();
      }
    }
    draw();
  });
  ro.observe(wrap);
  requestAnimationFrame(draw);
  return wrap;
}
