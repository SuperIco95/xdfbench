// Car profiles
const KEYS = ['name', 'car', 'engine', 'turbo', 'fuel', 'mods', 'notes'];
let cars = { list: [], active: -1 }, editing = -1;
try { cars = JSON.parse(localStorage.getItem('cars')) || cars; } catch {}
const keepCars = () => { try { localStorage.setItem('cars', JSON.stringify(cars)); } catch { alert(tr('car_storage_err')); } };
const CAR_TRASH_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path><path d="M10 11v6"></path><path d="M14 11v6"></path><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"></path></svg>';
function showCars() {
  const cntEl = $('car_all_count');
  if (cntEl) cntEl.textContent = String(cars.list.length);
  const listEl = $('car_list');
  if (!listEl) return;
  if (!cars.list.length) {
    listEl.replaceChildren(el('div', tr('car_none'), 'chat-list-empty'));
    return;
  }
  const selectCar = idx => {
    if (cars.active === idx) return;
    cars.active = idx;
    keepCars();
    showCars();
    fresh();
  };
  const noneRow = el('div', undefined, 'chat-item' + (cars.active < 0 ? ' active' : ''));
  noneRow.setAttribute('role', 'button');
  noneRow.tabIndex = 0;
  noneRow.onclick = () => selectCar(-1);
  noneRow.onkeydown = e => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectCar(-1); }
  };
  const noneMain = el('div', undefined, 'chat-item-main');
  noneMain.append(el('span', tr('car_none'), 'chat-item-title'));
  noneRow.append(noneMain);

  const rows = cars.list.map((c, i) => {
    const row = el('div', undefined, 'chat-item' + (cars.active === i ? ' active' : ''));
    row.setAttribute('role', 'button');
    row.tabIndex = 0;
    row.onclick = () => selectCar(i);
    row.onkeydown = e => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectCar(i); }
    };
    const main = el('div', undefined, 'chat-item-main');
    main.append(el('span', c.name, 'chat-item-title'));
    const tag = [c.car, c.engine].filter(Boolean).join(' · ');
    if (tag) main.append(el('span', tag, 'chat-item-tag'));
    const delBtn = el('button', undefined, 'chat-item-del');
    delBtn.type = 'button';
    delBtn.title = tr('delete_btn');
    delBtn.setAttribute('aria-label', tr('delete_btn'));
    delBtn.innerHTML = CAR_TRASH_SVG;
    delBtn.onclick = e => {
      e.stopPropagation();
      if (!confirm(tr('car_delete_confirm'))) return;
      cars.list.splice(i, 1);
      if (cars.active === i) cars.active = -1;
      else if (cars.active > i) cars.active -= 1;
      keepCars();
      showCars();
      fresh();
    };
    row.append(main, delBtn);
    return row;
  });
  listEl.replaceChildren(noneRow, ...rows);
}

function fresh() {
  if (chatEntries.length) {
    openChat(null);
    $('log').append(el('p', tr('car_changed_msg'), 'pill'));
  }
}
function editCar(i) {
  editing = i;
  for (const k of KEYS) $('car_' + k).value = cars.list[i]?.[k] || '';
  $('cardel').disabled = i < 0;
}
if ($('car_all_toggle') && $('car_all_panel')) {
  $('car_all_toggle').onclick = () => {
    const open = $('car_all_panel').classList.toggle('open');
    $('car_all_toggle').setAttribute('aria-expanded', open ? 'true' : 'false');
  };
}
$('carbtn').onclick = () => { editCar(cars.active); $('cardlg').showModal(); };
$('carnew').onclick = () => { editCar(-1); $('car_name').focus(); };
$('carclose').onclick = () => $('cardlg').close();
$('carsave').onclick = () => {
  const c = Object.fromEntries(KEYS.map(k => [k, $('car_' + k).value.trim()]));
  if (!c.name) return alert(tr('car_enter_name'));
  if (editing < 0) editing = cars.list.push(c) - 1;
  else cars.list[editing] = c;
  cars.active = editing;
  keepCars(); showCars(); fresh(); $('cardlg').close();
  toast(tr('car_saved_toast'));
};
$('cardel').onclick = () => {
  if (!confirm(tr('car_delete_confirm'))) return;
  cars.list.splice(editing, 1);
  cars.active = -1;
  keepCars(); showCars(); fresh(); $('cardlg').close();
};
const carText = () => {
  const c = cars.list[cars.active];
  return c ? KEYS.filter(k => c[k]).map(k => k + ': ' + c[k]).join('\n') : '';
};
showCars();
