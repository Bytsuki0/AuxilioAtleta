import Sessao from '../../../backend/sessao.js';
import PrestacaoService from '../../../backend/services/prestacaoService.js';
import { metodoNaoPermitido } from '../../../backend/http.js';

// POST /api/prestacao/enviar?id=: envia a prestação para a Secretaria
export async function onRequestPost({ request, env }) {
  const id = new URL(request.url).searchParams.get('id');
  return Sessao.com(env, request, 'logado', (s) => PrestacaoService.enviar(s, id));
}

export const onRequest = metodoNaoPermitido;
