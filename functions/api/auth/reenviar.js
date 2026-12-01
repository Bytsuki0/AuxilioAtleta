import { lerJson } from '../../../backend/http.js';
import AuthService from '../../../backend/services/authService.js';
import { metodoNaoPermitido } from '../../../backend/http.js';

// POST /api/auth/reenviar
export async function onRequestPost({ request, env }) {
  return AuthService.reenviar(env, await lerJson(request));
}

//Qualquer outro método
export const onRequest = metodoNaoPermitido;