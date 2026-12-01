import { lerJson, metodoNaoPermitido } from '../../../backend/http.js';
import Sessao from '../../../backend/sessao.js';
import SolicitacaoService from '../../../backend/services/solicitacaoService.js';

// POST /api/solicitacoes/corrigir?id= { confirmar_fora_da_janela? } (atleta): reenvia depois das correções
export async function onRequestPost({ request, env }) {
  const id = new URL(request.url).searchParams.get('id');
  return Sessao.com(env, request, 'logado', async (sessao) => SolicitacaoService.corrigir(sessao, id, await lerJson(request)));
}

// Qualquer outro método
export const onRequest = metodoNaoPermitido;
