import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { handle } from '../src/api.js';
import { family } from './helpers.js';

const read = (f) => readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8');

/** Cuenta las idas y vueltas a la base: lo que se pide junto es una sola. */
function counted(db) {
  let waiting = [];
  let rounds = 0;
  const turn = () =>
    new Promise((go) => {
      if (!waiting.length)
        setTimeout(() => {
          rounds++;
          const now = waiting;
          waiting = [];
          now.forEach((f) => f());
        }, 5);
      waiting.push(go);
    });
  const wrap = (s) => ({ bind: (...a) => wrap(s.bind(...a)), first: () => turn().then(() => s.first()), all: () => turn().then(() => s.all()), run: () => turn().then(() => s.run()), raw: s });
  return { db: { prepare: (sql) => wrap(db.prepare(sql)), batch: (list) => turn().then(() => db.batch(list.map((s) => s.raw))) }, rounds: () => rounds };
}

test('abrir la app son pocas idas y vueltas a la base, aunque el servidor arranque de cero', async () => {
  const f = await family();
  for (const code of ['700100', '700200']) {
    const login = await handle(new Request('https://app.test/api/login', { method: 'POST', headers: { 'x-jf': '1' }, body: JSON.stringify({ code }) }), { DB: f.DB }, f.clock.now);
    const cookie = login.headers.get('set-cookie').split(';')[0];
    const c = counted(f.DB);
    const res = await handle(new Request('https://app.test/api/state', { headers: { cookie } }), { DB: c.db }, f.clock.now);
    assert.equal(res.status, 200);
    assert.ok(c.rounds() <= 4, `${c.rounds()} idas y vueltas`);
  }
});

test('la página pide de entrada todos los archivos que usa, y nada a otro sitio', () => {
  const html = read('index.html');
  const asked = new Set([...html.matchAll(/rel="modulepreload" href="\/([^"]+)"/g)].map((m) => m[1]));
  const used = new Set();
  const follow = (file) => {
    for (const [, next] of read(file).matchAll(/^import .* from '\.\/([^']+)'/gm)) if (!used.has(next)) used.add(next) && follow(next);
  };
  follow('app.js');
  assert.deepEqual([...asked].sort(), [...used].sort());
  assert.doesNotMatch(html + read('styles.css') + read('_headers'), /fonts\.g/);
  for (const [, font] of read('styles.css').matchAll(/url\((letras\/[^)]+)\)/g)) assert.ok(read(font).length > 5000, font);
});
