import { lerJson, metodoNaoPermitido } from '../../backend/http.js';
import Sessao from '../../backend/sessao.js';
import DependenteService from '../../backend/services/dependenteService.js';

// GET /api/dependentes (atleta): os meus dependentes
export async function onRequestGet({ request, env }) {
  return Sessao.com(env, request, 'logado', (sessao) => DependenteService.listar(sessao));
}

// POST /api/dependentes (atleta): cadastra um dependente
export async function onRequestPost({ request, env }) {
  return Sessao.com(env, request, 'logado', async (sessao) => DependenteService.criar(sessao, await lerJson(request)));
}

// PUT /api/dependentes?id=<id da pessoa> (atleta)
export async function onRequestPut({ request, env }) {
  const id = new URL(request.url).searchParams.get('id');
  return Sessao.com(env, request, 'logado', async (sessao) => DependenteService.atualizar(sessao, id, await lerJson(request)));
}

// DELETE /api/dependentes?id=<id da pessoa> (atleta)
export async function onRequestDelete({ request, env }) {
  const id = new URL(request.url).searchParams.get('id');
  return Sessao.com(env, request, 'logado', (sessao) => DependenteService.excluir(sessao, id));
}

// Qualquer outro método
export const onRequest = metodoNaoPermitido;
