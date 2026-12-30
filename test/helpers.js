import { DatabaseSync } from 'node:sqlite';
import { sha256 } from '../src/auth.js';
import { handle } from '../src/api.js';
import { QUIZ } from '../src/quiz.js';

/** D1 en memoria: la parte de su API que usa el servidor, sobre SQLite real. */
export function fakeD1() {
  const sqlite = new DatabaseSync(':memory:');
  const now = (sql, args) => ({ meta: { changes: Number(sqlite.prepare(sql).run(...args).changes) } });
  const statement = (sql, args = []) => ({
    bind: (...a) => statement(sql, a),
    first: async () => sqlite.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: sqlite.prepare(sql).all(...args) }),
    run: async () => now(sql, args),
    now: () => now(sql, args),
  });
  return {
    prepare: (sql) => statement(sql),
    async batch(list) {
      sqlite.exec('BEGIN');
      try {
        const out = list.map((s) => s.now()); // sin esperas en el medio: dos pedidos a la vez no se mezclan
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
  const client = (cookie = '') =>
    async (method, path, body, headers = {}) => {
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
  return { client, clock, DB: ctx.DB };
}

export const PARENT = { setup: 'codigo-de-prueba', name: 'Adulto', code: '700100', adult: true };
export const PERSON = { role: 'kid', name: 'Alguien', code: '700900', adult: true };

/** App ya configurada con un padre y dos hijos, todos con la sesión abierta. */
export async function family() {
  const a = app();
  const parent = a.client();
  await parent('POST', '/api/setup', PARENT);
  const kids = [];
  for (const [name, code] of [['Uno', '700200'], ['Dos', '700300']]) {
    const { body } = await parent('POST', '/api/users', { ...PERSON, name, code });
    const call = a.client();
    await call('POST', '/api/login', { code });
    kids.push({ id: body.id, code, call });
  }
  return { ...a, parent, kids };
}

/** Base como la dejó la versión con usuario y clave: un adulto con la sesión abierta y un chico. */
export async function legacyDb() {
  const DB = fakeD1();
  const token = 'ab'.repeat(32);
  await DB.batch(
    [
      `CREATE TABLE users (id TEXT PRIMARY KEY, role TEXT NOT NULL, username TEXT NOT NULL UNIQUE, name TEXT NOT NULL, salt TEXT NOT NULL, hash TEXT NOT NULL,
        failed INTEGER NOT NULL DEFAULT 0, locked_until INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL)`,
      `CREATE TABLE install (id INTEGER PRIMARY KEY CHECK (id = 1), owner_id TEXT NOT NULL)`,
      `CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, expires_at INTEGER NOT NULL)`,
      `INSERT INTO users (id, role, username, name, salt, hash, created_at) VALUES ('viejo1', 'parent', 'anterior', 'Anterior', 's', 'h', 1), ('viejo2', 'kid', 'chico', 'Chico', 's', 'h', 2)`,
      `INSERT INTO install VALUES (1, 'viejo1')`,
      `INSERT INTO sessions VALUES ('${await sha256(token)}', 'viejo1', ${Date.parse('2027-02-01T00:00:00Z')})`,
    ].map((sql) => DB.prepare(sql)),
  );
  return { DB, cookie: `__Host-jf_session=${token}` };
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
