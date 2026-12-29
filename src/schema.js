const TABLES = [
  // code_hash NULL = todavía no tiene número (cuentas de la versión con usuario y clave).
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
  `CREATE TABLE IF NOT EXISTS goals (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    stars INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    created_at INTEGER NOT NULL
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS one_active_goal ON goals (status) WHERE status = 'active'`,
];

const ready = new WeakSet();

/** Crea las tablas la primera vez que se usa la base, para no depender de una migración manual. */
export async function ensureSchema(db) {
  if (ready.has(db)) return;
  await db.batch(TABLES.map((sql) => db.prepare(sql)));
  // La tabla `users` es de la versión con usuario y clave: se copian sus cuentas y queda sin uso.
  if (await db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'users'").first()) {
    await db.prepare('INSERT INTO people (id, role, name, created_at) SELECT id, role, name, created_at FROM users WHERE id NOT IN (SELECT id FROM people) ORDER BY rowid').run();
  }
  ready.add(db);
}
