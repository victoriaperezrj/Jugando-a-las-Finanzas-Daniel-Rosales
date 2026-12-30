// Primeros pasos de una familia nueva: quiénes son, qué reciben por mes, premios y costos, y las claves para pasarles.
import { $, $$, esc } from './dom.js';
import { MODULE_IDS, modulePrize, startConfig } from './calc.js';
import { cleanCode, suggestCode } from './code.js';
import { SUGGESTED } from './stars.js';

const STEPS = 3;
const THINGS = { 'minutos de pantalla': 600, puntos: 100, figuritas: 20 };
const UNITS = { vez: 'por vez', materia: 'por materia', mes: 'por mes' };

let ctx; // lo que presta app.js: state(), api, act, toast, copy, done
let step = 0;
let cfg;
let role = 'kid';
const codes = new Map(); // claves recién puestas: el servidor no las vuelve a mostrar

/** El mensaje para pasarle a cada persona. El link es el mismo para todos. */
export const inviteText = (user, code) => `Entrá en ${location.origin}\n${user ? `Usuario de la familia: ${user}\n` : ''}Tu clave: ${code}`;

export function openStart(tools) {
  ctx = tools;
  step = 0;
  role = 'kid';
  codes.clear();
  cfg = JSON.parse(JSON.stringify(ctx.state().config));
  $('#start').hidden = false;
  paint();
}

export function closeStart() {
  $('#start').hidden = true;
  $('#start').innerHTML = '';
}

const number = (n) => Math.round(n).toLocaleString('es-AR');
const amount = (n) => (cfg.kind === 'otra' ? `${number(n)} ${esc(cfg.thing)}` : `$${number(n)}`);
const seg = (name, value, list) => `<div class="seg" role="radiogroup" style="--k:var(--link)">${list.map(([v, t]) => `<label><input type="radio" name="${name}" value="${v}"${v === value ? ' checked' : ''}><span>${t}</span></label>`).join('')}</div>`;

