import { YEAR, MONTHS, MODULE_IDS, bases, calc, hourAt, ipcKey, ipcName, modulePrize, nextIndex, startIndex } from './calc.js';
import { LESSONS, MODULES } from './lessons.js';
import { ALL_DAYS, ICONS, MOMENTS, SPECIES, SUGGESTED, isDue, stage } from './stars.js';
import { petName, petSvg } from './pets.js';

const POLL_MS = 30_000;
const COLORS = ['var(--ca)', 'var(--fe)', 'var(--up)', 'var(--dn)'];
const INITIALS = ['E', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
const UNITS = { vez: 'por vez', materia: 'por materia', mes: 'por mes' };

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const cap = (s) => s[0].toUpperCase() + s.slice(1);

let S = null; // último estado que mandó el servidor
let lastRaw = '';
let cfg = null; // copia editable de la configuración
let curMod = null;
let exam = null; // { kid, module, date, questions, answers }
let examResult = null;
let editing = null; // usuario que se está editando en Familia
let editingTask = null;
let inviteLink = ''; // link recién creado: el servidor no lo vuelve a mostrar
let choosingPet = false;
let tab = ''; // sección abierta en el celular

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
    throw new ApiError(0, { error: 'Sin conexión. Revisá internet y probá de nuevo.' });
  } finally {
    clearTimeout(timer);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data);
  return data;
}

