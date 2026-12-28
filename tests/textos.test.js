/* Todo lo que se lee en pantalla, con jugadora y con jugador: restos de plantilla, género, barras y modismos. */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { load, scriptList, ROOT } = require('./load');

const MV = load({ seed: 5 });
const copy = (x) => JSON.parse(JSON.stringify(x));

/* El azar fijo en unos pocos valores recorre las ramas de `chance` y varias posiciones de `pick`, sin sortear. */
const DICE = [0.001, 0.2, 0.4, 0.6, 0.8, 0.999];
const realNext = MV.rng.next;
const rolled = (v, fn) => { MV.rng.next = () => v; try { return fn(); } finally { MV.rng.next = realNext; } };

// ——— Mundos ———
const TYPES = ['padre', 'hermano', 'abuelo', 'hijo', 'nieto', 'conyuge', 'ex', 'amigo', 'mascota', 'enemigo'];
const ageFor = (t, age) => ({ padre: age + 25, abuelo: age + 50, hijo: Math.max(1, Math.min(10, age - 20)), nieto: 6 }[t] || Math.max(age, 8));

/** Partida con una persona de cada tipo, todas del género `ng`. `kind`: base, job, sport, school, uni o prison. */
function world(pg, ng, age, kind) {
  const g = MV.newGame({ seed: 7, gender: pg, country: 'AR' });
  const p = g.p;
  p.age = age; p.money = 1e6; g.queue = [];
  for (const x of MV.rels(g)) MV.removeRel(g, x.n.id);
  const add = (t, years, pet) => {
    const n = pet ? MV.newPet(g, 'perro', { age: 3 }) : MV.newNPC(g, { gender: ng, age: years, country: 'AR', money: 50000 });
    n.gender = ng; n.traits = ['celoso'];
    MV.addRel(g, n, t, 70);
    return n;
  };
  TYPES.forEach((t) => add(t, ageFor(t, age), t === 'mascota'));
  add('hijo', Math.max(3, age - 22));
  if (age < 18) add('pareja', age);
  const cat = MV.newPet(g, 'gato', { age: 4 }); cat.gender = ng; cat.talk = true; cat.voice = 'filosofo'; MV.addRel(g, cat, 'mascota', 70);
  p.assets.push({ id: 'a1', type: 'casa', kind: 'Casa', icon: 'h', name: 'Casa de prueba', value: 100000, cond: 80, bought: 20, rent: { level: 'normal', tenant: { name: 'Ana Paz', kind: 'puntual' } } });
  // Lo que algunos eventos dan por hecho: un nombre tatuado y un padre biológico que aparece.
  p.tattoos.push({ id: 't1', age, place: 'brazo', artist: 'estudio', design: { strokes: [], texts: [] }, score: 50, seed: 1, partnerName: 'Alex' });
  const bio = MV.newNPC(g, { gender: 'm', age: age + 30, money: 100000 }); p.flags.padreAusente = bio.id;
  p.assets.push({ id: 'a2', type: 'auto', kind: 'Auto', icon: 'a', name: 'Autito', value: 9000, cond: 80, bought: 20 });
  if (kind === 'school' && age >= 6 && age <= 17) {
    p.edu.stage = age < 12 ? 'primaria' : 'secundaria'; p.edu.year = 2;
    MV.sys.school.yearly(g);
    MV.sys.school.mates(g).forEach((x) => { x.n.gender = ng; });
    const t = MV.sys.school.teacher(g); if (t) t.n.gender = ng;
  }
  if (kind === 'uni' && age >= 18) { p.edu.stage = 'universidad'; p.edu.major = 'medicina'; p.edu.year = 1; }
  if (kind === 'job' && age >= 18) {
    MV.sys.career.hire(g, MV.jobById('cajero'), 1, 50000);
    MV.sys.workplace.boss(g).n.gender = ng;
    (p.job.mates || []).forEach((m) => { const n = MV.person(g, m.id); if (n) n.gender = ng; });
    p.job.perf = 80;
  }
  if (kind === 'club' || kind === 'pro') { p.club = 'futbol'; p.sportsExp.futbol = 5; p.skills.deporte = 80; }
  if (kind === 'pro') MV.sys.career.hire(g, MV.jobById('sport_futbol'), 2, 100000);
  if (kind === 'mafia') { MV.sys.career.hire(g, MV.FAME.mafia); p.job.perf = 60; }
  if (kind === 'prison') { MV.sys.crime.jail(g, 5, 'Robo'); }
  g.queue = [];
  return g;
}

