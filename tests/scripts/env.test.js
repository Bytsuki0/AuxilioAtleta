import { describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { carregarDevVars, parseArquivoEnv } from "../../scripts/lib/env.js";
import { projectRefDaUrl, criarManagementApi } from "../../scripts/lib/supabase-api.js";

function arquivoTemporario(conteudo) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sesspsoft-"));
  const arquivo = path.join(dir, ".dev.vars");
  fs.writeFileSync(arquivo, conteudo);
  return arquivo;
}

describe(".dev.vars", () => {
  it("lê KEY=VALUE, ignora comentários e tira aspas", () => {
    assert.deepEqual(parseArquivoEnv("# c\nA=1\r\nB=\"dois\"\nC='tres'\nlixo\n"), { A: "1", B: "dois", C: "tres" });
  });

  it("variáveis do terminal ($env:) ganham do arquivo", () => {
    const env = { SUPABASE_URL: "do-terminal" };
    carregarDevVars({ arquivo: arquivoTemporario("SUPABASE_URL=do-arquivo\nOUTRA=x"), env });
    assert.deepEqual(env, { SUPABASE_URL: "do-terminal", OUTRA: "x" });
  });

  it("chaves sensíveis no arquivo são ignoradas e geram aviso", () => {
    const env = {};
    const avisar = mock.fn();
    carregarDevVars({
      arquivo: arquivoTemporario("SUPABASE_ACCESS_TOKEN=sbp_x\nSUPABASE_SECRET_KEY=sb_secret_x\nSUPABASE_URL=u"),
      env,
      avisar,
    });
    assert.deepEqual(env, { SUPABASE_URL: "u" });
    assert.equal(avisar.mock.callCount(), 2);
    assert.match(avisar.mock.calls[0].arguments[0], /\$env:SUPABASE_ACCESS_TOKEN/);
  });
});

describe("Management API", () => {
  it("extrai o project ref da URL", () => {
    assert.equal(projectRefDaUrl("https://evzbmhwmodgeybqeuecs.supabase.co"), "evzbmhwmodgeybqeuecs");
    assert.equal(projectRefDaUrl("https://evzbmhwmodgeybqeuecs.supabase.co/"), "evzbmhwmodgeybqeuecs");
    assert.throws(() => projectRefDaUrl("http://localhost:54321"), /SUPABASE_URL inválida/);
  });

  it("envia o SQL com o token e devolve a mensagem de erro da API", async () => {
    const fetchImpl = mock.fn(async () => new Response('{"message":"syntax error at or near \\"selec\\""}', { status: 400 }));
    const api = criarManagementApi({ projectRef: "abc", token: "sbp_t", fetchImpl });

    await assert.rejects(api.query("selec 1"), { message: 'HTTP 400: syntax error at or near "selec"' });
    const [url, init] = fetchImpl.mock.calls[0].arguments;
    assert.equal(url, "https://api.supabase.com/v1/projects/abc/database/query");
    assert.equal(init.headers.Authorization, "Bearer sbp_t");
    assert.deepEqual(JSON.parse(init.body), { query: "selec 1" });
  });

  it("percorre todas as páginas de snippets", async () => {
    const paginas = [{ data: [{ id: "1" }], cursor: "c2" }, { data: [{ id: "2" }] }];
    const fetchImpl = mock.fn(async () => Response.json(paginas.shift()));
    const api = criarManagementApi({ projectRef: "abc", token: "t", fetchImpl });
    assert.deepEqual((await api.listarSnippets()).map((s) => s.id), ["1", "2"]);
    assert.match(fetchImpl.mock.calls[1].arguments[0], /cursor=c2/);
  });
});
