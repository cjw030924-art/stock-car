// 자동차 도감: 주식으로 번 현금으로 차를 한 대씩 사서 도감을 채움
//  - 차 목록·가격·사진은 카 가챠 도감에서 가져옴 (cars.js, img/키.jpg)
//  - 산 차는 차고 가치(산 값)로 총 자산에 포함, 팔면 산 값의 80%를 현금으로 돌려받음
const IMGV = '5';
const RESALE = 0.8;
const GRADE = { C: '커먼', R: '레어', SR: '슈퍼 레어', SSR: '스페셜 레어' };
const TYPE = { sedan: '세단', suv: 'SUV', hatch: '해치백', coupe: '쿠페', truck: '트럭', van: '밴·MPV', mini: '경차' };
const CARS = (window.CARS_RAW || []).map(([id, name, brand, series, year, type, rar, man], idx) =>
  ({ id, idx, name, brand, series, year, type, rar, price: man * 10000, photo: `img/${id}.jpg?v=${IMGV}` }));
const CAR = new Map(CARS.map(c => [c.id, c]));
// 나라는 브랜드로 (표에 없으면 한국), 메뉴용 브랜드는 시리즈의 가장 최근 차 브랜드로 묶음 (쌍용·KGM → KGM·쌍용)
CARS.forEach(c => (c.cty = (window.CAR_BRAND_CTY || {})[c.brand] || 'KR'));
{
  const latest = {};
  CARS.forEach(c => { if (!latest[c.series] || c.year >= latest[c.series].year) latest[c.series] = c; });
  CARS.forEach(c => (c.mk = (window.CAR_MAKER || {})[latest[c.series].brand] || latest[c.series].brand));
}
// 산 차 중 목록에서 빠진 것은 정리
for (const id of Object.keys(state.cars)) if (!CAR.has(id)) delete state.cars[id];

const owned = id => !!state.cars[id];
const manWon = n => {
  const man = Math.round(n / 10000), eok = Math.floor(man / 10000), r = man % 10000;
  return (eok ? eok + '억' + (r ? ' ' : '') : '') + (r ? r.toLocaleString('ko-KR') + '만' : '') + '원';
};

const cf = { own: 'ALL', cty: 'ALL', mk: 'ALL', ser: 'ALL', sort: 'series', q: '' };
let carSig = '', shown = [];

const OWN_F = {
  ALL: () => true,
  HAVE: c => owned(c.id),
  NOT: c => !owned(c.id),
  CAN: c => !owned(c.id) && state.cash >= c.price,
};
function carList() {
  const q = norm(cf.q);
  return CARS.filter(c =>
    OWN_F[cf.own](c) &&
    (cf.cty === 'ALL' || c.cty === cf.cty) && (cf.mk === 'ALL' || c.mk === cf.mk) && (cf.ser === 'ALL' || c.series === cf.ser) &&
    (!q || norm(c.name + c.brand + c.series + c.mk).includes(q) || choOf(c.name).includes(q)));
}
const cnt = L => `${L.filter(c => owned(c.id)).length}/${L.length}`;
const chip = (attr, k, on, label, L) =>
  `<button class="chip${on ? ' on' : ''}" ${attr}="${esc(k)}">${esc(label)}${L ? `<small>${cnt(L)}</small>` : ''}</button>`;

function slotHTML(c) {
  const have = state.cars[c.id], can = state.cash >= c.price;
  const tag = have ? '<span class="cs-tag have">보유</span>'
    : can ? '<span class="cs-tag can">구매 가능</span>'
    : `<span class="cs-tag">${shortWon(c.price - state.cash)} 부족</span>`;
  return `<button class="car-slot${have ? ' have' : ''}" data-car="${c.id}">
      <span class="cs-ph"><img src="${c.photo}" alt="" loading="lazy">${tag}</span>
      <span class="cs-n">${esc(c.name)}</span>
      <span class="cs-m"><b class="g-${c.rar}">${c.rar}</b><span>${c.year}년 · ${TYPE[c.type] || c.type}</span></span>
      <span class="cs-p">${manWon(c.price)}</span>
    </button>`;
}

