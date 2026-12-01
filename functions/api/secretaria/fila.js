import Sessao from '../../../backend/sessao.js';
import SecretariaService from '../../../backend/services/secretariaService.js';
import { metodoNaoPermitido } from '../../../backend/http.js';

// GET /api/secretaria/fila: pedidos que esperam decisão ou liberação, na ordem do primeiro envio
export async function onRequestGet({ request, env }) {
  return Sessao.com(env, request, 'secretaria', (s) => SecretariaService.fila(s));
}

export const onRequest = metodoNaoPermitido;
