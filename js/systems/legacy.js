/* Mil Vidas — logros, aspiraciones, muerte, epitafios, cementerio y herencia (continuar como hijo). */
(function (MV) {
  'use strict';
  const U = MV.U;
  MV.sys = MV.sys || {};

  MV.ach = {
    def: (id) => MV.ACHIEVEMENTS.find((a) => a.id === id),
    unlock(g, id) {
      const A = MV.ach.def(id);
      if (!A) return false;
      g.achLife = g.achLife || [];
      if (g.achLife.includes(id)) return false;
      g.achLife.push(id);
      const glob = MV.global();
      if (!glob.ach[id]) {
        glob.ach[id] = { date: new Date().toISOString().slice(0, 10), who: g.p ? MV.fullName(g.p) : '' };
        MV.saveGlobal();
        if (typeof MV.onAch === 'function') MV.onAch(A);
      }
      return true;
    },
    check(g) {
      MV.ACHIEVEMENTS.forEach((a) => {
        try { if (a.check && a.check(g)) MV.ach.unlock(g, a.id); } catch (e) { /* datos incompletos */ }
      });
    }
  };

  /** Lo que recibe un heredero si dejaste todo a la mascota. */
  const PET_SHARE = 0.2;
  const canAspire = (p, id) => p.age >= (MV.ASPIRATIONS.find((a) => a.id === id).minAge || 0);

  const legacy = {
    yearly(g) {
      const p = g.p;
      legacy.guardianYearly(g);
      // Desde los 14, una vez por vida: también quien continúa con un heredero más grande.
      if (p.age >= 14 && !p.aspiration && !g.evDone.elegir_aspiracion) {
        // Sin las que ya están cumplidas (un heredero puede empezar con la fortuna hecha).
        const opts = U.shuffle(MV.ASPIRATIONS.map((a) => a.id)).filter((id) => canAspire(p, id) && !MV.ASPIRATIONS.find((a) => a.id === id).check(g)).slice(0, 3);
        MV.EV.push(g, 'elegir_aspiracion', { opts });
      }
      if (p.aspiration && !p.aspiration.done) {
        const A = MV.ASPIRATIONS.find((a) => a.id === p.aspiration.id);
        if (A && A.check(g)) {
          p.aspiration.done = true;
          p.aspiration.age = p.age;
          MV.fx.stat(g, 'happy', 25);
          MV.fx.stat(g, 'karma', 5);
          MV.ach.unlock(g, 'aspiracion');
          MV.EV.info(g, { title: '¡Sueño cumplido!', text: `Cumpliste tu aspiración de vida: ${A.name}. Te sientes en paz con el universo (por un rato).`, icon: '🌈', scene: 'naturaleza' });
        }
      }
      MV.ach.check(g);
    },

    epitaph(g) {
      const p = g.p, nw = MV.netWorth(g), kids = MV.rels(g, 'hijo', true).length;
      const el = U.gw(p.gender, 'él', 'ella');
      const rules = [
        [p.prison, 'Murió entre rejas. Al menos la comida era gratis.'],
        [(p.counters.asesinatos || 0) > 0, `Nadie se atrevió a hablar mal de ${el} en el funeral.`],
        [p.flags.muerteAbsurda, 'Su muerte será un meme durante generaciones.'],
        [p.fame >= 80, 'Su nombre seguirá apareciendo en programas de chismes.'],
        [nw >= 1e7, `Murió ${U.gw(p.gender, 'rico', 'rica')}. Sus herederos ya están peleando.`],
        [nw <= -10000, 'Se llevó sus deudas a la tumba. El banco sigue llamando.'],
        [p.karma >= 60, 'Hizo del mundo un lugar un poco mejor.'],
        [p.karma <= -60, 'El mundo respira un poco más tranquilo.'],
        [kids >= 4, 'Dejó una familia enorme y un grupo de chat caótico.'],
        [p.age >= 95, 'Vivió tanto que dejó de cumplir años por vergüenza.'],
        [p.age < 18, 'Se fue demasiado pronto.'],
        [p.edu.degrees.some((d) => d.type === 'doctorado'), 'Corrigió la gramática hasta en su lecho de muerte.'],
        [(p.counters.divorcios || 0) >= 2, 'Amó mucho. A mucha gente. En distintas etapas.'],
        [p.aspiration && p.aspiration.done, 'Cumplió su sueño. Pocos pueden decirlo.']
      ];
      const hit = rules.find((r) => r[0]);
      return hit ? hit[1] : U.pick(['Vivió. Más o menos.', 'Hizo lo que pudo con lo que tenía.', 'Una vida normal, con momentos extraordinarios.', 'Nunca devolvió aquel táper.']);
    },

    verdict(karma) {
      if (karma >= 40) return { icon: '😇', name: 'Cielo', text: 'Subiste al cielo. Las nubes son más cómodas de lo que parecían.' };
      if (karma <= -40) return { icon: '😈', name: 'Infierno', text: 'Bajaste al infierno. El aire acondicionado lleva siglos roto.' };
      return { icon: '🫥', name: 'Purgatorio', text: 'Una sala de espera eterna con música de ascensor.' };
    },

    /** Termina la vida del jugador. */
    die(g, cause) {
      const p = g.p;
      if (!p.alive) return g.summary;
      p.alive = false;
      p.cause = cause;
      g.over = true;
      g.queue = [];
      MV.ach.check(g);
      MV.sys.challenge.yearly(g);
      g.queue = [];
      if (p.age < 30) MV.ach.unlock(g, 'joven');
      if (p.flags.muerteAbsurda) MV.ach.unlock(g, 'muerte_absurda');
      MV.sys.dirty.seizeAtDeath(g);
      const J = p.job ? MV.sys.career.title(p) : (p.jobs.length ? p.jobs[p.jobs.length - 1].title : null);
      const best = p.edu.degrees.length ? p.edu.degrees[p.edu.degrees.length - 1] : null;
      const summary = {
        id: p.id, name: MV.fullName(p), gender: p.gender, look: p.look, born: g.year - p.age, died: g.year,
        age: p.age, cause, worth: MV.netWorth(g), job: J ? (p.retired ? `${J} (${U.gw(p.gender, 'jubilado', 'jubilada')})` : J) : 'Sin trabajo',
        edu: best ? (best.kind === 'universidad' ? MV.EDU.majors[best.major].name : best.kind === 'tecnica' ? MV.EDU.tech[best.major].name : MV.EDU.post[best.type].name) : MV.EDU.names[MV.EDU.order[MV.eduLevel(p)]],
        kids: MV.rels(g, 'hijo', true).length, marriages: p.counters.bodas || 0, crimes: p.counters.delitos || 0,
        karma: p.karma, fame: p.fame, stats: Object.assign({}, p.stats), epitaph: legacy.epitaph(g), verdict: legacy.verdict(p.karma),
        ach: (g.achLife || []).slice(), aspiration: p.aspiration ? Object.assign({ name: (MV.ASPIRATIONS.find((a) => a.id === p.aspiration.id) || {}).name }, p.aspiration) : null,
        generation: g.generation, dynasty: g.dynasty, country: p.country, city: p.city,
        grandkids: MV.rels(g, 'nieto', true).length,
        works: (p.works || []).filter((w) => w.hit).map((w) => w.title).slice(-3),
        challenge: MV.sys.challenge.label(g),
        lifeIns: (p.insurance && p.insurance.vida) || 0
      };
      g.summary = summary;
      MV.log(g, `Moriste a los ${p.age} años por ${legacy.causeText(cause)}.`, '🪦', 'bad');
      const glob = MV.global();
      // La misma vida vuelta a cargar de una ranura reemplaza su tumba y no cuenta dos veces.
      const same = glob.graveyard.findIndex((s) => s.id === summary.id && s.born === summary.born && s.name === summary.name);
      if (same >= 0) glob.graveyard.splice(same, 1);
      else glob.lives = (glob.lives || 0) + 1;
      glob.graveyard.unshift(summary);
      if (glob.graveyard.length > 200) glob.graveyard.length = 200;
      MV.saveGlobal();
      if (glob.lives >= 10) MV.ach.unlock(g, 'reencarnacion');
      return summary;
    },

    /** La causa como complemento de "por"; las tumbas viejas guardaban la frase entera o "complicaciones por …". */
    causeText(cause) {
      const old = /^complicaciones por (.+)$/.exec(cause || '');
      const C = old && Object.values(MV.CONDITIONS).find((x) => x.de && x.name.toLowerCase() === old[1]);
      return C ? `complicaciones ${C.de}` : MV.OLD_DEATHS[cause] || cause;
    },

    /** Resumen en texto para copiar o compartir (requiere g.summary, es decir, la vida terminada). */
    summaryText(g) {
      const s = g.summary;
      if (!s) return '';
      const C = MV.COUNTRIES[s.country] || { name: '', flag: '' };
      const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
      const fam = [s.kids ? plural(s.kids, 'hijo', 'hijos') : 'sin hijos', s.grandkids ? plural(s.grandkids, 'nieto', 'nietos') : null, s.marriages ? plural(s.marriages, 'boda', 'bodas') : null].filter(Boolean).join(', ');
      const achs = (s.ach || []).map((id) => MV.ach.def(id)).filter(Boolean);
      const lines = [
        `🪦 ${s.name} (${s.born}–${s.died}), ${plural(s.age, 'año', 'años')}`,
        `${C.flag} ${s.city ? s.city + ', ' : ''}${C.name}. Murió por ${legacy.causeText(s.cause)}.`,
        `💼 ${s.job} · 🎓 ${s.edu} · 💰 ${U.money(s.worth)}`,
        `👪 ${U.cap(fam)} · ☯️ karma ${s.karma} · ⭐ fama ${s.fame}`,
        s.works && s.works.length ? `🏆 Éxitos: ${s.works.map((t) => `"${t}"`).join(', ')}` : null,
        achs.length ? `🏅 Logros: ${achs.slice(0, 6).map((a) => `${a.icon} ${a.name}`).join(', ')}${achs.length > 6 ? ` y ${achs.length - 6} más` : ''}` : null,
        s.challenge ? `🎯 Desafío: ${s.challenge}` : null,
        `${s.verdict.icon} ${s.verdict.name}. «${s.epitaph}»`,
        `Generación ${s.generation}${s.dynasty ? ` de la dinastía ${s.dynasty.name}` : ''} · Mil Vidas`
      ];
      return lines.filter(Boolean).join('\n');
    },

    /**
     * Qué recibe un heredero: la casa familiar (donde vivías o tu casa más valiosa) y, si es el único o el
     * nombrado, todos los bienes, cada uno con su hipoteca. Su valor neto se descuenta de su parte (patrimonio ×
     * 0,9 × porcentaje). Si las deudas se comen lo que valen, se venden bienes hasta cubrirlas (`sold`): nadie
     * recibe más que el patrimonio que dejaste ni hereda deudas sin un bien detrás.
     */
    estateFor(g, heirId) {
      const old = g.p, pool = legacy.heirs(g);
      const n = Math.max(1, pool.length);
      // El heredero nombrado solo cuenta si sigue entre los herederos (si murió, se reparte en partes iguales).
      const named = old.heirId && pool.some((x) => x.id === old.heirId) ? old.heirId : null;
      let share = named ? (named === heirId ? 0.85 : 0.15 / Math.max(1, n - 1)) : 1 / n;
      if (n === 1) share = 1;
      const worth = Math.max(0, g.summary ? g.summary.worth : MV.netWorth(g));
      // El seguro de vida se cobra aparte: no paga impuesto de herencia.
      const life = g.summary ? (g.summary.lifeIns || 0) : ((old.insurance && old.insurance.vida) || 0);
      const pet = !!old.flags.herenciaMascota && MV.rels(g, 'mascota').length > 0;
      const total = Math.round((Math.round(worth * 0.9 * share) + Math.round(life * share)) * (pet ? PET_SHARE : 1));
      const houses = old.assets.filter((a) => a.type === 'casa');
      const home = houses.find((a) => a.id === old.home) || houses.slice().sort((a, b) => b.value - a.value)[0] || null;
      // Un menor no puede administrar ni vender bienes: recibe la casa y el resto en dinero.
      const minor = ((g.people[heirId] || {}).age || 0) < 18;
      const all = (n === 1 || named === heirId) && !minor;
      let assets = all ? old.assets.slice() : home ? [home] : [];
      // Lo que vale cada bien menos lo que se debe por él (una obra cuenta también lo ya gastado).
      const equity = (a) => a.value + (a.building ? a.building.cost : 0) - U.sum(old.loans.filter((l) => l.assetId === a.id), (l) => l.left);
      // Con la mascota de por medio, los bienes tienen que entrar en el 20 %.
      const cap = pet ? total : worth;
      const sold = [];
      // Sin nada que heredar, lo que debe más de lo que vale sale primero: si no, taparía a un bien sano.
      if (!worth) {
        sold.push(...assets.filter((a) => equity(a) < 0));
        assets = assets.filter((a) => equity(a) >= 0);
      }
      while (U.sum(assets, equity) > cap) {
        const worthIt = assets.filter((a) => equity(a) > 0).sort((a, b) => (a === home) - (b === home) || equity(a) - equity(b));
        const excess = U.sum(assets, equity) - cap;
        const pick = worthIt.find((a) => a !== home && equity(a) >= excess) || worthIt[0];
        sold.push(pick);
        assets = assets.filter((a) => a !== pick);
      }
      return { assets, home: assets.includes(home) ? home : null, total, sold, pet, cash: Math.max(0, total - U.sum(assets, equity)) };
    },

    /** Herederos: los hijos vivos; si no queda ninguno, los nietos vivos. */
    heirs(g) {
      const kids = MV.rels(g, 'hijo').map((x) => x.n);
      return kids.length ? kids : MV.rels(g, 'nieto').map((x) => x.n);
    },

    /**
     * Quien se hace cargo de un heredero menor sin madre ni padre vivo: el cónyuge que dejó el jugador anterior;
     * si no, un abuelo, tío o hermano mayor de edad que ya exista.
     */
    guardianFor(g, ng, c) {
      const grand = (MV.relOf(g, c.id) || {}).type === 'nieto';
      // Vistos desde el heredero: abuelos (los padres del jugador anterior, o su pareja si es nieto), tíos y hermanos.
      const list = MV.rels(g, 'conyuge')
        .concat(grand ? [] : MV.rels(g, 'padre'))
        .concat(grand ? MV.rels(g, 'hijo').filter((x) => x.n.id !== c.parentId) : MV.rels(g, 'hermano'))
        .concat(MV.rels(ng, 'hermano'));
      return legacy.appointGuardian(ng, list.map((x) => x.n));
    },

    /**
     * Nombra tutor al primer adulto vivo de la lista; si no hay, a una tía o un tío nuevo. Para el motor es
     * `padre`; en pantalla se lee "Tutor".
     */
    appointGuardian(g, candidates) {
      const p = g.p;
      const found = candidates.find((n) => n.alive && n.age >= 18 && n.species === 'humano');
      const n = found
        ? g.people[found.id] || (g.people[found.id] = U.deepClone(found))
        : MV.newNPC(g, { age: Math.max(25, p.age + U.int(18, 35)), last: p.last, country: p.country });
      n.tutor = true;
      const r = MV.relOf(g, n.id);
      if (r) { r.was = r.type; r.type = 'padre'; }
      else p.rels.push({ id: n.id, type: 'padre', rel: U.int(50, 80), since: p.age });
      return n;
    },

    /**
     * Cada año: un menor sin madre, padre ni tutor vivos queda a cargo de otra persona adulta. A los 18, el familiar
     * que hizo de tutor vuelve a ser lo que era (`r.was`).
     */
    guardianYearly(g) {
      const p = g.p;
      if (p.age >= 18) { MV.rels(g, 'padre').forEach(({ r, n }) => { if (n.tutor && r.was) { r.type = r.was; delete r.was; delete n.tutor; } }); return; }
      if (MV.rels(g, 'padre').length) return;
      const n = legacy.appointGuardian(g, MV.rels(g, ['abuelo', 'hermano']).map((x) => x.n));
      MV.log(g, `${MV.fullName(n)} es ahora tu ${U.gw(n.gender, 'tutor', 'tutora')}: desde hoy te cuida hasta que cumplas 18.`, '🫂');
    },

    /** El trabajo que se le vio en familia, si es un empleo del juego; si no se le vio ninguno, uno al azar. */
    keepJob(ng, c) {
      const p = ng.p, seen = c.job && c.job !== '-' ? c.job : null;
      if (c.age >= 65) { p.retired = true; p.pension = U.int(9000, 25000); return; }
      if (seen && /^(Desemplead|Am[oa] de casa|Estudiante)/.test(seen)) return;
      let J = null, level = 0;
      if (seen) MV.JOBS.some((x) => { const i = x.titles.findIndex((t) => MV.gt(t, c.gender) === seen); if (i < 0) return false; J = x; level = i; return true; });
      if (J) {
        // Si el puesto pide título, lo tiene.
        const req = J.req || {};
        if (req.major && !MV.hasDegree(p, 'universidad', req.major)) { if (!p.edu.done.includes('universidad')) p.edu.done.push('universidad'); p.edu.degrees.push({ kind: 'universidad', major: req.major[0] }); }
        if (req.tech && !req.tech.some((t) => MV.hasDegree(p, 'tecnica', t))) p.edu.degrees.push({ kind: 'tecnica', major: req.tech[0] });
      } else {
        J = U.pick(MV.JOBS.filter((x) => MV.sys.career.meets(ng, x).ok));
        if (J) level = U.clamp(Math.floor((c.age - 20) / 9), 0, J.titles.length - 1);
      }
      if (J) { MV.sys.career.hire(ng, J, level); p.job.start = Math.max(18, c.age - 3); }
    },

    /** Crea una nueva partida jugando como uno de los hijos. */
    continueAs(g, kidId) {
      const old = g.p, c = g.people[kidId];
      if (!c || !c.alive) throw new Error('Ese heredero no está disponible.');
      const grand = (MV.relOf(g, kidId) || {}).type === 'nieto';
      const ng = {
        version: MV.VERSION, year: g.year, startYear: g.year - c.age, people: {}, log: [], queue: [], evDone: {}, favs: (g.favs || []).slice(),
        generation: (g.generation || 1) + 1, dynasty: g.dynasty, over: false, achLife: [], rng: 0,
        challenge: null
      };
      const ch = MV.sys.challenge.status(g);
      if (ch && ch.def.dynasty && !ch.done && !ch.failed) ng.challenge = Object.assign({}, g.challenge, { countries: [] });
      const p = MV.newPlayerBase({
        first: c.first, last: c.last || old.last, gender: c.gender, age: c.age, country: old.country, city: old.city, look: c.look,
        stats: { happy: U.int(35, 65), health: U.clamp(c.health, 30, 100), smarts: c.smarts, looks: c.looks }
      });
      ng.p = p;
      p.flags.clase = old.flags.clase;
      // El jugador anterior pasa a ser un padre fallecido.
      const oldRel = MV.relOf(g, kidId);
      ng.people[old.id] = {
        id: old.id, first: old.first, last: old.last, gender: old.gender, age: old.age, alive: false, species: 'humano', look: old.look,
        looks: old.stats.looks, smarts: old.stats.smarts, health: 0, money: 0, job: g.summary ? g.summary.job : '', traits: [], deathAge: old.age, cause: old.cause
      };
      p.rels.push({ id: old.id, type: grand ? 'abuelo' : 'padre', rel: oldRel ? oldRel.rel : 60, since: 0 });
      const copy = (n) => { ng.people[n.id] = U.deepClone(n); return ng.people[n.id]; };
      if (grand) {
        // Como nieto: tu padre o madre es el hijo del jugador anterior (vivo o no).
        const par = c.parentId && g.people[c.parentId];
        if (par) {
          copy(par); p.rels.push({ id: par.id, type: 'padre', rel: par.alive ? U.int(50, 90) : 60, since: 0 });
          // El otro padre o madre (la pareja del hijo) pasa a ser una persona real que te cría.
          if (par.spouseName) {
            const [first, ...rest] = par.spouseName.split(' ');
            const op = MV.newNPC(ng, { gender: par.spouseGender || (par.gender === 'm' ? 'f' : 'm'), age: U.clamp(par.age + U.int(-4, 4), c.age + 18, 110), first, last: rest.join(' ') || undefined });
            p.rels.push({ id: op.id, type: 'padre', rel: U.int(55, 90), since: 0 });
          }
        }
      } else {
        const other = c.otherParent && g.people[c.otherParent];
        if (other && other.alive) { copy(other); const orr = MV.relOf(g, other.id); p.rels.push({ id: other.id, type: 'padre', rel: orr ? U.clamp(orr.rel, 40, 90) : 60, since: 0 }); }
      }
      const siblings = grand ? MV.rels(g, 'nieto').filter((x) => x.n.id !== kidId && x.n.parentId === c.parentId) : MV.rels(g, 'hijo').filter((x) => x.n.id !== kidId);
      siblings.forEach(({ n }) => { copy(n); p.rels.push({ id: n.id, type: 'hermano', rel: U.int(35, 85), since: 0 }); });
      const guardian = c.age < 18 && !MV.rels(ng, 'padre').length ? legacy.guardianFor(g, ng, c) : null;
      // El gato que habla era de quien murió: no pasa al heredero.
      const talker = c.age < 30 ? MV.rels(g, 'mascota').map((x) => x.n).find((n) => n.talk) : null;
      p.counters.gatosRescatados = 0; // los rescates son de cada vida: los gatos heredados no cuentan
      MV.rels(g, 'mascota').forEach(({ n, r }) => { if (c.age < 30 && !n.talk) { copy(n); p.rels.push({ id: n.id, type: 'mascota', rel: r.rel, since: c.age }); } });

      // Herencia: la casa familiar siempre; todos los bienes si es el único o el nombrado.
      const est = legacy.estateFor(g, kidId);
      const copies = est.assets.map((a) => Object.assign(U.deepClone(a), { id: U.uid('a'), bought: c.age }));
      // Las marcas de edad (veraneo, desalojo, cambio de precio…) eran del padre: con otra edad no significan nada.
      copies.forEach((a) => { delete a.summer; delete a.market; if (a.rent) ['vacant', 'changed', 'unpaid', 'broke'].forEach((k) => delete a.rent[k]); });
      copies.forEach((a) => p.assets.push(a));
      // Cada bien llega con su hipoteca; se paga con la edad del heredero (y ningún menor paga antes de los 19).
      est.assets.forEach((a, i) => old.loans.filter((l) => l.assetId === a.id && l.left > 0).forEach((l) => {
        p.loans.push(Object.assign({}, l, { id: U.uid('l'), assetId: copies[i].id, start: c.age >= 18 ? c.age : 19 }));
      }));
      const cash = est.cash;
      const homeCopy = est.home ? copies[est.assets.indexOf(est.home)] : null;
      if (homeCopy && c.age >= 18) { p.housing = 'propia'; p.home = homeCopy.id; p.rent = null; homeCopy.rented = false; delete homeCopy.rent; }
      const houseTxt = copies.length ? ` y ${copies.length === 1 ? copies[0].name.toLowerCase() : `${copies.length} bienes (entre ellos ${(homeCopy || copies[0]).name.toLowerCase()})`}` : '';
      p.money = cash;

      // Educación y trabajo según la edad del heredero.
      if (c.age >= 6 && c.age < 12) { p.edu.stage = 'primaria'; p.edu.year = c.age - 6; }
      else if (c.age >= 12 && c.age < 18) { p.edu.done.push('primaria'); p.edu.stage = 'secundaria'; p.edu.year = c.age - 12; }
      else if (c.age >= 18) {
        p.edu.done.push('primaria', 'secundaria');
        if (c.age >= 23 && c.smarts >= 45 && U.chance(0.55)) {
          const major = U.pick(Object.keys(MV.EDU.majors).filter((k) => MV.EDU.majors[k].smarts <= c.smarts));
          if (major) { p.edu.done.push('universidad'); p.edu.degrees.push({ kind: 'universidad', major }); }
        }
        legacy.keepJob(ng, c);
        if (p.housing !== 'propia') { p.housing = 'alquiler'; p.rent = MV.RENTALS[1]; }
        /** La edad del jugador en la boda: los dos ya tenían 18. */
        const married = (age, sp) => Math.max(age, 18, c.age - sp.age + 18);
        const ownKids = grand ? [] : MV.sys.people.grandkidsOf(g, kidId).filter((x) => x.n.alive);
        if (!grand) {
          // Su familia real: la pareja con la que se casó y sus hijos (los nietos del jugador anterior).
          // A quien estaba soltero y sin hijos no se le inventa nada.
          let sp = null;
          if (c.spouseName) {
            const [first, ...rest] = c.spouseName.split(' ');
            // Nadie fue padre o madre antes de los 18: el cónyuge tiene al menos 18 más que el mayor de sus hijos.
            const age = Math.max(U.clamp(c.age + U.int(-4, 4), 18, 110), ...ownKids.map(({ n }) => n.age + 18));
            sp = MV.newNPC(ng, { gender: c.spouseGender || (c.gender === 'm' ? 'f' : 'm'), age, first, last: rest.join(' ') || undefined });
            p.rels.push({ id: sp.id, type: 'conyuge', rel: U.int(50, 85), since: married(c.marriedAge || c.age - 3, sp) });
            p.counters.bodas = 1;
          }
          ownKids.forEach(({ n, r }) => {
            const k = copy(n);
            delete k.parentId;
            k.otherParent = sp ? sp.id : null;
            p.rels.push({ id: k.id, type: 'hijo', rel: U.clamp(r.rel + 15, 40, 100), since: Math.max(0, c.age - k.age) });
          });
        } else if (c.age >= 25 && U.chance(0.55)) {
          // Un nieto que casi no aparecía: su vida se completa ahora.
          const sp = MV.sys.rels.candidate(ng);
          p.rels.push({ id: sp.id, type: 'conyuge', rel: U.int(45, 85), since: married(c.age - U.int(1, Math.max(1, c.age - 22)), sp) });
          p.counters.bodas = 1;
          if (c.age >= 28) {
            const n = U.pickW([0, 1, 2, 3], (k) => [25, 35, 28, 12][k]);
            for (let i = 0; i < n; i++) {
              const kid = MV.newNPC(ng, { age: U.int(0, Math.max(0, Math.min(c.age - 20, sp.age - 18, 20))), last: p.last, parents: [{ look: p.look }, sp], money: 0, job: '-' });
              kid.otherParent = sp.id;
              p.rels.push({ id: kid.id, type: 'hijo', rel: U.int(55, 95), since: c.age - kid.age });
            }
          }
        }
      }
      if (c.age >= 18 && U.chance(0.7)) p.license = true;
      if (c.age >= 15) p.aspiration = null;
      ng.log.push({ age: c.age, year: ng.year, items: [] });
      MV.log(ng, `Ahora eres ${MV.fullName(p)}, ${grand ? U.gw(p.gender, 'nieto', 'nieta') : U.gw(p.gender, 'hijo', 'hija')} de ${MV.fullName(old)}. Generación ${ng.generation} de la dinastía ${ng.dynasty.name}.`, '🌳');
      MV.log(ng, cash > 0 || houseTxt ? `Heredaste ${U.money(cash)}${houseTxt}.` : 'No heredaste nada. Ni el reloj del abuelo.', '📜');
      if (est.sold.length) {
        const debts = old.money < 0 || old.loans.some((l) => l.left > 0);
        const why = est.pet && !debts ? 'El testamento dejaba casi todo a la mascota: para cumplirlo' : 'Para saldar las deudas de la herencia';
        MV.log(ng, `${why} se vendieron estos bienes: ${est.sold.map((a) => a.name).join(', ')}.`, '🏦');
      }
      if (est.pet) MV.log(ng, `El testamento le dejaba casi todo a la mascota: te tocó apenas el ${Math.round(PET_SHARE * 100)} %.`, '🐾');
      if (guardian) {
        const care = cash > 0 || copies.length
          ? `te cuida y administra la herencia hasta que cumplas 18. ${cash > 0 ? 'El dinero está; las' : 'Las'} decisiones grandes pasan por ${U.gw(guardian.gender, 'él', 'ella')}.`
          : 'te cuida hasta que cumplas 18.';
        MV.log(ng, `${MV.fullName(guardian)} es ahora tu ${U.gw(guardian.gender, 'tutor', 'tutora')}: ${care}`, '🫂');
      }
      if (p.job) MV.log(ng, `Trabajas como ${MV.sys.career.title(p)}.`, '💼');
      if (talker) MV.log(ng, `${talker.first}, ${U.gw(talker.gender, 'el gato', 'la gata')} de tu ${grand ? U.gw(old.gender, 'abuelo', 'abuela') : U.gw(old.gender, 'padre', 'madre')}, se fue el día del funeral. Los vecinos juran que ${U.gw(talker.gender, 'lo', 'la')} oyeron despedirse.`, '🐈');
      MV.ach.unlock(ng, 'heredero');
      MV.ach.check(ng);
      ng.rng = MV.rng.getState();
      return ng;
    }
  };
  MV.sys.legacy = legacy;

  MV.ev({
    id: 'elegir_aspiracion', manual: true, prison: 'any', icon: '🌠', scene: 'naturaleza', title: '¿Qué quieres de la vida?',
    text: 'Una noche, mirando el techo, te preguntas qué quieres lograr antes de morir. Tu aspiración te dará una gran recompensa si la cumples.',
    choices: [0, 1, 2].map((i) => ({
      t: (g, ctx) => { const A = MV.ASPIRATIONS.find((a) => a.id === ctx.opts[i]); return `${A.icon} ${A.name}: ${A.desc}`; },
      when: (g, ctx) => canAspire(g.p, ctx.opts[i]),
      eff: (g, ctx) => { const A = MV.ASPIRATIONS.find((a) => a.id === ctx.opts[i]); g.p.aspiration = { id: A.id, done: false }; return `Tu aspiración de vida: ${A.name}.`; }
    })).concat([{ t: '🤷 No necesito metas', eff: { happy: 3, msg: 'Decidiste vivir sin metas. Muy zen. O muy vago.' } }])
  });
})(window.MV = window.MV || {});
