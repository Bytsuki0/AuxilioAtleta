import LeiService from '../../../backend/services/leiService.js';
import { metodoNaoPermitido } from '../../../backend/http.js';

// GET /api/leis/arquivo?id=1 (o PDF da lei)
export async function onRequestGet({ request, env }) {
  return LeiService.arquivo(env, new URL(request.url).searchParams.get('id'));
}

// HEAD /api/leis/arquivo?id=1 (o pop-up confere se o PDF existe antes de mostrar)
export async function onRequestHead({ request, env }) {
  return LeiService.arquivo(env, new URL(request.url).searchParams.get('id'), 'HEAD');
}

//Qualquer outro método
export const onRequest = metodoNaoPermitido;