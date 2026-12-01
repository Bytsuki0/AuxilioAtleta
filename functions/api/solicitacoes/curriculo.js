import { lerJson, metodoNaoPermitido } from '../../../backend/http.js';
import Sessao from '../../../backend/sessao.js';
import SolicitacaoService from '../../../backend/services/solicitacaoService.js';

// POST /api/solicitacoes/curriculo?id= (atleta): um item do currículo
export async function onRequestPost({ request, env }) {
  const id = new URL(request.url).searchParams.get('id');
  return Sessao.com(env, request, 'logado', async (sessao) => SolicitacaoService.adicionarCurriculo(sessao, id, await lerJson(request)));
}

// DELETE /api/solicitacoes/curriculo?item= (atleta)
export async function onRequestDelete({ request, env }) {
  const item = new URL(request.url).searchParams.get('item');
  return Sessao.com(env, request, 'logado', (sessao) => SolicitacaoService.removerCurriculo(sessao, item));
}

// Qualquer outro método
export const onRequest = metodoNaoPermitido;
