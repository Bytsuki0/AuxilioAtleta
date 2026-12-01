import { lerJson, metodoNaoPermitido } from '../../backend/http.js';
import Sessao from '../../backend/sessao.js';
import PerfilService from '../../backend/services/perfilService.js';

// DELETE /api/conta (atleta): exclui a conta e o cadastro, com a senha de novo (LGPD art. 18)
export async function onRequestDelete({ request, env }) {
  const dados = await lerJson(request);
  const resposta = await Sessao.com(env, request, 'logado', (sessao) => PerfilService.excluirConta(env, sessao, dados));
  // conta excluída: a sessão acabou junto, os cookies saem
  return resposta.status === 200 ? Sessao.apagar(resposta) : resposta;
}

// Qualquer outro método
export const onRequest = metodoNaoPermitido;
