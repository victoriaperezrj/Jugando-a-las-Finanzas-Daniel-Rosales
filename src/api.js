import { calc, nextIndex, modulePrize, DEFAULT_CONFIG, MODULE_IDS } from '../public/calc.js';
import { SPECIES, isDue } from '../public/stars.js';
import MANIFEST from '../public/manifest.js';
import { ensureSchema } from './schema.js';
import { clearCookie, closeSession, currentUser, hashSecret, login, openSession, randomId, randomToken, sameText, sha256 } from './auth.js';
import { grade, questions } from './exam.js';
import * as check from './validate.js';

const MAX_BODY = 50_000;
const VISIT_GAP = 5 * 60_000; // sin actividad por más de 5 minutos, el próximo uso cuenta como otra visita

const json = (data, status = 200, headers = {}) => Response.json(data, { status, headers: { 'cache-control': 'no-store', ...headers } });
const fail = (status, error, extra = {}) => json({ error, ...extra }, status);

/** Fecha de hoy en Argentina: el servidor corre en UTC y a la noche ya estaría en el día siguiente. */
export const todayAR = (now) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(now);

async function readBody(request) {
  const raw = await request.text();
  if (raw.length > MAX_BODY) throw new check.BadRequest('El pedido es demasiado grande.');
  try {
    const body = JSON.parse(raw);
    if (body && typeof body === 'object') return body;
  } catch {}
  throw new check.BadRequest('Pedido no válido.');
}

const all = async (stmt) => (await stmt.all()).results;

async function loadConfig(db) {
  const row = await db.prepare('SELECT data FROM config WHERE id = 1').first();
  return row ? JSON.parse(row.data) : structuredClone(DEFAULT_CONFIG);
}

const loadKid = (db, id) => db.prepare("SELECT id, name FROM users WHERE id = ? AND role = 'kid'").bind(String(id)).first();

async function kidData(db, kidId) {
  const [events, attempts, payments] = await Promise.all([
    all(db.prepare('SELECT id, kid_id AS kid, name, type, amount, unit, qty, date, note, created_at AS ts FROM events WHERE kid_id = ?').bind(kidId)),
    all(db.prepare('SELECT id, kid_id AS kid, module, date, pct, status, prize, created_at AS ts FROM attempts WHERE kid_id = ? ORDER BY created_at').bind(kidId)),
    all(db.prepare('SELECT kid_id AS kid, month, amount, base, paid_at AS ts FROM payments WHERE kid_id = ?').bind(kidId)),
  ]);
  return { events, attempts, payments };
}

const isPassed = (attempts, module) => attempts.some((a) => a.module === module && (a.status === 'approved' || a.status === 'pending'));

async function trackVisit(db, userId, now) {
  const res = await db
    .prepare('UPDATE visits SET last_at = ? WHERE id = (SELECT id FROM visits WHERE user_id = ? ORDER BY last_at DESC LIMIT 1) AND last_at > ?')
    .bind(now, userId, now - VISIT_GAP)
    .run();
  if (!res.meta.changes) await db.prepare('INSERT INTO visits (user_id, started_at, last_at) VALUES (?, ?, ?)').bind(userId, now, now).run();
}

const DAY = 86_400_000;
const MAX_TASKS = 60;
const loadTasks = (db) => all(db.prepare('SELECT id, kid_id AS kid, name, icon, moment, stars, days FROM tasks WHERE active = 1 ORDER BY created_at, rowid'));

