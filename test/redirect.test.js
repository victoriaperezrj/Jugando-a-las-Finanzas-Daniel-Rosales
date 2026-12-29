import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker.js';

const MAIN = 'https://nueva.example';
const ASSETS = { fetch: async () => new Response('la app') };
const get = (url, env = {}, init) => worker.fetch(new Request(url, init), { ASSETS, ...env });

test('la página en workers.dev lleva a la dirección principal sin guardarse en caché', async () => {
  const res = await get('https://app.cuenta.workers.dev/?a=1', { MAIN_URL: MAIN });
  assert.equal(res.status, 302);
  assert.equal(res.headers.get('location'), `${MAIN}/?a=1`);
  assert.equal(res.headers.get('cache-control'), 'no-store');
});

test('no se puede usar la redirección para salir a otro sitio', async () => {
  for (const path of ['//otro.example', '/\\otro.example', '/@otro.example', '/.otro.example']) {
    const res = await get(`https://app.cuenta.workers.dev${path}`, { MAIN_URL: MAIN });
    assert.equal(new URL(res.headers.get('location')).origin, MAIN);
  }
});

test('sin dirección principal, o fuera de workers.dev, se sirve la app', async () => {
  for (const [url, env] of [['https://app.cuenta.workers.dev/', {}], ['http://localhost:8787/', { MAIN_URL: MAIN }], [`${MAIN}/`, { MAIN_URL: MAIN }]]) {
    assert.equal(await (await get(url, env)).text(), 'la app');
  }
});

test('la API no se redirige, para no cortar a quien tiene la app abierta', async () => {
  const res = await get('https://app.cuenta.workers.dev/api/no-existe', { MAIN_URL: MAIN });
  assert.ok(![301, 302, 307, 308].includes(res.status));
});
