import { calc, nextIndex, modulePrize, DEFAULT_CONFIG, MODULE_IDS } from '../public/calc.js';
import { SPECIES, WEARS, isDue } from '../public/stars.js';
import { PRACTICE_STARS, answerText, exercise, isRight } from '../public/practice.js';
import { cleanCode } from '../public/code.js';
import { songFrom } from '../public/song.js';
import { FIRST, ensureSchema } from './schema.js';
import { todayAR } from './day.js';
import { freshDolar, lastDolar } from './dolar.js';
import { monitor, saveIssue, saveOpen } from './monitor.js';
import { canSignUp, clearCookie, closeSession, currentUser, findByCode, hashCode, openSession, randomId, renewSession, sameText, sha256 } from './auth.js';
import { grade, questions } from './exam.js';
import { QUIZ } from './quiz.js';
import * as check from './validate.js';

const MAX_BODY = 50_000;
const SIGNUPS = 10; // familias nuevas por conexión y por día
const MAX_FAMILIES = 60; // tope de la etapa de prueba: el registro es abierto y la base es una sola
const MAX_PEOPLE = 20; // por familia
const VISIT_GAP = 5 * 60_000; // sin actividad por más de 5 minutos, el próximo uso cuenta como otra visita

const json = (data, status = 200, headers = {}) => Response.json(data, { status, headers: { 'cache-control': 'no-store', ...headers } });
const fail = (status, error, extra = {}) => json({ error, ...extra }, status);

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

// Cada familia ve y cambia solo lo suyo: toda consulta lleva la familia de quien pregunta, que sale de su sesión y nunca del pedido.
const OURS = 'IN (SELECT id FROM people WHERE family_id = ?)';

const loadFamily = (db, family) => db.prepare('SELECT user, owner_id AS owner, started, config FROM families WHERE id = ?').bind(family).first();
const configOf = (row) => (row?.config ? JSON.parse(row.config) : structuredClone(DEFAULT_CONFIG));
const loadConfig = async (db, family) => configOf(await loadFamily(db, family));

const loadKid = (db, family, id) => db.prepare("SELECT id, name FROM people WHERE id = ? AND family_id = ? AND role = 'kid'").bind(String(id), family).first();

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
const loadTasks = (db, family) => all(db.prepare('SELECT id, kid_id AS kid, name, icon, moment, stars, days FROM tasks WHERE active = 1 AND family_id = ? ORDER BY created_at, rowid').bind(family));