// ——— Recolección ———
const texts = new Map(); // texto → de dónde salió
const errors = new Map();
const add = (where, s) => { if (typeof s === 'string' && s && !texts.has(s)) texts.set(s, where); };
// Se renderiza todo, aunque el mundo de prueba no cumpla la condición; un fallo solo cuenta si el juego llegaría ahí.
let reachable = () => true;
const guard = (where, fn) => { try { return fn(); } catch (e) {
  try { if (!reachable()) return null; } catch (x) { return null; } errors.set(where.split(' ')[0] + ': ' + e.message, where + (process.env.PILA ? e.stack.split('\n').slice(0, 5).join(' ') : '')); return null; } };
/** Lo que dejó la partida: diario y ventanas. */
const sweep = (where, g) => {
  (g.log || []).forEach((y) => y.items.forEach((i) => add(where, i.t)));
  (g.queue || []).forEach((q) => { if (q.info) { add(where, q.info.title); add(where, q.info.text); } });
};

/** Los contextos que arman los sistemas al encolar. */
function baseCtx(g, d) {
  const ctx = {
    job: 'cajero', level: 0, salary: 50000, asset: 'a1', asking: 10000, offer: 8000, aname: 'tu auto', spouse: 'Alex',
    lover: 'Alex', crime: 'Hurto', club: 'Atlético Ribera', q: 0, order: [0, 1, 2], grade: '8,5', opts: ['rico', 'famoso', 'amor'], major: 'medicina', sport: 'futbol', sname: 'Fútbol', mname: 'Medicina', stock: 'VOLT', source: 'tu primo', k: 'prestamo', a: 20, d: 1000, casual: false, laundered: 5000
  };
  if (d.id === 'oferta_trabajo' || d.id === 'entrevista') ctx.job = MV.JOBS[0].id;
  if (d.id === 'audicion') ctx.job = 'actor';
  if (d.id === 'fin_secundaria') ctx.offer = { sport: 'futbol', club: 'Atlético Ribera', salary: 50000, level: 0 };
  if (d.id === 'reclutamiento') Object.assign(ctx, { sport: 'futbol', level: 0 });
  return ctx;
}

const PLAN = [
  ['base', () => true], ['school', (age) => age >= 6 && age <= 17], ['uni', (age) => age >= 18 && age <= 30],
  ['job', (age) => age >= 18 && age <= 64], ['club', (age) => age >= 8 && age <= 30], ['pro', (age) => age >= 16 && age <= 60],
  ['mafia', (age) => age >= 16], ['prison', (age) => age >= 10]
];
const WANTS = {
  school: (d) => /^esc_|escuela|school/.test(d.id) || (d.scene === 'escuela' && d.id !== 'torneo_escolar') || d.id === 'superdotado' || d.id === 'nerd_amigo',
  uni: (d) => d.scene === 'universidad',
  job: (d) => d.scene === 'trabajo' && d.id !== 'oferta_trabajo' || /^trabajo|jefe|empresa|empleado|loteria|recorte|compa|aumento/.test(d.id) || d.id.startsWith('mem_') || d.id === 'acoso',
  club: (d) => ['torneo_escolar', 'entrenador_talento', 'seleccion_juvenil', 'padres_deporte', 'lesion_juvenil', 'beca_deportiva_oferta', 'cazatalentos'].includes(d.id),
  pro: (d) => ['final_campeonato', 'dopaje', 'amano', 'capitania', 'polemica_redes_dep', 'entrenador_nuevo', 'zapatillas_firma', 'rival_lesionado', 'documental', 'novatada', 'nino_fan', 'pelea_vestuario', 'oferta_post_retiro'].includes(d.id),
  mafia: (d) => d.id === 'encargo_mafia',
  prison: (d) => !!d.prison
};

