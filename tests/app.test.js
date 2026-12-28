/* App instalable y preparación para la tienda: manifiesto, service worker, privacidad, fuentes y guardado. */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { load, scriptList, ROOT } = require('./load');

const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const exists = (f) => fs.existsSync(path.join(ROOT, f));

function pngSize(f) {
  const b = fs.readFileSync(path.join(ROOT, f));
  assert.strictEqual(b.toString('ascii', 1, 4), 'PNG', f);
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
}

test('stageName dice "Adulto" o "Adulta", nunca "Adultoa"', () => {
  const MV = load();
  assert.strictEqual(MV.stageName(30, 'f'), 'Adulta');
  assert.strictEqual(MV.stageName(30, 'm'), 'Adulto');
});

test('el manifiesto describe una app instalable y sus iconos existen con su tamaño', () => {
  const m = JSON.parse(read('manifest.webmanifest'));
  assert.strictEqual(m.name, 'Mil Vidas');
  assert.strictEqual(m.lang, 'es');
  assert.strictEqual(m.start_url, './');
  assert.strictEqual(m.scope, './');
  assert.strictEqual(m.display, 'standalone');
  assert.strictEqual(m.orientation, 'portrait');
  assert.strictEqual(m.theme_color, '#fffdf7');
  assert.strictEqual(m.background_color, '#fffdf7');
  assert.deepStrictEqual(m.categories, ['games', 'entertainment']);
  const want = m.icons.map((i) => `${i.sizes} ${i.purpose || 'any'}`).sort();
  assert.deepStrictEqual(want, ['192x192 any', '512x512 any', '512x512 maskable']);
  for (const i of m.icons) assert.deepStrictEqual(pngSize(i.src), i.sizes.split('x').map(Number), i.src);
  const touch = read('index.html').match(/<link rel="apple-touch-icon" href="([^"]+)"/)[1];
  assert.deepStrictEqual(pngSize(touch), [180, 180]);
  assert.ok(exists('icons/icono.svg'));
  assert.match(read('index.html'), /<link rel="manifest" href="manifest.webmanifest">/);
});

function swContext() {
  const handlers = {};
  const ctx = { URL, self: { addEventListener: (k, f) => { handlers[k] = f; }, location: { origin: 'https://x.test' } } };
  vm.createContext(ctx);
  vm.runInContext(read('sw.js') + '\n;this.FILES = FILES;', ctx);
  return { files: [...ctx.FILES], handlers };
}

test('sw.js precachea justo lo que la página carga, más fuentes, iconos, manifiesto y la privacidad', () => {
  const { files, handlers } = swContext();
  const html = read('index.html');
  const css = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].map((m) => m[1]);
  const fonts = fs.readdirSync(path.join(ROOT, 'fonts')).filter((f) => f.endsWith('.woff2')).map((f) => 'fonts/' + f);
  const icons = JSON.parse(read('manifest.webmanifest')).icons.map((i) => i.src).concat(html.match(/<link rel="apple-touch-icon" href="([^"]+)"/)[1], 'icons/icono.svg');
  const want = ['./', 'index.html', 'privacidad.html', 'manifest.webmanifest'].concat(css, scriptList(), fonts, icons);
  assert.deepStrictEqual(files.slice().sort(), want.slice().sort());
  for (const f of files) assert.ok(exists(f), 'falta ' + f);
  assert.deepStrictEqual(Object.keys(handlers).sort(), ['activate', 'fetch', 'install']);
});

test('sw.js no toca peticiones de otro origen ni las que no son GET', () => {
  const { handlers } = swContext();
  for (const req of [{ method: 'POST', url: 'https://x.test/a' }, { method: 'GET', url: 'https://otro.test/a' }]) {
    handlers.fetch({ request: req, respondWith: () => assert.fail('no debía responder ' + req.url) });
  }
});

