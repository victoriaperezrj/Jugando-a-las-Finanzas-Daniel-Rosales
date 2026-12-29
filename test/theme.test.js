import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const read = (f) => readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8');
const css = read('styles.css');
const html = read('index.html');
const vars = (block) => Object.fromEntries([...block.matchAll(/(--[a-z]+):([^;}]+)/g)].map((m) => [m[1], m[2]]));
const light = vars(css.match(/:root\{color-scheme:light dark;[^}]+\}/)[0]);
const auto = vars(css.match(/@media \(prefers-color-scheme:dark\)\{:root:not\(\[data-tema=claro\]\)\{([^}]+)\}/)[1]);
const dark = vars(css.match(/:root\[data-tema=oscuro\]\{([^}]+)\}/)[1]);

const luminance = (hex) => {
  const h = hex.length === 4 ? [...hex.slice(1)].map((c) => c + c).join('') : hex.slice(1);
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

test('el oscuro automático y el elegido a mano son el mismo', () => {
  assert.deepEqual(auto, dark);
  for (const name of Object.keys(dark)) assert.ok(light[name], `${name} no tiene versión clara`);
});

test('los colores de texto se leen en los dos modos', () => {
  for (const [mode, v] of [['claro', light], ['oscuro', { ...light, ...dark }]]) {
    for (const back of ['--bg', '--zone']) for (const text of ['--ink', '--mut', '--link', '--up', '--dn']) assert.ok(contrast(v[text], v[back]) >= 4.5, `${mode}: ${text} sobre ${back} da ${contrast(v[text], v[back]).toFixed(2)}`);
    assert.ok(contrast(v['--ondn'], v['--dn']) >= 4.5, `${mode}: aviso de error`);
  }
});

test('el modo se decide antes de cargar los estilos', () => {
  const at = (t) => (assert.ok(html.includes(t), t), html.indexOf(t));
  assert.ok(at('name="color-scheme"') < at('<script src="theme.js"></script>'));
  assert.ok(at('<script src="theme.js"></script>') < at('rel="stylesheet"'));
});

function page(stored) {
  const on = {};
  const listen = (type, f) => (on[type] = f);
  const meta = { content: '' };
  const root = { dataset: {} };
  const box = { ...(stored === undefined ? {} : { tema: stored }) };
  const localStorage = { getItem: (k) => box[k] ?? null, setItem: (k, v) => (box[k] = v), removeItem: (k) => delete box[k] };
  const world = { document: { documentElement: root, querySelector: () => meta, querySelectorAll: () => [], addEventListener: listen }, addEventListener: listen };
  if (stored === 'bloqueado') Object.defineProperty(world, 'localStorage', { get: () => { throw new Error('SecurityError'); } });
  else world.localStorage = localStorage;
  runInNewContext(read('theme.js'), world);
  return { root, meta, box, pick: (value) => on.change({ target: { name: 'tema', value } }), on };
}

test('recuerda lo elegido, y automático vuelve a seguir al celular', () => {
  const p = page();
  assert.deepEqual([p.root.dataset.tema, p.meta.content], [undefined, 'light dark']);
  p.pick('oscuro');
  assert.deepEqual([p.root.dataset.tema, p.meta.content, p.box.tema], ['oscuro', 'dark', 'oscuro']);
  p.pick('claro');
  assert.deepEqual([p.root.dataset.tema, p.meta.content, p.box.tema], ['claro', 'light', 'claro']);
  p.pick('auto');
  assert.deepEqual([p.root.dataset.tema, p.meta.content, p.box.tema], [undefined, 'light dark', undefined]);
  assert.equal(page('oscuro').root.dataset.tema, 'oscuro');
});

test('un valor raro o el almacenamiento bloqueado no rompen la app', () => {
  assert.equal(page('violeta').root.dataset.tema, undefined);
  const p = page('bloqueado');
  assert.equal(p.root.dataset.tema, undefined);
  p.pick('oscuro');
  assert.equal(p.root.dataset.tema, 'oscuro');
});

test('no usa funciones que faltan en navegadores de hace unos años', () => {
  const files = readdirSync(new URL('../public/', import.meta.url)).filter((f) => f.endsWith('.js'));
  for (const f of files) assert.doesNotMatch(read(f), /structuredClone\(|\.at\(|\.findLast(Index)?\(|Object\.(hasOwn|groupBy)\(|\.to(Sorted|Reversed|Spliced)\(/, f);
});
