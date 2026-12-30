const TABLES = [
  // code_hash NULL = todavía no tiene clave.
  `CREATE TABLE IF NOT EXISTS people (
    id TEXT PRIMARY KEY,
    role TEXT NOT NULL CHECK (role IN ('parent', 'kid')),
    name TEXT NOT NULL,
    code_hash TEXT UNIQUE,
    created_at INTEGER NOT NULL
  )`,
  // Una sola fila: garantiza que la instalación se configure una única vez aunque lleguen dos pedidos juntos.
  `CREATE TABLE IF NOT EXISTS install (id INTEGER PRIMARY KEY CHECK (id = 1), owner_id TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    expires_at INTEGER NOT NULL
  )`,
  // Números equivocados por conexión. Se borran solos después de un día sin errores.
  `CREATE TABLE IF NOT EXISTS tries (who TEXT PRIMARY KEY, failed INTEGER NOT NULL, locked_until INTEGER NOT NULL, last_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS visits (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL,
    started_at INTEGER NOT NULL,
    last_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS visits_by_user ON visits (user_id, last_at)`,
  `CREATE TABLE IF NOT EXISTS config (id INTEGER PRIMARY KEY CHECK (id = 1), data TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS events (
    id TEXT PRIMARY KEY,
    kid_id TEXT NOT NULL,
    name TEXT NOT NULL,
    type TEXT NOT NULL,
    amount INTEGER NOT NULL,
    unit TEXT NOT NULL,
    qty INTEGER NOT NULL,
    date TEXT NOT NULL,
    note TEXT NOT NULL,
    created_by TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  // status: failed | pending (aprobó, falta el OK de un padre) | approved | rejected
  `CREATE TABLE IF NOT EXISTS attempts (
    id TEXT PRIMARY KEY,
    kid_id TEXT NOT NULL,
    module TEXT NOT NULL,
    date TEXT NOT NULL,
    pct INTEGER NOT NULL,
    status TEXT NOT NULL,
    prize INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    UNIQUE (kid_id, module, date)
  )`,
  `CREATE TABLE IF NOT EXISTS payments (
    kid_id TEXT NOT NULL,
    month INTEGER NOT NULL,
    amount INTEGER NOT NULL,
    base INTEGER NOT NULL,
    paid_at INTEGER NOT NULL,
    PRIMARY KEY (kid_id, month)
  )`,
  // kid_id NULL = para todos. Borrar una tarea la desactiva: las estrellas ya ganadas se conservan.
  `CREATE TABLE IF NOT EXISTS tasks (
    id TEXT PRIMARY KEY,
    kid_id TEXT,
    name TEXT NOT NULL,
    icon TEXT NOT NULL,
    moment TEXT NOT NULL,
    stars INTEGER NOT NULL,
    days INTEGER NOT NULL,
    active INTEGER NOT NULL DEFAULT 1,
    created_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS done (
    kid_id TEXT NOT NULL,
    task_id TEXT NOT NULL,
    date TEXT NOT NULL,
    stars INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (kid_id, task_id, date)
  )`,
  `CREATE TABLE IF NOT EXISTS pets (kid_id TEXT PRIMARY KEY, species TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS pet_looks (kid_id TEXT PRIMARY KEY, name TEXT NOT NULL DEFAULT '', wear TEXT NOT NULL DEFAULT '')`,
  `CREATE TABLE IF NOT EXISTS goals (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    stars INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    created_at INTEGER NOT NULL
  )`,
  // Las últimas respuestas de cada tema: de acá sale qué entiende y qué le cuesta a cada hijo. source: practica | examen
  `CREATE TABLE IF NOT EXISTS answers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kid_id TEXT NOT NULL,
    uid TEXT NOT NULL,
    concept TEXT NOT NULL,
    question TEXT NOT NULL,
    pick TEXT NOT NULL,
    ok INTEGER NOT NULL,
    source TEXT NOT NULL,
    date TEXT NOT NULL,
    UNIQUE (kid_id, uid)
  )`,
  `CREATE TABLE IF NOT EXISTS practice_days (kid_id TEXT NOT NULL, date TEXT NOT NULL, n INTEGER NOT NULL, ok INTEGER NOT NULL, PRIMARY KEY (kid_id, date))`,
  `CREATE TABLE IF NOT EXISTS songs (kid_id TEXT PRIMARY KEY, song TEXT NOT NULL)`,
  // Para el control de la app. device y screen son una descripción corta ("Android, Brave" y "360×612"): alcanzan para repetir un problema.
  `CREATE TABLE IF NOT EXISTS opens (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL, at INTEGER NOT NULL, ms INTEGER, device TEXT NOT NULL, screen TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS opens_by_date ON opens (at)`,
  `CREATE TABLE IF NOT EXISTS issues (
    id TEXT PRIMARY KEY,
    side TEXT NOT NULL,
    text TEXT NOT NULL,
    place TEXT NOT NULL,
    device TEXT NOT NULL,
    user_id TEXT,
    n INTEGER NOT NULL,
    first_at INTEGER NOT NULL,
    last_at INTEGER NOT NULL,
    solved INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS one_active_goal ON goals (status) WHERE status = 'active'`,
];

const ready = new WeakSet();

/** Crea las tablas la primera vez que se usa la base, para no depender de una migración manual. Devuelve true si además pasó cuentas viejas. */
export async function ensureSchema(db) {
  if (ready.has(db)) return;
  // La tabla `users` es de la versión con usuario y contraseña: se copian sus cuentas y queda sin uso.
  // Se pregunta en paralelo porque esto corre en casi todas las aperturas: con poco uso, el servidor arranca de cero cada vez.
  const [old] = await Promise.all([
    db.prepare('SELECT 1 FROM users WHERE id NOT IN (SELECT id FROM people) LIMIT 1').first().catch((e) => !/no such table: users/.test(e?.message)),
    db.batch(TABLES.map((sql) => db.prepare(sql))),
  ]);
  if (old) {
    await db.prepare('INSERT INTO people (id, role, name, created_at) SELECT id, role, name, created_at FROM users WHERE id NOT IN (SELECT id FROM people) ORDER BY rowid').run();
  }
  ready.add(db);
  return !!old;
}
