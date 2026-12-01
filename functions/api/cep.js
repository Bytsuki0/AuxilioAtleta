import CepService from '../../backend/services/cepService.js';
import { metodoNaoPermitido } from '../../backend/http.js';

// GET /api/cep?cep=37950001
export async function onRequestGet({ request }) {
  return CepService.consultar(new URL(request.url).searchParams.get('cep'));
}

//Qualquer outro método
export const onRequest = metodoNaoPermitido;