let toastT;
function toast(text, error = false) {
  const t = $('#toast');
  t.textContent = text;
  t.classList.toggle('err', error);
  t.hidden = false;
  clearTimeout(toastT);
  toastT = setTimeout(() => (t.hidden = true), error ? 7000 : 3500);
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

async function refresh() {
  try {
    const data = await api('GET', 'state');
    $('#sync').textContent = `Actualizado ${time(Date.now())}`;
    $('#sync').classList.remove('off');
    const { visits, ...rest } = data;
    S = data;
    const raw = JSON.stringify(rest);
    if (raw !== lastRaw) {
      lastRaw = raw;
      if (!saving) cfg = structuredClone(data.config);
      render();
    }
    if (isParent()) renderVisits();
  } catch (e) {
    if (e.status === 401) return showGate();
    $('#sync').textContent = 'Sin conexión: puede haber cambios que no ves';
    $('#sync').classList.add('off');
  }
}

// ---------- Entrada ----------
const inviteToken = () => location.hash.match(/^#invitacion=([a-f0-9]{64})$/)?.[1];
const familyToken = () => location.hash.match(/^#familia=([a-f0-9]{64})$/)?.[1];
const dropHash = () => history.replaceState(null, '', location.pathname);
const installed = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;

/** El link de la familia queda recordado en este dispositivo, para no tener que abrirlo cada vez. */
const device = {
  get family() {
    try {
      return localStorage.getItem('familia') ?? '';
    } catch {
      return this.memory ?? ''; // navegación privada: vale solo mientras la página está abierta
    }
  },
  set family(token) {
    this.memory = token;
    try {
      if (token) localStorage.setItem('familia', token);
      else localStorage.removeItem('familia');
    } catch {}
    $('#manifest').href = `/api/manifest/${token || 'general'}`;
  },
};

const gateHtml = (mode, html) => {
  $('#gateform').dataset.mode = mode;
  $('#gateform').innerHTML = html;
};
const errorLine = (text = '') => `<p class="dn" id="gerr" role="alert">${esc(text)}</p>`;
const userField = '<label>Usuario para entrar<input name="username" maxlength="30" autocapitalize="none" autocorrect="off" spellcheck="false" autocomplete="username" required></label>';
const newSecretField = '<label>Clave (4 caracteres o más)<input name="secret" type="password" minlength="4" autocomplete="new-password" required></label>';

let gateKids = [];

async function showGate() {
  S = null;
  inviteLink = '';
  lastRaw = '';
  exam = null;
  examResult = null;
  stopClock();
  stopTeam();
  $('#app').hidden = true;
  $('#gate').hidden = false;
  let s;
  try {
    s = await api('GET', 'session');
  } catch (e) {
    return gateHtml('', `<h1>Jugando a las finanzas</h1><p class="dn">${esc(e.message)}</p><button type="button" id="retry">Reintentar</button>`);
  }
  const invite = inviteToken();
  const family = familyToken();
  device.family = family || device.family;
  if (s.state === 'signed-in') {
    // Quien abre un link con su sesión iniciada decide: antes entraba directo a su perfil y parecía que el link estaba mal.
    if (invite || (family && s.role === 'parent' && !installed())) return showSwitch(s, !!invite);
    if (family) dropHash();
    return enter();
  }
  if (s.state === 'setup') return showSetup(s.canSetup);
  if (invite) {
    try {
      await api('POST', 'invite', { token: invite });
      return showJoin(invite);
    } catch (e) {
      if (e.status === 410) dropHash();
      return showLogin(e.message);
    }
  }
  if (family) dropHash();
  return device.family ? showKids() : showLogin();
}

function showSwitch(s, invite) {
  gateHtml(
    '',
    `<h1>${invite ? 'Abriste una invitación' : 'Abriste el link de los chicos'}</h1>
     <p>En este dispositivo está abierta la cuenta de <b>${esc(s.name)}</b>.</p>
     <p class="mut">${invite ? 'Si la invitación es para otra persona, mandale el link: no se gasta por haberlo abierto.' : 'Los chicos lo abren en su celular, tocan su nombre y ponen el PIN.'}</p>
     <button type="button" class="pri" id="stay">Seguir como ${esc(s.name)}</button>
     <button type="button" id="switch">${invite ? 'Cerrar sesión y crear la cuenta nueva acá' : 'Cerrar sesión y entrar como chico acá'}</button>`,
  );
}

function showSetup(ready) {
  if (!ready) return gateHtml('', '<h1>Falta un paso</h1><p>Cargá el secreto <b>SETUP_CODE</b> en la configuración del Worker en Cloudflare y volvé a abrir esta página. Es el código que habilita la primera cuenta.</p><button type="button" id="retry">Ya lo cargué</button>');
  gateHtml(
    'setup',
    `<h1>Primera vez</h1><p class="mut">Creá la cuenta del primer adulto. Después vas a poder agregar al resto de la familia.</p>
     <label>Código de instalación<input name="code" type="password" autocomplete="off" required></label>
     <label>Tu nombre<input name="name" maxlength="40" autocomplete="given-name" required></label>
     ${userField}${newSecretField}${errorLine()}<button class="pri" type="submit">Crear cuenta</button>`,
  );
  $('#gateform input').focus();
}

function showJoin(token) {
  gateHtml(
    'join',
    `<h1>¡Te damos la bienvenida!</h1><p class="mut">Creá tu cuenta con el usuario y la clave que quieras. Después vas a poder agregar a los chicos.</p>
     <input type="hidden" name="token" value="${token}">
     <label>Tu nombre<input name="name" maxlength="40" autocomplete="given-name" required></label>
     ${userField}${newSecretField}${errorLine()}<button class="pri" type="submit">Crear mi cuenta</button>`,
  );
  $('#gateform [name=name]').focus();
}

function showLogin(error = '') {
  gateHtml(
    'login',
    `<h1>Jugando a las finanzas</h1>
     <label>Usuario<input name="username" maxlength="30" autocapitalize="none" autocorrect="off" spellcheck="false" autocomplete="username" required></label>
     <label>Clave o PIN<input name="secret" type="password" autocomplete="current-password" required></label>
     ${errorLine(error)}<button class="pri" type="submit">Entrar</button>${device.family ? '<button type="button" id="tokids">Soy uno de los chicos</button>' : ''}`,
  );
  $('#gateform input').focus();
}

async function showKids() {
  try {
    ({ kids: gateKids } = await api('POST', 'family', { token: device.family }));
  } catch (e) {
    if (e.status === 410) device.family = '';
    return showLogin(e.message);
  }
  if (!gateKids.length) return showLogin();
  gateHtml(
    '',
    `<h1>¿Quién juega?</h1><div class="who">${gateKids.map((k, i) => `<button type="button" data-who="${i}" style="--k:${COLORS[i % COLORS.length]}">${face(k)}<b>${esc(k.name)}</b></button>`).join('')}</div>
     <button type="button" id="tologin">Entrar como adulto</button>`,
  );
}

const face = (k) => (k.species ? petSvg(k.species, 1, 72) : '<span class="nopet">🥚</span>');

function showPin(k) {
  gateHtml(
    'login',
    `<div class="hello">${face(k)}<h1>¡Hola, ${esc(k.name)}!</h1></div>
     <input type="hidden" name="username" value="${esc(k.username)}">
     <label>Tu PIN de 6 números<input class="pin" name="secret" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="6" autocomplete="off" required></label>
     ${errorLine()}<button class="pri" type="submit">Entrar</button><button type="button" id="tokids">No soy ${esc(k.name)}</button>`,
  );
  $('#gateform .pin').focus();
}

async function enter() {
  curMod = null;
  editing = null;
  editingTask = null;
  choosingPet = false;
  tab = '';
  resetUserForm();
  await refresh();
  if (!S) {
    // Se cortó la conexión justo al entrar: la sesión ya está abierta, alcanza con reintentar.
    if (!$('#gateform').querySelector('[type=submit]:enabled, #retry')) gateHtml('', '<h1>Jugando a las finanzas</h1><p class="dn">Sin conexión. Revisá internet y probá de nuevo.</p><button type="button" id="retry">Reintentar</button>');
    return;
  }
  $('#gate').hidden = true;
  $('#gateform').innerHTML = '';
  $('#app').hidden = false;
  openSection();
}

$('#gateform').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  const btn = f.querySelector('[type=submit]');
  btn.disabled = true;
  try {
    await api('POST', f.dataset.mode, Object.fromEntries(new FormData(f)));
    if (f.dataset.mode === 'join') dropHash();
    await enter();
  } catch (err) {
    const wait = err.data?.retryInSeconds;
    $('#gerr').textContent = err.message + (wait ? ` Faltan ${wait < 90 ? `${wait} segundos` : `${Math.ceil(wait / 60)} minutos`}.` : '');
    btn.disabled = false;
    const pin = f.querySelector('.pin');
    if (pin) {
      pin.value = '';
      pin.focus();
    }
  }
});

// Con el sexto número del PIN entra solo.
$('#gateform').addEventListener('input', (e) => {
  if (!e.target.matches('.pin')) return;
  e.target.value = e.target.value.replace(/\D/g, '');
  if (e.target.value.length === 6) e.target.form.querySelector('[type=submit]').click();
});

// ---------- Formatos ----------
const pesos = (n) => `$${Math.abs(Math.round(n)).toLocaleString('es-AR')}`;
const fmt = (n) => (n < 0 ? '−' : '') + pesos(n);
const sg = (n) => (n > 0 ? '+' : n < 0 ? '−' : '') + pesos(n);
const U = (n) => `US$ ${(n / cfg.usd).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const UU = (n) => ` <span class="usd">${U(n)}</span>`;
const pc = (v) => `${v > 0 ? '+' : ''}${(+v).toLocaleString('es-AR', { maximumFractionDigits: 2 })}%`;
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
  $('#mode').innerHTML = `<span class="lg">${parent ? 'Modo padres' : 'Modo hijos'} · </span>${esc(S.me.name)}`;
  $('#kidrules').hidden = parent;
  $('#year').textContent = YEAR;
  const names = new Intl.ListFormat('es').format(S.kids.map((k) => k.name));
  $('#intro').textContent = `Presupuesto ${YEAR}${names && ` de ${names}`}: la mensualidad llega el día ${cfg.day}, y lo que pasa durante el mes suma o resta en la transferencia siguiente.`;
  $$('.needs-kids').forEach((x) => (x.hidden = !S.kids.length));
  renderPickers();
  renderTick();
  renderInbox();
  renderKids();
  renderConfig();
  renderPeople();
  renderStars();
  renderFamilyLink();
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
const TABS = {
  kid: [
    ['tareas', '⭐', 'Hoy'],
    ['plata', '💰', 'Mi plata', 'estado', 'movimientos'],
    ['aprender', '📚', 'Aprender'],
    ['cronometro', '🎮', 'Jugar', 'simulador'],
    ['reglas', '📋', 'Reglas', 'pie'],
  ],
  parent: [
    ['plata', '🏠', 'Resumen', 'estado'],
    ['tareas', '⭐', 'Tareas'],
    ['registrar', '✍️', 'Registrar', 'movimientos'],
    ['aprender', '📚', 'Aprender', 'cronometro', 'simulador'],
    ['familia', '👪', 'Familia', 'reglas', 'pie'],
  ],
};
const sectionsOf = ([first, , , ...rest]) => [first, ...rest];

function renderTabs() {
  const list = TABS[S.me.role].filter((t) => !$(`#${t[0]}`).hidden);
  if (!list.some((t) => t[0] === tab)) tab = list[0][0];
  const open = sectionsOf(list.find((t) => t[0] === tab));
  const pending = isParent() && S.attempts.some((a) => a.status === 'pending');
  $$('main > *, #pie').forEach((x) => x.classList.toggle('on', open.includes(x.id)));
  $('#tabs').innerHTML = list.map(([id, icon, label]) => `<a href="#${id}"${id === tab ? ' aria-current="page"' : ''}><span aria-hidden="true">${icon}</span>${label}${id === 'plata' && pending ? '<i title="Hay exámenes para confirmar"></i>' : ''}</a>`).join('');
}