/** Tutor, mascota o jefe: a quién señalaría el sistema que encola cada evento. */
function fallbackTarget(g, d) {
  if (d.id.startsWith('gato_')) return MV.rels(g, 'mascota').find((x) => x.n.talk).n.id;
  if (/^(boda|embarazo_sorpresa|proteccion|despues_noche|match|match_cita|infiel_descubierto|amante_oficial|comite_etica)$/.test(d.id)) {
    const n = MV.newNPC(g, { gender: g.p.gender === 'm' ? 'f' : 'm', age: Math.max(18, g.p.age) });
    MV.addRel(g, n, d.id === 'comite_etica' ? 'pareja' : 'amante', 70).prof = true;
    return n.id;
  }
  const t = MV.rels(g, 'amigo')[0];
  return t && t.n.id;
}

function renderEvent(d, pg, ng) {
  // Los que encolan los sistemas no declaran edades: se miran de adulto.
  const open = d.age[0] === 0 && d.age[1] >= 120;
  const lo = open ? 20 : d.age[0], hi = open ? 60 : Math.min(d.age[1], 90);
  const ages = [...new Set([Math.max(lo, 1), Math.round((lo + hi) / 2)])];
  for (const age of ages) {
    for (const [kind, ok] of PLAN) {
      if (!ok(age) || (kind !== 'base' && !WANTS[kind](d))) continue;
      // Sin el trabajo, la escuela o la celda que piden, los textos salen vacíos: el mundo pelado es para lo demás.
      if (kind === 'base' && (d.prison === true || PLAN.some(([k, at]) => k !== 'base' && at(age) && WANTS[k](d)))) continue;
      const g = world(pg, ng, age, kind);
      if (d.id === 'eleccion') { MV.sys.career.hire(g, MV.FAME.politico); g.queue = []; }
      const where = `${d.id} (${pg}/${ng}, ${age}, ${kind})`;
      const variants = d.id === 'mem_favor' ? MV.MEMORY_FAVORS : d.id === 'mem_vuelta' ? MV.MEMORY_TWISTS : d.id === 'mem_venganza' ? MV.MEMORY_REVENGES : [null];
      for (const v of variants) {
        const ctx = guard(where, () => rolled(0.4, () => {
          const c = baseCtx(g, d);
          if (v) c.v = v.id;
          let target = d.target && d.target(g);
          if (!target) target = fallbackTarget(g, d);
          if (target) c.target = target;
          if (d.ctx) Object.assign(c, d.ctx(g));
          return c;
        }));
        if (!ctx) continue;
        const open = () => !d.when || !!d.when(g, ctx);
        reachable = open;
        DICE.forEach((r) => guard(where, () => rolled(r, () => {
          const h = copy(g), cx = { ...ctx };
          add(where, MV.fx.tpl(h, typeof d.title === 'function' ? d.title(h, cx) : d.title || '', cx));
          if (!d.auto) add(where, MV.EV.text(h, d, cx));
          else {
            const res = MV.fx.apply(h, d.auto, cx);
            add(where, (MV.EV.text(h, d, cx) + ' ' + (res || '')).trim());
            sweep(where, h);
          }
        })));
        (d.choices || []).forEach((c, i) => {
          reachable = () => open() && (!c.when || !!c.when(g, ctx));
          guard(where + ' opción ' + i, () => rolled(0.4, () => {
            const h = copy(g);
            add(where, MV.fx.tpl(h, typeof c.t === 'function' ? c.t(h, ctx) : c.t, ctx));
            if (c.sub != null) add(where, MV.fx.tpl(h, typeof c.sub === 'function' ? c.sub(h, ctx) : c.sub, ctx));
          }));
          DICE.forEach((r) => guard(where + ' opción ' + i, () => rolled(r, () => {
            const h = copy(g);
            add(where, MV.fx.apply(h, c.eff, { ...ctx }));
            sweep(where, h);
          })));
        });
        reachable = () => true;
      }
    }
  }
}

