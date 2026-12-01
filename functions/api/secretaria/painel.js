import Sessao from '../../../backend/sessao.js';
import SecretariaService from '../../../backend/services/secretariaService.js';
import { metodoNaoPermitido } from '../../../backend/http.js';

// GET /api/secretaria/painel?ano=: verba, saldo, contagens e configuração
export async function onRequestGet({ request, env }) {
  const ano = new URL(request.url).searchParams.get('ano');
  return Sessao.com(env, request, 'secretaria', (s) => SecretariaService.painel(s, ano ?? undefined));
}

export const onRequest = metodoNaoPermitido;
