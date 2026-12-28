/* Economía: límites, topes y valor esperado de los caminos para ganar dinero. */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { load } = require('./load');

const MV = load({ seed: 1 });
const U = MV.U;
const Money = MV.sys.money;

function adult(seed, money, age) {
  MV.rng.seed(seed);
  const g = MV.newGame({ seed }); g.p.age = age == null ? 30 : age; g.p.money = money == null ? 1e6 : money;
  g.queue = []; g.p.housing = 'alquiler'; g.p.rent = MV.RENTALS[1]; g.p.yearActs = {};
  return g;
}
function own(g, type, value, extra) {
  const a = Object.assign({ id: U.uid('a'), type, kind: type, icon: '🏠', name: 'Prueba ' + type, value, cond: 100, bought: g.p.age, price: value }, extra || {});
  g.p.assets.push(a);
  return a;
}
const act = (id) => MV.ACTS.find((a) => a.id === id);
const skill = (g, o) => { Object.assign(g.p.skills, o.skills || {}); if (o.smarts != null) g.p.stats.smarts = o.smarts; };
const sorted = (v) => v.slice().sort((a, b) => a - b);
const quantile = (v, f) => v[Math.min(v.length - 1, Math.floor(f * v.length))];
const logText = (g) => g.log.map((y) => y.items.map((i) => i.t).join('\n')).join('\n');

// ——— 1. Carreras ———
function racer(seed, model) {
  const g = adult(seed, 1e8);
  g.p.licenses = { auto: true }; g.p.license = true;
  Money.buyCar(g, model || MV.CAR_CATALOG[0].id, 'rojo');
  g.p.money = 1e6;
  return { g, a: g.p.assets[g.p.assets.length - 1] };
}

test('tres carreras por año entre circuito y picadas, y cada una desgasta el auto', () => {
  const { g, a } = racer(2);
  assert.equal(MV.sys.cars.racesLeft(g.p), 3);
  ['circuito', 'calle', 'circuito'].forEach((kind, i) => {
    const cond = a.cond;
    MV.sys.cars.race(g, a.id, kind, 0);
    assert.ok(a.cond < cond, 'desgaste');
    assert.equal(MV.sys.cars.racesLeft(g.p), 2 - i);
  });
  const money = g.p.money, cond = a.cond;
  assert.match(MV.sys.cars.race(g, a.id, 'circuito'), /3 carreras este año/);
  assert.equal(g.p.money, money); assert.equal(a.cond, cond);
  g.p.prison = null; g.queue = [];
  MV.ageUp(g);
  assert.equal(MV.sys.cars.racesLeft(g.p), 3, 'el año siguiente vuelven');
});

test('el mejor auto rinde bien, pero no más de $60.000 al año de media', () => {
  const best = MV.CAR_CATALOG.reduce((m, x) => (x.speed > m.speed ? x : m));
  let total = 0;
  const N = 600;
  for (let i = 0; i < N; i++) {
    const { g, a } = racer(100 + i, best.id);
    a.tune = {}; Object.keys(MV.CAR_TUNES).forEach((k) => { a.tune[k] = true; });
    g.p.money = 1e6;
    for (let r = 0; r < 3; r++) { a.cond = 100; g.p.prison = null; MV.sys.cars.race(g, a.id, 'calle', 1e9); }
    total += g.p.money - 1e6;
  }
  assert.ok(total / N > 15000 && total / N < 60000, `media ${Math.round(total / N)}`);
  assert.equal(MV.sys.cars.MAX_BET, 25000);
});

// ——— 2. Lotería ———
test('la lotería devuelve cerca de la mitad y el premio mayor va de 1 a 8 millones', () => {
  const g = adult(3, 1e9);
  const N = 60000;
  let big = 0, small = 0;
  for (let i = 0; i < N; i++) {
    const before = g.p.money;
    act('loteria').run(g, 100);
    const got = g.p.money - before + 1000;
    if (got >= 1e6) { big++; assert.ok(got >= 1e6 && got <= 8e6, `premio ${got}`); } else small += got;
  }
  // n / 1e6 = 1 en 10.000 jugadas de 100 boletos.
  assert.ok(big >= 1 && big <= 20, `premios mayores ${big}`);
  assert.ok(small / N > 35 && small / N < 65, `premios menores por jugada ${small / N}`);
  const expected = 100 / 1e6 * 4.5e6 + small / N;
  assert.ok(expected > 420 && expected < 580, `vuelve ${expected} de 1.000`);
  assert.ok(MV.global().ach.loteria, 'el logro sigue siendo posible');
});

// ——— 3. Cripto ———
test('cripto: a 40 años la mediana queda cerca de lo invertido', () => {
  const [lo, hi] = MV.INVEST.cripto.ret;
  assert.deepEqual([lo, hi], [-0.75, 1.0]);
  MV.rng.seed(4);
  const res = [];
  for (let i = 0; i < 3000; i++) { let v = 1; for (let y = 0; y < 40; y++) v *= 1 + U.float(lo, hi); res.push(v); }
  const med = quantile(sorted(res), 0.5);
  assert.ok(med > 0.25 && med < 2.5, `mediana ${med}`);
});

test('cripto: ni con un desplome se pierde más del 75 % en un año, y con noticias la mediana no se hunde', () => {
  const vals = [];
  for (let s = 1; s <= 200; s++) {
    const g = adult(s, 0, 20);
    let v = 1;
    for (let y = 0; y < 40; y++) {
      g.p.age++; g.year++; g.log.push({ age: g.p.age, year: g.year, items: [] });
      MV.sys.world.yearly(g);
      g.p.inv = { plazo: 0, indice: 0, acciones: 0, cripto: 1e9 }; g.p.money = 1e9; g.p.loans = [];
      Money.yearly(g);
      const r = g.p.inv.cripto / 1e9;
      assert.ok(r >= 0.25, `quedó ${r}`);
      v *= r;
    }
    vals.push(v);
  }
  const med = quantile(sorted(vals), 0.5);
  assert.ok(med > 0.1 && med < 4, `mediana ${med}`);
});

