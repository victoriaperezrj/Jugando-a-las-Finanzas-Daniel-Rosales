import test from 'node:test';
import assert from 'node:assert/strict';
import { app, family } from './helpers.js';

const link = async (call) => {
  assert.equal((await call('POST', '/api/family/link')).status, 201);
  return (await call('GET', '/api/state')).body.familyLink;
};

test('con el link de la familia se ven los chicos y se entra con el PIN', async () => {
  const { client, parent, kids } = await family();
  await kids[0].call('PUT', '/api/pet', { species: 'panda' });
  const token = await link(parent);
  const c = client();
  const { body } = await c('POST', '/api/family', { token });
  assert.deepEqual(body.kids, [{ username: 'hijo0', name: 'Uno', species: 'panda' }, { username: 'hijo1', name: 'Dos', species: null }]);
  assert.equal((await c('POST', '/api/login', { username: body.kids[0].username, secret: '123450' })).status, 200);
  assert.equal((await c('GET', '/api/state')).body.me.name, 'Uno');
});

test('sin el link correcto no se muestra ningún nombre', async () => {
  const { client, parent } = await family();
  for (const token of [undefined, null, '', 'a'.repeat(64), { a: 1 }, ['x']]) assert.equal((await client()('POST', '/api/family', { token })).status, 410);
  const first = await link(parent);
  const second = await link(parent);
  assert.notEqual(first, second);
  assert.equal((await client()('POST', '/api/family', { token: first })).status, 410);
  await parent('DELETE', '/api/family/link');
  assert.equal((await client()('POST', '/api/family', { token: second })).status, 410);
});

test('solo un adulto maneja el link', async () => {
  const { client, parent, kids } = await family();
  await link(parent);
  const k = kids[0].call;
  assert.equal((await k('POST', '/api/family/link')).status, 403);
  assert.equal((await k('DELETE', '/api/family/link')).status, 403);
  assert.equal((await client()('POST', '/api/family/link')).status, 401);
  assert.ok(!('familyLink' in (await k('GET', '/api/state')).body));
});

test('el ícono de la pantalla de inicio conserva el link de la familia', async () => {
  const { client } = app();
  const { status, body } = await client()('GET', '/api/manifest/abc123');
  assert.deepEqual([status, body.start_url, body.display], [200, '/#familia=abc123', 'standalone']);
  assert.equal((await client()('GET', '/api/manifest/a"b')).status, 404);
});

test('la sesión dice de quién es, para no confundir cuentas al abrir un link', async () => {
  const { client, kids } = await family();
  assert.deepEqual((await kids[1].call('GET', '/api/session')).body, { state: 'signed-in', name: 'Dos', role: 'kid' });
  assert.ok(!('name' in (await client()('GET', '/api/session')).body));
});