const screens = [
  () => {
    const { people, me } = ctx.state();
    const others = people.filter((p) => p.id !== me.id);
    const kids = others.some((p) => p.role === 'kid');
    return [
      '¿Quiénes son en tu familia?',
      `<p>Agregá a tus hijos y, si querés, a otro adulto. Cada persona entra con su propia clave.</p>
       ${others.length ? `<ul class="who">${others.map((p) => `<li><span><b>${esc(p.name)}</b> <span class="mut">${p.role === 'kid' ? 'hijo o hija' : 'adulto'}</span><br><span class="mut small-t">${codes.has(p.id) ? `Clave: <b class="code">${esc(codes.get(p.id))}</b>` : p.code ? 'Ya tiene su clave' : 'Sin clave todavía'}</span></span><button type="button" class="small" data-sdel="${p.id}">Quitar</button></li>`).join('')}</ul>` : ''}
       <div class="card">${seg('srole', role, [['kid', 'Hijo o hija'], ['parent', 'Adulto']])}
       <label>Nombre<input id="sname" maxlength="40" autocomplete="off" enterkeyhint="next"></label>
       <label>Clave o PIN que va a usar<input id="scode" class="pin" autocapitalize="none" autocorrect="off" spellcheck="false" autocomplete="off" enterkeyhint="done"></label>
       <div class="hintrow"><p class="mut small-t">Números o letras, desde 4. No se puede repetir en la familia.</p><button type="button" class="small" data-s="suggest">Sugerir</button></div>
       ${role === 'parent' ? '<label class="check"><input type="checkbox" id="sadult"><span>Confirmo que es mayor de 18 años</span></label>' : ''}
       <button type="submit" class="${kids ? '' : 'pri'}">Agregar</button></div>`,
      `<button type="button" class="pri" data-s="next"${kids ? '' : ' disabled'}>${kids ? 'Seguir' : 'Primero agregá a un hijo'}</button>`,
    ];
  },
  () => {
    const other = cfg.kind === 'otra';
    return [
      '¿Qué reciben cada mes?',
      `<p>Es la base de cada hijo. Después sube o baja según los premios y multas de la casa.</p>
       ${seg('skind', cfg.kind === 'otra' ? 'otra' : 'plata', [['plata', 'Plata'], ['otra', 'Otra cosa']])}
       ${other ? `<label>¿Qué cosa?<input id="sthing" maxlength="24" autocomplete="off" value="${esc(cfg.thing)}" required></label><div class="chips">${Object.keys(THINGS).map((t) => `<button type="button" data-thing="${t}" aria-pressed="${t === cfg.thing}">${t[0].toUpperCase() + t.slice(1)}</button>`).join('')}</div>` : ''}
       <label>${other ? '¿Cuánto por mes?' : '¿Cuánta plata por mes?'}<input id="sbase" class="pin" type="number" min="1" max="1000000000" step="1" inputmode="numeric" value="${cfg.base}" required></label>
       <label>¿Qué día del mes la reciben?<input id="sday" type="number" min="1" max="28" step="1" inputmode="numeric" value="${cfg.day}" required></label>`,
      '<button type="button" data-s="back">Atrás</button><button type="submit" class="pri">Seguir</button>',
    ];
  },
  () => [
    'Premios y multas',
    `<p>Lo que suma y lo que resta en la mensualidad siguiente. Es una propuesta: cambiala como quieras, ahora o más adelante en Reglas.</p>
     ${cfg.rules.map((r, i) => `<div class="card srule" data-i="${i}"><label>Qué pasa<input data-sf="name" maxlength="80" value="${esc(r.name)}" required></label>
       <div class="trow"><label>Tipo<select data-sf="type"><option value="premio">Premio: suma</option><option value="costo"${r.type === 'costo' ? ' selected' : ''}>Multa: resta</option></select></label>
       <label>Cuánto<input data-sf="amount" type="number" min="0" max="1000000000" step="1" inputmode="numeric" value="${r.amount}" required></label>
       <label>Se cuenta<select data-sf="unit">${Object.entries(UNITS).map(([v, t]) => `<option value="${v}"${v === r.unit ? ' selected' : ''}>${t}</option>`).join('')}</select></label></div>
       <button type="button" class="small" data-srm="${i}">Quitar</button></div>`).join('')}
     <button type="button" data-s="rule">Agregar otro</button>
     <p class="card"><b>Aprender también suma.</b> Cada nivel aprobado agrega un premio todos los meses: ${amount(modulePrize(cfg, MODULE_IDS[0]))} el primero y ${amount(modulePrize(cfg, MODULE_IDS[4]))} el último.</p>`,
    '<button type="button" data-s="back">Atrás</button><button type="submit" class="pri">Terminar</button>',
  ],
  () => {
    const { people, me, family } = ctx.state();
    return [
      '¡Listo! Pasales su clave',
      `<p>Todos entran con el mismo link y el usuario de la familia. <b>La app no vuelve a mostrar las claves</b>, así que pasalas ahora.</p>
       <ul class="who">${people.filter((p) => p.id !== me.id).map((p) => `<li><span><b>${esc(p.name)}</b><br><span class="small-t">${codes.has(p.id) ? `Familia <b class="code">${esc(family.user)}</b>, clave <b class="code">${esc(codes.get(p.id))}</b>` : '<span class="mut">La clave ya la tiene. Si no se acuerda, cambiásela en Familia.</span>'}</span></span>${codes.has(p.id) ? `<button type="button" class="small" data-share="${p.id}">${navigator.share ? 'Compartir' : 'Copiar'}</button>` : ''}</li>`).join('')}</ul>
       <div class="card"><b>Ya quedó armado para cada hijo:</b><ul class="made"><li>5 niveles con 25 temas para aprender finanzas</li><li>Una lista de tareas de la casa, que podés cambiar</li><li>Una mascota que elige al entrar</li><li>La mensualidad, con sus premios y multas</li></ul></div>`,
      '<button type="button" class="pri" data-s="done">Entrar a la app</button>',
    ];
  },
];

function paint(focus) {
  const [title, body, foot] = screens[step]();
  $('#start').innerHTML = `<div class="shead"><div class="sbar" role="img" aria-label="${step < STEPS ? `Paso ${step + 1} de ${STEPS}` : 'Terminado'}">${Array.from({ length: STEPS }, (_, i) => `<i${i < step || step === STEPS ? ' class="on"' : i === step ? ' class="cur"' : ''}></i>`).join('')}</div><h1 tabindex="-1">${title}</h1></div>
    <form id="startf" autocomplete="off"><div class="sbody">${body}</div><div class="sfoot">${foot}</div></form>`;
  if (focus) return $(focus)?.focus({ preventScroll: true });
  scrollTo(0, 0);
  $('#start h1').focus({ preventScroll: true });
}

