import { json, metodoNaoPermitido } from '../../backend/http.js';
import { chavePublica } from '../../backend/turnstile.js';

// GET /api/config: o que o front precisa saber da configuração (nada secreto)
export function onRequestGet({ env }) {
  return json(200, { turnstile: chavePublica(env) });
}

// Qualquer outro método
export const onRequest = metodoNaoPermitido;
