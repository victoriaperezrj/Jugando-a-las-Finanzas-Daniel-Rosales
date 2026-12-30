import { YEAR, MONTHS, MODULE_IDS, bases, calc, hourAt, ipcKey, ipcName, modulePrize, nextIndex, startIndex } from './calc.js';
import { LESSONS, MODULES } from './lessons.js';
import { ALL_DAYS, ICONS, MOMENTS, SPECIES, SUGGESTED, WEARS, isDue, nextWear, stage } from './stars.js';
import { coinSvg, petName, petSvg } from './pets.js';
import { $, $$, esc } from './dom.js';
import { ICON, TIPS, CONCEPTS, exercise, isStale, lessonFor, levelOf, nextOf, reviewFor, titleOf, weakest } from './practice.js';
import { closeFull, hideFull, showFull, startLesson } from './lesson.js';
import { celebrate, primeAudio } from './party.js';
import { songUrls } from './song.js';
import { cleanCode, cleanFamily, codeInLink, suggestCode } from './code.js';
import { closeStart, inviteText, openStart } from './start.js';
import { controlHead, controlHtml, issuesText, moment } from './control.js';

const POLL_MS = 30_000;
const DOLAR_MS = 3 * 60_000;
const COLORS = ['var(--k1)', 'var(--k2)', 'var(--k3)', 'var(--k4)'];
const INITIALS = ['E', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
const UNITS = { vez: 'por vez', materia: 'por materia', mes: 'por mes' };

const cap = (s) => s[0].toUpperCase() + s.slice(1);

let S = null; // último estado que mandó el servidor
let lastRaw = '';
let cfg = null; // copia editable de la configuración
let curMod = null;
let exam = null; // { kid, module, date, questions, answers }
let examResult = null;
let editing = null; // persona que se está editando en Familia
let editingTask = null;
let fresh = null; // { name, code } recién guardado: el servidor no vuelve a mostrar la clave
let tab = ''; // sección abierta en el celular
let control = null; // uso y errores, solo para quien administra
let controlAt = 0;
let openMs = null; // lo que tardó en aparecer la primera pantalla

// ---------- Servidor ----------
class ApiError extends Error {
  constructor(status, data) {
    super(data.error || 'No se pudo completar. Probá de nuevo.');
    this.status = status;
    this.data = data;
  }
}

async function api(method, path, body) {
  let res;
  const limit = new AbortController();
  const timer = setTimeout(() => limit.abort(), 15_000);
  try {
    res = await fetch(`/api/${path}`, {
      signal: limit.signal,
      method,
      headers: method === 'GET' ? {} : { 'x-jf': '1', 'content-type': 'application/json' },
      body: method === 'GET' ? undefined : JSON.stringify(body ?? {}),
    });
  } catch {
    if (limit.signal.aborted) window.jf.report('El servidor no contestó en 15 segundos', `${method} ${path.split('/')[0]}`);
    throw new ApiError(0, { error: 'Sin conexión. Revisá internet y probá de nuevo.' });
  } finally {
    clearTimeout(timer);
  }
  const data = await res.json().catch(() => ({}));
  // Las fallas de la app las anota el servidor; esto es para cuando no llegó ni a responder.
  if (res.status >= 500 && !data.error) window.jf.report(`El servidor respondió ${res.status}`, `${method} ${path.split('/')[0]}`);
  if (!res.ok) throw new ApiError(res.status, data);
  return data;
}

let toastT;
function toast(text, error = false, undo = null) {
  const t = $('#toast');
  t.textContent = text;
  t.classList.toggle('act', !!undo);
  if (undo) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = 'Deshacer';
    b.onclick = () => {
      t.hidden = true;
      undo();
    };
    t.append(b);
  }
  t.classList.toggle('err', error);
  t.hidden = false;
  clearTimeout(toastT);
  toastT = setTimeout(() => (t.hidden = true), undo ? 8000 : error ? 7000 : 3500);
}

/** Ejecuta una acción contra el servidor, avisa el resultado y actualiza la pantalla. */
async function act(fn, ok) {
  try {
    const r = await fn();
    if (ok) toast(ok);
    await refresh();
    return r ?? true;
  } catch (e) {
    if (e.status === 401) return showGate();
    toast(e.message, true);
    if (e.status === 409) await refresh();
    return null;
  }
}

async function refresh(ahead) {
  try {
    const data = ahead ?? (await api('GET', 'state'));
    $('#sync').textContent = `Actualizado ${time(Date.now())}`;
    $('#sync').classList.remove('off');
    const { visits, ...rest } = data;
    S = data;
    const raw = JSON.stringify(rest);
    if (raw !== lastRaw) {
      lastRaw = raw;
      if (!saving) cfg = JSON.parse(JSON.stringify(data.config));
      render();
    }
    if (isParent()) renderVisits();
    loadControl();
  } catch (e) {
    if (e.status === 401) return showGate();
    $('#sync').textContent = 'Sin conexión: puede haber cambios que no ves';
    $('#sync').classList.add('off');
  }
}

// ---------- Entrada ----------
// El link es uno solo para todos, de cualquier familia. Los que se mandaron antes traían la clave: ahora solo la dejan escrita.
const FAMILY_KEY = 'familia';
/** El usuario de la familia que entró en este dispositivo: '' si entra sin usuario, null si todavía no entró nadie. */
function lastFamily() {
  try {
    return localStorage.getItem(FAMILY_KEY);
  } catch {
    return null;
  }
}
function keepFamily(user) {
  try {
    if (user === null) localStorage.removeItem(FAMILY_KEY);
    else localStorage.setItem(FAMILY_KEY, user);
  } catch {}
}

const linkCode = () => codeInLink(location.hash);
const dropHash = () => history.replaceState(null, '', location.pathname);

// La escena de la entrada: el carpincho con la moneda, y los demás a los costados (en pantallas angostas quedan dos).
$('#cast').innerHTML = ['panda', 'gato', 'carpincho', 'zorro', 'conejo'].map((s) => `<span class="${s === 'carpincho' ? 'lead' : ''}">${s === 'carpincho' ? `<i>${coinSvg()}</i>` : ''}${petSvg(s, 0)}</span>`).join('');

/** La primera pantalla ya está a la vista. */
function shown() {
  if (window.jf.ready) return;
  window.jf.ready = true;
  if (!document.hidden) openMs = Math.round(performance.now());
}

const gateHtml = (mode, title, html, first = false) => {
  $('#gateform').dataset.mode = mode;
  $('#gatetitle').textContent = title;
  $('#gateform').innerHTML = html;
  $('#gate').classList.toggle('compact', mode === 'setup' || mode === 'families');
  $('#gate').classList.toggle('first', first);
  scrollTo(0, 0);
  shown();
};
const BRAND = 'Jugando a las finanzas';
// Que el celular ofrezca guardar la clave: quien la olvida depende de que otra persona se la cambie.
const codeInput = (attrs) => `<input name="code" class="pin" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="go" ${attrs}>`;
// Se escribe oculta; “Ver” sirve para controlarla antes de entrar.
const secretCode = `<span class="peek">${codeInput('id="code" type="password" autocomplete="current-password" required')}<button type="button" id="peek" aria-pressed="false">Ver</button></span>`;
const errorLine = (text = '') => `<p class="dn" id="gerr" role="alert">${esc(text)}</p>`;
const waitText = (seconds) => (seconds ? ` Faltan ${seconds < 90 ? `${seconds} segundos` : `${Math.ceil(seconds / 60)} minutos`}.` : '');
const failText = (e) => e.message + waitText(e.data?.retryInSeconds);
const CODE_HINT = 'La que quieras: números, letras o las dos cosas, desde 4 y tan larga como quieras. Un teléfono o un cumpleaños sirven, pero los conoce toda la familia.';

/** Al abrir, los datos se piden junto con la sesión: si ya estaba adentro, se ahorra una ida y vuelta. */
async function showGate(opening) {
  const ahead = opening === true && api('GET', 'state').catch(() => null);
  hideFull();
  closeStart();
  S = null;
  fresh = null;
  lastRaw = '';
  exam = null;
  examResult = null;
  stopClock();
  stopTeam();
  $('#app').hidden = true;
  $('#gate').hidden = false;
  const asked = api('GET', 'session').catch((e) => ({ error: e.message }));
  const data = await ahead;
  if (data) {
    if (linkCode()) dropHash();
    return enter(data);
  }
  const s = await asked;
  if (s.error) return showRetry(s.error);
  if (s.state === 'setup') return showSetup(s.canSetup);
  const code = linkCode();
  if (code) dropHash();
  return s.state === 'signed-in' ? enter() : showLogin(code);
}

const showRetry = (text) => gateHtml('', BRAND, `${errorLine(text)}<button type="button" class="pri" id="retry">Reintentar</button>`);

function showSetup(ready) {
  if (!ready) return gateHtml('', 'Falta un paso', '<p>Cargá el secreto <b>SETUP_CODE</b> en la configuración del Worker en Cloudflare y volvé a abrir esta página. Es el código que habilita la primera cuenta.</p><button type="button" id="retry">Ya lo cargué</button>');
  gateHtml(
    'setup',
    'Primera vez',
    `<p class="mut">Creá la cuenta de quien va a administrar la app. Después vas a poder agregar a la familia.</p>
     <label>Código de instalación<input name="setup" type="password" autocomplete="off" required></label>
     <label>Tu nombre<input name="name" maxlength="40" autocomplete="given-name" required></label>
     <label>Tu clave para entrar${codeInput('autocomplete="new-password" required')}</label>
     <p class="mut small-t">${CODE_HINT}</p>
     <label class="check"><input type="checkbox" name="adult" required><span>Soy mayor de 18 años</span></label>
     ${errorLine()}<button class="pri" type="submit">Crear cuenta</button>`,
  );
  $('#gateform input').focus();
}

function showLogin(code) {
  // Los links con la clave adentro son de cuando había una sola familia, que entra sin usuario.
  const known = code ? '' : lastFamily();
  const asks = known === null;
  gateHtml(
    'login',
    BRAND,
    `${asks
      ? `<label>Usuario de la familia<input name="family" maxlength="40" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="next" placeholder="Si no tenés, dejalo vacío"></label>`
      : `<div class="fam1"><span>${known ? `Familia <b>${esc(known)}</b>` : 'Tu familia ya entró acá'}</span><button type="button" id="otherfam">Soy de otra</button></div><input name="family" type="text" autocomplete="username" value="${esc(known)}" hidden>`}
     <label for="code">Tu clave</label>${secretCode}
     ${errorLine()}<button class="pri" type="submit">Entrar</button>
     <p class="or">¿Es la primera vez en tu casa?</p><button type="button" id="newfam">Crear mi familia</button>`,
    asks,
  );
  $('#code').value = code;
  // Con el dedo, que el teclado no tape la entrada antes de verla.
  if (!matchMedia('(pointer: coarse)').matches) $(asks ? '#gateform [name=family]' : '#code').focus();
}

/** Alta de una familia nueva. La hace un adulto, que después agrega a los demás. */
function showSignup() {
  gateHtml(
    'families',
    'Creá tu familia',
    `<label>Usuario de la familia<input name="user" maxlength="40" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="next" placeholder="Ej.: losperez" required></label>
     <p class="mut small-t">Una sola palabra. Lo van a usar todos en tu casa para entrar.</p>
     <label>Tu nombre<input name="name" maxlength="40" autocomplete="given-name" enterkeyhint="next" required></label>
     <label>Tu clave o PIN${codeInput('autocomplete="new-password" required')}</label>
     <p class="mut small-t">Números o letras, desde 4. Anotala: si la olvidás, nadie de tu familia la puede cambiar.</p>
     <label class="check"><input type="checkbox" name="adult" required><span>Soy mayor de 18 años</span></label>
     ${errorLine()}<button class="pri" type="submit">Crear mi familia</button>
     <button type="button" id="haveuser">Ya tengo usuario</button>
     <p class="mut small-t">Es una versión de prueba. Lo que cargues lo ve solo tu familia; el control de quien administra la app muestra cuánto la usa cada una, sin nombres ni respuestas. Podés borrar todo cuando quieras.</p>`,
  );
  if (!matchMedia('(pointer: coarse)').matches) $('#gateform input').focus();
}

async function enter(data) {
  curMod = null;
  editing = null;
  editingTask = null;
  control = null;
  controlAt = 0;
  tab = '';
  await refresh(data);
  if (!S) {
    // Se cortó la conexión justo al entrar: la sesión ya está abierta, alcanza con reintentar.
    if (!$('#gateform').querySelector('[type=submit]:enabled, #retry')) showRetry('Sin conexión. Revisá internet y probá de nuevo.');
    return;
  }
  $('#uadult').checked = false; // lo confirma cada persona que entra
  resetUserForm();
  openApp();
}

function openApp() {
  loadUnsent();
  sendPractice();
  keepFamily(S.family.user);
  $('#gate').hidden = true;
  $('#gateform').innerHTML = '';
  // Quien creó la familia pasa una vez por los primeros pasos.
  const starting = !S.family.started && S.family.owner === S.me.id;
  if (starting) openStart({ state: () => S, api, act, toast, copy, sure, done: endStart });
  $('#app').hidden = starting;
  openSection();
  scrollTo(0, 0);
  shown();
  loadDolar();
  api('POST', 'opened', { ms: openMs, device: window.jf.device(), screen: window.jf.screen() }).catch(() => {});
  openMs = null;
}

function endStart() {
  closeStart();
  $('#app').hidden = false;
  tab = '';
  renderTabs();
  scrollTo(0, 0);
}

/** Uso y errores, como mucho una vez por minuto. */
async function loadControl(force) {
  if (!S?.me.admin || (!force && Date.now() - controlAt < 60_000)) return;
  controlAt = Date.now();
  try {
    control = await api('GET', 'monitor');
  } catch {
    controlAt = 0;
  }
  if (!S) return;
  renderHello();
  renderControl();
}

function renderControl() {
  $('#control').hidden = !S.me.admin || !control;
  $('#control').innerHTML = control && S.me.admin ? controlHtml(control) : '';
}

// Al escribir en el celular la escena se achica, para que el campo y el botón queden arriba del teclado. No vuelve a crecer: movería el botón justo al tocarlo.
$('#gateform').addEventListener('focusin', (e) => e.target.matches('input') && matchMedia('(pointer: coarse)').matches && $('#gate').classList.add('compact'));

