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
