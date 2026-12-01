import Sessao from '../../../backend/sessao.js';
import PrestacaoService from '../../../backend/services/prestacaoService.js';
import { lerJson, metodoNaoPermitido } from '../../../backend/http.js';

const id = (request) => new URL(request.url).searchParams.get('id');

// GET /api/prestacao?id=: a prestação de contas do pedido (atleta)
export async function onRequestGet({ request, env }) {
  return Sessao.com(env, request, 'logado', (s) => PrestacaoService.ver(s, id(request)));
}

// PUT /api/prestacao?id=: { colocacao?, relatorio? }
export async function onRequestPut({ request, env }) {
  return Sessao.com(env, request, 'logado', async (s) => PrestacaoService.salvar(s, id(request), await lerJson(request)));
}

export const onRequest = metodoNaoPermitido;
