/* Herencia, muerte y heredero: causas, aspiración, tutor, deudas, testamento, cementerio y colas. */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { load } = require('./load');

const BAD_TEXT = /undefined|null|NaN|\[object|\{\w+\}/;
const FOLKS = /\btus padres\b|\btu madre\b|\btu padre\b/i;

function game(seed, age, opts) {
  const MV = load({ seed });
  MV.resetGlobal();
  const g = MV.newGame(Object.assign({ seed, year: 2026 }, opts || {}));
  g.p.age = age;
  g.log.push({ age, year: g.year + age, items: [] });
  return { MV, g };
}
/** Borra la familia de nacimiento para armar la que haga falta. */
function alone(g) { g.p.rels = []; g.queue = []; delete g.p.flags.padreAusente; }
function person(MV, g, age, type, o) {
  const n = MV.newNPC(g, Object.assign({ age, country: g.p.country, last: g.p.last }, o || {}));
  const r = MV.addRel(g, n, type, 70);
  return { n, r };
}
const logText = (g) => g.log.map((y) => y.items.map((i) => i.t).join(' | ')).join(' | ');
const elders = (MV, g) => MV.rels(g, 'padre');

/** Muere con un hijo de esa edad y devuelve la partida del heredero. */
function heirOf(seed, kidAge, o) {
  const x = game(seed, 60);
  alone(x.g);
  const kid = person(x.MV, x.g, kidAge, 'hijo', Object.assign({ money: 0, job: '-' }, o || {}));
  if (x.setup) x.setup(x.g);
  return Object.assign(x, { kid: kid.n });
}
const dieAndContinue = (x) => { x.MV.sys.legacy.die(x.g, 'una prueba'); return x.MV.sys.legacy.continueAs(x.g, x.kid.id); };

// — 1. Muertes absurdas —

test('las muertes absurdas se leen bien después de "por" y no dependen de edad ni género', () => {
  const { MV } = game(1, 40);
  for (const c of MV.ABSURD_DEATHS) {
    assert.match(c, /^(un|una) /, c);
    assert.ok(!/\.$/.test(c), c);
    assert.ok(!/\b(te|tu|tus)\b|dormido|dormida/i.test(c), c);
    const { MV: M, g } = game(1, 50);
    M.sys.legacy.die(g, c);
    assert.ok(logText(g).includes(`Moriste a los 50 años por ${c}.`), logText(g));
    assert.ok(M.sys.legacy.summaryText(g).includes(`Murió por ${c}.`));
    assert.ok(!/\.\./.test(M.sys.legacy.summaryText(g)));
    assert.equal(M.sys.legacy.causeText(g.summary.cause), c);
    assert.equal(M.sys.legacy.causeText(M.global().graveyard[0].cause), c);
  }
});

test('las tumbas viejas con la frase entera se muestran sin romperse', () => {
  const { MV, g } = game(2, 50);
  assert.equal(MV.sys.legacy.causeText('Discutiste con un ganso. El ganso ganó.'), 'una discusión con un ganso, que ganó el ganso');
  assert.equal(MV.sys.legacy.causeText('un aneurisma'), 'un aneurisma');
  MV.sys.legacy.die(g, 'una prueba');
  g.summary.cause = 'Te golpeó un coco en la cabeza durante tus vacaciones.';
  const t = MV.sys.legacy.summaryText(g);
  assert.ok(!/por Te|\.\./.test(t), t);
});

test('con menos de 13 años no salen las muertes que no van con un niño', () => {
  const seen = (age) => {
    const { MV, g } = game(3, age);
    g.p.stats.health = 90; g.p.conds = [];
    MV.deathRate = () => 1;
    const out = new Set();
    for (let i = 0; i < 3000; i++) out.add(MV.sys.health.deathCheck(g));
    return { MV, out: [...out] };
  };
  const kid = seen(8);
  assert.ok(!kid.out.some((c) => /solárium|empanadas|tostadora/.test(c)), kid.out.join());
  assert.ok(kid.out.some((c) => kid.MV.ABSURD_DEATHS.includes(c)));
  const baby = seen(1);
  assert.ok(!baby.out.some((c) => baby.MV.ABSURD_DEATHS.includes(c)), baby.out.join());
  const adult = seen(30);
  assert.equal(adult.out.filter((c) => adult.MV.ABSURD_DEATHS.includes(c)).length, adult.MV.ABSURD_DEATHS.length);
});

// — 2. Aspiración del heredero —

test('quien continúa con 14 años o más elige aspiración ese primer año', () => {
  for (const age of [14, 16, 30]) {
    const ng = dieAndContinue(heirOf(4, age));
    const M = load({ seed: 4 });
    ng.queue = [];
    ng.p.stats.health = 100;
    M.sys.legacy.yearly(ng);
    const ev = ng.queue.find((q) => q.id === 'elegir_aspiracion');
    assert.ok(ev, 'sin aspiración a los ' + age);
    if (age < 18) assert.ok(!ev.ctx.opts.includes('capo'));
    ng.queue = [];
    ng.p.age++;
    M.sys.legacy.yearly(ng);
    assert.ok(!ng.queue.some((q) => q.id === 'elegir_aspiracion'), 'se preguntó dos veces');
  }
});

// — 3. Heredero menor huérfano —

test('un heredero menor sin madre ni padre vivo tiene tutor, y en pantalla se lee así', () => {
  const x = heirOf(5, 2);
  const ng = dieAndContinue(x);
  const t = elders(x.MV, ng);
  assert.equal(t.length, 1);
  assert.ok(t[0].n.age >= 18);
  assert.match(x.MV.relLabel(t[0].r.type, t[0].n), /^Tutora?$/);
  assert.match(logText(ng), /tutor/i);
  assert.ok(!BAD_TEXT.test(logText(ng)));
});

test('el tutor es primero un familiar que ya existe: abuelo, tío o hermano mayor', () => {
  const x = heirOf(6, 5);
  const sib = person(x.MV, x.g, 30, 'hijo', { money: 0, job: '-' });
  const uncle = person(x.MV, x.g, 55, 'hermano');
  const ng = dieAndContinue(x);
  assert.equal(elders(x.MV, ng)[0].n.id, uncle.n.id, 'el tío va antes que el hermano');
  const y = heirOf(7, 5);
  const big = person(y.MV, y.g, 30, 'hijo', { money: 0, job: '-' });
  const ng2 = dieAndContinue(y);
  assert.equal(elders(y.MV, ng2).length, 1);
  assert.equal(elders(y.MV, ng2)[0].n.id, big.n.id);
  assert.ok(!ng2.p.rels.some((r) => r.id === big.n.id && r.type === 'hermano'));
  assert.ok(sib);
});

test('con el otro progenitor vivo no hace falta tutor', () => {
  const x = heirOf(8, 5);
  const wife = person(x.MV, x.g, 35, 'conyuge');
  x.kid.otherParent = wife.n.id;
  const ng = dieAndContinue(x);
  assert.equal(elders(x.MV, ng).length, 1);
  assert.equal(elders(x.MV, ng)[0].n.id, wife.n.id);
  assert.ok(!elders(x.MV, ng)[0].n.tutor);
});

test('si muere el tutor, el menor recibe otro y el diario lo cuenta', () => {
  const x = heirOf(24, 6);
  const big = person(x.MV, x.g, 30, 'hijo', { money: 0, job: '-' });
  const uncle = person(x.MV, x.g, 55, 'hermano');
  const ng = dieAndContinue(x);
  const first = elders(x.MV, ng)[0].n;
  assert.equal(first.id, uncle.n.id);
  x.MV.sys.people.die(ng, first, 'vejez');
  ng.queue = [];
  x.MV.sys.legacy.yearly(ng);
  const t = elders(x.MV, ng);
  assert.equal(t.length, 1);
  assert.equal(t[0].n.id, big.n.id, 'el hermano mayor de edad toma el relevo');
  assert.match(x.MV.relLabel(t[0].r.type, t[0].n), /^Tutora?$/);
  assert.match(logText(ng), new RegExp(`${t[0].n.first}[^|]*es ahora tu tutora?`));
  x.MV.sys.people.die(ng, t[0].n, 'vejez');
  x.MV.sys.legacy.yearly(ng);
  assert.equal(elders(x.MV, ng).length, 1, 'sin familia, se crea otro');
  assert.ok(elders(x.MV, ng)[0].n.age >= 18);
  // Ya de adulto no hace falta.
  ng.p.age = 18;
  x.MV.sys.people.die(ng, elders(x.MV, ng)[0].n, 'vejez');
  x.MV.sys.legacy.yearly(ng);
  assert.equal(elders(x.MV, ng).length, 0);
});

test('un jugador menor que pierde a su madre y a su padre también recibe un tutor, una sola vez', () => {
  const { MV, g } = game(25, 9);
  const abuela = person(MV, g, 68, 'abuelo', { gender: 'f' });
  const folks = MV.rels(g, 'padre').map((x) => x.n);
  assert.ok(folks.length >= 1);
  folks.slice(1).forEach((n) => MV.sys.people.die(g, n, 'vejez'));
  MV.sys.legacy.yearly(g);
  assert.ok(!elders(MV, g)[0].n.tutor, 'con uno vivo no hace falta');
  MV.sys.people.die(g, folks[0], 'vejez');
  MV.sys.legacy.yearly(g); MV.sys.legacy.yearly(g);
  const now = elders(MV, g);
  assert.equal(now.length, 1);
  assert.ok(now[0].n.tutor && now[0].n.age >= 18);
  assert.ok(MV.rels(g, 'abuelo').every((x) => x.n.id !== now[0].n.id) || now[0].n.id !== abuela.n.id, 'no queda dos veces en la lista');
  assert.equal((logText(g).match(/es ahora tu tutora?/g) || []).length, 1);
});

test('la abuela que hizo de tutora vuelve a ser tu abuela a los 18 y deja la herencia de una abuela', () => {
  const { MV, g } = game(27, 9);
  alone(g);
  const a = person(MV, g, 60, 'abuelo', { gender: 'f', money: 100000 });
  g.p.money = 0; g.p.rels = g.p.rels.filter((r) => r.id === a.n.id);
  MV.sys.legacy.yearly(g);
  assert.equal(MV.relLabel(a.r.type, a.n), 'Tutora');
  const h = JSON.parse(JSON.stringify(g));
  g.p.age = 18;
  MV.sys.legacy.yearly(g);
  assert.equal(a.r.type, 'abuelo'); assert.ok(!a.n.tutor);
  const n = MV.person(h, a.n.id); MV.relOf(h, n.id).rel = 80; h.p.money = 0;
  MV.sys.people.die(h, n, 'vejez');
  assert.equal(h.p.money, 35000);
});

test('el cónyuge viudo es el primer candidato a tutor', () => {
  const x = heirOf(26, 6);
  person(x.MV, x.g, 70, 'padre');
  const wife = person(x.MV, x.g, 40, 'conyuge');
  const ng = dieAndContinue(x);
  assert.equal(elders(x.MV, ng).length, 1);
  assert.equal(elders(x.MV, ng)[0].n.id, wife.n.id);
  assert.ok(elders(x.MV, ng)[0].n.tutor);
});

test('el tutor solo "administra la herencia" si hay herencia', () => {
  const line = (money) => {
    const x = heirOf(27, 6);
    x.g.p.money = money; x.g.p.assets = []; x.g.p.loans = [];
    return dieAndContinue(x).log.flatMap((y) => y.items.map((i) => i.t)).find((t) => /es ahora tu tutor/.test(t));
  };
  assert.match(line(100000), /administra la herencia/);
  assert.ok(!/herencia|dinero/i.test(line(0)), line(0));
  assert.ok(!/herencia|dinero/i.test(line(-5000)));
});

/** Un estado que falta se salta; un error de programación, no (los errores vienen de otro contexto: se miran por nombre). */
const skip = (e) => { if (e.name === 'TypeError' || e.name === 'ReferenceError') throw e; };

/** Eventos que solo encola un sistema, con datos que aquí no hay: de ellos se revisa el texto escrito en el código. */
const NEEDS_CTX = ['pagar_universidad', 'entrevista', 'audicion', 'reclutamiento', 'prueba_deportiva', 'juicio', 'boda', 'despues_noche',
  'amante_oficial', 'infiel_descubierto', 'elegir_aspiracion', 'match', 'match_cita', 'oferta_trabajo', 'pedir_aumento', 'mem_favor',
  'mem_vuelta', 'mem_perdon', 'mem_venganza', 'comite_etica'];

/** Junta todo lo que se puede leer: eventos (texto, opciones y resultados) y actividades. */
function everyText(MV, g) {
  const out = [];
  g.log = [{ age: g.p.age, year: g.year, items: [] }]; // fuera el nacimiento, que sí nombra a la familia
  const base = JSON.stringify(g);
  const push = (where, t) => { if (t) out.push(where + ': ' + t); };
  MV.EV.list.forEach((d) => {
    if (NEEDS_CTX.includes(d.id)) {
      assert.ok(d.manual || d.pushOnly, d.id + ' sale solo: no puede saltarse');
      // Las líneas que ya preguntan por la persona (`MV.kin`) no cuentan.
      const src = (v) => (typeof v === 'function' ? String(v) : JSON.stringify(v) || '').split('\n').filter((l) => !l.includes('kin.')).join(' ');
      push(d.id, src(d.text));
      (d.choices || []).forEach((c) => { push(d.id, src(c.t)); push(d.id, src(c.eff)); });
      return;
    }
    for (let i = 0; i < 6; i++) {
      const h = JSON.parse(base);
      h.p.age = Math.max(d.age[0], Math.min(d.age[1], g.p.age));
      try {
        if (d.when && !d.pushOnly && !d.manual && !d.when(h)) continue;
        const ctx = {};
        if (d.target) { ctx.target = d.target(h); if (!ctx.target) continue; }
        if (d.ctx) Object.assign(ctx, d.ctx(h));
        if (!d.choices) { MV.fx.apply(h, d.auto, ctx); push(d.id, MV.EV.text(h, d, ctx)); continue; }
        push(d.id, MV.EV.text(h, d, ctx));
        d.choices.forEach((c, k) => {
          if (c.when && !c.when(h, ctx)) return;
          push(d.id, typeof c.t === 'function' ? c.t(h, ctx) : c.t);
          const h2 = JSON.parse(base);
          h2.p.age = h.p.age;
          MV.rng.seed(i * 31 + k);
          push(d.id, MV.fx.apply(h2, c.eff, Object.assign({}, ctx)));
          h2.log.forEach((y) => y.items.forEach((it) => push(d.id, it.t)));
        });
      } catch (e) { skip(e); }
    }
  });
  for (let i = 0; i < 12; i++) {
    MV.ACTS.forEach((a) => {
      const h = JSON.parse(base);
      MV.rng.seed(i * 17);
      try {
        if (a.when && !a.when(h)) return;
        push(a.id, typeof a.sub === 'function' ? a.sub(h) : a.sub);
        const opts = a.opts ? a.opts(h) || [] : [{ id: undefined }];
        opts.forEach((o) => { push(a.id, o.label); push(a.id, o.sub); });
        const o = opts[i % (opts.length || 1)];
        if (o) push(a.id, a.run(h, o.id));
      } catch (e) { skip(e); }
    });
  }
  return out;
}

test('sin madre ni padre vivos, ningún texto habla de "tus padres", "tu madre" ni "tu padre"', () => {
  for (const [age, tutor] of [[3, true], [9, true], [15, true], [9, false], [15, false], [30, false]]) {
    const { MV, g } = game(9, age);
    alone(g);
    if (tutor) person(MV, g, 45, 'padre').n.tutor = true;
    person(MV, g, 70, 'abuelo'); person(MV, g, age + 3, 'hermano');
    g.p.money = 5000; g.p.edu.stage = age >= 12 ? 'secundaria' : age >= 6 ? 'primaria' : null;
    g.p.flags.clase = 'media';
    const texts = everyText(MV, g);
    assert.ok(texts.length > 100, String(texts.length));
    const bad = [...new Set(texts.filter((t) => FOLKS.test(t)))];
    assert.deepEqual(bad, [], `a los ${age}`);
    const broken = [...new Set(texts.filter((t) => /\[object|\{q\}|\{Q\}/i.test(t)))];
    assert.deepEqual(broken, [], `a los ${age}`);
  }
});

test('con solo la madre, nada habla de "tu padre" ni de "tus padres"', () => {
  const { MV, g } = game(10, 9);
  alone(g);
  person(MV, g, 35, 'padre', { gender: 'f' });
  g.p.edu.stage = 'primaria'; g.p.flags.clase = 'media';
  const bad = [...new Set(everyText(MV, g).filter((t) => /\btus padres\b|\btu padre\b/i.test(t)))];
  assert.deepEqual(bad, []);
});

// — 4. Causa de muerte —

test('una enfermedad leve nunca figura como causa de muerte', () => {
  const { MV, g } = game(11, 80);
  const light = ['resfriado', 'gripe', 'piojos', 'migrana', 'insomnio', 'alergia', 'artritis', 'hipocondria', 'varicela', 'asma', 'depresion', 'ansiedad'];
  g.p.conds = light.map((id) => ({ id, since: 80 }));
  const names = light.map((id) => MV.CONDITIONS[id].name.toLowerCase());
  MV.deathRate = () => 1;
  for (const health of [0, 60]) {
    g.p.stats.health = health;
    for (let i = 0; i < 500; i++) {
      const c = MV.sys.health.deathCheck(g);
      assert.ok(!names.some((n) => c.includes(n)), c);
    }
  }
  g.p.conds.push({ id: 'cancer', since: 80 });
  g.p.stats.health = 0;
  assert.equal(MV.sys.health.deathCheck(g), 'complicaciones de un cáncer');
});

test('las complicaciones se leen bien en las cuatro partes, también en tumbas viejas', () => {
  const probe = load();
  for (const [id, C] of Object.entries(probe.CONDITIONS)) {
    if (!C.grave) continue;
    const { MV, g } = game(29, 70);
    g.p.conds = [{ id, since: 70 }]; g.p.stats.health = 0;
    const cause = MV.sys.health.deathCheck(g);
    assert.match(cause, /^complicaciones (del|de la|de un|de una) \S/, cause);
    MV.sys.legacy.die(g, cause);
    assert.ok(logText(g).includes(`por ${cause}.`));
    assert.ok(MV.sys.legacy.summaryText(g).includes(`Murió por ${cause}.`));
    assert.equal(MV.sys.legacy.causeText(MV.global().graveyard[0].cause), cause);
    assert.equal(MV.sys.legacy.causeText(`complicaciones por ${C.name.toLowerCase()}`), cause);
  }
});

// — 5. El heredero es quien el jugador conocía —

test('el heredero conserva el trabajo que se le vio', () => {
  for (const [gender, job, id] of [['f', 'Enfermera', 'enfermero'], ['m', 'Jardinero', null], ['f', 'Médica', 'medico']]) {
    const probe = load();
    const J = probe.JOBS.find((j) => j.titles.some((t) => probe.gt(t, gender) === job));
    if (!J) { assert.ok(!id, 'no existe el empleo ' + job); continue; }
    for (let i = 0; i < 8; i++) {
      const x = heirOf(20 + i, 33, { gender, job });
      const ng = dieAndContinue(x);
      assert.ok(ng.p.job, job);
      assert.equal(ng.p.job.id, J.id);
      assert.equal(x.MV.sys.career.title(ng.p), job);
    }
  }
  const x = heirOf(30, 33, { job: 'Desempleada', gender: 'f' });
  assert.equal(dieAndContinue(x).p.job, null);
});

test('a un hijo propio no se le inventan cónyuge ni hijos', () => {
  for (let i = 0; i < 100; i++) {
    const ng = dieAndContinue(heirOf(100 + i, 32));
    assert.equal(ng.p.rels.filter((r) => ['conyuge', 'pareja', 'hijo'].includes(r.type)).length, 0, 'semilla ' + (100 + i));
    assert.ok(!ng.p.counters.bodas);
  }
});

// — 6. Herencia con deudas —

const eqOf = (ng, a) => a.value + (a.building ? a.building.cost : 0) - ng.p.loans.filter((l) => l.assetId === a.id).reduce((s, l) => s + l.left, 0);
const houseAsset = (id, value) => ({ id, type: 'casa', kind: 'Casa', icon: '🏡', name: 'Casa ' + id, value, cond: 90, upgrades: [] });

test('cada bien heredado llega con su hipoteca', () => {
  const x = heirOf(12, 30);
  x.g.p.money = 1e5;
  x.g.p.assets = [houseAsset('h1', 5e6)];
  x.g.p.home = 'h1'; x.g.p.housing = 'propia';
  x.g.p.loans = [{ id: 'l1', name: 'Hipoteca: Casa h1', left: 4.5e6, pay: 180000, start: 41, assetId: 'h1' }];
  const worth = x.MV.netWorth(x.g);
  const ng = dieAndContinue(x);
  assert.equal(ng.p.loans.length, 1);
  assert.equal(ng.p.loans[0].assetId, ng.p.assets[0].id);
  assert.equal(ng.p.loans[0].left, 4.5e6);
  assert.ok(ng.p.loans[0].start <= 31, 'empieza a pagar con la edad del heredero');
  assert.ok(x.MV.netWorth(ng) <= worth, `${x.MV.netWorth(ng)} > ${worth}`);
});

test('si las deudas superan lo que hay, se venden bienes, se explica y nada queda negativo', () => {
  const x = heirOf(13, 30);
  x.g.p.money = -300000;
  x.g.p.assets = [houseAsset('h1', 400000), { id: 'c1', type: 'auto', kind: 'Sedán', icon: '🚗', name: 'Sedán', value: 15000, cond: 80 }];
  x.g.p.loans = [{ id: 'l2', name: 'Préstamo personal', left: 50000, pay: 1000, start: 20, assetId: null }];
  x.g.p.home = 'h1'; x.g.p.housing = 'propia';
  const worth = x.MV.netWorth(x.g);
  const ng = dieAndContinue(x);
  assert.equal(worth, 65000);
  assert.ok(!ng.p.assets.some((a) => a.id === 'h1' || a.kind === 'Casa'));
  assert.ok(x.MV.netWorth(ng) >= 0 && x.MV.netWorth(ng) <= worth, String(x.MV.netWorth(ng)));
  assert.equal(ng.p.loans.length, 0, 'las deudas personales no se heredan');
  assert.match(logText(ng), /se vendi.*Casa h1/i);
});

test('con patrimonio negativo, un bien bajo el agua no tapa a uno sano', () => {
  for (const age of [30, 10]) {
    const x = heirOf(23, age);
    x.g.p.money = 0;
    x.g.p.assets = [houseAsset('h1', 300000), { id: 't1', type: 'terreno', kind: 'Terreno', icon: '🌱', name: 'Terreno', value: 100000, cond: 100 }];
    x.g.p.loans = [{ id: 'l1', name: 'Hipoteca', left: 500000, pay: 1000, start: 30, assetId: 't1' }];
    x.g.p.home = 'h1'; x.g.p.housing = 'propia';
    assert.equal(x.MV.netWorth(x.g), -100000);
    const ng = dieAndContinue(x);
    assert.equal(x.MV.netWorth(ng), 0, `a los ${age}`);
    assert.equal(ng.p.assets.length, 0);
    assert.equal(ng.p.loans.length, 0);
  }
});

test('un terreno en obra se hereda con lo gastado, una sola vez', () => {
  const x = heirOf(14, 30);
  x.g.p.money = 0; x.g.p.loans = [];
  x.g.p.assets = [{ id: 't1', type: 'terreno', kind: 'Terreno', icon: '🌱', name: 'Terreno', value: 100000, cond: 100, building: { what: 'casa', cost: 100000 } }];
  const worth = x.MV.netWorth(x.g);
  const ng = dieAndContinue(x);
  assert.equal(worth, 200000);
  assert.equal(x.MV.netWorth(ng), 200000);
  assert.equal(ng.p.money, 0);
});

test('200 herencias al azar: nadie recibe más de lo que había', () => {
  const MV = load({ seed: 15 });
  const U = MV.U;
  let houses = 0, sold = 0, loans = 0, broke = 0;
  for (let i = 0; i < 200; i++) {
    MV.resetGlobal();
    const g = MV.newGame({ seed: 1000 + i });
    g.p.age = 60; alone(g);
    g.p.money = U.int(-400000, 500000);
    g.p.loans = [];
    const nKids = U.int(1, 4), kids = [];
    for (let k = 0; k < nKids; k++) kids.push(person(MV, g, U.int(5, 35), 'hijo', { money: 0, job: '-' }).n);
    const nAssets = U.int(0, 4);
    for (let k = 0; k < nAssets; k++) {
      const value = U.int(1, 80) * 10000;
      const a = U.chance(0.6) ? houseAsset('h' + k, value) : { id: 'x' + k, type: 'terreno', kind: 'Terreno', icon: '🌱', name: 'Terreno ' + k, value, cond: 100 };
      if (a.type === 'terreno' && U.chance(0.3)) a.building = { what: 'casa', cost: value };
      g.p.assets.push(a);
      if (U.chance(0.5)) g.p.loans.push({ id: 'l' + k, name: 'Hipoteca', left: Math.round(value * U.float(0.1, 2)), pay: 10000, start: 30, assetId: a.id });
    }
    if (U.chance(0.4)) g.p.loans.push({ id: 'lp', name: 'Préstamo', left: U.int(1000, 300000), pay: 1000, start: 30, assetId: null });
    if (kids.length > 1 && U.chance(0.3)) g.p.heirId = kids[0].id;
    MV.sys.legacy.die(g, 'una prueba');
    const worth = Math.max(0, g.summary.worth);
    let parts = 0;
    for (const kid of kids) {
      const est = MV.sys.legacy.estateFor(g, kid.id);
      parts += est.total;
      const ng = MV.sys.legacy.continueAs(g, kid.id);
      const net = MV.netWorth(ng);
      const eq = ng.p.assets.reduce((s, a) => s + eqOf(ng, a), 0);
      const where = `vida ${i}: había ${g.summary.worth}, recibió ${net} (parte ${est.total}, bienes ${eq})`;
      assert.ok(net >= -2, where);
      assert.ok(net <= worth + 2, where);
      if (g.summary.worth < 0 && g.p.assets.some((a) => eqOf(g, a) > 0)) broke++;
      // Lo que pasa de su parte solo puede ser la casa familiar o, para un único heredero, los bienes.
      assert.ok(net <= Math.max(est.total, eq) + 2, where);
      assert.ok(ng.p.money >= 0, where);
      assert.ok(ng.p.loans.every((l) => ng.p.assets.some((a) => a.id === l.assetId)), where);
      houses += ng.p.assets.length; loans += ng.p.loans.length; sold += est.sold.length;
    }
    assert.ok(parts <= Math.round(worth * 0.9) + kids.length, `vida ${i}: partes ${parts} de ${worth}`);
  }
  assert.ok(houses > 50 && loans > 20 && sold > 20 && broke > 10, `${houses} ${loans} ${sold} ${broke}`);
});

// — 7. Dejarle todo a la mascota —

test('"Dejarle todo a la mascota" deja al heredero un 20 % y lo cuenta', () => {
  const run = (pet) => {
    const x = heirOf(16, 30);
    x.g.p.age = 70; x.g.p.money = 1e6; x.g.p.loans = [];
    x.g.p.assets = [houseAsset('h1', 500000)]; x.g.p.home = 'h1'; x.g.p.housing = 'propia';
    person(x.MV, x.g, 40, 'hijo', { money: 0, job: '-' });
    const n = x.MV.newPet(x.g, 'gato', { age: 2 }); x.MV.addRel(x.g, n, 'mascota', 80);
    if (pet) {
      x.g.queue = [];
      x.MV.EV.push(x.g, 'pelea_herencia', {}, true);
      const i = x.MV.EV.view(x.g).choices.find((c) => /mascota/.test(c.label)).i;
      x.MV.EV.choose(x.g, i);
    }
    const ng = dieAndContinue(x);
    return { net: x.MV.netWorth(ng), ng };
  };
  const a = run(false), b = run(true);
  assert.ok(b.net <= a.net * 0.2 + 2, `${b.net} de ${a.net}`);
  assert.ok(b.net > 0);
  assert.match(logText(b.ng), /mascota/i);
  assert.ok(!/mascota/i.test(logText(a.ng)));
});

test('la venta por la mascota no habla de deudas', () => {
  const run = (debt) => {
    const x = heirOf(28, 30);
    x.g.p.money = 1000; x.g.p.loans = debt ? [{ id: 'l', name: 'Préstamo', left: 5000, pay: 100, start: 30, assetId: null }] : [];
    x.g.p.assets = [houseAsset('h1', 500000)]; x.g.p.home = 'h1';
    x.MV.addRel(x.g, x.MV.newPet(x.g, 'gato', { age: 2 }), 'mascota', 80);
    x.g.p.flags.herenciaMascota = true;
    return dieAndContinue(x).log.flatMap((y) => y.items.map((i) => i.t)).find((t) => /se vendi/.test(t));
  };
  assert.match(run(false), /mascota/);
  assert.ok(!/deudas/.test(run(false)), run(false));
  assert.match(run(true), /deudas/);
});

test('nombrar heredero después anula el testamento de la mascota', () => {
  const { MV, g } = game(17, 70);
  alone(g);
  const kid = person(MV, g, 40, 'hijo');
  g.p.flags.herenciaMascota = true;
  MV.sys.rels.actions(g, kid.r, kid.n).find((a) => a.id === 'heredero').run(g);
  assert.ok(!g.p.flags.herenciaMascota);
});

// — 8. Género —

test('los textos concuerdan con la persona y con la mascota', () => {
  const { MV, g } = game(18, 80, { gender: 'f' });
  g.p.money = 2e7;
  assert.match(MV.sys.legacy.epitaph(g), /^Murió rica\./);
  const pet = MV.newPet(g, 'perro', { age: 3 }); pet.gender = 'f';
  MV.addRel(g, pet, 'mascota', 80);
  g.queue = [];
  MV.sys.people.die(g, pet, 'vejez');
  const info = g.queue.find((q) => q.info).info;
  assert.equal(info.title, 'Adiós, compañera');
  assert.ok(!/el mejor|lo recuerdes/.test(info.text), info.text);
  let found = false;
  for (let seed = 1; seed < 200 && !found; seed++) {
    const h = MV.newGame({ seed, gender: 'f' });
    const t = logText(h);
    assert.ok(!/el último en elegir/.test(t), t);
    found = /la última en elegir/.test(t);
  }
  assert.ok(found);
});

// — 9. Consecuencias programadas sobre quien ya no está —

test('el préstamo a alguien que murió tiene texto propio y no cambia la relación', () => {
  const { MV, g } = game(19, 30);
  const f = person(MV, g, 30, 'amigo');
  MV.EV.later(g, 'amigo_devuelve', 1, { target: f.n.id });
  f.n.alive = false;
  g.p.age++; g.queue = [];
  const money = g.p.money;
  g.log.push({ age: g.p.age, year: g.year, items: [] });
  MV.EV.runYear(g);
  const t = logText(g);
  assert.ok(t.includes(f.n.first), t);
  assert.ok(!/excusa|abuela/.test(t), t);
  assert.equal(f.r.rel, 70);
  assert.equal(g.p.money, money);
});

test('un evento programado para alguien que ya no está desaparece', () => {
  const { MV, g } = game(20, 30);
  const f = person(MV, g, 30, 'amigo'), h = person(MV, g, 30, 'amigo');
  MV.ev({ id: 'prueba_luego', manual: true, text: 'Volvió {t}.', auto: { happy: 1 } });
  MV.EV.later(g, 'prueba_luego', 1, { target: f.n.id });
  MV.EV.later(g, 'prueba_luego', 1, { target: h.n.id });
  f.n.alive = false; MV.removeRel(g, h.n.id);
  g.p.age++;
  MV.EV.runYear(g);
  assert.ok(!/Volvió/.test(logText(g)), logText(g));
  assert.equal(g.later.length, 0);
});

// — 10. Cementerio —

test('volver a morir con la misma vida reemplaza su tumba', () => {
  const { MV, g } = game(21, 40);
  const saved = JSON.stringify(g);
  MV.sys.legacy.die(g, 'un aneurisma');
  const again = JSON.parse(saved);
  again.p.age = 55; again.year += 15;
  MV.sys.legacy.die(again, 'un paro cardíaco');
  const glob = MV.global();
  assert.equal(glob.graveyard.length, 1);
  assert.equal(glob.graveyard[0].cause, 'un paro cardíaco');
  assert.equal(glob.lives, 1);
});
