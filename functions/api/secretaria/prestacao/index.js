import Sessao from '../../../../backend/sessao.js';
import PrestacaoService from '../../../../backend/services/prestacaoService.js';
import { metodoNaoPermitido } from '../../../../backend/http.js';

// GET /api/secretaria/prestacao?id=: a prestação para a análise (S11, S14)
export async function onRequestGet({ request, env }) {
  const id = new URL(request.url).searchParams.get('id');
  return Sessao.com(env, request, 'secretaria', (s) => PrestacaoService.verDaSecretaria(s, id));
}

export const onRequest = metodoNaoPermitido;