// ——— 4 y 5. Empresas ———
/** 20 años de gestión: se repone la caja, se contrata lo mejor y se hace lo propio de cada tipo. */
function firm20(type, seed, money) {
  const g = adult(seed, money, 25);
  const p = g.p; p.housing = 'propia';
  Object.keys(p.skills).forEach((k) => { p.skills[k] = U.int(20, 70); });
  const C = MV.sys.company;
  C.found(g, type, 'X');
  const id = p.companies[0].id;
  let users = 0;
  for (let y = 0; y < 20; y++) {
    g.queue = [];
    const c = C.get(g, id);
    if (!c) break;
    const top = (t) => { if (c.cash < t && p.money > 0) C.inject(g, id, Math.min(p.money, t - c.cash)); };
    const team = () => MV.COMPANY_TYPES[type].roles.forEach((r) => {
      if (c.staff.some((e) => e.role === r)) return;
      const L = C.candidates(g, id, r);
      C.hire(g, id, r, L.indexOf(L.reduce((m, x) => (x.level > m.level ? x : m))));
    });
    if (type === 'representacion') {
      top(40000);
      MV.sys.agency.talents(g, id);
      for (let i = 0; i < 3; i++) MV.sys.agency.signClient(g, id, 0, 0.15);
    } else {
      top(800000); team(); C.setMarketing(g, id, 'alto');
      if (type === 'estudio' && !c.project) MV.sys.studio.startGame(g, id, 'J', 'plataformas', c.cash >= 3000000 ? 'aaa' : c.cash >= 300000 ? 'mediano' : 'chico');
    }
    if (c.cash > 5000000) C.withdraw(g, id, c.cash - 5000000);
    p.age++; g.year++; g.log.push({ age: p.age, year: g.year, items: [] });
    MV.sys.world.yearly(g); C.yearly(g);
    if (c.users > users) users = c.users;
  }
  const c = C.get(g, id);
  return { profit: p.money - money + (c ? c.value : 0), alive: !!c, users };
}
function runs(type, money, n) {
  const all = [];
  for (let s = 1; s <= n; s++) all.push(firm20(type, s, money));
  const v = sorted(all.map((r) => r.profit));
  return { all, med: quantile(v, 0.5), lose: v.filter((x) => x < 0).length / n };
}

test('red social: techo de 50 millones, gana en grande pero puede perder', () => {
  const r = runs('social', 6e6, 300);
  assert.ok(r.med > 20e6 && r.med < 300e6, `mediana ${r.med}`);
  assert.ok(r.lose >= 0.1 && r.lose < 0.5, `pierde ${r.lose}`);
  assert.ok(r.all.every((x) => x.users <= 5e7));
  const small = runs('social', 1e6, 200);
  assert.ok(small.all.filter((x) => x.alive).length > 20, 'con $1M no quiebra siempre');
  const logro = MV.ACHIEVEMENTS.find((a) => a.id === 'red_social');
  assert.match(logro.desc, /20 millones/);
});

test('agencia de representación: firmar y atender cuesta, y a 20 años deja de 1 a 4 millones', () => {
  const g = adult(5, 1e7);
  MV.sys.company.found(g, 'representacion', 'R');
  const c = g.p.companies[0];
  c.cash = 0;
  let list = MV.sys.agency.talents(g, c.id);
  assert.match(MV.sys.agency.signClient(g, c.id, 0, 0.1), /La caja no alcanza/);
  assert.equal(c.clients.length, 0); assert.equal(list.length, 3);
  c.cash = 1e7; c.rep = 100;
  const level = list[0].level;
  const msg = MV.sys.agency.signClient(g, c.id, 0, 0.1);
  assert.match(msg, /Firmar costó/);
  assert.equal(c.cash, 1e7 - MV.sys.agency.signFee(level));
  assert.equal(MV.sys.company.hooks.representacion.costs(g, c), MV.sys.agency.clientCost(level));
  const r = runs('representacion', 1e6, 600);
  assert.ok(r.med > 0.7e6 && r.med < 4.5e6, `mediana ${r.med}`);
  assert.ok(r.lose >= 0.1 && r.lose < 0.4, `pierde ${r.lose}`);
});

test('estudio de videojuegos: a 20 años deja de 5 a 25 millones y puede perder', () => {
  assert.equal(MV.STUDIO_SIZES.aaa.base, 3300000);
  const r = runs('estudio', 1e6, 500);
  assert.ok(r.med > 5e6 && r.med < 32e6, `mediana ${r.med}`);
  assert.ok(r.lose >= 0.08 && r.lose < 0.3, `pierde ${r.lose}`);
});

// ——— 6. Seguro de vida ———
test('seguro de vida: la prima sigue el riesgo y nunca conviene', () => {
  const Ins = MV.sys.insurance;
  const g = adult(6, 1e8);
  g.p.stats.health = 90;
  [30, 50, 70, 80].forEach((age) => {
    g.p.age = age;
    assert.equal(Ins.premium(g, 'vida', 2e6), Math.round(2e6 * MV.deathRate(age) * 1.25));
  });
  g.p.age = 71;
  assert.match(Ins.buy(g, 'vida', 500000), /después de los 70/);
  g.p.age = 40; g.p.stats.health = 39;
  assert.match(Ins.buy(g, 'vida', 500000), /salud por debajo de 40/);
  assert.equal(Ins.covered(g, 'vida'), false);
  // Una póliza que ya existe sigue, se puede bajar y no se puede subir.
  g.p.stats.health = 90; Ins.buy(g, 'vida', 500000);
  g.p.age = 80;
  assert.match(Ins.buy(g, 'vida', 2000000), /70/);
  assert.equal(g.p.insurance.vida, 500000);
  assert.match(Ins.buy(g, 'vida', 100000), /Contrataste/);
  const m = g.p.money;
  Ins.yearly(g);
  assert.equal(g.p.money, m - Ins.premium(g, 'vida'));
});

