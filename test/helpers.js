import { DatabaseSync } from 'node:sqlite';
import { handle } from '../src/api.js';
import { QUIZ } from '../src/quiz.js';

/** D1 en memoria: la parte de su API que usa el servidor, sobre SQLite real. */
export function fakeD1() {
  const sqlite = new DatabaseSync(':memory:');
  const statement = (sql, args = []) => ({
    bind: (...a) => statement(sql, a),
    first: async () => sqlite.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: sqlite.prepare(sql).all(...args) }),
    run: async () => ({ meta: { changes: Number(sqlite.prepare(sql).run(...args).changes) } }),
  });
  return {
    prepare: (sql) => statement(sql),
    async batch(list) {
      sqlite.exec('BEGIN');
      try {
        const out = [];
        for (const s of list) out.push(await s.run());
        sqlite.exec('COMMIT');
        return out;
      } catch (e) {
        sqlite.exec('ROLLBACK');
        throw e;
      }
    },
  };
}

export function app(env = {}) {
  const ctx = { DB: fakeD1(), SETUP_CODE: 'codigo-de-prueba', ...env };
  const clock = { now: Date.parse('2027-01-20T15:00:00Z') };
  const client = () => {
    let cookie = '';
    return async (method, path, body, headers = {}) => {
      const res = await handle(
        new Request(`https://app.test${path}`, {
          method,
          headers: { cookie, ...(method !== 'GET' && { 'x-jf': '1' }), ...headers },
          body: method === 'GET' ? undefined : JSON.stringify(body ?? {}),
        }),
        ctx,
        clock.now,
      );
      const set = res.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0];
      return { status: res.status, body: await res.json(), set };
    };
  };
  return { client, clock };
}

export const PARENT = { code: 'codigo-de-prueba', name: 'Adulto', username: 'adulto', secret: 'clave-larga-1' };

/** App ya configurada con un padre y dos hijos, todos con la sesión abierta. */
export async function family() {
  const a = app();
  const parent = a.client();
  await parent('POST', '/api/setup', PARENT);
  const kids = [];
  for (const [i, name] of ['Uno', 'Dos'].entries()) {
    const secret = `12345${i}`;
    const { body } = await parent('POST', '/api/users', { role: 'kid', name, username: `hijo${i}`, secret });
    const call = a.client();
    await call('POST', '/api/login', { username: `hijo${i}`, secret });
    kids.push({ id: body.id, call });
  }
  return { ...a, parent, kids };
}

const RIGHT = Object.fromEntries(Object.values(QUIZ).map((x) => [x.q, x.options[0]]));

export async function takeExam(call, module, date, wrong = 0) {
  const { body } = await call('GET', `/api/exams/${module}`);
  const answers = body.questions.map((q, i) => {
    const right = q.options.indexOf(RIGHT[q.q]);
    return i < wrong ? (right + 1) % q.options.length : right;
  });
  return call('POST', `/api/exams/${module}`, { answers, date });
}