const listNames = (people) => new Intl.ListFormat('es').format(people.map((p) => p.name));
if (navigator.standalone || matchMedia('(display-mode: standalone)').matches) $('#install').remove();

$('#gateform').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  const btn = f.querySelector('[type=submit]');
  btn.disabled = true;
  // Los navegadores ofrecen guardar la clave solo si el campo está oculto al enviar.
  if (f.dataset.mode === 'login') f.querySelector('.pin').type = 'password';
  try {
    const { adult, ...body } = Object.fromEntries(new FormData(f));
    await api('POST', f.dataset.mode, adult ? { ...body, adult: true } : body);
    await enter();
  } catch (err) {
    $('#gerr').textContent = failText(err);
    btn.disabled = false;
    if (err.data?.field) f.elements[err.data.field].select();
    else f.querySelector('.pin')?.select();
  }
});

// ---------- Formatos ----------
const digits = (n) => Math.abs(Math.round(n)).toLocaleString('es-AR');
const pesos = (n) => `${n < 0 ? '−' : ''}$${digits(n)}`;
// Cada familia elige qué recibe: plata u otra cosa (minutos, puntos…), que no tiene dólares, inflación ni horas de trabajo.
const money = () => cfg.kind !== 'otra';
const unit = () => (money() ? '' : ` ${esc(cfg.thing)}`);
const num = (n) => (money() ? pesos(n) : (n < 0 ? '−' : '') + digits(n)); // para tablas y listas, donde qué es ya se sabe
const fmt = (n) => num(n) + unit();
const big = (n) => `${num(n)}${money() ? '' : `<small>${esc(cfg.thing)}</small>`}`;
const sg = (n) => (n > 0 ? '+' : n < 0 ? '−' : '') + num(Math.abs(n));
// Para avisos, que son texto y no HTML.
const plain = (n) => (money() ? pesos(n) : `${digits(n)} ${cfg.thing}`);
const pay = () => (money() ? 'transferencia' : 'entrega');
// Si no hay cotización, o un adulto prefiere cargarla a mano, vale la de Reglas.
const liveDolar = () => (cfg.usdAuto === false ? null : S.dolar);
const dolar = () => liveDolar()?.value ?? cfg.usd;
const cents = (n) => n.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const U = (n) => `US$ ${(n / dolar()).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const UU = (n) => (money() ? ` <span class="usd">${U(n)}</span>` : '');
const pc = (v) => `${v > 0 ? '+' : ''}${(+v).toLocaleString('es-AR', { maximumFractionDigits: 2 })}%`;
const todayOf = (ts) => new Date(ts).toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }); // AAAA-MM-DD
const time = (t) => new Date(t).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });
const duration = (minutes) => {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return (h ? `${h} h` : '') + (h && m ? ' ' : '') + (m || !h ? `${m} min` : '');
};
const hourNow = () => hourAt(cfg, Math.min(11, next()));
const H = (n, m = Math.min(11, next())) => duration(Math.round((Math.abs(n) / (hourAt(cfg, m) || 1)) * 60));
const Hsum = (rows) => duration(Math.round(rows.reduce((a, x) => a + x.t / (hourAt(cfg, x.m) || 1), 0) * 60));
const day = (m) => `${cfg.day} de ${MONTHS[m]}`;
const dayAfter = (m) => (m < 11 ? day(m + 1) : `${cfg.day} de enero de ${YEAR + 1}`);

// ---------- Datos derivados ----------
const isParent = () => S?.me.role === 'parent';
const color = (k) => COLORS[k.color % COLORS.length];
const kidById = (id) => S.kids.find((k) => k.id === id);
const next = () => nextIndex(cfg, S.today);
const attemptsOf = (kid, module) => S.attempts.filter((a) => a.kid === kid && a.module === module);
const passedAttempt = (kid, module) => attemptsOf(kid, module).find((a) => a.status === 'approved' || a.status === 'pending');
const unlocked = (kid, i) => i === 0 || !!passedAttempt(kid, MODULE_IDS[i - 1]);
const account = (kid) =>
  calc(cfg, {
    events: S.events.filter((e) => e.kid === kid),
    modules: S.attempts.filter((a) => a.kid === kid && a.status === 'approved'),
    payments: S.payments.filter((p) => p.kid === kid),
  });
// Cada hijo tiene su propia "próxima": la primera que todavía no se marcó como hecha.
const nextFor = (kid) => nextIndex(cfg, S.today, S.payments.filter((p) => p.kid === kid).map((p) => p.month));
const nextAmount = (kid) => {
  const r = account(kid);
  const i = nextFor(kid);
  return i < 12 ? r.rows[i].t : r.dec.t;
};
const picked = (name) => $(`input[name=${name}]:checked`)?.value;

// ---------- Pantalla ----------
function render() {
  const parent = isParent();
  document.body.classList.toggle('kid-mode', !parent);
  document.body.classList.toggle('otra', !money());
  $$('.pago').forEach((x) => (x.textContent = pay()));
  $('#mode').innerHTML = `<span class="lg">${S.me.admin ? 'Administradora' : parent ? 'Modo padres' : 'Modo hijos'} · </span>${esc(S.me.name)}`;
  $('#kidrules').hidden = parent;
  $('#year').textContent = YEAR;
  const names = new Intl.ListFormat('es').format(S.kids.map((k) => k.name));
  $('#intro').textContent = `Presupuesto ${YEAR}${names && ` de ${names}`}: la mensualidad llega el día ${cfg.day}, y lo que pasa durante el mes suma o resta en la ${pay()} siguiente.`;
  $$('.needs-kids').forEach((x) => (x.hidden = !S.kids.length));
  $('#cronometro').hidden ||= !money();
  renderPickers();
  renderTick();
  renderHello();
  renderQuick();
  renderDolar();
  renderSteps();
  renderInbox();
  renderLearnSum();
  renderKids();
  renderConfig();
  renderPeople();
  renderStars();
  if (S.kids.length) {
    renderRuleOptions();
    renderStatement();
    renderList();
    renderLearn();
    renderClock();
  }
  simulate();
  renderTabs();
}

// En el celular se ve una sección por vez, con una barra abajo. En pantallas grandes se ve todo junto.
// La del medio es la acción principal y va elevada.
const TAB_ICONS = {
  home: 'M3 11.5 12 4l9 7.5M5.5 10v10h13V10M10 20v-5h4v5',
  star: 'm12 3.5 2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z',
  plus: 'M12 5v14M5 12h14',
  book: 'M12 6.5c-2-1.5-5-2-9-2V18c4 0 7 .5 9 2 2-1.5 5-2 9-2V4.5c-4 0-7 .5-9 2zM12 6.5V20',
  people: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 4.3a3.5 3.5 0 0 1 0 6.5M18.2 14.4c2 .9 3.3 2.9 3.3 5.6',
  wallet: 'M18 9V5.5H6a2 2 0 0 0 0 3.5h14.5v11H6a2 2 0 0 1-2-2V7.3M16.5 14.5h.01',
  play: 'M7 8h10a5 5 0 0 1 4.6 7l-.6 1.4a2.4 2.4 0 0 1-4 .7L15.5 15h-7L7 17.1a2.4 2.4 0 0 1-4-.7L2.4 15A5 5 0 0 1 7 8zM8 10v3M6.5 11.5h3M16 11.5h.01',
  rules: 'M6 5h12v15.5H6zM9 3.5h6v3H9zM9.5 11h5M9.5 15h5',
};
const icon = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${TAB_ICONS[name]}"/></svg>`;
const HOME = { kid: 'aprender', parent: 'plata' };
const TABS = {
  kid: [
    ['tareas', 'star', 'Hoy'],
    ['plata', 'wallet', 'Mi cuenta', 'estado', 'movimientos'],
    ['aprender', 'book', 'Aprender'],
    ['cronometro', 'play', 'Jugar', 'simulador'],
    ['simulador', 'play', 'Jugar'], // sin plata no hay cronómetro
    ['reglas', 'rules', 'Reglas', 'pie'],
  ],
  parent: [
    ['plata', 'home', 'Resumen', 'estado'],
    ['tareas', 'star', 'Tareas'],
    ['registrar', 'plus', 'Premiar', 'movimientos'],
    ['aprender', 'book', 'Aprender', 'cronometro', 'simulador'],
    ['familia', 'people', 'Familia', 'reglas', 'pie'],
  ],
};
const sectionsOf = ([first, , , ...rest]) => [first, ...rest];

const tabsNow = () => TABS[S.me.role].filter((t) => !$(`#${t[0]}`).hidden && (t[0] !== 'simulador' || !money()));

function renderTabs() {
  const list = tabsNow();
  if (!list.some((t) => t[0] === tab)) tab = HOME[S.me.role];
  const open = sectionsOf(list.find((t) => t[0] === tab));
  const pending = isParent() && S.attempts.some((a) => a.status === 'pending');
  $$('main > *, #pie').forEach((x) => x.classList.toggle('on', open.includes(x.id)));
  $('#tabs').innerHTML = list.map(([id, pic, label], i) => `<a href="#${id}"${id === tab ? ' aria-current="page"' : ''}${list.length === 5 && i === 2 ? ' class="mid"' : ''}><span>${icon(pic)}</span>${label}${id === 'plata' && pending ? '<i title="Hay exámenes para confirmar"></i>' : ''}</a>`).join('');
}

/** Abre la sección que nombra la dirección (#aprender). Así también funciona el botón Atrás del celular. */
function openSection() {
  const id = location.hash.slice(1);
  const t = S && tabsNow().find((x) => sectionsOf(x).includes(id));
  if (!t) return;
  tab = t[0];
  renderTabs();
  if (id === tab) scrollTo(0, $('#tabs').offsetHeight ? 0 : scrollY);
  else $(`#${id}`).scrollIntoView();
}

function renderPickers() {
  const key = JSON.stringify(S.kids);
  if ($('#fk').dataset.key === key) return;
  $('#fk').dataset.key = key;
  for (const box of $$('[data-kids]')) {
    const name = box.dataset.kids;
    const cur = picked(name);
    const sel = kidById(cur) ? cur : S.kids[0]?.id;
    box.innerHTML = S.kids.map((k) => `<label style="--k:${color(k)}"><input type="radio" name="${name}" value="${esc(k.id)}"${k.id === sel ? ' checked' : ''}><span>${esc(k.name)}</span></label>`).join('');
    box.hidden = !isParent() || S.kids.length < 2;
  }
  const f = $('#fk').value;
  $('#fk').innerHTML = `<option value="">Todos</option>${S.kids.map((k) => `<option value="${esc(k.id)}">${esc(k.name)}</option>`).join('')}`;
  if (kidById(f)) $('#fk').value = f;
}

function renderTick() {
  const parts = [];
  const i = next();
  if (i < 12) {
    const days = Math.round((Date.UTC(YEAR, i, cfg.day) - Date.parse(S.today)) / 864e5);
    parts.push(`<span>Próxima ${pay()} <b>${day(i)}</b> · ${days <= 0 ? 'hoy' : days === 1 ? 'falta 1 día' : `faltan ${days} días`}</span>`);
  }
  for (const k of S.kids) {
    const amount = nextAmount(k.id);
    const base = bases(cfg)[Math.min(11, nextFor(k.id))].b;
    const d = base ? ((amount - base) / base) * 100 : 0;
    parts.push(`<span>${esc(k.name.toUpperCase())} <b>${fmt(amount)}</b>${money() ? ` (${U(amount)})` : ''} ${d > 0 ? '▲' : d < 0 ? '▼' : '='} ${Math.abs(d).toFixed(0)}%</span>`);
  }
  if (money()) parts.push(`<span>Dólar MEP <b>$${cents(dolar())}</b></span><span>Hora de trabajo <b>${fmt(hourNow())}</b> (${U(hourNow())})</span>`);
  $('#tick').innerHTML = parts.join('');
}

/** Inicio de los adultos: saludo, lo próximo que hay que transferir y, enseguida, premiar o multar. */
function renderHello() {
  if (!isParent()) return;
  const month = Math.min(12, ...S.kids.map((k) => nextFor(k.id)));
  const due = S.kids.filter((k) => nextFor(k.id) === month);
  const money =
    S.kids.length && month < 12
      ? `<p>Próxima ${pay()}, ${day(month)}: <b>${fmt(due.reduce((a, k) => a + nextAmount(k.id), 0))}</b>${due.length > 1 ? ' en total' : ` para ${esc(due[0].name)}`}.</p>`
      : '<p>Acá vas a ver la mensualidad de los chicos y cómo vienen aprendiendo.</p>';
  // A quien administra le importa cómo anda la app; la plata de cada chico la ve igual, en su tarjeta.
  const head = !S.me.admin ? money : control ? controlHead(control) : '<p>Buscando cómo anda la app…</p>';
  $('#hello').innerHTML = `<h2>¡Hola, ${esc(S.me.name)}!</h2>${head}`;
  $('#mycode').dataset.uedit = S.me.id;
}

// ---------- Premiar o multar ----------
// Lo que más hace un adulto: elegir a quién y qué, dos toques. Se registra con la fecha de hoy y se puede deshacer.
const KINDS = { premio: ['Premiar', 'Premio', '+'], costo: ['Multar', 'Multa', '−'] };
let quick = null; // { kid, type, other }: la lista abierta
let applying = false;

const quickDate = () => (S.today < `${YEAR}-01-01` ? `${YEAR}-01-01` : S.today > `${YEAR}-12-31` ? `${YEAR}-12-31` : S.today);
/** Dónde se va a ver lo que se registre hoy: la primera transferencia que lo incluye. */
function quickNext(kid) {
  const { rows, dec } = account(kid);
  let i = startIndex(quickDate());
  while (i < 12 && rows[i].paid) i++;
  return { when: i < 12 ? day(i) : `${cfg.day} de enero de ${YEAR + 1}`, amount: i < 12 ? rows[i].t : dec.t };
}