// ——— 7. Préstamos ———
test('préstamos e hipotecas: se devuelve 1,25 en el plazo que dice el botón', () => {
  const g = adult(7, 1000);
  g.p.job = { id: 'cajero', level: 0, salary: 30000, perf: 50, years: 1, start: 20, type: 'full' };
  const a = act('prestamo');
  assert.equal(a.opts(g)[2].sub, 'Recibes $100.000, devuelves $125.000 en 5 años');
  a.run(g, 100000);
  const l = g.p.loans[0];
  assert.deepEqual([l.left, l.pay, g.p.money], [125000, 25000, 101000]);
  g.p.money = 1e6;
  for (let y = 0; y < 5; y++) { g.p.age++; Money.yearly(g); if (y < 4) assert.ok(g.p.loans.length, `quedan cuotas el año ${y + 1}`); }
  assert.equal(g.p.loans.length, 0);
  const odd = Money.addLoan(g, 'x', 999, 7);
  assert.ok(odd.pay * 7 >= odd.left && odd.left === 1249, 'sin años de más por el redondeo');
});

test('una hipoteca no deja ganar plata al venderla enseguida ni deja el efectivo en negativo', () => {
  const g = adult(8, 20000);
  g.p.job = { id: 'cajero', level: 0, salary: 30000, perf: 50, years: 1, start: 20, type: 'full' };
  Money.buy(g, { type: 'casa', kind: 'Casa', icon: '🏠', name: 'Casa chica', value: 100000, cond: 100 }, true);
  const a = g.p.assets[0];
  assert.equal(g.p.loans[0].left, 100000);
  const msg = Money.sellFor(g, a.id, 90000);
  assert.match(msg, /hipoteca pendiente/);
  assert.equal(g.p.assets.length, 1); assert.equal(g.p.money, 0);
});

// ——— 8. Deuda ———
test('con deuda grande el banco vende de a uno: inversiones, acciones, el bien más barato que alcance y la casa al final', () => {
  const g = adult(9, -100000);
  g.p.inv.plazo = 10000;
  MV.sys.market.ensure(g);
  g.p.portfolio = { BSUR: { shares: 100, cost: 4000 } };
  own(g, 'lujo', 500000, { name: 'Yate caro', kind: 'Yate' });
  own(g, 'lujo', 20000, { name: 'Reloj' });
  own(g, 'lujo', 120000, { name: 'Cuadro' });
  const casa = own(g, 'casa', 200000, { name: 'Tu casa' });
  g.p.housing = 'propia'; g.p.home = casa.id;
  Money.collect(g);
  const log = logText(g);
  assert.equal(g.p.inv.plazo, 0); assert.ok(!g.p.portfolio.BSUR);
  assert.ok(g.p.money >= -20000);
  // Faltaban unos $66.000: alcanza con el cuadro (85 % de 120.000).
  assert.deepEqual(g.p.assets.map((a) => a.name).sort(), ['Reloj', 'Tu casa', 'Yate caro']);
  assert.match(log, /inversión en plazo fijo/); assert.match(log, /acciones de BSUR/); assert.match(log, /vendió Cuadro por \$102\.000/);
});

test('la casa donde vives se vende al final, al 85 % y cancelando la hipoteca', () => {
  const g = adult(10, -300000);
  const casa = own(g, 'casa', 1000000, { name: 'Tu casa' });
  own(g, 'lujo', 50000, { name: 'Reloj' });
  g.p.housing = 'propia'; g.p.home = casa.id;
  g.p.loans.push({ id: 'l', name: 'Hipoteca', left: 200000, pay: 10000, start: 31, assetId: casa.id });
  Money.collect(g);
  assert.equal(g.p.assets.length, 0); assert.equal(g.p.loans.length, 0);
  assert.equal(g.p.money, -300000 + 42500 + 850000 - 200000);
  assert.equal(g.p.housing, 'alquiler');
  assert.ok(logText(g).indexOf('Reloj') < logText(g).indexOf('Tu casa'));
});

test('el banco no toca a menores ni deudas chicas, y sin nada que vender no pasa nada', () => {
  const kid = adult(11, -90000, 17); own(kid, 'lujo', 500000);
  Money.collect(kid); assert.equal(kid.p.assets.length, 1);
  const small = adult(11, -19000); own(small, 'lujo', 500000);
  Money.collect(small); assert.equal(small.p.assets.length, 1);
  const broke = adult(11, -90000);
  Money.collect(broke); assert.equal(broke.p.money, -90000);
  assert.equal(Money.debtInterest(adult(11, -1000000)), 80000, 'el 8 % corre sobre toda la deuda');
  const y = adult(12, -100000);
  own(y, 'lujo', 500000);
  MV.ageUp(y);
  assert.ok(y.p.money > -20000, 'al cerrar el año el banco cobra');
});

// ——— 9. Póker y demandas ———
/** Ganancia media por jugada, en proporción a lo apostado o en pesos. */
function ev(id, opt, smarts, carisma, n) {
  const g = adult(13, 1e9);
  skill(g, { smarts, skills: { carisma, crimen: 0 } });
  const before = g.p.money;
  for (let i = 0; i < n; i++) act(id).run(g, opt);
  return (g.p.money - before) / n;
}

test('póker: pierde en promedio salvo con inteligencia y carisma muy altos, y ahí rinde poco', () => {
  [[50, 40], [80, 40], [70, 70]].forEach(([s, c]) => assert.ok(ev('poker', 100, s, c, 20000) < -3, `${s}/${c}`));
  const top = ev('poker', 100, 100, 100, 40000) / 100;
  assert.ok(top > 0 && top < 0.09, `máximo ${top}`);
});

