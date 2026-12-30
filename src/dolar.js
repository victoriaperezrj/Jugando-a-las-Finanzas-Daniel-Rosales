import { saveIssue } from './monitor.js';

// El dólar MEP no tiene una publicación oficial: sale de comprar un bono en pesos y venderlo en dólares.
// Estas páginas gratuitas lo calculan. Si la primera no responde o trae algo raro, se usa la segunda.
const SOURCES = [
  ['dolarapi.com', 'https://dolarapi.com/v1/dolares/bolsa', (d) => [d.venta, Date.parse(d.fechaActualizacion)]],
  ['criptoya.com', 'https://criptoya.com/api/dolar', (d) => [d.mep.al30['24hs'].price, d.mep.al30['24hs'].timestamp * 1000]],
];
const EVERY = 3 * 60e3;
const WAIT = 4000;
const DAY = 864e5;

const show = (row) => (row?.value ? { value: row.value, at: row.at, source: row.source } : null);
export const lastDolar = async (db) => show(await db.prepare("SELECT * FROM quotes WHERE id = 'mep'").first());

async function ask([source, url, read], prev, now) {
  const res = await fetch(url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(WAIT) });
  if (!res.ok) throw new Error(`respondió ${res.status}`);
  const [value, at] = read(await res.json());
  if (typeof value !== 'number' || !(value > 1 && value < 1e6)) throw new Error('no trajo un precio');
  // Un salto así en pocos días es un error de la página, no del mercado.
  if (prev?.value && now - prev.got_at < 7 * DAY && Math.abs(Math.log(value / prev.value)) > Math.log(1.5)) throw new Error('trajo un precio muy distinto al anterior');
  return { source, value: Math.round(value * 100) / 100, at: at > 0 && at <= now ? at : now };
}

/** Última cotización. Como mucho cada tres minutos, un solo pedido sale a buscar otra; los demás usan la guardada. */
export async function freshDolar(db, now) {
  const mine = await db
    .prepare("INSERT INTO quotes (id, checked_at) VALUES ('mep', ?1) ON CONFLICT (id) DO UPDATE SET checked_at = ?1 WHERE checked_at <= ?2")
    .bind(now, now - EVERY)
    .run();
  const prev = await db.prepare("SELECT * FROM quotes WHERE id = 'mep'").first();
  if (!mine.meta.changes) return show(prev);
  const errors = [];
  let best = null;
  for (const s of SOURCES) {
    try {
      const q = await ask(s, prev, now);
      if (!best || q.at > best.at) best = q;
      // Con feriados pueden pasar cuatro días sin mercado. Más que eso es una página que dejó de actualizarse.
      if (now - best.at < 5 * DAY) break;
    } catch (e) {
      errors.push(`${s[0]} ${e?.name === 'TimeoutError' ? 'no respondió a tiempo' : e.message}`);
    }
  }
  if (!best) {
    if (now - (prev.got_at ?? 0) > DAY) await saveIssue(db, { side: 'servidor', text: `No se pudo actualizar el dólar MEP: ${errors.join('; ')}`, place: 'dolar' }, now);
    return show(prev);
  }
  await db.prepare("UPDATE quotes SET value = ?, at = ?, source = ?, got_at = ? WHERE id = 'mep'").bind(best.value, best.at, best.source, now).run();
  return best;
}
