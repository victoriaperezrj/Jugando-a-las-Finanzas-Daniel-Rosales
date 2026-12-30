import { sha256 } from './auth.js';
import { todayAR } from './day.js';
import { FIRST } from './schema.js';

const DAY = 86_400_000;
const KEEP_DAYS = 90;
const MAX_ISSUES = { guest: 60, user: 200, server: 300 }; // errores distintos: quien no entró no puede llenar la lista
const GUEST_GAP = 5 * 60_000; // y el mismo error suyo se cuenta como mucho cada 5 minutos

const all = async (stmt) => (await stmt.all()).results;
const clip = (value, max) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const daysBack = (today, n) => new Date(Date.parse(today) - n * DAY).toISOString().slice(0, 10);

/** Guarda un error. Los repetidos suman en la misma fila; si uno resuelto vuelve a pasar, se abre de nuevo. */
export async function saveIssue(db, { side, text, place, device = '', user = null }, now) {
  const what = clip(text, 200);
  if (!what) return;
  const where = clip(place, 80);
  const level = side === 'servidor' ? 'server' : user ? 'user' : 'guest';
  await db.batch([
    db.prepare('DELETE FROM issues WHERE last_at <= ?').bind(now - KEEP_DAYS * DAY),
    db
      .prepare(
        `INSERT INTO issues (id, side, text, place, device, user_id, n, first_at, last_at)
         SELECT ?1, ?2, ?3, ?4, ?5, ?6, 1, ?7, ?7
         WHERE (SELECT COUNT(*) FROM issues) < ?8 OR EXISTS (SELECT 1 FROM issues WHERE id = ?1)
         ON CONFLICT (id) DO UPDATE SET n = CASE WHEN solved THEN 1 ELSE n + 1 END, solved = 0, last_at = ?7, device = ?5, user_id = COALESCE(?6, user_id)
         WHERE last_at <= ?7 - ?9`,
      )
      .bind((await sha256(`${side}|${what}|${where}`)).slice(0, 24), side, what, where, clip(device, 60), user, now, MAX_ISSUES[level], level === 'guest' ? GUEST_GAP : 0),
  ]);
}

/** Cada vez que se abre la app: cuánto tardó y en qué pantalla. */
export async function saveOpen(db, userId, body, now) {
  const ms = Number.isInteger(body.ms) && body.ms > 0 && body.ms <= 120_000 ? body.ms : null;
  await db.batch([
    db.prepare('DELETE FROM opens WHERE at <= ?').bind(now - KEEP_DAYS * DAY),
    db.prepare('INSERT INTO opens (user_id, at, ms, device, screen) VALUES (?, ?, ?, ?, ?)').bind(userId, now, ms, clip(body.device, 60), clip(body.screen, 40)),
  ]);
}

const median = (list) => (list.length ? [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)] : null);

/**
 * Uso, velocidad y errores, para quien administra. Lo propio va marcado aparte: probar la app no es usarla.
 * De su familia ve a cada persona. De las demás, solo totales: ni nombres ni qué respondió cada chico.
 */