test('demandar: pierde en promedio con habilidades normales; con inteligencia 90+, apenas gana', () => {
  ['cafe', 'vecino', 'aerolinea', 'horoscopo'].forEach((why) => {
    assert.ok(ev('demandar', why, 50, 40, 20000) < -200, `${why} a 50`);
    assert.ok(ev('demandar', why, 70, 40, 20000) < 0, `${why} a 70`);
    const smart = ev('demandar', why, 95, 40, 40000);
    assert.ok(smart > -100 && smart < 1500, `${why} a 95: ${smart}`);
  });
});

// ——— 10. Pensión ———
test('con empleo la pensión se suspende y al dejarlo vuelve; jubilarse otra vez nunca la baja', () => {
  const g = adult(14, 1000, 66);
  g.p.retired = true; g.p.pension = 87000;
  MV.sys.career.hire(g, MV.jobById('cajero'), 0, 20000);
  assert.match(logText(g), /pensión de \$87\.000 al año queda suspendida/);
  assert.equal(Money.income(g), 20000);
  Money.yearly(g);
  assert.ok(!/pensión \$/.test(logText(g).split('Balance')[1] || ''), 'el balance no la suma');
  MV.sys.career.leave(g, 'renuncia');
  assert.equal(g.p.retired, true); assert.equal(Money.income(g), 87000);
  assert.match(logText(g), /Vuelve tu pensión/);
  MV.sys.career.hire(g, MV.jobById('cajero'), 0, 20000);
  g.p.pensionFund = 0;
  MV.sys.career.retire(g);
  assert.equal(g.p.pension, 87000);
});

// ——— 11. Acciones en el piso ———
test('una acción en el precio mínimo puede quebrar: las acciones valen 0 y el precio arranca de nuevo', () => {
  const g = adult(15);
  const M = MV.sys.market;
  M.ensure(g);
  let bust = 0;
  for (let i = 0; i < 400; i++) {
    g.market.prices.BNNA = 0.5; g.p.portfolio.BNNA = { shares: 10, cost: 5 };
    if (M.bust(g, 'BNNA')) { bust++; assert.ok(!g.p.portfolio.BNNA); assert.equal(g.market.prices.BNNA, 3); } else assert.equal(g.p.portfolio.BNNA.shares, 10);
  }
  assert.ok(bust > 60 && bust < 140, `quiebras ${bust} de 400`);
  assert.match(logText(g), /Bananín Coin \(BNNA\) quebró/);
  g.market.prices.BNNA = 0.51;
  assert.equal(M.bust(g, 'BNNA'), false);
});

// ——— 12. Negocio ———
test('invertir más en el negocio: una vez por año', () => {
  const g = adult(16, 50000);
  g.p.business = { type: MV.BUSINESSES[0].id, name: 'Lo de Prueba', value: 30000, last: 0, since: 30, manager: false };
  Money.investBusiness(g);
  assert.match(Money.investBusiness(g), /este año/);
  assert.equal(g.p.money, 40000); assert.equal(g.p.business.value, 39000);
  g.p.yearActs = {};
  Money.investBusiness(g);
  assert.equal(g.p.money, 30000);
});

// ——— 13. Obra ———
test('lo construido vale recién al cerrar el año; vender antes devuelve el terreno y la mitad de lo gastado', () => {
  const R = MV.sys.realty;
  const g = adult(17, 500000);
  const t = own(g, 'terreno', 100000);
  R.build(g, t.id, 'local');
  assert.equal(t.type, 'terreno'); assert.equal(t.value, 100000);
  assert.equal(Money.netWorth(g), 600000, 'lo gastado sigue en la obra');
  assert.match(R.build(g, t.id, 'casa'), /en obra/);
  assert.equal(Money.estimate(t), 100000 + 60000);
  R.yearly(g);
  assert.equal(t.type, 'local'); assert.equal(t.value, 250000); assert.ok(!t.building);
  const u = own(g, 'terreno', 100000);
  R.build(g, u.id, 'casa');
  const before = g.p.money;
  Money.sell(g, u.id);
  assert.equal(g.p.money - before, 150000);
});

// ——— 14. Divorcio ———
test('el divorcio reparte efectivo, inversiones y acciones, y nunca deja el efectivo en negativo', () => {
  for (let s = 0; s < 30; s++) {
    const g = adult(200 + s, 1000);
    g.p.inv.indice = 60000;
    MV.sys.market.ensure(g);
    g.p.portfolio = { BSUR: { shares: 1000, cost: 40000 } };
    const total = 1000 + 60000 + MV.sys.market.portfolioValue(g);
    const n = MV.newNPC(g, { age: 30 });
    MV.addRel(g, n, 'conyuge', 50);
    const money = n.money;
    const msg = MV.sys.rels.divorce(g, n);
    const lost = n.money - money;
    assert.ok(lost >= total * 0.19 && lost <= total * 0.51, `${lost} de ${total}`);
    assert.ok(g.p.money >= 0);
    const left = g.p.money + g.p.inv.indice + MV.sys.market.portfolioValue(g);
    assert.ok(Math.abs(total - lost - left) < total * 0.02, 'solo se pierde el acuerdo (y la comisión)');
    assert.match(msg, /inversiones/);
  }
});

// ——— 15. Contrato deportivo ———
test('negociar el contrato tiene un tope de dos veces la escala', () => {
  const g = adult(18, 1000, 24);
  const J = MV.jobById('sport_futbol');
  MV.sys.career.hire(g, J, 1);
  const cap = 2 * J.pay[1];
  g.p.skills.carisma = 100; g.p.job.perf = 100; g.p.job.salary = cap - 100;
  const renew = () => MV.sys.career.actions(g).find((a) => a.id === 'renovar');
  let msg = '';
  for (let i = 0; i < 50 && g.p.job.salary < cap; i++) { g.p.job.perf = 100; msg = renew().run(g); }
  assert.equal(g.p.job.salary, cap);
  assert.match(msg, /tope de tu categoría/);
  assert.match(renew().sub, /tope de tu categoría/);
  assert.match(renew().check(g), /tope/);
  assert.ok(MV.doAction(g, renew()).blocked);
});

