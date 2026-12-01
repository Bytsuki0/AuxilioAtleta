import Sessao from '../../../backend/sessao.js';
import SecretariaService from '../../../backend/services/secretariaService.js';
import { metodoNaoPermitido } from '../../../backend/http.js';

// GET /api/secretaria/solicitacao?id=: o pedido para a análise (S04)
export async function onRequestGet({ request, env }) {
  const id = new URL(request.url).searchParams.get('id');
  return Sessao.com(env, request, 'secretaria', (s) => SecretariaService.ver(s, id));
}

export const onRequest = metodoNaoPermitido;
