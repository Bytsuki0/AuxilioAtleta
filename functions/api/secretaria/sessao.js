import Sessao from '../../../backend/sessao.js';
import MfaService, { mfaDoSupabase } from '../../../backend/services/mfaService.js';
import { metodoNaoPermitido } from '../../../backend/http.js';

// GET /api/secretaria/sessao: quem está logado e o passo da verificação em duas etapas ('ok', 'verificar', 'cadastrar')
export async function onRequestGet({ request, env }) {
  return Sessao.com(env, request, 'qualquer', (sessao) => MfaService.situacao(sessao, mfaDoSupabase(env)));
}

export const onRequest = metodoNaoPermitido;
