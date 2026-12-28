import test from 'node:test';
import assert from 'node:assert/strict';
import { app, family, takeExam, PARENT } from './helpers.js';
import { todayAR } from '../src/api.js';
import { QUIZ } from '../src/quiz.js';

const TODAY = '2027-01-20';

test('la instalación exige el código y se hace una sola vez', async () => {
  const { client } = app();
  const c = client();
  assert.equal((await c('GET', '/api/session')).body.state, 'setup');
  assert.equal((await c('POST', '/api/setup', { ...PARENT, code: 'otro' })).status, 403);
  const ok = await c('POST', '/api/setup', PARENT);
  assert.equal(ok.status, 200);
  assert.match(ok.set, /HttpOnly; Secure; SameSite=Strict/);
  assert.equal((await client()('POST', '/api/setup', { ...PARENT, username: 'intruso' })).status, 409);
  assert.equal((await client()('GET', '/api/session')).body.state, 'signed-out');
});

test('sin SETUP_CODE nadie puede adueñarse de la app', async () => {
  const c = app({ SETUP_CODE: undefined }).client();
  assert.equal((await c('GET', '/api/session')).body.canSetup, false);
  assert.equal((await c('POST', '/api/setup', { ...PARENT, code: '' })).status, 503);
});

test('sin sesión no se ve nada', async () => {
  const { client } = await family();
  assert.equal((await client()('GET', '/api/state')).status, 401);
  assert.equal((await client()('POST', '/api/events', {})).status, 401);
});

test('otro sitio no puede escribir con la cookie', async () => {
  const { parent } = await family();
  assert.equal((await parent('POST', '/api/logout', {}, { 'x-jf': '0' })).status, 403);
  assert.equal((await parent('POST', '/api/logout', {}, { origin: 'https://malo.test' })).status, 403);
});

test('el PIN se bloquea tras cinco errores y un padre lo destraba', async () => {
  const { client, clock, parent, kids } = await family();
  const c = client();
  for (let i = 0; i < 5; i++) assert.equal((await c('POST', '/api/login', { username: 'hijo0', secret: '000000' })).status, 401);
  const locked = await c('POST', '/api/login', { username: 'hijo0', secret: '123450' });
  assert.equal(locked.status, 429);
  assert.equal(locked.body.retryInSeconds, 30);
  clock.now += 31_000;
  assert.equal((await c('POST', '/api/login', { username: 'hijo0', secret: '000000' })).status, 401);
  assert.equal((await c('POST', '/api/login', { username: 'hijo0', secret: '123450' })).status, 429);
  await parent('PUT', `/api/users/${kids[0].id}`, { name: 'Uno', secret: '654321' });
  assert.equal((await c('POST', '/api/login', { username: 'hijo0', secret: '654321' })).status, 200);
});

test('probar muchos PIN en paralelo no esquiva el bloqueo', async () => {
  const { client } = await family();
  const c = client();
  const r = await Promise.all(Array.from({ length: 20 }, () => c('POST', '/api/login', { username: 'hijo0', secret: '000000' })));
  assert.equal(r.filter((x) => x.status === 401).length, 5);
});

test('cambiar el PIN cierra las sesiones abiertas', async () => {
  const { parent, kids } = await family();
  await parent('PUT', `/api/users/${kids[0].id}`, { name: 'Uno', secret: '654321' });
  assert.equal((await kids[0].call('GET', '/api/state')).status, 401);
  assert.equal((await kids[1].call('GET', '/api/state')).status, 200);
});

test('un hijo no puede usar ninguna acción de padres', async () => {
  const { kids } = await family();
  const k = kids[0];
  for (const [m, p] of [
    ['PUT', '/api/config'], ['POST', '/api/events'], ['DELETE', '/api/events/x'], ['POST', '/api/payments'],
    ['DELETE', '/api/payments'], ['POST', '/api/attempts/x'], ['POST', '/api/users'], ['PUT', `/api/users/${k.id}`],
  ]) assert.equal((await k.call(m, p, {})).status, 403, `${m} ${p}`);
});

test('un hijo ve solo lo suyo', async () => {
  const { parent, kids } = await family();
  for (const k of kids) await parent('POST', '/api/events', { kid: k.id, rule: 'r4', qty: 1, date: TODAY });
  const s = (await kids[1].call('GET', '/api/state')).body;
  assert.deepEqual(s.kids.map((k) => [k.id, k.color]), [[kids[1].id, 1]]);
  assert.deepEqual(s.events.map((e) => e.kid), [kids[1].id]);
  assert.equal(s.people, undefined);
  assert.equal(s.visits, undefined);
  assert.equal((await parent('GET', '/api/state')).body.events.length, 2);
});

test('el monto del movimiento sale de la regla guardada', async () => {
  const { parent, kids } = await family();
  await parent('POST', '/api/events', { kid: kids[0].id, rule: 'r2', qty: 2, date: TODAY, amount: 1 });
  const [e] = (await parent('GET', '/api/state')).body.events;
  assert.deepEqual([e.amount, e.qty, e.type], [20000, 2, 'costo']);
  assert.equal((await parent('POST', '/api/events', { kid: kids[0].id, rule: 'r2', qty: 1, date: '2026-12-31' })).status, 400);
  assert.equal((await parent('POST', '/api/events', { kid: kids[0].id, rule: 'r2', qty: 1, date: '2027-02-30' })).status, 400);
  assert.equal((await parent('DELETE', `/api/events/${e.id}`)).status, 200);
  assert.equal((await parent('GET', '/api/state')).body.events.length, 0);
});

