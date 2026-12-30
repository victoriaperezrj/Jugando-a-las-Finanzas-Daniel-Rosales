import test from 'node:test';
import assert from 'node:assert/strict';
import { app, family, legacyDb, PARENT, PERSON } from './helpers.js';
import { cleanCode, codeInLink, isCode, isEasy, suggestCode } from '../public/code.js';

const DAY = 86_400_000;
const enter = (call, code, more, headers) => call('POST', '/api/login', { code, ...more }, headers);
const BAD = '999111';
const from = (ip) => ({ 'cf-connecting-ip': ip });

test('la clave puede ser cualquiera: teléfono, frase o lo que sea, sin largo máximo y sin repetirse', async () => {
  const { client, parent, kids } = await family();
  const add = async (code) => (await parent('POST', '/api/users', { ...PERSON, code })).status;
  for (const [code, typed] of [['2664000000', '266 400-0000'], ['12/05/2014', '12052014'], ['Mi Perro Toto', 'mi perro  toto '], ['ñandú!', 'ÑANDÚ!'], ['9'.repeat(300) + '1', '9'.repeat(300) + '1'], ['🦊🐼🐶🐱', '🦊🐼🐶🐱']]) {
    assert.equal(await add(code), 201, code);
    assert.equal((await enter(client(), typed)).status, 200, typed);
    assert.equal(await add(typed), 409);
  }
  assert.equal(await add(kids[0].code), 409);
  for (const bad of ['123', 'abc', '--', 482913, { a: 1 }]) assert.equal(await add(bad), 400, String(bad));
  for (const easy of ['0000', '7777777', '1234', '12345678', '876543', 'aaaa']) assert.equal(await add(easy), 400, easy);
});

test('se puede dar de alta sin clave y ponérsela después', async () => {
  const { client, parent } = await family();
  const { status, body } = await parent('POST', '/api/users', { role: 'kid', name: 'Tres', adult: true });
  assert.equal(status, 201);
  assert.equal((await parent('GET', '/api/state')).body.people.find((p) => p.id === body.id).code, 0);
  assert.equal((await enter(client(), '')).status, 401);
  assert.equal((await parent('PUT', `/api/users/${body.id}`, { name: 'Tres', code: 'nueva clave' })).status, 200);
  assert.equal((await enter(client(), 'nueva clave')).status, 200);
  assert.equal((await app().client()('POST', '/api/setup', { ...PARENT, code: '' })).status, 400);
});

test('otro adulto maneja a la familia y su propia clave, pero no la cuenta que administra', async () => {
  const { client, parent, kids } = await family();
  const { id } = (await parent('POST', '/api/users', { role: 'parent', name: 'Otro', code: '700800', adult: true })).body;
  const other = client();
  await enter(other, '700800');
  const { me, people } = (await other('GET', '/api/state')).body;
  const admin = (await parent('GET', '/api/state')).body.me;
  assert.deepEqual([me.admin, admin.admin, people.filter((p) => p.admin).map((p) => p.id)], [0, 1, [admin.id]]);
  assert.equal((await other('PUT', `/api/users/${admin.id}`, { name: 'Tomada', code: '700801' })).status, 403);
  assert.equal((await other('PUT', `/api/users/${kids[0].id}`, { name: 'Uno', code: '700802' })).status, 200);
  assert.equal((await other('PUT', `/api/users/${id}`, { name: 'Otro', code: 'la que yo quiero' })).status, 200);
  assert.equal((await other('GET', '/api/state')).status, 200);
  assert.equal((await parent('PUT', `/api/users/${id}`, { name: 'Otro', code: '700803' })).status, 200);
});

test('los links que se mandaron antes todavía dejan la clave escrita', () => {
  for (const code of ['2664000000', 'mi perro toto', 'ñandú!', '100% #1 & más=', '🦊🐼🐶🐱']) assert.equal(codeInLink(`#clave=${encodeURIComponent(code)}`), code);
  assert.equal(codeInLink('#numero=700200'), '700200');
  for (const bad of ['', '#', '#clave=', '#tareas', '#clave=%E0%A4%A']) assert.equal(codeInLink(bad), '');
});

test('la clave sugerida es válida y cambia', () => {
  const many = Array.from({ length: 500 }, suggestCode);
  assert.ok(many.every((c) => c.length === 6 && isCode(c) && !isEasy(c)));
  assert.ok(new Set(many).size > 450);
});

test('con la clave alcanza para entrar, escrita de cualquier forma', async () => {
  const { client, kids } = await family();
  for (const typed of ['700200', ' 700 200 ', '70-02-00', '700.200']) {
    const c = client();
    assert.equal((await enter(c, typed)).status, 200, typed);
    assert.equal((await c('GET', '/api/state')).body.me.id, kids[0].id);
  }
  assert.equal(cleanCode('  Hola   MUNDO '), 'hola mundo');
});

test('una clave mal escrita o inventada no entra', async () => {
  const { client } = await family();
  for (const bad of [undefined, null, '', 'x', '12345', '123456789', { a: 1 }, ['700200'], 700200, BAD]) assert.equal((await enter(client(), bad)).status, 401);
});

test('una clave nueva anula la anterior y cierra lo que estaba abierto', async () => {
  const { client, parent, kids } = await family();
  const put = (body) => parent('PUT', `/api/users/${kids[0].id}`, { name: 'Uno', ...body });
  assert.equal((await put({ code: '700400' })).status, 200);
  assert.equal((await kids[0].call('GET', '/api/state')).status, 401);
  assert.equal((await kids[1].call('GET', '/api/state')).status, 200);
  assert.equal((await enter(client(), kids[0].code)).status, 401);
  assert.equal((await enter(client(), '700400')).status, 200);
  // Si la clave no sirve, no cambia nada: tampoco el nombre ni las sesiones.
  assert.equal((await parent('PUT', `/api/users/${kids[1].id}`, { name: 'Cambiado', code: '700400' })).status, 409);
  assert.equal((await parent('PUT', `/api/users/${kids[1].id}`, { name: 'Cambiado', code: '12' })).status, 400);
  assert.equal((await kids[1].call('GET', '/api/state')).body.me.name, 'Dos');
});