function renderActivities(pg, ng) {
  for (const age of [6, 15, 30, 70]) {
    for (const kind of age === 30 ? ['base', 'job'] : ['base']) {
      const g = world(pg, ng, age, kind);
      g.p.conds = [{ id: 'gripe', age: age }];
      g.p.addic = { alcohol: 60, drogas: 60, apuestas: 60, tabaco: 60 };
      for (const a of MV.ACTS) {
        if ((a.minAge != null && age < a.minAge) || (a.maxAge != null && age > a.maxAge)) continue;
        const where = `actividad ${a.id} (${pg}/${ng}, ${age})`;
        add(where, a.label); add(where, a.sub); add(where, a.confirm);
        const opts = a.opts ? guard(where, () => rolled(0.4, () => a.opts(g))) || [] : [null];
        opts.forEach((o) => { if (o) { add(where, o.label); add(where, o.sub); } });
        if (a.ui) continue; // obras, tatuajes y exámenes tienen hoja propia
        const some = opts.length > 8 ? opts.slice(0, 8) : opts;
        for (const o of some) {
          const withs = a.opts2 ? guard(where, () => a.opts2(g, o.id)) || [] : [null];
          withs.forEach((w) => { if (w) { add(where, w.label); add(where, w.sub); } });
          for (const w of withs.slice(0, 4)) {
            DICE.forEach((r) => guard(where, () => rolled(r, () => {
              const h = copy(g);
              add(where, a.run(h, o ? o.id : undefined, w ? w.id : undefined));
              sweep(where, h);
            })));
          }
        }
      }
    }
  }
}

function renderPeople(pg, ng) {
  for (const age of [10, 30, 70]) {
    const g = world(pg, ng, age, 'base');
    const pareja = MV.newNPC(g, { gender: ng, age: Math.max(age, 18), money: 50000 });
    if (age >= 18) MV.addRel(g, pareja, 'pareja', 70);
    for (const x of MV.rels(g)) {
      const where = `ficha ${x.r.type} (${pg}/${ng}, ${age})`;
      const list = guard(where, () => rolled(0.4, () => MV.sys.rels.actions(g, x.r, x.n))) || [];
      list.forEach((a, i) => {
        add(where, a.label); add(where, a.sub); add(where, a.confirm);
        if (a.ui) return;
        const opts = a.opts ? guard(where, () => a.opts(g)) || [] : [null];
        DICE.forEach((r) => guard(where + ' ' + a.id, () => rolled(r, () => {
          const h = copy(g), rr = MV.relOf(h, x.n.id), nn = MV.person(h, x.n.id);
          const act = MV.sys.rels.actions(h, rr, nn)[i];
          if (!act) return;
          add(where + ' ' + a.id, act.run(h, opts[0] ? opts[0].id : undefined));
          sweep(where, h);
        })));
      });
    }
  }
}

for (const pg of ['f', 'm']) {
  for (const ng of ['f', 'm']) {
    MV.EV.list.forEach((d) => renderEvent(d, pg, ng));
    renderActivities(pg, ng);
    renderPeople(pg, ng);
  }
}
const FIXED = [];
MV.ACHIEVEMENTS.forEach((a) => FIXED.push([`logro ${a.id}`, a.name], [`logro ${a.id}`, a.desc]));
MV.ASPIRATIONS.forEach((a) => FIXED.push([`aspiración ${a.id}`, a.name], [`aspiración ${a.id}`, a.desc]));
MV.CHALLENGES.forEach((a) => FIXED.push([`desafío ${a.id}`, a.name], [`desafío ${a.id}`, a.desc]));
FIXED.forEach(([w, s]) => add(w, s));

/** Las cadenas escritas en el código (sin comentarios): lo que la recolección no alcanza a disparar. */
function literals() {
  const out = [];
  for (const src of scriptList()) {
    const code = fs.readFileSync(path.join(ROOT, src), 'utf8');
    const re = /\/\*[\s\S]*?\*\/|\/\/[^\n]*|'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\]|\\.)*)`|\/(?![/*])(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\\n[])+\//g;
    let m;
    while ((m = re.exec(code))) {
      const s = m[1] != null ? m[1] : m[2] != null ? m[2] : m[3];
      if (s && /\s|^\p{Lu}/u.test(s)) out.push([src, s]);
    }
  }
  return out;
}

/** Las frases (de lo recolectado o del código) que cumplen `re`, sin las excepciones. */
function hits(pairs, re, except) {
  const bad = [];
  for (const [where, s] of pairs) {
    const clean = (except || []).reduce((t, x) => t.replace(x, ' '), s);
    const m = clean.match(re);
    if (m) bad.push(`${where}: «${m[0]}» en "${s.slice(0, 160)}"`);
  }
  return bad;
}
const rendered = () => [...texts].map(([s, w]) => [w, s]);
const none = (bad) => assert.equal(bad.length, 0, `${bad.length}\n${bad.slice(0, 80).join('\n')}`);

