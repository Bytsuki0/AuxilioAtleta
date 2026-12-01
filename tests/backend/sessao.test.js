import { describe, it } from "node:test";
import assert from "node:assert/strict";
import Sessao, { authDoSupabase } from "../../backend/sessao.js";
import { json } from "../../backend/http.js";

// Auth falso: tokens válidos -> claims; refresh válidos -> sessão nova; `fora` simula o Auth fora do ar
function authFalso({ tokens = {}, refresh = {}, fora = false } = {}) {
  const indisponivel = { name: "AuthRetryableFetchError", status: 0, message: "fetch failed" };
  return {
    renovacoes: 0,
    async conferir(token) {
      if (fora) return { data: null, error: indisponivel };
      return tokens[token] ? { data: { claims: tokens[token] }, error: null } : { data: null, error: { name: "AuthInvalidJwtError", status: 400 } };
    },
    async renovar(r) {
      this.renovacoes++;
      if (fora) return { data: { session: null }, error: indisponivel };
      const s = refresh[r];
      if (!s) return { data: { session: null }, error: { name: "AuthApiError", status: 400, code: "refresh_token_not_found" } };
      tokens[s.access_token] = s.claims;
      return { data: { session: s }, error: null };
    },
    db: (token) => ({ token }),
    async encerrar() { this.encerrado = true; },
  };
}

const pedido = (cookies = "") => new Request("http://localhost/api/teste", { headers: cookies ? { Cookie: cookies } : {} });
const ATLETA = { sub: "aaaa", email: "a@x.com", aal: "aal1" };
const ADMIN_AAL1 = { sub: "ffff", email: "s@x.com", app_role: "admin", aal: "aal1" };
const ADMIN_AAL2 = { ...ADMIN_AAL1, aal: "aal2" };
const NOVA = { access_token: "novo", refresh_token: "r2", expires_in: 3600, claims: ATLETA };
const ok = (s) => json(200, { id: s.id, papel: s.papel, aal: s.aal, db: s.db.token });
const corpo = async (res) => res.json();
const cookies = (res) => res.headers.getSetCookie();

