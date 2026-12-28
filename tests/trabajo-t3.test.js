/* Trabajo, deporte, estudios y cárcel: intentos por año, cárcel, empleos y carreras. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./load');

/** Vida adulta lista para probar cosas. */
function adult(MV, seed, age, o) {
  const g = MV.newGame(Object.assign({ seed: seed || 1 }, o || {}));
  const p = g.p;
  p.age = age || 30;
  p.edu.done = ['primaria', 'secundaria'];
  p.edu.stage = null;
  g.queue.length = 0;
  return g;
}

/** Contesta lo que haya en la cola con la primera opción. */
function drain(MV, g) {
  let guard = 0;
  while (g.queue.length && guard++ < 20) {
    const v = MV.EV.view(g);
    if (!v) break;
    MV.EV.choose(g, v.choices[v.choices.length - 1].i);
  }
  g.queue.length = 0;
}

test('entrevista, casting, prueba y campaña: un intento por año', () => {
  const MV = load({ seed: 1 });
  const C = MV.sys.career;
  const g = adult(MV, 11, 20);
  const p = g.p;
  p.stats.health = 90; p.skills.carisma = 60; p.age = 26;
  const tries = [
    () => C.apply(g, 'cajero'), () => C.audition(g, 'actor'), () => C.audition(g, 'politico')
  ];
  tries.forEach((t) => {
    assert.equal(t(), '', 'primer intento');
    g.queue.length = 0;
    assert.match(t(), /Ya lo intentaste este año/);
    assert.equal(g.queue.length, 0);
  });
  assert.equal(C.apply(g, 'barrendero'), '', 'otro puesto sí');
  g.queue.length = 0;
  p.age = 20;
  assert.equal(MV.sys.sports.tryout(g, 'futbol'), '');
  g.queue.length = 0;
  assert.match(MV.sys.sports.tryout(g, 'futbol'), /Ya lo intentaste este año/);
  assert.equal(MV.sys.sports.tryout(g, 'tenis'), '', 'otro deporte sí');
  g.queue.length = 0;
  MV.ageUp(g); g.queue.length = 0;
  assert.equal(C.apply(g, 'cajero'), '', 'al año siguiente se puede de nuevo');
});

test('preso, la mafia no asciende ni encarga trabajos', () => {
  const MV = load({ seed: 2 });
  const g = adult(MV, 12, 25);
  const p = g.p;
  MV.sys.career.hire(g, MV.FAME.mafia);
  p.skills.crimen = 100; p.stats.smarts = 100;
  MV.sys.crime.jail(g, 30, 'Robo');
  for (let i = 0; i < 20; i++) { p.job.lvlYears = 3; MV.sys.career.yearly(g); }
  assert.equal(p.job.level, 0);
  assert.equal(g.queue.filter((q) => q.id === 'juicio').length, 0);
  assert.equal(MV.sys.career.actions(g).length, 0);
});

test('una condena nueva se suma a lo que queda, con tope; a un menor, 3 años', () => {
  const MV = load({ seed: 3 });
  const max = MV.SENTENCE[5][1];
  const g = adult(MV, 13, 30);
  MV.sys.crime.jail(g, 30, 'Homicidio');
  g.queue.length = 0;
  MV.sys.crime.verdict(g, { crime: 'Robo', sev: 3 }, 0, true);
  assert.ok(g.p.prison.left > 30, 'quedan ' + g.p.prison.left);
  assert.equal(g.p.prison.total, g.p.prison.left);
  for (let i = 0; i < 20; i++) MV.sys.crime.verdict(g, { crime: 'Homicidio', sev: 5 }, 0, true);
  assert.equal(g.p.prison.left, max);
  const k = adult(MV, 14, 16);
  MV.sys.crime.jail(k, 2, 'Hurto');
  for (let i = 0; i < 10; i++) MV.sys.crime.verdict(k, { crime: 'Robo', sev: 4 }, 0, true);
  assert.equal(k.p.prison.left, 3);
  // Un prófugo arrastra lo que le faltaba.
  const f = adult(MV, 15, 30);
  f.p.wanted = 20;
  MV.sys.crime.verdict(f, { crime: 'Robo', sev: 3 }, 0, true);
  assert.ok(f.p.prison.left > 20, 'quedan ' + f.p.prison.left);
});

