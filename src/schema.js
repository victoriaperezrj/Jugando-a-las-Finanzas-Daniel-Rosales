/** La familia que ya estaba antes de que hubiera varias. No tiene usuario hasta que un adulto le ponga uno, y entra solo con la clave. */
export const FIRST = 'inicial';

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
  // user: con él y su clave entra cada persona. started = 0 mientras falta terminar los primeros pasos.
  `CREATE TABLE IF NOT EXISTS families (
    id TEXT PRIMARY KEY,
    user TEXT UNIQUE,
    owner_id TEXT NOT NULL,
    config TEXT,
    started INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    expires_at INTEGER NOT NULL
  )`,
  // Claves equivocadas por conexión y, con `familia:` adelante, por familia. Con `alta:`, familias creadas. Se borran solas al día.
  `CREATE TABLE IF NOT EXISTS tries (who TEXT PRIMARY KEY, failed INTEGER NOT NULL, locked_until INTEGER NOT NULL, last_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS visits (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL,
    started_at INTEGER NOT NULL,
    last_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS visits_by_user ON visits (user_id, last_at)`,
  // Dólar MEP: precio, momento que informa la página, última vez que respondió y última vez que se le preguntó.
  `CREATE TABLE IF NOT EXISTS quotes (id TEXT PRIMARY KEY, value REAL, at INTEGER, source TEXT, got_at INTEGER, checked_at INTEGER NOT NULL)`,
  // De cuando había una sola familia: se copia a `families` y queda sin uso.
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
  // Permitía una sola meta entre todas las familias. Va acá y no abajo por si la versión anterior la vuelve a crear mientras se publica.
  'DROP INDEX IF EXISTS one_active_goal',
];

// Lo que cambió al pasar de una familia a varias. Lo que ya estaba queda en la primera.
const SPLIT = [
  ...['people', 'tasks', 'goals'].map((t) => `ALTER TABLE ${t} ADD COLUMN family_id TEXT NOT NULL DEFAULT '${FIRST}'`),
  'CREATE INDEX IF NOT EXISTS people_by_family ON people (family_id)',
  "CREATE UNIQUE INDEX IF NOT EXISTS one_goal_by_family ON goals (family_id) WHERE status = 'active'",
  `INSERT OR IGNORE INTO families (id, owner_id, config, started, created_at) SELECT '${FIRST}', owner_id, (SELECT data FROM config WHERE id = 1), 1, 0 FROM install`,
];

const ready = new WeakSet();

/** Crea las tablas la primera vez que se usa la base, para no depender de una migración manual. Devuelve true si además cambió algo de lo que ya estaba. */
export async function ensureSchema(db) {
  if (ready.has(db)) return;
  // La tabla `users` es de la versión con usuario y contraseña: se copian sus cuentas y queda sin uso.
  // Se pregunta en paralelo porque esto corre en casi todas las aperturas: con poco uso, el servidor arranca de cero cada vez.
  const [old, single] = await Promise.all([
    db.prepare('SELECT 1 FROM users WHERE id NOT IN (SELECT id FROM people) LIMIT 1').first().catch((e) => !/no such table: users/.test(e?.message)),
    db.prepare('SELECT family_id FROM goals LIMIT 1').first().then(() => false, () => true),
    db.batch(TABLES.map((sql) => db.prepare(sql))),
  ]);
  if (single) {
    // Va todo junto o nada. Si otro servidor lo hizo recién, la columna ya está.
    await db.batch(SPLIT.map((sql) => db.prepare(sql))).catch((e) => {
      if (!/duplicate column/i.test(String(e?.message))) throw e;
    });
  }
  if (old) {
    await db.prepare('INSERT INTO people (id, role, name, created_at) SELECT id, role, name, created_at FROM users WHERE id NOT IN (SELECT id FROM people) ORDER BY rowid').run();
  }
  ready.add(db);
  return !!old || single;
}
