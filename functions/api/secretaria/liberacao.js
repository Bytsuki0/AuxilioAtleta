import Sessao from '../../../backend/sessao.js';
import SecretariaService from '../../../backend/services/secretariaService.js';
import { avisarSituacao } from '../../../backend/avisos.js';
import { lerJson, metodoNaoPermitido } from '../../../backend/http.js';

// POST /api/secretaria/liberacao?id=: { liberado_em, comprovante? }; avisa o atleta do depósito e do prazo da prestação
export async function onRequestPost({ request, env, waitUntil }) {
  const url = new URL(request.url);
  const id = url.searchParams.get('id');
  return Sessao.com(env, request, 'secretaria', async (s) => {
    const r = await SecretariaService.liberar(s, id, await lerJson(request));
    if (r.ok) waitUntil(avisarSituacao(env, s.db, id, { origem: url.origin }));
    return r;
  });
}

export const onRequest = metodoNaoPermitido;
