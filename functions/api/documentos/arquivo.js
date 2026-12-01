import { metodoNaoPermitido } from '../../../backend/http.js';
import Sessao from '../../../backend/sessao.js';
import DocumentoService from '../../../backend/services/documentoService.js';

// GET /api/documentos/arquivo?id=: o conteúdo em base64. Qualquer sessão: o RLS
// deixa o dono e a Secretaria com aal2; para o resto, o documento não existe.
export async function onRequestGet({ request, env }) {
  const id = new URL(request.url).searchParams.get('id');
  return Sessao.com(env, request, 'qualquer', (sessao) => DocumentoService.baixar(sessao, id));
}

// Qualquer outro método
export const onRequest = metodoNaoPermitido;
