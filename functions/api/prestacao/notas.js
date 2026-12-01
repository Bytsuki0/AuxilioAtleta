import Sessao from '../../../backend/sessao.js';
import PrestacaoService from '../../../backend/services/prestacaoService.js';
import { lerJson, metodoNaoPermitido } from '../../../backend/http.js';

// POST /api/prestacao/notas?id=: { tipo, em_nome_de, valor, data, cnpj?, descricao?, arquivo }
export async function onRequestPost({ request, env }) {
  const id = new URL(request.url).searchParams.get('id');
  return Sessao.com(env, request, 'logado', async (s) => PrestacaoService.adicionarNota(s, id, await lerJson(request)));
}

// DELETE /api/prestacao/notas?nota=
export async function onRequestDelete({ request, env }) {
  const nota = new URL(request.url).searchParams.get('nota');
  return Sessao.com(env, request, 'logado', (s) => PrestacaoService.removerNota(s, nota));
}

export const onRequest = metodoNaoPermitido;