/** Universitario con préstamo, en el año 1. */
function student(MV, seed) {
  const g = adult(MV, seed, 19);
  MV.sys.edu.enrollUni(g, 'medicina', 'prestamo');
  MV.sys.edu.yearly(g);
  g.queue.length = 0;
  return g;
}
const debt = (g) => g.p.loans.filter((l) => l.name === 'Préstamo estudiantil').reduce((a, l) => a + l.left, 0);

test('preso, los estudios superiores quedan suspendidos: no avanzan ni cobran, y al salir siguen', () => {
  const MV = load({ seed: 4 });
  const g = student(MV, 16);
  const year = g.p.edu.year, owed = debt(g);
  MV.sys.crime.jail(g, 4, 'Robo');
  for (let i = 0; i < 10 && g.p.prison; i++) { drain(MV, g); MV.ageUp(g); }
  drain(MV, g);
  assert.equal(g.p.prison, null);
  assert.equal(g.p.edu.stage, 'universidad');
  assert.equal(g.p.edu.year, year);
  assert.equal(debt(g), owed, 'no se cobra la cuota');
  const log = JSON.stringify(g.log);
  assert.match(log, /siguen suspendidos/);
  assert.match(log, /Puedes seguir tus estudios/);
  MV.ageUp(g);
  assert.equal(g.p.edu.year, year + 1);
});

test('más de 4 años preso: baja de la carrera con aviso', () => {
  const MV = load({ seed: 5 });
  const g = student(MV, 17);
  MV.sys.crime.jail(g, 15, 'Robo');
  g.p.prison.behavior = 0;
  for (let i = 0; i < 4; i++) { drain(MV, g); MV.ageUp(g); g.p.prison.behavior = 0; }
  assert.equal(g.p.edu.stage, 'universidad', 'a los 4 años todavía te esperan');
  drain(MV, g); MV.ageUp(g);
  assert.equal(g.p.edu.stage, null);
  assert.ok(g.queue.some((q) => /te dieron de baja/.test(JSON.stringify(q))));
});

test('con cada persona, preso solo se puede pedir visita, escribir, llamar y pedir dinero', () => {
  const MV = load({ seed: 6 });
  const g = adult(MV, 18, 30);
  const types = ['amigo', 'conyuge', 'hermano', 'hijo', 'companero', 'ex', 'enemigo', 'amante'];
  types.forEach((t) => MV.addRel(g, MV.newNPC(g, { age: 30, money: 5000 }), t, 80));
  MV.addRel(g, MV.newPet(g, 'perro'), 'mascota', 80);
  MV.sys.crime.jail(g, 10, 'Robo');
  const allowed = new Set(['visita', 'carta', 'llamada', 'pedir_dinero']);
  const seen = new Set();
  MV.rels(g).forEach(({ r, n }) => {
    MV.sys.rels.actions(g, r, n).forEach((a) => {
      assert.ok(allowed.has(a.id), `${r.type}: ${a.id}`);
      seen.add(a.id);
      r.acts = {};
      const res = MV.doAction(g, a, undefined, r.acts);
      assert.ok(res.msg && !/undefined|NaN|o\/a/.test(res.msg), res.msg);
    });
  });
  assert.equal(seen.size, 4);
});

test('al entrar preso hay una sola tarjeta que dice qué se pierde y qué sigue', () => {
  const MV = load({ seed: 7 });
  const g = adult(MV, 19, 30);
  MV.sys.career.hire(g, MV.jobById('cajero'));
  MV.sys.edu.enrollUni(g, 'derecho', 'propio');
  g.queue.length = 0;
  MV.sys.crime.jail(g, 3, 'Robo');
  assert.equal(g.p.job, null);
  assert.equal(g.p.jobs[g.p.jobs.length - 1].why, 'prisión');
  assert.equal(g.queue.length, 1);
  const card = JSON.stringify(g.queue[0]);
  assert.match(card, /Pierdes tu puesto de Cajer/);
  assert.match(card, /quedan suspendidos/);
  g.queue.length = 0;
  MV.ageUp(g);
  assert.ok(!g.queue.some((q) => /Despedido/.test(JSON.stringify(q))), 'sin segunda tarjeta');
});

