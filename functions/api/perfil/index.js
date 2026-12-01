import { lerJson, metodoNaoPermitido } from '../../../backend/http.js';
import Sessao from '../../../backend/sessao.js';
import PerfilService from '../../../backend/services/perfilService.js';

// GET /api/perfil (atleta): o próprio cadastro
export async function onRequestGet({ request, env }) {
  return Sessao.com(env, request, 'logado', (sessao) => PerfilService.ver(sessao));
}

// PUT /api/perfil (atleta): salva o cadastro (sem CPF, e-mail e senha)
export async function onRequestPut({ request, env }) {
  return Sessao.com(env, request, 'logado', async (sessao) => PerfilService.atualizar(sessao, await lerJson(request)));
}

// Qualquer outro método
export const onRequest = metodoNaoPermitido;