test('textos: se recorre todo sin errores', () => {
  assert.deepEqual([...errors.keys()], [], process.env.PILA ? [...errors.values()].slice(0, 8).join('\n') : undefined);
  assert.ok(texts.size > 4000, `solo ${texts.size} textos`);
});

test('textos: sin restos de plantilla', () => {
  none(hits(rendered(), /\bundefined\b|\bnull\b|\bNaN\b|\[object|\{[a-zñ]+\}/));
});

test('textos: sin barras de género ni modismos de España', () => {
  const all = rendered().concat(literals());
  none(hits(all, /\p{L}\/(a|o|as|os|la|el|ella|madre|novia|reina)(?!\p{L})/u));
  none(hits(all, /(?<!\p{L})(ligar|ligaste|guay|chaval(es|a|as)?|mola[ns]?|currar?|chivat[oa]s?|mal(os)? rollos?|hacer(le)? la pelota|gilipollas)(?!\p{L})/iu));
  none(hits(all, /(^|[.!?¡"«]\s*)vale[,.!]|,\s*(vale|tío)\s*[.!?]/iu)); // muletillas
});

/* Palabras que, dichas del jugador, cambian con el género. El mundo de la prueba pone a todas las personas del otro
   lado del chequeo (todas mujeres para la jugadora), así que lo que queda en el género contrario habla de ti. */
const GENDERED = ['confundid', 'convencid', 'castigad', 'enamorad', 'expulsad', 'descalificad', 'distraíd', 'abrazad',
  'trabad', 'dormid', 'superdotad', 'humillad', 'atrapad', 'preocupad', 'ocupad', 'cansad', 'sorprendid', 'emocionad',
  'enojad', 'furios', 'orgullos', 'nervios', 'tranquil', 'pres', 'prófug', 'bienvenid', 'invitad', 'candidat', 'delegad',
  'sentad', 'colorad', 'internad', 'segur', 'viv', 'muert', 'ric', 'famos', 'chiquit', 'livian', 'preferid', 'list'];
const NOUNS = { m: ['un héroe', 'el héroe', 'héroe nacional', 'el villano', 'el rey', 'capitán', 'el último', 'el preferido', 'tú solo', 'ir solo', 'viajaste solo', 'amigo de'], f: ['una heroína', 'la villana', 'la reina', 'capitana', 'la última', 'la preferida', 'ir sola', 'viajaste sola', 'amiga de'] };
const PLAYER = 'te |estás |quedaste |eres |sos |despertaste |pareces |terminaste |volviste |saliste |dormirás |llegaste |seguís |sigues ';
const gendered = (kind) => { const end = kind === 'm' ? 'o' : 'a'; return new RegExp(`(?<!\\p{L})(?:(?:${PLAYER})(?:muy |más |tan |re )?(?:${GENDERED.join('|')})${end}|(?:estás |eres |te (?:pones|pusiste|quedas|sientes) )(?:muy |tan )?roj${end}|${GENDERED.slice(0, 14).map((x) => x + end).join('|')}|${NOUNS[kind].join('|')})(?!\\p{L})`, 'iu'); };

/* Excepciones: frases en las que la palabra no habla del jugador. */
const EXCEPT = {
  // Para la jugadora: se buscan masculinos.
  f: [/el último (asiento|refrán|candado|yogur)/gi, /habla dormido/g /* el compañero de celda */, /amigo de uniforme/g /* el guardia */,
    /espejo quedó convencido/g, /Capitán Tostada/g /* un nombre ridículo */],
  // Para el jugador: se buscan femeninos.
  m: [/la última (fila|vez)/gi]
};

for (const [pg, ng, end, name] of [['f', 'f', 'm', 'a la jugadora en masculino'], ['m', 'm', 'f', 'al jugador en femenino']]) {
  test(`textos: nunca se trata ${name}`, () => {
    const mine = rendered().filter(([w]) => w.includes(`(${pg}/${ng},`));
    none(hits(mine, gendered(end), EXCEPT[pg]));
  });
}
