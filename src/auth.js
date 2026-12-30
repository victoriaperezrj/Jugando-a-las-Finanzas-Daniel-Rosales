import { cleanCode, cleanFamily, isCode } from '../public/code.js';
import { FIRST } from './schema.js';

const COOKIE = '__Host-jf_session';
const DAY = 86_400_000;
const SESSION_DAYS = 180; // desde el último uso
const ITERATIONS = 100_000; // máximo que admite el runtime de Workers
const FREE_ATTEMPTS = 10; // por conexión
const FAMILY_ATTEMPTS = 100; // por familia y por día, entre todas las conexiones: una clave corta no aguanta que la prueben desde miles a la vez
// Una por familia, y no por persona: con la familia y la clave hay que encontrar a quien entra. Así dos familias pueden usar la misma clave sin enterarse.
const SALT = 'jugando-a-las-finanzas/codigo';

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const encode = (s) => new TextEncoder().encode(s);

export const randomId = () => hex(crypto.getRandomValues(new Uint8Array(12)));
export const randomToken = () => hex(crypto.getRandomValues(new Uint8Array(32)));
export const sha256 = async (text) => hex(await crypto.subtle.digest('SHA-256', encode(text)));

export async function hashCode(code, family) {
  const salt = family === FIRST ? SALT : `${SALT}/${family}`;
  const key = await crypto.subtle.importKey('raw', encode(code), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: encode(salt), iterations: ITERATIONS }, key, 256));
}

export function sameText(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

const cookie = (token, maxAge) => `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;
export const clearCookie = () => cookie('', 0);

function readToken(request) {
  const m = (request.headers.get('cookie') ?? '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([a-f0-9]{64})`));
  return m ? m[1] : null;
}

/** Devuelve { me, family, session } si hay una sesión abierta, o {}. */
export async function currentUser(request, db, now) {
  const token = readToken(request);
  if (!token) return {};
  const hash = await sha256(token);
  const row = await db
    .prepare('SELECT p.id, p.role, p.name, p.id = (SELECT owner_id FROM install) AS admin, p.family_id, s.expires_at FROM sessions s JOIN people p ON p.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?')
    .bind(hash, now)
    .first();
  if (!row) return {};
  const { expires_at: expires, family_id: family, ...me } = row;
  return { me, family, session: { token, hash, expires } };
}

/** Mientras se use la app no vuelve a pedir la clave: una vez por día corre el vencimiento. Devuelve la cookie nueva o null. */
export async function renewSession(db, session, now) {
  const until = now + SESSION_DAYS * DAY;
  if (session.expires > until - DAY) return null;
  await db.prepare('UPDATE sessions SET expires_at = ? WHERE token_hash = ?').bind(until, session.hash).run();
  return cookie(session.token, (SESSION_DAYS * DAY) / 1000);
}

export async function openSession(db, userId, now) {
  const token = randomToken();
  const maxAge = SESSION_DAYS * DAY;
  await db.batch([
    db.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(now),
    db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').bind(await sha256(token), userId, now + maxAge),
  ]);
  return cookie(token, maxAge / 1000);
}

export async function closeSession(request, db) {
  const token = readToken(request);
  if (token) await db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256(token)).run();
}

/** Identifica la conexión sin guardar la IP. En IPv6 cada casa recibe un bloque entero, así que cuenta el bloque (/64). */
function connection(request) {
  const ip = request.headers.get('cf-connecting-ip') ?? '';
  if (!ip.includes(':')) return sha256(ip);
  const [head, tail] = ip.split('::');
  const start = head.split(':').filter(Boolean);
  const end = tail?.split(':').filter(Boolean) ?? [];
  const groups = tail === undefined ? start : [...start, ...Array(Math.max(0, 8 - start.length - end.length)).fill('0'), ...end];
  return sha256(groups.slice(0, 4).map((g) => parseInt(g, 16)).join(':'));
}