test('al cambiar la clave propia se sigue adentro, y se cierran los otros dispositivos', async () => {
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

test('las claves no se guardan ni se vuelven a mostrar', async () => {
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
  // Entrar bien no borra la cuenta: si no, con una clave propia se podrían probar los demás sin límite.
  assert.equal((await bad()).status, 401);
  assert.equal((await bad()).body.retryInSeconds, 120);
  clock.now += DAY;
  for (let i = 0; i < 9; i++) assert.equal((await bad()).status, 401);
  assert.equal((await enter(c, kids[0].code, {}, from('203.0.113.7'))).status, 200);
});

test('probar desde miles de conexiones pausa la entrada de esa familia, sin afectar a quien ya está adentro', async () => {
  const { client, clock, kids } = await family();
  const r = await Promise.all(Array.from({ length: 260 }, (_, i) => enter(client(), BAD, {}, from(`203.0.${i % 250}.${i}`))));
  assert.equal(r.filter((x) => x.status === 401).length, 100);
  assert.equal((await enter(client(), kids[0].code)).status, 429);
  assert.equal((await kids[0].call('GET', '/api/state')).status, 200);
  clock.now += DAY;
  assert.equal((await enter(client(), kids[0].code)).status, 200);
});

test('probar muchas claves en paralelo o cambiando de IPv6 no esquiva la espera', async () => {
  const { client } = await family();
  const c = client();
  const r = await Promise.all(Array.from({ length: 25 }, (_, i) => enter(c, BAD, {}, from(`2001:db8:1:2::${i + 1}`))));
  assert.equal(r.filter((x) => x.status === 401).length, 10);
  assert.equal((await enter(c, BAD, {}, from('2001:db8:1:3::1'))).status, 401);
});

test('una clave incompleta no cuenta como error', async () => {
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

test('entrar con otra clave cambia de persona y cierra la sesión anterior', async () => {
  const { client, parent, kids } = await family();
  assert.equal((await enter(parent, PARENT.code)).status, 200);
  const { set } = await enter(parent, kids[0].code);
  assert.ok(set);
  assert.equal((await parent('GET', '/api/state')).body.me.name, 'Uno');
  assert.equal((await enter(kids[1].call, BAD)).status, 401);
  assert.equal((await kids[1].call('GET', '/api/state')).status, 200);
  // La pantalla de entrada es igual para cualquiera: no dice de quién es la sesión.
  assert.deepEqual((await kids[1].call('GET', '/api/session')).body, { state: 'signed-in' });
  assert.deepEqual(Object.keys((await client()('GET', '/api/session')).body).sort(), ['canSetup', 'state']);
});

test('se puede cambiar el nombre sin tocar la clave', async () => {
  const { client, parent, kids } = await family();
  assert.equal((await parent('PUT', `/api/users/${kids[0].id}`, { name: 'Otro nombre' })).status, 200);
  assert.equal((await parent('PUT', '/api/users/noexiste', { name: 'X' })).status, 404);
  assert.equal((await kids[0].call('GET', '/api/state')).body.me.name, 'Otro nombre');
  assert.equal((await enter(client(), kids[0].code)).status, 200);
});

test('las cuentas de la versión anterior se conservan, con su sesión, y reciben su clave', async () => {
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

test('una base de cuando había una sola familia pasa entera, con sus claves, y no se repite', async () => {
  const now = await family();
  await now.parent('PUT', '/api/config', { ...(await now.parent('GET', '/api/state')).body.config, base: 61000 });
  await now.parent('POST', '/api/goals', { name: 'Salida', stars: 9 });
  // Se la deja como estaba en la versión anterior.
  const { config } = await now.DB.prepare('SELECT config FROM families').first();
  for (const sql of [
    'DROP INDEX people_by_family', 'DROP INDEX one_goal_by_family', 'DROP TABLE families',
    ...['people', 'tasks', 'goals'].map((t) => `ALTER TABLE ${t} DROP COLUMN family_id`),
    "CREATE UNIQUE INDEX one_active_goal ON goals (status) WHERE status = 'active'",
  ]) await now.DB.prepare(sql).run();
  await now.DB.prepare('INSERT INTO config (id, data) VALUES (1, ?)').bind(config).run();
  // Dos servidores arrancan a la vez sobre la misma base.
  const servers = [{ ...now.DB }, { ...now.DB }].map((DB) => app({ DB }));
  const entered = await Promise.all(servers.map((s) => enter(s.client(), '700100')));
  assert.deepEqual(entered.map((r) => r.status), [200, 200]);
  const parent = servers[0].client();
  await enter(parent, '700100');
  const { body } = await parent('GET', '/api/state');
  assert.deepEqual([body.config.base, body.people.length, body.kids.length, body.stars.goal.name, body.family.started, body.family.first], [61000, 3, 2, 'Salida', 1, true]);
  assert.equal((await enter(servers[1].client(), '700200')).status, 200);
  const other = servers[0].client();
  assert.equal((await other('POST', '/api/families', { user: 'otra', name: 'Otra', code: '700100', adult: true })).status, 201);
  assert.equal((await other('POST', '/api/goals', { name: 'La suya', stars: 3 })).status, 201);
});
