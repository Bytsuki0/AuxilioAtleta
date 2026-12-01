import Sessao from '../../../backend/sessao.js';
import PrestacaoService from '../../../backend/services/prestacaoService.js';
import { avisarSituacao } from '../../../backend/avisos.js';
import { metodoNaoPermitido } from '../../../backend/http.js';

// POST /api/secretaria/devolucao?id=: confirma o pagamento da devolução e encerra; avisa o atleta
export async function onRequestPost({ request, env, waitUntil }) {
  const url = new URL(request.url);
  const id = url.searchParams.get('id');
  return Sessao.com(env, request, 'secretaria', async (s) => {
    const r = await PrestacaoService.confirmarDevolucao(s, id);
    if (r.ok) waitUntil(avisarSituacao(env, s.db, id, { origem: url.origin }));
    return r;
  });
}

export const onRequest = metodoNaoPermitido;
