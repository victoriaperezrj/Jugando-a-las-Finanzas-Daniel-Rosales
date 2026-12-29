import { QUIZ } from './quiz.js';
import { MODULES } from '../public/lessons.js';
import { sha256 } from './auth.js';

/**
 * Arma el examen de un módulo para un hijo y un día. El orden sale de una semilla que solo
 * conoce el servidor (incluye el id interno del hijo), y cambia cada día.
 */
async function build(kidId, moduleId, date) {
  const cards = MODULES.find((m) => m.id === moduleId).cards;
  const shuffle = async (items, seed) => {
    const keyed = await Promise.all(items.map(async (x, i) => ({ x, k: await sha256(`${seed}:${i}`) })));
    return keyed.sort((a, b) => (a.k < b.k ? -1 : 1)).map((e) => e.x);
  };
  const seed = `${kidId}:${moduleId}:${date}`;
  const order = await shuffle(cards, seed);
  return Promise.all(order.map(async (card) => ({ card, q: QUIZ[card].q, options: await shuffle(QUIZ[card].options, `${seed}:${card}`), right: QUIZ[card].options[0] })));
}

export const questions = async (...args) => (await build(...args)).map(({ q, options }) => ({ q, options }));

/** Porcentaje de aciertos y respuesta de cada tema, o null si las respuestas no tienen la forma esperada. */
export async function grade(kidId, moduleId, date, answers) {
  const exam = await build(kidId, moduleId, date);
  if (!Array.isArray(answers) || answers.length !== exam.length) return null;
  if (!answers.every((a, i) => Number.isInteger(a) && exam[i].options[a] !== undefined)) return null;
  const detail = exam.map((e, i) => ({ concept: e.card, pick: e.options[answers[i]], ok: e.options[answers[i]] === e.right }));
  return { pct: Math.round((detail.filter((d) => d.ok).length / exam.length) * 100), detail };
}
