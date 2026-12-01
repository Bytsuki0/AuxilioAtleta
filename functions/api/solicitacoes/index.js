import { lerJson, metodoNaoPermitido } from '../../../backend/http.js';
import Sessao from '../../../backend/sessao.js';
import SolicitacaoService from '../../../backend/services/solicitacaoService.js';

// GET /api/solicitacoes (lista) e GET /api/solicitacoes?id= (o pedido inteiro), atleta
export async function onRequestGet({ request, env }) {
  const id = new URL(request.url).searchParams.get('id');
  return Sessao.com(env, request, 'logado', (sessao) => (id ? SolicitacaoService.ver(sessao, id) : SolicitacaoService.listar(sessao)));
}

// POST /api/solicitacoes { pessoa? } (atleta): abre um rascunho
export async function onRequestPost({ request, env }) {
  return Sessao.com(env, request, 'logado', async (sessao) => SolicitacaoService.criar(sessao, await lerJson(request)));
}

// PUT /api/solicitacoes?id=&secao= (atleta): salva uma seção do rascunho
export async function onRequestPut({ request, env }) {
  const q = new URL(request.url).searchParams;
  return Sessao.com(env, request, 'logado', async (sessao) =>
    SolicitacaoService.salvar(sessao, q.get('id'), q.get('secao'), await lerJson(request)));
}

// Qualquer outro método
export const onRequest = metodoNaoPermitido;
