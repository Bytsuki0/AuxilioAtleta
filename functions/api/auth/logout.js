import Sessao from '../../../backend/sessao.js';
import { json, metodoNaoPermitido } from '../../../backend/http.js';

// POST /api/auth/logout: encerra a sessão e apaga os cookies
export async function onRequestPost({ request, env }) {
  return Sessao.encerrar(env, request, json(200, { mensagem: 'Sessão encerrada.' }));
}

// Qualquer outro método
export const onRequest = metodoNaoPermitido;
