import Sessao from '../../../backend/sessao.js';
import SecretariaService from '../../../backend/services/secretariaService.js';
import { metodoNaoPermitido } from '../../../backend/http.js';

// GET /api/secretaria/encerrados: indeferidos, encerrados e devoluções
export async function onRequestGet({ request, env }) {
  return Sessao.com(env, request, 'secretaria', (s) => SecretariaService.encerrados(s));
}

export const onRequest = metodoNaoPermitido;