/** Tareas, estrellas y mascotas. La meta es de toda la familia: su avance suma lo de todos los hijos. */
async function starsState(db, kidIds, today) {
  const weekAgo = new Date(Date.parse(today) - 6 * DAY).toISOString().slice(0, 10);
  const mine = (rows) => rows.filter((r) => kidIds.includes(r.kid));
  const [tasks, done, week, totals, pets, goal, achieved] = await Promise.all([
    loadTasks(db),
    all(db.prepare('SELECT kid_id AS kid, task_id AS task FROM done WHERE date = ?').bind(today)),
    all(db.prepare('SELECT kid_id AS kid, date, SUM(stars) AS stars FROM done WHERE date >= ? GROUP BY kid_id, date').bind(weekAgo)),
    all(db.prepare('SELECT kid_id AS kid, SUM(stars) AS stars FROM done GROUP BY kid_id')),
    all(db.prepare('SELECT kid_id AS kid, species FROM pets')),
    db
      .prepare("SELECT g.id, g.name, g.stars, (SELECT COALESCE(SUM(d.stars), 0) FROM done d WHERE d.created_at >= g.created_at) AS got FROM goals g WHERE g.status = 'active'")
      .first(),
    all(db.prepare("SELECT name FROM goals WHERE status = 'achieved' ORDER BY created_at DESC LIMIT 5")),
  ]);
  return {
    tasks: tasks.filter((t) => !t.kid || kidIds.includes(t.kid)),
    done: mine(done),
    week: mine(week),
    totals: mine(totals),
    pets: mine(pets),
    goal,
    achieved: achieved.map((g) => g.name),
  };
}

async function state(db, me, now) {
  await trackVisit(db, me.id, now);
  const parent = me.role === 'parent';
  const people = await all(db.prepare('SELECT id, role, username, name FROM users ORDER BY rowid'));
  const kids = people.filter((u) => u.role === 'kid' && (parent || u.id === me.id));
  const data = await Promise.all(kids.map((k) => kidData(db, k.id)));
  return {
    me,
    today: todayAR(now),
    config: await loadConfig(db),
    // La posición define el color, así cada hijo ve siempre el mismo.
    kids: kids.map((k) => ({ id: k.id, name: k.name, color: people.filter((u) => u.role === 'kid').findIndex((u) => u.id === k.id) })),
    events: data.flatMap((d) => d.events),
    attempts: data.flatMap((d) => d.attempts),
    payments: data.flatMap((d) => d.payments),
    stars: await starsState(db, kids.map((k) => k.id), todayAR(now)),
    ...(parent && {
      people,
      familyLink: (await db.prepare('SELECT token FROM family_link').first())?.token ?? null,
      invite: (await db.prepare('SELECT expires_at FROM invite WHERE expires_at > ?').bind(now).first())?.expires_at ?? null,
      visits: await all(db.prepare('SELECT user_id AS user, started_at AS start, last_at AS last FROM visits ORDER BY last_at DESC LIMIT 60')),
    }),
  };
}

/** Con `invite`, el usuario se crea solo si esa invitación todavía existe. */
async function createUser(db, role, body, now, invite = null) {
  const user = { id: randomId(), role, name: check.text(body.name, 'Nombre', 40), username: check.username(body.username) };
  const { salt, hash } = await hashSecret(check.secret(body.secret, role));
  const insert = db
    .prepare(
      `INSERT INTO users (id, role, username, name, salt, hash, created_at)
       SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7 WHERE ?8 IS NULL OR EXISTS (SELECT 1 FROM invite WHERE token_hash = ?8)`,
    )
    .bind(user.id, role, user.username, user.name, salt, hash, now, invite);
  return { user, insert };
}

const isDuplicate = (e) => /UNIQUE|PRIMARY KEY/i.test(String(e?.message));

const INVITE_DAYS = 7;
const inviteGone = () => fail(410, 'Esta invitación ya se usó o venció. Pedí una nueva.');

async function inviteHash(db, token, now) {
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) return null;
  const hash = await sha256(token);
  return (await db.prepare('SELECT 1 FROM invite WHERE token_hash = ? AND expires_at > ?').bind(hash, now).first()) ? hash : null;
}

