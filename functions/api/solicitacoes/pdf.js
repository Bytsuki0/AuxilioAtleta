import Sessao from '../../../backend/sessao.js';
import PdfService from '../../../backend/services/pdfService.js';
import { metodoNaoPermitido } from '../../../backend/http.js';

// GET /api/solicitacoes/pdf?id=: o PDF completo do pedido, depois do envio (Q45, Q57)
export async function onRequestGet({ request, env }) {
  const id = new URL(request.url).searchParams.get('id');
  return Sessao.com(env, request, 'logado', (s) => PdfService.unico(s, id));
}

export const onRequest = metodoNaoPermitido;
