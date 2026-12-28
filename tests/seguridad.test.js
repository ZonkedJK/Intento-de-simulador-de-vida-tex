/* Seguridad con menores: romance, violencia, contenido adulto y centro de menores. */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { load } = require('./load');
const { live } = require('./agent');

const BAD_TEXT = /undefined|null|NaN|\[object|\{\w+\}/;
const ROMANTIC = ['pareja', 'conyuge', 'amante'];
const ROMANTIC_ACTS = ['coquetear', 'cita', 'cita_teen', 'intimidad', 'bebe', 'proponer', 'poema', 'bailar', 'cena_casera', 'desayuno', 'sorpresa', 'series', 'convivir', 'votos', 'espiar_celular'];

/** La regla escrita de nuevo, a propósito: la prueba no depende de la del juego. */
const okAges = (a, b) => (a >= 18 && b >= 18) || (a >= 14 && b >= 14 && a < 18 && b < 18 && Math.abs(a - b) <= 2);

function game(seed, age, gender) {
  const MV = load({ seed });
  const g = MV.newGame({ seed, gender: gender || 'f', year: 2026 });
  Object.values(g.people).forEach((n) => { n.age += age; });
  g.p.age = age;
  g.log.push({ age, year: g.year + age, items: [] });
  return { MV, g };
}

function person(MV, g, age, type, rel, o) {
  const n = MV.newNPC(g, Object.assign({ age, country: g.p.country }, o || {}));
  const r = MV.addRel(g, n, type, rel == null ? 70 : rel);
  return { n, r };
}

const acts = (MV, g, x) => MV.sys.rels.actions(g, x.r, x.n);
const ids = (MV, g, x) => acts(MV, g, x).map((a) => a.id);
const logText = (g) => g.log.map((y) => y.items.map((i) => i.t).join(' | ')).join(' | ');
const romances = (MV, g) => MV.rels(g, ROMANTIC);

/** Encola el evento y devuelve la vista (o null). */
function pushView(MV, g, id, ctx) {
  g.queue = [];
  MV.EV.push(g, id, ctx || {}, true);
  return MV.EV.view(g);
}

/* ——— 1. Guardia de vidas ——— */
/** ¿Alguna pareja viva que no respete la regla de edad? */
const wrongAges = (MV, g) => romances(MV, g).filter(({ n }) => n.species === 'humano' && !okAges(g.p.age, n.age));

test('guardia: 100 vidas hasta los 30 sin romance ni violencia prohibidos', () => {
  // La vida al azar casi no llega a estos casos: se siembran en parte de las vidas y se exige un mínimo de cada uno.
  const seen = { parejaTeen: 0, amanteMenor: 0, amanteAdulto: 0, mafia16: 0, centro: 0, cierres: 0, cierresPareja: 0 };
  for (let i = 0; i < 100; i++) {
    const seed = 7000 + i;
    const MV = load({ seed });
    const g = MV.newGame({ seed });
    const run = MV.EV.runYear;
    MV.EV.runYear = (gg) => {
      assert.deepEqual(wrongAges(MV, gg).map((x) => x.n.age), [], `semilla ${seed}, edad ${gg.p.age}: eventos con una pareja que no cierra`);
      return run.call(MV.EV, gg);
    };
    const close = MV.sys.rels.closeMismatched;
    MV.sys.rels.closeMismatched = (gg) => {
      const before = romances(MV, gg).length;
      const couples = MV.rels(gg, 'pareja').length;
      close(gg);
      seen.cierresPareja += couples - MV.rels(gg, 'pareja').length;
      seen.cierres += before - romances(MV, gg).length;
    };
    let last = -1, lover = null;
    const plant = () => {
      const p = g.p;
      if (g.over || p.age === last) return;
      last = p.age;
      // En las vidas sin `social` (ese jugador corta las parejas antes de los 18).
      if (i % 2 === 1 && p.age === 15 && !p.prison && !MV.partner(g)) {
        person(MV, g, i % 4 === 1 ? 16 : 14, 'pareja', 90);
        seen.parejaTeen++;
      }
      if (i % 4 === 0 && p.age === 15) { lover = { id: person(MV, g, 15, 'amante', 90).n.id, age: p.age }; seen.amanteMenor++; }
      if (i % 4 === 2 && p.age === 25) { person(MV, g, 25, 'amante', 90); seen.amanteAdulto++; }
      if (i % 3 === 1 && p.age === 16 && !p.prison) { MV.sys.career.hire(g, MV.jobById('mafia')); seen.mafia16++; }
      if (i % 5 === 2 && p.age === 14 && !p.prison) { MV.sys.crime.jail(g, 3, 'Hurto'); seen.centro++; }
    };
    const check = () => {
      const p = g.p, where = `semilla ${seed}, edad ${p.age}`;
      if (g.over) return;
      for (const r of p.rels) {
        const n = g.people[r.id];
        if (!n || !n.alive || n.species !== 'humano') continue;
        if (ROMANTIC.includes(r.type)) assert.ok(okAges(p.age, n.age), `${where}: ${r.type} de ${n.age}`);
        // El amante sembrado dura hasta que termine el año.
        if (p.age < 18 && !(lover && lover.id === r.id && lover.age === p.age)) assert.notEqual(r.type, 'amante', `${where}: menor con amante`);
        r.acts = r.acts || {};
        const list = MV.sys.rels.actions(g, r, n).map((a) => a.id);
        const banned = [];
        if (n.age < 18) banned.push('atacar', 'asesinar', 'intimidad', 'proponer', 'fiesta_amigo');
        if (!okAges(p.age, n.age)) banned.push(...ROMANTIC_ACTS);
        if (p.age >= 18 && n.age < 18) banned.push('insultar');
        const bad = list.filter((id) => banned.includes(id));
        assert.deepEqual(bad, [], `${where}: ${r.type} de ${n.age} ofrece ${bad.join(', ')}`);
      }
      if (p.prison && p.age < 18) {
        const bad = MV.sys.crime.prisonActions(g).map((a) => a.id).filter((id) => ['pandilla', 'pelear', 'motin', 'fuga'].includes(id));
        assert.deepEqual(bad, [], `${where}: preso menor con ${bad}`);
      }
      plant();
      if (p.age >= 30) g.over = true;
    };
    live(MV, g, { social: i % 2 === 0, school: i % 3 === 0 ? 'amable' : undefined, check });
  }
  const min = { parejaTeen: 30, amanteMenor: 15, amanteAdulto: 10, mafia16: 20, centro: 12, cierres: 30, cierresPareja: 15 };
  Object.keys(min).forEach((k) => assert.ok(seen[k] >= min[k], `${k}: ${seen[k]} (${JSON.stringify(seen)})`));
});

test('los eventos del año se arman después de cerrar las parejas que ya no cierran', () => {
  for (const [mine, theirs] of [[17, 16], [16, 17]]) {
    const { MV, g } = game(1, mine);
    const x = person(MV, g, theirs, 'pareja', 90);
    let asked = 0;
    const run = MV.EV.runYear;
    MV.EV.runYear = (gg) => { asked++; assert.equal(x.r.type, 'amigo', `${mine}/${theirs}`); return run.call(MV.EV, gg); };
    yearTurns(MV, g);
    assert.equal(asked, 1);
  }
});

/* ——— 2 y 3. Parejas que dejan de cerrar ——— */
function yearTurns(MV, g) {
  g.queue = [];
  MV.sys.health.deathCheck = () => null;
  MV.sys.people.die = () => {};
  MV.ageUp(g);
}

test('cumplir 18 con pareja o amante de 16 termina en amistad, sin drama', () => {
  for (const [mine, theirs, type] of [[17, 16, 'pareja'], [16, 17, 'pareja'], [17, 16, 'amante'], [16, 17, 'amante']]) {
    const { MV, g } = game(1, mine);
    const x = person(MV, g, theirs, type, 80);
    g.p.flags.convive = x.n.id;
    g.p.flags.buscandoBebe = true;
    yearTurns(MV, g);
    const where = `${mine}/${theirs} ${type}`;
    assert.equal(x.r.type, 'amigo', where);
    assert.ok(x.r.rel >= 70, where + ': la relación numérica se conserva');
    assert.ok(!g.p.flags.convive && !g.p.flags.buscandoBebe, where);
    assert.match(logText(g), new RegExp(`Tú y ${x.n.first} decidieron ser amig[oa]s`), where);
    assert.equal(MV.sys.memory.stalker(g), null, where);
    assert.ok(!(x.r.mem || []).some((m) => m.v < 0), where);
    g.queue = [];
    assert.deepEqual(ids(MV, g, x).filter((id) => ROMANTIC_ACTS.includes(id)), [], where);
  }
});

test('un menor con amante de su edad queda en amistad', () => {
  const { MV, g } = game(2, 15);
  const a = person(MV, g, 15, 'pareja');
  const b = person(MV, g, 15, 'amante');
  yearTurns(MV, g);
  assert.equal(a.r.type, 'pareja');
  assert.equal(b.r.type, 'amigo');
});

test('un evento de pareja en la cola desaparece sin error', () => {
  for (const id of ['primera_cita', 'drama_pareja_teen', 'boda', 'proteccion', 'despues_noche', 'infiel_descubierto', 'embarazo_sorpresa', 'pareja_celosa', 'pareja_propone']) {
    const { MV, g } = game(3, 19);
    const x = person(MV, g, 17, 'pareja');
    g.queue = [{ id, ctx: { target: x.n.id, lover: 'Sam' } }];
    assert.equal(MV.EV.view(g), null, id);
    assert.equal(g.queue.length, 0, id);
  }
});

test('al cargar una partida vieja, la pareja que no cierra queda en amistad', () => {
  const { MV, g } = game(4, 19);
  const x = person(MV, g, 17, 'pareja');
  const k = person(MV, g, 14, 'amigo');
  k.r.mem = [{ k: 'golpe', a: 18, v: -3 }];
  MV.saveSlot(0, g);
  const h = MV.loadSlot(0);
  assert.equal(MV.relOf(h, x.n.id).type, 'amigo');
  assert.match(logText(h), /decidieron ser amig[oa]s/);
  assert.deepEqual(MV.relOf(h, k.n.id).mem, [], 'el recuerdo de un golpe a un menor se borra');
  MV.saveGame(g);
  assert.equal(MV.relOf(MV.loadGame(), x.n.id).type, 'amigo');
});

/* ——— 4. startDating ——— */
test('startDating no crea romance si las edades no cierran o el menor ya tiene pareja', () => {
  for (const [mine, theirs] of [[13, 13], [13, 14], [30, 17], [17, 30], [14, 17]]) {
    const { MV, g } = game(5, mine);
    const n = MV.newNPC(g, { age: theirs });
    const msg = MV.sys.rels.startDating(g, n);
    assert.equal(romances(MV, g).length, 0, `${mine}/${theirs}`);
    assert.ok(msg && !BAD_TEXT.test(msg) && !/sales con|aventura/i.test(msg), msg);
  }
  const { MV, g } = game(6, 16);
  person(MV, g, 16, 'pareja');
  MV.sys.rels.startDating(g, MV.newNPC(g, { age: 16 }));
  assert.equal(MV.rels(g, 'amante').length, 0);
  assert.equal(romances(MV, g).length, 1);
});

test('el romance empieza a los 14', () => {
  const { MV, g } = game(7, 13);
  assert.ok(!MV.actsFor(g, 'amor').some((a) => a.id === 'conocer_teen'));
  assert.deepEqual(MV.EV.byId.primer_beso.age, [14, 17]);
  assert.deepEqual(MV.EV.byId.drama_pareja_teen.age, [14, 17]);
  g.p.age = 15;
  assert.ok(MV.actsFor(g, 'amor').some((a) => a.id === 'conocer_teen'));
  assert.ok(MV.EV.eligible(g, MV.EV.byId.primer_beso));
  person(MV, g, 15, 'pareja');
  assert.ok(!MV.actsFor(g, 'amor').some((a) => a.id === 'conocer_teen'));
  assert.equal(MV.EV.eligible(g, MV.EV.byId.primer_beso), null);
});

test('amor_infantil es una historia de amistad', () => {
  for (const gender of ['m', 'f']) {
    const { MV, g } = game(8, 10, gender);
    const v = pushView(MV, g, 'amor_infantil');
    const all = [v.title, v.text].concat(v.choices.map((c) => c.label));
    for (let i = 0; i < 3; i++) for (let s = 0; s < 10; s++) { MV.rng.seed(s); pushView(MV, g, 'amor_infantil'); all.push(MV.EV.choose(g, i).msg); }
    const t = all.join(' ');
    assert.ok(!BAD_TEXT.test(t), t);
    assert.ok(!/gusta|pelo|rojo|roja|amor|beso/i.test(t), t);
    assert.match(v.text, gender === 'f' ? /amiga\b/ : /amigo\b/);
  }
});

/* ——— 5. Violencia ——— */
test('no se puede atacar ni matar a un menor, ni un adulto insultarlo', () => {
  for (const type of ['hijo', 'nieto', 'hermano', 'amigo', 'enemigo']) {
    for (const [mine, theirs] of [[35, 1], [35, 15], [16, 15], [12, 12]]) {
      const { MV, g } = game(9, mine);
      const x = person(MV, g, theirs, type);
      const list = ids(MV, g, x);
      assert.ok(!list.includes('atacar') && !list.includes('asesinar'), `${mine} → ${type} ${theirs}: ${list}`);
      if (mine >= 18) assert.ok(!list.includes('insultar'), `${mine} → ${type} ${theirs}`);
      g.p.money = 1e6;
      for (const m of ['veneno', 'accidente', 'sicario']) {
        const karma = g.p.karma;
        const msg = MV.sys.crime.murder(g, x.n.id, m);
        assert.ok(x.n.alive && g.p.karma === karma && g.p.money === 1e6 && !g.queue.length, msg);
      }
    }
  }
});

test('un jugador menor que ataca a un adulto no sale golpeado', () => {
  for (let s = 0; s < 40; s++) {
    const { MV, g } = game(100 + s, 15);
    const x = person(MV, g, 30, 'amigo');
    const a = acts(MV, g, x).find((y) => y.id === 'atacar');
    const health = g.p.stats.health;
    const res = MV.doAction(g, a, undefined, {});
    assert.equal(g.p.stats.health, health, res.msg);
    assert.ok(!/devolvió el doble|golpe/i.test(res.msg), res.msg);
  }
});

/* ——— Acciones de adulto con menores y bebés ——— */
test('con un menor: cumplidos neutros y sin salir de fiesta', () => {
  for (const [mine, theirs] of [[35, 15], [15, 40], [15, 15]]) {
    const { MV, g } = game(10, mine);
    const x = person(MV, g, theirs, 'hermano', 50);
    for (let s = 0; s < 30; s++) {
      MV.rng.seed(s);
      const msg = acts(MV, g, x).find((a) => a.id === 'cumplido').run(g);
      assert.ok(!/sonrojó|sonrisa preciosa|corte de pelo/i.test(msg), msg);
    }
    assert.ok(!ids(MV, g, person(MV, g, theirs, 'amigo')).includes('fiesta_amigo') || theirs >= 18);
  }
});

test('con un bebé solo hay cosas de bebé', () => {
  const { MV, g } = game(11, 30);
  g.p.flags.emigro = true;
  const x = person(MV, g, 1, 'hijo', 50);
  x.n.traits = ['chismoso', 'fiestero'];
  const list = ids(MV, g, x);
  for (const id of ['conversar', 'cumplido', 'insultar', 'discutir', 'broma', 'videollamada']) assert.ok(!list.includes(id), id);
  for (let s = 0; s < 30; s++) {
    MV.rng.seed(s);
    const msg = acts(MV, g, x).find((a) => a.id === 'tiempo').run(g);
    assert.match(msg, /cochecito|siesta|juguete/, msg);
    assert.ok(!BAD_TEXT.test(msg), msg);
  }
});

test('regalos: ni alcohol ni anillos entre menores', () => {
  for (const [mine, theirs] of [[35, 15], [15, 40]]) {
    const { MV, g } = game(12, mine);
    g.p.money = 1e7;
    const x = person(MV, g, theirs, 'amigo');
    const opts = acts(MV, g, x).find((a) => a.id === 'regalo').opts(g).map((o) => o.id);
    assert.ok(!opts.includes('vino') && !opts.includes('anillo'), opts.join(','));
    MV.sys.rels.giveGift(g, x.n.id, 'vino');
    assert.equal(g.p.money, 1e7);
  }
});

/* ——— 6. Audición ——— */
test('audicion: a los 16 y 17 se cae bien, a los 18 se coquetea', () => {
  for (const job of ['actor', 'modelo']) {
    for (const age of [16, 17, 18]) {
      const { MV, g } = game(13, age);
      g.p.money = 1e6;
      const v = pushView(MV, g, 'audicion', { job });
      const label = v.choices.find((c) => c.i === 2).label;
      if (age < 18) {
        assert.match(label, /Caerle bien al director/);
        assert.ok(!v.choices.some((c) => /Coquetear/.test(c.label)));
        const karma = g.p.karma;
        MV.EV.choose(g, 2);
        assert.equal(g.p.karma, karma);
      } else assert.match(label, /Coquetear con el director/);
    }
  }
});

/* ——— 7. Centro de menores ——— */
test('un preso de 14 solo ve visitas y cosas del centro de menores', () => {
  const { MV, g } = game(14, 14);
  MV.sys.crime.jail(g, 3, 'Hurto');
  MV.rels(g, 'padre').forEach((x) => { x.r.rel = 90; });
  g.queue = [];
  const seen = new Set();
  for (let i = 0; i < 200; i++) {
    g.evDone = {}; g.queue = []; g.later = [];
    MV.EV.runYear(g);
    Object.keys(g.evDone).forEach((id) => seen.add(id));
  }
  const bad = [...seen].filter((id) => id !== 'carcel_visita' && !/^menores_/.test(id));
  assert.deepEqual(bad, []);
  assert.ok(seen.has('carcel_visita'));
  const mine = MV.EV.list.filter((d) => /^menores_/.test(d.id));
  assert.equal(mine.length, 3);
  mine.forEach((d) => assert.ok(seen.has(d.id), d.id));
  const acts2 = MV.sys.crime.prisonActions(g).map((a) => a.id);
  assert.ok(!['pandilla', 'pelear', 'motin'].some((id) => acts2.includes(id)), acts2.join(','));
});

test('los eventos del centro de menores: textos limpios y portarse bien ayuda a salir', () => {
  for (const gender of ['m', 'f']) {
    const { MV, g } = game(15, 14, gender);
    MV.sys.crime.jail(g, 3, 'Hurto');
    const mine = MV.EV.list.filter((d) => /^menores_/.test(d.id));
    let better = 0;
    for (const d of mine) {
      assert.ok(d.choices.length >= 2 && d.choices.length <= 3);
      d.choices.forEach((c, i) => {
        for (let s = 0; s < 8; s++) {
          MV.rng.seed(s);
          g.p.prison.behavior = 50;
          const v = pushView(MV, g, d.id);
          const msg = MV.EV.choose(g, i).msg;
          const t = [v.title, v.text, v.choices[i].label, msg].join(' ');
          assert.ok(!BAD_TEXT.test(t), t);
          assert.ok(!/pandilla|tatu|golpe|pelea|celda|recluso/i.test(t), t);
          if (g.p.prison.behavior > 50) better++;
        }
      });
    }
    assert.ok(better > 0);
  }
});

test('una cárcel de adultos en cola no le llega a un menor', () => {
  const { MV, g } = game(16, 14);
  MV.sys.crime.jail(g, 3, 'Hurto');
  for (const id of ['carcel_companero', 'carcel_pandilla', 'carcel_tatuaje', 'carcel_guardia', 'carcel_estudio']) {
    g.queue = [{ id, ctx: {} }];
    assert.equal(MV.EV.view(g), null, id);
  }
});

/* ——— 8. Alcohol, tabaco y delitos ——— */
test('beber, fumar o delinquir siendo menor nunca es un premio', () => {
  const cases = [
    ['cigarrillo', /Aceptarlo/], ['fiesta_sin_padres', /alcohol/], ['documento_falso', /Comprar/], ['grafiti_muro', /Unirte/],
    ['hackeo_notas', /Subirme|Vender/], ['concierto_sin_entrada', /Colarte/], ['amigo_borracho_auto', /^Subir/]
  ];
  for (const [id, re] of cases) {
    for (let age = 14; age <= 17; age++) {
      const { MV, g } = game(17, age);
      const d = MV.EV.byId[id];
      g.p.money = 1000;
      const all = d.choices.map((c, i) => ({ i, label: typeof c.t === 'function' ? c.t(g, {}) : c.t, when: c.when }))
        .filter((c) => re.test(c.label) && (!c.when || c.when(g, {})));
      if (age < 16) { if (id !== 'fiesta_sin_padres' && id !== 'cigarrillo' && id !== 'concierto_sin_entrada') assert.ok(age < d.age[0], `${id} antes de los 16`); else assert.equal(all.length, 0, `${id} a los ${age}`); continue; }
      assert.ok(all.length, `${id} a los ${age}`);
      for (const c of all) {
        for (let s = 0; s < 30; s++) {
          const x = game(200 + s, age);
          x.g.p.money = 1000; x.g.p.stats.happy = 50;
          x.MV.rng.seed(s);
          pushView(x.MV, x.g, id);
          if (!x.g.queue.length) continue;
          const msg = x.MV.EV.choose(x.g, c.i).msg;
          assert.ok(x.g.p.stats.happy <= 50, `${id}/${c.label}: ${x.g.p.stats.happy} ${msg}`);
          assert.ok(!BAD_TEXT.test(msg), msg);
        }
      }
    }
  }
});

test('fumar desde los 16 y sin premio; delitos desde los 16 y sin premio', () => {
  for (let age = 10; age <= 17; age++) {
    const { MV, g } = game(18, age);
    const all = MV.catsFor(g).flatMap((c) => MV.actsFor(g, c.id));
    const adultish = all.filter((a) => a.id === 'fumar' || a.id === 'mafia' || /^crimen_/.test(a.id));
    if (age < 16) { assert.deepEqual(adultish.map((a) => a.id), [], `a los ${age}`); continue; }
    assert.ok(adultish.some((a) => a.id === 'fumar'));
    for (const a of adultish) {
      for (let s = 0; s < 30; s++) {
        const x = game(300 + s, age);
        x.g.p.stats.happy = 50; x.g.p.stats.stress = 30; x.g.p.skills.programacion = 80;
        x.MV.rng.seed(s);
        const b = x.MV.actsFor(x.g, a.cat).find((y) => y.id === a.id);
        const msg = x.MV.doAction(x.g, b).msg;
        assert.ok(x.g.p.stats.happy <= 50, `${a.id}: ${x.g.p.stats.happy} ${msg}`);
        if (a.id === 'fumar') assert.ok(x.g.p.stats.stress >= 30, msg);
        assert.ok(!BAD_TEXT.test(msg), msg);
      }
    }
  }
});

test('el viaje de egresados no lleva alcohol', () => {
  const { MV, g } = game(19, 17);
  g.p.edu.stage = 'secundaria';
  pushView(MV, g, 'viaje_egresados');
  const before = g.p.addic.alcohol;
  const msg = MV.EV.choose(g, 0).msg;
  assert.equal(g.p.addic.alcohol, before);
  assert.match(msg, /bailando/);
});

test('la mafia no golpea a un menor', () => {
  const VIOLENT = /golpes|paliza|patadas|hospital|besaron/i;
  for (let s = 0; s < 40; s++) {
    for (const i of [0, 1, 2]) {
      const { MV, g } = game(400 + s, 16);
      MV.sys.career.hire(g, MV.jobById('mafia'));
      MV.rng.seed(s);
      pushView(MV, g, 'encargo_mafia');
      const health = g.p.stats.health;
      const msg = MV.EV.choose(g, i).msg;
      assert.ok(!VIOLENT.test(msg) && g.p.stats.health === health, msg);
      const quit = MV.sys.career.actions(g).find((a) => a.id === 'renunciar');
      if (quit) { const m = quit.run(g); assert.ok(!VIOLENT.test(m) && g.p.stats.health === health, m); }
      MV.sys.career.leave(g, 'renuncia');
      const m2 = MV.sys.career.audition(g, 'mafia');
      assert.ok(!VIOLENT.test(m2) && g.p.stats.health === health, m2);
      pushView(MV, g, 'venganza_mafia');
      const m3 = MV.EV.choose(g, 1).msg;
      assert.ok(!VIOLENT.test(m3) && g.p.stats.health === health && !/La familia, más/.test(m3), m3);
    }
  }
});

test('fiestas con alcohol y bodega: solo desde los 18', () => {
  const { MV, g } = game(20, 17);
  MV.sys.career.hire(g, MV.jobById('sport_futbol'));
  assert.ok(!MV.sys.career.actions(g).some((a) => a.id === 'fiesta_equipo'));
  g.p.edu.stage = 'universidad'; g.p.edu.major = 'informatica';
  const drunk = g.p.addic.alcohol; // en la universidad, el menor va a una fiesta sin alcohol
  MV.sys.edu.actions(g).find((a) => a.id === 'fiesta_uni').run(g);
  assert.equal(g.p.addic.alcohol, drunk);
  g.p.assets.push({ id: 'h1', type: 'casa', kind: 'Casa familiar', icon: '🏡', name: 'Casa', value: 2e5, cond: 90, upgrades: [{ id: 'bodega', added: 0 }] });
  g.p.home = 'h1'; g.p.housing = 'propia';
  const before = [g.p.addic.alcohol, g.p.stats.happy];
  MV.sys.money.homeYearly(g);
  assert.deepEqual([g.p.addic.alcohol, g.p.stats.happy], before);
  assert.ok(MV.EV.byId.pelea_vestuario.choices[1].when && !MV.EV.byId.pelea_vestuario.choices[1].when(g, {}));
});

/* ——— Ronda 2: edades que no pueden existir ——— */
test('heredero: ni la boda ni los hijos en común vienen de antes de los 18', () => {
  let couples = 0;
  for (let s = 0; s < 300; s++) {
    const { MV, g } = game(s, 60);
    const k = person(MV, g, 25 + (s % 20), 'hijo', 80);
    if (s % 2) { k.n.spouseName = 'Alex Soto'; k.n.marriedAge = 19 + (s % 4); }
    MV.sys.legacy.die(g, 'vejez');
    const h = MV.sys.legacy.continueAs(g, k.n.id);
    const sp = MV.rels(h, 'conyuge')[0];
    if (!sp) continue;
    couples++;
    const years = h.p.age - sp.r.since;
    const where = `semilla ${s}: jugador ${h.p.age}, cónyuge ${sp.n.age}, casados hace ${years}`;
    assert.ok(sp.n.age - years >= 18 && h.p.age - years >= 18, where);
    MV.rels(h, 'hijo').filter((x) => x.n.otherParent === sp.n.id).forEach((x) => {
      assert.ok(sp.n.age - x.n.age >= 18 && h.p.age - x.n.age >= 18, `${where}, hijo de ${x.n.age}`);
    });
  }
  assert.ok(couples > 80, String(couples));
});

test('partida nueva: nadie tuvo hijos siendo menor', () => {
  const MV = load({ seed: 1 });
  let sibs = 0;
  for (let s = 0; s < 2000; s++) {
    const g = MV.newGame({ seed: s });
    const parents = Object.values(g.people).filter((n) => MV.relOf(g, n.id) ? MV.relOf(g, n.id).type === 'padre' : g.p.flags.padreAusente === n.id);
    const young = Math.min(...parents.map((n) => n.age));
    assert.ok(young >= 18, `semilla ${s}`);
    MV.rels(g, 'hermano').forEach(({ n }) => { sibs++; assert.ok(young - n.age >= 18, `semilla ${s}: progenitor de ${young}, hermano de ${n.age}`); });
    const oldest = Math.max(...parents.map((n) => n.age));
    MV.rels(g, 'abuelo').forEach(({ n }) => assert.ok(n.age - oldest >= 18, `semilla ${s}: abuelo de ${n.age}, progenitor de ${oldest}`));
  }
  assert.ok(sibs > 500, String(sibs));
});

test('un menor nunca ve una infidelidad, tampoco al cargar', () => {
  const { MV, g } = game(21, 16);
  const a = person(MV, g, 16, 'pareja');
  const b = person(MV, g, 16, 'amante');
  MV.EV.push(g, 'infiel_descubierto', { target: a.n.id, lover: b.n.first });
  MV.saveSlot(0, g);
  assert.equal(MV.EV.view(MV.loadSlot(0)), null);
  g.p.age = 25; a.n.age = 25;
  assert.ok(pushView(MV, g, 'infiel_descubierto', { target: a.n.id, lover: 'Sam' }));
});

/* ——— El gato que habla, con un menor ——— */
function talker(seed, age, kind) {
  const { MV, g } = game(seed, age);
  const cat = MV.newPet(g, 'gato', { age: 3 });
  const r = MV.addRel(g, cat, 'mascota', 90);
  cat.talk = { kind: kind || 'diva', since: 12, how: 'karma' };
  g.p.flags.gatoHabla = cat.id;
  return { MV, g, cat, r };
}

test('el gato no pone a la pareja de un menor en su cama', () => {
  for (const kind of ['filosofo', 'diva', 'aristocrata']) {
    const { MV, g, cat } = talker(22, 15, kind);
    person(MV, g, 15, 'pareja', 20);
    assert.equal(MV.EV.eligible(g, MV.EV.byId.gato_celos), null);
    assert.equal(pushView(MV, g, 'gato_celos', { target: cat.id }), null);
    g.queue = [];
    const msg = MV.sys.talkcat.advise(g);
    assert.ok(!/portazo|valijas|dejarte|romántic|sillón/i.test(msg) && !BAD_TEXT.test(msg), msg);
  }
});

test('el gato a un preso menor le habla del centro', () => {
  for (const kind of ['filosofo', 'diva', 'aristocrata']) {
    const { MV, g } = talker(23, 15, kind);
    MV.sys.crime.jail(g, 2, 'Hurto');
    const msg = MV.sys.talkcat.advise(g);
    assert.ok(!/condena|motines|apela|ahí adentro|presos/i.test(msg) && !BAD_TEXT.test(msg), msg);
    const fact = MV.CAT_VOICES[kind].facts.carcel(MV.sys.talkcat.ctx(g, MV.sys.talkcat.cat(g)));
    assert.ok(!/cárcel|presidio|bandeja/i.test(fact), fact);
  }
});

test('robos con el gato solo desde los 18', () => {
  for (const age of [12, 17, 18]) {
    const { MV, g, cat, r } = talker(24, age);
    person(MV, g, 40, 'padre');
    const a = MV.sys.rels.actions(g, r, cat).find((x) => x.id === 'gato_travesura');
    const opts = a.opts(g).map((o) => o.id);
    assert.equal(opts.includes('pescaderia'), age >= 18, `${age}: ${opts}`);
    assert.equal(opts.includes('vecino'), age >= 18, `${age}: ${opts}`);
    assert.ok(opts.some((o) => o.startsWith('espiar:')), opts.join());
    if (age < 18) for (const kind of ['pescaderia', 'vecino']) {
      g.p.stats.happy = 50;
      const msg = MV.sys.talkcat.prank(g, kind);
      assert.ok(g.p.stats.happy === 50 && !/merluza|azucarero|repisa|pescadero/i.test(msg), msg);
    }
  }
});

/* ——— El delito no premia a un menor ——— */
test('un menor no puede intentar fugarse', () => {
  const { MV, g } = game(25, 16);
  MV.sys.crime.jail(g, 3, 'Hurto');
  assert.ok(!MV.sys.crime.prisonActions(g).some((a) => a.id === 'fuga'));
  g.p.age = 18;
  assert.ok(MV.sys.crime.prisonActions(g).some((a) => a.id === 'fuga'));
});

test('el ascenso en la mafia estresa a un menor, no lo alegra', () => {
  const { MV, g } = game(26, 17);
  MV.sys.career.hire(g, MV.jobById('mafia'));
  g.p.stats.happy = 50; g.p.stats.stress = 30; g.queue = [];
  assert.ok(MV.sys.career.promote(g));
  assert.ok(g.p.stats.happy <= 50 && g.p.stats.stress > 30);
  const text = g.queue.find((q) => q.info).info.text;
  assert.match(text, /nervios|miedo|dormir/);
});

test('el dopaje es cosa de adultos', () => {
  const { MV, g } = game(27, 17);
  MV.sys.career.hire(g, MV.jobById('sport_futbol'));
  assert.equal(MV.EV.eligible(g, MV.EV.byId.dopaje), null);
  assert.equal(pushView(MV, g, 'dopaje'), null);
  g.p.age = 18; g.evDone = {};
  assert.ok(MV.EV.eligible(g, MV.EV.byId.dopaje));
});

test('la muerte de un enemigo no alegra si hay un menor', () => {
  for (const [mine, theirs] of [[30, 12], [16, 40], [15, 15]]) {
    const { MV, g } = game(28, mine);
    const x = person(MV, g, theirs, 'enemigo', 5);
    g.p.stats.happy = 50;
    MV.sys.people.die(g, x.n, 'una gripe');
    assert.equal(g.p.stats.happy, 50);
    assert.ok(!/sonreíste/.test(logText(g)));
  }
});

test('un menor recapturado vuelve al centro de menores, 3 años como mucho', () => {
  let caught = 0;
  for (let s = 0; s < 200; s++) {
    const { MV, g } = game(s, 16);
    g.p.wanted = 6; g.queue = [];
    MV.sys.crime.yearly(g);
    if (!g.p.prison) continue;
    caught++;
    assert.ok(g.p.prison.left <= 3, String(g.p.prison.left));
    const t = g.queue[0].info.text;
    assert.ok(/centro de menores/.test(t) && !/cárcel/.test(t), t);
  }
  assert.ok(caught > 0);
});

test('«Ser el capo» no se ofrece antes de los 18', () => {
  for (let s = 0; s < 150; s++) {
    const { MV, g } = game(s, 14);
    g.queue = [];
    MV.sys.legacy.yearly(g);
    const q = g.queue.find((x) => x.id === 'elegir_aspiracion');
    assert.ok(q.ctx.opts.length === 3 && !q.ctx.opts.includes('capo'), q.ctx.opts.join());
    // Cola de una partida vieja.
    g.queue = [{ id: 'elegir_aspiracion', ctx: { opts: ['capo', 'rico', 'famoso'] } }];
    assert.ok(!MV.EV.view(g).choices.some((c) => /capo/.test(c.label)));
  }
});

test('lavar en el casino, desde los 18', () => {
  const { MV, g } = game(29, 16);
  g.p.dirty = 50000;
  assert.ok(!MV.sys.dirty.actions(g).some((a) => a.id === 'lavar_casino'));
  MV.sys.dirty.launder(g, 'casino');
  assert.equal(g.p.dirty, 50000);
  g.p.age = 18;
  assert.ok(MV.sys.dirty.actions(g).some((a) => a.id === 'lavar_casino'));
});

/* ——— Golpes, peleas y venganzas ——— */
test('las venganzas no hablan de golpes', () => {
  const { MV, g } = game(30, 35);
  const x = person(MV, g, 30, 'amigo');
  MV.sys.memory.remember(g, x.n.id, 'broma');
  const v = pushView(MV, g, 'mem_venganza', { target: x.n.id, k: 'broma', a: 30, v: 'chismes' });
  assert.ok(v.choices.some((c) => c.label === 'Pagarle con la misma moneda'), v.choices.map((c) => c.label).join());
  const said = MV.MEMORY_KINDS.revancha.did(x.n);
  assert.equal(said, 'le pagaste con la misma moneda');
});

test('el intento de pelea de un menor no queda como un golpe, y concuerda', () => {
  for (const [gender, other, word] of [['f', 'f', 'las separaron'], ['f', 'm', 'los separaron'], ['m', 'm', 'los separaron']]) {
    const { MV, g } = game(31, 15, gender);
    const x = person(MV, g, 30, 'amigo', 70, { gender: other });
    const msg = acts(MV, g, x).find((a) => a.id === 'atacar').run(g);
    assert.ok(msg.includes(word), msg);
    assert.ok(!(x.r.mem || []).some((m) => m.k === 'golpe'));
  }
});

test('dos chicas deciden ser amigas', () => {
  const { MV, g } = game(32, 19, 'f');
  person(MV, g, 17, 'pareja', 70, { gender: 'f' });
  MV.sys.rels.closeMismatched(g);
  assert.match(logText(g), /decidieron ser amigas\./);
});

test('perder contra el abusón o en el patio no quita salud', () => {
  let lost = 0;
  for (let s = 0; s < 60; s++) {
    for (const what of ['accion', 'abuson', 'pelea_patio']) {
      const { MV, g } = game(s, 10);
      g.p.edu.stage = 'primaria'; g.p.edu.year = 4;
      MV.sys.school.restaff(g);
      g.p.stats.health = 60; g.p.skills.deporte = 0; g.p.stats.happy = 50; g.p.stress = 20;
      MV.rng.seed(s);
      let msg;
      if (what === 'accion') {
        g.p.flags.abuson = true;
        const a = MV.sys.edu.actions(g).find((x) => x.id === 'abuson');
        assert.notEqual(a.icon, '👊');
        msg = a.run(g);
      } else {
        const d = MV.EV.byId[what];
        g.p.edu.class.mates.forEach((m) => { if (m.role === 'abuson') m.role = 'comun'; });
        pushView(MV, g, what);
        msg = MV.EV.choose(g, d.choices.length === 4 ? 2 : d.choices.length - 1).msg;
      }
      assert.ok(g.p.stats.health >= 60, `${what}: ${msg}`);
      if (/perdiste|se rió/i.test(msg)) lost++;
    }
  }
  assert.ok(lost > 10, String(lost));
});

/* ——— Fiestas, fans, viajes y regalos ——— */
test('el fan obsesivo, desde los 18', () => {
  const { MV, g } = game(33, 17);
  g.p.fame = 60;
  assert.equal(MV.EV.eligible(g, MV.EV.byId.fan_obsesivo), null);
  assert.equal(pushView(MV, g, 'fan_obsesivo'), null);
});

test('en una fiesta universitaria: adultos con adultos, y un menor sin alcohol', () => {
  for (const age of [17, 18, 19]) {
    let met = 0;
    for (let s = 0; s < 150; s++) {
      const { MV, g } = game(s, age);
      g.p.edu.stage = 'universidad'; g.p.edu.major = 'informatica';
      const before = new Set(g.p.rels.map((r) => r.id));
      const alcohol = g.p.addic.alcohol;
      const msg = MV.sys.edu.actions(g).find((a) => a.id === 'fiesta_uni').run(g);
      const nw = g.p.rels.find((r) => !before.has(r.id));
      if (nw) { met++; assert.equal(g.people[nw.id].age >= 18, age >= 18, `${age}: ${g.people[nw.id].age}`); }
      if (age < 18) assert.ok(g.p.addic.alcohol === alcohol && !BAD_TEXT.test(msg) && !/cerveza|trago|alcohol|cono de tránsito/i.test(msg), msg);
    }
    assert.ok(met > 0);
  }
});

test('un adulto no se lleva de vacaciones a un amigo menor; a la familia sí', () => {
  const { MV, g } = game(34, 40);
  g.p.money = 1e6;
  const friend = person(MV, g, 16, 'amigo');
  const kid = person(MV, g, 16, 'hijo');
  const a = MV.actsFor(g, 'ocio').find((x) => x.id === 'vacaciones');
  const opts = a.opts2(g, 'vegas').map((o) => o.id);
  assert.ok(!opts.includes(friend.n.id) && opts.includes(kid.n.id), opts.join());
  const msg = a.run(g, 'vegas', friend.n.id);
  assert.ok(!msg.includes('con ' + friend.n.first + ' ('), msg);
});

test('regalos con aire romántico: no de un adulto a un menor que no es familia', () => {
  const NO = ['flores', 'perfume', 'joyas', 'spa', 'cena', 'anillo', 'viaje', 'viaje_lujo'];
  const opts = (mine, theirs, type) => {
    const { MV, g } = game(35, mine);
    g.p.money = 1e7;
    const x = person(MV, g, theirs, type);
    const list = acts(MV, g, x).find((a) => a.id === 'regalo').opts(g).map((o) => o.id);
    NO.forEach((id) => { if (!list.includes(id)) { MV.sys.rels.giveGift(g, x.n.id, id); assert.equal(g.p.money, 1e7, id); } });
    return NO.filter((id) => list.includes(id));
  };
  assert.deepEqual(opts(35, 15, 'amigo'), []);
  assert.deepEqual(opts(35, 15, 'companero'), []);
  assert.equal(opts(35, 15, 'hijo').length, NO.length - 1); // el anillo, nunca
  assert.equal(opts(35, 30, 'amigo').length, NO.length);
});

/* ——— Partidas viejas: la cola ——— */
test('al cargar, la cola se vuelve a escribir y pierde lo que ya no corresponde', () => {
  const { MV, g } = game(36, 13);
  const k = person(MV, g, 10, 'amigo');
  g.queue = [
    { id: 'amor_infantil', ctx: {}, txt: 'Te gusta alguien de tu clase.' },
    { id: 'primer_beso', ctx: {}, txt: 'viejo' },
    { id: 'mem_venganza', ctx: { target: k.n.id, k: 'golpe', a: 12, v: 'chismes' } },
    { id: 'invento', ctx: {}, txt: 'texto viejo' }
  ];
  g.p.age = 10; // edad en la que amor_infantil e invento siguen valiendo
  MV.saveSlot(0, g);
  const h = MV.loadSlot(0);
  assert.deepEqual(h.queue.map((q) => q.id), ['amor_infantil', 'invento']);
  assert.ok(h.queue.every((q) => q.txt === undefined));
  assert.ok(!/gusta/.test(MV.EV.view(h).text));
});

test('al cargar, un evento de golpes contra un menor desaparece', () => {
  const { MV, g } = game(37, 30);
  const k = person(MV, g, 10, 'hijo');
  g.queue = [{ id: 'mem_venganza', ctx: { target: k.n.id, k: 'golpe', a: 27, v: 'chismes' } }];
  MV.saveGame(g);
  assert.equal(MV.loadGame().queue.length, 0);
});

/* ——— Textos y decisiones de adulto ——— */
test('trabajar desde casa: sin chistes de ropa antes de los 18', () => {
  const { MV, g } = game(38, 16);
  MV.sys.career.hire(g, MV.jobById('mesero'));
  const a = MV.sys.career.actions(g).find((x) => x.id === 'desde_casa');
  for (let s = 0; s < 40; s++) { MV.rng.seed(s); const msg = a.run(g); assert.ok(!/pantalón/.test(msg), msg); }
});

test('al ejército, desde los 18', () => {
  for (const age of [17, 18]) {
    const { MV, g } = game(39, age);
    g.p.stats.health = 90;
    const v = pushView(MV, g, 'fin_secundaria', { grade: '9' });
    assert.equal(v.choices.some((c) => /ejército/.test(c.label)), age >= 18, String(age));
  }
});

test('la nota de la cárcel en la interfaz cambia para un menor', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'js/ui/sheets.js'), 'utf8');
  assert.match(src, /centro de menores/);
});

