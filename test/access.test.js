import test from 'node:test';
import assert from 'node:assert/strict';
import { app, family, legacyDb, PARENT, PERSON } from './helpers.js';
import { cleanCode, isCode, isEasy, suggestCode } from '../public/code.js';

const DAY = 86_400_000;
const enter = (call, code, more, headers) => call('POST', '/api/login', { code, ...more }, headers);
const BAD = '999111';
const from = (ip) => ({ 'cf-connecting-ip': ip });

test('el adulto elige el número: de 6 a 8 cifras, puede ser una fecha y no se repite', async () => {
  const { client, parent, kids } = await family();
  const add = async (code) => (await parent('POST', '/api/users', { ...PERSON, code })).status;
  assert.equal(await add('12/05/2014'), 201);
  assert.equal((await enter(client(), '12052014')).status, 200);
  assert.equal(await add('130514'), 201);
  assert.equal(await add('12052014'), 409);
  assert.equal(await add(kids[0].code), 409);
  for (const bad of [undefined, null, '', '12345', '123456789', 'abcdef', 482913, { a: 1 }]) assert.equal(await add(bad), 400, String(bad));
  for (const easy of ['000000', '7777777', '123456', '12345678', '876543']) assert.equal(await add(easy), 400, easy);
  assert.equal((await parent('GET', '/api/state')).body.people.length, 5);
});

test('el número sugerido es válido y cambia', () => {
  const many = Array.from({ length: 500 }, suggestCode);
  assert.ok(many.every((c) => c.length === 6 && isCode(c) && !isEasy(c)));
  assert.ok(new Set(many).size > 450);
});

test('con el número alcanza para entrar, escrito de cualquier forma', async () => {
  const { client, kids } = await family();
  for (const typed of ['700200', ' 700 200 ', '70-02-00', '700.200']) {
    const c = client();
    assert.equal((await enter(c, typed)).status, 200, typed);
    assert.equal((await c('GET', '/api/state')).body.me.id, kids[0].id);
  }
  assert.equal(cleanCode('https://x2.test/#numero=700200'), '700200');
});

test('un número mal escrito o inventado no entra', async () => {
  const { client } = await family();
  for (const bad of [undefined, null, '', 'x', '12345', '123456789', { a: 1 }, ['700200'], 700200, BAD]) assert.equal((await enter(client(), bad)).status, 401);
});

test('un número nuevo anula el anterior y cierra lo que estaba abierto', async () => {
  const { client, parent, kids } = await family();
  const put = (body) => parent('PUT', `/api/users/${kids[0].id}`, { name: 'Uno', ...body });
  assert.equal((await put({ code: '700400' })).status, 200);
  assert.equal((await kids[0].call('GET', '/api/state')).status, 401);
  assert.equal((await kids[1].call('GET', '/api/state')).status, 200);
  assert.equal((await enter(client(), kids[0].code)).status, 401);
  assert.equal((await enter(client(), '700400')).status, 200);
  // Si el número no sirve, no cambia nada: tampoco el nombre ni las sesiones.
  assert.equal((await parent('PUT', `/api/users/${kids[1].id}`, { name: 'Cambiado', code: '700400' })).status, 409);
  assert.equal((await parent('PUT', `/api/users/${kids[1].id}`, { name: 'Cambiado', code: '12' })).status, 400);
  assert.equal((await kids[1].call('GET', '/api/state')).body.me.name, 'Dos');
});

test('al cambiar el número propio se sigue adentro, y se cierran los otros dispositivos', async () => {
  const { client, parent } = await family();
  const other = client();
  await enter(other, PARENT.code);
  const { me } = (await parent('GET', '/api/state')).body;
  await parent('PUT', `/api/users/${me.id}`, { name: me.name, code: '700500' });
  assert.equal((await parent('GET', '/api/state')).status, 200);
  assert.equal((await other('GET', '/api/state')).status, 401);
});

test('solo un adulto da de alta, y tiene que confirmar que es mayor de 18', async () => {
  const { client, parent, kids } = await family();
  assert.equal((await kids[0].call('POST', '/api/users', PERSON)).status, 403);
  assert.equal((await client()('POST', '/api/users', PERSON)).status, 401);
  for (const adult of [undefined, false, 'true', 1]) assert.equal((await parent('POST', '/api/users', { ...PERSON, adult })).status, 400);
  assert.equal((await parent('POST', '/api/users', { ...PERSON, role: 'jefe' })).status, 400);
  assert.equal((await parent('POST', '/api/users', { ...PERSON, name: ' ' })).status, 400);
  const a = app();
  assert.equal((await a.client()('POST', '/api/setup', { ...PARENT, adult: false })).status, 400);
});

test('los números no se guardan ni se vuelven a mostrar', async () => {
  const { DB, parent, kids } = await family();
  const { body } = await parent('GET', '/api/state');
  assert.ok(body.people.every((p) => p.code === 1));
  const stored = JSON.stringify([body, (await DB.prepare('SELECT * FROM people').all()).results]);
  for (const code of [PARENT.code, kids[0].code]) assert.ok(!stored.includes(`"${code}"`));
  assert.ok(!('people' in (await kids[0].call('GET', '/api/state')).body));
});

