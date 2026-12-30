// Mascotas en pixel art. Cada fila es la mitad izquierda del dibujo; la derecha es su espejo.
// K contorno · B cuerpo · D detalle · W claro · E ojo · P rosado · N nariz · R rojo · Y dorado · H blanco · . vacío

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
  dragon: { name: 'Dragón', colors: { B: '#35a86b', D: '#f2c230', W: '#d8f5c8' }, rows: withRows({ 0: '..D.....', 1: '..DD....', 2: '...D....', 3: '...KKKKD', 11: 'K.KBBWWW', 12: 'KKBBBDDD', 13: 'KBKBBWWW', 14: '.KKBBDDD' }) },
};

const EGG = ['........', '........', '......KK', '....KKWW', '...KWWWW', '...KWWDD', '..KWWWDD', '..KWWWWW', '..KDDWWW', '..KDDWWW', '..KWWWWD', '..KWWWWD', '...KWWWW', '....KWWW', '.....KKK', '........'];
const EXTRAS = [
  null,
  null,
  { 10: '..KRRRRR', 11: '....RR..' },
  { 0: '......HH', 1: '.....RRR', 2: '....RRRR', 3: '....HHHH' },
  { 0: '....Y..Y', 1: '....YY.Y', 2: '....YYYY', 3: '....YRYY' },
  { 5: 'Y.......', 1: 'Y.......', 13: 'Y.......' },
];
const FIXED = { K: '#2a2233', E: '#17131f', P: '#ff9db5', N: '#4a2b2b', R: '#e0314b', Y: '#ffc91f', H: '#ffffff' };

export const petName = (species) => PETS[species].name;

const drawing = (rects, w, h) => `<svg viewBox="0 0 ${w} ${h}" aria-hidden="true">${rects}</svg>`;
const COIN = ['..KKKK..', '.KYYYYK.', 'KYHDDYYK', 'KYHDDYYK', 'KYYDDYYK', 'KYYDDYYK', '.KYYYYK.', '..KKKK..'];
export const coinSvg = () =>
  drawing(COIN.flatMap((row, y) => [...row].map((c, x) => (c === '.' ? '' : `<rect x="${x}" y="${y}" width="1.03" height="1.03" fill="${{ ...FIXED, D: '#c98a00' }[c]}"/>`))).join(''), 8, 8);

/** Dibujo SVG de la mascota en una etapa (0 = huevo). La bufanda se conserva en las etapas siguientes. */
export function petSvg(species, stage, size = 128) {
  const pet = PETS[species];
  const colors = { ...FIXED, ...pet.colors };
  const layers = stage === 0 ? [EGG] : [pet.rows, stage >= 2 && EXTRAS[2], stage === 3 && EXTRAS[3], stage >= 4 && EXTRAS[4], stage >= 5 && EXTRAS[5]].filter(Boolean);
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
