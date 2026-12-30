// Clave personal: lo único que hace falta para entrar. Puede tener letras, números o signos, sin largo máximo.

const MIN = 4;

/**
 * Deja la clave siempre igual aunque se escriba distinto: sin importar mayúsculas ni espacios de más,
 * y si son solo números (un teléfono, una fecha), sin importar puntos, guiones o barras.
 */
export function cleanCode(text) {
  const t = String(text ?? '').normalize('NFC').trim().replace(/\s+/g, ' ');
  return /^[\d\s.()/+-]*$/.test(t) ? t.replace(/\D/g, '') : t.toLowerCase();
}

export const isCode = (code) => [...code].length >= MIN;

/** 0000, 1234 o 87654: es lo primero que prueba cualquiera. */
export const isEasy = (code) => /^(.)\1+$/u.test(code) || '01234567890'.includes(code) || '09876543210'.includes(code);

/** La clave que trae un link de los que se mandaban antes ("clave" o "numero"), o ''. Hoy el link es el mismo para todos. */
export function codeInLink(hash) {
  const m = hash.match(/^#(?:clave|numero)=(.+)$/);
  if (!m) return '';
  try {
    return cleanCode(decodeURIComponent(m[1]));
  } catch {
    return '';
  }
}

/** El usuario de la familia, igual aunque se escriba con mayúsculas, acentos o espacios: "Los Pérez" es "losperez". */
export const cleanFamily = (text) => String(text ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, '');
export const isFamily = (user) => /^[a-z0-9][a-z0-9._-]{2,23}$/.test(user);

export function suggestCode() {
  for (;;) {
    const [n] = crypto.getRandomValues(new Uint32Array(1));
    const code = String(n % 1_000_000).padStart(6, '0');
    if (!isEasy(code)) return code;
  }
}
