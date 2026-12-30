import { YEAR, MODULE_IDS, DEFAULT_CONFIG, ipcKey } from '../public/calc.js';
import { cleanCode, cleanFamily, isCode, isEasy, isFamily } from '../public/code.js';
import { ALL_DAYS, ICONS, MOMENTS } from '../public/stars.js';

export class BadRequest extends Error {}
const bad = (msg) => {
  throw new BadRequest(msg);
};

const IPC_KEYS = Array.from({ length: 11 }, (_, i) => ipcKey(i + 1));
const UNITS = ['vez', 'materia', 'mes'];

export function text(v, label, max, { optional = false } = {}) {
  if (optional && (v === undefined || v === null || v === '')) return '';
  if (typeof v !== 'string' || !v.trim() || v.trim().length > max) bad(`${label}: escribí entre 1 y ${max} caracteres.`);
  return v.trim();
}

export function number(v, label, min, max, { integer = false } = {}) {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max || (integer && !Number.isInteger(v))) {
    bad(`${label}: tiene que ser un número${integer ? ' entero' : ''} entre ${min} y ${max}.`);
  }
  return v;
}

export function oneOf(v, label, options) {
  if (!options.includes(v)) bad(`${label}: valor no válido.`);
  return v;
}

export function date(v, label) {
  const ok = typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v;
  return ok ? v : bad(`${label}: fecha no válida.`);
}

export function dateInYear(v) {
  date(v, 'Fecha');
  return +v.slice(0, 4) === YEAR ? v : bad(`Elegí una fecha de ${YEAR}.`);
}

/** La app no puede comprobar la edad: pide que quien da de alta lo confirme. */
export const adult = (v) => v === true || bad('Solo una persona mayor de 18 años puede dar de alta a otra. Marcá la confirmación.');

export function code(v) {
  const c = typeof v === 'string' ? cleanCode(v) : '';
  if (!isCode(c)) bad('La clave tiene que tener 4 caracteres o más.');
  return isEasy(c) ? bad('Esa clave es la primera que probaría cualquiera. Elegí otra.') : c;
}

export function family(v) {
  const user = typeof v === 'string' ? cleanFamily(v) : '';
  return isFamily(user) ? user : bad('Usuario de la familia: entre 3 y 24 letras o números, sin signos raros.');
}

export function config(c) {
  if (!c || typeof c !== 'object') bad('Configuración no válida.');
  const money = (v, label, min = 0) => number(v, label, min, 1e9, { integer: true });
  if (!Array.isArray(c.rules) || c.rules.length > 50) bad('Reglas: hasta 50.');
  const kind = oneOf(c.kind ?? 'plata', 'Tipo de mensualidad', ['plata', 'otra']);
  // Se muestra pegado a cada monto, también dentro de atributos: por eso solo letras, números y espacios.
  const thing = kind === 'otra' ? text(c.thing, 'Qué reciben', 24) : '';
  if (!/^[\p{L}\p{N} ]*$/u.test(thing)) bad('Qué reciben: usá solo letras, números y espacios.');
  return {
    kind,
    thing,
    base: money(c.base, 'Mensualidad base'),
    day: number(c.day, 'Día del mes', 1, 28, { integer: true }),
    usdAuto: c.usdAuto !== false,
    usd: number(c.usd, 'Dólar de referencia', 1, 1e9),
    usdDate: c.usdDate ? date(c.usdDate, 'Fecha de la cotización') : DEFAULT_CONFIG.usdDate,
    hora: money(c.hora, 'Hora de trabajo', 1),
    ipc: Object.fromEntries(Object.entries(c.ipc ?? {}).map(([k, v]) => [oneOf(k, 'Mes del IPC', IPC_KEYS), number(v, 'IPC', -10, 100)])),
    mods: Object.fromEntries(Object.entries(c.mods ?? {}).map(([k, v]) => [oneOf(k, 'Módulo', MODULE_IDS), money(v, 'Premio del módulo')])),
    passPct: number(c.passPct, 'Nota para aprobar', 1, 100, { integer: true }),
    rules: c.rules.map((r) => ({
      id: text(r?.id, 'Regla', 40),
      name: text(r.name, 'Nombre de la regla', 80),
      type: oneOf(r.type, 'Tipo de regla', ['premio', 'costo']),
      amount: money(r.amount, 'Monto de la regla'),
      unit: oneOf(r.unit, 'Unidad de la regla', UNITS),
    })),
  };
}

/** Datos de una tarea. El hijo, si viene, lo verifica quien llama contra la base. */
export function task(t) {
  return {
    kid: t?.kid ? text(t.kid, 'Hijo', 40) : null,
    name: text(t?.name, 'Nombre de la tarea', 60),
    icon: oneOf(t.icon, 'Dibujo', ICONS),
    moment: oneOf(t.moment, 'Momento', Object.keys(MOMENTS)),
    stars: number(t.stars, 'Estrellas', 1, 5, { integer: true }),
    days: number(t.days, 'Días', 1, ALL_DAYS, { integer: true }),
  };
}