function quickPanel(kid) {
  const { type, other } = quick;
  const [verb, , sign] = KINDS[type];
  if (other)
    return `<form class="qother" data-kid="${kid}"><label>Motivo<input name="name" maxlength="80" autocomplete="off" enterkeyhint="next" required></label>
      <label>${money() ? 'Monto en pesos' : `Cuánto (${esc(cfg.thing)})`}<input name="amount" type="number" min="1" max="1000000000" step="1" inputmode="numeric" required></label>
      <div class="acts"><button type="submit" class="pri">${verb}</button><button type="button" data-qother="">Volver</button></div></form>`;
  // Para que dos adultos no apliquen lo mismo dos veces.
  const today = S.events.filter((e) => e.kid === kid && e.date === quickDate() && todayOf(e.ts) === S.today);
  return `${today.length ? `<p class="qtoday">Hoy ya tiene: ${today.map((e) => `${esc(e.name)} (${KINDS[e.type][2]}${num(e.amount * e.qty)})`).join(', ')}.</p>` : ''}
    <div class="qrules">${cfg.rules
      .filter((r) => r.type === type)
      .map((r) => `<button type="button" class="q-${type}" data-apply="${esc(r.id)}"><span>${esc(r.name)}</span><b>${sign}${num(r.amount)}</b></button>`)
      .join('')}<button type="button" data-qother="1">Otro motivo…</button></div>`;
}

function renderQuick() {
  if (!isParent() || editingIn('.qother')) return;
  const html = S.kids
    .map((k) => {
      const { when, amount } = quickNext(k.id);
      const open = quick?.kid === k.id && quick.type;
      return `<div class="qk"><div class="qhd"><b>${esc(k.name)}</b><span>${when}: <b>${fmt(amount)}</b></span></div>
        <div class="qbt">${Object.entries(KINDS)
          .map(([type, [verb, , sign]]) => `<button type="button" class="q-${type}" data-quick="${type}" data-kid="${k.id}" aria-expanded="${open === type}" aria-label="${verb} a ${esc(k.name)}"><i aria-hidden="true">${sign}</i>${verb}</button>`)
          .join('')}</div>${open ? `<div class="qpan">${quickPanel(k.id)}</div>` : ''}</div>`;
    })
    .join('');
  $$('.quick').forEach((x) => (x.innerHTML = html));
}

async function applyQuick(box, kid, type, what) {
  if (applying) return;
  applying = true;
  $$('.qpan button').forEach((x) => (x.disabled = true));
  const name = kidById(kid).name;
  const made = await act(async () => {
    const r = await api('POST', 'events', { kid, qty: 1, date: quickDate(), note: '', ...what });
    quick = null;
    document.activeElement?.blur();
    return r;
  });
  applying = false;
  renderQuick();
  if (!made) return;
  const e = S.events.find((x) => x.id === made.id);
  box.querySelector(`[data-quick=${type}][data-kid="${kid}"]`)?.focus({ preventScroll: true });
  toast(`${KINDS[type][1]} para ${name}: ${e ? `${e.name}, ${KINDS[type][2]}\u2060${plain(e.amount)}` : 'listo'}.`, false, () => act(() => api('DELETE', `events/${made.id}`), `Deshecho. ${name} queda como antes.`));
}

// ---------- Dólar MEP ----------
/** La cuenta de la próxima mensualidad, escrita como se haría en una calculadora. */
function sumOf(k) {
  const i = nextFor(k.id);
  if (i > 11) return '';
  const x = account(k.id).rows[i];
  const parts = [[x.b, 'mensualidad'], [x.mb, 'módulos'], [x.p, 'premios'], [-x.c, 'multas'], [x.carry, x.carry < 0 ? 'deuda' : 'a favor']].filter(([v], j) => !j || v);
  const usd = x.t / dolar();
  return `<li><b>${isParent() ? `${esc(k.name)}, ` : 'Lo que te toca '}el ${day(i)}</b>
    <span class="calc">${parts.map(([v, what], j) => `${j ? (v < 0 ? ' − ' : ' + ') : ''}${pesos(Math.abs(v))} <small>${what}</small>`).join('')} = <b>${pesos(x.t)}</b></span>${x.next < 0 ? `<span class="mut small-t">Da menos que cero: recibe $0 y debe ${pesos(-x.next)} para el mes siguiente.</span>` : ''}
    <span class="calc">${pesos(x.t)} ÷ $${cents(dolar())} = <b>US$ ${cents(usd)}</b></span></li>`;
}

function renderDolar() {
  $('#dolar').hidden = !money();
  if (!money()) return;
  const live = liveDolar();
  $('#dolarnow').innerHTML = `<div class="big">$${cents(dolar())}</div><p class="mut">${live ? `Precio para comprar un dólar, ${moment(live.at)}. Se actualiza solo.` : cfg.usdAuto === false ? `Lo cargó un adulto con el valor del ${+cfg.usdDate.slice(8)} de ${MONTHS[+cfg.usdDate.slice(5, 7) - 1]}.` : 'Todavía no llegó la cotización de hoy: este es el último valor cargado a mano.'}</p>`;
  $('#dolarhow').innerHTML = `<ol>${S.kids.map(sumOf).join('')}</ol>
    <p>Hacé las mismas cuentas en una calculadora: tienen que dar igual.</p>
    <p>Para controlar el dólar, buscá “dólar MEP hoy” en cualquier diario. Puede haber unos pesos de diferencia, porque cada página lo calcula en otro momento. Se mueve de lunes a viernes mientras abre la Bolsa; el resto del tiempo vale el último precio.</p>${live ? `<p class="mut small-t">Fuente: ${esc(live.source)}</p>` : ''}`;
  if (!editingIn('#conv') && !$('#convn').value && S.kids.length) $('#convn').value = nextAmount(S.kids[0].id);
  convert();
}

function convert() {
  const n = Math.max(0, +$('#convn').value || 0);
  $('#convr').innerHTML = `${pesos(n)} ÷ $${cents(dolar())} = <b>US$ ${cents(n / dolar())}</b>`;
}

async function loadDolar() {
  if (!S || document.hidden || !money() || cfg.usdAuto === false) return;
  try {
    const { dolar: q } = await api('GET', 'dolar');
    if (!S || !q || (q.value === S.dolar?.value && q.at === S.dolar.at)) return;
    S.dolar = q;
    render();
  } catch {} // se queda con la última; vuelve a probar sola
}

/** Lo que falta para arrancar. Desaparece solo cuando está todo. */
function renderSteps() {
  if (!isParent()) return;
  const pending = S.people.filter((p) => !p.code);
  const steps = [
    [S.kids.length > 0, 'Agregar a los chicos', '<a href="#familia" class="btn small">Agregar</a>'],
    [!pending.length, pending.length ? `Ponerle una clave a ${esc(listNames(pending))} para que pueda${pending.length > 1 ? 'n' : ''} entrar` : 'Todos tienen su clave', '<a href="#familia" class="btn small">Poner claves</a>'],
    [S.stars.tasks.length > 0, 'Cargar las tareas que dan estrellas', S.kids.length ? '<a href="#tareas" class="btn small">Ver tareas</a>' : ''],
    [!!S.stars.goal || S.stars.achieved.length > 0, 'Elegir una meta para juntar estrellas entre todos', S.stars.tasks.length ? '<button type="button" class="small" data-goalform>Crear meta</button>' : ''],
  ];
  const ready = steps.filter(([done]) => done).length;
  const missing = ready < steps.length;
  $('#steps').hidden = !missing;
  if (missing) $('#steps').innerHTML = `<h2>Para arrancar</h2><div class="meter"><div class="track"><b style="width:${(ready / steps.length) * 100}%"></b></div><span>${ready} de ${steps.length}</span></div><ul class="todo">${steps.map(([done, text, action]) => `<li class="${done ? 'ok' : ''}"><i aria-hidden="true">${done ? '✓' : ''}</i><span>${text}${done ? '<span class="sr"> (listo)</span>' : ''}</span>${done ? '' : action}</li>`).join('')}</ul>`;
}

function renderInbox() {
  const list = isParent() ? S.attempts.filter((a) => a.status === 'pending') : [];
  $('#inbox').hidden = !list.length;
  $('#inbox').innerHTML = `<h2>Exámenes para confirmar</h2>${list
    .map((a) => {
      const m = MODULES.find((x) => x.id === a.module);
      return `<div class="rowbox"><span><b>${esc(kidById(a.kid)?.name)}</b> sacó <b>${a.pct}%</b> en ${m.title}. Si lo confirmás, suma <b class="up">+${fmt(a.prize)} por mes</b>.</span>
        <span class="acts"><button type="button" class="pri small" data-decide="approved" data-id="${a.id}">Confirmar premio</button><button type="button" class="small" data-decide="rejected" data-id="${a.id}">Que lo rinda de nuevo</button></span></div>`;
    })
    .join('')}`;
}

function pips(n) {
  const h = n / (hourNow() || 1);
  const full = Math.floor(h);
  const shown = Math.min(full, 60);
  return '<i class="f"></i>'.repeat(shown) + (h - full >= 0.25 && full < 60 ? '<i class="h"></i>' : '') + (full > 60 ? ` <span class="mut" style="font-size:13px">+${full - 60} h más</span>` : '');
}

function carryLine(x) {
  if (!x.carry) return '';
  return x.carry < 0
    ? `<span>Deuda que venía arrastrando</span><span class="dn">${sg(x.carry)}</span>`
    : `<span>Diferencia a favor de una ${pay()} anterior</span><span class="up">${sg(x.carry)}</span>`;
}

function renderKids() {
  if (!S.kids.length) {
    $('#kids').innerHTML = '<div class="empty">Todavía no hay hijos cargados. Agregalos en <a href="#familia">Familia</a> para empezar.</div>';
    return;
  }
  const [y, m] = S.today.split('-').map(Number);
  $('#kids').innerHTML = S.kids
    .map((k) => {
      const r = account(k.id);
      const i = nextFor(k.id);
      const amount = nextAmount(k.id);
      let head;
      let lines;
      if (i < 12) {
        const x = r.rows[i];
        const ipc = !i || !money() ? '' : ` <span class="mut">(IPC ${ipcName(i)} ${x.ipc === null ? 'pendiente' : pc(x.ipc)})</span>`;
        head = `Próxima ${pay()} · ${day(i)}`;
        lines =
          `<span>Mensualidad de ${MONTHS[i]}${ipc}</span><span>${fmt(x.b)}${UU(x.b)}</span>` +
          (x.mb ? `<span>Premio por módulos aprobados</span><span class="up">${sg(x.mb)}</span>` : '') +
          (i
            ? `<span>Premios de ${MONTHS[i - 1]}</span><span class="up">${sg(x.p)}</span><span>Multas de ${MONTHS[i - 1]}</span><span class="dn">${sg(-x.c)}</span>`
            : money() ? '<span class="mut">Primera mensualidad del año, sin ajuste por IPC</span><span></span>' : '') +
          carryLine(x) +
          (x.next < 0 ? `<span>Queda debiendo para el mes siguiente</span><span class="dn">${sg(x.next)}</span>` : '');
      } else {
        head = `Pendiente para el ${cfg.day} de enero de ${YEAR + 1}`;
        lines = `<span>Premios de diciembre</span><span class="up">${sg(r.dec.p)}</span><span>Multas de diciembre</span><span class="dn">${sg(-r.dec.c)}</span>${carryLine(r.dec)}`;
      }
      const cur = r.pr[m - 1] - r.co[m - 1];
      const now =
        y === YEAR
          ? `<div class="now">En lo que va de ${MONTHS[m - 1]}: <b class="${cur > 0 ? 'up' : cur < 0 ? 'dn' : ''}">${sg(cur)}</b> → se aplica el ${dayAfter(m - 1)}</div>`
          : y < YEAR
            ? `<div class="now">El año arranca el 1 de enero. Lo que pase en enero se ve en la ${pay()} del ${day(1)}.</div>`
            : '';
      const top = Math.max(cfg.base * 1.5, ...r.rows.map((x) => Math.max(x.t, x.b))) || 1;
      const total = r.rows.reduce((a, x) => a + x.t, 0);
      const sum = (l) => l.reduce((a, b) => a + b, 0);
      const mark = isParent() && i < 12 && i <= next() ? `<button type="button" class="pri pay" data-pay="${i}" data-kid="${k.id}" data-amount="${amount}">Marcar como ${money() ? 'transferida' : 'entregada'} (${fmt(amount)})</button>` : '';
      return `<article class="kid" style="--k:${color(k)}">
      <div class="khd"><h3>${esc(k.name)}</h3>
      <div class="lab">${head}</div>
      <div class="big">${big(amount)}</div>${money() ? `<div class="usd">${U(amount)}</div>` : ''}</div>
      <div class="brk">${lines}</div>
      ${mark}
      ${money() ? `<div class="clock"><b>⏱ ${H(amount)} de trabajo de tu familia</b><div class="mut" style="font-size:14px">Cada cuadradito es 1 hora, a ${fmt(hourNow())} la hora.</div><div class="pips">${pips(amount)}</div></div>` : ''}
      ${now}
      <div class="bars" role="img" aria-label="${cap(pay())}s de ${esc(k.name)} mes a mes en ${YEAR}"><div class="base" style="bottom:${(cfg.base / top) * 100}%"><span>Base inicial ${num(cfg.base)}</span></div>${r.rows
        .map((x) => `<div class="bar${x.m === i ? ' nx' : ''}${x.t === 0 ? ' zero' : ''}" style="height:${(x.t / top) * 100}%" title="${cap(MONTHS[x.m])}: ${fmt(x.t)}"></div>`)
        .join('')}${r.rows.map((x) => `<i class="bm" style="left:calc(${x.m}*100%/12);bottom:${(x.b / top) * 100}%"></i>`).join('')}</div>
      <div class="ml">${INITIALS.map((l) => `<span>${l}</span>`).join('')}</div>
      <div class="yr"><span>Recibe en el año: <b>${fmt(total)}</b>${UU(total)}</span>${money() ? `<span>Son <b>${Hsum(r.rows)}</b> de trabajo</span>` : ''}<span>Premios: <b class="up">${sg(sum(r.pr))}</b></span><span>Multas: <b class="dn">${sg(-sum(r.co))}</b></span></div>
    </article>`;
    })
    .join('');
}

