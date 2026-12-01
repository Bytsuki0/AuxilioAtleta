import LeiService from '../../../backend/services/leiService.js';
import Sessao from '../../../backend/sessao.js';
import { erro, lerJson, metodoNaoPermitido } from '../../../backend/http.js';

export async function onRequest({ request, env }) {
  const { method } = request;
  const id = new URL(request.url).searchParams.get('id');
  if (id && !/^[1-9]\d*$/.test(id)) return erro(400, 'ID_INVALIDO', 'Id inválido.');

  // GET /api/leis (público)
  if (method === 'GET' && !id) return LeiService.listar(env);

  // POST /api/leis (Secretaria): { titulo, numero?, descricao?, arquivo }
  if (method === 'POST' && !id) {
    return Sessao.com(env, request, 'secretaria', async (s) => LeiService.inserir(s.db, await lerJson(request)));
  }

  // PUT /api/leis?id= (Secretaria)
  if (method === 'PUT' && id) {
    return Sessao.com(env, request, 'secretaria', async (s) => LeiService.atualizar(s.db, id, await lerJson(request)));
  }

  // DELETE /api/leis?id= (Secretaria)
  if (method === 'DELETE' && id) {
    return Sessao.com(env, request, 'secretaria', (s) => LeiService.excluir(s.db, id));
  }

  return metodoNaoPermitido();
}
