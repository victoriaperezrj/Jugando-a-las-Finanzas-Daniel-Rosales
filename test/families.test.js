import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONFIG, bases, modulePrize, startConfig } from '../public/calc.js';
import { cleanFamily, isFamily } from '../public/code.js';
import { SUGGESTED } from '../public/stars.js';
import { app, family, takeExam, PERSON } from './helpers.js';

const DAY = 86_400_000;
const from = (ip) => ({ 'cf-connecting-ip': ip });
const NEW = { user: 'Los Nuevos', name: 'Nueva', code: '700100', adult: true };
const state = async (call) => (await call('GET', '/api/state')).body;

/** Dos familias en la misma app, con las mismas claves a propósito. */
async function two() {
  const a = await family();
  const parent = a.client();
  assert.equal((await parent('POST', '/api/families', NEW)).status, 201);
  const { id } = (await parent('POST', '/api/users', { ...PERSON, name: 'Hijo de los nuevos', code: '700200' })).body;
  const call = a.client();
  assert.equal((await call('POST', '/api/login', { family: 'losnuevos', code: '700200' })).status, 200);
  return { ...a, other: { parent, kid: { id, call } } };
}

test('cualquier adulto crea su familia y entra con su usuario y su clave', async () => {
  const f = await family();
  const c = f.client();
  assert.equal((await c('POST', '/api/families', NEW)).status, 201);
  const s = await state(c);
  assert.deepEqual([s.me.name, s.me.role, s.me.admin, s.people.length, s.kids.length], ['Nueva', 'parent', 0, 1, 0]);
  assert.deepEqual(s.family, { user: 'losnuevos', owner: s.me.id, started: 0, first: false });
  assert.deepEqual(s.config, DEFAULT_CONFIG);
  assert.equal((await c('GET', '/api/monitor')).status, 403);
  await c('POST', '/api/started');
  assert.equal((await state(c)).family.started, 1);
  for (const typed of ['losnuevos', ' LOS nuevos ', 'Lós Nuevos']) {
    const again = f.client();
    assert.equal((await again('POST', '/api/login', { family: typed, code: '700100' })).status, 200, typed);
    assert.equal((await state(again)).me.id, s.me.id);
  }
  // Sin usuario, la misma clave es de la primera familia.
  const first = f.client();
  await first('POST', '/api/login', { code: '700100' });
  assert.equal((await state(first)).me.name, 'Adulto');
});

test('no se crea una familia con datos incompletos ni con un usuario tomado', async () => {
  const f = await family();
  const make = async (more) => (await f.client()('POST', '/api/families', { ...NEW, ...more })).status;
  for (const bad of [{ adult: false }, { adult: 'true' }, { name: ' ' }, { code: '' }, { code: '1234' }, { code: '12' }, { user: 'ab' }, { user: '' }, { user: '<b>x</b>' }, { user: 'x'.repeat(25) }, { user: 5 }, { user: undefined }]) assert.equal(await make(bad), 400, JSON.stringify(bad));
  assert.equal(await make(), 201);
  assert.equal(await make({ user: 'losnuevos' }), 409);
  assert.equal((await f.DB.prepare('SELECT COUNT(*) AS n FROM people').first()).n, 4);
  assert.equal((await app().client()('POST', '/api/families', NEW)).status, 409);
  assert.deepEqual([cleanFamily(' Los Ñandú 2 '), isFamily('los.nandu-2'), isFamily('-x-')], ['losnandu2', true, false]);
});

test('una conexión no puede crear familias sin fin, y hay un tope para todas', async () => {
  const f = await family();
  const make = async (i, ip) => (await f.client()('POST', '/api/families', { ...NEW, user: `familia${i}` }, from(ip))).status;
  for (let i = 0; i < 10; i++) assert.equal(await make(i, '203.0.113.1'), 201);
  assert.equal(await make(10, '203.0.113.1'), 429);
  assert.equal(await make(11, '203.0.113.2'), 201);
  f.clock.now += DAY;
  assert.equal(await make(12, '203.0.113.1'), 201);
  for (let i = 13; i < 60; i++) assert.equal(await make(i, `203.0.114.${i}`), 201);
  assert.equal(await make(60, '203.0.115.1'), 403);
  assert.deepEqual({ ...(await f.DB.prepare("SELECT (SELECT COUNT(*) FROM families) AS families, (SELECT COUNT(*) FROM people WHERE role = 'parent') AS parents").first()) }, { families: 60, parents: 60 });
});

