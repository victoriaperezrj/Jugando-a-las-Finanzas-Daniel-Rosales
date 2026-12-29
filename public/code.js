// Número personal: lo único que hace falta para entrar. Lo elige un adulto para cada persona.

/** Deja solo los números de lo escrito o pegado: acepta puntos, barras, espacios o el link entero. */
export const cleanCode = (text) =>
  String(text ?? '')
    .replace(/^.*#numero=/s, '')
    .replace(/\D/g, '');

export const isCode = (code) => /^\d{6,8}$/.test(code);

/** 000000, 123456 o 876543: es lo primero que prueba cualquiera. */
export const isEasy = (code) => /^(\d)\1+$/.test(code) || '01234567890'.includes(code) || '09876543210'.includes(code);

export function suggestCode() {
  for (;;) {
    const [n] = crypto.getRandomValues(new Uint32Array(1));
    const code = String(n % 1_000_000).padStart(6, '0');
    if (!isEasy(code)) return code;
  }
}