/** Abre la sección que nombra la dirección (#aprender). Así también funciona el botón Atrás del celular. */
function openSection() {
  const id = location.hash.slice(1);
  const t = S && TABS[S.me.role].find((x) => sectionsOf(x).includes(id));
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
    parts.push(`<span>Próxima transferencia <b>${day(i)}</b> · ${days <= 0 ? 'hoy' : days === 1 ? 'falta 1 día' : `faltan ${days} días`}</span>`);
  }
  for (const k of S.kids) {
    const amount = nextAmount(k.id);
    const base = bases(cfg)[Math.min(11, nextFor(k.id))].b;
    const d = base ? ((amount - base) / base) * 100 : 0;
    parts.push(`<span>${esc(k.name.toUpperCase())} <b>${fmt(amount)}</b> (${U(amount)}) ${d > 0 ? '▲' : d < 0 ? '▼' : '='} ${Math.abs(d).toFixed(0)}%</span>`);
  }
  parts.push(`<span>Dólar de referencia <b>$${cfg.usd.toLocaleString('es-AR')}</b></span><span>Hora de trabajo <b>${fmt(hourNow())}</b> (${U(hourNow())})</span>`);
  $('#tick').innerHTML = parts.join('');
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
    : `<span>Diferencia a favor de una transferencia anterior</span><span class="up">${sg(x.carry)}</span>`;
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
        const ipc = !i ? '' : ` <span class="mut">(IPC ${ipcName(i)} ${x.ipc === null ? 'pendiente' : pc(x.ipc)})</span>`;
        head = `Próxima transferencia · ${day(i)}`;
        lines =
          `<span>Mensualidad de ${MONTHS[i]}${ipc}</span><span>${fmt(x.b)}${UU(x.b)}</span>` +
          (x.mb ? `<span>Premio por módulos aprobados</span><span class="up">${sg(x.mb)}</span>` : '') +
          (i
            ? `<span>Premios de ${MONTHS[i - 1]}</span><span class="up">${sg(x.p)}</span><span>Costos de ${MONTHS[i - 1]}</span><span class="dn">${sg(-x.c)}</span>`
            : '<span class="mut">Primera mensualidad del año, sin ajuste por IPC</span><span></span>') +
          carryLine(x) +
          (x.next < 0 ? `<span>Queda debiendo para el mes siguiente</span><span class="dn">${sg(x.next)}</span>` : '');
      } else {
        head = `Pendiente para el ${cfg.day} de enero de ${YEAR + 1}`;
        lines = `<span>Premios de diciembre</span><span class="up">${sg(r.dec.p)}</span><span>Costos de diciembre</span><span class="dn">${sg(-r.dec.c)}</span>${carryLine(r.dec)}`;
      }
      const cur = r.pr[m - 1] - r.co[m - 1];
      const now =
        y === YEAR
          ? `<div class="now">En lo que va de ${MONTHS[m - 1]}: <b class="${cur > 0 ? 'up' : cur < 0 ? 'dn' : ''}">${sg(cur)}</b> → se aplica el ${dayAfter(m - 1)}</div>`
          : y < YEAR
            ? `<div class="now">El año arranca el 1 de enero. Lo que pase en enero se ve en la transferencia del ${day(1)}.</div>`
            : '';
      const top = Math.max(cfg.base * 1.5, ...r.rows.map((x) => Math.max(x.t, x.b))) || 1;
      const total = r.rows.reduce((a, x) => a + x.t, 0);
      const sum = (l) => l.reduce((a, b) => a + b, 0);
      const pay = isParent() && i < 12 && i <= next() ? `<button type="button" class="pri pay" data-pay="${i}" data-kid="${k.id}" data-amount="${amount}">Marcar como transferida (${fmt(amount)})</button>` : '';
      return `<article class="kid" style="--k:${color(k)}">
      <h3>${esc(k.name)}</h3>
      <div class="lab">${head}</div>
      <div class="big">${fmt(amount)}</div><div class="usd" style="font-size:18px">${U(amount)}</div>
      <div class="brk">${lines}</div>
      ${pay}
      <div class="clock"><b>⏱ ${H(amount)} de trabajo de tu familia</b><div class="mut" style="font-size:14px">Cada cuadradito es 1 hora, a ${fmt(hourNow())} la hora.</div><div class="pips">${pips(amount)}</div></div>
      ${now}
      <div class="bars" role="img" aria-label="Transferencias de ${esc(k.name)} mes a mes en ${YEAR}"><div class="base" style="bottom:${(cfg.base / top) * 100}%"><span>Base inicial ${fmt(cfg.base)}</span></div>${r.rows
        .map((x) => `<div class="bar${x.m === i ? ' nx' : ''}${x.t === 0 ? ' zero' : ''}" style="height:${(x.t / top) * 100}%" title="${cap(MONTHS[x.m])}: ${fmt(x.t)}"></div>`)
        .join('')}${r.rows.map((x) => `<i class="bm" style="left:calc(${x.m}*100%/12);bottom:${(x.b / top) * 100}%"></i>`).join('')}</div>
      <div class="ml">${INITIALS.map((l) => `<span>${l}</span>`).join('')}</div>
      <div class="yr"><span>Recibe en el año: <b>${fmt(total)}</b>${UU(total)}</span><span>Son <b>${Hsum(r.rows)}</b> de trabajo</span><span>Premios: <b class="up">${sg(sum(r.pr))}</b></span><span>Costos: <b class="dn">${sg(-sum(r.co))}</b></span></div>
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
      (x) => `<details${x.m === ni ? ' open class="nx"' : ''}><summary><span>${day(x.m)}${x.paid ? ' <b class="up">✓</b>' : ''}</span><b>${fmt(x.t)}</b></summary>
      <div class="brk"><span>Mensualidad${x.m ? ` <span class="mut">(IPC ${ipcName(x.m)} ${x.ipc === null ? 'pendiente' : pc(x.ipc)})</span>` : ''}</span><span>${fmt(x.b)}</span>
      ${line('Premio por módulos', x.mb, 'up')}${line('Premios del mes anterior', x.p, 'up')}${line('Costos del mes anterior', -x.c, 'dn')}${line('Deuda o diferencia anterior', x.carry, x.carry < 0 ? 'dn' : 'up')}${x.paid ? '' : line('Queda debiendo', x.next, 'dn')}
      <span>En dólares</span><span>${U(x.t)}</span><span>Horas de trabajo</span><span>${H(x.t, x.m)}</span></div>${status(x) === dash ? '' : `<p>${status(x)}</p>`}</details>`,
    )
    .join('');
  const total = (f) => rows.reduce((a, x) => a + f(x), 0);
  const t = total((x) => x.t);
  $('#stmt').innerHTML = `<thead><tr><th>Transferencia</th><th>Ajuste IPC</th><th>Mensualidad</th><th>Premio módulos</th><th>Premios mes anterior</th><th>Costos mes anterior</th><th>Deuda o diferencia</th><th>Recibe</th><th>En dólares</th><th>Horas de trabajo</th><th>Estado</th></tr></thead><tbody>${rows
    .map(
      (x) => `<tr${x.m === ni ? ' style="font-weight:600"' : ''}><td>${x.m === ni ? '▶ ' : ''}${day(x.m)}</td>
    <td>${!x.m ? '<span class="mut">inicial</span>' : x.ipc === null ? `<span class="mut">pendiente (${ipcName(x.m)})</span>` : `${pc(x.ipc)} <span class="mut">(${ipcName(x.m)})</span>`}</td>
    <td>${fmt(x.b)}</td><td class="up">${x.mb ? sg(x.mb) : dash}</td><td class="up">${x.p ? sg(x.p) : dash}</td><td class="dn">${x.c ? sg(-x.c) : dash}</td>
    <td class="${x.carry < 0 ? 'dn' : 'up'}">${x.carry ? sg(x.carry) : dash}</td>
    <td>${fmt(x.t)}${x.next < 0 && !x.paid ? ` <span class="dn">(debe ${fmt(-x.next)})</span>` : ''}</td><td>${U(x.t)}</td><td>${H(x.t, x.m)} <span class="mut" style="font-size:13px">a ${fmt(hourAt(cfg, x.m))}/h</span></td><td>${status(x)}</td></tr>`,
    )
    .join('')}</tbody><tfoot><tr><td><b>Total ${YEAR}</b></td><td></td><td>${fmt(total((x) => x.b))}</td><td class="up">${sg(total((x) => x.mb))}</td><td></td><td></td><td></td><td><b>${fmt(t)}</b></td><td><b>${U(t)}</b></td><td><b>${Hsum(rows)}</b></td><td></td></tr></tfoot>`;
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
      return `<div class="mv" style="--k:${color(k)}"><span class="dot"></span><div><b>${esc(e.name)}</b>${e.qty > 1 ? ` × ${e.qty}` : ''}<small>${isParent() ? `${esc(k.name)} · ` : ''}${d} de ${MONTHS[m - 1]}${e.note ? ` · ${esc(e.note)}` : ''}</small></div><span class="amt ${v >= 0 ? 'up' : 'dn'}">${sg(v)}<small>${U(Math.abs(v))} · ${H(v)}</small></span>${isParent() ? `<button type="button" data-del="${e.id}">Borrar</button>` : ''}</div>`;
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
  sel.innerHTML = `<optgroup label="Premios">${group('premio')}</optgroup><optgroup label="Costos">${group('costo')}</optgroup>`;
  if (cfg.rules.some((r) => r.id === cur)) sel.value = cur;
  $('#chips').innerHTML = cfg.rules.map((r) => `<button type="button" data-chip="${esc(r.id)}" class="${r.type === 'premio' ? 'up' : 'dn'}">${r.type === 'premio' ? '+' : '−'} ${esc(r.name)}</button>`).join('');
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
  $('#prev').innerHTML = `<span class="${v >= 0 ? 'up' : 'dn'}">${sg(v)}</span>${UU(Math.abs(v))}<div class="mut" style="font:400 15px Inter,sans-serif">${v >= 0 ? 'Equivale a' : 'Cuesta'} ${H(v)} de trabajo de la familia${date ? ` · se aplica el ${dayAfter(+date.slice(5, 7) - 1)}` : ''}</div>`;
}

// ---------- Reglas ----------
const editingIn = (sel) => document.activeElement?.closest?.(sel);

function renderKidRules() {
  const rows = (list) => list.map(([a, b, cls = '']) => `<div class="rl"><span>${a}</span><b class="${cls}">${b}</b></div>`).join('');
  const rule = (type, sign, cls) => rows(cfg.rules.filter((r) => r.type === type).map((r) => [`${esc(r.name)} <span class="mut">${UNITS[r.unit]}</span>`, `${sign}${fmt(r.amount)}`, cls]));
  $('#kidrulebox').innerHTML = `<div class="rlbox"><h3>Suma</h3>${rule('premio', '+', 'up') || '<p class="mut">Nada por ahora.</p>'}</div>
    <div class="rlbox"><h3>Resta</h3>${rule('costo', '−', 'dn') || '<p class="mut">Nada por ahora.</p>'}</div>
    <div class="rlbox"><h3>Aprobar módulos</h3><p class="mut">Con ${cfg.passPct}% o más, sumás todos los meses:</p>${rows(MODULES.map((m) => [m.title, `+${fmt(modulePrize(cfg, m.id))}`, 'up']))}</div>
    <div class="rlbox"><h3>La mensualidad</h3>${rows([['Base', fmt(cfg.base)], ['Llega el día', cfg.day], ['Una hora de trabajo vale', fmt(hourNow())], ['Dólar de referencia', fmt(cfg.usd)]])}<p class="mut">Cada mes se ajusta por la inflación (IPC), para que alcance para lo mismo aunque suban los precios.</p></div>`;
}

function renderConfig() {
  $('#kidrulebox').hidden = isParent();
  if (!isParent()) return renderKidRules();
  for (const i of $$('[data-cfg]')) {
    if (document.activeElement !== i) i.value = cfg[i.dataset.cfg] ?? '';
  }
  if (!editingIn('#rules')) {
    $('#rules').innerHTML = cfg.rules
      .map(
        (r) => `<tr data-r="${esc(r.id)}"><td><input aria-label="Nombre" data-f="name" maxlength="80" value="${esc(r.name)}"></td>
      <td><select aria-label="Tipo" data-f="type"><option value="premio"${r.type === 'premio' ? ' selected' : ''}>Premio</option><option value="costo"${r.type === 'costo' ? ' selected' : ''}>Costo</option></select></td>
      <td><input aria-label="Monto" data-f="amount" type="number" min="0" step="500" value="${r.amount}" style="width:120px"></td>
      <td><select aria-label="Se cuenta" data-f="unit">${Object.entries(UNITS).map(([k, v]) => `<option value="${k}"${r.unit === k ? ' selected' : ''}>${v}</option>`).join('')}</select></td>
      <td><button type="button" data-rdel="${esc(r.id)}">Quitar</button></td></tr>`,
      )
      .join('');
  }
  if (!editingIn('#modcfg')) {
    $('#modcfg').innerHTML =
      `<label>Nota para aprobar (%)<input data-cfg="passPct" type="number" min="1" max="100" step="5" value="${cfg.passPct}"></label>` +
      MODULES.map((m) => `<label>${m.level.split(' · ')[0]}: ${m.title}<input data-mp="${m.id}" type="number" min="0" step="500" value="${modulePrize(cfg, m.id)}"></label>`).join('');
  }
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
function renderLearn() {
  const kid = picked('lk');
  const k = kidById(kid);
  if (curMod === null || curMod.kid !== kid) {
    const i = MODULE_IDS.findIndex((id, j) => unlocked(kid, j) && !passedAttempt(kid, id));
    curMod = { kid, i: Math.max(0, i) };
  }
  $('#passtxt').textContent = `${cfg.passPct}%`;
  $('#prog').innerHTML = S.kids
    .map((x) => {
      const ok = S.attempts.filter((a) => a.kid === x.id && a.status === 'approved');
      return `<div class="pg" style="--k:${color(x)}"><span>${esc(x.name)}</span><i><b style="width:${(ok.length / MODULES.length) * 100}%"></b></i><span>${ok.length} de ${MODULES.length} · <b class="up">+${fmt(ok.reduce((a, b) => a + b.prize, 0))}</b>/mes</span></div>`;
    })
    .join('');
  $('#mods').innerHTML = MODULES.map((m, i) => {
    const p = passedAttempt(kid, m.id);
    const last = attemptsOf(kid, m.id).at(-1);
    const st = p ? (p.status === 'approved' ? 'ok' : 'wait') : unlocked(kid, i) ? 'open' : 'lock';
    const text = { ok: `✓ Aprobado con ${p?.pct}%`, wait: `${p?.pct}%, falta el OK de un padre`, open: last ? `Último intento: ${last.pct}%` : 'Disponible', lock: '🔒 Aprobá el nivel anterior' }[st];
    return `<button type="button" data-mod="${i}" class="md ${st}${i === curMod.i ? ' cur' : ''}" aria-pressed="${i === curMod.i}"><span class="lv">${m.level}</span><b>${m.title}</b><span class="pz">+${fmt(p?.prize ?? modulePrize(cfg, m.id))} por mes</span><span class="stt">${text}</span></button>`;
  }).join('');
  const m = MODULES[curMod.i];
  $('#mdetail').innerHTML = `<div class="mhd"><div><span class="mut">${m.level}</span><h3>${m.title}</h3></div></div>
    <div class="cards">${m.cards.map((id) => LESSONS[id]).map((c) => `<article class="cc"><h4>${c.title}</h4><p>${c.text}</p><p class="ex">${c.example}</p></article>`).join('')}</div>${examHtml(k, m)}`;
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
        : `<div class="res no" role="status"><b>Sacaste ${r.pct}%.</b> Necesitás ${cfg.passPct}% para aprobar. Repasá las lecciones y volvé a probar mañana.</div>`,
    );
  }
  if (p) return box(`<p>${p.status === 'approved' ? `Aprobado con ${p.pct}%. Suma <b class="up">+${fmt(p.prize)} por mes</b> desde la transferencia del ${startIndex(p.date) < 12 ? day(startIndex(p.date)) : dayAfter(11)}.` : `Aprobado con ${p.pct}%. Falta que un padre confirme el premio.`}</p>`);
  if (!unlocked(k.id, curMod.i)) return `<div class="lockmsg">🔒 Este examen se habilita al aprobar el ${MODULES[curMod.i - 1].level.split(' · ')[0]}. Las lecciones ya se pueden leer.</div>`;
  if (today) return box(`<p>${today.status === 'rejected' ? 'Tus padres pidieron que lo rindas de nuevo.' : `Hoy sacaste ${today.pct}%.`} Repasá las lecciones y volvé a probar mañana.</p>`);
  if (isParent()) return box(`<p>${esc(k.name)} lo rinde entrando con su propio usuario.</p>`);
  if (exam?.module !== m.id) return box(`<p>Son ${m.cards.length} preguntas y para aprobar necesitás ${cfg.passPct}%. Tenés <b>un intento por día</b>, así que leé bien las lecciones antes de empezar.</p><button type="button" class="pri" id="exstart">Empezar examen</button>`);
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
}

// ---------- Tareas y estrellas ----------
const DAY_NAMES = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const plural = (n) => `${n} ${n === 1 ? 'estrella' : 'estrellas'}`;

function renderStars() {
  const { tasks } = S.stars;
  // Sin tareas ni meta, los hijos no ven la sección: los adultos deciden si usarla.
  const show = S.kids.length > 0 && (isParent() || tasks.length > 0 || !!S.stars.goal);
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
  const species = S.stars.pets.find((p) => p.kid === kid.id)?.species;
  const box = $('#petbox');
  box.style.setProperty('--k', color(kid));
  if (!isParent() && (!species || choosingPet)) {
    box.innerHTML = `<h3>Elegí tu mascota</h3><div class="species">${SPECIES.map((s) => `<button type="button" data-pet="${s}" aria-pressed="${s === species}">${petSvg(s, 1, 64)}<span>${petName(s)}</span></button>`).join('')}</div>`;
    return;
  }
  const total = S.stars.totals.find((t) => t.kid === kid.id)?.stars ?? 0;
  const st = stage(total);
  const week = Array.from({ length: 7 }, (_, i) => {
    const date = new Date(Date.parse(S.today) - (6 - i) * 864e5).toISOString().slice(0, 10);
    return { date, stars: S.stars.week.find((w) => w.kid === kid.id && w.date === date)?.stars ?? 0 };
  });
  const top = Math.max(1, ...week.map((w) => w.stars));
  box.innerHTML = `<div class="pet"><div class="sprite">${species ? petSvg(species, st.i, 128) : '<span class="nopet">🥚</span>'}</div>
    <div><h3>${esc(kid.name)}</h3><div class="big">⭐ ${total.toLocaleString('es-AR')}</div><div class="bubble">${species ? petTalk(all, done) : `${esc(kid.name)} todavía no eligió mascota. La elige al entrar con su usuario.`}</div></div></div>
    <div class="track"><b style="width:${st.pct}%"></b></div>
    <div class="mut small-t">Etapa: ${st.name}${st.missing ? ` · ${st.missing === 1 ? 'falta' : 'faltan'} ${plural(st.missing)} para la próxima` : ' · llegó al máximo'}</div>
    <div class="week" role="img" aria-label="Estrellas de los últimos 7 días: ${week.map((w) => w.stars).join(', ')}">${week.map((w) => `<div><b style="height:${(w.stars / top) * 44}px"></b><span>${w.stars}</span><small>${DAY_NAMES[new Date(w.date).getUTCDay()]}</small></div>`).join('')}</div>
    ${!isParent() ? '<button type="button" class="small" id="petchange">Cambiar de mascota</button>' : ''}`;
}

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
    box.innerHTML = `<div class="empty">${S.stars.tasks.length ? 'Hoy no hay tareas para esta persona.' : isParent() ? 'Todavía no hay tareas. Podés empezar con una lista sugerida y después cambiarla. <p><button type="button" class="pri" id="suggest">Cargar lista sugerida</button></p>' : 'Todavía no hay tareas.'}</div>`;
    return;
  }
  box.innerHTML = Object.entries(MOMENTS)
    .map(([id, label]) => {
      const list = mine.filter((t) => t.moment === id);
      if (!list.length) return '';
      const n = list.filter((t) => done.has(t.id)).length;
      return `<div class="moment"><h3>${label} <span class="count${n === list.length ? ' full' : ''}">${n}/${list.length}</span></h3>
        ${id === 'equipo' ? '<div class="team"><span>Diez minutos entre todos y queda listo.</span><button type="button" class="small" id="teamgo"></button></div>' : ''}
        <div class="tasks">${list.map((t) => `<button type="button" class="task${done.has(t.id) ? ' ok' : ''}" data-task="${t.id}" aria-pressed="${done.has(t.id)}"><span class="ic">${t.icon}</span><span>${esc(t.name)}</span><small>${'⭐'.repeat(t.stars)}</small></button>`).join('')}</div></div>`;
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
  $('#sres').innerHTML = `<div class="lab" style="margin:0">Después de ${n === 1 ? '1 mes' : `${n} meses`} tendrías</div><div class="big">${fmt(s)}</div><div class="usd" style="font-size:18px">${U(s)} al dólar de referencia</div>
   <div class="brk"><span>Lo que pusiste vos</span><span>${fmt(put)}</span><span>Lo que ganó por intereses</span><span class="up">${sg(s - put)}</span></div>
   <div class="sb" role="img" aria-label="Crecimiento del ahorro mes a mes">${points.map((p, i) => `<div title="Mes ${i + 1}: ${fmt(p.s)}"><span class="g" style="height:${((p.s - p.put) / top) * 100}%"></span><span class="a" style="height:${(p.put / top) * 100}%"></span></div>`).join('')}</div>
   <div class="leg"><span><i style="background:var(--co);opacity:.4"></i>Lo que pusiste</span><span><i style="background:var(--up)"></i>Intereses</span></div>
   <div class="lesson">En una alcancía tendrías ${fmt(put)}, pero como los precios subieron, esos pesos compran lo que antes compraban ${fmt(boxReal)}. Invertido, tus ${fmt(s)} compran lo que antes compraban ${fmt(invReal)}.<br>${verdict}</div>`;
}

// ---------- Familia ----------
function renderPeople() {
  if (!isParent()) return;
  $('#people').innerHTML = S.people
    .map((u) => `<div class="rowbox"><span><b>${esc(u.name)}</b> <span class="mut">· ${u.role === 'kid' ? 'entra con PIN' : 'adulto'} · usuario ${esc(u.username)}</span></span><button type="button" class="small" data-uedit="${u.id}">Cambiar</button></div>`)
    .join('');
  renderInvite();
  renderUserForm();
}

const familyUrl = () => `${location.origin}/#familia=${S.familyLink}`;