test('una familia no ve nada de otra', async () => {
  const f = await two();
  await f.parent('POST', '/api/events', { kid: f.kids[0].id, rule: 'r1', qty: 1, date: '2027-01-10', note: 'secreto' });
  await f.parent('POST', '/api/tasks', { tasks: [SUGGESTED[0]] });
  const { tasks } = (await state(f.parent)).stars;
  await f.kids[0].call('POST', '/api/done', { task: tasks[0].id });
  await f.parent('POST', '/api/goals', { name: 'Salida secreta', stars: 5 });
  await f.kids[0].call('PUT', '/api/pet', { species: 'gato' });
  await takeExam(f.kids[0].call, 'm1', '2027-01-20');
  await f.parent('PUT', '/api/config', { ...DEFAULT_CONFIG, base: 77777 });
  const mine = [(await state(f.other.parent)).me.id, f.other.kid.id];
  for (const call of [f.other.kid.call, f.other.parent]) {
    const s = await state(call);
    const text = JSON.stringify(s);
    for (const x of [f.kids[0].id, f.kids[1].id, tasks[0].id, 'secret', '77777', '"Uno"', 'Adulto']) assert.ok(!text.includes(x), x);
    assert.deepEqual([s.events, s.attempts, s.payments, s.stars.tasks, s.stars.done, s.stars.totals, s.stars.pets, s.stars.goal, s.stars.achieved, s.team], [[], [], [], [], [], [], [], null, [], null]);
    assert.deepEqual(s.kids.map((k) => k.id), [f.other.kid.id]);
    if (s.people) assert.deepEqual([s.people.map((p) => p.id), [...new Set(s.visits.map((v) => v.user))].sort()], [mine, [...mine].sort()]);
  }
  // Y cada una tiene su propia meta, que suma solo lo suyo.
  assert.equal((await f.other.parent('POST', '/api/goals', { name: 'Otra', stars: 5 })).status, 201);
  assert.equal((await state(f.other.parent)).stars.goal.got, 0);
  assert.equal((await state(f.parent)).stars.goal.got, 1);
});

test('una familia no puede tocar nada de otra, aunque sepa el id', async () => {
  const f = await two();
  const kid = f.kids[0].id;
  await f.parent('POST', '/api/events', { kid, rule: 'r1', qty: 1, date: '2027-01-10' });
  await f.parent('POST', '/api/tasks', { tasks: [SUGGESTED[0]] });
  await f.parent('POST', '/api/goals', { name: 'Meta', stars: 5 });
  await f.parent('POST', '/api/payments', { kid, month: 0, amount: 50000 });
  await takeExam(f.kids[0].call, 'm1', '2027-01-20');
  const s = await state(f.parent);
  assert.deepEqual([s.events.length, s.payments.length, s.attempts.length], [1, 1, 1]);
  const task = s.stars.tasks[0];
  const tables = ['people', 'events', 'attempts', 'payments', 'tasks', 'done', 'goals', 'songs', 'sessions', 'families'];
  const dump = async () => JSON.stringify(await Promise.all(tables.map(async (t) => (await f.DB.prepare(`SELECT * FROM ${t}`).all()).results)));
  const before = await dump();
  const tries = [
    ['POST', '/api/events', { kid, rule: 'r1', qty: 1, date: '2027-01-10' }],
    ['DELETE', `/api/events/${s.events[0].id}`],
    ['POST', '/api/payments', { kid, month: 1, amount: 50000 }],
    ['DELETE', '/api/payments', { kid, month: 0 }],
    ['POST', `/api/attempts/${s.attempts[0].id}`, { decision: 'approved' }],
    ['POST', '/api/tasks', { tasks: [{ ...SUGGESTED[0], kid }] }],
    ['PUT', `/api/tasks/${task.id}`, { ...task, name: 'Cambiada' }],
    ['DELETE', `/api/tasks/${task.id}`],
    ['POST', `/api/goals/${s.stars.goal.id}`, { status: 'achieved' }],
    ['PUT', `/api/songs/${kid}`, { url: '' }],
    ['PUT', `/api/users/${kid}`, { name: 'Cambiado', code: '700999' }],
    ['DELETE', `/api/users/${kid}`],
    ['POST', '/api/done', { kid, task: task.id }],
    ['DELETE', '/api/done', { kid, task: task.id }],
  ];
  for (const [method, path, body] of tries) assert.ok((await f.other.parent(method, path, body)).status >= 400, `${method} ${path}`);
  assert.equal((await f.other.kid.call('POST', '/api/done', { task: task.id })).status, 400);
  assert.equal(await dump(), before);
});

test('la misma clave sirve en dos familias, y repetirla en la propia se avisa', async () => {
  const f = await two();
  const [a, b] = await Promise.all([f.kids[0].call, f.other.kid.call].map(state));
  assert.notEqual(a.me.id, b.me.id);
  assert.equal((await f.other.parent('POST', '/api/users', { ...PERSON, code: '700300' })).status, 201);
  assert.equal((await f.other.parent('POST', '/api/users', { ...PERSON, code: '700300' })).status, 409);
  const { results } = await f.DB.prepare('SELECT code_hash FROM people').all();
  assert.equal(new Set(results.map((r) => r.code_hash)).size, results.length);
});