describe("Sessao.com", () => {
  it("token válido: entrega id, papel, nível e o cliente do banco, sem mexer nos cookies", async () => {
    const auth = authFalso({ tokens: { t1: ATLETA } });
    const res = await Sessao.com({}, pedido("sb_access=t1; sb_refresh=r1"), "logado", ok, auth);
    assert.equal(res.status, 200);
    assert.deepEqual(await corpo(res), { id: "aaaa", papel: "atleta", aal: "aal1", db: "t1" });
    assert.deepEqual(cookies(res), []);
    assert.equal(auth.renovacoes, 0);
  });

  it("access vencido: renova uma vez e a resposta leva os cookies novos", async () => {
    const auth = authFalso({ refresh: { r1: NOVA } });
    const res = await Sessao.com({}, pedido("sb_access=velho; sb_refresh=r1"), "logado", ok, auth);
    assert.equal(res.status, 200);
    assert.equal((await corpo(res)).db, "novo");
    const c = cookies(res);
    assert.ok(c.some((x) => x.startsWith("sb_access=novo;") && x.includes("Max-Age=3600") && x.includes("HttpOnly")));
    assert.ok(c.some((x) => x.startsWith("sb_refresh=r2;")));
  });

  it("sessão renovada não sobrescreve a que a ação gravou (verificação em duas etapas)", async () => {
    const auth = authFalso({ refresh: { r1: NOVA } });
    const acao = (s) => Sessao.gravar(json(200, { token: s.token }), { access_token: "aal2", refresh_token: "r3", expires_in: 3600 });
    const res = await Sessao.com({}, pedido("sb_access=velho; sb_refresh=r1"), "qualquer", acao, auth);
    assert.equal((await corpo(res)).token, "novo");
    assert.deepEqual(cookies(res).map((c) => c.split(";")[0]), ["sb_access=aal2", "sb_refresh=r3"]);
  });

  it("refresh inválido: 401 e apaga os cookies", async () => {
    const res = await Sessao.com({}, pedido("sb_access=velho; sb_refresh=ruim"), "logado", ok, authFalso());
    assert.equal(res.status, 401);
    assert.equal((await corpo(res)).erro.codigo, "NAO_AUTENTICADO");
    assert.ok(cookies(res).every((x) => x.includes("Max-Age=0")));
    assert.equal(cookies(res).length, 2);
  });

  it("sem cookie nenhum: 401", async () => {
    const res = await Sessao.com({}, pedido(), "logado", ok, authFalso());
    assert.equal(res.status, 401);
  });

  it("Auth fora do ar: 503 e NÃO apaga os cookies (ninguém é deslogado)", async () => {
    const res = await Sessao.com({}, pedido("sb_access=t1; sb_refresh=r1"), "logado", ok, authFalso({ fora: true }));
    assert.equal(res.status, 503);
    assert.equal((await corpo(res)).erro.codigo, "SERVICO_INDISPONIVEL");
    assert.deepEqual(cookies(res), []);
  });

  it("a ação lança erro depois de renovar: 500, mas os cookies novos vão junto", async () => {
    const res = await Sessao.com({}, pedido("sb_refresh=r1"), "logado", async () => { throw new Error("quebrou"); }, authFalso({ refresh: { r1: NOVA } }));
    assert.equal(res.status, 500);
    assert.ok(cookies(res).some((x) => x.startsWith("sb_access=novo;")));
  });

  it("nível secretaria: admin com aal1 recebe MFA_NECESSARIO; com aal2 passa", async () => {
    const auth = authFalso({ tokens: { a1: ADMIN_AAL1, a2: ADMIN_AAL2 } });
    const r1 = await Sessao.com({}, pedido("sb_access=a1"), "secretaria", ok, auth);
    assert.equal(r1.status, 403);
    assert.equal((await corpo(r1)).erro.codigo, "MFA_NECESSARIO");
    const r2 = await Sessao.com({}, pedido("sb_access=a2"), "secretaria", ok, auth);
    assert.equal(r2.status, 200);
    assert.deepEqual(await corpo(r2), { id: "ffff", papel: "secretaria", aal: "aal2", db: "a2" });
  });

  it("nível secretaria: atleta recebe SEM_PERMISSAO", async () => {
    const res = await Sessao.com({}, pedido("sb_access=t1"), "secretaria", ok, authFalso({ tokens: { t1: ATLETA } }));
    assert.equal(res.status, 403);
    assert.equal((await corpo(res)).erro.codigo, "SEM_PERMISSAO");
  });

  it("nível logado: conta da Secretaria não age como atleta", async () => {
    const res = await Sessao.com({}, pedido("sb_access=a2"), "logado", ok, authFalso({ tokens: { a2: ADMIN_AAL2 } }));
    assert.equal(res.status, 403);
    assert.equal((await corpo(res)).erro.codigo, "SEM_PERMISSAO");
  });

  it("sem app_role no token (hook desligado): é atleta, nunca Secretaria", async () => {
    const semHook = { sub: "ffff", email: "s@x.com", aal: "aal2" };
    const auth = authFalso({ tokens: { s: semHook } });
    assert.equal((await Sessao.com({}, pedido("sb_access=s"), "secretaria", ok, auth)).status, 403);
    assert.equal((await corpo(await Sessao.com({}, pedido("sb_access=s"), "qualquer", ok, auth))).papel, "atleta");
  });

  it("nível qualquer: aceita admin ainda sem a verificação em duas etapas", async () => {
    const res = await Sessao.com({}, pedido("sb_access=a1"), "qualquer", ok, authFalso({ tokens: { a1: ADMIN_AAL1 } }));
    assert.equal(res.status, 200);
    assert.deepEqual(await corpo(res), { id: "ffff", papel: "secretaria", aal: "aal1", db: "a1" });
  });

  it("nível desconhecido é erro de programação", async () => {
    await assert.rejects(() => Sessao.com({}, pedido("sb_access=t1"), "admin", ok, authFalso({ tokens: { t1: ATLETA } })));
  });
});

describe("adaptador do Supabase", () => {
  it("cookie adulterado ('a.b.c' que não é base64) vira token inválido, não exceção", async () => {
    const auth = authDoSupabase({ SUPABASE_URL: "https://exemplo.supabase.co", SUPABASE_PUBLISHABLE_KEY: "sb_publishable_teste" });
    const r = await auth.conferir("lixo.lixo.lixo");
    assert.equal(r.data, null);
    assert.equal(r.error.status, 400);
  });
});

describe("Sessao.gravar, apagar e encerrar", () => {
  it("gravar escreve os dois cookies HttpOnly, Secure e SameSite=Lax", () => {
    const c = cookies(Sessao.gravar(json(200, {}), { access_token: "a", refresh_token: "r", expires_in: 3600 }));
    assert.equal(c.length, 2);
    for (const x of c) assert.match(x, /; Path=\/; HttpOnly; Secure; SameSite=Lax$/);
  });

  it("encerrar apaga os cookies mesmo se o Auth falhar", async () => {
    const auth = { async encerrar() { throw new Error("Auth fora"); } };
    const res = await Sessao.encerrar({}, pedido("sb_access=a; sb_refresh=r"), json(200, {}), auth);
    assert.equal(res.status, 200);
    assert.ok(cookies(res).every((x) => x.includes("Max-Age=0")));
  });
});
