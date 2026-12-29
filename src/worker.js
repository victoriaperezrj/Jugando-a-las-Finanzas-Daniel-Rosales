import { handle } from './api.js';

// Cloudflare sirve public/ por su cuenta y solo llama a este código para la página de inicio y /api/* (ver wrangler.jsonc).
export default {
  async fetch(request, env) {
    try {
      const url = new URL(request.url);
      if (url.pathname.startsWith('/api/')) return await handle(request, env);
      // El navegador conserva lo que sigue al # al redirigir, así que los links viejos siguen sirviendo.
      if (env.MAIN_URL && url.hostname.endsWith('.workers.dev')) {
        const to = new URL(env.MAIN_URL);
        to.pathname = url.pathname;
        to.search = url.search;
        return new Response(null, { status: 302, headers: { location: to.href, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' } });
      }
      return await env.ASSETS.fetch(request);
    } catch (e) {
      console.error(e);
      return Response.json({ error: 'Error interno del servidor.' }, { status: 500 });
    }
  },
};
