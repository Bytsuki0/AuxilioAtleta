import Sessao from '../../../../backend/sessao.js';
import MfaService, { mfaDoSupabase } from '../../../../backend/services/mfaService.js';
import { metodoNaoPermitido } from '../../../../backend/http.js';

// POST /api/secretaria/mfa/cadastrar: novo aplicativo autenticador (primeiro acesso)
export async function onRequestPost({ request, env }) {
  return Sessao.com(env, request, 'qualquer', (sessao) => MfaService.cadastrar(sessao, mfaDoSupabase(env)));
}

export const onRequest = metodoNaoPermitido;
