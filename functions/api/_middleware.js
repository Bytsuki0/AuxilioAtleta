import { erro } from '../../backend/http.js';

const ALTERA = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * Pedido que altera dados só vale vindo do próprio site. O navegador manda
 * `Origin` (ou ao menos `Sec-Fetch-Site`) em todo POST/PUT/PATCH/DELETE; se
 * vier de outro site, é recusado. Sem nenhum dos dois, não é navegador
 * (testes, curl): passa, porque sem cookie de sessão não há o que roubar.
 */
export function origemPermitida(request) {
  if (!ALTERA.has(request.method)) return true;
  const origem = request.headers.get('Origin');
  if (origem) return origem === new URL(request.url).origin;
  const site = request.headers.get('Sec-Fetch-Site');
  return !site || site === 'same-origin' || site === 'none';
}

// Garante que toda resposta da /api seja JSON. Quando nenhuma rota responde,
// a Cloudflare devolve o index.html (GET) ou um 405 vazio (outros métodos):
// nos dois casos, a rota não existe
export async function onRequest({ request, next }) {
  if (!origemPermitida(request)) {
    return erro(403, 'ORIGEM_INVALIDA', 'Pedido recusado: ele não veio do site do Auxílio Atleta.');
  }

  let resposta;
  try {
    resposta = await next();
  } catch (e) {
    console.error('[api] erro não tratado:', e.message);
    return erro(500, 'ERRO_INTERNO', 'Erro interno. Tente de novo.');
  }

  // O 405 das nossas rotas vem em JSON e passa direto
  const tipo = resposta.headers.get('Content-Type') ?? '';
  if (!tipo.startsWith('application/json') && (resposta.status === 405 || tipo.startsWith('text/html'))) {
    return erro(404, 'ROTA_NAO_ENCONTRADA', 'Rota não encontrada.');
  }
  return resposta;
}
