import { clienteAdmin } from '../../../backend/db/supabase.js';
import PrazosService from '../../../backend/services/prazosService.js';
import { avisarSituacao } from '../../../backend/avisos.js';
import { json, erro, falha, metodoNaoPermitido } from '../../../backend/http.js';

// Compara sem vazar o tamanho nem a posição do primeiro caractere diferente
function igual(a, b) {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  let d = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) d |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return d === 0;
}

// POST /api/interno/prazos: job diário (Worker com Cron Trigger, workers/prazos).
// Exige Authorization: Bearer <PRAZOS_SEGREDO> (segredo só nos segredos da Cloudflare).
export async function onRequestPost({ request, env, waitUntil }) {
  const segredo = env.PRAZOS_SEGREDO;
  const enviado = (request.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!segredo || segredo.length < 32 || !igual(enviado, segredo)) return erro(401, 'NAO_AUTORIZADO', 'Não autorizado.');
  try {
    const db = clienteAdmin(env);
    const mudou = await PrazosService.rodar(db);
    const origem = new URL(request.url).origin;
    waitUntil(Promise.all(mudou.map((m) => avisarSituacao(env, db, m.id, { origem }))));
    return json(200, { mudou });
  } catch (e) {
    return falha('prazos', 'rodar o job diário', e);
  }
}

export const onRequest = metodoNaoPermitido;