test('un medio tiempo no reemplaza un empleo de tiempo completo', () => {
  const MV = load({ seed: 8 });
  const g = adult(MV, 20, 30);
  MV.sys.career.hire(g, MV.jobById('gerente'), 4);
  g.queue.length = 0;
  assert.match(MV.sys.career.apply(g, 'lavaplatos'), /dejar antes tu puesto de CEO/);
  assert.equal(g.queue.length, 0);
  assert.equal(g.p.job.id, 'gerente');
  const free = adult(MV, 21, 30);
  MV.sys.career.hire(free, MV.jobById('boletero'));
  assert.equal(MV.sys.career.apply(free, 'lavaplatos'), '', 'de un medio tiempo a otro sí');
});

test('las opciones que te sacan del empleo lo avisan', () => {
  const MV = load({ seed: 9 });
  const g = adult(MV, 22, 28);
  MV.sys.career.hire(g, MV.jobById('cajero'));
  g.p.stats.looks = 90;
  [['representante', {}], ['audicion', { job: 'actor' }], ['eleccion', { job: 'politico' }], ['mafia_invitacion', {}], ['prueba_deportiva', { sport: 'futbol', sname: 'Fútbol' }]].forEach(([id, ctx]) => {
    g.queue.length = 0;
    g.p.skills.crimen = 40;
    MV.EV.push(g, id, ctx, true);
    const v = MV.EV.view(g);
    assert.match(v.choices[0].sub || '', /Dejas tu puesto de Cajer/, id);
  });
  g.p.job = null;
  g.queue.length = 0;
  MV.EV.push(g, 'representante', {}, true);
  assert.ok(!MV.EV.view(g).choices[0].sub);
});

test('cirujano pide la especialidad médica y juez no se consigue con un MBA', () => {
  const MV = load({ seed: 10 });
  const g = adult(MV, 23, 40);
  const p = g.p;
  p.stats.smarts = 95; p.stats.health = 95;
  p.edu.degrees = [{ kind: 'universidad', major: 'medicina' }, { kind: 'universidad', major: 'derecho' }, { kind: 'posgrado', type: 'mba', major: 'medicina' }];
  const ok = (id) => MV.sys.career.meets(g, MV.jobById(id)).ok;
  assert.equal(ok('cirujano'), false);
  assert.equal(ok('juez'), false);
  assert.equal(ok('astronauta'), false);
  p.edu.degrees.push({ kind: 'posgrado', type: 'especialidad', major: 'medicina' });
  assert.equal(ok('cirujano'), true);
  p.edu.degrees.push({ kind: 'posgrado', type: 'master', major: 'derecho' });
  assert.equal(ok('juez'), true);
});

test('socializar conoce a alguien como mucho cada dos años; al irte quedan solo los cercanos', () => {
  const MV = load({ seed: 11 });
  const g = adult(MV, 24, 30);
  const p = g.p;
  MV.sys.career.hire(g, MV.jobById('cajero'));
  const count = () => Object.values(p.rels).filter((r) => r.type === 'companero' || r.type === 'enemigo').length;
  const social = () => { const a = MV.sys.career.actions(g).find((x) => x.id === 'companeros'); return MV.doAction(g, a); };
  const before = count();
  for (let y = 0; y < 10; y++) {
    p.yearActs = {};
    social(); social();
    p.age++;
  }
  assert.ok(count() - before <= 5, 'gente nueva en 10 años: ' + (count() - before));
  const mates = MV.rels(g, 'companero');
  mates.forEach((x, i) => { x.r.rel = i === 0 ? 60 : 59; });
  MV.sys.career.leave(g, 'renuncia');
  assert.equal(MV.rels(g, 'companero').length, 0);
  assert.equal(MV.relOf(g, mates[0].n.id).type, 'amigo');
  mates.slice(1).forEach((x) => assert.equal(MV.relOf(g, x.n.id), undefined));
});