const publicRoutes = {
  'GET /api/session': async ({ db, env, me }) => {
    if (me) return json({ state: 'signed-in', name: me.name, role: me.role });
    const installed = await db.prepare('SELECT 1 FROM install').first();
    return json({ state: installed ? 'signed-out' : 'setup', canSetup: !!env.SETUP_CODE });
  },

  'POST /api/setup': async ({ db, env, body, now }) => {
    if (await db.prepare('SELECT 1 FROM install').first()) return fail(409, 'La app ya está configurada. Entrá con tu usuario.');
    if (!env.SETUP_CODE) return fail(503, 'Falta cargar SETUP_CODE en Cloudflare.');
    if (typeof body.code !== 'string' || !sameText(await sha256(body.code), await sha256(env.SETUP_CODE))) return fail(403, 'El código de instalación no es correcto.');
    const { user, insert } = await createUser(db, 'parent', body, now);
    try {
      await db.batch([db.prepare('INSERT INTO install (id, owner_id) VALUES (1, ?)').bind(user.id), insert]);
    } catch (e) {
      if (isDuplicate(e)) return fail(409, 'La app ya está configurada. Entrá con tu usuario.');
      throw e;
    }
    return json({ ok: true }, 200, { 'set-cookie': await openSession(db, user.id, now) });
  },

  // Con el link de la familia, los chicos eligen su nombre y después ponen el PIN. Sin el link no se muestra ningún nombre.
  'POST /api/family': async ({ db, body }) => {
    const token = typeof body.token === 'string' ? body.token : '';
    if (!(await db.prepare('SELECT 1 FROM family_link WHERE token = ?').bind(token).first())) return fail(410, 'El link de los chicos cambió. Pedile el nuevo a un adulto.');
    return json({ kids: await all(db.prepare("SELECT u.username, u.name, p.species FROM users u LEFT JOIN pets p ON p.kid_id = u.id WHERE u.role = 'kid' ORDER BY u.rowid")) });
  },

  // Hace que el ícono agregado a la pantalla de inicio conserve el link de la familia (en iPhone no comparte datos con Safari).
  'GET /api/manifest/:id': async ({ id }) => json({ ...MANIFEST, start_url: `/#familia=${id}` }, 200, { 'content-type': 'application/manifest+json' }),

  'POST /api/invite': async ({ db, body, now }) => ((await inviteHash(db, body.token, now)) ? json({ ok: true }) : inviteGone()),

  // Quien trae una invitación vigente crea su propia cuenta de adulto.
  'POST /api/join': async ({ db, body, now }) => {
    const hash = await inviteHash(db, body.token, now);
    if (!hash) return inviteGone();
    const { user, insert } = await createUser(db, 'parent', body, now, hash);
    try {
      // Las dos operaciones van juntas: si el usuario está repetido, la invitación sigue sirviendo.
      const [created] = await db.batch([insert, db.prepare('DELETE FROM invite WHERE token_hash = ?').bind(hash)]);
      if (!created.meta.changes) return inviteGone();
    } catch (e) {
      if (isDuplicate(e)) return fail(409, 'Ese usuario ya existe. Elegí otro.');
      throw e;
    }
    return json({ ok: true }, 201, { 'set-cookie': await openSession(db, user.id, now) });
  },

  'POST /api/login': async ({ db, body, now }) => {
    if (typeof body.username !== 'string' || typeof body.secret !== 'string' || body.secret.length > 200) return fail(401, 'Usuario o clave incorrectos.');
    const r = await login(db, body.username.trim().toLowerCase(), body.secret, now);
    if (!r.user) return fail(r.status, r.error, r.retryInSeconds ? { retryInSeconds: r.retryInSeconds } : {});
    return json({ ok: true }, 200, { 'set-cookie': await openSession(db, r.user.id, now) });
  },

  'POST /api/logout': async ({ db, request }) => {
    await closeSession(request, db);
    return json({ ok: true }, 200, { 'set-cookie': clearCookie() });
  },
};

const userRoutes = {
  'GET /api/state': async ({ db, me, now }) => json(await state(db, me, now)),

  // Se marca y se desmarca solo el día de hoy. Un hijo, lo suyo; un adulto, lo de cualquiera.
  'POST /api/done': async ({ db, me, body, now }) => {
    const kid = await doneKid(db, me, body);
    const date = todayAR(now);
    const task = (await loadTasks(db)).find((t) => t.id === body.task);
    if (!kid || !task || !isDue(task, kid.id, date)) return fail(400, 'Esa tarea no es para hoy.');
    await db.prepare('INSERT OR IGNORE INTO done (kid_id, task_id, date, stars, created_at) VALUES (?, ?, ?, ?, ?)').bind(kid.id, task.id, date, task.stars, now).run();
    return json({ ok: true }, 201);
  },

  'DELETE /api/done': async ({ db, me, body, now }) => {
    const kid = await doneKid(db, me, body);
    if (!kid) return fail(400, 'Elegí un hijo.');
    await db.prepare('DELETE FROM done WHERE kid_id = ? AND task_id = ? AND date = ?').bind(kid.id, String(body.task), todayAR(now)).run();
    return json({ ok: true });
  },
};