export async function monitor(db, now) {
  const today = todayAR(now);
  const days = Array.from({ length: 7 }, (_, i) => daysBack(today, 6 - i));
  const before = daysBack(today, 13);
  const [people, visits, last, practice, done, opens, wrong, issues, since, hard, others] = await Promise.all([
    all(db.prepare('SELECT id, role, name, id = (SELECT owner_id FROM install) AS admin FROM people WHERE family_id = ? ORDER BY rowid').bind(FIRST)),
    all(db.prepare('SELECT user_id AS user, started_at AS start, last_at AS last FROM visits WHERE last_at > ?').bind(now - 15 * DAY)),
    all(db.prepare('SELECT user_id AS user, MAX(last_at) AS at FROM visits GROUP BY user_id')),
    all(db.prepare('SELECT kid_id AS user, date, n, ok FROM practice_days WHERE date >= ?').bind(before)),
    all(db.prepare("SELECT kid_id AS user, date, COUNT(*) AS n FROM done WHERE date >= ? AND task_id <> 'practica' GROUP BY kid_id, date").bind(before)),
    all(db.prepare('SELECT user_id AS user, at, ms, device, screen FROM opens WHERE at > ? ORDER BY at DESC LIMIT 1000').bind(now - 30 * DAY)),
    db.prepare("SELECT COALESCE(SUM(failed), 0) AS n FROM tries WHERE last_at > ? AND who NOT LIKE '%:%'").bind(now - DAY).first(),
    all(
      db
        .prepare(
          `SELECT i.id, i.side, i.text, i.place, i.device, CASE WHEN p.family_id = ?1 THEN i.user_id END AS user, CASE WHEN p.family_id <> ?1 THEN f.user END AS family, i.n, i.first_at AS first, i.last_at AS last
           FROM issues i LEFT JOIN people p ON p.id = i.user_id LEFT JOIN families f ON f.id = p.family_id WHERE i.solved = 0 ORDER BY i.last_at DESC LIMIT 30`,
        )
        .bind(FIRST),
    ),
    db.prepare('SELECT MIN(at) AS at FROM (SELECT MIN(at) AS at FROM opens UNION ALL SELECT MIN(first_at) FROM issues)').first(),
    all(db.prepare('SELECT concept, COUNT(*) AS n, SUM(ok) AS ok FROM answers GROUP BY concept HAVING COUNT(*) >= 5 ORDER BY 1.0 * SUM(ok) / COUNT(*), concept')),
    all(db.prepare('SELECT f.user, f.started, f.created_at AS created, p.id, p.role FROM families f JOIN people p ON p.family_id = f.id WHERE f.id <> ? ORDER BY f.created_at DESC').bind(FIRST)),
  ]);
  const timed = visits.map((v) => ({ user: v.user, date: todayAR(v.start), minutes: Math.max(1, Math.round((v.last - v.start) / 60_000)) }));
  const add = (rows, field) => rows.reduce((a, r) => a + r[field], 0);
  const family = new Set(people.filter((p) => !p.admin).map((p) => p.id));
  const week = (inWeek) => {
    const pick = (rows) => rows.filter((r) => family.has(r.user) && inWeek(r.date));
    const used = pick(timed);
    return { active: new Set(used.map((v) => v.user)).size, minutes: add(used, 'minutes'), exercises: add(pick(practice), 'n'), right: add(pick(practice), 'ok') };
  };
  const families = [...new Set(others.map((p) => p.user))].map((user) => {
    const mine = others.filter((p) => p.user === user);
    const ids = new Set(mine.map((p) => p.id));
    const inWeek = (rows) => rows.filter((r) => ids.has(r.user) && r.date >= days[0]);
    return {
      user, started: mine[0].started, created: mine[0].created,
      adults: mine.filter((p) => p.role === 'parent').length, kids: mine.filter((p) => p.role === 'kid').length,
      active: new Set(inWeek(timed).map((v) => v.user)).size, minutes: add(inWeek(timed), 'minutes'), exercises: add(inWeek(practice), 'n'),
      last: Math.max(0, ...last.filter((v) => ids.has(v.user)).map((v) => v.at)) || null,
    };
  });
  const recent = opens.filter((o) => o.at > now - 7 * DAY && o.ms);
  return {
    days,
    family: family.size,
    week: week((d) => d >= days[0]),
    before: week((d) => d >= before && d < days[0]),
    people: people.map((p) => {
      const mine = (rows) => rows.filter((r) => r.user === p.id && r.date >= days[0]);
      const phone = opens.find((o) => o.user === p.id);
      return {
        id: p.id, name: p.name, role: p.role, admin: p.admin,
        minutes: days.map((d) => add(timed.filter((v) => v.user === p.id && v.date === d), 'minutes')),
        last: last.find((v) => v.user === p.id)?.at ?? null,
        exercises: add(mine(practice), 'n'), right: add(mine(practice), 'ok'), tasks: add(mine(done), 'n'),
        device: phone?.device ?? '', screen: phone?.screen ?? '',
      };
    }),
    families,
    speed: { ms: median(recent.map((o) => o.ms)), opens: recent.length },
    wrong: wrong.n,
    hard: hard.filter((c) => c.ok / c.n < 0.75).slice(0, 3),
    issues,
    since: since?.at ?? null,
  };
}