function renderStatement() {
  const kid = picked('sk');
  const { rows } = account(kid);
  const ni = nextFor(kid);
  const limit = next();
  const dash = '–';
  const status = (x) => {
    if (x.paid) return `<span class="up">✓ Hecha</span>${isParent() ? ` <button type="button" class="small" data-unpay="${x.m}" data-kid="${kid}">Deshacer</button>` : ''}`;
    return isParent() && x.m <= limit ? `<button type="button" class="small" data-pay="${x.m}" data-kid="${kid}" data-amount="${x.t}">Marcar hecha</button>` : dash;
  };
  const line = (label, v, cls = '') => (v ? `<span>${label}</span><span class="${cls}">${sg(v)}</span>` : '');
  $('#stmtm').innerHTML = rows
    .map(
      (x) => `<details${x.m === ni ? ' open class="nx"' : ''}><summary><span>${day(x.m)}${x.paid ? ' <b class="up">✓</b>' : ''}</span><b>${num(x.t)}</b></summary>
      <div class="brk"><span>Mensualidad${x.m && money() ? ` <span class="mut">(IPC ${ipcName(x.m)} ${x.ipc === null ? 'pendiente' : pc(x.ipc)})</span>` : ''}</span><span>${num(x.b)}</span>
      ${line('Premio por módulos', x.mb, 'up')}${line('Premios del mes anterior', x.p, 'up')}${line('Multas del mes anterior', -x.c, 'dn')}${line('Deuda o diferencia anterior', x.carry, x.carry < 0 ? 'dn' : 'up')}${x.paid ? '' : line('Queda debiendo', x.next, 'dn')}
      ${money() ? `<span>En dólares</span><span>${U(x.t)}</span><span>Horas de trabajo</span><span>${H(x.t, x.m)}</span>` : ''}</div>${status(x) === dash ? '' : `<p>${status(x)}</p>`}</details>`,
    )
    .join('');
  const total = (f) => rows.reduce((a, x) => a + f(x), 0);
  const t = total((x) => x.t);
  $('#stmt').innerHTML = `<thead><tr><th>${cap(pay())}</th><th class="plata">Ajuste IPC</th><th>Mensualidad</th><th>Premio módulos</th><th>Premios mes anterior</th><th>Multas mes anterior</th><th>Deuda o diferencia</th><th>Recibe</th><th class="plata">En dólares</th><th class="plata">Horas de trabajo</th><th>Estado</th></tr></thead><tbody>${rows
    .map(
      (x) => `<tr${x.m === ni ? ' style="font-weight:600"' : ''}><td>${x.m === ni ? '▶ ' : ''}${day(x.m)}</td>
    <td class="plata">${!x.m ? '<span class="mut">inicial</span>' : x.ipc === null ? `<span class="mut">pendiente (${ipcName(x.m)})</span>` : `${pc(x.ipc)} <span class="mut">(${ipcName(x.m)})</span>`}</td>
    <td>${num(x.b)}</td><td class="up">${x.mb ? sg(x.mb) : dash}</td><td class="up">${x.p ? sg(x.p) : dash}</td><td class="dn">${x.c ? sg(-x.c) : dash}</td>
    <td class="${x.carry < 0 ? 'dn' : 'up'}">${x.carry ? sg(x.carry) : dash}</td>
    <td>${num(x.t)}${x.next < 0 && !x.paid ? ` <span class="dn">(debe ${num(-x.next)})</span>` : ''}</td><td class="plata">${U(x.t)}</td><td class="plata">${H(x.t, x.m)} <span class="mut" style="font-size:13px">a ${fmt(hourAt(cfg, x.m))}/h</span></td><td>${status(x)}</td></tr>`,
    )
    .join('')}</tbody><tfoot><tr><td><b>Total ${YEAR}</b></td><td class="plata"></td><td>${num(total((x) => x.b))}</td><td class="up">${sg(total((x) => x.mb))}</td><td></td><td></td><td></td><td><b>${num(t)}</b></td><td class="plata"><b>${U(t)}</b></td><td class="plata"><b>${Hsum(rows)}</b></td><td></td></tr></tfoot>`;
}

function renderList() {
  const kid = $('#fk').value;
  const month = $('#fm').value;
  const list = S.events
    .filter((e) => (!kid || e.kid === kid) && (month === '' || +e.date.slice(5, 7) - 1 === +month))
    .sort((a, b) => b.date.localeCompare(a.date) || b.ts - a.ts);
  if (!list.length) {
    $('#list').innerHTML = `<div class="empty">${S.events.length ? 'No hay movimientos con ese filtro.' : 'Todavía no hay movimientos.'}</div>`;
    return;
  }
  $('#list').innerHTML = list
    .map((e) => {
      const k = kidById(e.kid);
      const v = e.amount * e.qty * (e.type === 'premio' ? 1 : -1);
      const [, m, d] = e.date.split('-').map(Number);
      return `<div class="mv" style="--k:${color(k)}"><span class="dot"></span><div><b>${esc(e.name)}</b>${e.qty > 1 ? ` × ${e.qty}` : ''}<small>${isParent() ? `${esc(k.name)} · ` : ''}${d} de ${MONTHS[m - 1]}${e.note ? ` · ${esc(e.note)}` : ''}</small></div><span class="amt ${v >= 0 ? 'up' : 'dn'}">${sg(v)}${money() ? `<small>${U(Math.abs(v))} · ${H(v)}</small>` : ''}</span>${isParent() ? `<button type="button" data-del="${e.id}">Borrar</button>` : ''}</div>`;
    })
    .join('');
}

function renderRuleOptions() {
  const sel = $('#rule');
  const cur = sel.value;
  const group = (t) =>
    cfg.rules
      .filter((r) => r.type === t)
      .map((r) => `<option value="${esc(r.id)}">${esc(r.name)} (${t === 'premio' ? '+' : '−'}${fmt(r.amount)} ${UNITS[r.unit]})</option>`)
      .join('');
  sel.innerHTML = `<optgroup label="Premios">${group('premio')}</optgroup><optgroup label="Multas">${group('costo')}</optgroup>`;
  if (cfg.rules.some((r) => r.id === cur)) sel.value = cur;
  const d = $('#date');
  d.min = `${YEAR}-01-01`;
  d.max = `${YEAR}-12-31`;
  if (!d.value) d.value = S.today < d.min ? d.min : S.today > d.max ? d.max : S.today;
  renderPreview();
}

function renderPreview() {
  const r = cfg.rules.find((x) => x.id === $('#rule').value);
  if (!r) return ($('#prev').textContent = 'Agregá una regla en Reglas del juego.');
  const v = r.amount * Math.max(1, +$('#qty').value || 1) * (r.type === 'premio' ? 1 : -1);
  $('#qlab').textContent = r.unit === 'materia' ? 'Cantidad de materias' : r.unit === 'mes' ? 'Cantidad' : 'Cantidad de veces';
  const date = $('#date').value;
  $('#prev').innerHTML = `<span class="${v >= 0 ? 'up' : 'dn'}">${sg(v)}</span>${UU(Math.abs(v))}<div class="mut" style="font:400 15px Inter,sans-serif">${money() ? `${v >= 0 ? 'Equivale a' : 'Cuesta'} ${H(v)} de trabajo de la familia` : esc(cap(cfg.thing))}${date ? ` · se aplica el ${dayAfter(+date.slice(5, 7) - 1)}` : ''}</div>`;
}

// ---------- Reglas ----------
const editingIn = (sel) => document.activeElement?.closest?.(sel);

function renderKidRules() {
  const rows = (list) => list.map(([a, b, cls = '']) => `<div class="rl"><span>${a}</span><b class="${cls}">${b}</b></div>`).join('');
  const rule = (type, sign, cls) => rows(cfg.rules.filter((r) => r.type === type).map((r) => [`${esc(r.name)} <span class="mut">${UNITS[r.unit]}</span>`, `${sign}${fmt(r.amount)}`, cls]));
  $('#kidrulebox').innerHTML = `<div class="rlbox"><h3>Suma</h3>${rule('premio', '+', 'up') || '<p class="mut">Nada por ahora.</p>'}</div>
    <div class="rlbox"><h3>Resta</h3>${rule('costo', '−', 'dn') || '<p class="mut">Nada por ahora.</p>'}</div>
    <div class="rlbox"><h3>Aprobar módulos</h3><p class="mut">Con ${cfg.passPct}% o más, sumás todos los meses:</p>${rows(MODULES.map((m) => [m.title, `+${fmt(modulePrize(cfg, m.id))}`, 'up']))}</div>
    <div class="rlbox"><h3>La mensualidad</h3>${rows([['Base', fmt(cfg.base)], ['Llega el día', cfg.day], ...(money() ? [['Una hora de trabajo vale', fmt(hourNow())], ['Dólar MEP', `$${cents(dolar())}`]] : [])])}${money() ? '<p class="mut">Cada mes se ajusta por la inflación (IPC), para que alcance para lo mismo aunque suban los precios.</p>' : ''}</div>`;
}

function renderConfig() {
  $('#kidrulebox').hidden = isParent();
  if (!isParent()) return renderKidRules();
  for (const i of $$('[data-cfg]')) {
    if (document.activeElement !== i) i.value = i.dataset.cfg === 'usdAuto' ? (cfg.usdAuto === false ? 'no' : 'si') : (cfg[i.dataset.cfg] ?? '');
  }
  $$('.amano').forEach((x) => (x.hidden = cfg.usdAuto !== false));
  if (!editingIn('#rules')) {
    $('#rules').innerHTML = cfg.rules
      .map(
        (r) => `<tr data-r="${esc(r.id)}"><td><input aria-label="Nombre" data-f="name" maxlength="80" value="${esc(r.name)}"></td>
      <td><select aria-label="Tipo" data-f="type"><option value="premio"${r.type === 'premio' ? ' selected' : ''}>Premio</option><option value="costo"${r.type === 'costo' ? ' selected' : ''}>Multa</option></select></td>
      <td><input aria-label="Monto" data-f="amount" type="number" min="0" step="${money() ? 500 : 1}" value="${r.amount}" style="width:120px"></td>
      <td><select aria-label="Se cuenta" data-f="unit">${Object.entries(UNITS).map(([k, v]) => `<option value="${k}"${r.unit === k ? ' selected' : ''}>${v}</option>`).join('')}</select></td>
      <td><button type="button" data-rdel="${esc(r.id)}">Quitar</button></td></tr>`,
      )
      .join('');
  }
  if (!editingIn('#modcfg')) {
    $('#modcfg').innerHTML =
      `<label>Nota para aprobar (%)<input data-cfg="passPct" type="number" min="1" max="100" step="5" value="${cfg.passPct}"></label>` +
      MODULES.map((m) => `<label>${m.level.split(' · ')[0]}: ${m.title}<input data-mp="${m.id}" type="number" min="0" step="${money() ? 500 : 1}" value="${modulePrize(cfg, m.id)}"></label>`).join('');
  }
  if (!money()) return;
  const B = bases(cfg);
  if (editingIn('#ipct')) {
    $$('#ipct tr').forEach((tr, i) => {
      tr.cells[3].textContent = fmt(B[i + 1].b);
      tr.cells[4].textContent = U(B[i + 1].b);
      tr.cells[5].textContent = fmt(hourAt(cfg, i + 1));
    });
  } else {
    $('#ipct').innerHTML = B.slice(1)
      .map((x, j) => {
        const m = j + 1;
        return `<tr><td>${day(m)}</td><td style="text-align:left">${cap(ipcName(m))}</td><td><input data-ipc="${ipcKey(m)}" type="number" step="0.1" min="-10" max="100" inputmode="decimal" placeholder="pendiente" value="${x.ipc ?? ''}" style="width:130px" aria-label="IPC de ${ipcName(m)}"></td><td>${fmt(x.b)}</td><td>${U(x.b)}</td><td>${fmt(hourAt(cfg, m))}</td></tr>`;
      })
      .join('');
  }
  const acc = cfg.base ? (B[11].b / cfg.base - 1) * 100 : 0;
  $('#ipcsum').textContent = `Con los IPC cargados, la mensualidad pasa de ${fmt(cfg.base)} en enero a ${fmt(B[11].b)} en diciembre, y la hora de trabajo de ${fmt(cfg.hora)} a ${fmt(hourAt(cfg, 11))} (${pc(acc)} acumulado).`;
}

let saving = 0;
let saveT;
/** Guarda un rato después del último cambio. Mientras tanto, la actualización automática no pisa lo editado. */
function saveConfig() {
  saving = 1;
  render();
  clearTimeout(saveT);
  saveT = setTimeout(async () => {
    const sent = JSON.stringify(cfg);
    try {
      await api('PUT', 'config', cfg);
      toast('Cambios guardados');
    } catch (e) {
      if (e.status === 401) {
        saving = 0;
        return showGate();
      }
      toast(`No se guardó. ${e.message}`, true);
    }
    if (JSON.stringify(cfg) !== sent) return; // hubo otro cambio mientras guardaba: lo guarda el próximo turno
    saving = 0;
    lastRaw = '';
    await refresh();
  }, 600);
}

// ---------- Aprender ----------
const speciesHtml = (current) => `<div class="species">${SPECIES.map((s) => `<button type="button" data-pet="${s}" aria-pressed="${s === current}">${petSvg(s, 0, 64)}<span>${petName(s)}</span></button>`).join('')}</div>`;
const petOf = (kid) => S.stars.pets.find((p) => p.kid === kid);
const starsOf = (kid) => S.stars.totals.find((t) => t.kid === kid)?.stars ?? 0;
const petPic = (kid, size, wear = petOf(kid)?.wear) => (petOf(kid) ? petSvg(petOf(kid).species, stage(starsOf(kid)).i, size, wear) : petSvg('carpincho', 0, size));
const need = (n) => (n === 1 ? 'falta 1 respuesta bien' : `faltan ${n} respuestas bien`);
const levelIn = (kid, concept) => levelOf(S.learn[kid].concepts[concept]);
const withLevel = (kid, level) => CONCEPTS.filter((c) => levelIn(kid, c) === level);
const LEVEL_TEXT = { kid: { nuevo: '', cuesta: 'Para repasar', camino: 'En camino', firme: 'Ya lo sabés' }, parent: { nuevo: 'Sin empezar', cuesta: 'Le cuesta', camino: 'En camino', firme: 'Lo maneja' } };

