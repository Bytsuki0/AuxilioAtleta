import { lerJson, metodoNaoPermitido } from '../../../backend/http.js';
import { conferirTurnstile } from '../../../backend/turnstile.js';
import AuthService from '../../../backend/services/authService.js';

// POST /api/auth/recuperar (com Turnstile, quando ligado)
export async function onRequestPost({ request, env }) {
  const dados = await lerJson(request);
  const recusado = await conferirTurnstile(env, request, dados);
  if (recusado) return recusado;
  return AuthService.recuperar(env, dados);
}

// Qualquer outro método
export const onRequest = metodoNaoPermitido;