test('adivinar claves de una familia no frena la entrada de las otras, ni dice si el usuario existe', async () => {
  const f = await two();
  const wrong = (user, i) => f.client()('POST', '/api/login', { family: user, code: '999111' }, from(`203.0.${i % 250}.${i}`));
  const [there, not] = await Promise.all([wrong('losnuevos', 1), wrong('noexiste', 2)]);
  assert.deepEqual([there.status, there.body], [not.status, not.body]);
  await Promise.all(Array.from({ length: 110 }, (_, i) => wrong('losnuevos', i + 10)));
  const enter = async (body) => (await f.client()('POST', '/api/login', body, from('198.51.100.7'))).status;
  assert.equal(await enter({ family: 'losnuevos', code: '700200' }), 429);
  assert.equal(await enter({ code: '700200' }), 200);
  assert.equal((await f.other.kid.call('GET', '/api/state')).status, 200);
  f.clock.now += DAY;
  assert.equal(await enter({ family: 'losnuevos', code: '700200' }), 200);
});

test('el usuario de la familia lo cambia quien la creó, y las claves siguen sirviendo', async () => {
  const f = await two();
  await f.other.parent('POST', '/api/users', { ...PERSON, role: 'parent', name: 'Otro adulto', code: '700700' });
  const second = f.client();
  await second('POST', '/api/login', { family: 'losnuevos', code: '700700' });
  assert.equal((await second('PUT', '/api/family', { user: 'tomado' })).status, 403);
  assert.equal((await f.other.kid.call('PUT', '/api/family', { user: 'tomado' })).status, 403);
  assert.deepEqual((await f.other.parent('PUT', '/api/family', { user: 'Los Renovados' })).body, { user: 'losrenovados' });
  assert.equal((await f.client()('POST', '/api/login', { family: 'losrenovados', code: '700200' })).status, 200);
  assert.equal((await f.client()('POST', '/api/login', { family: 'losnuevos', code: '700200' })).status, 401);
  // La primera familia no tenía usuario: puede ponerse uno, y la entrada solo con la clave sigue andando.
  assert.equal((await f.parent('PUT', '/api/family', { user: 'losrenovados' })).status, 409);
  assert.equal((await f.parent('PUT', '/api/family', { user: 'losprimeros' })).status, 200);
  for (const body of [{ code: '700200' }, { family: 'losprimeros', code: '700200' }]) assert.equal((await f.client()('POST', '/api/login', body)).status, 200);
});

