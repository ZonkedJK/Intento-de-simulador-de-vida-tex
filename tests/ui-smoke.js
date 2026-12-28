/* Prueba de humo de la interfaz con Playwright (opcional): node tests/ui-smoke.js [carpeta-capturas] */
'use strict';
const path = require('path');
const fs = require('fs');
const http = require('http');
let chromium;
try { ({ chromium } = require('playwright')); } catch (e) { console.log('Playwright no está instalado: se omite la prueba de interfaz.'); process.exit(0); }

const URL = 'file://' + path.join(__dirname, '..', 'index.html');
const SHOTS = process.argv[2] || null;

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  global.__page = page; global.__errors = errors;
  page.on('console', (m) => { if (m.type() === 'error' && !/fonts\.(googleapis|gstatic)/.test(m.text())) errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push('Excepción: ' + e.message));
  const shot = async (n) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, n + '.png') }); };
  const tryClick = async (sel) => { try { await page.click(sel, { timeout: 1500 }); return true; } catch (e) { return false; } };
  const css = (sel, prop, pseudo) => page.$eval(sel, (e, a) => getComputedStyle(e, a[1] || null)[a[0]], [prop, pseudo || null]);
  const rect = (sel) => page.$eval(sel, (e) => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; });
  const cross = (a, b) => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;
  const resolve = async () => {
    for (let k = 0; k < 25; k++) {
      if (await page.$('#layer .choice')) { await tryClick('#layer .choice >> nth=0'); continue; }
      if (await page.$('#layer .card .btn.primary')) { await tryClick('#layer .card .btn.primary'); continue; }
      break;
    }
  };

  await page.goto(URL);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  if (!(await page.$('#content-notice'))) errors.push('La primera vez no aparece el aviso de contenido');
  await page.click('#content-notice .btn');
  await page.click('text=Empezar una vida nueva');
  await page.fill('#f-first', 'Probeta');
  await page.selectOption('#f-challenge', 'centenario');
  if (!/100/.test(await page.$eval('#f-challenge-desc', (e) => e.textContent))) errors.push('El desafío no muestra su descripción');
  await page.click('text=Nacer');
  if (await page.evaluate(() => (MV.UI.g.challenge || {}).id) !== 'centenario') errors.push('El desafío elegido no quedó en la partida');
  for (let y = 0; y < 22; y++) { await tryClick('.ageup'); await page.waitForTimeout(30); await resolve(); }
  await page.waitForTimeout(800);
  if (await page.evaluate(() => !MV.UI.g || MV.UI.g.over)) { // murió joven: otra vida para seguir probando
    await page.evaluate(() => { const g = MV.newGame({ seed: 77 }); MV.UI.startGame(g); for (let i = 0; i < 20; i++) { while (g.queue.length) MV.EV.choose(g, MV.EV.view(g).choices[0].i); MV.ageUp(g); } while (g.queue.length) MV.EV.choose(g, MV.EV.view(g).choices[0].i); MV.UI.save(); MV.UI.renderGame(); });
  }
  await shot('diario');
  // Recorrer las pestañas
  for (const tab of ['Ocupación', 'Bienes', 'Relaciones', 'Actividades']) {
    await page.click(`.nav-btn:has-text("${tab}")`);
    await page.waitForSelector('.sheet');
    await shot('tab-' + tab);
    if (tab === 'Actividades') {
      await tryClick('.sheet .cat >> nth=0');
      await tryClick('#layer .layer-item:last-child button.row:not([disabled]) >> nth=0');
      await page.waitForTimeout(100);
      if (await page.$('#layer .layer-item:last-child .sheet button.row')) await tryClick('#layer .layer-item:last-child button.row:not([disabled]) >> nth=0');
      await resolve();
    }
    if (tab === 'Ocupación') {
      if (await tryClick('text=Buscar empleo')) {
        await tryClick('#layer .layer-item:last-child button.row:not([disabled]) >> nth=0');
        await resolve();
      }
    }
    await page.evaluate(() => MV.UI.closeSheets());
  }
  // Minijuego del tatuaje, regalos y viaje con compañía
  await page.evaluate(() => {
    const g = MV.UI.g; g.over = false; g.queue = []; g.p.age = 25; g.p.money = 100000; g.p.yearActs = {};
    if (!MV.partner(g)) { const n = MV.sys.rels.candidate(g); MV.addRel(g, n, 'pareja', 60); }
    MV.UI.save(); MV.UI.renderGame();
  });
  await page.evaluate(() => MV.UI.runAction(MV.ACTS.find((a) => a.id === 'tatuaje')));
  await page.click('text=Empezar a dibujar');
  if (!(await page.$eval('#tat-go', (b) => b.disabled))) errors.push('Tatuar debería estar desactivado con el lienzo vacío');
  const box = await (await page.$('.tat-canvas')).boundingBox();
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.3); await page.mouse.down();
  for (let i = 1; i <= 12; i++) await page.mouse.move(box.x + box.width * (0.2 + i * 0.05), box.y + box.height * (0.3 + (i % 2) * 0.2), { steps: 3 });
  await page.mouse.up();
  await page.click('button:has-text("Tatuar")');
  await page.waitForSelector('#layer .card');
  if (await page.evaluate(() => MV.UI.g.p.tattoos.length) !== 1) errors.push('El minijuego no creó el tatuaje');
  await resolve();
  // Álbum lleno: elegir uno para tapar habilita el botón y fija el lugar
  await page.evaluate(() => {
    const g = MV.UI.g, t = g.p.tattoos[0]; g.p.yearActs = {};
    for (let i = 1; i < MV.sys.tattoo.MAX_ALBUM; i++) g.p.tattoos.push(Object.assign({}, t, { id: 'tx' + i, place: i === 3 ? 'pierna' : t.place }));
    MV.UI.closeSheets(); MV.UI.runAction(MV.ACTS.find((a) => a.id === 'tatuaje'));
  });
  if (!(await page.$eval('#layer button:has-text("Empezar a dibujar")', (b) => b.disabled))) errors.push('Con el álbum lleno, Empezar a dibujar debería estar desactivado');
  await page.selectOption('#tat-cover', 'tx3');
  if (await page.$eval('#layer button:has-text("Empezar a dibujar")', (b) => b.disabled)) errors.push('Elegir un tatuaje para tapar no habilitó Empezar a dibujar');
  if (!(await page.$eval('#layer .seg button[aria-pressed="true"]', (b) => /Pierna/.test(b.textContent)))) errors.push('Tapar no fijó el lugar del tatuaje viejo');
  await page.evaluate(() => { const g = MV.UI.g; g.p.tattoos = g.p.tattoos.slice(0, 1); MV.UI.closeSheets(); });
  const partnerId = await page.evaluate(() => MV.partner(MV.UI.g).n.id);
  await page.evaluate((id) => { MV.UI.closeSheets(); MV.UI.showPerson(id); }, partnerId);
  await page.click('#layer button.row:has-text("Hacer un regalo")');
  await page.waitForSelector('#gift-select');
  const firstGift = await page.$eval('#gift-select option', (o) => o.value);
  await page.selectOption('#gift-select', firstGift);
  const moneyBefore = await page.evaluate(() => MV.UI.g.p.money);
  await page.click('button:has-text("Regalar")');
  await page.waitForSelector('#layer .card');
  if (await page.evaluate(() => MV.UI.g.p.money) >= moneyBefore) errors.push('Regalar no cobró nada');
  await resolve();
  await page.evaluate(() => { MV.UI.closeSheets(); MV.UI.runAction(MV.ACTS.find((a) => a.id === 'vacaciones')); });
  await page.click('#layer .layer-item:last-child button.row >> nth=0');
  await page.waitForTimeout(100);
  await page.click('#layer .layer-item:last-child button.row >> nth=1'); // la fila 0 es "Ir solo"
  await page.waitForSelector('#layer .card');
  const tripMsg = await page.$eval('#layer .card .result', (e) => e.textContent);
  if (!/con /i.test(tripMsg)) errors.push('El viaje no fue con compañía: ' + tripMsg);
  await resolve();
  await shot('novedades');
  await page.evaluate(() => MV.UI.closeSheets());
  // Mascota con trucos y concurso
  const petId = await page.evaluate(() => { const g = MV.UI.g; g.p.money = Math.max(g.p.money, 1000); const pet = MV.newPet(g, 'perro', { age: 3 }); pet.tricks = ['sentarse', 'dar la pata']; MV.addRel(g, pet, 'mascota', 80); MV.UI.closeSheets(); MV.UI.showPerson(pet.id); return pet.id; });
  const tricksText = await page.$eval('#pet-tricks', (e) => e.textContent).catch(() => '');
  if (!/dar la pata/.test(tricksText)) errors.push('La ficha de la mascota no muestra sus trucos');
  await page.click('#layer button.row:has-text("concurso")');
  await page.waitForSelector('#layer .card');
  await resolve();
  if (await page.evaluate((id) => !MV.relOf(MV.UI.g, id), petId)) errors.push('La mascota desapareció tras el concurso');
  await page.evaluate(() => MV.UI.closeSheets());
  // Obras: escribir un libro con título propio y verlo en Mis obras
  await page.evaluate(() => { const g = MV.UI.g; g.p.yearActs = {}; MV.UI.closeSheets(); MV.UI.runAction(MV.ACTS.find((a) => a.id === 'libro')); });
  await page.fill('#work-title', 'Memorias de un <mapache>');
  await page.selectOption('#work-genre', 'memorias');
  await page.click('#work-go');
  await page.waitForSelector('#layer .card');
  const workMsg = await page.$eval('#layer .card .result', (e) => e.textContent);
  if (!/Memorias de un mapache/.test(workMsg)) errors.push('El resultado del libro no usa el título: ' + workMsg);
  await resolve();
  await page.evaluate(() => { MV.UI.closeSheets(); MV.UI.showProfile(); });
  const worksText = await page.$eval('#works-list', (e) => e.textContent).catch(() => '');
  if (await page.evaluate(() => MV.UI.g.challenge && !document.getElementById('profile-challenge'))) errors.push('La ficha no muestra el desafío');
  if (!/Memorias de un mapache/.test(worksText)) errors.push('Mis obras no muestra el libro: ' + worksText);
  await page.evaluate(() => MV.UI.closeSheets());
  // Examen de conducir: se paga al empezar (cerrar a mitad es reprobar); terminarlo muestra el resultado
  await page.evaluate(() => { const g = MV.UI.g; g.p.age = Math.max(g.p.age, 16); g.p.money = Math.max(g.p.money, 5000); g.p.license = false; g.p.licenses = {}; g.p.yearActs = {}; MV.UI.closeSheets(); MV.UI.runAction(MV.ACTS.find((a) => a.id === 'lic_auto')); });
  await page.waitForSelector('#quiz-q');
  const money0 = await page.evaluate(() => MV.UI.g.p.money);
  if (!(await page.evaluate(() => MV.UI.g.p.yearActs.lic_auto === 1))) errors.push('El examen no contó el intento al empezar');
  for (let i = 0; i < 3; i++) await page.click('.quiz-opt >> nth=0');
  if (!/Pregunta 4 de 10/.test(await page.$eval('#quiz-progress', (e) => e.textContent))) errors.push('El examen no avanzó de pregunta');
  await page.evaluate(() => MV.UI.closeSheets());
  if (await page.evaluate((m) => MV.UI.g.p.money !== m || MV.usesLeft(MV.UI.g, MV.ACTS.find((a) => a.id === 'lic_auto')) !== 1, money0)) errors.push('Cerrar el examen a mitad devolvió el dinero o el intento');
  await page.evaluate(() => MV.UI.runAction(MV.ACTS.find((a) => a.id === 'lic_auto')));
  for (let i = 0; i < 10; i++) { await page.waitForSelector('.quiz-opt'); if (i === 0 && !(await page.$('.quiz-sign svg'))) errors.push('La pregunta no muestra el dibujo de la señal'); await page.click('.quiz-opt >> nth=1'); }
  await page.waitForSelector('#layer .card');
  const quizMsg = await page.$eval('#layer .card', (e) => e.textContent);
  if (!/de 10 correctas/.test(quizMsg)) errors.push('El resultado del examen no dice los aciertos: ' + quizMsg.slice(0, 120));
  if (!/Aprobaste/.test(quizMsg) && !(await page.$('#layer .card .quiz-mistakes'))) errors.push('Al reprobar no se ven los errores');
  await resolve();
  await page.evaluate(() => MV.UI.closeSheets());
  // Vehículos: usar el yate desde su ficha
  await page.evaluate(() => { const g = MV.UI.g; g.p.age = Math.max(g.p.age, 20); g.p.money = Math.max(g.p.money, 50000); g.p.yearActs = {}; g.p.assets.push({ id: 'yate1', type: 'lujo', kind: 'Yate', icon: '🛥️', name: 'Yate de prueba', value: 500000, cond: 100 }); MV.UI.closeSheets(); MV.UI.showAssets(); });
  await page.click('#layer button.row:has-text("Yate de prueba")');
  await page.click('#layer button.row:has-text("Paseo en yate")');
  await page.waitForSelector('#layer .card');
  if (!/yate/i.test(await page.$eval('#layer .card', (e) => e.textContent))) errors.push('Usar el yate no mostró el resultado');
  await resolve();
  await page.evaluate(() => { const g = MV.UI.g; g.p.assets = g.p.assets.filter((a) => a.id !== 'yate1'); MV.UI.closeSheets(); });
  // Isla: desarrollar un parque con nombre y mascota, y mejorarlo
  await page.evaluate(() => { const g = MV.UI.g; g.p.money = Math.max(g.p.money, 3e7); g.p.assets.push({ id: 'isla1', type: 'lujo', kind: 'Isla privada', icon: '🏝️', name: 'Isla de prueba', value: 2e7, cond: 100 }); MV.UI.closeSheets(); MV.UI.showAssets(); });
  await page.click('#layer button.row:has-text("Isla de prueba")');
  await page.click('#layer button.row:has-text("Desarrollar la isla")');
  await page.click('#layer .layer-item:last-child button.row:has-text("Parque temático")');
  await page.fill('#island-name', 'Mundo Mapache');
  await page.fill('#island-mascot', 'Mapache Pepe');
  await page.click('#island-go');
  await page.waitForSelector('#layer .card');
  if (!/Mundo Mapache/.test(await page.$eval('#layer .card', (e) => e.textContent))) errors.push('Desarrollar la isla no usó el nombre');
  await resolve();
  await page.evaluate(() => { MV.UI.closeSheets(); MV.UI.showAssets(); });
  await page.click('#layer button.row:has-text("Isla de prueba")');
  if (!/Mapache Pepe/.test(await page.$eval('#island-project', (e) => e.textContent).catch(() => ''))) errors.push('La ficha de la isla no muestra el proyecto');
  await page.click('#layer button.row:has-text("Mejorar al nivel 2")');
  await page.waitForSelector('#layer .card');
  await resolve();
  if (await page.evaluate(() => MV.UI.g.p.assets.find((a) => a.id === 'isla1').project.level) !== 2) errors.push('Mejorar la isla no subió el nivel');
  await page.evaluate(() => { const g = MV.UI.g; g.p.assets = g.p.assets.filter((a) => a.id !== 'isla1'); MV.UI.closeSheets(); });
  // Instrumentos: comprar una guitarra y practicar desde su ficha
  await page.evaluate(() => { const g = MV.UI.g; g.p.money = Math.max(g.p.money, 5000); g.p.yearActs = {}; MV.UI.closeSheets(); MV.UI.showMusicShop(); });
  await page.click('#layer button.row:has-text("Guitarra criolla")');
  await page.waitForSelector('#layer .card');
  await resolve();
  await page.evaluate(() => { MV.UI.closeSheets(); MV.UI.showAssets(); });
  await page.click('#layer button.row:has-text("Guitarra criolla")');
  const mus0 = await page.evaluate(() => MV.UI.g.p.skills.musica);
  await page.click('#layer button.row:has-text("Practicar con tu guitarra criolla")');
  await page.waitForSelector('#layer .card');
  await resolve();
  if (await page.evaluate((m) => MV.UI.g.p.skills.musica <= m, mus0)) errors.push('Practicar con el instrumento no subió Música');
  await page.evaluate(() => MV.UI.closeSheets());
  // Clubes y talleres: varios a la vez en Ocupación
  const clubRows = await page.evaluate(() => { const g = MV.UI.g; if (MV.sys.sports.isPro(g.p)) return 2; g.p.clubs = []; MV.sys.edu.joinClub(g, 'sport:futbol'); MV.sys.edu.joinClub(g, 'robotica'); MV.UI.closeSheets(); MV.UI.showWork(); return document.querySelectorAll('#my-clubs .row').length; });
  if (clubRows !== 2) errors.push('Ocupación no muestra los clubes y talleres: ' + clubRows);
  await page.evaluate(() => MV.UI.closeSheets());
  // Relaciones con nietos: su propio encabezado
  await page.evaluate(() => { const g = MV.UI.g; const kid = MV.newNPC(g, { age: 30, last: g.p.last }); MV.addRel(g, kid, 'hijo', 80); kid.married = true; kid.spouseName = 'Ana Pérez'; MV.sys.people.grandchild(g, kid); g.queue = []; MV.UI.closeSheets(); MV.UI.showRelations(); });
  const relHeads = await page.$$eval('#layer .section-title', (els) => els.map((e) => e.textContent.trim()));
  if (!relHeads.includes('Nietos') || relHeads.includes('')) errors.push('Relaciones no muestra el encabezado Nietos: ' + relHeads.join(' | '));
  await page.evaluate(() => MV.UI.closeSheets());
  // Intimidad: la protección se elige en pantalla y después decides qué son
  await page.evaluate(() => { const g = MV.UI.g; g.p.age = Math.max(g.p.age, 20); const n = MV.newNPC(g, { age: 25, gender: g.p.gender === 'm' ? 'f' : 'm' }); MV.UI.closeSheets(); g.queue = []; MV.EV.push(g, 'proteccion', { target: n.id, casual: true }, true); MV.UI.flushQueue(); });
  await page.waitForSelector('#layer .choice');
  const protLabels = await page.$$eval('#layer .choice', (els) => els.map((e) => e.textContent).join(' | '));
  if (!/Con protección \(0 % de embarazo\)/.test(protLabels) || !/Sin protección \(60 % de embarazo\)/.test(protLabels)) errors.push('La pregunta de protección no muestra los porcentajes: ' + protLabels);
  await page.click('#layer .choice:has-text("Con protección")');
  await page.waitForTimeout(150);
  if (await page.$('#layer .card .btn.primary')) await page.click('#layer .card .btn.primary');
  await page.waitForSelector('#layer .choice');
  const morning = await page.$$eval('#layer .choice', (els) => els.map((e) => e.textContent).join(' | '));
  if (!/Quedar como amigos/.test(morning)) errors.push('No apareció la decisión de la mañana siguiente: ' + morning);
  await resolve();
  await page.evaluate(() => MV.UI.closeSheets());
  // Noticias del mundo en Bienes y dinero
  await page.evaluate(() => { const g = MV.UI.g; g.log.push({ age: g.p.age, year: g.year, items: [] }); MV.sys.world.set(g, 'recesion'); MV.UI.showAssets(); });
  const newsText = await page.$eval('#world-news', (e) => e.textContent).catch(() => '');
  if (!/Recesión mundial/.test(newsText)) errors.push('Bienes y dinero no muestra el clima económico: ' + newsText);
  await page.evaluate(() => MV.UI.closeSheets());

  // Empresas: fundar un estudio con nombre propio, contratar, marketing e inyectar dinero
  await page.evaluate(() => { MV.UI.closeSheets(); const g = MV.UI.g; g.queue = []; g.p.prison = null; g.p.age = Math.max(g.p.age, 20); g.p.money = Math.max(g.p.money, 5e6); g.p.companies = []; g.p.business = null; MV.UI.showWork(); });
  await page.click('#layer .layer-item:last-child button.row:has-text("Fundar una empresa")');
  await page.fill('#co-name', 'Pixel Pantano');
  await page.click('#layer .layer-item:last-child button.row:has-text("Estudio de videojuegos")');
  await resolve();
  const coName = await page.evaluate(() => (MV.UI.g.p.companies[0] || {}).name);
  if (coName !== 'Pixel Pantano') errors.push('Fundar una empresa no la creó con su nombre: ' + coName);
  else {
    await page.evaluate(() => { MV.UI.closeSheets(); MV.UI.showCompany(MV.UI.g.p.companies[0].id); });
    await page.click('#layer .layer-item:last-child button.row:has-text("Contratar")');
    await page.click('#layer .layer-item:last-child button.row:has-text("Programador")');
    await page.click('#layer .layer-item:last-child .list button.row >> nth=0');
    await resolve();
    await page.click('#co-mkt-medio');
    await page.click('#layer .layer-item:last-child button.row:has-text("Inyectar dinero")');
    await page.click('#layer .layer-item:last-child button.row:has-text("$10.000")');
    await resolve();
    const coState = await page.evaluate(() => { const c = MV.UI.g.p.companies[0]; return { staff: c.staff.length, mkt: c.marketing, cash: c.cash }; });
    if (coState.staff !== 1 || coState.mkt !== 'medio' || coState.cash !== 60000) errors.push('La hoja de la empresa no contrató, no cambió el marketing o no inyectó: ' + JSON.stringify(coState));
    // Estudio: lanzar un juego (nombre, género y tamaño) y verlo en desarrollo
    await page.click('#layer .layer-item:last-child button.row:has-text("Empezar un juego")');
    await page.fill('#game-name', 'Noche en la Oficina');
    await page.click('#game-genre-terror');
    await page.click('#layer .layer-item:last-child button.row:has-text("Chico")');
    await resolve();
    const proj = await page.evaluate(() => MV.UI.g.p.companies[0].project);
    if (!proj || proj.name !== 'Noche en la Oficina' || proj.genre !== 'terror' || proj.size !== 'chico') errors.push('El juego no quedó en desarrollo: ' + JSON.stringify(proj));
    if (!/En desarrollo/.test(await page.$eval('#layer .layer-item:last-child', (e) => e.textContent))) errors.push('La hoja del estudio no muestra el juego en desarrollo');
    // Agencias: fichar un jugador de eSports y firmar un cliente
    const ag = await page.evaluate(() => { const g = MV.UI.g, C = MV.sys.company; C.found(g, 'esports', 'Los Mapaches'); C.found(g, 'representacion', 'Estrellas SA'); C.inject(g, g.p.companies[1].id, 1000000); const r = g.p.companies[2]; r.rep = 100; r.cash = 2000000; MV.UI.closeSheets(); MV.UI.showCompany(g.p.companies[1].id); return [g.p.companies[1].id, r.id]; });
    await page.click('#layer .layer-item:last-child button.row:has-text("Fichar un jugador")');
    await page.click('#layer .layer-item:last-child .list button.row >> nth=0');
    await resolve();
    await page.evaluate((id) => { MV.UI.closeSheets(); MV.UI.showCompany(id); }, ag[1]);
    await page.click('#layer .layer-item:last-child button.row:has-text("Buscar talentos")');
    await page.click('#rep-com-15');
    await page.click('#layer .layer-item:last-child .list button.row >> nth=0');
    await resolve();
    const agState = await page.evaluate((ids) => ids.map((id) => { const c = MV.sys.company.get(MV.UI.g, id); return c.roster ? c.roster.length : c.clients.length; }), ag);
    if (agState[0] !== 1 || agState[1] !== 1) errors.push('Las agencias no ficharon jugador o cliente: ' + agState.join(','));
    // Salida a bolsa de una empresa grande y verla en la bolsa
    await page.evaluate(() => { const g = MV.UI.g, c = g.p.companies[0]; c.value = 2e7; c.since = g.p.age - 4; MV.sys.market.ensure(g); MV.UI.closeSheets(); MV.UI.showCompany(c.id); });
    await page.click('#layer .layer-item:last-child button.row:has-text("Salir a bolsa")');
    await page.click('#layer .layer-item:last-child button.row:has-text("30 %")');
    await resolve();
    const tk = await page.evaluate(() => { const c = MV.UI.g.p.companies[0]; return c.public ? c.public.ticker : null; });
    if (!tk) errors.push('La empresa no salió a bolsa');
    else {
      await page.evaluate(() => { MV.UI.closeSheets(); MV.UI.showStocks(); });
      if (!(await page.$(`#layer .layer-item:last-child button.row:has-text("${tk}")`))) errors.push('La empresa cotizante no aparece en la bolsa');
    }
  }
  await page.evaluate(() => MV.UI.closeSheets());

  // Bolsa de valores: comprar y vender 10 acciones de VOLT; la ficha tiene gráfico
  await page.evaluate(() => { MV.UI.closeSheets(); const g = MV.UI.g; g.queue = []; g.p.money = Math.max(g.p.money, 1e6); MV.sys.market.ensure(g); MV.sys.market.yearly(g, { quiet: true }); g.p.portfolio = {}; MV.UI.showAssets(); });
  await page.click('#layer .layer-item:last-child button.row:has-text("Bolsa de valores")');
  await page.click('#layer .layer-item:last-child button.row:has-text("VOLT")');
  if (!(await page.$('#layer .layer-item:last-child svg.viz'))) errors.push('La ficha de la acción no tiene gráfico');
  await page.click('#buy-10');
  await resolve();
  const held = await page.evaluate(() => (MV.UI.g.p.portfolio.VOLT || { shares: 0 }).shares);
  if (held !== 10) errors.push('Comprar 10 acciones dejó ' + held);
  await page.click('#sell-all');
  await resolve();
  if (await page.evaluate(() => (MV.UI.g.p.portfolio.VOLT || { shares: 0 }).shares) !== 0) errors.push('Vender todas no vendió');
  await page.evaluate(() => MV.UI.closeSheets());

  // Concesionaria: filtrar por categoría, elegir color y comprar
  await page.evaluate(() => { MV.UI.closeSheets(); const g = MV.UI.g; g.queue = []; g.p.prison = null; g.p.age = Math.max(g.p.age, 20); g.p.money = Math.max(g.p.money, 5e6); MV.UI.showAssets(); });
  await page.click('#layer .layer-item:last-child button.row:has-text("Concesionaria")');
  await page.click('.dealer-cats [data-cat="suv"]');
  const suvNames = await page.$$eval('#layer .layer-item:last-child .list button.row .rl', (els) => els.map((e) => e.textContent));
  const suvModels = await page.evaluate(() => MV.CAR_CATALOG.filter((m) => m.cat === 'suv').map((m) => `${m.brand} ${m.model}`));
  if (!suvNames.length || suvNames.some((n) => !suvModels.includes(n))) errors.push('El filtro de SUV muestra otros autos: ' + suvNames.join(', '));
  if (!(await page.$('#layer .layer-item:last-child .car-thumb svg'))) errors.push('La concesionaria no dibuja los autos');
  await page.click('#layer .layer-item:last-child .list button.row >> nth=0');
  await page.click('.color-swatch[data-color="verde"]');
  const buyLabel = await page.$eval('#dealer-buy', (e) => e.textContent);
  if (!/verde/.test(buyLabel)) errors.push('El botón de compra no muestra el color elegido: ' + buyLabel);
  await page.click('#dealer-buy');
  await resolve();
  const bought = await page.evaluate(() => { const a = MV.UI.g.p.assets.filter((x) => x.type === 'auto').pop(); return a ? { model: a.model, color: a.color } : null; });
  if (!bought || bought.color !== 'verde' || !/okami_trekker|aurora_xl|tundra_montaraz|kaiserwerk_gelande|vellano_toro/.test(bought.model)) errors.push('La compra en la concesionaria no guardó modelo y color: ' + JSON.stringify(bought));
  // Ficha del auto: dibujo, tuneo, carreras y seguro
  await page.evaluate(() => { const g = MV.UI.g; g.p.licenses = Object.assign({}, g.p.licenses, { auto: true }); g.p.license = true; MV.UI.closeSheets(); MV.UI.showAssets(); });
  const carName = await page.evaluate(() => MV.UI.g.p.assets.filter((x) => x.type === 'auto').pop().name);
  await page.click(`#layer .layer-item:last-child button.row:has-text("${carName}")`);
  if (!(await page.$('#layer .layer-item:last-child .car-art svg'))) errors.push('La ficha del auto no tiene dibujo');
  await page.click('#layer .layer-item:last-child button.row:has-text("Motor preparado")');
  await resolve();
  await page.click('#layer .layer-item:last-child button.row:has-text("Asegurar")');
  await resolve();
  await page.click('#layer .layer-item:last-child button.row:has-text("Correr en circuito")');
  await resolve();
  const carState = await page.evaluate(() => { const a = MV.UI.g.p.assets.filter((x) => x.type === 'auto').pop(); return { motor: !!(a.tune || {}).motor, insured: a.insured }; });
  if (!carState.motor || !carState.insured) errors.push('Tunear o asegurar desde la ficha no funcionó: ' + JSON.stringify(carState));
  await page.evaluate(() => MV.UI.closeSheets());

  // Animaciones: números flotantes, avatar que reacciona y dinero que cuenta (y nada si se apagan)
  const animRun = () => page.evaluate(() => { MV.UI.closeSheets(); const g = MV.UI.g; g.queue = []; g.p.prison = null; g.p.yearActs = {}; g.p.age = Math.max(g.p.age, 20); g.p.stats.health = 50; MV.UI.execAction(MV.ACTS.find((x) => x.id === 'gimnasio')); });
  await animRun();
  await page.waitForTimeout(120);
  const anim = await page.evaluate(() => ({ floats: document.querySelectorAll('.float-num').length, av: !!document.querySelector('.idcard .avatar.jump, .idcard .avatar.shake') }));
  if (!anim.floats || !anim.av) errors.push('Una acción con cambios no animó: ' + JSON.stringify(anim));
  const zs = await page.evaluate(() => [Number(getComputedStyle(document.getElementById('float-layer')).zIndex), Number(getComputedStyle(document.getElementById('layer')).zIndex)]);
  if (!(zs[0] < zs[1])) errors.push('Los números flotantes se dibujan encima de las hojas abiertas: ' + zs.join(' vs '));
  await resolve();
  const moneyAnim = await page.evaluate(() => { MV.UI.g.p.money += 1000; MV.UI.refreshGame(true); return document.querySelector('[data-money]').className; });
  if (!/count-up/.test(moneyAnim)) errors.push('El dinero no cuenta al subir: ' + moneyAnim);
  await page.waitForTimeout(1200);
  await page.evaluate(() => { MV.global().settings.anim = false; });
  await animRun();
  await page.waitForTimeout(120);
  const off = await page.evaluate(() => document.querySelectorAll('.float-num, .avatar.jump, .avatar.shake, .count-up, .count-down').length);
  if (off) errors.push('Con las animaciones apagadas igual se animó (' + off + ')');
  await resolve();
  await page.evaluate(() => { delete MV.global().settings.anim; MV.UI.closeSheets(); });

  // Resumen del año (y que no aparezca si se apaga) y gráficos de la ficha
  const yearCards = async () => {
    let seen = false;
    await page.evaluate(() => { MV.UI.closeSheets(); MV.UI.g.queue = []; });
    await page.click('.ageup');
    for (let k = 0; k < 25; k++) {
      await page.waitForTimeout(40);
      if (await page.$('#year-summary')) { seen = true; await page.click('#year-summary .btn.primary'); continue; }
      if (await page.$('#layer .choice')) { await tryClick('#layer .choice >> nth=0'); continue; }
      if (await page.$('#layer .card .btn.primary')) { await tryClick('#layer .card .btn.primary'); continue; }
      break;
    }
    return seen;
  };
  if (!(await yearCards())) errors.push('No apareció el resumen del año');
  await page.evaluate(() => { MV.global().settings.yearSummary = false; });
  if (await yearCards()) errors.push('El resumen del año apareció con el ajuste apagado');
  await page.evaluate(() => { MV.global().settings.yearSummary = true; });
  await page.waitForTimeout(800); // si murió, la tumba aparece a los 650 ms
  if (await page.evaluate(() => MV.UI.g.over)) await page.evaluate(() => { const g = MV.newGame({ seed: 7 }); g.p.age = 25; MV.UI.startGame(g); });
  await page.evaluate(() => { MV.UI.closeSheets(); MV.UI.showProfile(); });
  const charts = await page.$$eval('#profile-charts svg.viz', (els) => els.length);
  if (charts !== 2) errors.push('La ficha no muestra los 2 gráficos: ' + charts);
  await page.evaluate(() => MV.UI.closeSheets());

  // Bienestar en la tarjeta y rutina en la ficha
  const wbChip = await page.$eval('#wellbeing-chip', (e) => e.textContent).catch(() => '');
  if (!/Bienestar \d+ · (Floreciendo|Bien|Regular|Mal)/.test(wbChip)) errors.push('Falta el chip de bienestar: ' + wbChip);
  await page.evaluate(() => { MV.UI.closeSheets(); MV.UI.showProfile(); });
  await page.click('#routine-exercise-ligero');
  await page.click('#routine-diet-equilibrada');
  const routine = await page.evaluate(() => MV.UI.g.p.routine);
  if (routine.exercise !== 'ligero' || routine.diet !== 'equilibrada') errors.push('La rutina no se guardó desde la ficha: ' + JSON.stringify(routine));
  if (!/Bienestar/.test(await page.$eval('#profile-wellbeing', (e) => e.textContent).catch(() => ''))) errors.push('La ficha no muestra el bienestar');
  await page.evaluate(() => MV.UI.closeSheets());

  // Comodidad: buscador y favoritos en Actividades
  await page.evaluate(() => { MV.UI.closeSheets(); const g = MV.UI.g; g.queue = []; g.p.prison = null; g.favs = []; MV.UI.showActivities(); });
  await page.fill('#act-search', 'gim');
  const found = await page.$$eval('#act-results button.row .rl', (els) => els.map((e) => e.textContent));
  if (!found.includes('Ir al gimnasio')) errors.push('Buscar "gim" no muestra Ir al gimnasio: ' + found.join(', '));
  await page.click('#act-results .row-fav:has-text("Ir al gimnasio") .fav-btn');
  if (!(await page.evaluate(() => MV.UI.g.favs.includes('gimnasio')))) errors.push('La estrella no marcó el favorito');
  await page.evaluate(() => { MV.UI.closeSheets(); MV.UI.showActivities(); });
  const favTop = await page.$eval('#act-favs', (e) => e.textContent).catch(() => '');
  if (!/Ir al gimnasio/.test(favTop)) errors.push('El favorito no aparece arriba en Actividades');
  await page.evaluate(() => MV.UI.closeSheets());
  // Interfaz A — pantalla principal
  await page.evaluate(() => { MV.UI.closeAll(); const g = MV.UI.g; g.queue = []; g.p.prison = null; MV.log(g, 'Te ascendieron.', '📈', 'good'); MV.log(g, 'Te rompiste una muela.', '🦷', 'bad'); MV.UI.refreshGame(); window.scrollTo(0, document.body.scrollHeight); });
  await page.waitForTimeout(80);
  {
    const id = await rect('.idcard'), mo = await rect('.idcard .money'), st = await rect('.stats');
    if (id.l < 10 || id.w > 370 || !/3px 4px 0px/.test(await css('.idcard', 'boxShadow'))) errors.push('El carnet no flota: ' + JSON.stringify(id));
    if (!(mo.t < id.t)) errors.push('La etiqueta de dinero no sobresale del carnet');
    if (st.l < 10 || !/3px 4px 0px/.test(await css('.stats', 'boxShadow'))) errors.push('El panel de estadísticas no flota');
    const LVL = { 'lvl-lo': 'rgb(226, 92, 92)', 'lvl-mid': 'rgb(240, 180, 41)', 'lvl-hi': 'rgb(63, 174, 90)' };
    (await page.$$eval('.stats .bar > i', (els) => els.map((e) => [e.className, getComputedStyle(e).backgroundColor]))).forEach(([c, bg]) => { if (LVL[c] !== bg) errors.push(`Barra ${c} con color ${bg}`); });
    if (!(await page.$('.entry.good .hl-green')) || !(await page.$('.entry.bad .hl-pink'))) errors.push('Las entradas buenas y malas no llevan resaltador');
    const wb = await page.evaluate(() => { const s = MV.sys.wellbeing.score(MV.UI.g).score, c = document.getElementById('wellbeing-chip').className; return { s, ok: /\bok\b/.test(c), warn: /\bwarn\b/.test(c) }; });
    if (wb.ok !== (wb.s >= 60) || wb.warn !== (wb.s < 40)) errors.push('El chip de bienestar no sigue su puntaje: ' + JSON.stringify(wb));
    const sizes = await page.evaluate(() => [document.querySelector('.ageup').offsetWidth, document.querySelector('.nav').offsetHeight]);
    if (sizes[0] !== 88 || sizes[1] !== 92) errors.push('Barra inferior: botón ' + sizes[0] + ' px, alto ' + sizes[1] + ' px');
    const lastEntry = await page.$$eval('.diary .entry', (els) => els[els.length - 1].getBoundingClientRect().bottom);
    if (lastEntry > st.t + 1) errors.push('La última entrada del diario queda tapada por el panel');
    if (cross(await rect('.ageup5'), await rect('.ageup'))) errors.push('⏩ 5 pisa el botón +1 año (390 px)');
    const nameVsMoney = () => page.evaluate(() => {
      const n = document.querySelector('.idcard .name'), rg = document.createRange(); rg.selectNodeContents(n);
      const a = rg.getBoundingClientRect(), b = document.querySelector('.idcard .money').getBoundingClientRect();
      return { cross: a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top, top: b.top };
    });
    const nm0 = await nameVsMoney();
    if (nm0.cross) errors.push('La etiqueta de dinero tapa el nombre');
    if (nm0.top < 0) errors.push('La etiqueta de dinero se sale por arriba de la pantalla: ' + nm0.top);
    // Foco 1: nombre larguísimo, dinero enorme y letra muy grande
    const keep = await page.evaluate(() => { const p = MV.UI.g.p, k = { first: p.first, last: p.last, money: p.money }; p.first = 'Maximiliana Guadalupe'; p.last = 'de los Santos Echeverría'; p.money = 1234567890123; document.documentElement.setAttribute('data-font', 'muy_grande'); MV.UI.refreshGame(); return k; });
    const nm = await page.$eval('.idcard .name', (e) => ({ cut: e.scrollWidth > e.clientWidth, r: e.getBoundingClientRect().right }));
    if (!nm.cut || nm.r > (await rect('.idcard')).r) errors.push('Un nombre largo no se corta con "…" dentro del carnet');
    if (cross(await rect('.idcard .money'), await rect('.idcard button[aria-label="Menú"]'))) errors.push('La etiqueta de dinero tapa el menú');
    const nm1 = await nameVsMoney();
    if (nm1.cross) errors.push('Con letra muy grande, la etiqueta de dinero tapa el nombre');
    if (nm1.top < 0) errors.push('Con letra muy grande, la etiqueta de dinero se sale por arriba: ' + nm1.top);
    await page.evaluate((k) => { Object.assign(MV.UI.g.p, k); document.documentElement.removeAttribute('data-font'); MV.UI.refreshGame(); }, keep);
    // Foco 3: modo oscuro (pizarrón) y texto resaltado legible
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    if (await css('body', 'backgroundColor') !== 'rgb(30, 42, 38)') errors.push('El modo oscuro no usa el pizarrón');
    if (await css('.entry.good .hl-green', 'color') !== 'rgb(27, 33, 30)') errors.push('En oscuro, el texto resaltado no es oscuro');
    if (await css('.year.current h3 .age', 'color') !== 'rgb(27, 33, 30)') errors.push('En oscuro, el año actual no es legible sobre el rosa');
    await page.evaluate(() => MV.UI.applyTheme());
    // Foco 4: escritorio
    await page.setViewportSize({ width: 1024, height: 800 });
    const app = await rect('#app'), id4 = await rect('.idcard');
    if (id4.l < app.l || id4.r > app.r) errors.push('En escritorio el carnet se sale de la columna');
    if (cross(await rect('.ageup5'), await rect('.ageup'))) errors.push('⏩ 5 pisa el botón +1 año (escritorio)');
    await page.setViewportSize({ width: 390, height: 844 });
  }
  // Interfaz A — decisión
  {
    const job0 = await page.evaluate(() => { const g = MV.UI.g; const j = g.p.job; g.p.job = { id: 'actor', level: 1, salary: 100000, perf: 60, years: 1, lvlYears: 1, type: 'fame', start: g.p.age }; g.p.money = Math.max(g.p.money, 100000); g.queue = []; MV.UI.closeAll(); MV.EV.push(g, 'auditoria', {}, true); MV.UI.flushQueue(); return j; });
    await page.waitForSelector('#layer .card .choice');
    if (!/Inspección fiscal/.test(await page.$eval('#layer .card h2 .hl-yellow', (e) => e.textContent).catch(() => ''))) errors.push('El título de la decisión no lleva resaltador');
    if ((await page.$$('#layer .card .choice .sub')).length !== 4) errors.push('Las opciones de la inspección no muestran subtítulos');
    if (await css('#layer .card', 'width', '::after') !== '22px' || await css('#layer .card', 'content', '::before') !== 'none') errors.push('La tarjeta no tiene el clip');
    if (await css('#layer .card .text', 'color') !== 'rgb(38, 52, 95)') errors.push('El texto de la tarjeta no usa el color de lectura');
    await page.click('#layer .card .choice >> nth=0');
    await resolve();
    await page.evaluate((j) => { MV.UI.g.p.job = j; MV.UI.save(); MV.UI.refreshGame(); }, job0);
    // Foco 5: la confirmación también lleva el clip y se cierra
    await page.evaluate(() => MV.UI.confirm('¿Probar?', () => {}));
    if (await css('#layer .card', 'width', '::after') !== '22px') errors.push('La confirmación no tiene el clip');
    await page.click('#layer .card .btn:not(.danger)');
    if (await page.$('#layer .card')) errors.push('La confirmación no se cerró');
    // Un título largo se resalta en cada línea
    await page.evaluate(() => { const g = MV.UI.g; if (!MV.EV.byId.prueba_titulo) MV.ev({ id: 'prueba_titulo', manual: true, icon: '🤝', title: 'Una oferta que no puedes rechazar, ni aunque quieras', text: 'x', choices: [{ t: 'Aceptar', eff: {} }] }); g.queue = []; MV.EV.push(g, 'prueba_titulo', {}, true); MV.UI.flushQueue(); });
    await page.waitForSelector('#layer .card h2 .hl');
    const hlRects = await page.$eval('#layer .card h2 .hl', (e) => e.getClientRects().length);
    if (hlRects < 2) errors.push('Un título de dos líneas se resalta como un solo bloque');
    await page.click('#layer .card .choice >> nth=0');
    await resolve();
  }
  // Interfaz A — hojas
  {
    await page.evaluate(() => { MV.UI.closeAll(); MV.UI.g.p.prison = null; MV.UI.showActivities(); });
    await page.waitForSelector('.sheet .cat');
    if (!(await page.$('.sheet .grab'))) errors.push('La hoja no tiene agarradera');
    const head = await page.$eval('.sheet-head', (e) => { const st = getComputedStyle(e); return [st.backgroundColor, st.borderBottomWidth]; });
    if (head[0] !== 'rgba(0, 0, 0, 0)' || head[1] !== '0px') errors.push('El encabezado de la hoja sigue siendo una franja: ' + head.join(' '));
    if (!/^🔎/.test(await page.$eval('#act-search', (e) => e.placeholder))) errors.push('El buscador no muestra la lupa');
    const tints = await page.$$eval('.sheet .cat', (els) => els.slice(0, 4).map((e) => getComputedStyle(e).backgroundColor));
    if (new Set(tints).size !== 4 || tints.includes('rgb(255, 255, 255)')) errors.push('Los mosaicos no tienen tintes: ' + tints.join(' '));
    const ib = await page.$$eval('.sheet .icon-btn', (els) => els.map((e) => e.offsetWidth));
    if (ib.some((w) => w < 44)) errors.push('Botones de la hoja de menos de 44 px: ' + ib.join(','));
    await page.evaluate(() => MV.UI.closeSheets());
  }
  // Parte C1 — jefe, compañeros, freelance, aumento y oferta en Ocupación
  {
    await page.evaluate(() => { MV.UI.closeAll(); const g = MV.UI.g; g.queue = []; g.p.prison = null; g.p.age = Math.max(g.p.age, 20); MV.sys.career.hire(g, MV.jobById('cajero')); MV.UI.save(); MV.UI.refreshGame(); MV.UI.showWork(); });
    await page.waitForSelector('#work-boss');
    const bossTxt = await page.$eval('#work-boss', (e) => e.textContent);
    if (!/jef[ea]/i.test(bossTxt) || !(await page.$('#work-boss .bar'))) errors.push('Ocupación no muestra al jefe con su barra: ' + bossTxt);
    const kinds = await page.evaluate(() => Object.values(MV.BOSS_KINDS).map((k) => k.icon));
    if (!kinds.some((k) => bossTxt.includes(k))) errors.push('El jefe no muestra el ícono de su carácter: ' + bossTxt);
    const mates = await page.$$eval('#work-mates .row', (els) => els.map((e) => e.textContent));
    if (mates.length !== 2 || !mates.every((t) => /aliad[oa]|rival|chismos[oa]/.test(t))) errors.push('Los compañeros no aparecen con su rol: ' + mates.join(' | '));
    if (!(await page.$('#work-freelance'))) errors.push('Ocupación no ofrece encargos freelance');
    await page.click('#work-boss');
    if (!(await page.waitForSelector('.sheet-head h2:has-text("Relación")', { timeout: 2000 }).catch(() => null))) errors.push('Tocar al jefe no abre su ficha');
    await page.evaluate(() => { MV.UI.closeSheets(); MV.UI.showWork(); });
    await page.click('#layer .layer-item:last-child button.row:has-text("Pedir un aumento")');
    await page.waitForSelector('#layer .card .choice');
    if ((await page.$$('#layer .card .choice')).length !== 3) errors.push('Pedir un aumento no ofrece 3 opciones');
    await resolve();
    await page.evaluate(() => { MV.UI.closeAll(); const g = MV.UI.g; g.queue = []; MV.EV.push(g, 'oferta_trabajo', { job: 'cartero', level: 0, salary: 20000 }, true); MV.UI.flushQueue(); });
    await page.waitForSelector('#layer .card .choice');
    if ((await page.$$('#layer .card .choice .sub')).length !== 3) errors.push('La oferta no muestra el riesgo de cada opción');
    await page.click('#layer .card .choice >> nth=0');
    await resolve();
    const hired = await page.evaluate(() => ({ id: (MV.UI.g.p.job || {}).id, boss: !!MV.sys.workplace.boss(MV.UI.g) }));
    if (hired.id !== 'cartero' || !hired.boss) errors.push('Aceptar la oferta no dejó el trabajo con jefe: ' + JSON.stringify(hired));
    // Revisión C1: Ocupación sin jefe (medio tiempo, fama) no muestra "null"
    for (const jid of ['repartidor', 'actor']) {
      const txt = await page.evaluate((jid) => { MV.UI.closeAll(); const g = MV.UI.g; g.queue = []; MV.sys.career.hire(g, MV.jobById(jid) || MV.FAME[jid]); MV.UI.showWork(); return document.querySelector('#layer .sheet-body').textContent; }, jid);
      if (/null/.test(txt)) errors.push('Ocupación muestra "null" con ' + jid);
    }
    await page.evaluate(() => MV.UI.closeAll());
  }
  // Parte C2 — mercado, propiedades nuevas, seguros, inquilinos, dinero sucio y jubilación
  {
    const sheetText = () => page.evaluate(() => document.querySelector('#layer .layer-item:last-child .sheet-body').textContent);
    await page.evaluate(() => { MV.UI.closeAll(); const g = MV.UI.g; g.queue = []; g.p.prison = null; g.p.age = Math.max(g.p.age, 30); g.p.money = Math.max(g.p.money, 1e7); g.p.dirty = 0; MV.UI.showAssets(); });
    await page.waitForSelector('#realty-market');
    if (!(await page.$('#insurance'))) errors.push('Bienes no muestra la sección de seguros');
    if (await page.$('#dirty-money')) errors.push('Bienes muestra el dinero sucio sin tenerlo');
    const buyTxt = await sheetText();
    ['Locales comerciales', 'Terrenos', 'Edificios de departamentos', 'Casas de vacaciones'].forEach((t) => { if (!buyTxt.includes(t)) errors.push('"Comprar" no ofrece ' + t); });
    if (/null|undefined|NaN/.test(buyTxt)) errors.push('Bienes muestra texto roto: ' + buyTxt.match(/.{0,40}(null|undefined|NaN).{0,20}/)[0]);
    await page.evaluate(() => { MV.UI.closeAll(); MV.UI.g.p.dirty = 120000; MV.UI.showAssets(); });
    await page.waitForSelector('#dirty-money');
    const methods = await page.$$('#dirty-money .row');
    if (methods.length !== 4) errors.push('El dinero sucio no lista 4 métodos: ' + methods.length);
    const houseId = await page.evaluate(() => {
      MV.UI.closeAll(); const g = MV.UI.g;
      const it = MV.sys.money.listings(g, 'casa')[0];
      MV.sys.money.buy(g, it, false);
      const a = g.p.assets[g.p.assets.length - 1];
      if (g.p.home === a.id) { g.p.home = null; g.p.housing = 'alquiler'; g.p.rent = MV.RENTALS[1]; }
      MV.sys.realty.rentOut(g, a.id, 'caro');
      MV.UI.showAsset(a.id);
      return a.id;
    });
    await page.waitForSelector('#rent-panel');
    const rentTxt = await page.$eval('#rent-panel', (e) => e.textContent);
    const tenant = await page.evaluate((id) => { const a = MV.UI.g.p.assets.find((x) => x.id === id); return { name: a.rent.tenant.name, icon: MV.TENANT_KINDS[a.rent.tenant.kind].icon }; }, houseId);
    if (!/caro/.test(rentTxt) || !rentTxt.includes(tenant.name) || !rentTxt.includes(tenant.icon)) errors.push('La ficha no muestra el alquiler y su inquilino: ' + rentTxt);
    const assetTxt = await sheetText();
    if (/null|undefined|NaN/.test(assetTxt)) errors.push('La ficha de la propiedad muestra texto roto');
    if (!/Asegurar/.test(assetTxt)) errors.push('La ficha no ofrece el seguro de hogar');
    await page.evaluate(() => { MV.UI.closeAll(); const g = MV.UI.g; g.p.retired = false; g.p.pension = 0; MV.sys.career.hire(g, MV.jobById('cajero')); MV.UI.showWork(); });
    await page.waitForSelector('#pension-box');
    const rates = await page.$$eval('#pension-box .row', (els) => els.map((e) => e.textContent).filter((t) => /aportar/i.test(t)));
    if (rates.length !== 4) errors.push('La caja de jubilación no ofrece 4 aportes: ' + rates.join(' | '));
    const workTxt = await sheetText();
    if (/null|undefined|NaN/.test(workTxt)) errors.push('Ocupación muestra texto roto con la jubilación');
    await page.evaluate(() => { MV.UI.closeAll(); MV.UI.g.p.dirty = 0; });
  }
  // El gato que habla — etiqueta en su ficha, sus dos acciones y "habla" en Relaciones
  {
    const sheetText = () => page.evaluate(() => document.querySelector('#layer .layer-item:last-child .sheet-body').textContent);
    const catName = await page.evaluate(() => {
      MV.UI.closeAll(); const g = MV.UI.g; g.queue = []; g.p.prison = null; g.p.age = Math.max(g.p.age, 20); g.p.yearActs = {};
      if (g.p.flags.gatoHabla) { const old = g.people[g.p.flags.gatoHabla]; if (old) delete old.talk; delete g.p.flags.gatoHabla; }
      const n = MV.newPet(g, 'gato', { age: 3 }); n.gender = 'f'; MV.addRel(g, n, 'mascota', 90);
      MV.sys.talkcat.grant(g, n, 'karma'); n.talk.kind = 'diva'; g.queue = [];
      MV.UI.save(); MV.UI.refreshGame(); MV.UI.showPerson(n.id);
      return n.first;
    });
    await page.waitForSelector('#pet-talk');
    const tag = await page.$eval('#pet-talk', (e) => e.textContent);
    if (!/Habla/.test(tag) || !/diva dramática/.test(tag)) errors.push('La ficha no muestra que habla ni su personalidad: ' + tag);
    const petTxt = await sheetText();
    if (!/Pedirle consejo/.test(petTxt) || !/Planear algo con tu gata/.test(petTxt)) errors.push('La ficha del gato que habla no tiene sus dos acciones');
    if (/null|undefined|NaN/.test(petTxt)) errors.push('La ficha del gato que habla muestra texto roto');
    await page.click('#layer .layer-item:last-child button.row:has-text("Pedirle consejo")');
    await page.waitForSelector('#layer .card .result');
    const advice = await page.$eval('#layer .card .result', (e) => e.textContent);
    if (!advice.includes(catName) || /null|undefined|NaN/.test(advice)) errors.push('El consejo no nombra a la gata: ' + advice);
    await resolve();
    await page.evaluate(() => { MV.UI.closeAll(); MV.UI.showRelations(); });
    const relTxt = await sheetText();
    if (!new RegExp(catName + '[^]*?, habla').test(relTxt)) errors.push('Relaciones no dice que la gata habla');
    if (/null|undefined|NaN/.test(relTxt)) errors.push('Relaciones muestra texto roto');
    await page.evaluate(() => MV.UI.closeAll());
  }
  // Memoria y acoso — grupo "Acoso" en Relaciones, ficha con respuestas y tarjeta de un favor que vuelve
  {
    const sheetText = () => page.evaluate(() => document.querySelector('#layer .layer-item:last-child .sheet-body').textContent);
    const bad = /null|undefined|NaN/;
    const st = await page.evaluate(() => {
      MV.UI.closeAll(); const g = MV.UI.g; g.queue = []; g.p.prison = null; g.p.age = Math.max(g.p.age, 25); g.p.yearActs = {};
      MV.rels(g, 'acosador').forEach(({ n }) => MV.removeRel(g, n.id));
      g.p.counters.acosadores = 0;
      const n = MV.newNPC(g, { gender: 'f', age: 30 }); g.people[n.id] = n; MV.addRel(g, n, 'amigo', 50);
      const ok = MV.sys.memory.makeStalker(g, n, 'ruptura');
      g.queue = [];
      MV.UI.save(); MV.UI.refreshGame(); MV.UI.showRelations();
      return { ok, id: n.id, name: n.first };
    });
    if (!st.ok) errors.push('No se pudo crear la acosadora para la prueba');
    const relTxt = await sheetText();
    if (!/Acoso/.test(relTxt) || !relTxt.includes(st.name)) errors.push('Relaciones no muestra el grupo Acoso con su nombre: ' + relTxt.slice(0, 200));
    if (bad.test(relTxt)) errors.push('Relaciones muestra texto roto con una acosadora');
    await page.evaluate((id) => { MV.UI.closeAll(); MV.UI.showPerson(id); }, st.id);
    await page.waitForSelector('#layer .layer-item:last-child .sheet-body');
    const stTxt = await sheetText();
    if (/Conversar/.test(stTxt)) errors.push('La ficha de la acosadora ofrece "Conversar"');
    if (!/Bloquearla/.test(stTxt) || !/Llamar a la policía/.test(stTxt)) errors.push('La ficha de la acosadora no tiene sus respuestas: ' + stTxt.slice(0, 300));
    if (bad.test(stTxt)) errors.push('La ficha de la acosadora muestra texto roto');
    const fav = await page.evaluate(() => {
      MV.UI.closeAll(); const g = MV.UI.g; g.queue = [];
      const n = MV.newNPC(g, { gender: 'm', age: 35 }); g.people[n.id] = n; const r = MV.addRel(g, n, 'amigo', 70);
      r.mem = [{ k: 'prestamo', a: g.p.age - 6, v: 2, d: 5000 }];
      MV.EV.push(g, 'mem_favor', { target: n.id, k: 'prestamo', a: g.p.age - 6, v: 'regalo' });
      MV.UI.flushQueue();
      return { name: n.first };
    });
    await page.waitForSelector('#layer .card .choice');
    const cardTxt = await page.$eval('#layer .card', (e) => e.textContent);
    if (!cardTxt.includes(fav.name) || bad.test(cardTxt)) errors.push('La tarjeta del favor no nombra a la persona o tiene texto roto: ' + cardTxt.slice(0, 200));
    await resolve();
    await page.evaluate(() => MV.UI.closeAll());
  }
  // Vida escolar — Popularidad y "Tu curso" en Ocupación, fichas del rival y del tutor, y el promedio de egreso
  {
    const sheetText = () => page.evaluate(() => document.querySelector('#layer .layer-item:last-child .sheet-body').textContent);
    const bad = /null|undefined|NaN|\[object/;
    const st = await page.evaluate(() => {
      MV.UI.closeAll(); const g = MV.UI.g; g.queue = []; g.p.prison = null; g.over = false; g.p.age = 13; g.p.gender = 'm'; g.p.orientation = 'hetero';
      g.p.rels = g.p.rels.filter((r) => r.type === 'padre' || r.type === 'madre'); g.p.job = null; g.p.business = null; g.p.yearActs = {};
      g.p.edu = { stage: null, year: 0, perf: 60, major: null, done: ['primaria'], degrees: [], dropped: false };
      MV.sys.edu.start(g, 'secundaria'); g.p.edu.year = 1;
      MV.sys.school.staff(g);
      const SC = MV.sys.school, rv = SC.mate(g, 'rival'), am = SC.mate(g, 'amigo'), t = SC.teacher(g);
      rv.n.gender = 'm'; // no le gusta
      MV.UI.save(); MV.UI.refreshGame(); MV.UI.showWork();
      return { rival: rv.n.id, rivalName: rv.n.first, friend: am.n.first, teacher: t.n.first, tid: t.n.id };
    });
    await page.waitForSelector('#class-staff');
    const txt = await sheetText();
    for (const w of ['Popularidad', 'Tu curso', st.friend, st.teacher, 'mejor amig', 'rival']) if (!txt.includes(w)) errors.push('Ocupación no muestra "' + w + '" con un alumno de 13 años');
    if (!(await page.$('#layer .layer-item:last-child .sheet-body .kv .bar'))) errors.push('Ocupación no muestra la barra de popularidad');
    if (bad.test(txt)) errors.push('Ocupación muestra texto roto en la escuela: ' + txt.slice(0, 300));
    await page.click(`#class-staff .row:has-text("${st.rivalName}")`);
    await page.waitForSelector('.sheet-head h2:has-text("Relación")', { timeout: 2000 }).catch(() => errors.push('Tocar al rival no abre su ficha'));
    const rivTxt = await sheetText();
    if (/Coquetear/.test(rivTxt)) errors.push('La ficha del rival ofrece "Coquetear" sin gustarle');
    if (bad.test(rivTxt)) errors.push('La ficha del rival muestra texto roto');
    await page.evaluate((id) => { MV.UI.closeSheets(); MV.UI.showPerson(id); }, st.tid);
    await page.waitForSelector('#layer .layer-item:last-child .sheet-body');
    const tTxt = await sheetText();
    if (/Coquetear/.test(tTxt)) errors.push('La ficha del tutor ofrece "Coquetear"');
    if (bad.test(tTxt)) errors.push('La ficha del tutor muestra texto roto');
    // Sin estudios y con promedio de egreso
    await page.evaluate(() => { MV.UI.closeAll(); const g = MV.UI.g; g.p.edu.stage = null; g.p.edu.gpa = 72; g.p.edu.done = ['primaria', 'secundaria']; g.queue = []; MV.UI.save(); MV.UI.refreshGame(); MV.UI.showWork(); });
    await page.waitForSelector('#layer .layer-item:last-child .sheet-body');
    const gTxt = await sheetText();
    // gpa 72: 1 + 72 × 0,09 = 7,48, y la nota se trunca (no se redondea): 7,4
    if (!/Promedio de egreso/.test(gTxt) || !/7,4 \/ 10/.test(gTxt)) errors.push('Ocupación no muestra el promedio de egreso: ' + gTxt.slice(0, 200));
    if (/Tu curso|Popularidad/.test(gTxt) || bad.test(gTxt)) errors.push('Ocupación muestra el curso sin estudios o texto roto');
    await page.evaluate(() => MV.UI.closeAll());
  }
  // Avanzar 5 años: se detiene en cada decisión o aviso (nunca saltea una)
  let stopped = 0;
  for (let t = 0; t < 4; t++) {
    await resolve();
    const before5 = await page.evaluate(() => { const g = MV.UI.g; if (g.over) return null; g.queue = []; return g.p.age; });
    if (before5 == null) break;
    await page.click('.ageup5');
    await page.waitForTimeout(80);
    const st5 = await page.evaluate(() => ({ age: MV.UI.g.p.age, q: MV.UI.g.queue.length, over: MV.UI.g.over, sick: MV.UI.g.p.stats.health < 30, card: !!document.querySelector('#layer .card') }));
    const adv = st5.age - before5;
    if (adv < 1 || adv > 5) errors.push('⏩ avanzó ' + adv + ' años');
    if (adv < 5 && !st5.q && !st5.over && !st5.sick) errors.push('⏩ se detuvo sin una decisión ni un aviso');
    if (st5.q && !st5.card) errors.push('⏩ se detuvo pero no mostró la decisión');
    if (adv < 5) stopped++;
  }
  await resolve();
  if (!stopped) errors.push('⏩ nunca se detuvo en una decisión en 4 intentos');
  await page.waitForTimeout(800); // si murió, la tumba aparece a los 650 ms
  if (await page.evaluate(() => MV.UI.g.over)) await page.evaluate(() => { const g = MV.newGame({ seed: 7 }); g.p.age = 25; MV.UI.startGame(g); });
  // Ajustes: tamaño de letra y animaciones
  await page.evaluate(() => { MV.UI.closeSheets(); MV.UI.showMenu(); });
  await page.click('#layer .layer-item:last-child button.row:has-text("Ajustes")');
  await page.click('#set-font-muy_grande');
  const fontState = await page.evaluate(() => ({ attr: document.documentElement.getAttribute('data-font'), px: parseFloat(getComputedStyle(document.documentElement).fontSize), saved: MV.global().settings.font }));
  if (fontState.attr !== 'muy_grande' || fontState.px < 18 || fontState.saved !== 'muy_grande') errors.push('El tamaño de letra no cambió: ' + JSON.stringify(fontState));
  await page.click('#set-anim');
  if (await page.evaluate(() => MV.global().settings.anim) !== false) errors.push('El ajuste no apagó las animaciones');
  await page.click('#set-anim');
  await page.click('#set-font-normal');
  await page.evaluate(() => MV.UI.closeSheets());
  // Partidas guardadas: guardar en una ranura y volver a cargarla
  await page.evaluate(() => { MV.UI.closeSheets(); MV.UI.showMenu(); });
  await page.click('#layer .layer-item:last-child button.row:has-text("Partidas guardadas")');
  await page.click('#slot-save-0');
  const savedAge = await page.evaluate(() => MV.UI.g.p.age);
  if (!(await page.evaluate(() => MV.slotsInfo()[0]))) errors.push('Guardar en la ranura 1 no guardó');
  await page.evaluate(() => { MV.UI.closeSheets(); const g = MV.UI.g; g.queue = []; MV.ageUp(g); g.queue = []; MV.UI.save(); MV.UI.renderGame(); MV.UI.showMenu(); });
  await page.click('#layer .layer-item:last-child button.row:has-text("Partidas guardadas")');
  await page.click('#slot-load-0');
  await page.click('#layer .card .btn.danger');
  await page.waitForTimeout(100);
  const loadedAge = await page.evaluate(() => MV.UI.g.p.age);
  if (loadedAge !== savedAge) errors.push(`Cargar la ranura no volvió a la edad guardada (${savedAge} → ${loadedAge})`);
  await page.evaluate(() => { MV.deleteSlot(0); MV.UI.closeSheets(); });

  // Recargar: la partida debe continuar
  const state = await page.evaluate(() => ({ age: MV.UI.g.p.age, over: MV.UI.g.over }));
  if (state.over) { console.log('El personaje murió joven durante la prueba; se empieza otra vida.'); await page.evaluate(() => MV.UI.startGame(MV.newGame({ seed: 7 }))); }
  const before = await page.evaluate(() => MV.UI.g.p.age);
  await page.reload();
  try { await page.waitForSelector('.idcard', { timeout: 5000 }); } catch (e) {
    console.error('Tras recargar no hay partida. Pantalla:', await page.evaluate(() => document.getElementById('app').innerText.slice(0, 300)));
    throw e;
  }
  const after = await page.evaluate(() => MV.UI.g.p.age);
  if (before !== after) errors.push(`La partida no se restauró al recargar (${before} → ${after})`);
  // Darle hijos y morir para probar la herencia
  await page.evaluate(() => { const g = MV.UI.g; const k = MV.newNPC(g, { age: 3, last: g.p.last, money: 0 }); MV.addRel(g, k, 'hijo', 80); MV.sys.legacy.die(g, 'una prueba automatizada'); MV.UI.save(); MV.UI.showDeath(); });
  await page.waitForSelector('.tomb');
  if ((await page.$$('#death-charts svg.viz')).length !== 2) errors.push('La pantalla de la muerte no muestra los gráficos de la vida');
  // Interfaz A — muerte
  {
    const d = await page.evaluate(() => {
      const kids = [...document.querySelector('.death').children];
      const at = (sel) => kids.findIndex((k) => k.matches(sel) || !!k.querySelector(sel));
      const tomb = at('.tomb'), av = document.querySelector('.tomb .avatar svg');
      return { grass: !!kids[tomb + 1] && kids[tomb + 1].classList.contains('grass'), cause: !!document.querySelector('.death .cause .hl-pink'),
        filter: av ? getComputedStyle(av).filter : 'sin avatar', order: [at('.verdict'), at('#death-charts'), at('button.row')],
        go: (document.querySelector('.death button.row .go') || {}).textContent, dates: (document.querySelector('.tomb .dates') || {}).textContent };
    });
    if (!d.grass) errors.push('La lápida no tiene pasto');
    if (!d.cause) errors.push('La causa de muerte no lleva resaltador');
    if (d.filter !== 'none') errors.push('El avatar de la lápida sigue en gris: ' + d.filter);
    if (!(d.order[0] >= 0 && d.order[0] < d.order[1] && d.order[1] < d.order[2])) errors.push('Orden de la pantalla de muerte: ' + d.order.join(','));
    if (d.go !== 'Continuar') errors.push('Los herederos no muestran la píldora Continuar');
    if (!/ · \d+ años?$/.test(d.dates || '')) errors.push('Fechas de la lápida: ' + d.dates);
    if (await page.evaluate(() => !!document.getElementById('death-charts').parentElement.closest('.box'))) errors.push('Los gráficos de la muerte quedan en una caja dentro de otra');
    const causeDot = await page.evaluate(() => { const g = MV.UI.g, c = g.summary.cause; g.summary.cause = 'Te atragantaste con una aceituna en una boda.'; MV.UI.showDeath(); const t = document.querySelector('.death .cause').textContent; g.summary.cause = c; MV.UI.showDeath(); return t; });
    if (/\.\.$/.test(causeDot)) errors.push('La causa termina con doble punto: ' + causeDot);
  }
  await shot('muerte');
  await page.click('#copy-summary');
  await page.waitForTimeout(1900);
  const copied = await page.evaluate(() => { const ta = document.getElementById('summary-text'); return ta ? ta.value : (document.getElementById('toasts').textContent || ''); });
  if (!/Copiado|Mil Vidas/.test(copied)) errors.push('Copiar resumen no copió ni mostró el texto: ' + copied.slice(0, 80));
  await page.evaluate(() => MV.UI.closeSheets());
  // Partidas guardadas desde la pantalla de la muerte
  await page.evaluate(() => { MV.saveSlot(1, JSON.parse(JSON.stringify(MV.UI.g))); MV.UI.showDeath(); });
  await page.waitForSelector('.tomb');
  if (!(await tryClick('#death-slots'))) errors.push('La pantalla de la muerte no ofrece las partidas guardadas');
  else { if (!(await page.$('#slot-load-1'))) errors.push('Desde la muerte no se ven las ranuras'); await page.evaluate(() => MV.UI.closeSheets()); }
  await page.click('.death button.row >> nth=0');
  await page.waitForSelector('.idcard');
  const gen = await page.evaluate(() => MV.UI.g.generation);
  if (gen !== 2) errors.push('Continuar como heredero no creó la generación 2');
  for (let y = 0; y < 5; y++) { await tryClick('.ageup'); await resolve(); }
  // Menú y pantallas secundarias
  await page.click('.idcard button[aria-label="Menú"]');
  await page.click('text=Logros'); await page.waitForTimeout(100); await page.evaluate(() => MV.UI.popSheet());
  await page.click('text=Cementerio'); await page.waitForTimeout(100); await page.evaluate(() => MV.UI.popSheet());
  await page.click('text=Árbol de la dinastía'); await page.waitForTimeout(100);
  await shot('arbol');
  // Portada: cargar una partida guardada sin crear un personaje
  await page.evaluate(() => { const g = MV.UI.g; g.queue = []; MV.saveSlot(0, g); MV.UI.closeAll(); MV.UI.showCover(); });
  if (!(await tryClick('#cover-slots'))) errors.push('La portada no ofrece las partidas guardadas');
  else {
    await page.click('#slot-load-0');
    await page.click('#layer .card .btn.danger');
    try { await page.waitForSelector('.idcard', { timeout: 3000 }); } catch (e) { errors.push('Cargar una ranura desde la portada no abrió la partida'); }
  }
  await appBlock(browser, errors, SHOTS);
  await browser.close();
  if (errors.length) { console.error('Errores en la interfaz:\n' + errors.join('\n')); process.exit(1); }
  console.log('Interfaz OK');
})().catch(async (e) => {
  console.error(e.message.split('\n').slice(0, 3).join(' | '));
  if (global.__page) {
    try {
      console.error('Pantalla:', (await global.__page.evaluate(() => document.getElementById('app').innerText.slice(0, 200))).replace(/\n/g, ' | '));
      console.error('Errores:', global.__errors.join(' || ') || 'ninguno');
    } catch (err) { /* página cerrada */ }
  }
  process.exit(1);
});

