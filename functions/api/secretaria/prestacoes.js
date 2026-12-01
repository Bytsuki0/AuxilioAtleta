import Sessao from '../../../backend/sessao.js';
import PrestacaoService from '../../../backend/services/prestacaoService.js';
import { metodoNaoPermitido } from '../../../backend/http.js';

// GET /api/secretaria/prestacoes: prestações em curso e devoluções (S10)
export async function onRequestGet({ request, env }) {
  return Sessao.com(env, request, 'secretaria', (s) => PrestacaoService.listar(s));
}

export const onRequest = metodoNaoPermitido;