/** Tareas, estrellas y mascotas. La meta es de toda la familia: su avance suma lo de todos los hijos. */
async function starsState(db, family, kidIds, today) {
  const weekAgo = new Date(Date.parse(today) - 6 * DAY).toISOString().slice(0, 10);
  const mine = (rows) => rows.filter((r) => kidIds.includes(r.kid));
  const [tasks, done, week, totals, pets, goal, achieved] = await Promise.all([
    loadTasks(db, family),
    all(db.prepare(`SELECT kid_id AS kid, task_id AS task FROM done WHERE date = ? AND kid_id ${OURS}`).bind(today, family)),
    all(db.prepare(`SELECT kid_id AS kid, date, SUM(stars) AS stars FROM done WHERE date >= ? AND kid_id ${OURS} GROUP BY kid_id, date`).bind(weekAgo, family)),
    all(db.prepare(`SELECT kid_id AS kid, SUM(stars) AS stars FROM done WHERE kid_id ${OURS} GROUP BY kid_id`).bind(family)),
    all(db.prepare(`SELECT p.kid_id AS kid, p.species, COALESCE(l.name, '') AS name, COALESCE(l.wear, '') AS wear FROM pets p LEFT JOIN pet_looks l ON l.kid_id = p.kid_id WHERE p.kid_id ${OURS}`).bind(family)),
    db
      .prepare(
        `SELECT g.id, g.name, g.stars, (SELECT COALESCE(SUM(d.stars), 0) FROM done d WHERE d.created_at >= g.created_at AND d.kid_id ${OURS}) AS got
         FROM goals g WHERE g.status = 'active' AND g.family_id = ?`,
      )
      .bind(family, family)
      .first(),
    all(db.prepare("SELECT name FROM goals WHERE status = 'achieved' AND family_id = ? ORDER BY created_at DESC LIMIT 5").bind(family)),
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

const KEEP = 5; // respuestas por tema: alcanzan para saber cómo viene hoy, y la tabla no crece sin fin
const LESSON = 5; // ejercicios del día que dan las estrellas de la práctica
const PRACTICE = 'practica'; // en `done`, ocupa el lugar de una tarea: una vez por día

/** Guarda respuestas y borra las que ya no se miran. */
const saveAnswers = (db, kidId, date, source, list) => [
  ...list.map((a) =>
    db
      .prepare('INSERT OR IGNORE INTO answers (kid_id, uid, concept, question, pick, ok, source, date) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(kidId, a.uid, a.concept, a.question, a.pick, a.ok ? 1 : 0, source, date),
  ),
  db
    .prepare('DELETE FROM answers WHERE id IN (SELECT id FROM (SELECT id, ROW_NUMBER() OVER (PARTITION BY concept ORDER BY id DESC) AS n FROM answers WHERE kid_id = ?) WHERE n > ?)')
    .bind(kidId, KEEP),
];

const dayBefore = (date) => new Date(Date.parse(date) - DAY).toISOString().slice(0, 10);

/**
 * Días de práctica seguidos. Si hoy todavía no practicó, la racha de ayer sigue viva.
 * Faltar un día no la corta, siempre que haya pasado una semana desde la falta anterior: es un juego, no una obligación.
 */
export function streakOf(dates, today) {
  const has = new Set(dates);
  let d = has.has(today) ? today : dayBefore(today);
  let n = 0;
  let sinceMiss = 7; // días recorridos desde la última falta perdonada
  for (;;) {
    if (has.has(d)) n++;
    else if (sinceMiss >= 7 && has.has(dayBefore(d))) sinceMiss = 0;
    else return n;
    sinceMiss++;
    d = dayBefore(d);
  }
}

/** Racha en equipo: los días en que practicaron todos los hijos. Solo números, sin decir quién falta. */
async function teamState(db, family, kids, today) {
  if (kids < 2) return null;
  const days = await all(db.prepare(`SELECT date, COUNT(*) AS n FROM practice_days WHERE kid_id ${OURS} GROUP BY date ORDER BY date DESC LIMIT 400`).bind(family));
  return { kids, today: days.find((d) => d.date === today)?.n ?? 0, streak: streakOf(days.filter((d) => d.n >= kids).map((d) => d.date), today) };
}

/** Lo que falló, en palabras, para que un adulto pueda explicárselo. */
function missOf(r) {
  if (r.source === 'examen') {
    const { q, options } = QUIZ[r.concept];
    return { q, pick: r.pick, right: options[0], source: r.source, date: r.date };
  }
  const ex = exercise(r.question);
  return ex && { q: ex.q, pick: answerText(ex, r.pick), right: answerText(ex, ex.right), why: ex.why, source: r.source, date: r.date };
}

async function learnState(db, kidId, today, parent) {
  const [rows, days, song] = await Promise.all([
    all(db.prepare('SELECT concept, question, pick, ok, source, date FROM answers WHERE kid_id = ? ORDER BY id DESC').bind(kidId)),
    all(db.prepare('SELECT date, n, ok FROM practice_days WHERE kid_id = ? ORDER BY date DESC LIMIT 400').bind(kidId)),
    db.prepare('SELECT song FROM songs WHERE kid_id = ?').bind(kidId).first(),
  ]);
  const concepts = {};
  for (const r of rows) {
    const c = (concepts[r.concept] ??= { last: [], date: r.date });
    c.last.push(r.ok);
    // Al chico se le dice qué tema repasar, pero no la pregunta ni la respuesta: el examen se vuelve a rendir.
    if (parent && !r.ok && !c.miss) c.miss = missOf(r);
  }
  const weekAgo = new Date(Date.parse(today) - 6 * DAY).toISOString().slice(0, 10);
  return { concepts, right: days.reduce((a, d) => a + d.ok, 0), streak: streakOf(days.map((d) => d.date), today), week: days.filter((d) => d.date >= weekAgo), song: song?.song ?? null };
}

async function state(db, me, family, now) {
  // La base puede estar en otro continente: lo que no depende de otra respuesta se pide junto.
  const parent = me.role === 'parent';
  const [people, home, dolar] = await Promise.all([
    all(db.prepare('SELECT id, role, name, code_hash IS NOT NULL AS code, id = (SELECT owner_id FROM install) AS admin FROM people WHERE family_id = ? ORDER BY rowid').bind(family)),
    loadFamily(db, family),
    lastDolar(db),
    trackVisit(db, me.id, now),
  ]);
  const kids = people.filter((u) => u.role === 'kid' && (parent || u.id === me.id));
  const [data, stars, team, learn, visits] = await Promise.all([
    Promise.all(kids.map((k) => kidData(db, k.id))),
    starsState(db, family, kids.map((k) => k.id), todayAR(now)),
    teamState(db, family, people.filter((u) => u.role === 'kid').length, todayAR(now)),
    Promise.all(kids.map(async (k) => [k.id, await learnState(db, k.id, todayAR(now), parent)])),
    parent && all(db.prepare(`SELECT user_id AS user, started_at AS start, last_at AS last FROM visits WHERE user_id ${OURS} ORDER BY last_at DESC LIMIT 60`).bind(family)),
  ]);
  return {
    me,
    today: todayAR(now),
    config: configOf(home),
    dolar,
    // La posición define el color, así cada hijo ve siempre el mismo.
    kids: kids.map((k) => ({ id: k.id, name: k.name, color: people.filter((u) => u.role === 'kid').findIndex((u) => u.id === k.id) })),
    events: data.flatMap((d) => d.events),
    attempts: data.flatMap((d) => d.attempts),
    payments: data.flatMap((d) => d.payments),
    stars,
    team,
    learn: Object.fromEntries(learn),
    family: { user: home?.user ?? '', owner: home?.owner ?? '', started: home?.started ?? 1, first: family === FIRST },
    ...(parent && { people, visits }),
  };
}

/** La clave la elige quien da de alta, o queda para después: sin clave no se puede entrar. En la base se guarda solo su hash. */
async function newPerson(db, family, role, body, now) {
  check.adult(body.adult);
  const id = randomId();
  const insert = db
    .prepare('INSERT INTO people (id, family_id, role, name, code_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(id, family, role, check.text(body.name, 'Nombre', 40), body.code ? await hashCode(check.code(body.code), family) : null, now);
  return { id, insert };
}

const isDuplicate = (e) => /UNIQUE|PRIMARY KEY/i.test(String(e?.message));
const codeTaken = () => fail(409, 'Esa clave ya la usa otra persona de tu familia. Elegí otra.');

// Lo que se va con una persona. Los errores que tuvo quedan anotados, sin decir de quién eran.
const OF_KID = ['events', 'attempts', 'payments', 'tasks', 'done', 'pets', 'pet_looks', 'answers', 'practice_days', 'songs'];
const OF_USER = ['visits', 'opens', 'sessions'];
const removePeople = (db, which, value) => [
  ...OF_KID.map((t) => db.prepare(`DELETE FROM ${t} WHERE kid_id IN (SELECT id FROM people WHERE ${which} = ?)`).bind(value)),
  ...OF_USER.map((t) => db.prepare(`DELETE FROM ${t} WHERE user_id IN (SELECT id FROM people WHERE ${which} = ?)`).bind(value)),
  db.prepare(`UPDATE issues SET user_id = NULL WHERE user_id IN (SELECT id FROM people WHERE ${which} = ?)`).bind(value),
  db.prepare(`DELETE FROM people WHERE ${which} = ?`).bind(value),
];

const publicRoutes = {
  'GET /api/session': async ({ db, env, me }) => {
    if (me) return json({ state: 'signed-in' });
    const installed = await db.prepare('SELECT 1 FROM install').first();
    return json({ state: installed ? 'signed-out' : 'setup', canSetup: !!env.SETUP_CODE });
  },

  'POST /api/setup': async ({ db, env, body, now }) => {
    if (await db.prepare('SELECT 1 FROM install').first()) return fail(409, 'La app ya está configurada. Entrá con tu clave.');
    if (!env.SETUP_CODE) return fail(503, 'Falta cargar SETUP_CODE en Cloudflare.');
    if (typeof body.setup !== 'string' || !sameText(await sha256(body.setup), await sha256(env.SETUP_CODE))) return fail(403, 'El código de instalación no es correcto.');
    check.code(body.code);
    const { id, insert } = await newPerson(db, FIRST, 'parent', body, now);
    try {
      await db.batch([
        db.prepare('INSERT INTO install (id, owner_id) VALUES (1, ?)').bind(id),
        db.prepare('INSERT INTO families (id, owner_id, started, created_at) VALUES (?, ?, 1, ?)').bind(FIRST, id, now),
        insert,
      ]);
    } catch (e) {
      if (isDuplicate(e)) return fail(409, 'La app ya está configurada. Entrá con tu clave.');
      throw e;
    }
    return json({ ok: true }, 200, { 'set-cookie': await openSession(db, id, now) });
  },

  // Registro abierto: un adulto crea su familia y queda como quien la maneja.
  'POST /api/families': async ({ request, db, me, body, now }) => {
    if (!(await db.prepare('SELECT 1 FROM install').first())) return fail(409, 'La app todavía no está configurada.');
    const user = check.family(body.user);
    check.code(body.code);
    const family = randomId();
    const { id, insert } = await newPerson(db, family, 'parent', body, now);
    if (await db.prepare('SELECT 1 FROM families WHERE user = ?').bind(user).first()) return fail(409, 'Ese usuario ya lo tiene otra familia. Probá con otro.', { field: 'user' });
    if (!(await canSignUp(request, db, now, SIGNUPS))) return fail(429, 'Ya se crearon varias familias desde esta conexión. Probá mañana.');
    try {
      const [made] = await db.batch([
        db.prepare('INSERT INTO families (id, user, owner_id, created_at) SELECT ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM families) < ?').bind(family, user, id, now, MAX_FAMILIES),
        insert,
      ]);
      if (!made.meta.changes) {
        await db.prepare('DELETE FROM people WHERE id = ?').bind(id).run();
        return fail(403, 'La app está en prueba y por ahora no hay lugar para más familias. Avisale a quien te la compartió.');
      }
    } catch (e) {
      if (isDuplicate(e)) return fail(409, 'Ese usuario ya lo tiene otra familia. Probá con otro.', { field: 'user' });
      throw e;
    }
    if (me) await closeSession(request, db);
    return json({ ok: true }, 201, { 'set-cookie': await openSession(db, id, now) });
  },

  'POST /api/login': async ({ request, db, me, body, now }) => {
    const { person, status, error, ...more } = await findByCode(request, db, body, now);
    if (!person) return fail(status, error, more);
    if (me?.id === person.id) return json({ ok: true });
    if (me) await closeSession(request, db);
    return json({ ok: true }, 200, { 'set-cookie': await openSession(db, person.id, now) });
  },

  // Pública: es un dato de mercado, y la base limita cuánto se consulta afuera.
  'GET /api/dolar': async ({ db, now }) => json({ dolar: await freshDolar(db, now) }),

  // Un error en el navegador de alguien. Es pública porque la entrada también puede fallar.
  'POST /api/report': async ({ db, me, body, now }) => {
    await saveIssue(db, { side: 'pantalla', text: body.text, place: body.place, device: body.device, user: me?.id }, now);
    return json({ ok: true });
  },

  'POST /api/logout': async ({ db, request }) => {
    await closeSession(request, db);
    return json({ ok: true }, 200, { 'set-cookie': clearCookie() });
  },
};

const userRoutes = {
  'POST /api/opened': async ({ db, me, body, now }) => {
    await saveOpen(db, me.id, body, now);
    return json({ ok: true });
  },

  'GET /api/state': async ({ db, me, family, session, now }) => {
    const [data, cookie] = await Promise.all([state(db, me, family, now), renewSession(db, session, now)]);
    return json(data, 200, cookie ? { 'set-cookie': cookie } : {});
  },

  // Se marca y se desmarca solo el día de hoy. Un hijo, lo suyo; un adulto, lo de cualquiera.
  'POST /api/done': async ({ db, me, family, body, now }) => {
    const kid = await doneKid(db, me, family, body);
    const date = todayAR(now);
    const task = (await loadTasks(db, family)).find((t) => t.id === body.task);
    if (!kid || !task || !isDue(task, kid.id, date)) return fail(400, 'Esa tarea no es para hoy.');
    await db.prepare('INSERT OR IGNORE INTO done (kid_id, task_id, date, stars, created_at) VALUES (?, ?, ?, ?, ?)').bind(kid.id, task.id, date, task.stars, now).run();
    return json({ ok: true }, 201);
  },

  'DELETE /api/done': async ({ db, me, family, body, now }) => {
    const kid = await doneKid(db, me, family, body);
    if (!kid) return fail(400, 'Elegí un hijo.');
    await db.prepare('DELETE FROM done WHERE kid_id = ? AND task_id = ? AND date = ?').bind(kid.id, String(body.task), todayAR(now)).run();
    return json({ ok: true });
  },
};

const doneKid = (db, me, family, body) => loadKid(db, family, me.role === 'kid' ? me.id : body.kid);

const kidRoutes = {
  'PUT /api/pet': async ({ db, me, body }) => {
    const species = check.oneOf(body.species, 'Mascota', SPECIES);
    await db.prepare('INSERT INTO pets (kid_id, species) VALUES (?, ?) ON CONFLICT (kid_id) DO UPDATE SET species = excluded.species').bind(me.id, species).run();
    return json({ ok: true });
  },

  'PUT /api/pet/look': async ({ db, me, body }) => {
    const name = check.text(body.name, 'Nombre', 14, { optional: true });
    const wear = check.oneOf(body.wear ?? '', 'Accesorio', ['', ...WEARS.map((w) => w.id)]);
    const right = (await db.prepare('SELECT SUM(ok) AS n FROM practice_days WHERE kid_id = ?').bind(me.id).first())?.n ?? 0;
    if (wear && WEARS.find((w) => w.id === wear).from > right) return fail(403, 'Ese accesorio todavía no se abrió. Seguí practicando.');
    await db.prepare('INSERT INTO pet_looks (kid_id, name, wear) VALUES (?, ?, ?) ON CONFLICT (kid_id) DO UPDATE SET name = excluded.name, wear = excluded.wear').bind(me.id, name, wear).run();
    return json({ ok: true });
  },

  // La práctica se corrige acá aunque el navegador ya haya mostrado el resultado.
  'POST /api/practice': async ({ db, me, body, now }) => {
    if (!Array.isArray(body.answers) || body.answers.length > 50) return fail(400, 'Pedido no válido.');
    const today = todayAR(now);
    const known = new Set((await all(db.prepare('SELECT uid FROM answers WHERE kid_id = ?').bind(me.id))).map((r) => r.uid));
    const list = [];
    for (const a of body.answers) {
      // Un ejercicio que ya no existe se saltea: así una versión vieja abierta no queda reintentando para siempre.
      const ex = exercise(a?.id);
      if (!ex || typeof a.pick !== 'string' || a.pick.length > 80 || !/^[\w-]{8,40}$/.test(a.uid ?? '') || known.has(a.uid)) continue;
      known.add(a.uid);
      list.push({ uid: a.uid, concept: ex.concept, question: ex.id, pick: a.pick, ok: isRight(ex, a.pick) });
    }
    if (list.length) {
      await db.batch([
        ...saveAnswers(db, me.id, today, 'practica', list),
        db
          .prepare('INSERT INTO practice_days (kid_id, date, n, ok) VALUES (?, ?, ?, ?) ON CONFLICT (kid_id, date) DO UPDATE SET n = n + excluded.n, ok = ok + excluded.ok')
          .bind(me.id, today, list.length, list.filter((a) => a.ok).length),
      ]);
    }
    const day = await db.prepare('SELECT n FROM practice_days WHERE kid_id = ? AND date = ?').bind(me.id, today).first();
    const won =
      day?.n >= LESSON &&
      (await db.prepare('INSERT OR IGNORE INTO done (kid_id, task_id, date, stars, created_at) VALUES (?, ?, ?, ?, ?)').bind(me.id, PRACTICE, today, PRACTICE_STARS, now).run()).meta.changes > 0;
    const dates = await all(db.prepare('SELECT date, ok FROM practice_days WHERE kid_id = ? ORDER BY date DESC LIMIT 400').bind(me.id));
    return json({ stars: won ? PRACTICE_STARS : 0, streak: streakOf(dates.map((d) => d.date), today), right: dates.reduce((a, d) => a + d.ok, 0) });
  },

  'GET /api/exams/:id': async ({ db, me, id, now }) => {
    const blocked = await examBlocked(db, me.id, id, now);
    return blocked ?? json({ questions: await questions(me.id, id, todayAR(now)) });
  },

  'POST /api/exams/:id': async ({ db, me, family, id, body, now }) => {
    const blocked = await examBlocked(db, me.id, id, now);
    if (blocked) return blocked;
    const date = todayAR(now);
    const result = await grade(me.id, id, date, body.answers);
    // El examen se arma según el día: si empezó antes de medianoche, hay que volver a pedirlo.
    if (!result || body.date !== date) return fail(400, 'El examen cambió. Volvé a empezarlo.');
    const { pct, detail } = result;
    const cfg = await loadConfig(db, family);
    const passed = pct >= cfg.passPct;
    const prize = modulePrize(cfg, id);
    try {
      // Todo junto: si el intento de hoy ya estaba, tampoco se guardan las respuestas.
      await db.batch([
        db
          .prepare('INSERT INTO attempts (id, kid_id, module, date, pct, status, prize, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
          .bind(randomId(), me.id, id, date, pct, passed ? 'pending' : 'failed', prize, now),
        ...saveAnswers(db, me.id, date, 'examen', detail.map((d) => ({ ...d, uid: `examen-${date}-${d.concept}`, question: 'examen' }))),
      ]);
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

async function kidsExist(db, family, tasks) {
  for (const id of new Set(tasks.map((t) => t.kid))) if (id && !(await loadKid(db, family, id))) return false;
  return true;
}

const parentRoutes = {
  'PUT /api/config': async ({ db, family, body }) => {
    await db.prepare('UPDATE families SET config = ? WHERE id = ?').bind(JSON.stringify(check.config(body)), family).run();
    return json({ ok: true });
  },

  // Terminó los primeros pasos: la próxima vez entra directo al inicio.
  'POST /api/started': async ({ db, family }) => {
    await db.prepare('UPDATE families SET started = 1 WHERE id = ?').bind(family).run();
    return json({ ok: true });
  },

  'PUT /api/family': async ({ db, me, family, body }) => {
    const user = check.family(body.user);
    try {
      const r = await db.prepare('UPDATE families SET user = ? WHERE id = ? AND owner_id = ?').bind(user, family, me.id).run();
      return r.meta.changes ? json({ user }) : fail(403, 'El usuario lo cambia solo quien creó la familia.');
    } catch (e) {
      if (isDuplicate(e)) return fail(409, 'Ese usuario ya lo tiene otra familia. Probá con otro.');
      throw e;
    }
  },

  // Borra a la familia entera y todo lo suyo. La primera no: es la de quien administra la app.
  'DELETE /api/family': async ({ db, me, family, body }) => {
    const { owner } = (await loadFamily(db, family)) ?? {};
    if (owner !== me.id || family === FIRST) return fail(403, 'La familia la borra solo quien la creó.');
    const { code_hash: hash } = await db.prepare('SELECT code_hash FROM people WHERE id = ?').bind(me.id).first();
    if (typeof body.code !== 'string' || (await hashCode(cleanCode(body.code), family)) !== hash) return fail(403, 'Esa no es tu clave. No se borró nada.');
    await db.batch([
      ...['tasks', 'goals'].map((t) => db.prepare(`DELETE FROM ${t} WHERE family_id = ?`).bind(family)),
      ...removePeople(db, 'family_id', family),
      db.prepare('DELETE FROM families WHERE id = ?').bind(family),
    ]);
    return json({ ok: true }, 200, { 'set-cookie': clearCookie() });
  },

  'POST /api/events': async ({ db, me, family, body, now }) => {
    const kid = await loadKid(db, family, body.kid);
    // Nombre y monto salen de la regla guardada, no de lo que mande el navegador. Sin regla es algo de una sola vez, con su motivo.
    const rule = body.rule
      ? (await loadConfig(db, family)).rules.find((r) => r.id === body.rule)
      : {
          name: check.text(body.name, 'Motivo', 80),
          type: check.oneOf(body.type, 'Tipo', ['premio', 'costo']),
          amount: check.number(body.amount, 'Monto', 1, 1e9, { integer: true }),
          unit: 'vez',
        };
    if (!kid || !rule) return fail(400, 'Elegí un hijo y una regla.');
    const id = randomId();
    await db
      .prepare('INSERT INTO events (id, kid_id, name, type, amount, unit, qty, date, note, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(
        id, kid.id, rule.name, rule.type, rule.amount, rule.unit,
        check.number(body.qty, 'Cantidad', 1, 100, { integer: true }),
        check.dateInYear(body.date),
        check.text(body.note, 'Nota', 140, { optional: true }),
        me.id, now,
      )
      .run();
    return json({ id }, 201);
  },

  'DELETE /api/events/:id': async ({ db, family, id }) => {
    const r = await db.prepare(`DELETE FROM events WHERE id = ? AND kid_id ${OURS}`).bind(id, family).run();
    return r.meta.changes ? json({ ok: true }) : fail(404, 'Ese movimiento ya no existe.');
  },

  'POST /api/payments': async ({ db, family, body, now }) => {
    const kid = await loadKid(db, family, body.kid);
    if (!kid) return fail(400, 'Elegí un hijo.');
    const month = check.number(body.month, 'Mes', 0, 11, { integer: true });
    const cfg = await loadConfig(db, family);
    const d = await kidData(db, kid.id);
    if (month > nextIndex(cfg, todayAR(now))) return fail(400, 'Todavía no llegó ese mes.');
    const row = calc(cfg, { ...d, modules: d.attempts.filter((a) => a.status === 'approved') }).rows[month];
    // El padre confirma un monto que vio en pantalla: si cambió mientras tanto, no se registra otro sin avisar.
    if (row.t !== body.amount) return fail(409, 'El monto cambió. Revisalo y volvé a confirmar.');
    const r = await db
      .prepare('INSERT OR IGNORE INTO payments (kid_id, month, amount, base, paid_at) VALUES (?, ?, ?, ?, ?)')
      .bind(kid.id, month, row.t, row.b, now)
      .run();
    return r.meta.changes ? json({ ok: true }, 201) : fail(409, 'Ese mes ya estaba marcado.');
  },

  'DELETE /api/payments': async ({ db, family, body }) => {
    const r = await db.prepare(`DELETE FROM payments WHERE kid_id = ? AND month = ? AND kid_id ${OURS}`).bind(String(body.kid), Number(body.month), family).run();
    return r.meta.changes ? json({ ok: true }) : fail(404, 'Ese mes no estaba marcado.');
  },

  'POST /api/attempts/:id': async ({ db, family, id, body }) => {
    const status = check.oneOf(body.decision, 'Decisión', ['approved', 'rejected']);
    const r = await db.prepare(`UPDATE attempts SET status = ? WHERE id = ? AND status = 'pending' AND kid_id ${OURS}`).bind(status, id, family).run();
    return r.meta.changes ? json({ ok: true }) : fail(409, 'Ese examen ya no está pendiente.');
  },

  'POST /api/tasks': async ({ db, family, body, now }) => {
    if (!Array.isArray(body.tasks) || !body.tasks.length) return fail(400, 'Falta la tarea.');
    const tasks = body.tasks.map(check.task);
    if ((await loadTasks(db, family)).length + tasks.length > MAX_TASKS) return fail(400, `Hasta ${MAX_TASKS} tareas.`);
    if (!(await kidsExist(db, family, tasks))) return fail(400, 'Ese hijo no existe.');
    await db.batch(
      tasks.map((t) =>
        db
          .prepare('INSERT INTO tasks (id, family_id, kid_id, name, icon, moment, stars, days, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
          .bind(randomId(), family, t.kid, t.name, t.icon, t.moment, t.stars, t.days, now),
      ),
    );
    return json({ ok: true }, 201);
  },

  'PUT /api/tasks/:id': async ({ db, family, id, body }) => {
    const t = check.task(body);
    if (!(await kidsExist(db, family, [t]))) return fail(400, 'Ese hijo no existe.');
    const r = await db
      .prepare('UPDATE tasks SET kid_id = ?, name = ?, icon = ?, moment = ?, stars = ?, days = ? WHERE id = ? AND family_id = ? AND active = 1')
      .bind(t.kid, t.name, t.icon, t.moment, t.stars, t.days, id, family)
      .run();
    return r.meta.changes ? json({ ok: true }) : fail(404, 'Esa tarea ya no existe.');
  },

  'DELETE /api/tasks/:id': async ({ db, family, id }) => {
    const r = await db.prepare('UPDATE tasks SET active = 0 WHERE id = ? AND family_id = ? AND active = 1').bind(id, family).run();
    return r.meta.changes ? json({ ok: true }) : fail(404, 'Esa tarea ya no existe.');
  },

  'POST /api/goals': async ({ db, family, body, now }) => {
    const name = check.text(body.name, 'Meta', 60);
    const stars = check.number(body.stars, 'Estrellas de la meta', 1, 10_000, { integer: true });
    try {
      await db.prepare('INSERT INTO goals (id, family_id, name, stars, created_at) VALUES (?, ?, ?, ?, ?)').bind(randomId(), family, name, stars, now).run();
    } catch (e) {
      if (isDuplicate(e)) return fail(409, 'Ya hay una meta en marcha.');
      throw e;
    }
    return json({ ok: true }, 201);
  },

  'POST /api/goals/:id': async ({ db, family, id, body }) => {
    const status = check.oneOf(body.status, 'Estado', ['achieved', 'cancelled']);
    const r = await db.prepare("UPDATE goals SET status = ? WHERE id = ? AND family_id = ? AND status = 'active'").bind(status, id, family).run();
    return r.meta.changes ? json({ ok: true }) : fail(409, 'Esa meta ya se cerró.');
  },

  'PUT /api/songs/:id': async ({ db, family, id, body }) => {
    if (!(await loadKid(db, family, id))) return fail(404, 'Ese hijo no existe.');
    if (!body.url) {
      await db.prepare('DELETE FROM songs WHERE kid_id = ?').bind(id).run();
      return json({ ok: true });
    }
    const song = songFrom(body.url);
    if (!song) return fail(400, 'Pegá el link de un video de YouTube o de una canción de Spotify.');
    await db.prepare('INSERT INTO songs (kid_id, song) VALUES (?, ?) ON CONFLICT (kid_id) DO UPDATE SET song = excluded.song').bind(id, song).run();
    return json({ ok: true });
  },

  'POST /api/users': async ({ db, family, body, now }) => {
    if ((await db.prepare('SELECT COUNT(*) AS n FROM people WHERE family_id = ?').bind(family).first()).n >= MAX_PEOPLE) return fail(400, `Hasta ${MAX_PEOPLE} personas por familia.`);
    const { id, insert } = await newPerson(db, family, check.oneOf(body.role, 'Tipo de persona', ['parent', 'kid']), body, now);
    try {
      await insert.run();
    } catch (e) {
      if (isDuplicate(e)) return codeTaken();
      throw e;
    }
    return json({ id }, 201);
  },

  // Cambia el nombre y, si viene, la clave: la anterior deja de servir y se cierran las sesiones de esa persona, salvo la que hace el cambio.
  // A quien creó la familia no la cambia otro adulto.
  'PUT /api/users/:id': async ({ db, me, family, session, id, body }) => {
    const person = await findPerson(db, family, id);
    if (!person) return fail(404, 'Esa persona no existe.');
    if (person.owner && id !== me.id) return fail(403, 'Esa cuenta la cambia solo quien creó la familia.');
    const steps = [db.prepare('UPDATE people SET name = ? WHERE id = ?').bind(check.text(body.name, 'Nombre', 40), id)];
    if (body.code) {
      steps.push(
        db.prepare('UPDATE people SET code_hash = ? WHERE id = ?').bind(await hashCode(check.code(body.code), family), id),
        db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?').bind(id, session.hash),
      );
    }
    try {
      await db.batch(steps);
    } catch (e) {
      if (isDuplicate(e)) return codeTaken();
      throw e;
    }
    return json({ ok: true });
  },

  // Borra a la persona y todo lo que hizo. No se puede deshacer, así que lo hace solo quien creó la familia.
  'DELETE /api/users/:id': async ({ db, me, family, id }) => {
    const person = await findPerson(db, family, id);
    if (!person) return fail(404, 'Esa persona no existe.');
    if (person.owner) return fail(400, 'Quien creó la familia no se puede borrar.');
    if ((await loadFamily(db, family)).owner !== me.id) return fail(403, 'Las personas las borra solo quien creó la familia.');
    await db.batch(removePeople(db, 'id', id));
    return json({ ok: true });
  },
};

const findPerson = (db, family, id) => db.prepare('SELECT id = (SELECT owner_id FROM families WHERE id = family_id) AS owner FROM people WHERE id = ? AND family_id = ?').bind(id, family).first();

// Solo la primera cuenta, la que administra la app.
const adminRoutes = {
  'GET /api/monitor': async ({ db, now }) => json(await monitor(db, now)),

  'POST /api/issues/:id': async ({ db, id }) => {
    const r = await db.prepare('UPDATE issues SET solved = 1 WHERE id = ? AND solved = 0').bind(id).run();
    return r.meta.changes ? json({ ok: true }) : fail(404, 'Ese error ya no está en la lista.');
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
  // Las tablas ya existen casi siempre, así que quién es se pregunta a la vez. Si no existían, se vuelve a preguntar.
  const early = currentUser(request, db, now).catch(() => null);
  const moved = await ensureSchema(db);
  const { me, family, session } = (!moved && (await early)) || (await currentUser(request, db, now));
  const find = (routes) => match(routes, method, url.pathname);

  const open = find(publicRoutes);
  const route = open ?? find(userRoutes) ?? find(kidRoutes) ?? find(parentRoutes) ?? find(adminRoutes);
  if (!route) return fail(404, 'Ruta inexistente.');
  if (!open) {
    if (!me) return fail(401, 'Sesión requerida.');
    if ((find(kidRoutes) && me.role !== 'kid') || (find(parentRoutes) && me.role !== 'parent') || (find(adminRoutes) && !me.admin)) return fail(403, 'No tenés permiso para hacer eso.');
  }
  try {
    const body = method === 'GET' ? null : await readBody(request);
    return await route.run({ request, env, db, me, family, session, now, body, id: route.id });
  } catch (e) {
    if (e instanceof check.BadRequest) return fail(400, e.message);
    // Se anota para el control de la app. Si lo que falla es la base, queda igual en los registros de Cloudflare.
    const place = `${method} ${url.pathname.replace(/^(\/api\/[a-z]+)\/.+/, '$1')}`;
    await saveIssue(db, { side: 'servidor', text: String(e?.message ?? e), place, user: me?.id }, now).catch(() => {});
    throw e;
  }
}
