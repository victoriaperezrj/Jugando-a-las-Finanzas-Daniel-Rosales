import { esc } from './dom.js';
import { titleOf } from './practice.js';

// Control de la app: lo ve solo quien administra. Los datos salen de GET /api/monitor.
const LETTERS = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];
const count = (n, one, many) => `${n.toLocaleString('es-AR')} ${n === 1 ? one : many}`;
const percent = (a, b) => Math.round((a / b) * 100);

/** "hoy 14:20", "ayer 9:05" o "29 dic 19:23". */
export function moment(at, now = Date.now()) {
  const date = (t) => new Date(t).toDateString();
  const hour = new Date(at).toLocaleTimeString('es-AR', { hour: 'numeric', minute: '2-digit', hourCycle: 'h23' });
  if (date(at) === date(now)) return `hoy ${hour}`;
  if (date(at) === date(now - 864e5)) return `ayer ${hour}`;
  return `${new Date(at).toLocaleDateString('es-AR', { day: 'numeric', month: 'short' })} ${hour}`;
}

/** Resumen para el saludo. */
export function controlHead(m) {
  const n = m.issues.length;
  const hours = m.week.minutes >= 600;
  return `<p>${n ? `Hay ${count(n, 'error', 'errores')} para mirar, acá abajo.` : 'La app no tiene errores pendientes.'} Uso de la familia en los últimos 7 días:</p>
    <ul class="trio"><li><b>${m.week.active} de ${m.family}</b>la usaron</li><li><b>${m.week.exercises}</b>${m.week.exercises === 1 ? 'ejercicio' : 'ejercicios'}</li><li><b>${hours ? Math.round(m.week.minutes / 60) : m.week.minutes}</b>${hours ? 'horas' : m.week.minutes === 1 ? 'minuto' : 'minutos'}</li></ul>`;
}

const nameIn = (m, id) => m.people.find((p) => p.id === id)?.name;
const issueDetail = (m, x) =>
  [
    x.side === 'servidor' ? 'En el servidor' : `En la pantalla de ${nameIn(m, x.user) ?? (x.family ? `alguien de la familia ${x.family}` : 'alguien que todavía no había entrado')}`,
    count(x.n, 'vez', 'veces'),
    `la última ${moment(x.last)}`,
    x.device,
    x.place,
  ].filter(Boolean).join(', ');

/** Texto para pegarle a quien programa. */
export const issuesText = (m) => m.issues.map((x) => `- ${x.text}\n  ${issueDetail({ people: [] }, { ...x, user: null, family: null }).replace('En la pantalla de alguien que todavía no había entrado', 'En la pantalla')}`).join('\n');

function issuesHtml(m) {
  if (!m.issues.length) return `<p class="fine"><i aria-hidden="true">✓</i><span>Sin errores pendientes${m.since ? `. Se anotan desde el ${new Date(m.since).toLocaleDateString('es-AR', { day: 'numeric', month: 'long' })}` : ''}.</span></p>`;
  return `${m.issues.map((x) => `<div class="rowbox"><span><b>${esc(x.text)}</b><br><span class="mut small-t">${esc(issueDetail(m, x))}</span></span><button type="button" class="small" data-solved="${x.id}">Ya está resuelto</button></div>`).join('')}
    <button type="button" id="copyissues">Copiar errores</button>`;
}

function personRow(m, p) {
  const did = [p.exercises && `${count(p.exercises, 'ejercicio', 'ejercicios')}, ${percent(p.right, p.exercises)}% bien`, p.tasks && count(p.tasks, 'tarea', 'tareas')].filter(Boolean).join(', ');
  const cells = p.minutes.map((n, i) => `<td${n ? ' class="on"' : ''}><span title="${n} min">${n || '<span class="sr">0</span>'}</span></td>`).join('');
  return `<tr><th scope="row" colspan="7">${esc(p.name)}${p.admin ? ' <span class="mut">(vos, no suma)</span>' : ''}<small>${p.last ? `Última vez ${moment(p.last)}` : 'Todavía no entró'}${did ? `. ${did}` : ''}</small></th></tr><tr>${cells}</tr>`;
}

/** Las demás familias, solo con totales: quiénes son y qué responden queda en cada casa. */
function familiesHtml(m) {
  if (!m.families.length) return '<p class="mut">Todavía no se sumó ninguna. Compartí el link de la app: cada una crea su usuario y se arma sola.</p>';
  return m.families
    .map((f) => {
      const use = f.active ? `En 7 días: ${count(f.active, 'persona', 'personas')}, ${count(f.minutes, 'minuto', 'minutos')} y ${count(f.exercises, 'ejercicio', 'ejercicios')}.` : 'Sin uso en los últimos 7 días.';
      return `<div class="rowbox"><span><b>${esc(f.user)}</b> <span class="mut">${count(f.adults, 'adulto', 'adultos')} y ${count(f.kids, 'chico', 'chicos')}</span><br><span class="mut small-t">${f.started ? use : 'No terminó los primeros pasos.'} ${f.last ? `Última vez ${moment(f.last)}.` : ''}</span></span></div>`;
    })
    .join('');
}

const factsHtml = (m) => {
  const s = m.speed;
  const phones = m.people.filter((p) => p.device);
  return `<ul class="facts">
    <li><span>Cuánto tarda en abrir</span><b>${s.ms ? `${(s.ms / 1000).toLocaleString('es-AR', { maximumFractionDigits: 1, minimumFractionDigits: 1 })} s` : 'Sin datos todavía'}</b></li>
    <li><span>Claves mal escritas, últimas 24 horas</span><b>${m.wrong}</b></li>
    ${m.hard.map((c) => `<li><span>Les cuesta: ${esc(titleOf(c.concept))}</span><b>${percent(c.ok, c.n)}% bien</b></li>`).join('')}
    ${phones.map((p) => `<li><span>Pantalla de ${esc(p.name)}</span><b>${esc(p.device)}<br>${esc(p.screen)}</b></li>`).join('')}
  </ul>`;
};

export function controlHtml(m) {
  const b = m.before;
  return `<h2>Control de la app</h2>
    <h3>Errores</h3>${issuesHtml(m)}
    <h3>Minutos de uso por día</h3>
    <table class="use"><thead><tr>${m.days.map((d, i) => `<th scope="col">${i === 6 ? 'Hoy' : `<abbr title="${d}">${LETTERS[new Date(d).getUTCDay()]}</abbr>`}</th>`).join('')}</tr></thead><tbody>${m.people.map((p) => personRow(m, p)).join('')}</tbody></table>
    ${b.minutes ? `<p class="mut small-t">En los 7 días anteriores: ${count(b.active, 'persona', 'personas')}, ${count(b.exercises, 'ejercicio', 'ejercicios')} y ${count(b.minutes, 'minuto', 'minutos')}.</p>` : ''}
    <h3>Otras familias${m.families.length ? ` (${m.families.length})` : ''}</h3>${familiesHtml(m)}
    <h3>Funcionamiento</h3>${factsHtml(m)}`;
}
