import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { pathToFileURL } from "node:url";
import Sessao from "../../backend/sessao.js";

/**
 * Fase 11: integração das rotas. Para cada rota de `functions/api`, o nível de
 * acesso de cada método (o contrato de `docs/endpoints.md`):
 *   publico     não pede sessão
 *   logado      atleta (papel atleta)
 *   secretaria  papel admin e aal2
 *   qualquer    qualquer sessão; as da Secretaria recusam atleta na ação
 *   interno     Authorization: Bearer <PRAZOS_SEGREDO>
 * Testa sem login (401), com o papel errado (403), Secretaria sem a verificação
 * em duas etapas (403 MFA_NECESSARIO) e método que a rota não tem (405).
 * A sessão é simulada trocando `Sessao.ler`; nenhuma ação roda de verdade,
 * menos nas rotas "qualquer" da Secretaria, que recusam antes de ir ao banco.
 */
const ROTAS = {
  "auth/cadastro": { POST: "publico" },
  "auth/confirmar": { POST: "publico" },
  "auth/login": { POST: "publico" },
  "auth/logout": { POST: "publico" },
  "auth/novaSenha": { POST: "publico" },
  "auth/recuperar": { POST: "publico" },
  "auth/reenviar": { POST: "publico" },
  "auth/sessao": { GET: "qualquer" },
  "auth/verificar": { POST: "publico" },
  "cep": { GET: "publico" },
  "config": { GET: "publico" },
  "conta": { DELETE: "logado" },
  "dependentes": { GET: "logado", POST: "logado", PUT: "logado", DELETE: "logado" },
  "documentos/arquivo": { GET: "qualquer" },
  "documentos/index": { GET: "logado", POST: "logado", DELETE: "logado" },
  "escolaridades": { GET: "publico", POST: "secretaria", PUT: "secretaria", DELETE: "secretaria" },
  "health": { GET: "publico" },
  "interno/prazos": { POST: "interno" },
  "leis/arquivo": { GET: "publico", HEAD: "publico" },
  "leis/index": { GET: "publico", POST: "secretaria", PUT: "secretaria", DELETE: "secretaria" },
  "nacionalidades": { GET: "publico", POST: "secretaria", PUT: "secretaria", DELETE: "secretaria" },
  "perfil/exportar": { GET: "logado" },
  "perfil/index": { GET: "logado", PUT: "logado" },
  "prestacao/enviar": { POST: "logado" },
  "prestacao/index": { GET: "logado", PUT: "logado" },
  "prestacao/notas": { POST: "logado", DELETE: "logado" },
  "secretaria/configuracao": { PUT: "secretaria" },
  "secretaria/decisao": { POST: "secretaria" },
  "secretaria/devolucao": { POST: "secretaria" },
  "secretaria/encerrados": { GET: "secretaria" },
  "secretaria/feriados": { GET: "secretaria", POST: "secretaria", DELETE: "secretaria" },
  "secretaria/fila": { GET: "secretaria" },
  "secretaria/liberacao": { POST: "secretaria" },
  "secretaria/mfa/cadastrar": { POST: "qualquer-secretaria" },
  "secretaria/mfa/verificar": { POST: "qualquer-secretaria" },
  "secretaria/painel": { GET: "secretaria" },
  "secretaria/pdf": { GET: "secretaria" },
  "secretaria/prestacao/decisao": { POST: "secretaria" },
  "secretaria/prestacao/index": { GET: "secretaria" },
  "secretaria/prestacao/nota": { POST: "secretaria" },
  "secretaria/prestacoes": { GET: "secretaria" },
  "secretaria/sessao": { GET: "qualquer-secretaria" },
  "secretaria/solicitacao": { GET: "secretaria" },
  "secretaria/verba": { PUT: "secretaria" },
  "solicitacoes/corrigir": { POST: "logado" },
  "solicitacoes/curriculo": { POST: "logado", DELETE: "logado" },
  "solicitacoes/enviar": { POST: "logado" },
  "solicitacoes/formulario": { GET: "logado" },
  "solicitacoes/index": { GET: "logado", POST: "logado", PUT: "logado" },
  "solicitacoes/pdf": { GET: "logado" },
};

const PASTA = join(import.meta.dirname, "..", "..", "functions", "api");
const ENV = { SUPABASE_URL: "https://exemplo.supabase.co", SUPABASE_PUBLISHABLE_KEY: "sb_publishable_teste", PRAZOS_SEGREDO: "s".repeat(40) };
// Ids e campos que algumas rotas conferem antes da sessão
const QUERY = "?id=1&anexo=I&nota=1&dia=2027-01-01&secao=atleta&ano=2026";
const CADASTROS = new Set(["escolaridades", "nacionalidades", "leis/index"]);

function arquivos(dir) {
  return readdirSync(dir).flatMap((nome) => {
    const p = join(dir, nome);
    return statSync(p).isDirectory() ? arquivos(p) : nome.endsWith(".js") && nome !== "_middleware.js" ? [p] : [];
  });
}
const nomeDaRota = (p) => relative(PASTA, p).split(sep).join("/").replace(/\.js$/, "");

