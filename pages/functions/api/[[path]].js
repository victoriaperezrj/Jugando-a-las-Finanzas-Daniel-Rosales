// La misma API del Worker, servida por Cloudflare Pages.
import worker from '../../../src/worker.js';

export const onRequest = ({ request, env }) => worker.fetch(request, env);
