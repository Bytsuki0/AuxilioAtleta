import { json, erro, falha } from '../http.js';
import Sessao from '../sessao.js';

/**
 * Verificação em duas etapas da Secretaria (ADR-06, Q38): aplicativo
 * autenticador (TOTP). No primeiro acesso ela cadastra o aplicativo (QR code);
 * depois, a cada login, digita o código. Só com o código confirmado a sessão
 * passa a `aal2`, e só com `aal2` as rotas e as políticas do banco liberam o acesso.
 *
 * Fala com o Supabase Auth pela API REST com o token de quem está logado
 * (o supabase-js só faz isso com a sessão inteira guardada no cliente).
 */

const NOME_DO_FATOR = 'Auxílio Atleta';

/** Adaptador de produção: endpoints de MFA do Supabase Auth. */
export function mfaDoSupabase(env) {
  const base = `${env.SUPABASE_URL}/auth/v1`;
  async function chamar(token, method, caminho, corpo) {
    let r;
    try {
      r = await fetch(base + caminho, {
        method,
        headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: corpo === undefined ? undefined : JSON.stringify(corpo),
      });
    } catch (e) {
      return { data: null, error: { status: 0, message: e?.message } };
    }
    const dados = await r.json().catch(() => null);
    if (r.ok) return { data: dados, error: null };
    return { data: null, error: { status: r.status, code: dados?.error_code ?? dados?.code, message: dados?.msg ?? dados?.message } };
  }
  return {
    async fatores(token) {
      const r = await chamar(token, 'GET', '/user');
      return r.error ? r : { data: r.data?.factors ?? [], error: null };
    },
    cadastrar: (token) => chamar(token, 'POST', '/factors', { factor_type: 'totp', friendly_name: NOME_DO_FATOR, issuer: NOME_DO_FATOR }),
    remover: (token, fator) => chamar(token, 'DELETE', `/factors/${encodeURIComponent(fator)}`),
    desafiar: (token, fator) => chamar(token, 'POST', `/factors/${encodeURIComponent(fator)}/challenge`, {}),
    verificar: (token, fator, desafio, codigo) =>
      chamar(token, 'POST', `/factors/${encodeURIComponent(fator)}/verify`, { challenge_id: desafio, code: codigo }),
  };
}

const totp = (fatores, status) => fatores.filter((f) => (f.factor_type ?? f.type) === 'totp' && f.status === status);

class MfaService {
  /**
   * GET /api/secretaria/sessao: quem está logado e em que passo da verificação.
   * `mfa`: 'ok' (aal2), 'verificar' (já tem o aplicativo: digitar o código) ou 'cadastrar' (primeiro acesso).
   */
  static async situacao(sessao, mfa) {
    if (sessao.papel !== 'secretaria') return this.semPermissao();
    let passo = 'ok';
    if (sessao.aal !== 'aal2') {
      const { data, error } = await mfa.fatores(sessao.token);
      if (error) return falha('mfa', 'consultar a verificação em duas etapas', error);
      passo = totp(data, 'verified').length ? 'verificar' : 'cadastrar';
    }
    return json(200, { id: sessao.id, email: sessao.email, papel: sessao.papel, aal: sessao.aal, mfa: passo });
  }

  // POST /api/secretaria/mfa/cadastrar: novo aplicativo autenticador (QR code e chave para digitar)
  static async cadastrar(sessao, mfa) {
    if (sessao.papel !== 'secretaria') return this.semPermissao();
    const { data, error } = await mfa.fatores(sessao.token);
    if (error) return falha('mfa', 'consultar a verificação em duas etapas', error);
    if (totp(data, 'verified').length) {
      return erro(409, 'MFA_JA_CADASTRADO', 'O aplicativo autenticador já está cadastrado. Digite o código dele.');
    }
    // cadastro começado e não confirmado: recomeça do zero (o nome do fator é único)
    for (const f of totp(data, 'unverified')) await mfa.remover(sessao.token, f.id);

    const novo = await mfa.cadastrar(sessao.token);
    if (novo.error?.status === 429) return this.muitasTentativas();
    if (novo.error) return falha('mfa', 'cadastrar o aplicativo autenticador', novo.error);
    return json(201, { fator: novo.data.id, qr_code: novo.data.totp?.qr_code, segredo: novo.data.totp?.secret, uri: novo.data.totp?.uri });
  }

  // POST /api/secretaria/mfa/verificar: { codigo, fator? } confere o código e grava a sessão aal2
  static async verificar(sessao, dados, mfa) {
    if (sessao.papel !== 'secretaria') return this.semPermissao();
    const codigo = String(dados?.codigo ?? '').replace(/\D/g, '');
    if (codigo.length !== 6) return erro(422, 'DADOS_INVALIDOS', 'Digite os 6 números do aplicativo autenticador.', ['codigo']);

    let fator = typeof dados?.fator === 'string' ? dados.fator : null;
    if (!fator) {
      const { data, error } = await mfa.fatores(sessao.token);
      if (error) return falha('mfa', 'consultar a verificação em duas etapas', error);
      fator = (totp(data, 'verified')[0] ?? totp(data, 'unverified')[0])?.id ?? null;
    }
    if (!fator) return erro(409, 'MFA_NAO_CADASTRADO', 'Cadastre o aplicativo autenticador primeiro.');

    const desafio = await mfa.desafiar(sessao.token, fator);
    if (desafio.error?.status === 429) return this.muitasTentativas();
    if (desafio.error?.status === 404) return erro(409, 'MFA_NAO_CADASTRADO', 'Cadastre o aplicativo autenticador primeiro.');
    if (desafio.error) return falha('mfa', 'começar a verificação', desafio.error);

    const r = await mfa.verificar(sessao.token, fator, desafio.data.id, codigo);
    if (r.error?.status === 429) return this.muitasTentativas();
    if (r.error && (r.error.code === 'mfa_verification_failed' || r.error.status === 400 || r.error.status === 422)) {
      return erro(400, 'CODIGO_INVALIDO', 'Código inválido ou vencido. Confira o relógio do celular e tente o código novo.');
    }
    if (r.error) return falha('mfa', 'conferir o código', r.error);
    return Sessao.gravar(json(200, { aal: 'aal2' }), r.data);
  }

  static semPermissao() {
    return erro(403, 'SEM_PERMISSAO', 'Esta conta não é da Secretaria.');
  }

  static muitasTentativas() {
    return erro(429, 'MUITAS_TENTATIVAS', 'Muitas tentativas. Aguarde um pouco.');
  }
}

export default MfaService;
