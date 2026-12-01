import { metodoNaoPermitido } from '../../../backend/http.js';
import Sessao from '../../../backend/sessao.js';
import PerfilService from '../../../backend/services/perfilService.js';

// GET /api/perfil/exportar (atleta): baixar os meus dados (LGPD art. 18)
export async function onRequestGet({ request, env }) {
  return Sessao.com(env, request, 'logado', (sessao) => PerfilService.exportar(sessao));
}

// Qualquer outro método
export const onRequest = metodoNaoPermitido;
