import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { handle } from '../src/api.js';
import { app, family, PERSON } from './helpers.js';

const MIN = 60_000;
const DAY = 86_400_000;
const read = (f) => readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8');
const seen = async (admin) => (await admin('GET', '/api/monitor')).body;

test('el control lo ve solo quien administra', async () => {
  const f = await family();
  await f.parent('POST', '/api/users', { ...PERSON, role: 'parent', name: 'Otra', code: '700400' });
  const other = f.client();
  await other('POST', '/api/login', { code: '700400' });
  assert.equal((await f.parent('GET', '/api/monitor')).status, 200);
  for (const call of [other, f.kids[0].call]) {
    assert.equal((await call('GET', '/api/monitor')).status, 403);
    assert.equal((await call('POST', '/api/issues/abc123')).status, 403);
  }
  assert.equal((await f.client()('GET', '/api/monitor')).status, 401);
});

test('suma el uso de la familia sin contar a quien administra', async () => {
  const f = await family();
  const visit = async (call, minutes) => {
    await call('GET', '/api/state');
    for (let m = 0; m < minutes; m += 4) {
      f.clock.now += 4 * MIN;
      await call('GET', '/api/state');
    }
  };
  await visit(f.kids[0].call, 20);
  f.clock.now += 8 * DAY;
  await visit(f.kids[0].call, 12);
  await visit(f.kids[1].call, 8);
  await visit(f.parent, 40);
  const m = await seen(f.parent);
  assert.deepEqual([m.family, m.week.active, m.week.minutes], [2, 2, 20]);
  assert.deepEqual([m.before.active, m.before.minutes], [1, 20]);
  assert.equal(m.days.length, 7);
  assert.deepEqual(m.people.map((p) => p.minutes[6]), [40, 12, 8]);
});

test('una visita de la noche cuenta en el día de Argentina', async () => {
  const f = await family();
  f.clock.now = Date.parse('2027-01-21T01:30:00Z');
  await f.kids[0].call('GET', '/api/state');
  const m = await seen(f.parent);
  assert.equal(m.days[6], '2027-01-20');
  assert.equal(m.people[1].minutes[6], 1);
});

test('guarda cuánto tarda en abrir y en qué pantalla', async () => {
  const f = await family();
  for (const ms of [900, 1500, 4000, null, 'x', -5]) await f.kids[0].call('POST', '/api/opened', { ms, device: 'Android, Brave', screen: '277×471, agrandada 130%' });
  const m = await seen(f.parent);
  assert.deepEqual(m.speed, { ms: 1500, opens: 3 });
  assert.deepEqual([m.people[1].device, m.people[1].screen], ['Android, Brave', '277×471, agrandada 130%']);
  assert.equal((await f.client()('POST', '/api/opened', { ms: 5 })).status, 401);
});

test('los errores repetidos se juntan, se resuelven y vuelven si pasan de nuevo', async () => {
  const f = await family();
  const report = () => f.kids[0].call('POST', '/api/report', { text: 'TypeError: x', place: 'app.js:1:2', device: 'iPhone, Safari' });
  await report();
  await report();
  let [x, ...rest] = (await seen(f.parent)).issues;
  assert.equal(rest.length, 0);
  assert.deepEqual([x.n, x.user, x.side, x.device], [2, f.kids[0].id, 'pantalla', 'iPhone, Safari']);
  assert.equal((await f.parent('POST', `/api/issues/${x.id}`)).status, 200);
  assert.equal((await f.parent('POST', `/api/issues/${x.id}`)).status, 404);
  assert.equal((await seen(f.parent)).issues.length, 0);
  await report();
  assert.equal((await seen(f.parent)).issues[0].n, 1);
});

test('quien no entró no puede llenar la lista de errores ni inflar la cuenta', async () => {
  const f = await family();
  const guest = f.client();
  for (let i = 0; i < 80; i++) await guest('POST', '/api/report', { text: `error ${i}`, place: '' });
  for (let i = 0; i < 5; i++) await guest('POST', '/api/report', { text: 'error 1', place: '' });
  const count = () => f.DB.prepare('SELECT COUNT(*) AS rows, MAX(n) AS n FROM issues').first();
  assert.deepEqual({ ...(await count()) }, { rows: 60, n: 1 });
  await f.kids[0].call('POST', '/api/report', { text: 'uno de verdad', place: 'app.js:9:9' });
  assert.equal((await count()).rows, 61);
  for (const text of [null, 5, '', '   ', { a: 1 }]) assert.equal((await guest('POST', '/api/report', { text })).status, 200);
  assert.equal((await count()).rows, 61);
  await f.kids[0].call('POST', '/api/report', { text: 'y'.repeat(5000), place: 'z'.repeat(5000), device: 'w'.repeat(5000) });
  const long = await f.DB.prepare("SELECT * FROM issues WHERE text LIKE 'yy%'").first();
  assert.deepEqual([long.text.length, long.place.length, long.device.length], [200, 80, 60]);
});

