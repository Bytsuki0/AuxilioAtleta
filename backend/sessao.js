/**
 * Sessão: quem está logado, com que papel e nível de verificação.
 *
 * É o único lugar que lê e grava os cookies HttpOnly `sb_access` e
 * `sb_refresh`, confere o token, renova a sessão e decide o nível de acesso.
 * As decisões estão no plano do MVP (Fase 1, candidato A da revisão de
 * arquitetura) e os termos no GLOSSARY.md.
 *
 *   return Sessao.com(env, request, 'logado', async (sessao) => ...);
 *
 * Níveis:
 *   'logado'     sessão de atleta (conta da Secretaria recebe 403)
 *   'secretaria' papel secretaria e verificação em duas etapas (aal2)
 *   'qualquer'   qualquer sessão válida, de qualquer papel e nível; só para
 *                /api/auth/sessao e para os passos da verificação em duas etapas
 * Rota pública não chama a Sessão.
 *
 * A `sessao` entregue à ação: { id, email, papel, aal, db, token }. `db` é o
 * cliente do Supabase agindo como a pessoa (o RLS vale); `token` é o access
 * token, só para os passos da verificação em duas etapas (MfaService).
 */

import { erro, falha } from './http.js';
import { clientePublico, clienteDoUsuario } from './db/supabase.js';

const ACCESS = 'sb_access';
const REFRESH = 'sb_refresh';
const TRINTA_DIAS = 60 * 60 * 24 * 30;

/** Adaptador de produção: o Supabase Auth (o token é conferido localmente pela chave pública). */
export function authDoSupabase(env) {
  const auth = clientePublico(env).auth;
  return {
    // Cookie adulterado (ex.: "a.b.c" que não é base64) faz o getClaims lançar em vez de
    // devolver erro: conta como token inválido, para tentar o refresh em vez de dar 500
    async conferir(token) {
      try {
        return await auth.getClaims(token);
      } catch (e) {
        return { data: null, error: { name: 'TokenIlegivel', status: 400, message: e?.message } };
      }
    },
    renovar: (refresh) => auth.refreshSession({ refresh_token: refresh }),
    async encerrar(access, refresh) {
      const { error } = await auth.setSession({ access_token: access, refresh_token: refresh });
      if (!error) await auth.signOut({ scope: 'local' });
    },
    db: (token) => clienteDoUsuario(env, token),
  };
}

// Auth fora do ar (rede, 5xx) é diferente de token ruim: não desloga ninguém
const authIndisponivel = (error) =>
  error?.name === 'AuthRetryableFetchError' || error?.status === 0 || error?.status >= 500;

function lerCookie(request, nome) {
  const cookies = request.headers.get('Cookie') ?? '';
  return cookies.split(/;\s*/).find((c) => c.startsWith(`${nome}=`))?.slice(nome.length + 1) || null;
}

function cookie(nome, valor, segundos) {
  return `${nome}=${valor}; Max-Age=${segundos}; Path=/; HttpOnly; Secure; SameSite=Lax`;
}

/** Papel pelo `app_role` do token (hook). Sem o claim, é atleta: nunca se presume Secretaria. */
function papelDe(claims) {
  return claims?.app_role === 'admin' ? 'secretaria' : 'atleta';
}

function semPermissao() {
  return erro(403, 'SEM_PERMISSAO', 'Você não tem permissão para isso.');
}

class Sessao {
  /**
   * Roda `acao(sessao)` para quem tem o `nivel`. A resposta sai sempre com os
   * cookies certos: renovados (até num 500), apagados (sessão inválida) ou intactos.
   */
  static async com(env, request, nivel, acao, auth = authDoSupabase(env)) {
    const lida = await this.ler(request, auth);
    if (lida.indisponivel) return erro(503, 'SERVICO_INDISPONIVEL', 'Não foi possível conferir sua sessão. Tente de novo.');
    if (!lida.claims) return this.apagar(erro(401, 'NAO_AUTENTICADO', 'Faça login.'));

    const papel = papelDe(lida.claims);
    const aal = lida.claims.aal === 'aal2' ? 'aal2' : 'aal1';
    let resposta;
    if (nivel === 'logado' && papel !== 'atleta') resposta = semPermissao();
    else if (nivel === 'secretaria' && papel !== 'secretaria') resposta = semPermissao();
    else if (nivel === 'secretaria' && aal !== 'aal2') {
      resposta = erro(403, 'MFA_NECESSARIO', 'Confirme o código do aplicativo autenticador para continuar.');
    } else if (!['logado', 'secretaria', 'qualquer'].includes(nivel)) {
      throw new Error(`Nível de acesso desconhecido: ${nivel}`);
    } else {
      const sessao = { id: lida.claims.sub, email: lida.claims.email ?? null, papel, aal, db: auth.db(lida.token), token: lida.token };
      try {
        resposta = await acao(sessao);
      } catch (e) {
        resposta = falha('sessao', 'concluir a operação', e);
      }
    }
    // a ação pode ter gravado uma sessão nova (verificação em duas etapas): essa vale mais que a renovada
    const gravouOutra = (resposta.headers.get('Set-Cookie') ?? '').includes(`${ACCESS}=`);
    return lida.renovada && !gravouOutra ? this.gravar(resposta, lida.renovada) : resposta;
  }

  /** Lê os cookies e confere o token; renova uma vez se o access venceu. */
  static async ler(request, auth) {
    const access = lerCookie(request, ACCESS);
    if (access) {
      const { data, error } = await auth.conferir(access);
      if (data?.claims) return { claims: data.claims, token: access };
      if (authIndisponivel(error)) return { indisponivel: true };
    }

    const refresh = lerCookie(request, REFRESH);
    if (!refresh) return {};
    const { data, error } = await auth.renovar(refresh);
    if (authIndisponivel(error)) return { indisponivel: true };
    const session = data?.session;
    if (!session) return {};

    const conferido = await auth.conferir(session.access_token);
    if (!conferido.data?.claims) return authIndisponivel(conferido.error) ? { indisponivel: true } : {};
    return { claims: conferido.data.claims, token: session.access_token, renovada: session };
  }

  /** Grava a sessão nova nos cookies (login, confirmação, nova senha, verificação em duas etapas). */
  static gravar(resposta, session) {
    resposta.headers.append('Set-Cookie', cookie(ACCESS, session.access_token, session.expires_in));
    resposta.headers.append('Set-Cookie', cookie(REFRESH, session.refresh_token, TRINTA_DIAS));
    return resposta;
  }

  /** Apaga os cookies da sessão. */
  static apagar(resposta) {
    resposta.headers.append('Set-Cookie', cookie(ACCESS, '', 0));
    resposta.headers.append('Set-Cookie', cookie(REFRESH, '', 0));
    return resposta;
  }

  /** Sai: encerra a sessão no Auth (se der) e apaga os cookies de qualquer jeito. */
  static async encerrar(env, request, resposta, auth = authDoSupabase(env)) {
    const access = lerCookie(request, ACCESS);
    const refresh = lerCookie(request, REFRESH);
    if (access && refresh) {
      try {
        await auth.encerrar(access, refresh);
      } catch (e) {
        console.error('[sessao] encerrar no Auth:', e?.message);
      }
    }
    return this.apagar(resposta);
  }
}

export default Sessao;
