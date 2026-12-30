// Mascotas en pixel art. Cada fila es la mitad izquierda del dibujo; la derecha es su espejo.
// K contorno · B cuerpo · D detalle · W claro · E ojo · P rosado · N nariz · R azul · Y celeste muy claro · H blanco · . vacío

const BASE = [
  '........',
  '........',
  '........',
  '...KKKKK',
  '..KBBBBB',
  '.KBBBBBB',
  '.KBBEBBB',
  '.KBBEBBN',
  '.KBPBBWW',
  '..KBBBBB',
  '...KKKKK',
  '..KBBWWW',
  '.KBBBWWW',
  '.KBKBWWW',
  '..KKBBBB',
  '...KKKK.',
];
const withRows = (rows) => BASE.map((r, i) => rows[i] ?? r);

const PETS = {
  gato: { name: 'Gatito', colors: { B: '#f2a03d', D: '#c97716', W: '#fff1d6' }, rows: withRows({ 1: '..K.....', 2: '.KBK....', 3: '.KPBKKKK', 4: '.KBBBDBD', 5: '.KBBBDBD' }) },
  perro: { name: 'Perrito', colors: { B: '#d9a066', D: '#8a5a2b', W: '#fff4e3' }, rows: withRows({ 4: '.KKBBBBB', 5: 'KDDBBBBB', 6: 'KDDBEBBB', 7: 'KDDBEBWN', 8: 'KDDPBWWW', 9: '.KKBBBWW' }) },
  conejo: { name: 'Conejito', colors: { B: '#e9e9f2', D: '#c9c9dc', W: '#ffffff' }, rows: withRows({ 0: '..KKK...', 1: '..KPBK..', 2: '..KPBK..', 3: '..KPBKKK' }) },
  zorro: { name: 'Zorrito', colors: { B: '#e8622c', D: '#7a2c12', W: '#fff3ea' }, rows: withRows({ 1: '.KK.....', 2: '.KDK....', 3: '.KDBKKKK', 4: '.KBBBBBB', 7: '.KBBEBBN', 8: '.KWWWWWW', 9: '..KWWWWW' }) },
  panda: { name: 'Panda', colors: { B: '#f5f5f7', D: '#3a3a46', W: '#ffffff' }, rows: withRows({ 1: '..KK....', 2: '.KDDK...', 3: '.KDDKKKK', 5: '.KBDDDBB', 6: '.KBDEDBB', 7: '.KBDDDBN', 11: '..KDDWWW', 12: '.KDDDWWW', 13: '.KDKDWWW', 14: '..KKDDDD' }) },
  ajolote: { name: 'Ajolote', colors: { B: '#f7a8c4', D: '#d6336c', W: '#ffe3ed' }, rows: withRows({ 3: 'D..KKKKK', 4: '.DKBBBBB', 5: 'D.KBBBBB', 6: '.DKBEBBB', 7: 'D.KBEBBB', 8: '.DKPBBKK', 9: '..KBBBBB' }) },
  carpincho: { name: 'Carpincho', colors: { B: '#a9713f', D: '#7b4c24', W: '#d3a273' }, rows: withRows({ 2: '..KK....', 3: '..KDKKKK', 7: '.KBBEBDD', 8: '.KBPBDDN', 9: '.KBBBDDD', 10: '..KKKKKK' }) },
  dragon: { name: 'Dragón', colors: { B: '#35a86b', D: '#a9c0ff', W: '#d8f5c8' }, rows: withRows({ 0: '..D.....', 1: '..DD....', 2: '...D....', 3: '...KKKKD', 11: 'K.KBBWWW', 12: 'KKBBBDDD', 13: 'KBKBBWWW', 14: '.KKBBDDD' }) },
};

const EXTRAS = [
  null,
  { 10: '..KRRRRR', 11: '....RR..' },
  { 0: '......HH', 1: '.....RRR', 2: '....RRRR', 3: '....HHHH' },
  { 0: '...KYKKY', 1: '...KYYKY', 2: '...KYYYY', 3: '...KYRYY' },
  { 1: 'H.......', 5: 'H.......', 13: 'H.......' },
];
// Lo que se gana practicando. `slot` dice qué reemplaza de lo que dan las estrellas.
const WEAR = {
  lentes: { 5: '..KKKKKK', 6: '..KAHK..', 7: '...KK...' },
  mono: { slot: 'neck', 10: '...VV..K', 11: '...VVVVY', 12: '...VV..K' },
  gorra: { slot: 'head', 0: '.....KKK', 1: '....KAAA', 2: '...KAAAY', 3: '...KAAAA', 4: '.KYYYYYY' },
  camiseta: { 11: '..KAAAAA', 12: '.KBYYYYY', 13: '.KBYYYYY', 14: '..KAAAAA' },
  auriculares: { slot: 'head', 1: '....KKKK', 2: '..KKVVVV', 3: '.KVK....', 4: '.KV.....', 5: 'KVV.....', 6: 'KVV.....', 7: 'KVV.....', 8: '.KK.....' },
  capa: { slot: 'neck', 10: '..KRRRRY', 11: '.KRRRRK.', 12: 'KRRRK...', 13: 'KRRK....', 14: 'KRRK....', 15: 'KKKK....' },
  alas: { 8: 'KK......', 9: 'KCK.....', 10: 'KCCK....', 11: 'KCHCK...', 12: 'KCCHK...', 13: '.KCCK...', 14: '..KK....' },
};
const FIXED = { K: '#2a2233', E: '#17131f', P: '#ff9db5', N: '#4a2b2b', R: '#2f63ff', Y: '#dbe4ff', H: '#ffffff', A: '#0a2a9e', V: '#5f86ff', C: '#a9c0ff' };

export const petName = (species) => PETS[species].name;

const drawing = (rects, w, h) => `<svg viewBox="0 0 ${w} ${h}" aria-hidden="true">${rects}</svg>`;
const COIN = ['..KKKK..', '.KYYYYK.', 'KYHDDYYK', 'KYHDDYYK', 'KYYDDYYK', 'KYYDDYYK', '.KYYYYK.', '..KKKK..'];
export const coinSvg = () =>
  drawing(COIN.flatMap((row, y) => [...row].map((c, x) => (c === '.' ? '' : `<rect x="${x}" y="${y}" width="1.03" height="1.03" fill="${{ ...FIXED, D: '#0a2a9e' }[c]}"/>`))).join(''), 8, 8);

/** Dibujo SVG de la mascota: su etapa según las estrellas y, si tiene, lo que lleva puesto. */
export function petSvg(species, stage, size = 128, wear = null) {
  const pet = PETS[species];
  const colors = { ...FIXED, ...pet.colors };
  const on = WEAR[wear];
  const layers = [
    pet.rows,
    on && !on.slot && on,
    stage >= 1 && on?.slot !== 'neck' && EXTRAS[1],
    on?.slot !== 'head' && (stage === 2 ? EXTRAS[2] : stage >= 3 && EXTRAS[3]),
    stage >= 4 && EXTRAS[4],
    on?.slot && on,
  ].filter(Boolean);
  let rects = '';
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const col = x < 8 ? x : 15 - x;
      let c = '.';
      for (const l of layers) if (l[y]?.[col] && l[y][col] !== '.') c = l[y][col];
      if (c !== '.') rects += `<rect x="${x}" y="${y}" width="1.03" height="1.03" fill="${colors[c]}"/>`;
    }
  }
  return `<svg viewBox="0 0 16 16" width="${size}" height="${size}" aria-hidden="true">${rects}</svg>`;
}