/** El nivel en el que está: el primero abierto sin aprobar, o -1 si ya aprobó los que tiene abiertos. */
const levelNow = (kid) => MODULE_IDS.findIndex((id, j) => unlocked(kid, j) && !passedAttempt(kid, id));
/** El próximo tema a su medida, o null si ya puede rendir el examen. */
const nextConcept = (kid) => nextOf(MODULES[levelNow(kid)]?.cards ?? CONCEPTS, S.learn[kid].concepts, S.today);
const stale = (kid, concept) => isStale(S.learn[kid].concepts[concept], S.today);

function weekDots(kid) {
  const days = Array.from({ length: 7 }, (_, i) => new Date(Date.parse(S.today) - (6 - i) * 864e5).toISOString().slice(0, 10));
  const on = new Set(S.learn[kid].week.map((d) => d.date));
  return `<div class="dots" role="img" aria-label="Practicó ${on.size} de los últimos 7 días">${days.map((d) => `<span class="${on.has(d) ? 'on' : ''}"><i>${on.has(d) ? '✓' : ''}</i>${DAY_NAMES[new Date(d).getUTCDay()]}</span>`).join('')}</div>`;
}
const teamText = () => {
  const { kids, today, streak } = S.team;
  const now = today >= kids ? 'Hoy ya practicaron todos.' : `Hoy practicaron ${today} de ${kids}.`;
  return streak ? `🤝 Racha en equipo: <b>${streak} ${streak === 1 ? 'día' : 'días'}</b>. ${now}` : `🤝 La racha en equipo arranca el día que practiquen todos. ${now}`;
};
const streakText = (n) => (n ? `🔥 ${n} ${n === 1 ? 'día' : 'días'} de racha` : 'Sin racha todavía');

function dailyHtml(k) {
  const { streak, week } = S.learn[k.id];
  const today = week.some((d) => d.date === S.today);
  const next = nextConcept(k.id);
  const verb = next && (levelIn(k.id, next) === 'cuesta' ? 'Reforzar' : stale(k.id, next) ? 'Refrescar' : null);
  const i = levelNow(k.id);
  const ready = !next && i >= 0 && !attemptsOf(k.id, MODULE_IDS[i]).some((a) => a.date === S.today);
  const { right } = S.learn[k.id];
  const gift = nextWear(right);
  const pet = petOf(k.id);
  const waiting = pet && !pet.wear ? WEARS.filter((w) => w.from <= right).length : 0;
  const known = CONCEPTS.length - withLevel(k.id, 'nuevo').length;
  const hello = `<h2>¡Hola, ${esc(k.name)}!</h2>`;
  if (!petOf(k.id)) return `<div class="daily hero">${hello}<p>Elegí quién te acompaña en el juego. Crece con cada lección y cada tarea.</p>${speciesHtml()}</div>`;
  const stars = starsOf(k.id);
  return `<div class="daily hero">${hello}<div class="lsay"><button type="button" class="sprite" data-room aria-label="Tu mascota: ${esc(pet?.name || petName(pet.species))}">${petPic(k.id, 96)}</button><p class="bubble">${today ? (streak > 1 ? `¡Ya practicamos hoy! Van ${streak} días seguidos.` : '¡Ya practicamos hoy! Mañana seguimos la racha.') : streak ? `Llevamos ${streak} ${streak === 1 ? 'día' : 'días'}. ¿Hacemos una lección?` : 'Una lección son 5 ejercicios. ¿Arrancamos?'}</p></div>
    <ul class="trio"><li><b>${streak}</b>${streak === 1 ? 'día' : 'días'} de racha</li><li><b>${stars.toLocaleString('es-AR')}</b>${stars === 1 ? 'estrella' : 'estrellas'}</li><li><b>${withLevel(k.id, 'firme').length}</b>de ${CONCEPTS.length} temas</li></ul>${weekDots(k.id)}${S.team ? `<p class="small-t">${teamText()}</p>` : ''}
    <div class="stack">${next ? `<button type="button" class="pri" data-concept="${next}">${verb ?? (known ? 'Seguir' : 'Empezar')}: ${titleOf(next)}</button>` : ''}${ready ? `<button type="button" class="pri" data-toexam="${i}">Rendir el examen del nivel ${i + 1}</button>` : ''}${known ? `<button type="button"${next || ready ? '' : ' class="pri"'} id="review">Repaso a tu medida</button>` : ''}</div>
    <button type="button" class="gift" data-room><span class="sprite">${petPic(k.id, 52, (waiting ? WEARS[waiting - 1] : gift)?.id)}</span><span>${waiting ? `<b>Tenés ${waiting === 1 ? '1 accesorio' : `${waiting} accesorios`} para estrenar</b>. Elegí cuál lleva puesto.` : gift ? `<b>${gift.name}</b>: ${need(gift.from - right)}<i class="track"><b style="width:${(right / gift.from) * 100}%"></b></i>` : '<b>Abriste todos los accesorios</b>. Elegí cuál lleva puesto.'}</span></button>
    <p class="mut small-t">${today ? '' : 'La primera lección del día da 2 estrellas. '}Podés faltar un día por semana sin perder la racha.</p></div>`;
}

/** Una frase por hijo: qué le cuesta, qué está aprendiendo y qué ya maneja. */
const NOT_YET = 'Todavía no practicó. Después de su primera lección vas a ver acá qué entendió y qué le cuesta.';
const rightOf = ({ last }) => `${last.slice(0, 5).reduce((a, b) => a + b, 0)} de ${Math.min(5, last.length)} bien`;

/** Lo que un adulto quiere saber de un vistazo: cuánto practicó, cuánto sabe, qué le cuesta y qué puede hacer. */
function progressHtml(k) {
  const l = S.learn[k.id];
  const [good, mid, hard] = ['firme', 'camino', 'cuesta'].map((x) => withLevel(k.id, x).length);
  const [n, ok] = ['n', 'ok'].map((x) => l.week.reduce((a, d) => a + d[x], 0));
  const [first, ...others] = weakest(l.concepts);
  const parts = [['firme', good, 'ya maneja'], ['camino', mid, 'en camino'], ['cuesta', hard, hard === 1 ? 'le cuesta' : 'le cuestan'], ['nuevo', CONCEPTS.length - good - mid - hard, 'sin empezar']];
  const next = nextConcept(k.id);
  const how = next && (levelIn(k.id, next) === 'cuesta' ? 'otra vez, con preguntas más fáciles y números chicos' : stale(k.id, next) ? 'para refrescar, con desafíos' : 'un tema nuevo, desde lo básico');
  const plan = `<p class="small-t">Lo que le toca ahora: ${next ? `<b>${titleOf(next)}</b>, ${how}` : '<b>rendir el examen del nivel</b>'}.</p>`;
  const focus = first
    ? `<div class="focus"><p><b>${ICON[first]} Lo que más le cuesta: ${titleOf(first)}</b> <span class="mut small-t">${rightOf(l.concepts[first])}</span></p>${others.length ? `<p class="small-t">También para reforzar: ${others.slice(0, 2).map(titleOf).join(' y ')}.</p>` : ''}<p><b>Para charlarlo en casa:</b> ${TIPS[first]}</p></div>`
    : '<p>Por ahora no hay ningún tema que le cueste.</p>';
  return `<article class="prog" style="--k:${color(k)}"><h3>${esc(k.name)} <span class="mut small-t">${streakText(l.streak)}</span></h3>${
    good + mid + hard
      ? `<p>${n ? `Últimos 7 días: <b>${n}</b> ${n === 1 ? 'ejercicio' : 'ejercicios'}, <b>${Math.round((ok / n) * 100)}%</b> bien.` : 'No practicó en los últimos 7 días.'}</p>
    <div class="mbar" aria-hidden="true">${parts.map(([x, v]) => (v ? `<i class="lv-${x}" style="flex:${v}"></i>` : '')).join('')}</div>
    <ul class="mleg" aria-label="Los ${CONCEPTS.length} temas">${parts.map(([x, v, t]) => (v ? `<li><i class="lv-${x}" aria-hidden="true"></i><b>${v}</b> ${t}</li>` : '')).join('')}</ul>${focus}${plan}
    <button type="button" data-lkid="${k.id}">Ver tema por tema</button>`
      : `<p>${NOT_YET}</p>`
  }</article>`;
}

function conceptCard(kid, c, open) {
  const { miss, last } = S.learn[kid].concepts[c];
  const right = last.reduce((a, b) => a + b, 0);
  return `<details class="cx lv-${levelIn(kid, c)}"${open ? ' open' : ''}><summary><span aria-hidden="true">${ICON[c]}</span><b>${titleOf(c)}</b><small>${right} de ${last.length} bien</small></summary>
    ${miss ? `<p><b>En qué se confundió${miss.source === 'examen' ? ' (en el examen)' : ''}:</b> ${esc(miss.q)}</p><p>Respondió <b class="dn">${esc(miss.pick)}</b> y era <b class="up">${esc(miss.right)}</b>.${miss.why ? ` ${esc(miss.why)}` : ''}</p>` : `<p>${LESSONS[c].text}</p>`}
    <p class="tip"><b>Para charlarlo en casa:</b> ${TIPS[c]}</p></details>`;
}

function insightHtml(k) {
  const l = S.learn[k.id];
  const weak = weakest(l.concepts);
  // Lo más flojo va arriba; abierto queda solo el primero, con la pregunta en la que se confundió.
  const [hard, mid, good] = ['cuesta', 'camino', 'firme'].map((x) => withLevel(k.id, x).sort((a, b) => (weak.indexOf(a) + 1 || 99) - (weak.indexOf(b) + 1 || 99)));
  const group = (title, list, open) => (list.length ? `<h4>${title}</h4>${list.map((c, i) => conceptCard(k.id, c, open && !i)).join('')}` : '');
  const ok = S.attempts.filter((a) => a.kid === k.id && a.status === 'approved');
  return `<article class="insight" style="--k:${color(k)}"><h3>${esc(k.name)}</h3>
    ${hard.length + mid.length + good.length ? '' : `<p>${NOT_YET}</p>`}
    <p class="streak">${streakText(l.streak)}</p>${weekDots(k.id)}
    ${group('Le cuesta', hard, true)}${group('En camino', mid, !hard.length)}${group('Ya lo maneja', good)}
    <p class="mut small-t">Niveles aprobados: ${ok.length} de ${MODULES.length}. Suman <b class="up">+${fmt(ok.reduce((a, b) => a + b.prize, 0))}</b> por mes.</p>
    <form id="songf" autocomplete="off"><label>Canción para festejar cada nivel<input id="songurl" inputmode="url" autocapitalize="none" placeholder="Link de YouTube o Spotify" value="${l.song ? esc(songUrls(l.song).link) : ''}"></label>
      <div class="acts"><button type="submit" class="small pri">Guardar</button><button type="button" class="small" id="tryparty">Ver el festejo</button></div></form></article>`;
}

function renderLearnSum() {
  if (!isParent()) return;
  $('#learnsum').hidden = !S.kids.length;
  $('#learnsum').innerHTML = `<h2>Cómo vienen aprendiendo</h2>${S.team ? `<p>${teamText()}</p>` : ''}<div class="progs">${S.kids.map(progressHtml).join('')}</div>`;
}

const TRAIL = [0, 1, 1.3, 0.3, -0.8];

function unitHtml(k, m, i) {
  const p = passedAttempt(k.id, m.id);
  const last = attemptsOf(k.id, m.id).slice(-1)[0];
  const st = p ? (p.status === 'approved' ? 'ok' : 'wait') : unlocked(k.id, i) ? 'open' : 'lock';
  const text = { ok: `Aprobado con ${p?.pct}%`, wait: `${p?.pct}%, falta el OK de un padre`, open: last ? `Último examen: ${last.pct}%` : 'Disponible', lock: 'Podés practicar. El examen se abre al aprobar el nivel anterior' }[st];
  const open = i === curMod.i;
  const next = isParent() ? null : nextConcept(k.id);
  const good = m.cards.filter((c) => levelIn(k.id, c) === 'firme').length;
  const nodes = m.cards
    .map((c, j) => {
      const level = levelIn(k.id, c);
      const record = S.learn[k.id].concepts[c];
      const pct = record ? (record.last.reduce((a, b) => a + b, 0) / 5) * 100 : 0;
      return `<li style="--x:${TRAIL[j]};--p:${pct}%"><button type="button" class="node lv-${level}${c === next ? ' next' : ''}" data-concept="${c}"><span class="disc" aria-hidden="true">${ICON[c]}</span><b>${titleOf(c)}</b><small>${c === next ? 'Te toca esta' : stale(k.id, c) ? 'Para refrescar' : LEVEL_TEXT[S.me.role][level]}</small></button>${c === next ? `<span class="guide" aria-hidden="true">${petPic(k.id, 72)}</span>` : ''}</li>`;
    })
    .join('');
  return `<section class="unit ${st}" id="unit${i}"><button type="button" class="uhd" data-mod="${i}" aria-expanded="${open}"><span class="lv">${m.level}</span><b>${m.title}</b><span class="ubar"><i style="width:${(good / m.cards.length) * 100}%"></i></span><span class="stt">${text}</span><span class="pz">+${fmt(p?.prize ?? modulePrize(cfg, m.id))} por mes</span></button>${open ? `<ol class="trail">${nodes}</ol>${examHtml(k, m)}` : ''}</section>`;
}

function renderLearn() {
  const kid = picked('lk');
  const k = kidById(kid);
  if (curMod === null || curMod.kid !== kid) {
    curMod = { kid, i: Math.max(0, levelNow(kid)) };
  }
  $('#learntxt').textContent = `Qué entiende y qué le cuesta a cada uno. Aprueban un nivel con ${cfg.passPct}% o más y vos confirmás el premio.`;
  const songText = $('#songurl') === document.activeElement ? $('#songurl').value : null;
  $('#daily').innerHTML = isParent() ? insightHtml(k) : dailyHtml(k);
  if (songText !== null) {
    $('#songurl').value = songText;
    $('#songurl').focus({ preventScroll: true });
  }
  $('#path').innerHTML = `${isParent() ? `<h3>El camino de ${esc(k.name)}</h3><p class="mut small-t">Tocá un tema para probar la lección. Lo que respondas vos no cuenta.</p>` : `<h3>Tu camino</h3><p class="mut small-t">Al final de cada nivel hay un examen: con ${cfg.passPct}% o más, tu mensualidad sube todos los meses.</p>`}${MODULES.map((m, i) => unitHtml(k, m, i)).join('')}`;
}

