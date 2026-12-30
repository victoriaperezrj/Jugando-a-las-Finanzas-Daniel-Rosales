/** Fecha en Argentina: el servidor corre en UTC y a la noche ya estaría en el día siguiente. */
export const todayAR = (now) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(now);