/** App instalable: se sirve por HTTP en localhost, como publicada. */
async function appBlock(browser, errors, SHOTS) {
  const ROOT = path.join(__dirname, '..');
  const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]);
    if (p.endsWith('/')) p += 'index.html';
    const file = path.join(ROOT, p);
    if (!file.startsWith(ROOT) || !fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(fs.readFileSync(file));
  });
  await new Promise((ok) => server.listen(0, 'localhost', ok));
  const url = `http://localhost:${server.address().port}/`;
  const context = await browser.newContext({ viewport: { width: 360, height: 640 }, hasTouch: true });
  const page = await context.newPage();
  global.__page = page;
  let offline = false;
  page.on('console', (m) => { if (m.type() === 'error' && !offline) errors.push('App: ' + m.text()); });
  page.on('pageerror', (e) => errors.push('App, excepción: ' + e.message));
  const shot = async (n) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'app-' + n + '.png') }); };
  const sheets = () => page.$$eval('#layer .sheet', (e) => e.length);
  const back = async () => { await page.goBack(); await page.waitForTimeout(80); };
  const where = () => page.evaluate(() => ({ url: location.href, mine: !!(history.state && history.state.mv) })).catch(() => ({ url: 'fuera' }));

  await page.goto(url);
  await page.waitForSelector('#content-notice');
  await page.waitForTimeout(60);
  await back();
  if (!(await page.$('#content-notice'))) errors.push('"Atrás" cerró el aviso de contenido');
  await page.click('#content-notice .btn');
  await page.waitForTimeout(120); // el historial vuelve a su sitio
  await page.reload();
  if (await page.$('#content-notice')) errors.push('El aviso de contenido vuelve a salir');
  await page.evaluate(() => { const g = MV.newGame({ seed: 7 }); g.p.age = 25; g.p.money = 1e7; g.queue = []; MV.UI.startGame(g); });

  // Letra "Muy grande" a 360×640: nada se sale a lo ancho
  await page.evaluate(() => { MV.global().settings.font = 'muy_grande'; MV.saveGlobal(); MV.UI.applyTheme(); MV.UI.renderGame(); });
  const wide = () => page.evaluate(() => {
    const out = [...document.querySelectorAll('.topbar *, .nav, .nav *, .dock *, .diary, .sheet *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1 || r.left < -1); }).map((e) => e.className || e.tagName);
    const cut = [...document.querySelectorAll('.nav-btn')].filter((b) => b.scrollWidth > b.clientWidth + 1).map((b) => b.textContent);
    return out.slice(0, 4).concat(cut).join(' | ');
  });
  let bad = await wide();
  if (bad) errors.push('Con letra muy grande se sale a lo ancho: ' + bad);
  await shot('muy-grande');
  for (const fn of ['showActivities', 'showAssets', 'showWork', 'showRelations', 'showSettings', 'showProfile']) {
    await page.evaluate((fn) => { MV.UI.closeAll(); MV.UI[fn](); }, fn);
    bad = await wide();
    if (bad) errors.push(`${fn} con letra muy grande se sale a lo ancho: ${bad}`);
  }
  await page.evaluate(() => { MV.UI.closeAll(); delete MV.global().settings.font; MV.saveGlobal(); MV.UI.applyTheme(); MV.UI.renderGame(); });
  await page.waitForTimeout(80);

  // ⏩: área táctil suficiente y sin pisar nada
  const boxes = await page.evaluate(() => [...document.querySelectorAll('.ageup5, .ageup, .stats, .nav-btn')].map((e) => { const r = e.getBoundingClientRect(); return { c: e.className, l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; }));
  const a5 = boxes.find((b) => b.c === 'ageup5');
  if (a5.w < 44 || a5.h < 44) errors.push(`⏩ mide ${a5.w}×${a5.h}`);
  for (const b of boxes) if (b !== a5 && a5.l < b.r && a5.r > b.l && a5.t < b.b && a5.b > b.t) errors.push('⏩ pisa ' + b.c);

  // Los demás controles: 44×44 como mínimo
  const small = () => page.evaluate(() => [...document.querySelectorAll('button, summary, select, a[href], input:not([type=file])')].map((e) => [e, e.getBoundingClientRect()])
    .filter(([, r]) => r.width && (r.width < 43.5 || r.height < 43.5)).map(([e, r]) => `${e.id || e.className || e.tagName} ${Math.round(r.width)}×${Math.round(r.height)}`).slice(0, 5).join(', '));
  const screens = {
    principal: () => { MV.UI.diaryYears = 1; MV.UI.g.log.push({ age: 26, year: 2000, items: [] }); MV.UI.renderGame(); },
    concesionaria: () => MV.UI.showDealer(),
    ficha: () => MV.UI.showProfile(),
    ajustes: () => MV.UI.showSettings(),
    tatuaje: () => { MV.UI.runAction(MV.ACTS.find((a) => a.id === 'tatuaje')); [...document.querySelectorAll('#layer button')].find((b) => /Empezar a dibujar/.test(b.textContent)).click(); },
    laser: () => { MV.UI.g.p.tattoos = [{ id: 't1', place: 'brazo', artist: 'estudio', age: 20, score: 50, seed: 1, design: { strokes: [], texts: [] } }]; MV.UI.showProfile(); }
  };
  for (const [name, fn] of Object.entries(screens)) {
    await page.evaluate(() => MV.UI.closeAll());
    await page.evaluate(fn);
    const s = await small();
    if (s) errors.push(`Controles de menos de 44 px en ${name}: ${s}`);
  }
  await page.evaluate(() => { MV.UI.closeAll(); MV.UI.g.p.tattoos = []; MV.UI.diaryYears = 25; MV.UI.renderGame(); });
  await page.waitForTimeout(80);

  // Botón "atrás"
  await page.click('.nav-btn:has-text("Actividades")');
  await page.click('.sheet .cat >> nth=0');
  await page.waitForTimeout(60);
  if (await sheets() !== 2) errors.push('La categoría no abrió una segunda hoja');
  await back();
  if (await sheets() !== 1) errors.push('"Atrás" no cerró solo la hoja de arriba: ' + await sheets());
  await back();
  let w = await where();
  if (w.url !== url || await sheets() !== 0 || w.mine) errors.push('"Atrás" no cerró la última hoja sin salir: ' + JSON.stringify(w));
  // Cerrar una hoja no mueve el diario a donde estaba antes de abrirla
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.evaluate(() => MV.UI.showActivities());
  await page.waitForTimeout(80);
  await page.evaluate(() => { for (let i = 0; i < 20; i++) MV.log(MV.UI.g, 'Algo pasó mientras la hoja estaba abierta.', '📌'); MV.UI.refreshGame(); window.scrollTo(0, document.body.scrollHeight); });
  const y0 = await page.evaluate(() => scrollY);
  await page.click('.sheet [aria-label="Cerrar"]');
  await page.waitForTimeout(150);
  const y1 = await page.evaluate(() => scrollY);
  if (!y0 || Math.abs(y1 - y0) > 2) errors.push(`Cerrar una hoja movió el diario (${y0} → ${y1})`);
  // Cerrar con la X consume la entrada del historial
  await page.click('.nav-btn:has-text("Bienes")');
  await page.waitForTimeout(60);
  if (!(await where()).mine) errors.push('Abrir una hoja no apiló una entrada');
  await page.click('.sheet [aria-label="Cerrar"]');
  await page.waitForTimeout(120);
  if ((await where()).mine) errors.push('Cerrar con la X dejó una entrada muerta');
  // Una tarjeta de evento no se cierra
  await page.evaluate(() => { MV.UI.g.p.job = { id: 'actor', level: 1, salary: 100000, perf: 60, years: 1, lvlYears: 1, type: 'fame', start: 25 }; MV.EV.push(MV.UI.g, 'auditoria', {}, true); MV.UI.flushQueue(); });
  await page.waitForSelector('#layer .card .choice');
  await page.waitForTimeout(60);
  await back();
  await back();
  if (!(await page.$('#layer .card .choice')) || (await where()).url !== url) errors.push('"Atrás" tocó una tarjeta de evento');
  await page.evaluate(() => { MV.UI.g.queue = []; MV.UI.g.p.job = null; MV.UI.closeAll(); });
  await page.waitForTimeout(120);
  // Una confirmación sobre una hoja: se cierra la confirmación y la hoja queda
  await page.evaluate(() => { MV.UI.showMenu(); MV.UI.confirm('¿Probar?', () => {}); });
  await page.waitForTimeout(60);
  await back();
  if (await page.$('#layer .card') || await sheets() !== 1) errors.push('"Atrás" no cerró la confirmación dejando la hoja');
  await page.evaluate(() => MV.UI.closeAll());
  await page.waitForTimeout(120);

  // Ajustes: "Acerca de" y la política
  await page.evaluate(() => MV.UI.showSettings());
  const about = await page.$eval('#about', (e) => e.textContent).catch(() => '');
  if (!/Versión \d+\.\d+/.test(about) || !/privacidad/i.test(about)) errors.push('Ajustes no muestra "Acerca de": ' + about);
  await page.click('#set-privacy');
  await page.waitForSelector('.legal');
  await shot('privacidad');
  await page.click('#volver');
  await page.waitForSelector('.idcard', { timeout: 3000 }).catch(() => errors.push('Desde la privacidad no se vuelve al juego'));

  // Entrando directo a la política, "Volver al juego" va al juego y no a la página anterior
  await page.goto(url + 'manifest.webmanifest');
  await page.goto(url + 'privacidad.html');
  await page.click('#volver');
  await page.waitForSelector('.idcard', { timeout: 3000 }).catch(() => errors.push('"Volver al juego" no lleva al juego si no se llegó desde él: ' + page.url()));
  if (!(await page.$('.idcard'))) await page.goto(url);

  // La barra del sistema sigue al tema elegido
  const bar = await page.evaluate(() => { MV.global().settings.theme = 'dark'; MV.UI.applyTheme(); const v = [...document.querySelectorAll('meta[name="theme-color"]')].map((m) => m.content); delete MV.global().settings.theme; MV.UI.applyTheme(); return v.join(); });
  if (bar !== '#1e2a26,#1e2a26') errors.push('theme-color no sigue el tema oscuro: ' + bar);

  // Importar pregunta antes de reemplazar
  await page.evaluate(() => { MV.UI.closeAll(); MV.UI.showMenu(); });
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('#layer button.row:has-text("Importar partida")')]);
  const other = await page.evaluate(() => { const g = JSON.parse(MV.exportData(MV.UI.g)); g.game.p.first = 'Importada'; return JSON.stringify(g); });
  await chooser.setFiles({ name: 'p.json', mimeType: 'application/json', buffer: Buffer.from(other) });
  await page.waitForSelector('#layer .card .btn.danger');
  if (await page.evaluate(() => MV.UI.g.p.first) === 'Importada') errors.push('Importar reemplazó sin preguntar');
  await page.click('#layer .card .btn.danger');
  if (await page.evaluate(() => MV.UI.g.p.first) !== 'Importada') errors.push('Importar no aplicó el archivo');

  // Guardado que falla: un solo aviso, y la ranura no dice "Guardada"
  await page.evaluate(() => {
    MV.UI.closeAll(); document.getElementById('toasts').textContent = '';
    window.__set = Storage.prototype.setItem;
    Storage.prototype.setItem = () => { throw new Error('QuotaExceededError'); };
    MV.UI.save(); MV.UI.save(); MV.UI.showSlots();
  });
  const warns = await page.$$eval('.toast', (els) => els.map((e) => e.textContent));
  if (warns.filter((t) => /No se pudo guardar en este dispositivo/.test(t)).length !== 1) errors.push('El guardado fallido no avisa una vez: ' + warns.join(' | '));
  // Dos logros seguidos no sacan el aviso
  await page.evaluate(() => { MV.UI.toast('🏆', 'Logro', 'uno'); MV.UI.toast('🏆', 'Logro', 'dos'); });
  const after = await page.$$eval('.toast', (els) => els.map((e) => e.textContent));
  if (!after.some((t) => /No se pudo guardar en este dispositivo/.test(t)) || after.length > 2 || !after.some((t) => /dos/.test(t))) errors.push('Otros avisos sacan el de guardado: ' + after.join(' | '));
  // Salir a la política perdería lo que está solo en memoria: se pregunta
  await page.evaluate(() => { document.getElementById('toasts').textContent = ''; MV.UI.closeAll(); MV.UI.showSettings(); });
  await page.click('#set-privacy');
  await page.waitForTimeout(250);
  if (!(await page.$('#layer .card .btn.danger')) || (await page.$('.legal'))) errors.push('La política se abre sin avisar que se pierde lo no guardado');
  else await page.click('#layer .card .btn:not(.danger)');
  if (await page.$('.legal')) await page.goBack();
  await page.evaluate(() => { MV.UI.closeAll(); document.getElementById('toasts').textContent = ''; MV.UI.showSlots(); });
  await page.click('#slot-save-0');
  const slotToast = await page.$eval('#toasts', (e) => e.textContent);
  if (/Guardada/.test(slotToast) || !/No se pudo guardar/.test(slotToast)) errors.push('La ranura dice que guardó: ' + slotToast);
  await page.evaluate(() => { Storage.prototype.setItem = window.__set; MV.deleteSlot(0); MV.UI.closeAll(); MV.UI.save(); });

  // Sin conexión: con el service worker instalado, se recarga y sigue ahí
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.evaluate(() => MV.deleteGame());
  await page.waitForTimeout(150); // que termine el history.back() del cierre antes de recargar
  offline = true;
  await context.setOffline(true);
  server.closeAllConnections();
  await new Promise((ok) => server.close(ok));
  await page.reload();
  await page.waitForSelector('.title-mark', { timeout: 5000 }).catch(() => errors.push('Sin conexión no aparece la portada'));
  // Una letra de cada subconjunto (latín y extendido), en las dos familias: cuatro archivos desde la copia.
  const font = await page.evaluate(() => Promise.all(["800 20px 'Shantell Sans'", "700 20px 'Atkinson Hyperlegible'"].map((f) => document.fonts.load(f, 'ał')))
    .then((r) => r.every((faces) => faces.length === 2 && faces.every((x) => x.status === 'loaded'))).catch(() => false));
  if (!font) errors.push('Sin conexión no cargan las fuentes propias');
  await shot('sin-conexion');
  await context.close();
}