test('un jugador menor que comete un crimen grave nunca queda tan tranquilo', () => {
  for (let s = 0; s < 60; s++) {
    const { MV, g } = game(s, 16);
    const x = person(MV, g, 30, 'enemigo', 5);
    const msg = MV.sys.crime.murder(g, x.n.id, 'veneno');
    assert.ok(!/Nadie sospecha nada\.\.\. todavía\.$/.test(msg), msg);
  }
});

test('el logro "asesino" no se le da a un menor', () => {
  for (const [age, got] of [[16, false], [17, false], [30, true]]) {
    const { MV, g } = game(95, age);
    let done = false;
    for (let i = 0; i < 40 && !done; i++) {
      const x = person(MV, g, 30, 'amigo');
      g.p.prison = null;
      MV.sys.crime.murder(g, x.n.id, 'veneno');
      done = !x.n.alive;
    }
    assert.ok(done, 'no salió ningún intento');
    assert.equal((g.achLife || []).includes('asesino'), got, 'a los ' + age);
  }
});

/* ——— Restos de la segunda revisión ——— */
test('una infidelidad de cuando el jugador era menor se olvida al cargar; la de un adulto no', () => {
  for (const [a, stays] of [[14, false], [17, false], [18, true], [25, true]]) {
    const { MV, g } = game(41, 30);
    const x = person(MV, g, 30, 'ex');
    x.r.mem = [{ k: 'infidelidad', v: -30, a, d: 'Tuan' }];
    g.queue = [{ id: 'mem_venganza', ctx: { target: x.n.id, k: 'infidelidad', a, v: 'chismes' } }];
    MV.saveGame(g);
    const h = MV.loadGame();
    assert.equal(MV.relOf(h, x.n.id).mem.length, stays ? 1 : 0, 'recuerdo de los ' + a);
    assert.equal(h.queue.length, stays ? 1 : 0, 'evento de los ' + a);
  }
});

