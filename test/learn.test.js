import test from 'node:test';
import assert from 'node:assert/strict';
import { family, takeExam } from './helpers.js';
import { CONCEPTS, ICON, TIPS, answerText, exercise, isRight, isStale, lessonFor, levelOf, nextOf, reviewFor, weakest } from '../public/practice.js';
import { songFrom, songUrls } from '../public/song.js';
import { streakOf } from '../src/api.js';
import { QUIZ } from '../src/quiz.js';

const TODAY = '2027-01-20';
const DAY = 86_400_000;
let n = 0;
const answer = (id, ok) => {
  const ex = exercise(id);
  return { id, uid: `prueba-${++n}`, pick: ok ? ex.right : ex.options ? ex.options.find((o) => o !== ex.right) : '1' };
};
const practice = (kid, answers) => kid.call('POST', '/api/practice', { answers });
const learned = async (who, id) => (await who('GET', '/api/state')).body.learn[id];

test('cada tema tiene lección completa, dibujo y consejo, y sus preguntas no son las del examen', () => {
  const exam = new Set(Object.values(QUIZ).map((x) => x.q));
  for (const c of CONCEPTS) {
    assert.ok(ICON[c] && TIPS[c], c);
    for (let i = 0; i < 40; i++) {
      const level = ['nuevo', 'cuesta', 'camino', 'firme'][i % 4];
      const ids = lessonFor(c, level);
      assert.ok(ids.length === 5 && new Set(ids).size === ids.length, c);
      for (const id of ids) {
        const ex = exercise(id);
        assert.ok(ex.q && ex.why && ex.right && !exam.has(ex.q), id);
        assert.ok(isRight(ex, ex.right), id);
        if (ex.options) assert.ok(ex.options.includes(ex.right) && new Set(ex.options).size === ex.options.length, id);
        else assert.match(ex.right, /^[1-9]\d*$/, `${id}: ${ex.q}`);
      }
    }
  }
  for (const bad of ['', 'nada:0', 'deuda:99', 'deuda:~5', 'constructor:0', '__proto__:0', null]) assert.equal(exercise(bad), null, String(bad));
});

test('la lección se adapta: de base si cuesta, con desafíos si ya lo sabe', () => {
  const hard = (level) => Math.max(...Array.from({ length: 20 }, () => lessonFor('meta', level).filter((id) => id.includes('+')).length));
  assert.deepEqual(['nuevo', 'cuesta', 'camino', 'firme'].map(hard), [0, 0, 1, 2]);
  for (let i = 0; i < 50; i++) {
    for (const id of lessonFor('ipc', 'cuesta').filter((x) => x.includes('~'))) assert.ok(+exercise(id).right <= 4160, `${id}: números chicos`);
    assert.match(lessonFor('meta', 'firme')[4], /\+/, 'el desafío va al final');
  }
});

test('el próximo tema: lo que cuesta una vez por día, después lo nuevo y al final refrescar', () => {
  const cards = ['meta', 'deuda', 'ipc'];
  const good = (date) => ({ last: [1, 1, 1, 1, 1], date });
  const bad = (date) => ({ last: [0, 0, 1], date });
  assert.equal(nextOf(cards, {}, TODAY), 'meta');
  assert.equal(nextOf(cards, { meta: good(TODAY), ipc: bad('2027-01-19') }, TODAY), 'ipc');
  assert.equal(nextOf(cards, { meta: good(TODAY), ipc: bad(TODAY) }, TODAY), 'deuda');
  assert.equal(nextOf(cards, { meta: good('2027-01-13'), deuda: good(TODAY), ipc: good(TODAY) }, TODAY), 'meta');
  assert.equal(nextOf(cards, { meta: good('2027-01-14'), deuda: good(TODAY), ipc: good(TODAY) }, TODAY), null);
  assert.deepEqual([isStale(undefined, TODAY), isStale(bad('2026-12-01'), TODAY)], [false, false]);
});

test('en las cuentas no importa cómo se escriba el número', () => {
  const ex = { q: '', right: '5000', unit: '$' };
  for (const pick of ['5000', '$5.000', ' 5 000 ']) assert.ok(isRight(ex, pick), pick);
  for (const pick of ['', '500', '50000']) assert.ok(!isRight(ex, pick), pick);
  assert.deepEqual(['$', 'US$', '%', 'meses'].map((unit) => answerText({ unit }, '5000')), ['$5.000', 'US$ 5.000', '5.000%', '5.000 meses']);
});

