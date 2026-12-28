const TABLES = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    role TEXT NOT NULL CHECK (role IN ('parent', 'kid')),
    username TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    salt TEXT NOT NULL,
    hash TEXT NOT NULL,
    failed INTEGER NOT NULL DEFAULT 0,
    locked_until INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  )`,
  // Una sola fila: garantiza que la instalación se configure una única vez aunque lleguen dos pedidos juntos.
  `CREATE TABLE IF NOT EXISTS install (id INTEGER PRIMARY KEY CHECK (id = 1), owner_id TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    expires_at INTEGER NOT NULL
  )`,
  // Una sola fila: crear una invitación reemplaza a la anterior.
  `CREATE TABLE IF NOT EXISTS invite (id INTEGER PRIMARY KEY CHECK (id = 1), token_hash TEXT NOT NULL, expires_at INTEGER NOT NULL)`,
  // Link con el que los chicos entran eligiendo su nombre. Se guarda legible para poder volver a copiarlo: sin el PIN no abre nada.
  `CREATE TABLE IF NOT EXISTS family_link (id INTEGER PRIMARY KEY CHECK (id = 1), token TEXT NOT NULL)`,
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
  ready.add(db);
}
