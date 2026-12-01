import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import DocumentoService, { deBase64, detectarTipo } from "../../backend/services/documentoService.js";

// Supabase falso em memória: só o que o DocumentoService usa (tabelas, filtros e Storage)
function supabaseFalso(tabelas, { falhaInsert = false } = {}) {
  const arquivos = new Map();
  let proximoId = 100;
  const consulta = (nome) => {
    let linhas = () => tabelas[nome];
    let op = "select", dados = null, unica = null;
    const filtros = [];
    const q = {
      select() { return q; },
      eq(c, v) { filtros.push((l) => l[c] === v); return q; },
      neq(c, v) { filtros.push((l) => l[c] !== v); return q; },
      is(c, v) { filtros.push((l) => l[c] === v); return q; },
      in(c, vs) { filtros.push((l) => vs.includes(l[c])); return q; },
      order() { return q; },
      insert(d) { op = "insert"; dados = d; return q; },
      delete() { op = "delete"; return q; },
      single() { unica = "single"; return q; },
      maybeSingle() { unica = "maybe"; return q; },
      then(ok, nok) { return Promise.resolve(executar()).then(ok, nok); },
    };
    function executar() {
      if (op === "insert") {
        if (falhaInsert) return { data: null, error: { code: "42501", message: "new row violates row-level security policy" } };
        const linha = { id_documento: proximoId++, enviado_em: "2026-12-01T00:00:00Z", ...dados };
        tabelas[nome].push(linha);
        return { data: linha, error: null };
      }
      const achadas = linhas().filter((l) => filtros.every((f) => f(l)));
      if (op === "delete") { tabelas[nome] = tabelas[nome].filter((l) => !achadas.includes(l)); return { data: null, error: null }; }
      if (unica) return { data: achadas[0] ?? null, error: null };
      return { data: achadas, error: null };
    }
    return q;
  };
  return {
    arquivos,
    from: (nome) => consulta(nome),
    storage: {
      from: () => ({
        async upload(caminho, bytes) { arquivos.set(caminho, bytes); return { error: null }; },
        async download(caminho) {
          if (!arquivos.has(caminho)) return { data: null, error: { status: 404 } };
          const b = arquivos.get(caminho);
          return { data: { arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) }, error: null };
        },
        async remove(caminhos) { caminhos.forEach((c) => arquivos.delete(c)); return { error: null }; },
      }),
    },
  };
}

const EU = "aaaaaaaa-0000-0000-0000-00000000000a";
const FILHO = "cccccccc-0000-0000-0000-00000000000c";
const OUTRO = "bbbbbbbb-0000-0000-0000-00000000000b";
const PDF = "data:application/pdf;base64," + Buffer.from("%PDF-1.4 teste").toString("base64");
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2]).toString("base64");
const corpo = (r) => r.json();

let tabelas, db, sessao;
beforeEach(() => {
  tabelas = {
    documento: [],
    dependente: [{ id_dependente: 1, fk_responsavel_id_usuario: EU, fk_pessoa_id_pessoa: FILHO }],
    auxilio: [{ id_auxilio: 7, fk_pessoa_id_pessoa: FILHO }],
  };
  db = supabaseFalso(tabelas);
  sessao = { id: EU, db };
});

describe("bytes e tipo", () => {
  it("tipo pelos primeiros bytes; base64 inválido; acima de 10 MB", () => {
    assert.equal(detectarTipo(deBase64(PDF)).mime, "application/pdf");
    assert.equal(detectarTipo(deBase64(PNG)).extensao, "png");
    assert.equal(detectarTipo(Buffer.from("MZ executável")), null);
    assert.deepEqual(deBase64("não é base64!"), []);
    assert.equal(deBase64("A".repeat(13981020)), null);
  });
});

