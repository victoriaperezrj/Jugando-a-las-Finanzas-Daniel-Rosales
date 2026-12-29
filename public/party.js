// Festejo de nivel completo: papelitos, la mascota bailando y un ritmo de cuarteto propio, compuesto acá.
import { $, esc } from './dom.js';
import { showFull, whenClosed } from './lesson.js';
import { songUrls } from './song.js';

let audio = null;
let output = null;

/** Los celulares solo dejan sonar si el audio se prepara durante un toque. */
export function primeAudio() {
  try {
    audio ??= new (window.AudioContext || window.webkitAudioContext)();
    audio.resume();
  } catch {}
}

const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);

function note(at, midi, length, type, volume) {
  const o = audio.createOscillator();
  const g = audio.createGain();
  o.type = type;
  o.frequency.value = hz(midi);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(volume, at + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, at + length);
  o.connect(g).connect(output);
  o.start(at);
  o.stop(at + length + 0.02);
}

// El "tunga-tunga": bajo en el tiempo, acorde en el contratiempo. Cada compás: [bajo, quinta, acorde, melodía de 4 corcheas].
const AM = [45, 52, [57, 60, 64]];
const DM = [50, 45, [57, 62, 65]];
const E7 = [52, 47, [56, 59, 62]];
const C = [48, 55, [55, 60, 64]];
const G = [43, 50, [55, 59, 62]];
const TUNE = [
  [AM, [76, 0, 76, 74]], [AM, [72, 74, 76, 0]], [DM, [77, 0, 77, 76]], [DM, [74, 76, 77, 0]],
  [G, [79, 0, 77, 76]], [C, [76, 74, 72, 0]], [E7, [71, 72, 74, 71]], [AM, [69, 0, 76, 0]],
  [DM, [77, 77, 76, 74]], [AM, [76, 76, 74, 72]], [E7, [71, 74, 76, 80]], [AM, [81, 0, 81, 0]],
];

function playTune() {
  if (!audio) return;
  stopTune();
  output = audio.createGain();
  output.gain.value = 0.5;
  output.connect(audio.destination);
  const half = 0.19; // una corchea
  let t = audio.currentTime + 0.08;
  for (const [[root, fifth, chord], melody] of TUNE) {
    note(t, root, 0.2, 'triangle', 0.5);
    note(t + half * 2, fifth, 0.2, 'triangle', 0.45);
    for (const off of [1, 3]) for (const m of chord) note(t + half * off, m, 0.11, 'square', 0.05);
    melody.forEach((m, i) => m && note(t + half * i, m, half * 1.05, 'sawtooth', 0.09));
    t += half * 4;
  }
}

export function stopTune() {
  output?.disconnect();
  output = null;
}

export function celebrate({ title, text, pet, song }) {
  const bits = Array.from({ length: 36 }, (_, i) => `<i style="--l:${(i * 37) % 100}%;--d:${(i % 9) * 0.22}s;--r:${(i * 53) % 360}deg"></i>`).join('');
  showFull(
    `<div class="party"><div class="confetti" aria-hidden="true">${bits}</div><h2>${esc(title)}</h2><div class="band"><span class="dance">${pet}</span></div>
     <div class="pbody"><p>${text}</p><div id="player"></div>
     ${song ? '<button type="button" class="pri" id="playsong">Poner mi canción</button>' : ''}<button type="button"${song ? '' : ' class="pri"'} data-full="close">Seguir</button></div></div>`,
    title,
  );
  whenClosed(stopTune);
  playTune();
  const go = $('#playsong');
  (go ?? document.querySelector('#lesson [data-full]')).focus({ preventScroll: true });
  if (go)
    go.onclick = () => {
      stopTune();
      const { embed, link } = songUrls(song);
      // YouTube rechaza el video si no sabe qué página lo muestra; el resto de la app no manda ese dato.
      $('#player').innerHTML = `<iframe src="${embed}" title="Canción para festejar" allow="autoplay; encrypted-media" referrerpolicy="strict-origin-when-cross-origin"></iframe><p class="small-t">¿No suena? <a href="${link}" target="_blank" rel="noopener">Abrila acá</a>.</p>`;
      go.remove();
    };
}