function renderFamilyLink() {
  if (!isParent()) return;
  $('#famlink').innerHTML = `<h3>Link de los chicos</h3>${
    S.familyLink
      ? `<p>Lo abren en su celular, tocan su nombre y ponen su PIN. Sirve siempre y es el mismo para todos.</p><input id="famurl" readonly aria-label="Link de los chicos" value="${esc(familyUrl())}">
         <div class="acts"><button type="button" class="pri" data-copy="famurl">Copiar</button>${navigator.share ? '<button type="button" data-share="famurl">Compartir</button>' : ''}<button type="button" id="famnew">Cambiar link</button><button type="button" id="famdel">Desactivar</button></div>
         <p class="mut small-t">Quien tenga el link ve los nombres de los chicos, pero sin el PIN no entra. Si se filtró, tocá Cambiar link: el anterior deja de servir.</p>`
      : `<p>Un solo link para todos: cada chico toca su nombre, pone su PIN y listo, sin escribir usuario.</p>${S.kids.length ? '' : '<p class="mut small-t">Agregá primero a los chicos, así aparecen al abrirlo.</p>'}<div class="acts"><button type="button" class="pri" id="famnew">Crear link de los chicos</button></div>`
  }`;
}

function renderInvite() {
  if (!S.invite) inviteLink = '';
  const until = S.invite && new Date(S.invite).toLocaleDateString('es-AR', { day: 'numeric', month: 'long' });
  $('#invite').innerHTML = `<h3>Invitar a otro adulto</h3>${
    inviteLink
      ? `<p>Mandale este link. Al abrirlo elige su usuario y su clave.</p><input id="invlink" readonly aria-label="Link de invitación" value="${esc(inviteLink)}">
         <div class="acts"><button type="button" class="pri" data-copy="invlink">Copiar</button>${navigator.share ? '<button type="button" data-share="invlink">Compartir</button>' : ''}<button type="button" id="invdel">Cancelar invitación</button></div>
         <p class="mut small-t">Sirve una sola vez y hasta el ${until}. Mandáselo solo a esa persona: va a tener los mismos permisos que vos.</p>`
      : S.invite
        ? `<p>Hay una invitación sin usar, que vence el ${until}. Por seguridad, el link no se vuelve a mostrar.</p><div class="acts"><button type="button" class="pri" id="invnew">Crear otra</button><button type="button" id="invdel">Cancelar invitación</button></div>`
        : '<p>Creá un link y mandáselo. Quien lo abre elige su propio usuario y clave.</p><div class="acts"><button type="button" class="pri" id="invnew">Crear link de invitación</button></div>'
  }`;
}