// ---------- Práctica ----------
// Las respuestas se guardan en el celular hasta que el servidor las recibe: cortarse internet no borra lo hecho.
const pendingKey = () => `practica-${S.me.id}`;
let unsent = [];
let sending = null;

function keepUnsent() {
  try {
    localStorage.setItem(pendingKey(), JSON.stringify(unsent));
  } catch {}
}

function loadUnsent() {
  try {
    unsent = JSON.parse(localStorage.getItem(pendingKey())) ?? [];
  } catch {
    unsent = [];
  }
}

async function sendPractice() {
  if (sending) await sending;
  if (!unsent.length || !S || isParent()) return null;
  const batch = unsent.slice(0, 50);
  const mine = S.me.id;
  sending = api('POST', 'practice', { answers: batch }).catch((e) => {
    if (e.status === 401) showGate();
    return null;
  });
  const won = await sending;
  sending = null;
  if (won && S?.me.id === mine) {
    unsent = unsent.filter((a) => !batch.includes(a)); // mientras viajaban pudo haber respuestas nuevas
    keepUnsent();
  }
  return won;
}

function practice(title, ids, intro) {
  const kid = isParent() ? picked('lk') : S.me.id;
  const real = !isParent();
  startLesson({
    title,
    intro,
    exercises: ids.map(exercise),
    pet: petPic(kid, 120),
    onAnswer: (ex, pick) => {
      if (!real) return;
      unsent.push({ id: ex.id, pick: String(pick), uid: Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('') });
      keepUnsent();
    },
    onEnd: async () => {
      if (!real) return ['Prueba de adulto: no se guardó'];
      const had = S.learn[kid].right;
      const won = await sendPractice();
      refresh();
      if (!won) return ['Sin conexión: se guarda apenas vuelva internet'];
      const opened = WEARS.filter((w) => w.from > had && w.from <= won.right).map((w) => `🎁 Se abrió: ${w.name}`);
      return [...opened, won.stars && `${'★'.repeat(won.stars)} para tu mascota`, streakText(won.streak)].filter(Boolean);
    },
  });
}

function party(kid, i, prize) {
  celebrate({
    title: `¡Nivel ${i + 1} completo!`,
    text: `Cuando un adulto lo confirme, sumás <b>+${fmt(prize)} por mes</b>.${i < MODULES.length - 1 ? ` Ya se abrió “${MODULES[i + 1].title}”.` : ' ¡Terminaste todo el camino!'}`,
    pet: petPic(kid, 104),
    song: S.learn[kid].song,
  });
}

function examHtml(k, m) {
  const p = passedAttempt(k.id, m.id);
  const box = (html) => `<div class="exam" id="exam"><h3>Examen: ${m.title}</h3>${html}</div>`;
  const today = attemptsOf(k.id, m.id).find((a) => a.date === S.today);
  if (examResult?.module === m.id) {
    const r = examResult;
    return box(
      r.passed
        ? `<div class="res ok" role="status"><b>¡Sacaste ${r.pct}%!</b> Cuando un padre lo confirme, sumás <b>+${fmt(r.prize)} por mes</b>.${curMod.i < 4 ? ' Ya podés pasar al siguiente nivel.' : ' ¡Completaste todos los módulos!'}</div>`
        : `<div class="res no" role="status"><b>Sacaste ${r.pct}%.</b> Necesitás ${cfg.passPct}% para aprobar. Hacé el “Repaso a tu medida”, que arranca por lo que más te cuesta, y volvé a probar mañana.</div>`,
    );
  }
  if (p) return box(`<p>${p.status === 'approved' ? `Aprobado con ${p.pct}%. Suma <b class="up">+${fmt(p.prize)} por mes</b> desde la ${pay()} del ${startIndex(p.date) < 12 ? day(startIndex(p.date)) : dayAfter(11)}.` : `Aprobado con ${p.pct}%. Falta que un padre confirme el premio.`}</p>`);
  if (!unlocked(k.id, curMod.i)) return `<div class="lockmsg">🔒 Este examen se habilita al aprobar el ${MODULES[curMod.i - 1].level.split(' · ')[0]}. Los temas ya se pueden practicar.</div>`;
  if (today) return box(`<p>${today.status === 'rejected' ? 'Tus padres pidieron que lo rindas de nuevo.' : `Hoy sacaste ${today.pct}%.`} Repasá las lecciones y volvé a probar mañana.</p>`);
  if (isParent()) return box(`<p>${esc(k.name)} lo rinde entrando con su clave.</p>`);
  if (exam?.module !== m.id) return box(`<p>Son ${m.cards.length} preguntas y para aprobar necesitás ${cfg.passPct}%. Tenés <b>un intento por día</b>, así que practicá los cinco temas antes de empezar.</p><button type="button" class="pri" id="exstart">Empezar examen</button>`);
  const done = exam.answers.filter((a) => a !== null).length;
  return box(`${exam.questions
    .map((q, i) => `<div class="qq" role="group" aria-label="Pregunta ${i + 1}"><div class="q">${i + 1}. ${esc(q.q)}</div><div class="opts">${q.options.map((o, j) => `<button type="button" data-ex="${i}:${j}" aria-pressed="${exam.answers[i] === j}" class="${exam.answers[i] === j ? 'sel' : ''}">${esc(o)}</button>`).join('')}</div></div>`)
    .join('')}<p><button type="button" class="pri" id="exsend"${done < exam.questions.length ? ' disabled' : ''}>Entregar examen (${done} de ${exam.questions.length} respondidas)</button></p>`);
}

async function startExam() {
  const module = MODULE_IDS[curMod.i];
  try {
    const { questions } = await api('GET', `exams/${module}`);
    exam = { module, date: S.today, questions, answers: questions.map(() => null) };
    renderLearn();
  } catch (e) {
    if (e.status === 401) return showGate();
    toast(e.message, true);
    await refresh();
  }
}

async function sendExam() {
  const { module, date, answers } = exam;
  $('#exsend').disabled = true;
  try {
    examResult = { module, ...(await api('POST', `exams/${module}`, { answers, date })) };
    exam = null;
  } catch (e) {
    if (e.status === 401) return showGate();
    toast(e.message, true);
    if (e.status) exam = null; // sin conexión se conservan las respuestas para reintentar
  }
  await refresh();
  renderLearn();
  $('#exam')?.scrollIntoView({ block: 'center' });
  if (examResult?.passed) party(S.me.id, MODULE_IDS.indexOf(module), examResult.prize);
}

// ---------- Tareas y estrellas ----------
const DAY_NAMES = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const plural = (n) => `${n} ${n === 1 ? 'estrella' : 'estrellas'}`;

function renderStars() {
  const { tasks } = S.stars;
  // Sin tareas, meta ni mascota, los hijos no ven la sección.
  const show = S.kids.length > 0 && (isParent() || tasks.length > 0 || !!S.stars.goal || S.stars.pets.length > 0);
  $('#tareas').hidden = $('#navtareas').hidden = !show;
  if (!show) return;
  const kid = kidById(picked('tk'));
  const mine = tasks.filter((t) => isDue(t, kid.id, S.today));
  const done = new Set(S.stars.done.filter((d) => d.kid === kid.id).map((d) => d.task));
  renderPet(kid, mine.length, mine.filter((t) => done.has(t.id)).length);
  renderGoal();
  renderToday(kid, mine, done);
  if (isParent()) renderTaskAdmin();
}

function petTalk(all, done) {
  if (!all) return 'Hoy no hay tareas. ¡Día libre!';
  if (!done) return '¡Hola! ¿Arrancamos el día?';
  if (done === all) return '¡Hicimos todo! Qué gran día.';
  return `¡Vamos bien! ${all - done === 1 ? 'Falta 1' : `Faltan ${all - done}`}.`;
}

function renderPet(kid, all, done) {
  const pet = petOf(kid.id);
  const box = $('#petbox');
  box.style.setProperty('--k', color(kid));
  if (!isParent() && !pet) {
    box.innerHTML = `<h3>Elegí tu mascota</h3>${speciesHtml()}`;
    return;
  }
  const total = starsOf(kid.id);
  const st = stage(total);
  const week = Array.from({ length: 7 }, (_, i) => {
    const date = new Date(Date.parse(S.today) - (6 - i) * 864e5).toISOString().slice(0, 10);
    return { date, stars: S.stars.week.find((w) => w.kid === kid.id && w.date === date)?.stars ?? 0 };
  });
  const top = Math.max(1, ...week.map((w) => w.stars));
  box.innerHTML = `<div class="pet"><div class="sprite">${pet ? petPic(kid.id, 128) : '<span class="nopet">🐾</span>'}</div>
    <div>${isParent() ? `<h3>${esc(kid.name)}</h3>` : pet.name ? `<h3>${esc(pet.name)}</h3>` : ''}<div class="big"><span class="star">★</span> ${total.toLocaleString('es-AR')}</div><div class="bubble">${pet ? petTalk(all, done) : `${esc(kid.name)} todavía no eligió mascota. La elige la primera vez que entra.`}</div></div></div>
    <div class="track"><b style="width:${st.pct}%"></b></div>
    <div class="mut small-t">${st.name}${st.missing ? `: ${st.missing === 1 ? 'falta' : 'faltan'} ${plural(st.missing)} para ${st.gift}` : ': llegó al máximo'}</div>
    ${isParent() ? '' : `<button type="button" class="small" data-room>${pet.name ? 'Vestir o cambiar' : 'Ponerle nombre y vestir'}</button>`}
    <details class="more"><summary>Últimos 7 días</summary>
    <div class="week" role="img" aria-label="Estrellas de los últimos 7 días: ${week.map((w) => w.stars).join(', ')}">${week.map((w) => `<div><b style="height:${(w.stars / top) * 44}px"></b><span>${w.stars}</span><small>${DAY_NAMES[new Date(w.date).getUTCDay()]}</small></div>`).join('')}</div></details>`;
}

/** La pieza de la mascota: nombre, accesorios y cuál es. Cada toque se guarda; el nombre, al tocar “Listo”. */
function openRoom() {
  const kid = S.me.id;
  const pet = petOf(kid);
  const { right } = S.learn[kid];
  const box = $('#lesson');
  const keep = box.hidden ? null : { top: box.scrollTop, name: $('#petname')?.value };
  const wears = [{ id: '', name: 'Nada', from: 0 }, ...WEARS];
  showFull(
    `<div class="ltop"><button type="button" class="lx" data-full="close" aria-label="Cerrar">✕</button></div>
     <form id="petf" class="lform room" autocomplete="off"><div class="lmain"><span class="sprite">${petPic(kid, 144)}</span>
     <label>¿Cómo se llama?<input id="petname" maxlength="14" enterkeyhint="done" value="${esc(keep?.name ?? pet.name)}" placeholder="${petName(pet.species)}"></label>
     <section><h2>Qué lleva puesto</h2><p class="mut">Los accesorios se abren con respuestas bien. Llevás ${right.toLocaleString('es-AR')}.</p>
     <div class="species">${wears.map((w) => `<button type="button" data-wear="${w.id}" aria-pressed="${w.id === pet.wear}"${w.from > right ? ' disabled' : ''}>${petPic(kid, 64, w.id)}<span>${w.name}</span>${w.from > right ? `<small>🔒 Con ${w.from}</small>` : ''}</button>`).join('')}</div></section>
     <section><h2>Cambiar de mascota</h2><p class="mut">Conserva las estrellas, el nombre y los accesorios.</p>${speciesHtml(pet.species)}</section></div>
     <div class="lfoot"><button type="submit" class="pri">Listo</button></div></form>`,
    'Tu mascota',
  );
  if (keep) box.scrollTop = keep.top;
}
const saveLook = (wear) => act(() => api('PUT', 'pet/look', { name: $('#petname').value, wear }));

function renderGoal() {
  const { goal, achieved } = S.stars;
  const past = achieved.length ? `<div class="mut small-t">Ya lograron: ${achieved.map(esc).join(', ')}</div>` : '';
  if (!goal) {
    $('#goal').innerHTML = `<h3>Meta familiar</h3><p class="mut">${isParent() ? 'Todavía no hay una meta. Creala en “Organizar tareas y meta”.' : 'Pronto va a haber una nueva meta para lograr juntos.'}</p>${past}`;
    return;
  }
  const ready = goal.got >= goal.stars;
  $('#goal').innerHTML = `<h3>Meta familiar: ${esc(goal.name)}</h3><div class="track"><b style="width:${Math.min(100, (goal.got / goal.stars) * 100)}%"></b></div>
    <p>${ready ? '<b class="up">¡Llegaron! Ya pueden disfrutarla.</b>' : `Llevan <b>${goal.got}</b> de <b>${plural(goal.stars)}</b> entre todos.`}</p>
    ${isParent() ? `<div class="acts">${ready ? `<button type="button" class="pri small" data-goal="achieved" data-id="${goal.id}">Ya la disfrutamos</button>` : ''}<button type="button" class="small" data-goal="cancelled" data-id="${goal.id}">Cancelar meta</button></div>` : ''}${past}`;
}

function renderToday(kid, mine, done) {
  const box = $('#today');
  box.style.setProperty('--k', color(kid));
  if (!mine.length) {
    box.innerHTML = `<div class="empty">${S.stars.tasks.length ? 'Hoy no hay tareas para esta persona.' : isParent() ? 'Todavía no hay tareas. Podés empezar con una lista sugerida y después cambiarla. <p><button type="button" class="pri" id="suggest">Cargar lista sugerida</button></p>' : 'Todavía no hay tareas. Cuando un adulto las cargue, aparecen acá.'}</div>`;
    return;
  }
  box.innerHTML = Object.entries(MOMENTS)
    .map(([id, label]) => {
      const list = mine.filter((t) => t.moment === id);
      if (!list.length) return '';
      const n = list.filter((t) => done.has(t.id)).length;
      return `<div class="moment"><h3>${label} <span class="count${n === list.length ? ' full' : ''}">${n}/${list.length}</span></h3>
        ${id === 'equipo' ? '<div class="team"><span>Diez minutos entre todos y queda listo.</span><button type="button" class="small" id="teamgo"></button></div>' : ''}
        <div class="tasks">${list.map((t) => `<button type="button" class="task${done.has(t.id) ? ' ok' : ''}" data-task="${t.id}" aria-pressed="${done.has(t.id)}"><span class="ic">${t.icon}</span><span>${esc(t.name)}</span><small class="star" title="${plural(t.stars)}">${'★'.repeat(t.stars)}</small></button>`).join('')}</div></div>`;
    })
    .join('');
  paintTeam();
}