test('la oferta internacional respeta el techo y cambia jefe y compañeros', () => {
  const MV = load({ seed: 12 });
  const g = adult(MV, 25, 30);
  const p = g.p;
  MV.sys.career.hire(g, MV.jobById('cajero'), 2);
  const cap = MV.sys.workplace.salaryCap(g);
  p.job.salary = cap - 100;
  const boss = p.job.boss.id, mates = p.job.mates.map((m) => m.id), country = p.country;
  MV.EV.push(g, 'oferta_exterior', { pais: Object.keys(MV.COUNTRIES).find((c) => c !== country) }, true);
  MV.EV.choose(g, 0);
  assert.notEqual(p.country, country);
  assert.equal(p.job.salary, cap);
  assert.notEqual(p.job.boss.id, boss);
  assert.ok(p.job.mates.every((m) => !mates.includes(m.id)));
});

test('quien pasó por la escuela de aviación gana más que quien solo tiene la licencia', () => {
  const MV = load({ seed: 13 });
  const school = MV.jobById('piloto').pay, lic = MV.jobById('piloto_comercial').pay;
  school.forEach((v, i) => assert.ok(v > lic[i], `nivel ${i}`));
  assert.ok(school[school.length - 1] > lic[lic.length - 1]);
});

test('el examen se paga al empezar y la clase de manejo descarta una respuesta en 3 preguntas', () => {
  const MV = load({ seed: 14 });
  const g = adult(MV, 26, 20);
  const p = g.p;
  p.money = 1000;
  const clases = MV.ACTS.find((a) => a.id === 'clases');
  MV.doAction(g, clases, 'manejo');
  const paid = p.money;
  const exam = MV.sys.license.begin(g, 'auto');
  assert.equal(p.money, paid - MV.LICENSES.auto.cost);
  const hinted = exam.questions.filter((q) => q.hint);
  assert.equal(hinted.length, 3);
  hinted.forEach((q) => {
    assert.equal(q.options.length, 2);
    const Q = MV.QUIZ.auto.find((x) => x.id === q.id);
    assert.equal(q.options[q.answer], Q.a);
  });
  const res = MV.sys.license.grade(g, 'auto', exam, exam.questions.map((q) => q.answer), true);
  assert.equal(res.passed, true);
  assert.equal(p.money, paid - MV.LICENSES.auto.cost, 'no se cobra dos veces');
  assert.ok(!MV.sys.license.begin(g, 'auto').questions.some((q) => q.hint), 'la pista se gasta');
});

test('actor, músico, modelo y político se jubilan desde los 55 con pensión; la mafia no', () => {
  const MV = load({ seed: 15 });
  ['actor', 'musico', 'politico', 'mafia'].forEach((id, i) => {
    const g = adult(MV, 27 + i, 54);
    MV.sys.career.hire(g, MV.FAME[id], 2);
    const has = () => MV.sys.career.actions(g).some((a) => a.id === 'jubilarse');
    assert.equal(has(), false, id + ' antes de los 55');
    g.p.age = 60;
    assert.equal(has(), id !== 'mafia', id);
    if (id === 'mafia') return;
    g.p.job.best = [400000, 300000, 200000]; g.p.job.salary = 10000; g.p.job.start = 30;
    MV.sys.career.retire(g);
    assert.ok(g.p.pension >= 150000, `${id}: pensión ${g.p.pension}`);
  });
  // Modelo: la carrera termina a los 45; la jubilación llega a los 55.
  const g = adult(MV, 35, 44);
  g.p.stats.looks = 90;
  MV.sys.career.hire(g, MV.FAME.modelo, 2);
  g.p.job.start = 20;
  g.p.age = 45;
  MV.sys.career.yearly(g);
  assert.equal(g.p.job, null);
  g.queue.length = 0;
  assert.equal(MV.sys.retirement.canRetireIdle(g.p), false);
  g.p.age = 55;
  assert.equal(MV.sys.retirement.canRetireIdle(g.p), true);
  MV.sys.retirement.retireWithSavings(g);
  assert.ok(g.p.retired && g.p.pension > 50000, 'pensión ' + g.p.pension);
});
