import Sessao from '../../../backend/sessao.js';
import SecretariaService from '../../../backend/services/secretariaService.js';
import { lerJson, metodoNaoPermitido } from '../../../backend/http.js';

// PUT /api/secretaria/verba: { ano, verba_total }
export async function onRequestPut({ request, env }) {
  return Sessao.com(env, request, 'secretaria', async (s) => SecretariaService.definirVerba(s, await lerJson(request)));
}

export const onRequest = metodoNaoPermitido;
