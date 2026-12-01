import Sessao from '../../../backend/sessao.js';
import PdfService from '../../../backend/services/pdfService.js';
import { metodoNaoPermitido } from '../../../backend/http.js';

// GET /api/solicitacoes/formulario?id=&anexo=I|III|IV: o formulário preenchido, para assinar (Q48)
export async function onRequestGet({ request, env }) {
  const q = new URL(request.url).searchParams;
  return Sessao.com(env, request, 'logado', (s) => PdfService.formulario(s, q.get('id'), q.get('anexo')));
}

export const onRequest = metodoNaoPermitido;
