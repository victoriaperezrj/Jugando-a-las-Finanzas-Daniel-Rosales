import test from 'node:test';
import assert from 'node:assert/strict';
import { family } from './helpers.js';
import { ALL_DAYS, SPECIES, STAGES, SUGGESTED, WEARS, isDue, stage } from '../public/stars.js';
import { petSvg } from '../public/pets.js';

const TASK = { kid: null, name: 'Hacer mi cama', icon: '🛏️', moment: 'manana', stars: 2, days: ALL_DAYS };
const stars = async (call) => (await call('GET', '/api/state')).body.stars;

async function withTask(extra = {}) {
  const f = await family();
  const task = { ...TASK, ...extra };
  if (extra.kidIndex !== undefined) task.kid = f.kids[extra.kidIndex].id;
  assert.equal((await f.parent('POST', '/api/tasks', { tasks: [task] })).status, 201);
  return { ...f, id: (await stars(f.parent)).tasks[0].id };
}

test('las etapas avanzan con las estrellas', () => {
  assert.deepEqual([0, 9, 10, 59, 60, 5000].map((n) => stage(n).i), [0, 0, 1, 1, 2, 4]);
  assert.equal(stage(4).missing, 6);
  assert.equal(stage(5000).missing, 0);
});

test('hay un dibujo para cada mascota y etapa', () => {
  for (const s of SPECIES) for (const i of STAGES.keys()) assert.match(petSvg(s, i), /^<svg.*<rect/, `${s} ${i}`);
  assert.ok(!SPECIES.some((s) => STAGES.some((_, i) => petSvg(s, i).includes('undefined'))));
});

test('cada accesorio se ve distinto en todas las mascotas', () => {
  for (const s of SPECIES) assert.equal(new Set(['', ...WEARS.map((w) => w.id)].map((w) => petSvg(s, 0, 64, w))).size, WEARS.length + 1, s);
  assert.ok(!petSvg('gato', 4, 64, 'capa').includes('undefined'));
});

test('el nombre es libre y los accesorios se abren practicando, no antes', async () => {
  const { parent, kids } = await family();
  const [k, other] = kids.map((x) => x.call);
  await k('PUT', '/api/pet', { species: 'gato' });
  const look = (body) => k('PUT', '/api/pet/look', body);
  assert.equal((await look({ name: ' Pelusa ', wear: '' })).status, 200);
  assert.equal((await look({ name: 'Pelusa', wear: 'lentes' })).status, 403);
  const answers = Array.from({ length: 10 }, (_, i) => ({ id: 'deuda:+1', pick: 'Pagar la deuda', uid: `respuesta-${i}` }));
  assert.equal((await k('POST', '/api/practice', { answers })).body.right, 10);
  assert.equal((await look({ name: 'Pelusa', wear: 'lentes' })).status, 200);
  assert.deepEqual((await stars(parent)).pets, [{ kid: kids[0].id, species: 'gato', name: 'Pelusa', wear: 'lentes' }]);
  assert.deepEqual((await stars(other)).pets, []);
  for (const bad of [{ name: 'x'.repeat(15) }, { name: 'a', wear: 'corona' }, { name: 3 }]) assert.equal((await look(bad)).status, 400, JSON.stringify(bad));
  assert.equal((await parent('PUT', '/api/pet/look', { name: 'a' })).status, 403);
  // Cambiar de mascota no pierde el nombre ni lo que lleva puesto.
  await k('PUT', '/api/pet', { species: 'panda' });
  assert.deepEqual((await stars(k)).pets[0], { kid: kids[0].id, species: 'panda', name: 'Pelusa', wear: 'lentes' });
});

test('una tarea se muestra solo a quien le toca y en sus días', () => {
  const t = { kid: 'a', days: 1 << 3 }; // miércoles
  assert.deepEqual([isDue(t, 'a', '2027-01-20'), isDue(t, 'a', '2027-01-21'), isDue(t, 'b', '2027-01-20')], [true, false, false]);
});

test('la lista sugerida es válida', async () => {
  const { parent } = await family();
  assert.equal((await parent('POST', '/api/tasks', { tasks: SUGGESTED })).status, 201);
  assert.equal((await stars(parent)).tasks.length, SUGGESTED.length);
});

test('marcar dos veces no duplica estrellas y desmarcar las quita', async () => {
  const { kids, id } = await withTask();
  const k = kids[0].call;
  await k('POST', '/api/done', { task: id });
  await k('POST', '/api/done', { task: id });
  assert.equal((await stars(k)).totals[0].stars, 2);
  await k('DELETE', '/api/done', { task: id });
  assert.deepEqual((await stars(k)).totals, []);
});

