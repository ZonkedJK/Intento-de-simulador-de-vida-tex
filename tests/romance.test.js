/* Ligues y relaciones: tú decides si son pareja, y eliges protección antes de la intimidad. */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { load } = require('./load');

function adult(MV, seed, gender) {
  const g = MV.newGame({ seed, gender: gender || 'm' }); g.p.age = 28; g.p.money = 10000;
  g.p.stats.looks = 100; g.p.skills.carisma = 100;
  return g;
}
function opposite(MV, g) {
  const n = MV.newNPC(g, { age: 27, gender: g.p.gender === 'm' ? 'f' : 'm' });
  return n;
}
const pick = (MV, g, re) => { const v = MV.EV.view(g); const c = v.choices.find((x) => re.test(x.label)); assert.ok(c, 'falta la opción ' + re + ' en ' + v.choices.map((x) => x.label).join(' | ')); return MV.EV.choose(g, c.i); };

test('ligar en la discoteca pregunta por protección y no te deja en pareja solo', () => {
  const MV = load({ seed: 1 });
  let asked = 0;
  for (let i = 0; i < 40; i++) {
    const g = adult(MV, 100 + i);
    MV.doAction(g, MV.ACTS.find((a) => a.id === 'discoteca'), 'ligar');
    if (g.queue[0] && g.queue[0].id === 'proteccion') {
      asked++;
      assert.equal(MV.rels(g, ['pareja', 'amante']).length, 0, 'quedaste en pareja sin elegirlo');
    }
  }
  assert.ok(asked >= 25, 'preguntas: ' + asked);
});

test('con protección nunca hay embarazo', () => {
  const MV = load({ seed: 2 });
  for (let i = 0; i < 150; i++) {
    const g = adult(MV, 300 + i); const n = opposite(MV, g);
    g.queue = []; MV.EV.push(g, 'proteccion', { target: n.id, casual: true }, true);
    pick(MV, g, /Con protección/);
    assert.ok(!g.queue.some((q) => q.id === 'embarazo_sorpresa'));
  }
});

test('sin protección el embarazo ronda el 60 %', () => {
  const MV = load({ seed: 3 });
  let preg = 0;
  for (let i = 0; i < 300; i++) {
    const g = adult(MV, 600 + i); const n = opposite(MV, g);
    g.queue = []; MV.EV.push(g, 'proteccion', { target: n.id, casual: true }, true);
    pick(MV, g, /Sin protección \(60 % de embarazo\)/);
    if (g.queue.some((q) => q.id === 'embarazo_sorpresa')) preg++;
  }
  assert.ok(preg >= 150 && preg <= 210, 'embarazos: ' + preg);
});

test('sin riesgo de embarazo (mismo género) la opción no promete un porcentaje', () => {
  const MV = load({ seed: 4 });
  const g = adult(MV, 4, 'f'); const n = MV.newNPC(g, { age: 27, gender: 'f' });
  g.queue = []; MV.EV.push(g, 'proteccion', { target: n.id, casual: true }, true);
  const labels = MV.EV.view(g).choices.map((c) => c.label).join(' | ');
  assert.ok(!/60 %/.test(labels), labels);
  pick(MV, g, /Sin protección/);
  assert.ok(!g.queue.some((q) => q.id === 'embarazo_sorpresa'));
});

test('después de una noche casual decides: pareja, amigos o nada', () => {
  const MV = load({ seed: 5 });
  const run = (re) => {
    const g = adult(MV, 5); const n = opposite(MV, g);
    g.queue = []; MV.EV.push(g, 'proteccion', { target: n.id, casual: true }, true);
    pick(MV, g, /Con protección/);
    assert.equal(g.queue[0].id, 'despues_noche');
    pick(MV, g, re);
    return { g, r: MV.relOf(g, n.id) };
  };
  assert.equal(run(/pareja/i).r.type, 'pareja');
  assert.equal(run(/amigos/i).r.type, 'amigo');
  const once = run(/Solo fue una noche/);
  assert.equal(once.r, null);
});

test('si ya tienes pareja, la opción es una aventura en secreto', () => {
  const MV = load({ seed: 6 });
  const g = adult(MV, 6); const cur = opposite(MV, g); MV.addRel(g, cur, 'pareja', 70);
  const n = opposite(MV, g);
  g.queue = []; MV.EV.push(g, 'despues_noche', { target: n.id }, true);
  const labels = MV.EV.view(g).choices.map((c) => c.label).join(' | ');
  assert.ok(!/Proponer que sean pareja/.test(labels), labels);
  pick(MV, g, /secreto/);
  assert.equal(MV.relOf(g, n.id).type, 'amante');
});

