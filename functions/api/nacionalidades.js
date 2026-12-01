import NacionalidadeService from '../../backend/services/nacionalidadeService.js';
import Sessao from '../../backend/sessao.js';
import { erro, lerJson, metodoNaoPermitido } from '../../backend/http.js';

export async function onRequest({ request, env }) {
  const { method } = request;
  const id = new URL(request.url).searchParams.get('id');
  if (id && !/^[1-9]\d*$/.test(id)) return erro(400, 'ID_INVALIDO', 'Id inválido.');

  // GET /api/nacionalidades (público)
  if (method === 'GET' && !id) return NacionalidadeService.listar(env);

  // POST /api/nacionalidades (Secretaria): { nacionalidade }
  if (method === 'POST' && !id) {
    return Sessao.com(env, request, 'secretaria', async (s) => NacionalidadeService.inserir(s.db, await lerJson(request)));
  }

  // PUT /api/nacionalidades?id= (Secretaria)
  if (method === 'PUT' && id) {
    return Sessao.com(env, request, 'secretaria', async (s) => NacionalidadeService.atualizar(s.db, id, await lerJson(request)));
  }

  // DELETE /api/nacionalidades?id= (Secretaria)
  if (method === 'DELETE' && id) {
    return Sessao.com(env, request, 'secretaria', (s) => NacionalidadeService.excluir(s.db, id));
  }

  return metodoNaoPermitido();
}
