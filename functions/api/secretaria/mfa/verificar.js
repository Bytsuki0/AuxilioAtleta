import Sessao from '../../../../backend/sessao.js';
import MfaService, { mfaDoSupabase } from '../../../../backend/services/mfaService.js';
import { lerJson, metodoNaoPermitido } from '../../../../backend/http.js';

// POST /api/secretaria/mfa/verificar: { codigo, fator? } e a sessão passa a aal2
export async function onRequestPost({ request, env }) {
  return Sessao.com(env, request, 'qualquer', async (sessao) => MfaService.verificar(sessao, await lerJson(request), mfaDoSupabase(env)));
}

export const onRequest = metodoNaoPermitido;