test('una falla del servidor queda anotada, sin el id de nadie', async () => {
  const a = app();
  const parent = a.client();
  await parent('POST', '/api/setup', { setup: 'codigo-de-prueba', name: 'Adulto', code: '700100', adult: true });
  const broken = { ...a.DB, prepare: (sql) => { if (/UPDATE tasks/.test(sql)) throw new Error('se cayó la base'); return a.DB.prepare(sql); } };
  const login = await handle(new Request('https://app.test/api/login', { method: 'POST', headers: { 'x-jf': '1' }, body: '{"code":"700100"}' }), { DB: a.DB }, a.clock.now);
  const cookie = login.headers.get('set-cookie').split(';')[0];
  await assert.rejects(handle(new Request('https://app.test/api/tasks/abc123', { method: 'DELETE', headers: { cookie, 'x-jf': '1' }, body: '{}' }), { DB: broken }, a.clock.now), /se cayó/);
  const [x] = (await seen(parent)).issues;
  assert.deepEqual([x.side, x.text, x.place], ['servidor', 'se cayó la base', 'DELETE /api/tasks']);
});

test('los datos viejos se borran solos', async () => {
  const f = await family();
  await f.kids[0].call('POST', '/api/opened', { ms: 100 });
  await f.kids[0].call('POST', '/api/report', { text: 'viejo' });
  f.clock.now += 91 * DAY;
  await f.kids[0].call('POST', '/api/opened', { ms: 100 });
  await f.kids[0].call('POST', '/api/report', { text: 'nuevo' });
  assert.equal((await f.DB.prepare('SELECT COUNT(*) AS n FROM opens').first()).n, 1);
  assert.deepEqual((await seen(f.parent)).issues.map((x) => x.text), ['nuevo']);
});

function browser({ ua = 'Mozilla/5.0 (Linux; Android 10; K) Chrome/143.0 Mobile Safari/537.36', brave, width = 360, height = 612, hash = '' } = {}) {
  const on = {};
  const sent = [];
  const world = {
    navigator: { userAgent: ua, onLine: true, brave }, location: { origin: 'https://app.test', hash }, screen: { width: 360, height: 780 },
    innerWidth: width, innerHeight: height, document: { getElementById: () => null }, setTimeout: () => {}, addEventListener: (t, f) => (on[t] = f),
    fetch: (url, o) => (sent.push(JSON.parse(o.body)), Promise.resolve()),
  };
  world.window = world;
  runInNewContext(read('report.js'), world);
  return { on, sent, jf: world.jf };
}

test('el navegador avisa solo los errores de la app', () => {
  const b = browser();
  b.on.error({ message: 'de una extensión', filename: 'chrome-extension://abc/x.js' });
  b.on.error({ message: 'Script error.', filename: '' });
  b.on.error({ target: { href: 'https://fonts.googleapis.com/css2' } });
  b.on.unhandledrejection({ reason: { status: 0, message: 'Sin conexión', stack: 'https://app.test/app.js:1:1' } });
  b.on.unhandledrejection({ reason: { message: 'ajeno', stack: 'at x (chrome-extension://abc/x.js:1:1)' } });
  assert.equal(b.sent.length, 0);
  for (let i = 0; i < 3; i++) b.on.error({ message: 'TypeError: x', filename: 'https://app.test/app.js', lineno: 3, colno: 4 });
  b.on.error({ target: { src: 'https://app.test/app.js' } });
  b.on.unhandledrejection({ reason: { message: 'roto', stack: 'Error: roto\n at f (https://app.test/lesson.js:7:8)' } });
  assert.deepEqual(b.sent.map((x) => [x.text, x.place]), [['TypeError: x', 'app.js:3:4'], ['No cargó app.js', 'apertura'], ['roto', 'lesson.js:7:8']]);
  for (let i = 0; i < 50; i++) b.jf.report(`e${i}`, '');
  assert.equal(b.sent.length, 8);
});

test('la clave de un link viejo no viaja en el aviso', () => {
  const b = browser({ hash: '#clave=70010099' });
  b.jf.report('No se pudo abrir https://app.test/#clave=70010099', '');
  assert.doesNotMatch(JSON.stringify(b.sent), /70010099/);
});

test('describe el celular y si tiene la letra agrandada', () => {
  assert.deepEqual([browser().jf.device(), browser().jf.screen()], ['Android, Chrome', '360×612']);
  const big = browser({ brave: {}, width: 277, height: 471 });
  assert.deepEqual([big.jf.device(), big.jf.screen()], ['Android, Brave', '277×471, agrandada 130%']);
  assert.equal(browser({ ua: 'Mozilla/5.0 (Linux; Android 12) HuaweiBrowser/15.0 Chrome/114 Mobile Safari/537.36' }).jf.device(), 'Android, Huawei Browser');
  assert.equal(browser({ ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Version/18.0 Mobile Safari/604.1' }).jf.device(), 'iPhone, Safari');
});

test('las reglas del celular acostado no se activan parado con la letra grande', () => {
  for (const m of read('styles.css').matchAll(/@media[^{]*max-height:480px\)[^{]*/g)) assert.match(m[0], /orientation:landscape/);
});

test('el manifiesto y la página nombran íconos que existen', () => {
  const { icons } = JSON.parse(read('manifest.webmanifest'));
  const links = [...read('index.html').matchAll(/rel="(?:apple-touch-)?icon" href="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(links.length, 2);
  for (const f of [...icons.map((i) => i.src), ...links]) assert.ok(readFileSync(new URL(`../public${f}`, import.meta.url)).length > 500, f);
});