function renderUserForm() {
  const role = editing?.role ?? picked('role');
  $('#userft').textContent = editing ? `Cambiar a ${editing.name}` : 'Agregar a alguien';
  $('#roleseg').hidden = $('#uuserl').hidden = !!editing;
  $('#uuser').required = $('#usec').required = !editing;
  $('#usecl').textContent = (role === 'kid' ? 'PIN de 6 números' : 'Clave de 4 caracteres o más') + (editing ? ' (vacío = no cambia)' : '');
  $('#usec').inputMode = role === 'kid' ? 'numeric' : 'text';
  $('#usec').maxLength = role === 'kid' ? 6 : 200;
  $('#usersave').textContent = editing ? 'Guardar' : 'Agregar';
  $('#usercancel').hidden = !editing;
}

function resetUserForm() {
  editing = null;
  $('#userf').reset();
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
  const label = btn.textContent;
  btn.dataset.sure = '1';
  btn.textContent = '¿Seguro?';
  setTimeout(() => {
    delete btn.dataset.sure;
    btn.textContent = label;
  }, 3000);
  return false;
}

document.addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const d = b.dataset;
  if (b.id === 'retry') return showGate();
  if (b.id === 'tologin') return showLogin();
  if (b.id === 'tokids') return showKids();
  if (d.who) return showPin(gateKids[d.who]);
  if (b.id === 'stay') {
    dropHash();
    return enter();
  }
  if (b.id === 'switch') {
    b.disabled = true;
    try {
      await api('POST', 'logout');
    } catch (err) {
      b.disabled = false;
      return toast(err.message, true);
    }
    return showGate();
  }
  if (b.id === 'logout') {
    await api('POST', 'logout').catch(() => {});
    dropHash();
    return showGate();
  }
  if (d.chip) {
    $('#rule').value = d.chip;
    $('#qty').value = 1;
    renderPreview();
    return $('#qty').focus();
  }
  if (d.del) return sure(b) && act(() => api('DELETE', `events/${d.del}`), 'Movimiento borrado');
  if (d.pay) return act(() => api('POST', 'payments', { kid: d.kid, month: +d.pay, amount: +d.amount }), 'Transferencia marcada como hecha');
  if (d.unpay) return sure(b) && act(() => api('DELETE', 'payments', { kid: d.kid, month: +d.unpay }), 'La transferencia volvió a quedar pendiente');
  if (d.decide) return act(() => api('POST', `attempts/${d.id}`, { decision: d.decide }), d.decide === 'approved' ? 'Premio confirmado' : 'Va a tener que rendirlo de nuevo');
  if (d.rdel) {
    if (!sure(b)) return;
    cfg.rules = cfg.rules.filter((r) => r.id !== d.rdel);
    b.blur();
    return saveConfig();
  }
  if (b.id === 'addr') {
    cfg.rules.push({ id: `r${Date.now().toString(36)}`, name: 'Nueva regla', type: 'premio', amount: 1000, unit: 'vez' });
    saveConfig();
    return $('#rules tr:last-child input').select();
  }
  if (d.mod) {
    curMod = { kid: picked('lk'), i: +d.mod };
    examResult = null;
    renderLearn();
    return $('#mdetail').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  if (b.id === 'exstart') return startExam();
  if (b.id === 'exsend') return sendExam();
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
    if (!undo) $('.sprite')?.classList.add('hop');
    return $(`[data-task="${d.task}"]`)?.focus({ preventScroll: true });
  }
  if (d.pet) {
    choosingPet = false;
    lastRaw = '';
    return act(() => api('PUT', 'pet', { species: d.pet }));
  }
  if (b.id === 'petchange') {
    choosingPet = true;
    return renderStars();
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
  if (b.id === 'invnew') return act(async () => (inviteLink = `${location.origin}/#invitacion=${(await api('POST', 'invites')).token}`));
  if (b.id === 'invdel') return sure(b) && act(() => api('DELETE', 'invites'), 'Invitación cancelada');
  if (b.id === 'famnew') return (!S.familyLink || sure(b)) && act(() => api('POST', 'family/link'), 'Link listo para compartir');
  if (b.id === 'famdel') return sure(b) && act(() => api('DELETE', 'family/link'), 'Link desactivado');
  if (d.copy) {
    const input = $(`#${d.copy}`);
    input.select();
    // Los navegadores viejos no tienen portapapeles moderno: queda seleccionado para copiarlo a mano.
    return Promise.resolve(navigator.clipboard?.writeText(input.value) ?? Promise.reject()).then(() => toast('Link copiado'), () => toast('No se pudo copiar. Mantené apretado el link para copiarlo.', true));
  }
  if (d.share) return navigator.share({ title: 'Jugando a las finanzas', url: $(`#${d.share}`).value }).catch(() => {});
  if (d.uedit) {
    editing = S.people.find((u) => u.id === d.uedit);
    $('#uname').value = editing.name;
    $('#usec').value = '';
    renderUserForm();
    return $('#uname').focus();
  }
  if (b.id === 'usercancel') resetUserForm();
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
    if (t.value === '') return (t.value = cfg[d.cfg]);
    cfg[d.cfg] = t.type === 'number' ? +t.value : t.value;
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

$('#taskf').addEventListener('submit', async (e) => {
  e.preventDefault();
  const days = $$('#tdays input:checked').reduce((a, x) => a + +x.value, 0);
  if (!days) return toast('Elegí al menos un día.', true);
  const task = { icon: $('#ticon').value, name: $('#tname').value, moment: $('#tmoment').value, stars: +$('#tstars').value, kid: $('#tkid').value || null, days };
  const ok = editingTask ? await act(() => api('PUT', `tasks/${editingTask}`, task), 'Tarea guardada') : await act(() => api('POST', 'tasks', { tasks: [task] }), 'Tarea agregada');
  if (ok) fillTaskForm(null);
});

$('#goalf').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (await act(() => api('POST', 'goals', { name: $('#gname').value, stars: +$('#gstars').value }), '¡Meta en marcha!')) $('#gname').value = '';
});

