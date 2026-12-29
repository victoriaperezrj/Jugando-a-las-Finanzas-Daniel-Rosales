import { cleanCode, isCode } from '../public/code.js';

const COOKIE = '__Host-jf_session';
const DAY = 86_400_000;
const SESSION_DAYS = 180; // desde el último uso
const ITERATIONS = 100_000; // máximo que admite el runtime de Workers
const FREE_ATTEMPTS = 10; // por conexión
const DAILY_ATTEMPTS = 200; // entre todas: una clave corta no aguanta que la prueben desde miles de conexiones a la vez
// La misma para todos, a propósito: la clave es lo único que se escribe, así que tiene que alcanzar para encontrar a la persona.
const SALT = 'jugando-a-las-finanzas/codigo';

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const encode = (s) => new TextEncoder().encode(s);

export const randomId = () => hex(crypto.getRandomValues(new Uint8Array(12)));
export const randomToken = () => hex(crypto.getRandomValues(new Uint8Array(32)));
export const sha256 = async (text) => hex(await crypto.subtle.digest('SHA-256', encode(text)));

export async function hashCode(code) {
  const key = await crypto.subtle.importKey('raw', encode(code), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: encode(SALT), iterations: ITERATIONS }, key, 256));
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

/** Devuelve { me, session } si hay una sesión abierta, o {}. */
export async function currentUser(request, db, now) {
  const token = readToken(request);
  if (!token) return {};
  const hash = await sha256(token);
  const row = await db
    .prepare('SELECT p.id, p.role, p.name, p.id = (SELECT owner_id FROM install) AS admin, s.expires_at FROM sessions s JOIN people p ON p.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?')
    .bind(hash, now)
    .first();
  if (!row) return {};
  const { expires_at: expires, ...me } = row;
  return { me, session: { token, hash, expires } };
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

/** Devuelve { person } si la clave es de alguien, o { error, status, retryInSeconds? }. */
export async function findByCode(request, db, typed, now) {
  const wrong = { status: 401, error: 'Esa clave no es correcta. Si no te la acordás, pedile a un adulto que te ponga una nueva.' };
  const code = typeof typed === 'string' ? cleanCode(typed) : '';
  if (!isCode(code)) return wrong;
  const who = await connection(request);
  // Contar el intento y bloquear es una sola operación: muchos pedidos en paralelo no consiguen intentos de más.
  // Desde el décimo error, la espera se duplica: 30 s, 1 min, 2 min… hasta 1 hora. La cuenta vuelve a cero tras un día sin errores.
  const [, counted] = await db.batch([
    db.prepare('DELETE FROM tries WHERE last_at <= ?').bind(now - DAY),
    db
      .prepare(
        `INSERT INTO tries (who, failed, locked_until, last_at)
         SELECT ?1, 1, 0, ?2 WHERE (SELECT COALESCE(SUM(failed), 0) FROM tries) < ${DAILY_ATTEMPTS}
         ON CONFLICT (who) DO UPDATE SET failed = failed + 1, last_at = ?2,
           locked_until = CASE WHEN failed + 1 >= ${FREE_ATTEMPTS} THEN ?2 + MIN(30000 << MIN(failed + 1 - ${FREE_ATTEMPTS}, 7), 3600000) ELSE 0 END
         WHERE locked_until <= ?2`,
      )
      .bind(who, now),
  ]);
  if (!counted.meta.changes) {
    const until = (await db.prepare('SELECT locked_until FROM tries WHERE who = ?').bind(who).first())?.locked_until ?? 0;
    if (until > now) return { status: 429, error: 'Demasiados intentos. Esperá un rato antes de volver a probar.', retryInSeconds: Math.ceil((until - now) / 1000) };
    return { status: 429, error: 'Hubo demasiados intentos en el día y la entrada está en pausa. Quien ya está adentro sigue normal; probá más tarde.' };
  }
  const person = await db.prepare('SELECT id, name FROM people WHERE code_hash = ?').bind(await hashCode(code)).first();
  if (!person) return wrong;
  // Se descuenta solo este intento: si entrar borrara la cuenta, con una clave propia se podrían probar los demás sin límite.
  await db.prepare('UPDATE tries SET failed = failed - 1, locked_until = 0 WHERE who = ?').bind(who).run();
  return { person };
}
