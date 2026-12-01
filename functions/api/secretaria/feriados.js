import Sessao from '../../../backend/sessao.js';
import SecretariaService from '../../../backend/services/secretariaService.js';
import { lerJson, metodoNaoPermitido } from '../../../backend/http.js';

// GET /api/secretaria/feriados
export async function onRequestGet({ request, env }) {
  return Sessao.com(env, request, 'secretaria', (s) => SecretariaService.feriados(s));
}

// POST /api/secretaria/feriados: { dia, descricao }
export async function onRequestPost({ request, env }) {
  return Sessao.com(env, request, 'secretaria', async (s) => SecretariaService.adicionarFeriado(s, await lerJson(request)));
}

// DELETE /api/secretaria/feriados?dia=
export async function onRequestDelete({ request, env }) {
  const dia = new URL(request.url).searchParams.get('dia');
  return Sessao.com(env, request, 'secretaria', (s) => SecretariaService.removerFeriado(s, dia));
}

export const onRequest = metodoNaoPermitido;
