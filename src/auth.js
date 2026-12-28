const COOKIE = '__Host-jf_session';
const SESSION_DAYS = 30;
const ITERATIONS = 100_000; // máximo que admite el runtime de Workers
const FREE_ATTEMPTS = 5;

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const unhex = (s) => new Uint8Array((s.match(/../g) ?? []).map((h) => parseInt(h, 16)));
const encode = (s) => new TextEncoder().encode(s);

export const randomId = () => hex(crypto.getRandomValues(new Uint8Array(12)));
export const randomToken = () => hex(crypto.getRandomValues(new Uint8Array(32)));
export const sha256 = async (text) => hex(await crypto.subtle.digest('SHA-256', encode(text)));

async function derive(secret, saltHex) {
  const key = await crypto.subtle.importKey('raw', encode(secret), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: unhex(saltHex), iterations: ITERATIONS }, key, 256));
}

export function sameText(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function hashSecret(secret) {
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
  return { salt, hash: await derive(secret, salt) };
}

const cookie = (token, maxAge) => `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;
export const clearCookie = () => cookie('', 0);

function readToken(request) {
  const m = (request.headers.get('cookie') ?? '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([a-f0-9]{64})`));
  return m ? m[1] : null;
}

export async function currentUser(request, db, now) {
  const token = readToken(request);
  if (!token) return null;
  return db
    .prepare('SELECT u.id, u.role, u.username, u.name FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?')
    .bind(await sha256(token), now)
    .first();
}

export async function openSession(db, userId, now) {
  const token = randomToken();
  const maxAge = SESSION_DAYS * 86_400;
  await db.batch([
    db.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(now),
    db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').bind(await sha256(token), userId, now + maxAge * 1000),
  ]);
  return cookie(token, maxAge);
}

export async function closeSession(request, db) {
  const token = readToken(request);
  if (token) await db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256(token)).run();
}

/** Devuelve { user } si entró, o { error, status, retryInSeconds? }. */
export async function login(db, username, secret, now) {
  const wrong = { status: 401, error: 'Usuario o clave incorrectos.' };
  const u = await db.prepare('SELECT * FROM users WHERE username = ?').bind(username).first();
  if (!u) {
    await derive(secret, '00'.repeat(16)); // mismo tiempo de respuesta exista o no el usuario
    return wrong;
  }
  // Contar el intento y bloquear es una sola operación: muchos pedidos en paralelo no consiguen intentos de más.
  // Desde el quinto error seguido, la espera se duplica: 30 s, 1 min, 2 min… hasta 1 hora.
  const counted = await db
    .prepare(
      `UPDATE users SET failed = failed + 1,
         locked_until = CASE WHEN failed + 1 >= ${FREE_ATTEMPTS} THEN ?1 + MIN(30000 << MIN(failed + 1 - ${FREE_ATTEMPTS}, 7), 3600000) ELSE 0 END
       WHERE id = ?2 AND locked_until <= ?1 RETURNING failed`,
    )
    .bind(now, u.id)
    .first();
  if (!counted) {
    const { locked_until: until } = await db.prepare('SELECT locked_until FROM users WHERE id = ?').bind(u.id).first();
    return { status: 429, error: 'Demasiados intentos. Esperá un rato antes de volver a probar.', retryInSeconds: Math.max(1, Math.ceil((until - now) / 1000)) };
  }
  if (!sameText(await derive(secret, u.salt), u.hash)) return wrong;
  await db.prepare('UPDATE users SET failed = 0, locked_until = 0 WHERE id = ?').bind(u.id).run();
  return { user: u };
}