// ——— 16. Obras ———
test('un solo éxito por año entre todas las obras, y los éxitos siguen pagando bien', () => {
  const res = [];
  for (let s = 1; s <= 200; s++) {
    const g = adult(s, 0, 25);
    Object.keys(g.p.skills).forEach((k) => { g.p.skills[k] = 90; });
    g.p.stats.smarts = 90;
    for (let y = 0; y < 10; y++) {
      g.p.yearActs = {};
      ['libro', 'cancion', 'cuadro', 'juego', 'app'].forEach((k) => MV.sys.works.create(g, k, '', ''));
      assert.ok(g.p.works.filter((w) => w.hit && w.age === g.p.age).length <= 1);
      g.p.age++; MV.sys.works.yearly(g);
    }
    res.push(g.p.money);
  }
  const med = quantile(sorted(res), 0.5);
  assert.ok(med > 3e6 && med < 8e6, `mediana ${med}`);
});

// ——— Ronda 1: divorcio con deuda ———
function spouse(g) {
  const n = MV.newNPC(g, { age: 30 });
  MV.addRel(g, n, 'conyuge', 50);
  return n;
}

test('divorcio: la deuda del jugador no tapa la parte del cónyuge, y el efectivo no queda peor', () => {
  for (let s = 0; s < 20; s++) {
    const g = adult(300 + s, -100000);
    g.p.inv.indice = 300000;
    const n = spouse(g), m0 = n.money;
    const msg = MV.sys.rels.divorce(g, n);
    const got = n.money - m0;
    assert.ok(got >= 40000 && got <= 100000, `parte de 200.000 netos: ${got}`);
    assert.equal(g.p.money, -100000);
    assert.equal(g.p.inv.indice, 300000 - got);
    assert.ok(msg.includes(U.money(got)), msg);
  }
});

test('divorcio: sin patrimonio neto no hay reparto', () => {
  const g = adult(320, -100000);
  g.p.inv.indice = 90000;
  const n = spouse(g), m0 = n.money;
  MV.sys.rels.divorce(g, n);
  assert.equal(n.money, m0); assert.equal(g.p.inv.indice, 90000); assert.equal(g.p.money, -100000);
});

test('divorcio: el efectivo que pasó a tus empresas este año también se reparte', () => {
  const g = adult(321, 1e6);
  MV.sys.company.found(g, 'estudio', 'x');
  const id = g.p.companies[0].id;
  MV.sys.company.inject(g, id, g.p.money);
  const n = spouse(g), m0 = n.money;
  MV.sys.rels.divorce(g, n);
  const got = n.money - m0;
  assert.ok(got >= 200000 && got <= 500000, `${got}`);
  assert.equal(MV.sys.company.get(g, id).cash, 1e6 - got, 'sale de la caja de la empresa');
  assert.ok(g.p.money >= 0);
});

test('divorcio al cerrar el año: cuenta lo que moviste a las empresas en el año que termina', () => {
  const g = adult(322, 1e6);
  MV.sys.company.found(g, 'estudio', 'x');
  MV.sys.company.inject(g, g.p.companies[0].id, g.p.money);
  g.p.lastActs = g.p.yearActs; g.p.yearActs = {};
  const n = spouse(g), m0 = n.money;
  MV.sys.rels.divorce(g, n, true);
  assert.ok(n.money - m0 >= 200000, `${n.money - m0}`);
});

// ——— Ronda 1: ventas que se rechazan y bienes hipotecados ———
/** Casa con una hipoteca mayor de lo que dan por ella. */
function underwater(g, extra) {
  const a = own(g, 'casa', 100000, Object.assign({ name: 'La Casa' }, extra || {}));
  g.p.loans.push({ id: 'h' + a.id, name: 'Hipoteca', left: 130000, pay: 5000, start: g.p.age + 1, assetId: a.id });
  return a;
}
const rentExtra = () => ({ cond: 60, rented: true, rent: { level: 'normal', tenant: { name: 'Pepe', kind: 'puntual' }, since: 20 } });
function choose(g, id, ctx) {
  g.queue = [];
  MV.EV.push(g, id, ctx, true);
  return MV.EV.view(g);
}

test('el inquilino no ofrece comprar una casa que no se puede vender', () => {
  const g = adult(330, 0);
  const a = underwater(g, rentExtra());
  const v = choose(g, 'inquilino_compra', { asset: a.id });
  assert.ok(!v.choices.some((c) => /^Vender/.test(c.label)), v.choices.map((c) => c.label).join());
  for (let s = 0; s < 400; s++) {
    const h = adult(2000 + s, 0);
    underwater(h, rentExtra());
    h.queue = [];
    MV.sys.realty.income(h);
    assert.ok(!h.queue.some((q) => q.id === 'inquilino_compra'));
  }
});

test('las cortinas solo aparecen si la venta se hizo', () => {
  const g = adult(331, 1e6);
  const a = underwater(g, rentExtra());
  choose(g, 'inquilino_compra', { asset: a.id });
  g.p.money = 0; // se quedó sin efectivo con la oferta ya en pantalla
  const res = MV.EV.choose(g, 0);
  assert.equal(g.p.assets.length, 1);
  assert.ok(!/cortinas/.test(res.msg || ''), res.msg);
});

test('"vender algo para salir del pozo" elige un bien que se pueda vender', () => {
  const g = adult(332, -5000);
  underwater(g);
  own(g, 'lujo', 200000, { name: 'Cuadro' });
  const v = choose(g, 'prestamista', {});
  const sellIt = v.choices.find((c) => /Vender algo/.test(c.label));
  assert.ok(sellIt);
  MV.EV.choose(g, sellIt.i);
  assert.deepEqual(g.p.assets.map((a) => a.name), ['La Casa']);
  const h = adult(333, -5000);
  underwater(h);
  assert.ok(!choose(h, 'prestamista', {}).choices.some((c) => /Vender algo/.test(c.label)));
});

