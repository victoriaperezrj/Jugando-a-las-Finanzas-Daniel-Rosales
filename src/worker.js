import { handle } from './api.js';

// Cloudflare sirve public/ por su cuenta y solo llama a este código para /api/* (ver wrangler.jsonc).
export default {
  async fetch(request, env) {
    try {
      return await handle(request, env);
    } catch (e) {
      console.error(e);
      return Response.json({ error: 'Error interno del servidor.' }, { status: 500 });
    }
  },
};