/** Pasa lo escrito a la configuración antes de volver a dibujar. */
function keep() {
  if (step === 1) {
    if ($('#sthing')) cfg.thing = $('#sthing').value.trim();
    if (+$('#sbase').value) cfg.base = Math.round(+$('#sbase').value);
    if (+$('#sday').value) cfg.day = Math.round(+$('#sday').value);
  }
  if (step === 2) for (const x of $$('#startf [data-sf]')) cfg.rules[x.closest('.srule').dataset.i][x.dataset.sf] = x.dataset.sf === 'amount' ? Math.round(+x.value) : x.value;
}

async function addPerson() {
  const name = $('#sname').value.trim();
  const code = $('#scode').value.trim();
  if (!name) return ctx.toast('Falta el nombre.', true), $('#sname').focus();
  if (!code) return ctx.toast('Falta la clave. Podés tocar “Sugerir”.', true), $('#scode').focus();
  if ($('#sadult') && !$('#sadult').checked) return ctx.toast('Confirmá que es mayor de 18 años.', true);
  const made = await ctx.act(() => ctx.api('POST', 'users', { role, name, code, adult: true }), `${name} ya está`);
  if (!made) return;
  codes.set(made.id, cleanCode(code));
  role = 'kid';
  paint();
}

let proposal = ''; // la base con la que se armó la propuesta de premios: si no cambia, lo editado se conserva
async function next() {
  if (step === 1) {
    keep();
    const key = JSON.stringify([cfg.kind, cfg.base]);
    if (key !== proposal) cfg = { ...cfg, ...startConfig(cfg) };
    proposal = key;
  }
  if (step === 2) {
    keep();
    if (!(await ctx.act(() => ctx.api('PUT', 'config', cfg)))) return;
    if (!ctx.state().stars.tasks.length && !(await ctx.act(() => ctx.api('POST', 'tasks', { tasks: SUGGESTED })))) return;
    if (!(await ctx.act(() => ctx.api('POST', 'started')))) return;
  }
  step++;
  paint();
}

$('#start').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (step === 0) return addPerson();
  const go = $('#startf .sfoot [type=submit]');
  if (go.disabled) return;
  go.disabled = true;
  await next();
  if (go.isConnected) go.disabled = false;
});

$('#start').addEventListener('change', (e) => {
  const { name, value } = e.target;
  if (name === 'srole') {
    const typed = ['#sname', '#scode'].map((x) => $(x).value);
    role = value;
    paint(`[name=srole][value=${value}]`);
    ['#sname', '#scode'].forEach((x, i) => ($(x).value = typed[i]));
  }
  if (name === 'skind') {
    cfg.kind = value;
    cfg.thing = value === 'otra' ? cfg.thing || Object.keys(THINGS)[0] : '';
    cfg.base = value === 'otra' ? (THINGS[cfg.thing] ?? 100) : 50000;
    paint(`[name=skind][value=${value}]`);
  }
});

$('#start').addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const d = b.dataset;
  if (d.s === 'suggest') return ($('#scode').value = suggestCode());
  if (d.s === 'next') {
    // Escribió a alguien y tocó Seguir sin agregarlo: se agrega y sigue.
    if ($('#sname').value.trim()) {
      const before = codes.size;
      await addPerson();
      if (codes.size === before) return;
    }
    return next();
  }
  if (d.s === 'back') {
    keep();
    step--;
    return paint();
  }
  if (d.s === 'rule') {
    keep();
    const last = cfg.rules[cfg.rules.length - 1];
    cfg.rules.push({ id: `r${Date.now().toString(36)}`, name: '', type: 'premio', amount: last?.amount ?? 0, unit: 'vez' });
    paint(`[data-i="${cfg.rules.length - 1}"] input`);
    return document.activeElement.scrollIntoView({ block: 'center' });
  }
  if (d.srm) {
    keep();
    cfg.rules.splice(+d.srm, 1);
    return paint('[data-s=rule]');
  }
  if (d.thing) {
    keep();
    cfg.thing = d.thing;
    cfg.base = THINGS[d.thing];
    return paint(`[data-thing="${d.thing}"]`);
  }
  if (d.sdel) {
    if (!ctx.sure(b)) return;
    if (await ctx.act(() => ctx.api('DELETE', `users/${d.sdel}`), 'Quitado')) codes.delete(d.sdel);
    return paint();
  }
  if (d.share) {
    const text = inviteText(ctx.state().family.user, codes.get(d.share));
    return navigator.share ? navigator.share({ text }).catch(() => {}) : ctx.copy(text, 'Mensaje copiado');
  }
  if (d.s === 'done') ctx.done();
});
