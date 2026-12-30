// Lección a pantalla completa: explicación, un ejercicio por vez con respuesta al instante, y cierre.
// Lo que sale mal vuelve al final hasta que sale bien; cuenta la primera respuesta.
import { $, $$, esc } from './dom.js';
import { answerText, isRight } from './practice.js';
import { LESSONS } from './lessons.js';

const box = $('#lesson');
let now = null; // { exercises, intro, pet, onAnswer, onEnd, queue, done, first, pick, checked }
let back = null; // a dónde vuelve el foco al cerrar

export const lessonOpen = () => !box.hidden;

/** Muestra algo a pantalla completa. El botón Atrás del celular lo cierra en vez de salir de la app. */
export function showFull(html, label) {
  if (box.hidden) {
    back = document.activeElement;
    history.pushState({ full: true }, '');
  }
  box.hidden = false;
  $('#app').inert = true;
  document.body.classList.add('locked');
  box.setAttribute('aria-label', label);
  box.innerHTML = html;
  box.scrollTop = 0;
}

let onClose = null;
export const whenClosed = (fn) => (onClose = fn);

/** Cierra sin tocar el historial: para cuando ya se volvió atrás o se cerró la sesión. */
export function hideFull() {
  if (box.hidden) return;
  box.hidden = true;
  box.innerHTML = '';
  $('#app').inert = false;
  document.body.classList.remove('locked');
  now = null;
  onClose?.();
  if (back?.isConnected) back.focus({ preventScroll: true });
}

export const closeFull = () => (history.state?.full ? history.back() : hideFull());
addEventListener('popstate', hideFull);

export function startLesson({ title, exercises, intro, pet, onAnswer, onEnd }) {
  now = { title, exercises, intro, pet, onAnswer, onEnd, queue: [...exercises], total: exercises.length, done: 0, first: 0, seen: new Set() };
  if (intro) return paintIntro();
  next();
}

const top = () => `<div class="ltop"><button type="button" class="lx" data-full="close" aria-label="Salir de la lección">✕</button>
  <div class="lbar" role="progressbar" aria-label="Avance" aria-valuemin="0" aria-valuemax="${now.total}" aria-valuenow="${now.done}"><b style="width:${(now.done / now.total) * 100}%"></b></div></div>`;

function paintIntro() {
  const { title, text, example } = now.intro;
  showFull(
    `${top()}<div class="lmain"><h2>${esc(title)}</h2><p class="ltext">${esc(text)}</p><div class="lsay"><span class="sprite">${now.pet}</span><p class="bubble">${esc(example)}</p></div></div>
     <div class="lfoot"><button type="button" class="pri" data-full="next">Practicar</button></div>`,
    now.title,
  );
  box.querySelector('.pri').focus({ preventScroll: true });
}

function next() {
  const ex = now.queue[0];
  if (!ex) return finish();
  now.pick = null;
  now.checked = false;
  now.shown ??= new Map();
  if (ex.options && !now.shown.has(ex.id)) now.shown.set(ex.id, ex.fixed ? ex.options : [...ex.options].sort(() => Math.random() - 0.5));
  const again = now.seen.has(ex.id);
  const { text, example } = LESSONS[ex.concept];
  const body = ex.options
    ? `<div class="lopts" role="group" aria-labelledby="lq">${now.shown.get(ex.id).map((o) => `<button type="button" data-pick="${esc(o)}" aria-pressed="false">${esc(o)}</button>`).join('')}</div>`
    : `<label class="lnum"><span class="sr">Tu respuesta</span>${ex.unit === '$' || ex.unit === 'US$' ? `<span>${ex.unit}</span>` : ''}<input id="lnum" inputmode="numeric" autocomplete="off" maxlength="12" enterkeyhint="done">${ex.unit === '$' || ex.unit === 'US$' ? '' : `<span>${ex.unit}</span>`}</label>`;
  showFull(
    `${top()}<form class="lform"><div class="lmain">${again ? `<p class="lagain">Otra vuelta a esta</p><details class="more"><summary>Repasar la explicación</summary><p>${esc(text)}</p><p>${esc(example)}</p></details>` : ''}<h2 id="lq" tabindex="-1">${esc(ex.q)}</h2>${body}</div>
     <div class="lfoot" id="lfoot"><div id="lres" role="status"></div><button type="submit" class="pri" disabled>Comprobar</button></div></form>`,
    now.title,
  );
  (box.querySelector('#lnum') ?? $('#lq')).focus({ preventScroll: true });
}

function check() {
  const ex = now.queue.shift();
  const ok = isRight(ex, now.pick);
  now.checked = true;
  if (!now.seen.has(ex.id)) {
    now.seen.add(ex.id);
    if (ok) now.first++;
    now.onAnswer?.(ex, now.pick);
  }
  if (ok) now.done++;
  else now.queue.push(ex);
  for (const b of $$('#lesson [data-pick]')) {
    b.disabled = true;
    if (b.dataset.pick === ex.right) b.classList.add('right');
    else if (b.dataset.pick === now.pick) b.classList.add('wrong');
  }
  const input = $('#lnum');
  if (input) input.readOnly = true;
  box.querySelector('.lbar b').style.width = `${(now.done / now.total) * 100}%`;
  $('#lfoot').className = `lfoot ${ok ? 'ok' : 'no'}`;
  $('#lres').innerHTML = `<b>${ok ? ['¡Bien!', '¡Eso!', '¡Exacto!'][now.done % 3] : ex.fixed ? `Es ${ex.right.toLowerCase()}` : `Era: ${esc(answerText(ex, ex.right))}`}</b><p>${esc(ex.why)}</p>`;
  const go = box.querySelector('[type=submit]');
  go.textContent = 'Seguir';
  go.focus({ preventScroll: true });
  $('#lfoot').scrollIntoView({ block: 'end' });
}

async function finish() {
  const { first, total, pet, onEnd, title } = now;
  const all = first === total;
  showFull(
    `<div class="lend"><span class="sprite hop">${pet}</span><h2>${all ? '¡Todo bien a la primera!' : '¡Lección terminada!'}</h2>
     <p>${all ? `Acertaste las ${total}.` : `Acertaste ${first} de ${total} a la primera. Las otras las sacaste después de repasarlas.`}</p><div class="lwon" id="lwon" role="status"></div></div>
     <div class="lfoot"><button type="button" class="pri" data-full="close">Listo</button></div>`,
    title,
  );
  box.querySelector('.pri').focus({ preventScroll: true });
  const won = await onEnd?.();
  if (won && $('#lwon')) $('#lwon').innerHTML = won.map((w) => `<span>${esc(w)}</span>`).join('');
}

box.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.full === 'close') return closeFull();
  if (b.dataset.full === 'next') return next();
  if (b.dataset.pick !== undefined && !now.checked) {
    now.pick = b.dataset.pick;
    for (const x of $$('#lesson [data-pick]')) x.setAttribute('aria-pressed', x === b);
    box.querySelector('[type=submit]').disabled = false;
  }
});
box.addEventListener('input', (e) => {
  if (e.target.id !== 'lnum') return;
  const digits = e.target.value.replace(/\D/g, '');
  e.target.value = digits && Number(digits).toLocaleString('es-AR');
  now.pick = digits;
  box.querySelector('[type=submit]').disabled = !digits;
});
box.addEventListener('submit', (e) => {
  e.preventDefault();
  if (now?.checked) next();
  else if (now?.pick) check();
});
box.addEventListener('keydown', (e) => e.key === 'Escape' && closeFull());
