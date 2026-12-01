import { erro, lerJson, metodoNaoPermitido } from '../../backend/http.js';
import Sessao from '../../backend/sessao.js';
import EscolaridadeService from '../../backend/services/escolaridadeService.js';

export async function onRequest({ request, env }) {
  const { method } = request;
  const id = new URL(request.url).searchParams.get('id');

  if (id && !/^\d+$/.test(id)) return erro(400, 'ID_INVALIDO', 'Id inválido.');

  // GET /api/escolaridades (público)
  if (method === 'GET' && !id) return EscolaridadeService.listar(env);

  // GET /api/escolaridades?id (público)
  if (method === 'GET') return EscolaridadeService.buscar(env, id);

  // POST /api/escolaridades (Secretaria)
  if (method === 'POST' && !id) {
    return Sessao.com(env, request, 'secretaria', async (s) => EscolaridadeService.inserir(s.db, await lerJson(request)));
  }

  // PUT /api/escolaridades?id (Secretaria)
  if (method === 'PUT' && id) {
    return Sessao.com(env, request, 'secretaria', async (s) => EscolaridadeService.atualizar(s.db, id, await lerJson(request)));
  }

  // DELETE /api/escolaridades?id (Secretaria)
  if (method === 'DELETE' && id) {
    return Sessao.com(env, request, 'secretaria', (s) => EscolaridadeService.excluir(s.db, id));
  }

  return metodoNaoPermitido();
}