test('la app de citas te deja elegir qué son después del match', () => {
  const MV = load({ seed: 7 });
  let decided = 0;
  for (let i = 0; i < 30 && !decided; i++) {
    const g = adult(MV, 900 + i);
    MV.doAction(g, MV.ACTS.find((a) => a.id === 'app_citas'));
    pick(MV, g, /derecha/);
    if (g.queue[0] && g.queue[0].id === 'match_cita') {
      assert.equal(MV.rels(g, ['pareja', 'amante']).length, 0, 'el match te dejó en pareja sin elegir');
      const n = MV.person(g, g.queue[0].ctx.target);
      pick(MV, g, /amigos/i);
      assert.equal(MV.relOf(g, n.id).type, 'amigo');
      decided++;
    }
  }
  assert.ok(decided, 'nunca hubo match');
});

test('pasar la noche con tu pareja también pregunta por protección', () => {
  const MV = load({ seed: 8 });
  const g = adult(MV, 8); const n = opposite(MV, g); const r = MV.addRel(g, n, 'pareja', 70);
  const act = MV.sys.rels.actions(g, r, n).find((a) => a.id === 'intimidad');
  r.acts = {}; g.queue = [];
  MV.doAction(g, act, undefined, r.acts);
  assert.equal(g.queue[0].id, 'proteccion');
  assert.ok(!g.queue.some((q) => q.id === 'embarazo_sorpresa'), 'el embarazo solo sale de la elección');
  pick(MV, g, /Sin protección/);
  assert.ok(!g.queue.some((q) => q.id === 'despues_noche'), 'con tu pareja no se pregunta qué son');
});

// — El amante que queda sin pareja —

function lover(seed, age, loverAge) {
  const MV = load({ seed });
  const g = MV.newGame({ seed, gender: 'm' }); g.p.age = age; g.p.money = 10000; g.queue = [];
  const n = MV.newNPC(g, { age: loverAge, gender: 'f' });
  const r = MV.addRel(g, n, 'amante', 70);
  const wife = MV.newNPC(g, { age: 30, gender: 'f' });
  const w = MV.addRel(g, wife, 'conyuge', 70);
  return { MV, g, n, r, wife, w, ids: () => MV.sys.rels.actions(g, r, n).map((a) => a.id) };
}
const asked = (g) => g.queue.filter((q) => q.id === 'amante_oficial').length;

test('sin pareja, el amante no pasa solo a pareja: se decide al año siguiente, una sola vez', () => {
  const t = lover(200, 30, 29);
  t.MV.sys.rels.loverChoice(t.g);
  assert.equal(asked(t.g), 0, 'con pareja no se pregunta');
  assert.ok(!t.ids().includes('oficial'));
  t.wife.alive = false;
  t.MV.sys.rels.loverChoice(t.g);
  assert.equal(asked(t.g), 1);
  assert.equal(t.r.type, 'amante');
  const v = t.MV.EV.view(t.g);
  assert.equal(v.title, '¿Lo hacen oficial?');
  assert.equal(v.choices.length, 3);
  t.MV.EV.choose(t.g, v.choices.find((c) => /Seguir igual/.test(c.label)).i);
  t.MV.sys.rels.loverChoice(t.g);
  assert.equal(asked(t.g), 0, 'no insiste');
  assert.ok(t.ids().includes('oficial'), 'la ficha permite hacerlo oficial');
  t.MV.sys.rels.actions(t.g, t.r, t.n).find((a) => a.id === 'oficial').run(t.g);
  assert.equal(t.r.type, 'pareja');
});

test('las tres salidas de "¿Lo hacen oficial?" y el aviso llega con el año', () => {
  for (const [label, type] of [[/Ser pareja/, 'pareja'], [/Seguir igual/, 'amante'], [/Terminar/, 'ex']]) {
    const t = lover(201, 30, 29);
    t.MV.sys.rels.breakUp(t.g, t.wife);
    t.g.queue = [];
    t.MV.ageUp(t.g);
    const q = t.g.queue.find((x) => x.id === 'amante_oficial');
    assert.ok(q, 'el año siguiente sale la decisión');
    t.g.queue = [q];
    const v = t.MV.EV.view(t.g);
    t.MV.EV.choose(t.g, v.choices.find((c) => label.test(c.label)).i);
    assert.equal(t.r.type, type);
  }
});

test('nada de esto entre un adulto y un menor', () => {
  for (const [age, other] of [[17, 17], [30, 16]]) {
    const t = lover(202, age, other);
    t.wife.alive = false;
    t.MV.sys.rels.loverChoice(t.g);
    assert.equal(asked(t.g), 0);
    assert.ok(!t.ids().includes('oficial'));
  }
});

test('tras una noche, "Siguen juntos" solo si son pareja o cónyuge', () => {
  for (const type of ['pareja', 'amigo', null]) {
    let seen = 0;
    for (let i = 0; i < 40; i++) {
      const MV = load({ seed: 300 + i });
      const g = adult(MV, 300 + i);
      const n = opposite(MV, g);
      if (type) MV.addRel(g, n, type, 60);
      g.queue = [];
      MV.EV.push(g, 'embarazo_sorpresa', { target: n.id }, true);
      const msg = pick(MV, g, /Decidirlo/).msg;
      if (!/no era el momento/.test(msg)) continue;
      seen++;
      assert.equal(/Siguen juntos/.test(msg), type === 'pareja', msg);
    }
    assert.ok(seen > 5);
  }
});