/** Cuántas familias se intentaron crear hoy desde esta conexión. Devuelve false si ya fueron demasiadas. */
export async function canSignUp(request, db, now, max) {
  const r = await db
    .prepare('INSERT INTO tries (who, failed, locked_until, last_at) VALUES (?1, 1, 0, ?2) ON CONFLICT (who) DO UPDATE SET failed = CASE WHEN last_at <= ?2 - ?3 THEN 1 ELSE failed + 1 END, last_at = ?2 WHERE failed < ?4 OR last_at <= ?2 - ?3')
    .bind(`alta:${await connection(request)}`, now, DAY, max)
    .run();
  return r.meta.changes > 0;
}

/** Devuelve { person } si la clave es de alguien de esa familia, o { error, status, retryInSeconds? }. Sin familia, busca en la primera. */
export async function findByCode(request, db, typed, now) {
  const user = typeof typed.family === 'string' ? cleanFamily(typed.family) : '';
  const wrong = {
    status: 401,
    error: user
      ? 'El usuario de la familia o la clave no son correctos. Si no te los acordás, preguntale a un adulto de tu casa.'
      : 'Esa clave no es correcta. Si tu familia tiene usuario, escribilo también.',
  };
  const code = typeof typed.code === 'string' ? cleanCode(typed.code) : '';
  if (!isCode(code)) return wrong;
  // Una familia que no existe sigue el mismo camino que una clave equivocada: no se avisa cuál de las dos falló.
  const family = user ? ((await db.prepare('SELECT id FROM families WHERE user = ?').bind(user).first())?.id ?? `no:${user}`) : FIRST;
  const who = await connection(request);
  const all = `familia:${family}:${new Date(now).toISOString().slice(0, 10)}`;
  // Contar el intento y bloquear es una sola operación: muchos pedidos en paralelo no consiguen intentos de más.
  // Desde el décimo error, la espera se duplica: 30 s, 1 min, 2 min… hasta 1 hora. La cuenta vuelve a cero tras un día sin errores.
  const [, , counted] = await db.batch([
    db.prepare('DELETE FROM tries WHERE last_at <= ?').bind(now - DAY),
    // Primero la cuenta de la familia. Una conexión en espera no la mueve: si no, una sola podría dejar a todos afuera.
    db
      .prepare(
        `INSERT INTO tries (who, failed, locked_until, last_at)
         SELECT ?1, 1, 0, ?3 WHERE NOT EXISTS (SELECT 1 FROM tries WHERE who = ?2 AND locked_until > ?3)
         ON CONFLICT (who) DO UPDATE SET failed = MIN(failed + 1, ${FAMILY_ATTEMPTS + 1}), last_at = ?3`,
      )
      .bind(all, who, now),
    db
      .prepare(
        `INSERT INTO tries (who, failed, locked_until, last_at)
         SELECT ?1, 1, 0, ?2 WHERE COALESCE((SELECT failed FROM tries WHERE who = ?3), 0) <= ${FAMILY_ATTEMPTS}
         ON CONFLICT (who) DO UPDATE SET failed = failed + 1, last_at = ?2,
           locked_until = CASE WHEN failed + 1 >= ${FREE_ATTEMPTS} THEN ?2 + MIN(30000 << MIN(failed + 1 - ${FREE_ATTEMPTS}, 7), 3600000) ELSE 0 END
         WHERE locked_until <= ?2`,
      )
      .bind(who, now, all),
  ]);
  if (!counted.meta.changes) {
    const until = (await db.prepare('SELECT locked_until FROM tries WHERE who = ?').bind(who).first())?.locked_until ?? 0;
    if (until > now) return { status: 429, error: 'Demasiados intentos. Esperá un rato antes de volver a probar.', retryInSeconds: Math.ceil((until - now) / 1000) };
    return { status: 429, error: 'Hubo demasiados intentos en el día y la entrada de esta familia está en pausa. Quien ya está adentro sigue normal; probá mañana.' };
  }
  const person = await db.prepare('SELECT id, name FROM people WHERE code_hash = ? AND family_id = ?').bind(await hashCode(code, family), family).first();
  if (!person) return wrong;
  // Se descuenta solo este intento: si entrar borrara la cuenta, con una clave propia se podrían probar los demás sin límite.
  await db.prepare('UPDATE tries SET failed = failed - 1, locked_until = 0 WHERE who IN (?, ?)').bind(who, all).run();
  return { person };
}