test('no se ofrece aceptar una contraoferta que no cubre la hipoteca', () => {
  const g = adult(334, 0);
  const a = underwater(g);
  const v = choose(g, 'contraoferta', { asset: a.id, aname: a.name, offer: 80000, asking: 150000, willing: 85000 });
  assert.equal(v.choices.length, 1, v.choices.map((c) => c.label).join());
});

test('el banco vende también lo que vale menos que su hipoteca: lo que falta queda como deuda', () => {
  const g = adult(335, -40000);
  const a = underwater(g);
  g.p.housing = 'propia'; g.p.home = a.id;
  Money.collect(g);
  assert.equal(g.p.assets.length, 0); assert.equal(g.p.loans.length, 0);
  assert.equal(g.p.money, -40000 + 85000 - 130000);
  assert.match(logText(g), /La Casa/); assert.match(logText(g), /deuda/);
  // La casa donde vives, al final: primero cae la otra, aunque también esté hipotecada.
  const h = adult(336, -40000);
  const home = underwater(h, { name: 'Tu casa' }); underwater(h, { name: 'La otra' });
  h.p.housing = 'propia'; h.p.home = home.id;
  Money.collect(h);
  const log = logText(h);
  assert.ok(log.indexOf('La otra') >= 0 && log.indexOf('La otra') < log.indexOf('Tu casa'), log);
});

// ——— Ronda 1: el seguro que se muestra es el que se cobra ———
test('la prima que ves antes de cerrar el año es la que se cobra, aunque cumplas años de otra franja', () => {
  const Ins = MV.sys.insurance;
  [30, 39, 54, 64, 69, 74, 79, 89].forEach((age, i) => {
    const g = adult(340 + i, 1e8, age);
    g.p.stats.health = 90; g.p.job = null; g.p.housing = 'alquiler';
    const house = own(g, 'casa', 300000);
    g.p.insurance = { vida: 2e6, salud: true, hogar: { [house.id]: true } };
    const shown = Ins.quote(g, 'vida') + Ins.quote(g, 'salud') + Ins.quote(g, 'hogar', house.id);
    MV.ageUp(g);
    assert.match(logText(g), new RegExp(`Pagaste ${U.money(shown).replace(/[$.]/g, '\\$&')} en seguros`), `a los ${age}`);
  });
  const g = adult(349, 1e8, 64);
  assert.equal(Ins.quote(g, 'vida', 1e6), Math.round(1e6 * MV.deathRate(65) * 1.25));
  assert.match(Ins.buy(g, 'vida', 500000), new RegExp(`Prima: \\${U.money(Ins.quote(g, 'vida', 500000))}`));
});

// ——— Ronda 1: empezar con el mínimo ———
/** Fundas con lo justo y vas con prudencia: juegos chicos y poco equipo, o representados de nivel bajo. */
function cheap(type, seed, staff) {
  const g = adult(seed, MV.COMPANY_TYPES[type].cost, 25);
  const p = g.p; p.housing = 'propia';
  Object.keys(p.skills).forEach((k) => { p.skills[k] = U.int(20, 70); });
  const C = MV.sys.company;
  C.found(g, type, 'X');
  const id = p.companies[0].id;
  for (let y = 0; y < 5; y++) {
    g.queue = []; p.yearActs = {};
    const c = C.get(g, id);
    if (!c) return null;
    ['programador', 'artista'].slice(0, staff).forEach((r) => {
      if (c.staff.some((e) => e.role === r)) return;
      const L = C.candidates(g, id, r);
      C.hire(g, id, r, L.indexOf(L.reduce((m, x) => (x.level < m.level ? x : m))));
    });
    if (type === 'estudio') { if (!c.project && c.cash >= 50000) MV.sys.studio.startGame(g, id, 'J', 'plataformas', 'chico'); } else {
      MV.sys.agency.talents(g, id);
      for (let i = 0; i < 3; i++) {
        const k = MV.sys.agency.talents(g, id).findIndex((x) => x.level <= 2);
        if (k >= 0 && c.clients.length < 6 && c.cash > 15000) MV.sys.agency.signClient(g, id, k, 0.15);
      }
    }
    p.age++; g.year++; g.log.push({ age: p.age, year: g.year, items: [] });
    MV.sys.world.yearly(g); C.yearly(g);
  }
  return C.get(g, id);
}

test('fundar con el mínimo no es una ruina segura: a los 5 años sigue en pie entre el 40 y el 65 %', () => {
  [['estudio', 1], ['estudio', 2], ['representacion', 0]].forEach(([type, staff]) => {
    const N = 500, alive = [];
    for (let s = 1; s <= N; s++) { const c = cheap(type, 4000 + s, staff); if (c) alive.push(c.cash); }
    const share = alive.length / N, med = quantile(sorted(alive), 0.5), cost = MV.COMPANY_TYPES[type].cost;
    assert.ok(share >= 0.39 && share <= 0.66, `${type} con ${staff}: ${share}`);
    // La mediana de las que siguen crece, pero despacio.
    assert.ok(med > cost * 0.5 && med < cost * 15, `${type} con ${staff}: caja mediana ${med}`);
  });
});

// ——— Ronda 1: la suerte se sortea una vez ———
test('cerrar y volver a fundar no cambia el alcance de la agencia ni el techo de la red social', () => {
  const g = adult(350, 1e8);
  const C = MV.sys.company;
  const found = (type) => { C.found(g, type, 'X'); return g.p.companies[g.p.companies.length - 1]; };
  const draw = () => {
    const a = found('representacion'), s = found('social');
    const out = [MV.sys.agency.reach(g, a), MV.sys.studio.ceiling(g, s)];
    C.close(g, a.id); C.close(g, s.id);
    return out;
  };
  const first = draw();
  for (let i = 0; i < 8; i++) assert.deepEqual(draw(), first);
  assert.deepEqual([g.p.luck.representacion, g.p.luck.social], first);
  // Cada persona tiene la suya, y el heredero empieza sin nada sorteado.
  const seen = new Set();
  for (let s = 0; s < 30; s++) { const h = adult(360 + s, 1e8); C.found(h, 'social', 'X'); seen.add(MV.sys.studio.ceiling(h, h.p.companies[0])); }
  assert.ok(seen.size > 25);
  const kid = MV.newNPC(g, { age: 25 });
  MV.addRel(g, kid, 'hijo', 80);
  MV.sys.legacy.die(g, 'x');
  assert.ok(!MV.sys.legacy.continueAs(g, kid.id).p.luck);
});

