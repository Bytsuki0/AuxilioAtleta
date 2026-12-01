/**
 * Cloudflare Turnstile (verificação de que é uma pessoa) no cadastro, na
 * conferência do passo 1, no login e na recuperação de senha.
 *
 * Liga sozinho quando as DUAS chaves existem:
 *   TURNSTILE_SITE_KEY   (pública: no .dev.vars ou nas variáveis do Pages)
 *   TURNSTILE_SECRET_KEY (segredo: no terminal com $env: ou nos segredos do Pages; nunca em arquivo)
 * Com só uma delas, fica desligado: assim o front e a API nunca ficam fora de acordo.
 * Para testar em localhost, a Cloudflare tem chaves de teste públicas
 * (https://developers.cloudflare.com/turnstile/troubleshooting/testing/).
 */

import { erro } from './http.js';

const VERIFICAR = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

export function turnstileLigado(env) {
  return Boolean(env?.TURNSTILE_SITE_KEY && env?.TURNSTILE_SECRET_KEY);
}

/** A chave pública para o front, ou null se o Turnstile estiver desligado. */
export function chavePublica(env) {
  return turnstileLigado(env) ? env.TURNSTILE_SITE_KEY : null;
}

/**
 * Confere o token que o front mandou no campo `turnstile` do corpo.
 * Devolve null se passou (ou se está desligado) e a resposta de erro se não passou.
 * Se a Cloudflare não responder, recusa: é melhor tentar de novo do que abrir a porta.
 */
export async function conferirTurnstile(env, request, dados) {
  if (!turnstileLigado(env)) return null;

  const token = typeof dados?.turnstile === 'string' ? dados.turnstile : '';
  if (!token) return recusado();

  const corpo = new FormData();
  corpo.append('secret', env.TURNSTILE_SECRET_KEY);
  corpo.append('response', token);
  const ip = request.headers.get('CF-Connecting-IP');
  if (ip) corpo.append('remoteip', ip);

  try {
    const resposta = await fetch(VERIFICAR, { method: 'POST', body: corpo });
    const resultado = await resposta.json();
    return resultado?.success === true ? null : recusado();
  } catch (e) {
    console.error('[turnstile] sem resposta da Cloudflare:', e?.message);
    return erro(503, 'VERIFICACAO_INDISPONIVEL', 'Não foi possível confirmar que você não é um robô. Tente de novo.');
  }
}

function recusado() {
  return erro(403, 'VERIFICACAO_HUMANA', 'Confirme que você não é um robô e tente de novo.');
}