// Para un chico se propone el usuario a partir del nombre: con el link de la familia ni lo va a usar.
$('#uname').addEventListener('input', () => {
  const user = $('#uuser');
  if (editing || (user.value && user.value !== user.dataset.auto)) return;
  const plain = $('#uname').value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 30);
  user.value = user.dataset.auto = picked('role') === 'kid' && plain.length > 2 ? plain : '';
});

$('#userf').addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = $('#uname').value;
  const secret = $('#usec').value;
  const ok = editing
    ? await act(() => api('PUT', `users/${editing.id}`, { name, secret }), 'Datos actualizados')
    : await act(() => api('POST', 'users', { role: picked('role'), name, username: $('#uuser').value, secret }), `${name} ya puede entrar`);
  if (ok) resetUserForm();
});

window.addEventListener('hashchange', () => (inviteToken() || familyToken() ? showGate() : openSection()));

const poll = () => S && !document.hidden && refresh();
setInterval(poll, POLL_MS);
document.addEventListener('visibilitychange', poll);

$('#fm').innerHTML = `<option value="">Todo el año</option>${MONTHS.map((m, i) => `<option value="${i}">${cap(m)}</option>`).join('')}`;
$('#ticon').innerHTML = ICONS.map((i) => `<option>${i}</option>`).join('');
$('#tmoment').innerHTML = Object.entries(MOMENTS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
$('#tdays').insertAdjacentHTML('beforeend', [1, 2, 3, 4, 5, 6, 0].map((i) => `<label><input type="checkbox" value="${1 << i}" checked><span>${DAY_NAMES[i]}</span></label>`).join(''));
showGate();
