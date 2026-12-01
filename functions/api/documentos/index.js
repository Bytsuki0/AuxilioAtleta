import { lerJson, metodoNaoPermitido } from '../../../backend/http.js';
import Sessao from '../../../backend/sessao.js';
import DocumentoService from '../../../backend/services/documentoService.js';

// GET /api/documentos?pessoa=&auxilio= (atleta): lista sem o conteúdo
export async function onRequestGet({ request, env }) {
  const q = new URL(request.url).searchParams;
  return Sessao.com(env, request, 'logado', (sessao) =>
    DocumentoService.listar(sessao, { pessoa: q.get('pessoa') ?? undefined, auxilio: q.get('auxilio') ?? undefined }));
}

// POST /api/documentos (atleta): { categoria, arquivo, pessoa?, auxilio? }
export async function onRequestPost({ request, env }) {
  return Sessao.com(env, request, 'logado', async (sessao) => DocumentoService.enviar(sessao, await lerJson(request)));
}

// DELETE /api/documentos?id= (atleta)
export async function onRequestDelete({ request, env }) {
  const id = new URL(request.url).searchParams.get('id');
  return Sessao.com(env, request, 'logado', (sessao) => DocumentoService.excluir(sessao, id));
}

// Qualquer outro método
export const onRequest = metodoNaoPermitido;