test('el nivel de un tema sale de las últimas cinco respuestas', () => {
  const level = (...last) => levelOf({ last });
  assert.deepEqual([levelOf(), level(1), level(0, 0), level(1, 1, 0, 1, 1), level(0, 1, 0, 1, 1), level(0, 0, 1, 1, 0)], ['nuevo', 'camino', 'camino', 'firme', 'camino', 'cuesta']);
});

test('el repaso empieza por lo que más cuesta', () => {
  const got = { inflacion: { last: [0, 0, 1, 0], date: TODAY }, meta: { last: [1, 1, 1, 1, 1], date: '2027-01-01' }, deuda: { last: [1, 0], date: TODAY } };
  const ids = reviewFor(got);
  assert.equal(ids.length, 6);
  assert.equal(exercise(ids[0]).concept, 'inflacion');
  assert.deepEqual(reviewFor({}), []);
  // Después del examen hay una sola respuesta por tema: va primero la que salió mal.
  assert.equal(exercise(reviewFor({ meta: { last: [1], date: TODAY }, deuda: { last: [0], date: TODAY } })[0]).concept, 'deuda');
});

test('los padres ven qué entendió, qué le cuesta y en qué se equivocó', async () => {
  const { parent, kids } = await family();
  const [kid, other] = kids;
  await practice(kid, [answer('inflacion:0', false), answer('inflacion:1', false), answer('inflacion:2', true), answer('meta:~7', false), ...[0, 1, 2, 3].map((i) => answer(`deuda:${i}`, true))]);
  const seen = await learned(parent, kid.id);
  assert.deepEqual(['inflacion', 'deuda'].map((c) => levelOf(seen.concepts[c])), ['cuesta', 'firme']);
  const { miss } = seen.concepts.inflacion;
  assert.equal(miss.right, 'Verdadero');
  assert.equal(miss.pick, 'Falso');
  assert.ok(miss.q && miss.why);
  assert.match(seen.concepts.meta.miss.right, /^\d+ meses$/);
  assert.deepEqual(seen.week, [{ date: TODAY, n: 8, ok: 5 }]);
  // El chico ve su nivel, sin el detalle, y nada de su hermano.
  const own = (await kid.call('GET', '/api/state')).body.learn;
  assert.deepEqual(Object.keys(own), [kid.id]);
  assert.equal(own[kid.id].concepts.inflacion.miss, undefined);
  assert.deepEqual((await learned(parent, other.id)).concepts, {});
});

test('el examen también cuenta en qué se equivocó, solo para los padres', async () => {
  const { parent, kids } = await family();
  await takeExam(kids[0].call, 'm1', TODAY, 2);
  const misses = Object.values((await learned(parent, kids[0].id)).concepts).filter((c) => c.miss);
  assert.equal(misses.length, 2);
  assert.ok(misses.every((c) => c.miss.source === 'examen' && c.miss.right !== c.miss.pick));
  assert.ok(!JSON.stringify((await kids[0].call('GET', '/api/state')).body.learn).includes('miss'));
});

test('practicar da estrellas una vez por día, y reenviar no suma dos veces', async () => {
  const { clock, parent, kids } = await family();
  const kid = kids[0];
  const lesson = [0, 1, 2, 3].map((i) => answer(`deuda:${i}`, true));
  assert.deepEqual((await practice(kid, lesson)).body, { stars: 0, streak: 1, right: 4 });
  assert.deepEqual((await practice(kid, lesson)).body, { stars: 0, streak: 1, right: 4 });
  assert.deepEqual((await practice(kid, [answer('meta:0', false)])).body, { stars: 2, streak: 1, right: 4 });
  assert.deepEqual((await practice(kid, [answer('meta:1', true)])).body, { stars: 0, streak: 1, right: 5 });
  assert.equal((await parent('GET', '/api/state')).body.stars.totals[0].stars, 2);
  clock.now += DAY;
  assert.equal((await practice(kid, lesson.map((a) => ({ ...a, uid: `otro-${a.uid}` })))).body.streak, 2);
  assert.equal((await learned(parent, kid.id)).concepts.deuda.last.length, 5, 'guarda solo las últimas cinco');
});