test('el examen no revela la respuesta y permite un intento por día', async () => {
  const { clock, kids } = await family();
  const k = kids[0].call;
  const { questions } = (await k('GET', '/api/exams/m1')).body;
  assert.deepEqual(Object.keys(questions[0]).sort(), ['options', 'q']);
  const byText = Object.fromEntries(Object.values(QUIZ).map((x) => [x.q, x.options[0]]));
  assert.ok(questions.some((q) => q.options[0] !== byText[q.q]), 'la correcta no puede estar siempre primera');
  const r = await takeExam(k, 'm1', TODAY, 2);
  assert.deepEqual(r.body, { pct: 60, passed: false, prize: 2000 });
  assert.equal((await k('GET', '/api/exams/m1')).status, 409);
  assert.equal((await k('POST', '/api/exams/m1', { answers: [0, 0, 0, 0, 0], date: TODAY })).status, 409);
  clock.now += 86_400_000;
  assert.equal((await takeExam(k, 'm1', '2027-01-21')).body.passed, true);
});

test('el premio se suma recién con el OK de un padre', async () => {
  const { parent, kids } = await family();
  const k = kids[0].call;
  assert.equal((await k('GET', '/api/exams/m2')).status, 403);
  await takeExam(k, 'm1', TODAY);
  assert.equal((await k('GET', '/api/exams/m2')).status, 200);
  const [a] = (await parent('GET', '/api/state')).body.attempts;
  assert.equal(a.status, 'pending');
  const pay = (amount) => parent('POST', '/api/payments', { kid: kids[0].id, month: 1, amount });
  assert.equal((await pay(52000)).status, 409);
  assert.equal((await parent('POST', `/api/attempts/${a.id}`, { decision: 'approved' })).status, 200);
  assert.equal((await parent('POST', `/api/attempts/${a.id}`, { decision: 'rejected' })).status, 409);
  assert.equal((await pay(52000)).status, 201);
});

test('una respuesta mal formada no gasta el intento', async () => {
  const { kids } = await family();
  const k = kids[0].call;
  for (const answers of [null, [], [0, 0, 0, 0, 9], ['0', 0, 0, 0, 0]]) assert.equal((await k('POST', '/api/exams/m1', { answers, date: TODAY })).status, 400);
  assert.equal((await k('GET', '/api/exams/m1')).status, 200);
});

test('una transferencia se marca una vez, no por adelantado, y se puede deshacer', async () => {
  const { parent, kids } = await family();
  const pay = (month) => parent('POST', '/api/payments', { kid: kids[0].id, month, amount: 50000 });
  assert.equal((await pay(2)).status, 400);
  assert.equal((await pay(0)).status, 201);
  assert.equal((await pay(0)).status, 409);
  assert.equal((await parent('DELETE', '/api/payments', { kid: kids[0].id, month: 0 })).status, 200);
  assert.equal((await pay(0)).status, 201);
});

test('la configuración se valida antes de guardarse', async () => {
  const { parent } = await family();
  const { config } = (await parent('GET', '/api/state')).body;
  assert.equal((await parent('PUT', '/api/config', { ...config, base: 60000, ipc: { '2026-12': 1.5 } })).status, 200);
  for (const bad of [{ base: -1 }, { day: 31 }, { usd: 0 }, { ipc: { x: 1 } }, { rules: [{ id: 'a', name: '', type: 'premio', amount: 1, unit: 'vez' }] }]) {
    assert.equal((await parent('PUT', '/api/config', { ...config, ...bad })).status, 400, JSON.stringify(bad));
  }
  assert.equal((await parent('GET', '/api/state')).body.config.base, 60000);
});

test('usuarios repetidos o con PIN corto se rechazan', async () => {
  const { parent } = await family();
  assert.equal((await parent('POST', '/api/users', { role: 'kid', name: 'X', username: 'hijo0', secret: '123456' })).status, 409);
  assert.equal((await parent('POST', '/api/users', { role: 'kid', name: 'X', username: 'hijo9', secret: '1234' })).status, 400);
  assert.equal((await parent('POST', '/api/users', { role: 'parent', name: 'X', username: 'otro', secret: 'corta' })).status, 400);
});

test('las visitas seguidas se cuentan como una', async () => {
  const { clock, parent, kids } = await family();
  await kids[0].call('GET', '/api/state');
  clock.now += 60_000;
  await kids[0].call('GET', '/api/state');
  clock.now += 600_000;
  await kids[0].call('GET', '/api/state');
  const v = (await parent('GET', '/api/state')).body.visits.filter((x) => x.user === kids[0].id);
  assert.deepEqual(v.map((x) => x.last - x.start), [0, 60_000]);
});

test('el día se cuenta con la hora de Argentina', () => {
  assert.equal(todayAR(Date.parse('2027-01-06T02:30:00Z')), '2027-01-05');
});
