import Sessao from '../../../backend/sessao.js';
import SecretariaService from '../../../backend/services/secretariaService.js';
import { avisarSituacao } from '../../../backend/avisos.js';
import { lerJson, metodoNaoPermitido } from '../../../backend/http.js';

// POST /api/secretaria/decisao?id=: { acao: 'deferir' | 'corrigir' | 'indeferir', ... }; avisa o solicitante por e-mail
export async function onRequestPost({ request, env, waitUntil }) {
  const url = new URL(request.url);
  const id = url.searchParams.get('id');
  return Sessao.com(env, request, 'secretaria', async (s) => {
    const r = await SecretariaService.decidir(s, id, await lerJson(request));
    if (r.ok) waitUntil(avisarSituacao(env, s.db, id, { origem: url.origin }));
    return r;
  });
}

export const onRequest = metodoNaoPermitido;