test('salir inocente no premia a un menor', () => {
  for (const age of [16, 17, 30]) {
    const { MV, g } = game(42, age);
    g.p.stats.happy = 50; g.p.stress = 20;
    let msg = '';
    for (let s = 0; s < 200 && !/nocente/.test(msg); s++) { MV.rng.seed(s); g.p.prison = null; g.p.stats.happy = 50; g.p.stress = 20; msg = MV.sys.crime.verdict(g, { crime: 'Robo', sev: 1 }, 0.7, false); }
    assert.match(msg, /nocente/);
    if (age < 18) { assert.ok(g.p.stats.happy <= 50 && g.p.stress > 20, msg); assert.ok(!/como si nada/.test(msg), msg); }
    else assert.equal(g.p.stats.happy, 65);
  }
});

test('los delitos de un menor no dan logros', () => {
  for (const age of [16, 30]) {
    const { MV, g } = game(43, age);
    MV.sys.crime.jail(g, 2, 'Robo');
    assert.equal((g.achLife || []).includes('recluso'), age >= 18, 'recluso ' + age);
  }
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'js/systems/crime.js'), 'utf8');
  assert.match(src, /hackeo' && !kid/);
});

test('el gato no celebra el ascenso de un menor en la mafia', () => {
  for (const [age, id] of [[16, null], [30, 'ascenso']]) {
    const { MV, g } = game(44, age);
    MV.sys.career.hire(g, MV.jobById('mafia'), 1);
    const old = Object.assign(MV.sys.talkcat.snapshot(g), { level: 0 });
    const f = MV.sys.talkcat.fact(g, old);
    assert.equal(f ? f.id : null, id, String(age));
  }
});