// ——— Ronda 1: red social ———
test('una red social de antes con más de 50 millones baja en unos 5 años, con aviso', () => {
  const g = adult(390, 1e6);
  MV.sys.company.found(g, 'social', 'Vieja');
  const c = g.p.companies[0];
  c.users = 8e8; delete c.ceil; c.cash = 1e9;
  const seen = [c.users];
  for (let y = 0; y < 5; y++) { MV.sys.studio.revenueSocial(g, c); seen.push(c.users); }
  assert.ok(seen[1] > 3e8 && seen[1] < 6e8, `primer año ${seen[1]}`);
  seen.slice(1).forEach((u, i) => assert.ok(u < seen[i]));
  assert.ok(Math.abs(c.users - 5e7) <= 5e7 * 0.02, `al quinto ${c.users}`);
  assert.equal((logText(g).match(/50 millones/g) || []).length, 1);
});

test('la ficha de la red social dice cuánto público queda por ganar', () => {
  const g = adult(391, 1e6);
  MV.sys.company.found(g, 'social', 'X');
  const c = g.p.companies[0];
  const left = MV.sys.studio.ceiling(g, c) - c.users;
  assert.match(MV.sys.studio.audience(g, c), new RegExp(`Te queda por ganar un público de unas ${U.num(left).replace(/\./g, '\\.')} personas`));
  c.users = c.ceil;
  assert.match(MV.sys.studio.audience(g, c), /Ya llegaste a todo tu público/);
});

// ——— Ronda 1: el público ya te conoce ———
/** Obliga a que la próxima obra sea un éxito y devuelve la obra. */
function forceHit(g, kind) {
  g.p.yearActs = {}; g.p.fame = 0; g.p.stats.smarts = 90;
  Object.keys(g.p.skills).forEach((k) => { g.p.skills[k] = 90; });
  for (let i = 0; i < 200; i++) {
    MV.sys.works.create(g, kind, '', '');
    const w = g.p.works[g.p.works.length - 1];
    if (w.hit) return w;
    g.p.fame = 0;
  }
  return assert.fail('sin éxito');
}

test('cada éxito que ya tuviste baja el premio y las regalías del siguiente, hasta el 20 %', () => {
  const g = adult(400, 0, 25);
  const [lo, hi] = MV.WORK_KINDS.cancion.hit;
  for (let n = 0; n < 40; n++) {
    const w = forceHit(g, 'cancion');
    const f = Math.max(0.2, Math.pow(0.8, n));
    assert.ok(w.earned >= Math.round(lo * f) && w.earned <= Math.round(hi * f), `éxito ${n + 1}: ${w.earned}`);
    assert.equal(w.royalty, Math.round(w.earned * MV.WORK_KINDS.cancion.royalty));
  }
  assert.equal(g.p.hits, 40, 'la cuenta no se pierde aunque se guarden solo 30 obras');
  // En una partida de antes, cuentan los éxitos de las obras guardadas.
  assert.equal(MV.sys.works.hits({ works: [{ hit: true }, { hit: false }, { hit: true }] }), 2);
});

test('40 años de obras: un programador que canta llega a $3M-$6M; cinco obras al año en 90, a $8M-$15M', () => {
  const A = require('./agent');
  const songs = [];
  for (let s = 1; s <= 120; s++) {
    MV.rng.seed(s);
    const g = MV.newGame({ seed: s }); const p = g.p;
    let guard = 0;
    while (!g.over && guard++ < 130) {
      A.resolveQueue(MV, g);
      if (g.over) break;
      if (p.age >= 18 && !p.prison) {
        if (p.age >= 23 && !p.job && !p.retired && p.age < 65) MV.sys.career.hire(g, MV.jobById('programador'), 0);
        if (p.age >= 23 && p.housing === 'padres') Money.rent(g, 'depto');
        if (p.job && p.age >= 65) MV.sys.career.retire(g);
        p.skills.musica = Math.min(90, p.skills.musica + 4);
        MV.sys.works.create(g, 'cancion', '', '');
        if (p.money > 40000) Money.invest(g, 'indice', p.money - 30000);
        if (p.money < 0 && p.inv.indice) Money.withdraw(g, 'indice');
      }
      A.resolveQueue(MV, g);
      if (g.over) break;
      MV.ageUp(g);
    }
    songs.push(MV.netWorth(g));
  }
  const med = quantile(sorted(songs), 0.5);
  assert.ok(med > 3e6 && med < 6e6, `programador con canciones: ${med}`);
  const five = [];
  for (let s = 1; s <= 200; s++) {
    const g = adult(s, 0, 25);
    Object.keys(g.p.skills).forEach((k) => { g.p.skills[k] = 90; });
    g.p.stats.smarts = 90;
    for (let y = 0; y < 40; y++) {
      g.p.yearActs = {};
      ['libro', 'cancion', 'cuadro', 'juego', 'app'].forEach((k) => MV.sys.works.create(g, k, '', ''));
      g.p.age++; MV.sys.works.yearly(g);
    }
    five.push(g.p.money);
  }
  const all = quantile(sorted(five), 0.5);
  assert.ok(all > 8e6 && all < 15e6, `cinco obras al año: ${all}`);
});

// ——— Ronda 1: quiebra personal ———
function broke(seed, age) {
  const g = adult(seed, -30000, age == null ? 30 : age);
  g.p.loans.push({ id: 'l', name: 'Préstamo personal', left: 50000, pay: 10000, start: g.p.age + 1 });
  return g;
}