const TABLES = { events: 'kid_id', attempts: 'kid_id', payments: 'kid_id', done: 'kid_id', pets: 'kid_id', pet_looks: 'kid_id', answers: 'kid_id', practice_days: 'kid_id', songs: 'kid_id', visits: 'user_id', opens: 'user_id', sessions: 'user_id' };
const left = async (DB, ids) => (await Promise.all(Object.entries(TABLES).map(async ([t, c]) => (await DB.prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE ${c} IN (${ids.map(() => '?')})`).bind(...ids).first()).n))).reduce((a, b) => a + b);
async function live({ parent, kid }) {
  await parent('POST', '/api/events', { kid: kid.id, rule: 'r1', qty: 1, date: '2027-01-10' });
  await parent('POST', '/api/tasks', { tasks: [{ ...SUGGESTED[0], kid: kid.id }] });
  await parent('PUT', `/api/songs/${kid.id}`, { url: 'https://youtu.be/dQw4w9WgXcQ' });
  await kid.call('PUT', '/api/pet', { species: 'gato' });
  await kid.call('PUT', '/api/pet/look', { name: 'Michi', wear: '' });
  await takeExam(kid.call, 'm1', '2027-01-20');
}

test('borrar a una persona se lleva todo lo suyo, y lo hace solo quien creó la familia', async () => {
  const f = await two();
  await live(f.other);
  assert.ok((await left(f.DB, [f.other.kid.id])) >= 7);
  await f.other.parent('POST', '/api/users', { ...PERSON, role: 'parent', name: 'Otro adulto', code: '700700' });
  const second = f.client();
  await second('POST', '/api/login', { family: 'losnuevos', code: '700700' });
  assert.equal((await second('DELETE', `/api/users/${f.other.kid.id}`)).status, 403);
  assert.equal((await f.other.parent('DELETE', `/api/users/${(await state(f.other.parent)).me.id}`)).status, 400);
  const others = await left(f.DB, f.kids.map((k) => k.id));
  assert.equal((await f.other.parent('DELETE', `/api/users/${f.other.kid.id}`)).status, 200);
  assert.equal(await left(f.DB, [f.other.kid.id]), 0);
  assert.equal(await left(f.DB, f.kids.map((k) => k.id)), others);
  const s = await state(f.other.parent);
  assert.deepEqual([s.kids, s.stars.tasks], [[], []]);
  assert.equal((await f.other.kid.call('GET', '/api/state')).status, 401);
});

test('borrar la familia pide la clave y no deja nada; la primera no se borra', async () => {
  const f = await two();
  await live(f.other);
  await f.other.parent('POST', '/api/goals', { name: 'Meta', stars: 5 });
  const ids = (await state(f.other.parent)).people.map((p) => p.id);
  assert.equal((await f.other.kid.call('DELETE', '/api/family', { code: '700200' })).status, 403);
  for (const code of ['700200', '', undefined]) assert.equal((await f.other.parent('DELETE', '/api/family', { code })).status, 403);
  assert.equal((await f.parent('DELETE', '/api/family', { code: '700100' })).status, 403);
  assert.equal((await f.other.parent('DELETE', '/api/family', { code: '700100' })).status, 200);
  assert.equal(await left(f.DB, ids), 0);
  assert.deepEqual({ ...(await f.DB.prepare('SELECT (SELECT COUNT(*) FROM people) AS p, (SELECT COUNT(*) FROM families) AS f, (SELECT COUNT(*) FROM tasks) AS t, (SELECT COUNT(*) FROM goals) AS g').first()) }, { p: 3, f: 1, t: 0, g: 0 });
  assert.equal((await f.other.parent('GET', '/api/state')).status, 401);
  assert.equal((await state(f.parent)).people.length, 3);
});

test('quien administra ve de las otras familias solo totales, sin nombres', async () => {
  const f = await two();
  await f.other.kid.call('POST', '/api/report', { text: 'TypeError: x', place: 'app.js:1:2' });
  const m = (await f.parent('GET', '/api/monitor')).body;
  assert.deepEqual(m.people.map((p) => p.name), ['Adulto', 'Uno', 'Dos']);
  const [x] = m.families;
  assert.deepEqual([m.families.length, x.user, x.started, x.adults, x.kids], [1, 'losnuevos', 0, 1, 1]);
  assert.deepEqual([m.issues[0].user, m.issues[0].family], [null, 'losnuevos']);
  const text = JSON.stringify(m);
  for (const secret of ['Hijo de los nuevos', 'Nueva"', f.other.kid.id]) assert.ok(!text.includes(secret), secret);
});

test('la mensualidad puede ser otra cosa en lugar de plata', async () => {
  const f = await two();
  const put = (more) => f.other.parent('PUT', '/api/config', { ...DEFAULT_CONFIG, ...more });
  assert.equal((await put({ kind: 'otra', thing: 'minutos de pantalla', base: 600 })).status, 200);
  const { config } = await state(f.other.kid.call);
  assert.deepEqual([config.kind, config.thing, config.base], ['otra', 'minutos de pantalla', 600]);
  for (const bad of [{ kind: 'otra', thing: '' }, { kind: 'otra', thing: '"><b>' }, { kind: 'otra', thing: 'x'.repeat(25) }, { kind: 'otra' }, { kind: 'x' }]) assert.equal((await put(bad)).status, 400, JSON.stringify(bad));
  await put({ kind: 'plata', thing: 'algo' });
  assert.equal((await state(f.other.parent)).config.thing, '');
  // La configuración vieja, guardada sin este dato, sigue valiendo.
  assert.equal((await put({ kind: undefined })).status, 200);
});

test('la propuesta de premios y costos acompaña a lo que recibe cada familia', () => {
  const same = startConfig({ kind: 'plata', base: 50000, day: 5 });
  assert.deepEqual(same.rules, DEFAULT_CONFIG.rules);
  assert.deepEqual(['m1', 'm5'].map((m) => modulePrize(same, m)), [2000, 10000]);
  const screen = startConfig({ kind: 'otra', thing: 'minutos de pantalla', base: 600, day: 1 });
  assert.deepEqual(screen.rules.map((r) => r.amount), [35, 250, 100, 60]);
  assert.deepEqual([screen.kind, screen.thing, screen.day, modulePrize(screen, 'm1')], ['otra', 'minutos de pantalla', 1, 25]);
  for (const base of [1, 3, 20, 777, 1e6]) assert.ok(startConfig({ kind: 'otra', thing: 'x', base, day: 1 }).rules.every((r) => Number.isInteger(r.amount) && r.amount >= 1 && r.amount <= base), `${base}`);
  // Los minutos no suben con la inflación.
  assert.ok(bases({ ...screen, ipc: { '2026-12': 10, '2027-01': 10 } }).every((b) => b.b === 600));
});
