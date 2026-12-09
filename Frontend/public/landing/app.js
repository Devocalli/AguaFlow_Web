const $ = id => document.getElementById(id);
const number = new Intl.NumberFormat('es-MX');
const money = cents => '$' + number.format(cents / 100);

const orders = {
  individual: {homes: [{name:'Tu hogar', liters:5000}], capacity:'5000', zone:'central', rate:'fixed', budget:'1000', serial:1},
  vecinal: {homes: [{name:'Hogar 1 (Tú · Organizador)', liters:2500}, {name:'Hogar 2', liters:2500}], capacity:'5000', zone:'central', rate:'fixed', budget:'1000', serial:2}
};
let mode = 'individual';

function buildRows() {
  const order = orders[mode];
  $('homes').replaceChildren();
  order.homes.forEach((home, index) => {
    const row = document.createElement('div');
    row.className = 'home';
    row.innerHTML = '<label><span></span><output></output></label><input type="range" min="0" step="100"><small></small>';
    const slider = row.querySelector('input');
    slider.id = 'litros-' + index;
    slider.max = order.capacity;
    slider.value = home.liters;
    row.querySelector('label').htmlFor = slider.id;
    row.querySelector('span').textContent = home.name;
    slider.addEventListener('input', () => { home.liters = Number(slider.value); calculate(); });
    if (mode === 'vecinal' && index > 0) {
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = 'Quitar ' + home.name.toLowerCase();
      remove.onclick = () => { order.homes.splice(index, 1); buildRows(); $('add').focus(); };
      row.append(remove);
    }
    $('homes').append(row);
  });
  calculate();
}
function calculate() {
  $('published').hidden = true;
  const order = orders[mode];
  const sum = order.homes.reduce((n,h) => n + h.liters, 0);
  const flexible = order.rate === 'offer';
  const base = (Number(order.capacity) / 5000 * 750 + (order.zone === 'central' ? 250 : 400)) * 100;
  const valid = !flexible || $('budget').validity.valid;
  const cents = flexible ? Number(order.budget) * 100 : base;
  $('offer-field').hidden = !flexible;
  const reference = money(base) + ' MXN';
  const appeal = cents < base * .85 ? 'Atractivo bajo' : cents < base ? 'Atractivo medio' : 'Atractivo alto';
  $('rate-detail').textContent = flexible
    ? (valid ? appeal + '. ' : '') + 'Referencia de la zona: ' + reference + '. Indicador simulado según tu oferta. La aceptación depende del pipero.'
    : 'Tarifa base simulada para esta capacidad y zona: ' + reference + '. Asignación según disponibilidad.';
  let cumulative = 0;
  [...$('homes').children].forEach((row,i) => {
    const previous = cumulative;
    cumulative += order.homes[i].liters;
    const share = sum ? Math.round(cents*cumulative/sum) - Math.round(cents*previous/sum) : 0;
    row.querySelector('output').textContent = number.format(order.homes[i].liters) + ' L';
    row.querySelector('small').textContent = mode === 'individual' ? 'Litros solicitados para tu cisterna' : 'Aporte estimado: ' + (valid && sum ? money(share) + ' MXN' : 'pendiente');
  });
  const gap = Number(order.capacity) - sum;
  const status = gap > 0 ? 'Quedan ' + number.format(gap) + ' L de capacidad.' : gap < 0 ? 'La solicitud supera la capacidad por ' + number.format(-gap) + ' L.' : 'Capacidad de la pipa completa.';
  $('total').textContent = number.format(sum) + ' L solicitados. ' + status + (valid ? '' : ' Escribe un tope entero entre 1 y 100,000 MXN.');
  $('cost').textContent = (flexible ? 'Oferta total: ' : 'Tarifa total: ') + (valid ? money(cents) + ' MXN' : 'pendiente');
  $('publish').disabled = !valid || sum === 0 || gap < 0;
}
function setMode(next) {
  mode = next;
  const order = orders[mode];
  const individual = mode === 'individual';
  document.querySelector('input[name="mode"][value="' + mode + '"]').checked = true;
  $('capacity').value = order.capacity;
  $('budget').value = order.budget;
  $('zone').value = order.zone;
  document.querySelector('input[name="rate"][value="' + order.rate + '"]').checked = true;
  $('order-title').textContent = individual ? 'Tu pedido individual' : 'Tu compra vecinal';
  $('hint').hidden = !individual;
  $('add').hidden = individual;
  buildRows();
}
document.querySelectorAll('input[name="mode"]').forEach(input => input.addEventListener('change', () => setMode(input.value)));
$('switch-neighbors').onclick = () => { setMode('vecinal'); document.querySelector('input[name="mode"][value="vecinal"]').focus(); };
document.querySelectorAll('input[name="rate"]').forEach(input => input.addEventListener('change', () => {
  orders[mode].rate = input.value;
  calculate();
}));
$('zone').onchange = () => { orders[mode].zone = $('zone').value; calculate(); };
$('publish').onclick = () => {
  const confirmation = $('published');
  const flexible = orders[mode].rate === 'offer';
  confirmation.textContent = 'Solicitud publicada en la simulación. ' +
    (flexible ? 'Quedaría en espera de que un pipero acepte tu oferta.' : 'Quedaría en búsqueda de un pipero disponible.');
  confirmation.hidden = false;
  confirmation.focus();
};
$('budget').oninput = () => { orders[mode].budget = $('budget').value; calculate(); };
$('capacity').onchange = () => {
  const order = orders[mode];
  order.capacity = $('capacity').value;
  order.homes.forEach(home => home.liters = Math.min(home.liters, Number(order.capacity)));
  buildRows();
};
$('add').onclick = () => {
  const order = orders.vecinal;
  order.homes.push({name:'Hogar ' + ++order.serial, liters:0});
  buildRows();
  $('homes').lastElementChild.querySelector('input').focus();
};
setMode('individual');

function toggleMenu(open) {
  $('menu').setAttribute('aria-expanded', String(open));
  $('nav').classList.toggle('open', open);
}
$('menu').onclick = () => toggleMenu(!$('nav').classList.contains('open'));
$('nav').onclick = () => toggleMenu(false);
function openRegistration(provider) {
  toggleMenu(false);
  $('dt').textContent = provider ? 'Registrarme como pipero' : 'Unirme al piloto';
  $('alias-label').textContent = provider ? 'Nombre' : 'Nombre o alias';
  $('provider-fields').hidden = !provider;
  $('provider-fields').disabled = !provider;
  $('form').reset();
  $('form').hidden = false;
  $('message').textContent = '';
  $('dialog').showModal();
}

document.querySelectorAll('.pilot').forEach(button => button.onclick = () => openRegistration(false));
$('provider').onclick = () => openRegistration(true);
$('close').onclick = () => $('dialog').close();
$('form').onsubmit = event => {
  event.preventDefault();
  const details = Object.fromEntries(new FormData(event.currentTarget));
  for (const key of Object.keys(details)) details[key] = details[key].trim();
  if (!details.alias || (details.area !== undefined && (!details.area || !details.phone))) {
    $('message').textContent = 'Completa los datos solicitados.';
    return;
  }

  try {
    const key = $('provider-fields').disabled ? 'aguaflow:ficha-piloto' : 'aguaflow:ficha-pipero';
    localStorage.setItem(key, JSON.stringify(details));
    $('form').hidden = true;
    $('message').textContent = 'Ficha de prueba guardada en este navegador, ' + details.alias + '.';
    $('close').focus();
  } catch {
    $('message').textContent = 'El navegador bloqueó el guardado local.';
  }
};