const team = { ends: 0, timer: 0 };

function stopTeam() {
  clearInterval(team.timer);
  team.ends = 0;
}

function paintTeam() {
  const b = $('#teamgo');
  const left = Math.max(0, Math.ceil((team.ends - Date.now()) / 1000));
  if (team.ends && !left) {
    stopTeam();
    toast('¡Tiempo! Marquen lo que terminaron.');
  }
  if (b) b.textContent = team.ends ? `⏱ ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')} · Parar` : '⏱ Empezar 10 minutos';
}

const daysText = (d) => (d === ALL_DAYS ? 'todos los días' : d === 62 ? 'lunes a viernes' : DAY_NAMES.filter((_, i) => d & (1 << i)).join(', '));

function renderTaskAdmin() {
  $('#tasklist').innerHTML = S.stars.tasks.length
    ? S.stars.tasks.map((t) => `<div class="rowbox"><span>${t.icon} <b>${esc(t.name)}</b> <span class="mut">· ${MOMENTS[t.moment]} · ${plural(t.stars)} · ${t.kid ? esc(kidById(t.kid)?.name) : 'todos'} · ${daysText(t.days)}</span></span><span class="acts"><button type="button" class="small" data-tedit="${t.id}">Cambiar</button><button type="button" class="small" data-tdel="${t.id}">Quitar</button></span></div>`).join('')
    : '<p class="mut">Todavía no hay tareas.</p>';
  $('#goalf').hidden = !!S.stars.goal;
  const cur = $('#tkid').value;
  $('#tkid').innerHTML = `<option value="">Todos</option>${S.kids.map((k) => `<option value="${esc(k.id)}">${esc(k.name)}</option>`).join('')}`;
  if (kidById(cur)) $('#tkid').value = cur;
}

function fillTaskForm(t) {
  editingTask = t?.id ?? null;
  $('#taskft').textContent = t ? 'Cambiar la tarea' : 'Agregar una tarea';
  $('#tasksave').textContent = t ? 'Guardar' : 'Agregar';
  $('#taskcancel').hidden = !t;
  $('#ticon').value = t?.icon ?? ICONS[0];
  $('#tname').value = t?.name ?? '';
  $('#tmoment').value = t?.moment ?? 'manana';
  $('#tstars').value = t?.stars ?? 1;
  $('#tkid').value = t?.kid ?? '';
  $$('#tdays input').forEach((x) => (x.checked = ((t?.days ?? ALL_DAYS) & +x.value) !== 0));
}

// ---------- Cronómetro ----------
const clock = { ms: 0, last: 0, speed: 1, raf: 0 };

function stopClock() {
  cancelAnimationFrame(clock.raf);
  clock.raf = 0;
  clock.ms = 0;
  $('#cgo').textContent = 'Empezar';
}

function renderClock() {
  const k = kidById(picked('ck'));
  const goal = nextAmount(k.id);
  const hour = hourNow() || 1;
  $('#cgoal').textContent = `Meta: la mensualidad de ${k.name}, ${fmt(goal)} (${U(goal)}) = ${H(goal)} de trabajo`;
  const days = (goal / hour / 8).toLocaleString('es-AR', { maximumFractionDigits: 1 });
  $('#cinfo').innerHTML = `<p style="margin-top:0"><b>${fmt(hour)} por hora</b> (${U(hour)}) es el valor de referencia de una hora de trabajo.</p>
    <p>La mensualidad son <b>${H(goal)}</b>: unas <b>${days} jornadas</b> de 8 horas.</p>
    ${cfg.rules.length ? `<p>Lo que cuesta o suma cada regla, en tiempo de trabajo:</p><ul style="padding-left:20px;margin:0">${cfg.rules.map((r) => `<li>${esc(r.name)}: <b>${r.type === 'premio' ? '+' : '−'}${H(r.amount)}</b> ${UNITS[r.unit]}</li>`).join('')}</ul>` : ''}`;
  clock.goal = goal;
  clock.hour = hour;
  paintClock();
}

function paintClock() {
  const sec = clock.ms / 1000;
  const earned = (sec / 3600) * clock.hour;
  const pct = clock.goal ? Math.min(100, (earned / clock.goal) * 100) : 100;
  const p = (x) => String(Math.floor(x)).padStart(2, '0');
  $('#cface').textContent = `${p(sec / 3600)}:${p((sec % 3600) / 60)}:${p(sec % 60)}`;
  $('#cearn').innerHTML = `Ganado: ${fmt(earned)}${UU(earned)}`;
  $('#cbar').style.width = `${pct}%`;
  $('#cleft').textContent = pct >= 100 ? '¡Listo! Ya se trabajó lo necesario para la mensualidad.' : `Faltan ${H(clock.goal - earned)} de trabajo (${pct.toFixed(0)}% completado)`;
}

function runClock(t) {
  clock.ms += (t - clock.last) * clock.speed;
  clock.last = t;
  paintClock();
  clock.raf = requestAnimationFrame(runClock);
}

// ---------- Simulador ----------
function simulate() {
  const val = (id, d = 0) => Math.max(0, +$(id).value || d);
  const a = val('#sa');
  const r = val('#sr') / 100;
  const inf = val('#si') / 100;
  const n = Math.min(60, Math.max(1, Math.round(val('#sn', 12))));
  const points = [];
  let s = 0;
  let boxReal = 0;
  let invReal = 0;
  for (let m = 1; m <= n; m++) {
    s = (s + a) * (1 + r);
    points.push({ put: a * m, s });
    boxReal += a / (1 + inf) ** m;
    invReal += a * ((1 + r) / (1 + inf)) ** m;
  }
  const put = a * n;
  const top = s || 1;
  const verdict =
    Math.abs(r - inf) < 1e-9
      ? '<b>Empatás con la inflación:</b> invertir te protege, pero no te hace ganar poder de compra.'
      : r > inf
        ? '<b class="up">Invirtiendo le ganás a la inflación:</b> tu plata compra más de lo que pusiste.'
        : '<b class="dn">Con esta tasa no le ganás a la inflación:</b> aunque tengas más pesos, comprás menos cosas que con lo que pusiste.';
  $('#sres').innerHTML = `<div class="lab" style="margin:0">Después de ${n === 1 ? '1 mes' : `${n} meses`} tendrías</div><div class="big">${pesos(s)}</div>${money() ? `<div class="usd" style="font-size:18px">${U(s)} al dólar de referencia</div>` : ''}
   <div class="brk"><span>Lo que pusiste vos</span><span>${pesos(put)}</span><span>Lo que ganó por intereses</span><span class="up">+${pesos(s - put)}</span></div>
   <div class="sb" role="img" aria-label="Crecimiento del ahorro mes a mes">${points.map((p, i) => `<div title="Mes ${i + 1}: ${pesos(p.s)}"><span class="g" style="height:${((p.s - p.put) / top) * 100}%"></span><span class="a" style="height:${(p.put / top) * 100}%"></span></div>`).join('')}</div>
   <div class="leg"><span><i style="background:var(--link);opacity:.4"></i>Lo que pusiste</span><span><i style="background:var(--up)"></i>Intereses</span></div>
   <div class="lesson">En una alcancía tendrías ${pesos(put)}, pero como los precios subieron, esos pesos compran lo que antes compraban ${pesos(boxReal)}. Invertido, tus ${pesos(s)} compran lo que antes compraban ${pesos(invReal)}.<br>${verdict}</div>`;
}

// ---------- Familia ----------
const isOwner = (id = S.me.id) => S.family.owner === id;
const kindOf = (u) => (u.admin ? 'administradora' : u.role === 'kid' ? 'hijo o hija' : isOwner(u.id) ? 'adulto, creó la familia' : 'adulto');

function renderPeople() {
  if (!isParent()) return;
  const row = (u) => {
    const mine = u.id === S.me.id;
    const action = isOwner(u.id) && !mine ? '' : `<button type="button" class="small${u.code ? '' : ' pri'}" data-uedit="${u.id}">${mine ? 'Cambiar mi clave' : u.code ? 'Cambiar' : 'Poner clave'}</button>`;
    return `<div class="rowbox"><span><b>${esc(u.name)}</b> <span class="mut">${kindOf(u)}${mine ? ', vos' : ''}</span>${u.code ? '' : '<br><span class="dn small-t">Todavía no puede entrar: le falta una clave</span>'}</span>${action}</div>`;
  };
  // Quien administra la app no es parte de su familia: va aparte.
  const family = S.people.filter((u) => !u.admin);
  $('#people').innerHTML = `${family.length ? family.map(row).join('') : '<div class="empty">Todavía no hay nadie. Empezá por agregar a un adulto o a un chico.</div>'}${S.people.some((u) => u.admin) ? `<h3 class="group">Administración</h3>${S.people.filter((u) => u.admin).map(row).join('')}` : ''}`;
  $('#famuser').innerHTML = S.family.user ? `Usuario de la familia: <b class="code">${esc(S.family.user)}</b>` : 'Tu familia entra solo con la clave, sin usuario.';
  $('#famuserf').hidden = !isOwner();
  $('#famuserb').textContent = S.family.user ? 'Cambiar' : 'Poner un usuario';
  $('#famdel').hidden = !isOwner() || S.family.first;
  renderFresh();
  renderUserForm();
}

// Los navegadores viejos no tienen portapapeles moderno.
const copy = (text, done) => Promise.resolve(navigator.clipboard?.writeText(text) ?? Promise.reject()).then(() => toast(done), () => toast('No se pudo copiar. Escribilo a mano.', true));

function renderFresh() {
  $('#fresh').hidden = !fresh;
  $('#fresh').innerHTML = fresh
    ? `<h3>${esc(fresh.name)} ya puede entrar</h3><p>${S.family.user ? `Familia <b class="code">${esc(S.family.user)}</b>, clave` : 'Su clave es'} <b class="code">${esc(fresh.code)}</b></p>
       <p>Entra en <b>${location.host}</b> y lo escribe. El link es el mismo para todos.</p>
       <div class="acts">${navigator.share ? '<button type="button" class="pri" id="freshshare">Compartir</button>' : ''}<button type="button"${navigator.share ? '' : ' class="pri"'} id="freshcopy">Copiar mensaje</button><button type="button" id="freshok">Listo</button></div>
       <p class="mut small-t">Quien tenga la clave entra como ${esc(fresh.name)}: pasásela solo a esa persona. La app no la vuelve a mostrar.</p>`
    : '';
}

function renderUserForm() {
  const role = editing?.role ?? picked('role');
  $('#userft').textContent = editing ? `Cambiar a ${editing.name}` : 'Agregar persona';
  $('#roleseg').hidden = $('#uadultl').hidden = !!editing;
  $('#uadult').required = !editing;
  $('#ucodel').textContent = editing?.code ? 'Clave nueva (vacía = no cambia)' : editing ? 'Clave para entrar' : 'Clave para entrar (la podés dejar para después)';
  $('#ucodeh').textContent = editing?.code ? 'La anterior deja de servir y se cierra la app en los celulares donde estaba abierta.' : CODE_HINT;
  $('#uadultt').textContent = role === 'parent' ? 'Confirmo que las dos personas somos mayores de 18 años' : 'Confirmo que soy mayor de 18 años';
  $('#usersave').textContent = editing ? 'Guardar' : 'Agregar';
  $('#usercancel').hidden = !editing;
  $('#userdel').hidden = !editing || !isOwner() || isOwner(editing.id);
}

function resetUserForm() {
  const confirmed = $('#uadult').checked && picked('role') === 'kid';
  editing = null;
  $('#userf').reset();
  $('#uadult').checked = confirmed; // se confirma una vez, no por cada chico
  renderUserForm();
}

function renderVisits() {
  const name = (id) => S.people.find((u) => u.id === id)?.name;
  $('#visits').innerHTML = S.visits
    .map((v) => {
      const d = new Date(v.start).toLocaleDateString('es-AR', { weekday: 'short', day: 'numeric', month: 'short' });
      return `<tr><td>${esc(name(v.user))}</td><td>${d}</td><td>${time(v.start)} a ${time(v.last)}</td><td>${duration(Math.max(1, Math.round((v.last - v.start) / 60000)))}</td></tr>`;
    })
    .join('');
}

// ---------- Eventos ----------
/** Primer clic arma el botón, el segundo confirma. */
function sure(btn) {
  if (btn.dataset.sure) return true;
  const label = [...btn.childNodes];
  btn.dataset.sure = '1';
  btn.textContent = '¿Seguro?';
  setTimeout(() => {
    delete btn.dataset.sure;
    btn.replaceChildren(...label);
  }, 3000);
  return false;
}