test('los regalos con aire romántico tampoco van de un menor a un adulto que no es de la familia', () => {
  const { MV, g } = game(45, 15);
  g.p.money = 1e6;
  const amigo = person(MV, g, 30, 'amigo'), madre = person(MV, g, 45, 'padre'), par = person(MV, g, 15, 'amigo');
  const intimate = (x) => MV.sys.rels.giftOptions(g, x.n.id).filter((y) => y.intimate).length;
  assert.equal(intimate(amigo), 0);
  assert.ok(intimate(madre) > 0 && intimate(par) > 0);
});

test('ni la mascota del parque ni tu hijo muerden a un niño', () => {
  const { MV, g } = game(46, 40);
  const x = person(MV, g, 8, 'hijo');
  const seen = [];
  for (let s = 0; s < 60; s++) { MV.rng.seed(s); const v = pushView(MV, g, 'hijo_escuela_problema', { target: x.n.id }); if (v) seen.push(v.text); }
  assert.ok(seen.length > 20 && seen.every((t) => !/mordió/.test(t)), seen.find((t) => /mordió/.test(t)));
  const isla = MV.EV.byId.isla_mascota;
  assert.ok(!/mordió/.test(isla.text(g, {})) && isla.choices.every((c) => !/mordió/.test(c.t)));
});

test('la diva del gato concuerda y la fiesta de un menor no lleva cerveza', () => {
  const { MV, g } = game(47, 17);
  for (const [gender, word] of [['f', 'que sola no'], ['m', 'que solo no']]) assert.ok(MV.CAT_VOICES.diva.facts.carcel({ g, p: g.p, n: { gender }, d: {} }).includes(word), word);
  g.p.edu = Object.assign(g.p.edu, { stage: 'universidad', major: 'medicina', year: 0 });
  assert.equal(MV.sys.edu.actions(g).find((a) => a.id === 'fiesta_uni').icon, '🎉');
  g.p.age = 20;
  assert.equal(MV.sys.edu.actions(g).find((a) => a.id === 'fiesta_uni').icon, '🍻');
});
