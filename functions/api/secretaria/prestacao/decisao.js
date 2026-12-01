import Sessao from '../../../../backend/sessao.js';
import PrestacaoService from '../../../../backend/services/prestacaoService.js';
import { avisarSituacao } from '../../../../backend/avisos.js';
import { lerJson, metodoNaoPermitido } from '../../../../backend/http.js';

// POST /api/secretaria/prestacao/decisao?id=: { acao: 'corrigir', itens } | { acao: 'concluir' }; avisa o atleta
export async function onRequestPost({ request, env, waitUntil }) {
  const url = new URL(request.url);
  const id = url.searchParams.get('id');
  return Sessao.com(env, request, 'secretaria', async (s) => {
    const r = await PrestacaoService.decidir(s, id, await lerJson(request));
    if (r.ok) waitUntil(avisarSituacao(env, s.db, id, { origem: url.origin }));
    return r;
  });
}

export const onRequest = metodoNaoPermitido;