async function chamar(rota, metodo, headers = {}) {
  const mod = await import(pathToFileURL(join(PASTA, rota + ".js")).href);
  const handler = mod["onRequest" + metodo[0] + metodo.slice(1).toLowerCase()] ?? mod.onRequest;
  // nos cadastros (escolaridades, nacionalidades, leis), POST é sem id e PUT/DELETE com id
  const query = metodo === "POST" && CADASTROS.has(rota) ? QUERY.replace("id=1&", "") : QUERY;
  const url = "https://auxilio.exemplo/api/" + rota.replace(/\/index$/, "") + query;
  const temCorpo = !["GET", "HEAD", "DELETE"].includes(metodo);
  const request = new Request(url, { method: metodo, headers: { "Content-Type": "application/json", ...headers }, body: temCorpo ? "{}" : undefined });
  const pendentes = [];
  return handler({ request, env: ENV, waitUntil: (p) => pendentes.push(p), next: async () => new Response(null, { status: 404 }), params: {} });
}

// Sessão simulada: o que o token traria
const SESSOES = {
  atleta: { claims: { sub: "aaaaaaaa-0000-0000-0000-00000000000a", app_role: "atleta", aal: "aal1" }, token: "t" },
  secretariaAal1: { claims: { sub: "ffffffff-0000-0000-0000-00000000000f", app_role: "admin", aal: "aal1" }, token: "t" },
  secretaria: { claims: { sub: "ffffffff-0000-0000-0000-00000000000f", app_role: "admin", aal: "aal2" }, token: "t" },
};

let lerOriginal, sessaoAtual;
before(() => { lerOriginal = Sessao.ler; Sessao.ler = async () => sessaoAtual ?? {}; });
after(() => { Sessao.ler = lerOriginal; });

const codigo = async (r) => (await r.clone().json().catch(() => ({})))?.erro?.codigo;
const comSessao = (nome) => { sessaoAtual = nome ? SESSOES[nome] : null; };

describe("rotas: o mapa cobre todas", () => {
  it("toda rota de functions/api está na tabela, e toda rota da tabela existe", () => {
    const existentes = arquivos(PASTA).map(nomeDaRota).sort();
    assert.deepEqual(existentes, Object.keys(ROTAS).sort());
  });

  it("toda rota exporta onRequest (método que a rota não tem → 405)", async () => {
    for (const rota of Object.keys(ROTAS)) {
      const mod = await import(pathToFileURL(join(PASTA, rota + ".js")).href);
      assert.equal(typeof mod.onRequest, "function", rota);
      const sobra = ["GET", "POST", "PUT", "DELETE", "PATCH"].find((m) => !ROTAS[rota][m]);
      if (!sobra) continue;
      comSessao(null);
      const r = await chamar(rota, sobra);
      assert.equal(r.status, 405, `${sobra} ${rota}`);
    }
  });
});

const protegidas = Object.entries(ROTAS).flatMap(([rota, metodos]) =>
  Object.entries(metodos).filter(([, nivel]) => nivel !== "publico").map(([metodo, nivel]) => ({ rota, metodo, nivel })));

describe("rotas: sem login", () => {
  it("toda rota protegida responde 401 e apaga os cookies", async () => {
    comSessao(null);
    for (const { rota, metodo, nivel } of protegidas) {
      const r = await chamar(rota, metodo);
      assert.equal(r.status, 401, `${metodo} ${rota}`);
      if (nivel !== "interno") {
        assert.equal(await codigo(r), "NAO_AUTENTICADO", `${metodo} ${rota}`);
        assert.match(r.headers.get("Set-Cookie") ?? "", /sb_access=;/, `${metodo} ${rota}`);
      }
    }
  });

  it("job diário: segredo errado ou curto demais é 401, mesmo com sessão", async () => {
    comSessao("secretaria");
    assert.equal((await chamar("interno/prazos", "POST", { Authorization: "Bearer errado" })).status, 401);
    assert.equal((await chamar("interno/prazos", "POST", { Authorization: "Bearer " + "s".repeat(39) })).status, 401);
  });
});

describe("rotas: papel errado", () => {
  it("atleta nas rotas da Secretaria: 403 SEM_PERMISSAO", async () => {
    comSessao("atleta");
    for (const { rota, metodo, nivel } of protegidas.filter((x) => x.nivel.startsWith("secretaria") || x.nivel === "qualquer-secretaria")) {
      const r = await chamar(rota, metodo);
      assert.equal(r.status, 403, `${metodo} ${rota} (${nivel})`);
      assert.equal(await codigo(r), "SEM_PERMISSAO", `${metodo} ${rota}`);
    }
  });

  it("Secretaria nas rotas do atleta: 403 SEM_PERMISSAO", async () => {
    comSessao("secretaria");
    for (const { rota, metodo } of protegidas.filter((x) => x.nivel === "logado")) {
      const r = await chamar(rota, metodo);
      assert.equal(r.status, 403, `${metodo} ${rota}`);
      assert.equal(await codigo(r), "SEM_PERMISSAO", `${metodo} ${rota}`);
    }
  });

  it("Secretaria sem a verificação em duas etapas: 403 MFA_NECESSARIO", async () => {
    comSessao("secretariaAal1");
    for (const { rota, metodo } of protegidas.filter((x) => x.nivel === "secretaria")) {
      const r = await chamar(rota, metodo);
      assert.equal(r.status, 403, `${metodo} ${rota}`);
      assert.equal(await codigo(r), "MFA_NECESSARIO", `${metodo} ${rota}`);
    }
  });
});
