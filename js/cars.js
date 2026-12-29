// Car profiles
const KEYS = ['name', 'car', 'engine', 'turbo', 'fuel', 'mods', 'notes'];
let cars = { list: [], active: -1 }, editing = -1;
try { cars = JSON.parse(localStorage.getItem('cars')) || cars; } catch {}
const keepCars = () => { try { localStorage.setItem('cars', JSON.stringify(cars)); } catch { alert(tr('car_storage_err')); } };
function showCars() {
  $('carsel').replaceChildren(...[{ name: tr('car_none') }, ...cars.list].map((c, i) => {
    const o = el('option', c.name);
    o.value = i - 1;
    return o;
  }));
  $('carsel').value = cars.active;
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
$('carsel').onchange = () => { cars.active = +$('carsel').value; keepCars(); fresh(); };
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