// 다시 그리기: 시세가 움직일 때마다 render() 가 불러도, 현금·보유·필터가 그대로면 건너뜀
function renderCars(force) {
  const sig = [state.cash, Object.keys(state.cars).join(), JSON.stringify(cf)].join('|');
  if (!force && sig === carSig) return;
  carSig = sig;
  const own = Object.keys(state.cars).length;
  $('car-count').textContent = `${own} / ${CARS.length}대`;
  $('car-prog').style.width = (own / CARS.length * 100) + '%';
  const can = CARS.filter(c => !owned(c.id) && state.cash >= c.price).length;
  $('car-sum').innerHTML = `차고 가치 <b>${won(carValue())}</b> · 현금 <b>${won(state.cash)}</b> · 지금 살 수 있는 차 <b>${can}대</b>`;

  $('car-own').innerHTML = [['ALL', '전체'], ['HAVE', '보유'], ['NOT', '미보유'], ['CAN', '살 수 있는 차']]
    .map(([k, l]) => chip('data-own', k, cf.own === k, l)).join('');
  const ctys = [...new Set(CARS.map(c => c.cty))];
  $('car-cty').innerHTML = chip('data-cty', 'ALL', cf.cty === 'ALL', '전체', CARS) +
    ctys.map(k => chip('data-cty', k, cf.cty === k, (window.CAR_CTY || {})[k] || k, CARS.filter(c => c.cty === k))).join('');
  const inC = CARS.filter(c => cf.cty === 'ALL' || c.cty === cf.cty);
  const mks = [...new Set(inC.map(c => c.mk))];
  $('car-mk').hidden = mks.length < 2;
  $('car-mk').innerHTML = chip('data-mk', 'ALL', cf.mk === 'ALL', '모든 브랜드', inC) +
    mks.map(k => chip('data-mk', k, cf.mk === k, k, inC.filter(c => c.mk === k))).join('');
  const inM = inC.filter(c => c.mk === cf.mk), sers = cf.mk === 'ALL' ? [] : [...new Set(inM.map(c => c.series))];
  $('car-ser').hidden = sers.length < 2;
  $('car-ser').innerHTML = chip('data-ser', 'ALL', cf.ser === 'ALL', '모든 차종', inM) +
    sers.map(k => chip('data-ser', k, cf.ser === k, k, inM.filter(c => c.series === k))).join('');
  $('car-sort').value = cf.sort;

  const list = carList();
  if (cf.sort === 'series') {
    const groups = new Map();
    list.forEach(c => { const g = c.mk + '|' + c.series; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(c); });
    shown = [...groups.values()].flat();
    $('car-grid').innerHTML = [...groups.values()].map(cs =>
      `<div class="car-group"><b>${esc(cs[0].mk)} ${esc(cs[0].series)}</b><span>${cnt(cs)}대</span></div>${cs.map(slotHTML).join('')}`).join('');
  } else {
    const by = { cheap: (a, b) => a.price - b.price, pricey: (a, b) => b.price - a.price, new: (a, b) => b.year - a.year || b.price - a.price }[cf.sort];
    shown = [...list].sort(by);
    $('car-grid').innerHTML = shown.map(slotHTML).join('');
  }
  if (!list.length) $('car-grid').innerHTML = '<p class="muted car-empty">조건에 맞는 차가 없습니다.</p>';
}
window.renderCars = renderCars;

