import Sessao from '../../../../backend/sessao.js';
import PrestacaoService from '../../../../backend/services/prestacaoService.js';
import { lerJson, metodoNaoPermitido } from '../../../../backend/http.js';

// POST /api/secretaria/prestacao/nota?nota=: { situacao: 'Aprovado' | 'Reprovado' | 'Pendente', motivo? }
export async function onRequestPost({ request, env }) {
  const nota = new URL(request.url).searchParams.get('nota');
  return Sessao.com(env, request, 'secretaria', async (s) => PrestacaoService.analisarNota(s, nota, await lerJson(request)));
}

export const onRequest = metodoNaoPermitido;