describe("enviar", () => {
  it("identidade na pasta da própria pessoa, sem pedido, com a linha na tabela", async () => {
    const res = await DocumentoService.enviar(sessao, { categoria: "rg", arquivo: PDF });
    assert.equal(res.status, 201);
    const d = await corpo(res);
    assert.deepEqual([d.pessoa, d.auxilio, d.categoria, d.tipo], [EU, null, "rg", "application/pdf"]);
    assert.match(tabelas.documento[0].caminho, new RegExp(`^${EU}/rg/[0-9a-f-]{36}\\.pdf$`));
    assert.ok(db.arquivos.has(tabelas.documento[0].caminho));
  });

  it("identidade nova substitui a anterior (RG ou CNH): arquivo e linha antigos saem", async () => {
    await DocumentoService.enviar(sessao, { categoria: "rg", arquivo: PDF });
    const antigo = tabelas.documento[0].caminho;
    await DocumentoService.enviar(sessao, { categoria: "cnh", arquivo: PNG });
    assert.deepEqual(tabelas.documento.map((d) => d.categoria), ["cnh"]);
    assert.equal(db.arquivos.has(antigo), false);
  });

  it("documento do pedido do dependente vai na pasta dele", async () => {
    const res = await DocumentoService.enviar(sessao, { categoria: "competicao", arquivo: PDF, pessoa: FILHO, auxilio: 7 });
    assert.equal(res.status, 201);
    assert.ok(tabelas.documento[0].caminho.startsWith(`${FILHO}/competicao/`));
    assert.equal(tabelas.documento[0].fk_auxilio_id_auxilio, 7);
  });

  it("recusa: categoria, tipo, pasta de outra pessoa, pedido que não é dela, identidade com pedido, pedido sem id", async () => {
    assert.equal((await DocumentoService.enviar(sessao, { categoria: "comprovante-deposito", arquivo: PDF })).status, 422);
    assert.equal((await DocumentoService.enviar(sessao, { categoria: "rg", arquivo: Buffer.from("MZ").toString("base64") })).status, 415);
    assert.equal((await DocumentoService.enviar(sessao, { categoria: "rg", arquivo: PDF, pessoa: OUTRO })).status, 404);
    assert.equal((await DocumentoService.enviar(sessao, { categoria: "competicao", arquivo: PDF, auxilio: 7 })).status, 404);
    assert.equal((await DocumentoService.enviar(sessao, { categoria: "rg", arquivo: PDF, auxilio: 7 })).status, 422);
    assert.equal((await DocumentoService.enviar(sessao, { categoria: "competicao", arquivo: PDF })).status, 422);
    assert.equal(tabelas.documento.length + db.arquivos.size, 0, "nada devia ter sido gravado");
  });

  it("se o banco recusar a linha, o arquivo sai do bucket (sem órfão)", async () => {
    sessao.db = supabaseFalso(tabelas, { falhaInsert: true });
    const res = await DocumentoService.enviar(sessao, { categoria: "rg", arquivo: PDF });
    assert.equal(res.status, 403);
    assert.equal(sessao.db.arquivos.size, 0);
  });
});

describe("listar, baixar, excluir e apagar do pedido", () => {
  it("lista sem conteúdo, baixa em base64 e exclui arquivo e linha", async () => {
    const { id } = await corpo(await DocumentoService.enviar(sessao, { categoria: "rg", arquivo: PDF }));
    const lista = await corpo(await DocumentoService.listar(sessao));
    assert.deepEqual(lista.map((d) => [d.id, d.categoria]), [[id, "rg"]]);
    assert.equal(lista[0].caminho, undefined, "o caminho do bucket não sai da API");

    const baixado = await corpo(await DocumentoService.baixar(sessao, id));
    assert.ok(baixado.arquivo.startsWith("data:application/pdf;base64,"));

    assert.equal((await DocumentoService.excluir(sessao, id)).status, 200);
    assert.equal(tabelas.documento.length + db.arquivos.size, 0);
    assert.equal((await DocumentoService.baixar(sessao, id)).status, 404);
    assert.equal((await DocumentoService.baixar(sessao, "abc")).status, 400);
  });

  it("encerramento: apaga os documentos do pedido e deixa a identidade", async () => {
    await DocumentoService.enviar(sessao, { categoria: "certidao-nascimento", arquivo: PDF, pessoa: FILHO });
    await DocumentoService.enviar(sessao, { categoria: "competicao", arquivo: PDF, pessoa: FILHO, auxilio: 7 });
    await DocumentoService.enviar(sessao, { categoria: "residencia-atual", arquivo: PNG, pessoa: FILHO, auxilio: 7 });
    assert.equal(await DocumentoService.apagarDoPedido(db, 7), null);
    assert.deepEqual(tabelas.documento.map((d) => d.categoria), ["certidao-nascimento"]);
    assert.equal(db.arquivos.size, 1);
  });
});
