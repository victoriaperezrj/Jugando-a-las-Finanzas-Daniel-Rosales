// Cálculo de la mensualidad. Lo usan el navegador y el servidor, así los dos llegan siempre al mismo número.
export const YEAR = 2027;
export const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
export const MODULE_IDS = ['m1', 'm2', 'm3', 'm4', 'm5'];

export const DEFAULT_CONFIG = {
  kind: 'plata', // u 'otra': minutos, puntos… En ese caso `thing` dice qué, y no hay inflación, dólares ni horas de trabajo
  thing: '',
  base: 50000,
  day: 5,
  usdAuto: true, // el dólar MEP se actualiza solo; `usd` es para cargarlo a mano, y mientras no haya cotización
  usd: 1645,
  usdDate: '2026-12-16',
  hora: 5600,
  ipc: {},
  mods: {},
  passPct: 80,
  rules: [
    { id: 'r1', name: 'Decir malas palabras', type: 'costo', amount: 3000, unit: 'vez' },
    { id: 'r2', name: 'Nota menor a 8', type: 'costo', amount: 20000, unit: 'materia' },
    { id: 'r3', name: 'Habitación limpia todo el mes', type: 'premio', amount: 10000, unit: 'mes' },
    { id: 'r4', name: 'Nota mayor a 8', type: 'premio', amount: 5000, unit: 'materia' },
  ],
};

/** Redondea a un número fácil de decir: 36 es 35, 240 es 250. */
function round(n) {
  if (n < 10) return Math.max(1, Math.round(n));
  const by = 5 * 10 ** (Math.floor(Math.log10(n)) - 1);
  return Math.round(n / by) * by;
}

/** Configuración para arrancar: los mismos premios y costos, en proporción a lo que recibe cada hijo. */
export function startConfig({ kind, thing = '', base, day }) {
  const part = (n) => Math.min(base, round((n * base) / DEFAULT_CONFIG.base));
  return {
    ...DEFAULT_CONFIG, kind, thing, base, day, ipc: {},
    mods: Object.fromEntries(MODULE_IDS.map((id, i) => [id, part(2000 * (i + 1))])),
    rules: DEFAULT_CONFIG.rules.map((r) => ({ ...r, amount: part(r.amount) })),
  };
}

const isNumber = (v) => v !== undefined && v !== null && v !== '' && Number.isFinite(+v);

// La transferencia del mes m se ajusta por el IPC de m-2: el último publicado antes del día de pago.
export function ipcKey(m) {
  const i = m - 2;
  return i < 0 ? `${YEAR - 1}-${String(13 + i).padStart(2, '0')}` : `${YEAR}-${String(i + 1).padStart(2, '0')}`;
}

export function ipcName(m) {
  const i = m - 2;
  return i < 0 ? `${MONTHS[12 + i]} ${YEAR - 1}` : `${MONTHS[i]} ${YEAR}`;
}

/** Mensualidad base de cada mes, ajustada por IPC. Enero arranca con la base inicial. */
export function bases(cfg) {
  const out = [{ b: cfg.base, ipc: null }];
  for (let m = 1; m < 12; m++) {
    const v = cfg.kind === 'otra' ? null : cfg.ipc?.[ipcKey(m)];
    const ipc = isNumber(v) ? +v : null;
    out.push({ b: Math.round(out[m - 1].b * (1 + (ipc ?? 0) / 100)), ipc });
  }
  return out;
}

/** Valor de la hora de trabajo en el mes m: acompaña el mismo ajuste que la mensualidad. */
export function hourAt(cfg, m) {
  const i = Math.max(0, Math.min(11, m));
  return Math.round(cfg.hora * (cfg.base ? bases(cfg)[i].b / cfg.base : 1));
}

export function modulePrize(cfg, id) {
  const v = cfg.mods?.[id];
  return isNumber(v) ? +v : 2000 * (MODULE_IDS.indexOf(id) + 1);
}

/** Primera transferencia que incluye un premio ganado en esa fecha. */
export function startIndex(date) {
  const y = +date.slice(0, 4);
  return y < YEAR ? 0 : y > YEAR ? 12 : +date.slice(5, 7);
}

/** Mes (0 a 11) de la próxima transferencia; 12 si el año ya terminó. `paid` son los meses ya transferidos. */
export function nextIndex(cfg, today, paid = []) {
  const [y, m, d] = today.split('-').map(Number);
  let i = y < YEAR ? 0 : y > YEAR ? 12 : d <= cfg.day ? m - 1 : m;
  while (i < 12 && paid.includes(i)) i++;
  return i;
}

/**
 * Estado de cuenta del año para un hijo.
 *   events:   [{ type, amount, qty, date }]
 *   modules:  [{ date, prize }]            solo los aprobados por un padre
 *   payments: [{ month, amount, base }]    transferencias ya hechas
 * Una transferencia hecha no se reescribe: si después cambia algo de ese mes, la diferencia pasa a la siguiente.
 */
export function calc(cfg, { events = [], modules = [], payments = [] }) {
  const pr = Array(12).fill(0);
  const co = Array(12).fill(0);
  for (const e of events) {
    if (!e.date || +e.date.slice(0, 4) !== YEAR) continue;
    const m = +e.date.slice(5, 7) - 1;
    const v = (+e.amount || 0) * (+e.qty || 1);
    if (e.type === 'premio') pr[m] += v;
    else co[m] += v;
  }
  const bonus = (m) => modules.reduce((sum, x) => sum + (m >= startIndex(x.date) ? +x.prize : 0), 0);
  const B = bases(cfg);
  const rows = [];
  let carry = 0;
  for (let m = 0; m < 12; m++) {
    const pay = payments.find((x) => x.month === m);
    const b = pay ? pay.base : B[m].b;
    const mb = bonus(m);
    const p = m ? pr[m - 1] : 0;
    const c = m ? co[m - 1] : 0;
    const raw = b + mb + p - c + carry;
    const t = pay ? pay.amount : Math.max(0, raw);
    const next = raw - t;
    rows.push({ m, b, ipc: B[m].ipc, mb, p, c, carry, t, next, paid: !!pay });
    carry = next;
  }
  const dec = { p: pr[11], c: co[11], carry, t: Math.max(0, B[11].b + bonus(12) + pr[11] - co[11] + carry) };
  return { rows, pr, co, dec };
}