document.addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const d = b.dataset;
  if (b.id === 'retry') return showGate();
  if (b.id === 'newfam') return showSignup();
  if (b.id === 'haveuser') return showLogin('');
  if (b.id === 'otherfam') {
    keepFamily(null);
    return showLogin('');
  }
  if (b.id === 'copyissues') return copy(issuesText(control), 'Errores copiados');
  if (d.solved) return (await act(() => api('POST', `issues/${d.solved}`), 'Listo. Si vuelve a pasar, aparece de nuevo.')) && loadControl(true);
  if (b.id === 'suggestcode') return ($('#ucode').value = suggestCode());
  if (b.id === 'peek') {
    const input = $('#gateform [name=code]');
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    b.textContent = show ? 'Ocultar' : 'Ver';
    b.setAttribute('aria-pressed', show);
    return input.focus();
  }
  if (b.id === 'logout') {
    if (!b.dataset.sure) toast('Para volver a entrar te va a pedir tu clave.');
    if (!sure(b)) return;
    await api('POST', 'logout').catch(() => {});
    $('#look').open = false;
    dropHash();
    return showGate();
  }
  if (d.quick) {
    if ($('#toast').matches('.act')) $('#toast').hidden = true; // tapa la fila de otro hijo
    quick = quick?.kid === d.kid && quick.type === d.quick ? null : { kid: d.kid, type: d.quick };
    const box = b.closest('.quick');
    renderQuick();
    const again = box.querySelector(`[data-quick=${d.quick}][data-kid="${d.kid}"]`);
    again.focus({ preventScroll: true });
    return quick && again.closest('.qk').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  if (d.qother !== undefined) {
    const box = b.closest('.quick');
    quick.other = !!d.qother;
    b.blur();
    renderQuick();
    return box.querySelector(quick.other ? '.qother input' : '[data-qother]')?.focus();
  }
  if (d.apply) return applyQuick(b.closest('.quick'), quick.kid, quick.type, { rule: d.apply });
  if (d.del) return sure(b) && act(() => api('DELETE', `events/${d.del}`), 'Movimiento borrado');
  if (d.pay) return act(() => api('POST', 'payments', { kid: d.kid, month: +d.pay, amount: +d.amount }), `${cap(pay())} marcada como hecha`);
  if (d.unpay) return sure(b) && act(() => api('DELETE', 'payments', { kid: d.kid, month: +d.unpay }), `La ${pay()} volvió a quedar pendiente`);
  if (d.decide) return act(() => api('POST', `attempts/${d.id}`, { decision: d.decide }), d.decide === 'approved' ? 'Premio confirmado' : 'Va a tener que rendirlo de nuevo');
  if (d.rdel) {
    if (!sure(b)) return;
    cfg.rules = cfg.rules.filter((r) => r.id !== d.rdel);
    b.blur();
    return saveConfig();
  }
  if (b.id === 'addr') {
    cfg.rules.push({ id: `r${Date.now().toString(36)}`, name: 'Nueva regla', type: 'premio', amount: money() ? 1000 : 10, unit: 'vez' });
    saveConfig();
    return $('#rules tr:last-child input').select();
  }
  if (d.mod) {
    curMod = { kid: picked('lk'), i: +d.mod };
    examResult = null;
    renderLearn();
    return $(`#unit${d.mod}`).scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  if (d.concept) {
    const level = levelIn(isParent() ? picked('lk') : S.me.id, d.concept);
    return practice(titleOf(d.concept), lessonFor(d.concept, level), level === 'firme' && !isParent() ? null : LESSONS[d.concept]);
  }
  if (b.id === 'review') return practice('Repaso a tu medida', reviewFor(S.learn[S.me.id].concepts), null);
  if (d.lkid) {
    $(`input[name=lk][value="${d.lkid}"]`).checked = true;
    renderLearn();
    if (location.hash === '#aprender') return openSection();
    return (location.hash = 'aprender');
  }
  if (b.id === 'tryparty') {
    primeAudio();
    return party(picked('lk'), curMod.i, modulePrize(cfg, MODULE_IDS[curMod.i]));
  }
  if (b.id === 'exstart') return startExam();
  if (b.id === 'exsend') {
    primeAudio();
    return sendExam();
  }
  if (d.ex) {
    const [i, j] = d.ex.split(':').map(Number);
    exam.answers[i] = j;
    renderLearn();
    return $(`[data-ex="${d.ex}"]`).focus({ preventScroll: true });
  }
  if (b.id === 'cgo') {
    if (clock.raf) {
      cancelAnimationFrame(clock.raf);
      clock.raf = 0;
      b.textContent = 'Seguir';
    } else {
      clock.last = performance.now();
      clock.raf = requestAnimationFrame(runClock);
      b.textContent = 'Pausar';
    }
    return;
  }
  if (b.id === 'creset') {
    stopClock();
    return paintClock();
  }
  if (d.sp) {
    clock.speed = +d.sp;
    return $$('[data-sp]').forEach((x) => x.classList.toggle('on', x === b));
  }
  if (d.pre || d.months) {
    if (d.pre) $('#sr').value = d.pre;
    else $('#sn').value = d.months;
    return simulate();
  }
  if (d.task) {
    b.disabled = true;
    const undo = b.classList.contains('ok');
    await act(() => api(undo ? 'DELETE' : 'POST', 'done', { task: d.task, kid: picked('tk') }));
    b.disabled = false;
    if (!undo) $('#petbox .sprite')?.classList.add('hop');
    return $(`[data-task="${d.task}"]`)?.focus({ preventScroll: true });
  }
  // Si mientras se guardaba cerró la pieza o abrió otra cosa, no se la vuelve a poner adelante.
  const room = b.closest('#petf');
  const moved = () => !S || (room ? !room.isConnected && !$('#petf') : !$('#lesson').hidden);
  if (d.pet) {
    if (!(await act(() => api('PUT', 'pet', { species: d.pet }))) || moved()) return;
    openRoom();
    return $(`#lesson [data-pet="${d.pet}"]`).focus({ preventScroll: true });
  }
  if (d.goalform !== undefined) {
    if (location.hash === '#tareas') openSection();
    else location.hash = 'tareas';
    $('#goalf').closest('details').open = true;
    return setTimeout(() => $('#gname').focus(), 60); // después de que cambie la sección
  }
  if (d.room !== undefined) return openRoom();
  if (d.wear !== undefined) {
    if (!(await saveLook(d.wear)) || moved()) return;
    openRoom();
    $(`#lesson [data-wear="${d.wear}"]`).focus({ preventScroll: true });
    return $('#lesson .sprite').classList.add('hop');
  }
  if (d.toexam) {
    curMod = { kid: S.me.id, i: +d.toexam };
    renderLearn();
    return $('#exam').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  if (b.id === 'suggest') return act(() => api('POST', 'tasks', { tasks: SUGGESTED }), 'Lista cargada. Podés cambiarla en “Organizar tareas y meta”.');
  if (b.id === 'teamgo') {
    if (team.ends) stopTeam();
    else {
      team.ends = Date.now() + 600_000;
      team.timer = setInterval(paintTeam, 1000);
    }
    return paintTeam();
  }
  if (d.tedit) {
    fillTaskForm(S.stars.tasks.find((t) => t.id === d.tedit));
    return $('#tname').focus();
  }
  if (d.tdel) {
    if (!sure(b)) return;
    if (editingTask === d.tdel) fillTaskForm(null);
    return act(() => api('DELETE', `tasks/${d.tdel}`), 'Tarea quitada. Las estrellas ganadas se conservan.');
  }
  if (b.id === 'taskcancel') return fillTaskForm(null);
  if (d.goal) return (d.goal === 'achieved' || sure(b)) && act(() => api('POST', `goals/${d.id}`, { status: d.goal }), d.goal === 'achieved' ? '¡Meta cumplida!' : 'Meta cancelada');
  if (b.id === 'freshcopy') return copy(inviteText(S.family.user, fresh.code), 'Mensaje copiado');
  if (b.id === 'freshshare') return navigator.share({ title: BRAND, text: inviteText(S.family.user, fresh.code) }).catch(() => {});
  if (b.id === 'applink') return navigator.share ? navigator.share({ title: BRAND, url: location.origin }).catch(() => {}) : copy(location.origin, 'Link copiado');
  if (b.id === 'freshok') {
    fresh = null;
    return renderFresh();
  }
  if (d.uedit) {
    editing = S.people.find((u) => u.id === d.uedit);
    $('#uname').value = editing.name;
    $('#ucode').value = '';
    renderUserForm();
    if (location.hash !== '#familia') {
      // “Cambiar mi clave” también está en el inicio: primero hay que abrir Familia.
      addEventListener('hashchange', () => $('#userf').scrollIntoView({ block: 'center' }), { once: true });
      location.hash = 'familia';
    }
    $('#userf').scrollIntoView({ behavior: 'smooth', block: 'center' });
    return $('#ucode').focus({ preventScroll: true });
  }
  if (b.id === 'usercancel') return resetUserForm();
  if (b.id === 'userdel') {
    if (!b.dataset.sure) toast(`Se borra todo lo de ${editing.name}: movimientos, estrellas y progreso. No se puede deshacer.`, true);
    if (!sure(b)) return;
    const { id, name } = editing;
    if (await act(() => api('DELETE', `users/${id}`), `Se borró a ${name}`)) resetUserForm();
  }
});

document.addEventListener('change', (e) => {
  const t = e.target;
  const d = t.dataset;
  if (t.name === 'sk') return renderStatement();
  if (t.name === 'tk') return renderStars();
  if (t.name === 'ck') return renderClock();
  if (t.name === 'role') return renderUserForm();
  if (t.name === 'lk') {
    examResult = null;
    return renderLearn();
  }
  if (t.id === 'fk' || t.id === 'fm') return renderList();
  if (t.id === 'rule' || t.id === 'date') return renderPreview();
  if (d.cfg) {
    const value = d.cfg === 'thing' ? t.value.replace(/[^\p{L}\p{N} ]/gu, '').trim() : t.value;
    if (value === '') return (t.value = cfg[d.cfg]);
    cfg[d.cfg] = t.type === 'number' ? +value : value;
    if (d.cfg === 'usdAuto') cfg.usdAuto = value === 'si';
    if (d.cfg === 'kind') cfg.thing = value === 'otra' ? cfg.thing || 'puntos' : '';
    return saveConfig();
  }
  if (d.mp) {
    if (t.value === '') return (t.value = modulePrize(cfg, d.mp));
    cfg.mods = { ...cfg.mods, [d.mp]: +t.value };
    return saveConfig();
  }
  if (d.ipc) {
    if (t.value === '') delete cfg.ipc[d.ipc];
    else cfg.ipc[d.ipc] = +t.value;
    return saveConfig();
  }
  if (d.f) {
    const r = cfg.rules.find((x) => x.id === t.closest('tr').dataset.r);
    r[d.f] = d.f === 'amount' ? +t.value : t.value;
    return saveConfig();
  }
});

document.addEventListener('input', (e) => {
  if (e.target.id === 'qty') renderPreview();
  if (e.target.closest('#sim')) simulate();
});

$('#sim').addEventListener('submit', (e) => e.preventDefault());

$('#addf').addEventListener('submit', async (e) => {
  e.preventDefault();
  const body = { kid: picked('kid'), rule: $('#rule').value, qty: +$('#qty').value, date: $('#date').value, note: $('#note').value };
  if (await act(() => api('POST', 'events', body), `Listo, registrado para ${kidById(body.kid).name}`)) {
    $('#qty').value = 1;
    $('#note').value = '';
    renderPreview();
  }
});

document.addEventListener('submit', (e) => {
  if (!e.target.matches('.qother')) return;
  e.preventDefault();
  const f = e.target.elements;
  applyQuick(e.target.closest('.quick'), quick.kid, quick.type, { type: quick.type, name: f.name.value, amount: +f.amount.value });
});

$('#taskf').addEventListener('submit', async (e) => {
  e.preventDefault();
  const days = $$('#tdays input:checked').reduce((a, x) => a + +x.value, 0);
  if (!days) return toast('Elegí al menos un día.', true);
  const task = { icon: $('#ticon').value, name: $('#tname').value, moment: $('#tmoment').value, stars: +$('#tstars').value, kid: $('#tkid').value || null, days };
  const ok = editingTask ? await act(() => api('PUT', `tasks/${editingTask}`, task), 'Tarea guardada') : await act(() => api('POST', 'tasks', { tasks: [task] }), 'Tarea agregada');
  if (ok) fillTaskForm(null);
});

$('#daily').addEventListener('submit', (e) => {
  e.preventDefault();
  const url = $('#songurl').value.trim();
  document.activeElement.blur();
  act(() => api('PUT', `songs/${picked('lk')}`, { url }), url ? 'Canción guardada' : 'Canción quitada');
});

$('#lesson').addEventListener('submit', async (e) => {
  if (e.target.id !== 'petf') return;
  if ($('#petname').value.trim() === petOf(S.me.id).name || (await saveLook(petOf(S.me.id).wear))) closeFull();
});

$('#goalf').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (await act(() => api('POST', 'goals', { name: $('#gname').value, stars: +$('#gstars').value }), '¡Meta en marcha!')) $('#gname').value = '';
});

$('#famuserf').addEventListener('submit', async (e) => {
  e.preventDefault();
  const user = cleanFamily($('#famnew').value);
  if (!(await act(() => api('PUT', 'family', { user }), 'Listo. La próxima vez entran con ese usuario.'))) return;
  $('#famnew').value = '';
  $('#famuserd').open = false;
  keepFamily(S.family.user);
});

$('#famdelf').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await api('DELETE', 'family', { code: $('#famdelc').value });
  } catch (err) {
    return toast(err.message, true);
  } finally {
    $('#famdelc').value = '';
  }
  keepFamily(null);
  dropHash();
  toast('Se borró la familia y todo lo que había cargado.');
  showGate();
});

$('#userf').addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = $('#uname').value.trim();
  const code = $('#ucode').value.trim();
  const ok = editing
    ? await act(() => api('PUT', `users/${editing.id}`, { name, code }), 'Datos actualizados')
    : await act(() => api('POST', 'users', { role: picked('role'), name, code, adult: $('#uadult').checked }), code ? `${name} ya puede entrar` : `Listo. A ${name} le falta una clave para entrar.`);
  if (!ok) return;
  if (code) fresh = { name, code: cleanCode(code) };
  resetUserForm();
  renderFresh();
  if (code) $('#fresh').scrollIntoView({ behavior: 'smooth', block: 'center' });
});

window.addEventListener('hashchange', () => (linkCode() ? showGate() : openSection()));

const poll = () => {
  if (!S || document.hidden) return;
  sendPractice();
  refresh();
};
setInterval(poll, POLL_MS);
setInterval(loadDolar, DOLAR_MS);
document.addEventListener('visibilitychange', () => (poll(), loadDolar()));
$('#conv').addEventListener('submit', (e) => e.preventDefault());
$('#convn').addEventListener('input', convert);

$('#fm').innerHTML = `<option value="">Todo el año</option>${MONTHS.map((m, i) => `<option value="${i}">${cap(m)}</option>`).join('')}`;
$('#ticon').innerHTML = ICONS.map((i) => `<option>${i}</option>`).join('');
$('#tmoment').innerHTML = Object.entries(MOMENTS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
$('#tdays').insertAdjacentHTML('beforeend', [1, 2, 3, 4, 5, 6, 0].map((i) => `<label><input type="checkbox" value="${1 << i}" checked><span>${DAY_NAMES[i]}</span></label>`).join(''));
showGate(true);
