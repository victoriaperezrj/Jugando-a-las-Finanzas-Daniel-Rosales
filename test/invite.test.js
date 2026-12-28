import test from 'node:test';
import assert from 'node:assert/strict';
import { family } from './helpers.js';

const NEW = { name: 'Otro adulto', username: 'otro', secret: 'hola' };
const invite = async (call) => (await call('POST', '/api/invites')).body.token;

test('con la invitación se elige usuario y clave, y se entra como adulto', async () => {
  const { client, parent } = await family();
  const token = await invite(parent);
  const c = client();
  assert.equal((await c('POST', '/api/invite', { token })).status, 200);
  assert.equal((await c('POST', '/api/join', { ...NEW, token, role: 'kid' })).status, 201);
  const { body } = await c('GET', '/api/state');
  assert.deepEqual([body.me.role, body.me.username, body.invite], ['parent', 'otro', null]);
  assert.equal((await client()('POST', '/api/login', { username: 'otro', secret: 'hola' })).status, 200);
});

test('sirve una sola vez, también con dos pedidos juntos', async () => {
  const { client, parent } = await family();
  const token = await invite(parent);
  const r = await Promise.all(['a1', 'b1', 'c1'].map((n) => client()('POST', '/api/join', { ...NEW, username: `otro${n}`, token })));
  assert.deepEqual(r.map((x) => x.status).sort(), [201, 410, 410]);
  assert.equal((await parent('GET', '/api/state')).body.people.filter((p) => p.role === 'parent').length, 2);
});

test('un usuario repetido o una clave corta no gastan la invitación', async () => {
  const { client, parent } = await family();
  const token = await invite(parent);
  const c = client();
  assert.equal((await c('POST', '/api/join', { ...NEW, username: 'adulto', token })).status, 409);
  assert.equal((await c('POST', '/api/join', { ...NEW, secret: 'abc', token })).status, 400);
  assert.equal((await c('POST', '/api/join', { ...NEW, token })).status, 201);
});

test('no sirve si venció, se canceló, se reemplazó o es inventada', async () => {
  const { client, clock, parent } = await family();
  const join = async (token) => (await client()('POST', '/api/join', { ...NEW, token })).status;
  for (const bad of [undefined, null, '', 'x', 'a'.repeat(64), { a: 1 }]) assert.equal(await join(bad), 410);
  const first = await invite(parent);
  const second = await invite(parent);
  assert.equal(await join(first), 410);
  await parent('DELETE', '/api/invites');
  assert.equal(await join(second), 410);
  const third = await invite(parent);
  clock.now += 7 * 86_400_000;
  assert.equal(await join(third), 410);
});

test('solo un adulto puede invitar y los chicos no ven la invitación', async () => {
  const { client, parent, kids } = await family();
  assert.equal((await kids[0].call('POST', '/api/invites')).status, 403);
  assert.equal((await kids[0].call('DELETE', '/api/invites')).status, 403);
  assert.equal((await client()('POST', '/api/invites')).status, 401);
  await invite(parent);
  assert.ok(!('invite' in (await kids[0].call('GET', '/api/state')).body));
});