test('un hijo marca solo lo suyo aunque mande otro id', async () => {
  const { parent, kids, id } = await withTask();
  await kids[0].call('POST', '/api/done', { task: id, kid: kids[1].id });
  assert.deepEqual((await stars(parent)).done, [{ kid: kids[0].id, task: id }]);
  const other = await stars(kids[1].call);
  assert.deepEqual([other.done, other.totals, other.week], [[], [], []]);
});

test('no se puede marcar una tarea ajena, de otro día o borrada', async () => {
  const own = await withTask({ kidIndex: 1 });
  assert.equal((await own.kids[0].call('POST', '/api/done', { task: own.id })).status, 400);
  assert.deepEqual((await stars(own.kids[0].call)).tasks, []);
  const sunday = await withTask({ days: 1 });
  assert.equal((await sunday.kids[0].call('POST', '/api/done', { task: sunday.id })).status, 400);
  const gone = await withTask();
  await gone.kids[0].call('POST', '/api/done', { task: gone.id });
  await gone.parent('DELETE', `/api/tasks/${gone.id}`);
  assert.equal((await gone.kids[1].call('POST', '/api/done', { task: gone.id })).status, 400);
  assert.equal((await stars(gone.parent)).totals[0].stars, 2, 'lo ganado se conserva');
});

test('al día siguiente la lista arranca de cero y el total se mantiene', async () => {
  const { clock, kids, id } = await withTask();
  await kids[0].call('POST', '/api/done', { task: id });
  clock.now += 86_400_000;
  const s = await stars(kids[0].call);
  assert.deepEqual([s.done.length, s.totals[0].stars, s.week.length], [0, 2, 1]);
});

test('las estrellas no cambian la mensualidad', async () => {
  const { parent, kids, id } = await withTask();
  await kids[0].call('POST', '/api/done', { task: id });
  assert.equal((await parent('POST', '/api/payments', { kid: kids[0].id, month: 1, amount: 50000 })).status, 201);
});

test('la meta familiar suma a todos desde que se crea y hay una sola', async () => {
  const { clock, parent, kids, id } = await withTask();
  await kids[0].call('POST', '/api/done', { task: id });
  clock.now += 86_400_000;
  assert.equal((await parent('POST', '/api/goals', { name: 'Ir al cine', stars: 4 })).status, 201);
  assert.equal((await parent('POST', '/api/goals', { name: 'Otra', stars: 4 })).status, 409);
  for (const k of kids) await k.call('POST', '/api/done', { task: id });
  const { goal } = await stars(kids[0].call);
  assert.deepEqual([goal.name, goal.got], ['Ir al cine', 4]);
  assert.equal((await parent('POST', `/api/goals/${goal.id}`, { status: 'achieved' })).status, 200);
  const after = await stars(kids[1].call);
  assert.deepEqual([after.goal, after.achieved], [null, ['Ir al cine']]);
  assert.equal((await parent('POST', '/api/goals', { name: 'Otra', stars: 4 })).status, 201);
});

test('la mascota la elige el hijo; tareas y metas, solo los adultos', async () => {
  const { parent, kids, id } = await withTask();
  const k = kids[0].call;
  assert.equal((await k('PUT', '/api/pet', { species: 'carpincho' })).status, 200);
  assert.equal((await k('PUT', '/api/pet', { species: 'zorro' })).status, 200);
  assert.equal((await k('PUT', '/api/pet', { species: 'x' })).status, 400);
  assert.deepEqual((await stars(k)).pets, [{ kid: kids[0].id, species: 'zorro', name: '', wear: '' }]);
  assert.equal((await parent('PUT', '/api/pet', { species: 'gato' })).status, 403);
  for (const [m, p] of [['POST', '/api/tasks'], ['PUT', `/api/tasks/${id}`], ['DELETE', `/api/tasks/${id}`], ['POST', '/api/goals'], ['POST', '/api/goals/x']]) {
    assert.equal((await k(m, p, {})).status, 403, `${m} ${p}`);
  }
});

test('una tarea mal cargada se rechaza', async () => {
  const { parent } = await family();
  for (const bad of [{ name: '' }, { icon: '<b>' }, { moment: 'x' }, { stars: 0 }, { stars: 6 }, { days: 0 }, { kid: 'nadie' }]) {
    assert.equal((await parent('POST', '/api/tasks', { tasks: [{ ...TASK, ...bad }] })).status, 400, JSON.stringify(bad));
  }
});
