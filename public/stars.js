// Tareas, estrellas y mascota. Lo comparten el navegador y el servidor.
// Las estrellas nunca se convierten en plata ni tocan la mensualidad: son otro juego.

export const MOMENTS = { manana: 'Mañana', tarde: 'Tarde', noche: 'Noche', equipo: 'En equipo' };
export const ICONS = ['🛏️', '🪥', '👕', '🍽️', '🎒', '📚', '📖', '🧺', '🧹', '🧽', '🛁', '🐶', '🌱', '🛒', '🤝', '📝', '⭐'];
export const SPECIES = ['gato', 'perro', 'conejo', 'zorro', 'panda', 'ajolote', 'carpincho', 'dragon'];
export const ALL_DAYS = 127; // un bit por día, domingo = 1

/** Estrellas acumuladas que hacen falta para cada etapa. */
export const STAGES = [
  { from: 0, name: 'Huevo' },
  { from: 10, name: 'Recién nacida' },
  { from: 60, name: 'Con bufanda' },
  { from: 180, name: 'Con gorro' },
  { from: 400, name: 'Con corona' },
  { from: 800, name: 'Leyenda' },
];

export function stage(total) {
  const i = STAGES.filter((s) => total >= s.from).length - 1;
  const next = STAGES[i + 1];
  return { i, name: STAGES[i].name, missing: next ? next.from - total : 0, pct: next ? ((total - STAGES[i].from) / (next.from - STAGES[i].from)) * 100 : 100 };
}

export const weekdayBit = (date) => 1 << new Date(`${date}T00:00:00Z`).getUTCDay();

/** ¿Esta tarea le toca a este hijo en esta fecha? Sin hijo asignado, es para todos. */
export const isDue = (task, kidId, date) => (!task.kid || task.kid === kidId) && (task.days & weekdayBit(date)) !== 0;

export const SUGGESTED = [
  ['🛏️', 'Hacer mi cama', 'manana', 1],
  ['🪥', 'Lavarme los dientes', 'manana', 1],
  ['🍽️', 'Levantar mi plato', 'manana', 1],
  ['📚', 'Hacer la tarea', 'tarde', 2, 62],
  ['📝', 'Anotar en qué gasté hoy', 'tarde', 1],
  ['🤝', 'Ayudar sin que me lo pidan', 'tarde', 2],
  ['🎒', 'Preparar la mochila', 'noche', 1, 31],
  ['🛁', 'Bañarme', 'noche', 1],
  ['🧺', 'Lavar y doblar mi ropa', 'tarde', 3, 64],
  ['🧽', 'Limpiar la mesa', 'equipo', 2],
  ['🧹', 'Barrer la cocina', 'equipo', 2],
].map(([icon, name, moment, stars, days = ALL_DAYS]) => ({ icon, name, moment, stars, days, kid: null }));
