// Avisa los errores a quien administra (Control de la app). Va primero en el <head> y sin funciones nuevas de JavaScript:
// así también se entera cuando el navegador es viejo y no puede ni abrir app.js.
// No manda la dirección completa: los links viejos traían la clave después del #.
(function () {
  var ua = navigator.userAgent;
  var home = location.origin + '/';
  var sent = {};
  var left = 8; // por apertura: un error que se repite sin parar no satura
  var gone = false;

  function browser() {
    if (navigator.brave) return 'Brave';
    var list = [['SamsungBrowser', 'Samsung Internet'], ['HuaweiBrowser', 'Huawei Browser'], ['EdgA?/|EdgiOS', 'Edge'], ['OPR/|OPT/', 'Opera'], ['FxiOS|Firefox', 'Firefox'], ['Instagram', 'Instagram'], ['; wv\\)', 'dentro de otra app'], ['CriOS|Chrome', 'Chrome'], ['Safari', 'Safari']];
    for (var i = 0; i < list.length; i++) if (new RegExp(list[i][0]).test(ua)) return list[i][1];
    return 'otro navegador';
  }
  function system() {
    var list = [['iPhone', 'iPhone'], ['iPad', 'iPad'], ['Android', 'Android'], ['Windows', 'Windows'], ['Macintosh', 'Mac'], ['Linux', 'Linux']];
    for (var i = 0; i < list.length; i++) if (ua.indexOf(list[i][0]) >= 0) return list[i][1];
    return 'Otro';
  }
  function device() {
    var icon = navigator.standalone || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);
    return system() + ', ' + browser() + (icon ? ', desde el ícono' : '');
  }
  // El zoom que agranda la letra achica el ancho útil: es la causa más común de "se ve mal".
  function screenSize() {
    var zoom = Math.round((Math.min(screen.width, screen.height) / innerWidth) * 100);
    return innerWidth + '×' + innerHeight + (innerHeight > innerWidth && zoom > 105 && zoom < 400 ? ', agrandada ' + zoom + '%' : '');
  }

  function report(text, place) {
    text = String(text || '').split(location.hash || '\n').join('');
    var key = text + place;
    if (!text || sent[key] || left < 1 || !window.fetch) return;
    sent[key] = true;
    left--;
    fetch('/api/report', {
      method: 'POST',
      headers: { 'x-jf': '1', 'content-type': 'application/json' },
      body: JSON.stringify({ text: text, place: place || '', device: device() + ', ' + screenSize() }),
    }).then(null, function () {});
  }

  function stuck() {
    var form = document.getElementById('gateform');
    if (window.jf.ready || !form) return;
    form.innerHTML = '<p>No se pudo abrir la app en este navegador. Recargá la página; si sigue igual, actualizá el navegador o probá con Chrome.</p>';
  }

  window.jf = { ready: false, device: device, screen: screenSize, report: report };

  addEventListener('pagehide', function () { gone = true; });
  addEventListener('error', function (e) {
    var file = e.target && (e.target.src || e.target.href);
    if (file) {
      // Solo lo propio: un bloqueador puede frenar las tipografías y eso no es un error de la app.
      if (gone || !navigator.onLine || file.indexOf(home) !== 0) return;
      report('No cargó ' + file.slice(home.length), 'apertura');
      if (/\.js$/.test(file)) stuck();
      return;
    }
    // Las extensiones del navegador también fallan acá: no son de la app.
    if (!e.filename || e.filename.indexOf(home) !== 0) return;
    report(e.message, e.filename.slice(home.length) + ':' + e.lineno + ':' + e.colno);
    stuck();
  }, true);
  addEventListener('unhandledrejection', function (e) {
    var r = e.reason;
    var stack = String((r && r.stack) || '');
    if ((r && r.status === 0) || stack.indexOf(home) < 0) return;
    var at = stack.slice(stack.indexOf(home) + home.length).match(/^[^\s)]+/);
    report(r.message || r, at ? at[0] : '');
  });
  setTimeout(stuck, 20000);
})();
