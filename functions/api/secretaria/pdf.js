import Sessao from '../../../backend/sessao.js';
import PdfService from '../../../backend/services/pdfService.js';
import { metodoNaoPermitido } from '../../../backend/http.js';

// GET /api/secretaria/pdf?id=: o PDF único do pedido, na ordem do checklist da SESPP (S05)
export async function onRequestGet({ request, env }) {
  const id = new URL(request.url).searchParams.get('id');
  return Sessao.com(env, request, 'secretaria', (s) => PdfService.unico(s, id));
}

export const onRequest = metodoNaoPermitido;
