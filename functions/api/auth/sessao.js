import AuthService from '../../../backend/services/authService.js';
import Sessao from '../../../backend/sessao.js';
import { metodoNaoPermitido } from '../../../backend/http.js';

// GET /api/auth/sessao: quem está logado (qualquer papel e nível), e renova a sessão se o access venceu
export async function onRequestGet({ request, env }) {
  return Sessao.com(env, request, 'qualquer', (sessao) => AuthService.sessao(sessao));
}

// Qualquer outro método
export const onRequest = metodoNaoPermitido;
