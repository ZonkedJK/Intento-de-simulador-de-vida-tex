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