// 차 정보 창: 사진·제원·가격, 안 가진 차는 구매, 가진 차는 판매
let cm = null; // { list, i }
function openCar(id, list = shown) {
  const i = list.findIndex(c => c.id === id);
  cm = { list, i: Math.max(0, i) };
  $('car-modal').hidden = false;
  drawCar();
}
function closeCar() { cm = null; $('car-modal').hidden = true; }
function drawCar() {
  const c = cm.list[cm.i], have = state.cars[c.id], can = state.cash >= c.price;
  $('cm-ph').innerHTML = `<img src="${c.photo}" alt="${esc(c.name)}">`;
  $('cm-grade').textContent = `${c.rar} · ${GRADE[c.rar]}`;
  $('cm-grade').className = 'grade g-bg-' + c.rar;
  $('cm-name').textContent = c.name;
  $('cm-info').innerHTML = [['브랜드', c.brand], ['차종', c.series], ['출시', c.year + '년'], ['형태', TYPE[c.type] || c.type],
    ...(have ? [['산 날', new Date(have.t).toLocaleDateString('ko-KR')]] : [])]
    .map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('');
  $('cm-err').textContent = '';
  const ok = $('cm-ok');
  if (have) {
    const back = Math.round(have.p * RESALE);
    $('cm-price-label').textContent = '판매 금액 (산 값의 80%)';
    $('cm-price').textContent = won(back);
    $('cm-after').textContent = `팔고 나면 현금 ${won(state.cash + back)}`;
    ok.textContent = '팔기';
    ok.className = 'ok cm-sell';
    ok.disabled = false;
  } else {
    $('cm-price-label').textContent = '가격';
    $('cm-price').textContent = won(c.price);
    $('cm-after').textContent = can ? `사고 나면 현금 ${won(state.cash - c.price)}` : `현금이 ${won(c.price - state.cash)} 부족합니다. 주식으로 더 벌어 오세요!`;
    ok.textContent = can ? '구매하기' : '돈이 부족해요';
    ok.className = 'ok cm-buy';
    ok.disabled = !can;
  }
  $('cm-prev').disabled = cm.i === 0;
  $('cm-next').disabled = cm.i >= cm.list.length - 1;
}
function carAction() {
  const c = cm.list[cm.i], have = state.cars[c.id];
  if (have) {
    if (!confirm(`${c.name}을(를) ${won(have.p * RESALE)}에 팔까요?`)) return;
    state.cash += Math.round(have.p * RESALE);
    delete state.cars[c.id];
    toast(`${c.name}을(를) 팔았습니다.`);
  } else {
    if (state.cash < c.price) { $('cm-err').textContent = '현금이 부족합니다.'; return; }
    state.cash -= c.price;
    state.cars[c.id] = { t: Date.now(), p: c.price };
    toast(`🚗 ${c.name} 구매! (${Object.keys(state.cars).length}/${CARS.length})`);
  }
  save();
  render();
  renderCars(true);
  drawCar();
  window.pushCloud?.();
}

$('car-grid').addEventListener('click', e => { const b = e.target.closest('[data-car]'); if (b) openCar(b.dataset.car); });
$('page-cars').addEventListener('click', e => {
  const b = e.target.closest('.chip'); if (!b) return;
  if (b.dataset.own) cf.own = b.dataset.own;
  if (b.dataset.cty) { cf.cty = b.dataset.cty; cf.mk = 'ALL'; cf.ser = 'ALL'; }
  if (b.dataset.mk) { cf.mk = b.dataset.mk; cf.ser = 'ALL'; }
  if (b.dataset.ser) cf.ser = b.dataset.ser;
  renderCars();
});
$('car-sort').addEventListener('change', e => { cf.sort = e.target.value; renderCars(); });
$('car-q').addEventListener('input', e => { cf.q = e.target.value; renderCars(); });
$('car-q').addEventListener('keydown', e => { if (e.key === 'Enter') e.target.blur(); });
$('cm-ok').addEventListener('click', carAction);
$('cm-x').addEventListener('click', closeCar);
$('cm-prev').addEventListener('click', () => { if (cm.i > 0) { cm.i--; drawCar(); } });
$('cm-next').addEventListener('click', () => { if (cm.i < cm.list.length - 1) { cm.i++; drawCar(); } });
$('car-modal').addEventListener('click', e => { if (e.target === $('car-modal')) closeCar(); });
document.addEventListener('keydown', e => {
  if (!cm) return;
  if (e.key === 'Escape') closeCar();
  if (e.key === 'ArrowLeft') $('cm-prev').click();
  if (e.key === 'ArrowRight') $('cm-next').click();
});
$('reset').addEventListener('click', () => setTimeout(() => renderCars(true), 0));

render();