test('la racha perdona una falta por semana', () => {
  assert.equal(streakOf(['2027-01-20', '2027-01-19', '2027-01-17'], TODAY), 3);
  assert.equal(streakOf(['2027-01-20', '2027-01-18', '2027-01-16'], TODAY), 2, 'dos faltas en la misma semana la cortan');
  assert.equal(streakOf(['2027-01-20', '2027-01-17'], TODAY), 1, 'dos días seguidos también');
  assert.equal(streakOf(['20', '18', '17', '16', '15', '14', '13', '11'].map((d) => `2027-01-${d}`), TODAY), 8, 'a la semana vuelve a perdonar');
  assert.equal(streakOf(['2027-01-19', '2027-01-18'], TODAY), 2);
  assert.equal(streakOf(['2027-01-18'], TODAY), 1);
  assert.equal(streakOf(['2027-01-17'], TODAY), 0);
  assert.equal(streakOf([], TODAY), 0);
});

test('la racha en equipo cuenta los días en que practicaron todos, sin decir quién falta', async () => {
  const { parent, kids, clock } = await family();
  const team = async (who) => (await who('GET', '/api/state')).body.team;
  await practice(kids[0], [answer('meta:1', true)]);
  assert.deepEqual(await team(kids[1].call), { kids: 2, today: 1, streak: 0 });
  await practice(kids[1], [answer('meta:1', true)]);
  assert.deepEqual(await team(parent), { kids: 2, today: 2, streak: 1 });
  clock.now += DAY;
  assert.deepEqual(await team(parent), { kids: 2, today: 0, streak: 1 });
});

test('la práctica la corrige el servidor y solo la hacen los hijos', async () => {
  const { parent, kids } = await family();
  assert.equal((await parent('POST', '/api/practice', { answers: [] })).status, 403);
  assert.equal((await kids[0].call('POST', '/api/practice', { answers: 'x' })).status, 400);
  const odd = [null, {}, { id: 'nada:0', uid: 'abcdefgh', pick: 'x' }, { id: 'deuda:0', uid: 'corto', pick: '$200' }, { id: 'deuda:0', uid: 'abcdefgh', pick: 5 }];
  assert.equal((await practice(kids[0], odd)).status, 200);
  await practice(kids[0], [{ ...answer('deuda:0', false), ok: true }]);
  assert.deepEqual((await learned(parent, kids[0].id)).concepts.deuda.last, [0]);
});

test('canción para festejar: solo links de YouTube o Spotify, y cada chico recibe la suya', async () => {
  const id = 'abcDEF_-123';
  for (const url of [`https://www.youtube.com/watch?v=${id}&t=3`, `https://youtu.be/${id}?si=x`, `https://m.youtube.com/watch?v=${id}`, `https://music.youtube.com/watch?v=${id}`, `https://youtube.com/shorts/${id}`]) assert.equal(songFrom(url), `youtube:${id}`, url);
  assert.equal(songFrom(`https://open.spotify.com/intl-es/track/${'a1'.repeat(11)}?si=1`), `spotify:track/${'a1'.repeat(11)}`);
  for (const bad of ['', 'hola', 'javascript:alert(1)', 'https://otro.example/watch?v=abcDEF_-123', 'https://youtube.com.otro.example/watch?v=abcDEF_-123', 'https://youtube.com/watch?v="><script>']) assert.equal(songFrom(bad), null, bad);
  assert.ok(songUrls(`youtube:${id}`).embed.startsWith('https://www.youtube-nocookie.com/embed/'));
  const { parent, kids } = await family();
  const set = (who, url) => who('PUT', `/api/songs/${kids[0].id}`, { url });
  assert.equal((await set(kids[0].call, `https://youtu.be/${id}`)).status, 403);
  assert.equal((await set(parent, 'cualquier cosa')).status, 400);
  assert.equal((await set(parent, `https://youtu.be/${id}`)).status, 200);
  assert.equal((await learned(kids[0].call, kids[0].id)).song, `youtube:${id}`);
  assert.equal((await learned(parent, kids[1].id)).song, null);
  await set(parent, '');
  assert.equal((await learned(parent, kids[0].id)).song, null);
});

test('lo que más le cuesta sale primero, y un error suelto no alcanza', () => {
  const c = (...last) => ({ last });
  assert.deepEqual(weakest({ ipc: c(1, 0, 0, 1, 0), deuda: c(1, 1, 1, 0), inflacion: c(1, 1, 1, 0, 0), meta: c(1, 1, 1, 1, 0), interes: c(0, 0) }), ['ipc', 'inflacion', 'deuda']);
  // Cuentan las últimas cinco: lo que ya mejoró sale de la lista.
  assert.deepEqual(weakest({ ipc: c(1, 1, 1, 1, 1, 0, 0, 0, 0) }), []);
  assert.deepEqual(weakest({}), []);
});