test('quiebra: solo adultos, con más de $20.000 de deuda y nada que vender', () => {
  assert.ok(Money.bankruptcy(broke(410)).ok);
  assert.ok(!Money.bankruptcy(broke(410, 17)).show);
  const small = adult(411, -19000);
  assert.ok(!Money.bankruptcy(small).show);
  const rich = broke(412); rich.p.money = 100000;
  assert.ok(!Money.bankruptcy(rich).show, 'con efectivo para pagar no hay quiebra');
  [(g) => own(g, 'lujo', 1000), (g) => { g.p.inv.plazo = 100; }, (g) => { MV.sys.market.ensure(g); g.p.portfolio.BSUR = { shares: 1, cost: 40 }; },
    (g) => { g.p.business = { type: MV.BUSINESSES[0].id, value: 1000 }; }, (g) => { g.p.companies = [{ type: 'apps', value: 0, cash: 0 }]; },
    (g) => { g.p.pensionFund = 5000; }].forEach((give) => {
    const g = broke(413); give(g);
    assert.ok(!Money.bankruptcy(g).show);
    Money.bankrupt(g);
    assert.equal(g.p.money, -30000);
  });
});

test('quiebra: borra la deuda y los préstamos, y cuesta 7 años sin crédito y no repetir en 10', () => {
  const g = broke(414);
  g.p.stats.happy = 80;
  const msg = Money.bankrupt(g);
  assert.match(msg, /quiebra/i);
  assert.equal(g.p.money, 0); assert.equal(g.p.loans.length, 0); assert.equal(g.p.stats.happy, 65);
  g.p.job = { id: 'cajero', level: 0, salary: 30000, perf: 50, years: 1, start: 20, type: 'full' };
  g.p.age = 36;
  assert.match(MV.doAction(g, act('prestamo'), 5000).msg, /quiebra/i);
  assert.equal(g.p.loans.length, 0);
  assert.match(act('prestamo').blockedWhy(g), /hasta los 37/);
  g.p.money = 50000;
  assert.match(Money.buy(g, { type: 'casa', kind: 'Casa', icon: 'x', name: 'C', value: 100000, cond: 100 }, true), /quiebra/i);
  assert.equal(g.p.assets.length, 0);
  g.p.age = 37; g.p.yearActs = {};
  assert.equal(act('prestamo').blockedWhy(g), null);
  MV.doAction(g, act('prestamo'), 5000);
  assert.equal(g.p.loans.length, 1);
  g.p.loans[0].left = 60000; g.p.money = 0; g.p.age = 39;
  assert.ok(Money.bankruptcy(g).show); assert.match(Money.bankruptcy(g).why, /a los 40/);
  Money.bankrupt(g);
  assert.equal(g.p.loans.length, 1);
  g.p.age = 40;
  assert.ok(Money.bankruptcy(g).ok);
});

test('quiebra: el dinero sucio también se lo llevan', () => {
  const g = broke(416);
  g.p.dirty = 500000;
  assert.match(Money.bankrupt(g), /sin explicación/);
  assert.equal(g.p.dirty, 0);
});

test('divorcio por infidelidad: cuenta lo que pasaste a tus empresas el año anterior', () => {
  const g = adult(417, 0, 40);
  const n = MV.newNPC(g, { age: 40, money: 0 }); MV.addRel(g, n, 'conyuge', 60);
  g.p.companies = [{ id: 'c1', type: 'apps', name: 'A', value: 1e6, cash: 1e6, staff: [], apps: [] }];
  g.p.lastActs = { aportes: 1e6 }; g.p.yearActs = {};
  MV.sys.rels.divorce(g, n);
  assert.ok(n.money >= 200000, `el cónyuge recibe ${n.money}`);
});

test('quiebra: el heredero no la arrastra', () => {
  const g = broke(415);
  Money.bankrupt(g);
  const kid = MV.newNPC(g, { age: 25 });
  MV.addRel(g, kid, 'hijo', 80);
  MV.sys.legacy.die(g, 'x');
  const heir = MV.sys.legacy.continueAs(g, kid.id);
  assert.equal(Money.creditBlock(heir), null);
});

// ——— Ronda 1: menores ———
test('la vaquita reparte entre $20.000 y $60.000', () => {
  const d = MV.EV.byId.loteria_oficina;
  assert.deepEqual(d.choices[0].eff.ok.money, [20000, 60000]);
});

test('blackjack y "demandar a la revista": no dan plata en promedio', () => {
  [[50, -4], [80, 0], [100, 0]].forEach(([smarts, max]) => {
    const v = ev('blackjack', 100, smarts, 40, 40000);
    assert.ok(v < max + 1 && v > -15, `blackjack con ${smarts}: ${v}`);
  });
  const g = adult(416, 1e8);
  g.p.fame = 80;
  let total = 0;
  for (let i = 0; i < 20000; i++) {
    g.queue = []; MV.EV.push(g, 'escandalo', {}, true);
    const before = g.p.money;
    MV.EV.choose(g, 0);
    total += g.p.money - before;
  }
  assert.ok(total / 20000 < 0 && total / 20000 > -1500, `revista ${total / 20000}`);
});

test('en el tope, negociar dice que llegaste al tope y no "¡Lo lograste!"', () => {
  const J = MV.jobById('sport_futbol');
  for (let s = 0; s < 30; s++) {
    const g = adult(420 + s, 1000, 24);
    MV.sys.career.hire(g, J, 1);
    g.p.job.salary = 2 * J.pay[1]; g.p.skills.carisma = 100;
    choose(g, 'negociar_propio', {});
    const res = MV.EV.choose(g, 0);
    assert.ok(!/Lo lograste|Firmaste/.test(res.msg), res.msg);
    assert.match(res.msg, /tope/);
    assert.equal(g.p.job.salary, 2 * J.pay[1]);
  }
});