const doneKid = (db, me, body) => loadKid(db, me.role === 'kid' ? me.id : body.kid);

const kidRoutes = {
  'PUT /api/pet': async ({ db, me, body }) => {
    const species = check.oneOf(body.species, 'Mascota', SPECIES);
    await db.prepare('INSERT INTO pets (kid_id, species) VALUES (?, ?) ON CONFLICT (kid_id) DO UPDATE SET species = excluded.species').bind(me.id, species).run();
    return json({ ok: true });
  },

  'GET /api/exams/:id': async ({ db, me, id, now }) => {
    const blocked = await examBlocked(db, me.id, id, now);
    return blocked ?? json({ questions: await questions(me.id, id, todayAR(now)) });
  },

  'POST /api/exams/:id': async ({ db, me, id, body, now }) => {
    const blocked = await examBlocked(db, me.id, id, now);
    if (blocked) return blocked;
    const date = todayAR(now);
    const pct = await grade(me.id, id, date, body.answers);
    // El examen se arma según el día: si empezó antes de medianoche, hay que volver a pedirlo.
    if (pct === null || body.date !== date) return fail(400, 'El examen cambió. Volvé a empezarlo.');
    const cfg = await loadConfig(db);
    const passed = pct >= cfg.passPct;
    const prize = modulePrize(cfg, id);
    try {
      await db
        .prepare('INSERT INTO attempts (id, kid_id, module, date, pct, status, prize, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(randomId(), me.id, id, date, pct, passed ? 'pending' : 'failed', prize, now)
        .run();
    } catch (e) {
      if (isDuplicate(e)) return fail(409, 'Ya rendiste este examen hoy. Podés volver a probar mañana.');
      throw e;
    }
    return json({ pct, passed, prize });
  },
};

async function examBlocked(db, kidId, module, now) {
  const i = MODULE_IDS.indexOf(module);
  if (i < 0) return fail(404, 'Ese módulo no existe.');
  const { attempts } = await kidData(db, kidId);
  if (isPassed(attempts, module)) return fail(409, 'Este módulo ya está aprobado.');
  if (i > 0 && !isPassed(attempts, MODULE_IDS[i - 1])) return fail(403, 'Primero aprobá el nivel anterior.');
  if (attempts.some((a) => a.module === module && a.date === todayAR(now))) return fail(409, 'Ya rendiste este examen hoy. Podés volver a probar mañana.');
  return null;
}

async function kidsExist(db, tasks) {
  for (const id of new Set(tasks.map((t) => t.kid))) if (id && !(await loadKid(db, id))) return false;
  return true;
}

const parentRoutes = {
  'PUT /api/config': async ({ db, body }) => {
    const cfg = check.config(body);
    await db.prepare('INSERT INTO config (id, data) VALUES (1, ?) ON CONFLICT (id) DO UPDATE SET data = excluded.data').bind(JSON.stringify(cfg)).run();
    return json({ ok: true });
  },

  'POST /api/events': async ({ db, me, body, now }) => {
    const kid = await loadKid(db, body.kid);
    // Nombre y monto salen de la regla guardada, no de lo que mande el navegador.
    const rule = (await loadConfig(db)).rules.find((r) => r.id === body.rule);
    if (!kid || !rule) return fail(400, 'Elegí un hijo y una regla.');
    await db
      .prepare('INSERT INTO events (id, kid_id, name, type, amount, unit, qty, date, note, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(
        randomId(), kid.id, rule.name, rule.type, rule.amount, rule.unit,
        check.number(body.qty, 'Cantidad', 1, 100, { integer: true }),
        check.dateInYear(body.date),
        check.text(body.note, 'Nota', 140, { optional: true }),
        me.id, now,
      )
      .run();
    return json({ ok: true }, 201);
  },

  'DELETE /api/events/:id': async ({ db, id }) => {
    const r = await db.prepare('DELETE FROM events WHERE id = ?').bind(id).run();
    return r.meta.changes ? json({ ok: true }) : fail(404, 'Ese movimiento ya no existe.');
  },

  'POST /api/payments': async ({ db, body, now }) => {
    const kid = await loadKid(db, body.kid);
    if (!kid) return fail(400, 'Elegí un hijo.');
    const month = check.number(body.month, 'Mes', 0, 11, { integer: true });
    const cfg = await loadConfig(db);
    const d = await kidData(db, kid.id);
    if (month > nextIndex(cfg, todayAR(now))) return fail(400, 'Todavía no llegó esa transferencia.');
    const row = calc(cfg, { ...d, modules: d.attempts.filter((a) => a.status === 'approved') }).rows[month];
    // El padre confirma un monto que vio en pantalla: si cambió mientras tanto, no se registra otro sin avisar.
    if (row.t !== body.amount) return fail(409, 'El monto cambió. Revisalo y volvé a confirmar.');
    const r = await db
      .prepare('INSERT OR IGNORE INTO payments (kid_id, month, amount, base, paid_at) VALUES (?, ?, ?, ?, ?)')
      .bind(kid.id, month, row.t, row.b, now)
      .run();
    return r.meta.changes ? json({ ok: true }, 201) : fail(409, 'Esa transferencia ya estaba marcada.');
  },

  'DELETE /api/payments': async ({ db, body }) => {
    const r = await db.prepare('DELETE FROM payments WHERE kid_id = ? AND month = ?').bind(String(body.kid), Number(body.month)).run();
    return r.meta.changes ? json({ ok: true }) : fail(404, 'Esa transferencia no estaba marcada.');
  },

  'POST /api/attempts/:id': async ({ db, id, body }) => {
    const status = check.oneOf(body.decision, 'Decisión', ['approved', 'rejected']);
    const r = await db.prepare("UPDATE attempts SET status = ? WHERE id = ? AND status = 'pending'").bind(status, id).run();
    return r.meta.changes ? json({ ok: true }) : fail(409, 'Ese examen ya no está pendiente.');
  },

  'POST /api/tasks': async ({ db, body, now }) => {
    if (!Array.isArray(body.tasks) || !body.tasks.length) return fail(400, 'Falta la tarea.');
    const tasks = body.tasks.map(check.task);
    if ((await loadTasks(db)).length + tasks.length > MAX_TASKS) return fail(400, `Hasta ${MAX_TASKS} tareas.`);
    if (!(await kidsExist(db, tasks))) return fail(400, 'Ese hijo no existe.');
    await db.batch(
      tasks.map((t) =>
        db
          .prepare('INSERT INTO tasks (id, kid_id, name, icon, moment, stars, days, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
          .bind(randomId(), t.kid, t.name, t.icon, t.moment, t.stars, t.days, now),
      ),
    );
    return json({ ok: true }, 201);
  },

  'PUT /api/tasks/:id': async ({ db, id, body }) => {
    const t = check.task(body);
    if (!(await kidsExist(db, [t]))) return fail(400, 'Ese hijo no existe.');
    const r = await db
      .prepare('UPDATE tasks SET kid_id = ?, name = ?, icon = ?, moment = ?, stars = ?, days = ? WHERE id = ? AND active = 1')
      .bind(t.kid, t.name, t.icon, t.moment, t.stars, t.days, id)
      .run();
    return r.meta.changes ? json({ ok: true }) : fail(404, 'Esa tarea ya no existe.');
  },

  'DELETE /api/tasks/:id': async ({ db, id }) => {
    const r = await db.prepare('UPDATE tasks SET active = 0 WHERE id = ? AND active = 1').bind(id).run();
    return r.meta.changes ? json({ ok: true }) : fail(404, 'Esa tarea ya no existe.');
  },

  'POST /api/goals': async ({ db, body, now }) => {
    const name = check.text(body.name, 'Meta', 60);
    const stars = check.number(body.stars, 'Estrellas de la meta', 1, 10_000, { integer: true });
    try {
      await db.prepare('INSERT INTO goals (id, name, stars, created_at) VALUES (?, ?, ?, ?)').bind(randomId(), name, stars, now).run();
    } catch (e) {
      if (isDuplicate(e)) return fail(409, 'Ya hay una meta en marcha.');
      throw e;
    }
    return json({ ok: true }, 201);
  },

  'POST /api/goals/:id': async ({ db, id, body }) => {
    const status = check.oneOf(body.status, 'Estado', ['achieved', 'cancelled']);
    const r = await db.prepare("UPDATE goals SET status = ? WHERE id = ? AND status = 'active'").bind(status, id).run();
    return r.meta.changes ? json({ ok: true }) : fail(409, 'Esa meta ya se cerró.');
  },

  // Crear un link nuevo deja sin efecto el anterior.
  'POST /api/family/link': async ({ db }) => {
    await db.prepare('INSERT OR REPLACE INTO family_link (id, token) VALUES (1, ?)').bind(randomToken()).run();
    return json({ ok: true }, 201);
  },

  'DELETE /api/family/link': async ({ db }) => {
    await db.prepare('DELETE FROM family_link').run();
    return json({ ok: true });
  },

  // El link se muestra una sola vez: en la base queda solo su hash.
  'POST /api/invites': async ({ db, now }) => {
    const token = randomToken();
    await db.prepare('INSERT OR REPLACE INTO invite (id, token_hash, expires_at) VALUES (1, ?, ?)').bind(await sha256(token), now + INVITE_DAYS * DAY).run();
    return json({ token }, 201);
  },

  'DELETE /api/invites': async ({ db }) => {
    await db.prepare('DELETE FROM invite').run();
    return json({ ok: true });
  },

  'POST /api/users': async ({ db, body, now }) => {
    const { user, insert } = await createUser(db, check.oneOf(body.role, 'Tipo de usuario', ['parent', 'kid']), body, now);
    try {
      await insert.run();
    } catch (e) {
      if (isDuplicate(e)) return fail(409, 'Ese usuario ya existe. Elegí otro.');
      throw e;
    }
    return json({ id: user.id }, 201);
  },

  // Cambia nombre y, si viene, la clave o PIN. Un cambio de clave cierra las sesiones abiertas y levanta el bloqueo.
  'PUT /api/users/:id': async ({ db, id, body }) => {
    const u = await db.prepare('SELECT id, role FROM users WHERE id = ?').bind(id).first();
    if (!u) return fail(404, 'Ese usuario no existe.');
    const steps = [db.prepare('UPDATE users SET name = ? WHERE id = ?').bind(check.text(body.name, 'Nombre', 40), id)];
    if (body.secret) {
      const { salt, hash } = await hashSecret(check.secret(body.secret, u.role));
      steps.push(
        db.prepare('UPDATE users SET salt = ?, hash = ?, failed = 0, locked_until = 0 WHERE id = ?').bind(salt, hash, id),
        db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(id),
      );
    }
    await db.batch(steps);
    return json({ ok: true });
  },
};

function match(routes, method, path) {
  const exact = routes[`${method} ${path}`];
  if (exact) return { run: exact };
  const m = path.match(/^(\/api\/[a-z]+)\/([A-Za-z0-9]+)$/);
  const run = m && routes[`${method} ${m[1]}/:id`];
  return run ? { run, id: m[2] } : null;
}

export async function handle(request, env, now = Date.now()) {
  const db = env.DB;
  const url = new URL(request.url);
  const method = request.method;
  if (method !== 'GET') {
    // Las escrituras exigen un encabezado propio y el mismo origen: otro sitio no puede dispararlas con la cookie.
    const origin = request.headers.get('origin');
    if (request.headers.get('x-jf') !== '1' || (origin !== null && origin !== url.origin)) return fail(403, 'Origen no permitido.');
  }
  await ensureSchema(db);
  const me = await currentUser(request, db, now);
  const find = (routes) => match(routes, method, url.pathname);

  const open = find(publicRoutes);
  const route = open ?? find(userRoutes) ?? find(kidRoutes) ?? find(parentRoutes);
  if (!route) return fail(404, 'Ruta inexistente.');
  if (!open) {
    if (!me) return fail(401, 'Sesión requerida.');
    if ((find(kidRoutes) && me.role !== 'kid') || (find(parentRoutes) && me.role !== 'parent')) return fail(403, 'No tenés permiso para hacer eso.');
  }
  try {
    const body = method === 'GET' ? null : await readBody(request);
    return await route.run({ request, env, db, me, now, body, id: route.id });
  } catch (e) {
    if (e instanceof check.BadRequest) return fail(400, e.message);
    throw e;
  }
}