test('index.html y la hoja de estilos no piden nada a otros dominios', () => {
  for (const f of ['index.html', 'css/styles.css', 'privacidad.html']) {
    const txt = read(f).replace(/data:image\/svg\+xml[^"]*/g, '');
    assert.doesNotMatch(txt, /(href|src)="(https?:)?\/\//, f);
    assert.doesNotMatch(txt, /url\(\s*['"]?(https?:)?\/\//, f);
    assert.doesNotMatch(txt, /@import|fonts\.(googleapis|gstatic)/, f);
  }
});

test('las fuentes van en el repositorio, con su licencia', () => {
  const css = read('css/styles.css');
  const faces = [...css.matchAll(/@font-face\s*{([^}]*)}/g)].map((m) => m[1]);
  const got = faces.map((f) => `${f.match(/font-family:\s*'([^']+)'/)[1]} ${f.match(/font-weight:\s*(\d+)/)[1]}`).sort();
  // Cada peso, dos veces: latín y latín extendido.
  const weights = ['Atkinson Hyperlegible 400', 'Atkinson Hyperlegible 700', 'Shantell Sans 400', 'Shantell Sans 500', 'Shantell Sans 700', 'Shantell Sans 800'];
  assert.deepStrictEqual(got, weights.concat(weights).sort());
  for (const f of faces) assert.match(f, /unicode-range:\s*U\+/);
  for (const f of faces) {
    assert.match(f, /font-display:\s*swap/);
    assert.ok(exists(path.join('css', f.match(/url\('([^']+)'\)/)[1])), f);
  }
  for (const n of ['LICENSE-shantell-sans.txt', 'LICENSE-atkinson-hyperlegible.txt']) assert.match(read('fonts/' + n), /Open Font License/i);
});

test('las letras polacas y turcas están en los dos tipos de letra', () => {
  const faces = [...read('css/styles.css').matchAll(/@font-face\s*{([^}]*)}/g)].map((m) => m[1]);
  for (const fam of ['Shantell Sans', 'Atkinson Hyperlegible']) {
    const ranges = faces.filter((f) => f.includes(`'${fam}'`)).flatMap((f) => ((f.match(/unicode-range:\s*([^;]+);/) || [])[1] || '').split(',')
      .filter((r) => r.trim()).map((r) => r.trim().slice(2).split('-').map((x) => parseInt(x, 16))));
    for (const ch of 'ñáÉłŁśńźżąęşŞğı') {
      const n = ch.codePointAt(0);
      assert.ok(ranges.some(([a, b]) => n >= a && n <= (b || a)), `${fam} no cubre ${ch}`);
    }
  }
});

test('theme-color sigue el modo del sistema', () => {
  const html = read('index.html');
  assert.match(html, /<meta name="theme-color" content="#fffdf7" media="\(prefers-color-scheme: light\)">/);
  assert.match(html, /<meta name="theme-color" content="#1e2a26" media="\(prefers-color-scheme: dark\)">/);
});

test('privacidad.html dice dónde queda la partida y no nombra a nadie', () => {
  const t = read('privacidad.html');
  assert.match(t, /<html lang="es">/);
  assert.match(t, /css\/styles\.css/);
  for (const re of [/solo en este dispositivo/, /no tiene cuentas/, /anuncios/, /compras/, /analíticas/, /ficha del juego en la tienda/]) assert.match(t, re);
  assert.doesNotMatch(t, /[\w.+-]+@[\w-]+\.\w+/);
  assert.match(t, /Desinstalar puede no bastar/);
  assert.doesNotMatch(t, /desinstalar la app elimina/i);
});

test('la versión del juego coincide con package.json', () => {
  assert.strictEqual(load().GAME_VERSION, require('../package.json').version);
});

/** localStorage de mentira que puede llenarse. */
function fakeStorage() {
  const data = {};
  return {
    data, full: false,
    getItem(k) { return k in data ? data[k] : null; },
    setItem(k, v) { if (this.full) throw new Error('QuotaExceededError'); data[k] = String(v); },
    removeItem(k) { delete data[k]; }
  };
}

test('si no se puede guardar, se avisa y manda la copia en memoria', () => {
  const MV = load({ seed: 3 });
  const ls = fakeStorage();
  MV.store.backend = () => ls;
  let fails = 0;
  MV.onSaveFail = () => { fails++; };
  const g = MV.newGame({ seed: 3 });
  g.p.age = 20;
  assert.strictEqual(MV.saveGame(g), true);
  assert.strictEqual(MV.store.unsaved(), false);
  ls.full = true;
  g.p.age = 50;
  assert.strictEqual(MV.saveGame(g), false);
  assert.strictEqual(MV.store.unsaved(), true);
  assert.strictEqual(MV.loadGame().p.age, 50, 'no debe volver a la copia vieja del disco');
  assert.strictEqual(MV.saveSlot(0, g), false);
  assert.strictEqual(MV.saveGlobal(), false);
  assert.ok(fails >= 1);
  ls.full = false;
  g.p.age = 51;
  assert.strictEqual(MV.saveGame(g), true);
  assert.strictEqual(JSON.parse(ls.data['milvidas.partida']).p.age, 51);
  assert.strictEqual(MV.loadGame().p.age, 51);
});