test('tras diez errores hay que esperar, solo desde esa conexión', async () => {
  const { client, clock, kids } = await family();
  const c = client();
  const bad = () => enter(c, BAD, {}, from('203.0.113.7'));
  for (let i = 0; i < 10; i++) assert.equal((await bad()).status, 401);
  const locked = await enter(c, kids[0].code, {}, from('203.0.113.7'));
  assert.deepEqual([locked.status, locked.body.retryInSeconds], [429, 30]);
  assert.equal((await enter(client(), kids[0].code, {}, from('203.0.113.8'))).status, 200);
  clock.now += 31_000;
  assert.equal((await bad()).status, 401);
  assert.equal((await bad()).body.retryInSeconds, 60);
  clock.now += 61_000;
  assert.equal((await enter(c, kids[0].code, {}, from('203.0.113.7'))).status, 200);
  // Entrar bien no borra la cuenta: si no, con un número propio se podrían probar los demás sin límite.
  assert.equal((await bad()).status, 401);
  assert.equal((await bad()).body.retryInSeconds, 120);
  clock.now += DAY;
  for (let i = 0; i < 9; i++) assert.equal((await bad()).status, 401);
  assert.equal((await enter(c, kids[0].code, {}, from('203.0.113.7'))).status, 200);
});

test('probar desde miles de conexiones pausa la entrada, sin afectar a quien ya está adentro', async () => {
  const { client, clock, kids } = await family();
  const r = await Promise.all(Array.from({ length: 260 }, (_, i) => enter(client(), BAD, {}, from(`203.0.${i % 250}.${i}`))));
  assert.equal(r.filter((x) => x.status === 401).length, 200);
  assert.equal((await enter(client(), kids[0].code)).status, 429);
  assert.equal((await kids[0].call('GET', '/api/state')).status, 200);
  clock.now += DAY;
  assert.equal((await enter(client(), kids[0].code)).status, 200);
});

test('probar muchos números en paralelo o cambiando de IPv6 no esquiva la espera', async () => {
  const { client } = await family();
  const c = client();
  const r = await Promise.all(Array.from({ length: 25 }, (_, i) => enter(c, BAD, {}, from(`2001:db8:1:2::${i + 1}`))));
  assert.equal(r.filter((x) => x.status === 401).length, 10);
  assert.equal((await enter(c, BAD, {}, from('2001:db8:1:3::1'))).status, 401);
});

test('un número incompleto no cuenta como error', async () => {
  const { client, kids } = await family();
  const c = client();
  for (let i = 0; i < 20; i++) await enter(c, '123');
  assert.equal((await enter(c, kids[0].code)).status, 200);
});

test('la sesión se renueva con el uso y vence si no se usa', async () => {
  const { clock, kids } = await family();
  const k = kids[0].call;
  assert.equal((await k('GET', '/api/state')).set, null); // recién abierta: no hace falta
  for (let i = 0; i < 8; i++) {
    clock.now += 100 * DAY;
    const r = await k('GET', '/api/state');
    assert.equal(r.status, 200);
    assert.match(r.set, /HttpOnly; Secure; SameSite=Strict/);
  }
  clock.now += 181 * DAY;
  assert.equal((await k('GET', '/api/state')).status, 401);
});

test('abrir el link de otra persona con una sesión abierta pregunta antes de cambiar', async () => {
  const { client, parent, kids } = await family();
  assert.equal((await enter(parent, PARENT.code)).status, 200);
  const ask = await enter(parent, kids[0].code);
  assert.deepEqual([ask.status, ask.body.name], [409, 'Uno']);
  assert.equal((await parent('GET', '/api/state')).body.me.role, 'parent');
  const { set } = await enter(parent, kids[0].code, { switch: true });
  assert.ok(set);
  assert.equal((await parent('GET', '/api/state')).body.me.name, 'Uno');
  assert.equal((await enter(kids[1].call, BAD)).status, 401);
  assert.equal((await kids[1].call('GET', '/api/state')).status, 200);
  assert.deepEqual((await kids[1].call('GET', '/api/session')).body, { state: 'signed-in', name: 'Dos', role: 'kid' });
  assert.ok(!('name' in (await client()('GET', '/api/session')).body));
});

test('se puede cambiar el nombre sin tocar el número', async () => {
  const { client, parent, kids } = await family();
  assert.equal((await parent('PUT', `/api/users/${kids[0].id}`, { name: 'Otro nombre' })).status, 200);
  assert.equal((await parent('PUT', '/api/users/noexiste', { name: 'X' })).status, 404);
  assert.equal((await kids[0].call('GET', '/api/state')).body.me.name, 'Otro nombre');
  assert.equal((await enter(client(), kids[0].code)).status, 200);
});

test('las cuentas de la versión anterior se conservan, con su sesión, y reciben su número', async () => {
  const { DB, cookie } = await legacyDb();
  const a = app({ DB });
  const c = a.client(cookie);
  const { body } = await c('GET', '/api/state');
  assert.deepEqual(body.people.map((p) => [p.id, p.role, p.name, !!p.code]), [['viejo1', 'parent', 'Anterior', false], ['viejo2', 'kid', 'Chico', false]]);
  assert.equal((await a.client()('GET', '/api/session')).body.state, 'signed-out');
  const code = '700600';
  assert.equal((await c('PUT', '/api/users/viejo1', { name: 'Anterior', code })).status, 200);
  assert.equal((await enter(a.client(), code)).status, 200);
  // Volver a arrancar el servidor no duplica ni pisa nada.
  const again = app({ DB: { ...DB } }).client(cookie);
  assert.equal((await again('GET', '/api/state')).body.people.length, 2);
  assert.equal((await enter(app({ DB: { ...DB } }).client(), code)).status, 200);
});

test('las entradas viejas ya no existen', async () => {
  const { client, parent } = await family();
  for (const p of ['join', 'invite', 'family']) assert.equal((await client()('POST', `/api/${p}`, {})).status, 404);
  for (const p of ['invites', 'family/link']) assert.equal((await parent('POST', `/api/${p}`, {})).status, 404);
  assert.equal((await client()('POST', '/api/login', { username: 'adulto', secret: 'clave-larga-1' })).status, 401);
});
