import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { family } from './helpers.js';

const realFetch = globalThis.fetch;
afterEach(() => (globalThis.fetch = realFetch));

const MIN = 60_000;
/** Hace de las dos páginas: cada una responde un objeto, o falla si es null. */
function pages(first, second = null) {
  const asked = [];
  globalThis.fetch = async (url) => {
    asked.push(new URL(url).hostname);
    const body = url.includes('dolarapi') ? first : second;
    return body ? Response.json(body) : new Response('', { status: 503 });
  };
  return asked;
}
const bolsa = (venta, at) => ({ casa: 'bolsa', compra: venta - 10, venta, fechaActualizacion: new Date(at).toISOString() });
const cripto = (price, at) => ({ mep: { al30: { '24hs': { price, timestamp: at / 1000 } } } });

test('el dólar MEP se guarda, se comparte entre todos y se vuelve a pedir recién a los tres minutos', async () => {
  const { parent, kids, clock, client } = await family();
  assert.equal((await parent('GET', '/api/state')).body.dolar, null);
  const asked = pages(bolsa(1650.456, clock.now - MIN));
  const q = { value: 1650.46, at: clock.now - MIN, source: 'dolarapi.com' };
  assert.deepEqual((await parent('GET', '/api/dolar')).body.dolar, q);
  assert.deepEqual((await client()('GET', '/api/dolar')).body.dolar, q);
  assert.deepEqual((await kids[0].call('GET', '/api/state')).body.dolar, q);
  assert.equal(asked.length, 1);
  clock.now += 3 * MIN;
  pages(bolsa(1660, clock.now));
  const all = await Promise.all([1, 2, 3].map(() => parent('GET', '/api/dolar')));
  assert.equal(all.length, 3);
  assert.equal((await parent('GET', '/api/state')).body.dolar.value, 1660);
});

test('si la primera página falla, trae cualquier cosa o quedó vieja, usa la segunda; si fallan las dos, queda el último valor', async () => {
  const { parent, clock } = await family();
  const get = async () => (await parent('GET', '/api/dolar')).body.dolar;
  const later = () => (clock.now += 3 * MIN);
  pages(null, cripto(1640, clock.now));
  assert.deepEqual([(await get()).value, (await get()).source], [1640, 'criptoya.com']);
  for (const odd of [{}, { venta: '1650' }, bolsa(0, clock.now), bolsa(16500, clock.now), bolsa(1700, clock.now - 9 * 864e5)]) {
    later();
    pages(odd, cripto(1645, clock.now));
    assert.equal((await get()).source, 'criptoya.com', JSON.stringify(odd));
  }
  later();
  pages(null, null);
  assert.equal((await get()).value, 1645);
  // Un rato sin respuesta es normal; un día entero le aparece a quien administra.
  const issues = async () => (await parent('GET', '/api/monitor')).body.issues.filter((x) => /MEP/.test(x.text)).length;
  assert.equal(await issues(), 0);
  clock.now += 2 * 864e5;
  assert.equal((await get()).value, 1645);
  assert.equal(await issues(), 1);
});

test('un adulto puede premiar o multar por algo que no está en las reglas, y deshacerlo', async () => {
  const { parent, kids } = await family();
  const base = { kid: kids[0].id, qty: 1, date: '2027-01-20', note: '' };
  const made = await parent('POST', '/api/events', { ...base, type: 'costo', name: 'Llegó tarde', amount: 1500 });
  assert.equal(made.status, 201);
  const events = async () => (await kids[0].call('GET', '/api/state')).body.events;
  assert.deepEqual((await events()).map((e) => [e.id, e.name, e.type, e.amount]), [[made.body.id, 'Llegó tarde', 'costo', 1500]]);
  for (const bad of [{ type: 'costo', name: '', amount: 5 }, { type: 'otro', name: 'x', amount: 5 }, { type: 'premio', name: 'x', amount: -5 }, { type: 'premio', name: 'x', amount: 0 }, { rule: 'no-existe' }]) {
    assert.equal((await parent('POST', '/api/events', { ...base, ...bad })).status, 400, JSON.stringify(bad));
  }
  assert.equal((await kids[0].call('POST', '/api/events', { ...base, type: 'premio', name: 'x', amount: 5 })).status, 403);
  assert.equal((await parent('DELETE', `/api/events/${made.body.id}`)).status, 200);
  assert.deepEqual(await events(), []);
});
