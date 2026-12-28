// Datos de la app para agregarla a la pantalla de inicio del celular.
export default {
  id: '/',
  name: 'Jugando a las finanzas',
  short_name: 'Finanzas',
  lang: 'es-AR',
  start_url: '/',
  scope: '/',
  display: 'standalone',
  background_color: '#1240e0',
  theme_color: '#1240e0',
  icons: [
    { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
    { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
    { src: '/icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
};
