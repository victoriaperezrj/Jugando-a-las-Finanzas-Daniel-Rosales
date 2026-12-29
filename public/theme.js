// Modo claro u oscuro. Va en el <head>, sin type="module", para correr antes de que se pinte nada: así no parpadea al abrir.
// En automático no toca nada: los estilos siguen solos al celular, incluso si cambia con la app abierta.
(() => {
  const KEY = 'tema';
  const SCHEME = { claro: 'light', oscuro: 'dark' };
  const root = document.documentElement;
  let current = 'auto';

  function apply(value) {
    current = value === 'claro' || value === 'oscuro' ? value : 'auto';
    if (current === 'auto') delete root.dataset.tema;
    else root.dataset.tema = current;
    document.querySelector('meta[name=color-scheme]').content = SCHEME[current] ?? 'light dark';
    for (const r of document.querySelectorAll('input[name=tema]')) r.checked = r.value === current;
  }

  // Con el almacenamiento bloqueado la app anda igual: la elección dura hasta cerrarla.
  function load() {
    try {
      apply(localStorage.getItem(KEY));
    } catch {
      apply(current);
    }
  }

  load();
  document.addEventListener('DOMContentLoaded', () => apply(current));
  addEventListener('pageshow', (e) => e.persisted && load()); // al volver con “atrás” la página no se recarga
  addEventListener('storage', (e) => (e.key === KEY || e.key === null) && load()); // se cambió en otra pestaña

  document.addEventListener('change', (e) => {
    if (e.target.name !== 'tema') return;
    apply(e.target.value);
    try {
      if (current === 'auto') localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, current);
    } catch {}
  });

  // El panel se cierra al tocar afuera o con Escape.
  const close = (back) => {
    const box = document.querySelector('#look[open]');
    if (!box) return;
    box.open = false;
    if (back) box.querySelector('summary').focus();
  };
  document.addEventListener('pointerdown', (e) => !e.target.closest('#look') && close());
  document.addEventListener('keydown', (e) => e.key === 'Escape' && close(true));
})();
