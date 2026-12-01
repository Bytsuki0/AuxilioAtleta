import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { erro, erroDoBanco } from "../../backend/http.js";
import { origemPermitida, onRequest as middleware } from "../../functions/api/_middleware.js";
import { conferirTurnstile, chavePublica } from "../../backend/turnstile.js";
import EscolaridadeService from "../../backend/services/escolaridadeService.js";

const quieto = (fn) => async () => {
  const original = console.error;
  console.error = () => {};
  try { await fn(); } finally { console.error = original; }
};

describe("erroDoBanco", () => {
  it("mensagem das nossas funções (português, inicial maiúscula) vai para o usuário", async () => {
    const res = erroDoBanco({ code: "54000", message: "Limite de 5 dependentes por conta. Procure a Secretaria." });
    assert.equal(res.status, 429);
    assert.deepEqual((await res.json()).erro, { codigo: "LIMITE", mensagem: "Limite de 5 dependentes por conta. Procure a Secretaria." });
  });

  it("mensagem do Postgres (cita tabela e coluna) nunca vai", async () => {
    const res = erroDoBanco({ code: "23505", message: 'duplicate key value violates unique constraint "pessoa_rg_key"' });
    assert.equal(res.status, 409);
    assert.equal((await res.json()).erro.mensagem, "Já existe um cadastro com esses dados.");
    const rls = erroDoBanco({ code: "42501", message: "new row violates row-level security policy for table \"auxilio\"" });
    assert.equal(rls.status, 403);
    assert.equal((await rls.json()).erro.mensagem, "Você não tem permissão para isso.");
  });

  it("troca por código e código desconhecido vira 500", quieto(async () => {
    const troca = erro(409, "CPF_EM_USO", "x");
    assert.equal(erroDoBanco({ code: "23505", message: "x" }, { trocas: { "23505": troca } }), troca);
    const res = erroDoBanco({ code: "XX000", message: "algo" }, { acao: "salvar" });
    assert.equal(res.status, 500);
    assert.equal((await res.json()).erro.mensagem, "Não foi possível salvar.");
  }));
});

describe("Origin nos pedidos que alteram dados", () => {
  const pedido = (method, headers = {}) => new Request("https://auxilio.exemplo/api/x", { method, headers });

  it("GET passa sempre; POST do próprio site passa; de outro site, não", () => {
    assert.equal(origemPermitida(pedido("GET", { Origin: "https://mal.exemplo" })), true);
    assert.equal(origemPermitida(pedido("POST", { Origin: "https://auxilio.exemplo" })), true);
    assert.equal(origemPermitida(pedido("POST", { Origin: "https://mal.exemplo" })), false);
    assert.equal(origemPermitida(pedido("DELETE", { "Sec-Fetch-Site": "cross-site" })), false);
    assert.equal(origemPermitida(pedido("PUT", { "Sec-Fetch-Site": "same-origin" })), true);
    assert.equal(origemPermitida(pedido("POST")), true); // sem navegador (testes, curl)
  });

  it("o middleware responde 403 ORIGEM_INVALIDA sem chamar a rota", async () => {
    let chamou = false;
    const res = await middleware({ request: pedido("POST", { Origin: "https://mal.exemplo" }), next: async () => { chamou = true; } });
    assert.equal(res.status, 403);
    assert.equal((await res.json()).erro.codigo, "ORIGEM_INVALIDA");
    assert.equal(chamou, false);
  });
});

describe("Turnstile", () => {
  let fetchOriginal;
  beforeEach(() => { fetchOriginal = globalThis.fetch; });
  afterEach(() => { globalThis.fetch = fetchOriginal; });
  const req = new Request("https://auxilio.exemplo/api/auth/login", { method: "POST" });
  const LIGADO = { TURNSTILE_SITE_KEY: "site", TURNSTILE_SECRET_KEY: "segredo" };

  it("desligado sem as duas chaves: não confere nada", async () => {
    globalThis.fetch = async () => { throw new Error("não devia chamar"); };
    assert.equal(await conferirTurnstile({ TURNSTILE_SECRET_KEY: "s" }, req, {}), null);
    assert.equal(chavePublica({ TURNSTILE_SITE_KEY: "site" }), null);
    assert.equal(chavePublica(LIGADO), "site");
  });

  it("ligado: sem token é recusado; token aceito pela Cloudflare passa", async () => {
    assert.equal((await conferirTurnstile(LIGADO, req, {})).status, 403);
    globalThis.fetch = async (_url, init) => Response.json({ success: init.body.get("response") === "bom" });
    assert.equal(await conferirTurnstile(LIGADO, req, { turnstile: "bom" }), null);
    assert.equal((await conferirTurnstile(LIGADO, req, { turnstile: "ruim" })).status, 403);
  });

  it("Cloudflare sem resposta: recusa com 503", quieto(async () => {
    globalThis.fetch = async () => { throw new Error("rede"); };
    assert.equal((await conferirTurnstile(LIGADO, req, { turnstile: "t" })).status, 503);
  }));
});

describe("escolaridades da Secretaria (cliente da própria pessoa)", () => {
  // cliente falso do Supabase: só o que o EscolaridadeDb usa
  const db = (resultado) => {
    const q = { insert: () => q, update: () => q, delete: () => q, eq: () => q, select: () => q, single: async () => resultado, maybeSingle: async () => resultado };
    return { from: () => q };
  };

  it("descrição vazia ou longa: 422 sem tocar no banco", async () => {
    assert.equal((await EscolaridadeService.inserir(null, { descricao: " " })).status, 422);
    assert.equal((await EscolaridadeService.inserir(null, { descricao: "x".repeat(51) })).status, 422);
  });

  it("insere com o cliente recebido", async () => {
    const res = await EscolaridadeService.inserir(db({ data: { id_escolaridade: 9, descricao: "Técnico" }, error: null }), { descricao: " Técnico " });
    assert.equal(res.status, 201);
  });

  it("excluir em uso: 409 EM_USO; RLS recusou: 403", async () => {
    const emUso = await EscolaridadeService.excluir(db({ data: null, error: { code: "23503", message: "update or delete on table" } }), 1);
    assert.equal(emUso.status, 409);
    assert.equal((await emUso.json()).erro.codigo, "EM_USO");
    const rls = await EscolaridadeService.inserir(db({ data: null, error: { code: "42501", message: "new row violates row-level security" } }), { descricao: "X" });
    assert.equal(rls.status, 403);
  });
});
