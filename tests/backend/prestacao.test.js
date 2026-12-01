import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import PrestacaoService from "../../backend/services/prestacaoService.js";
import { valorDaDevolucao } from "../../backend/regras.js";
import { supabaseFalso } from "./supabaseFalso.js";

const ANA = "aaaaaaaa-0000-0000-0000-00000000000a";
const PDF = "data:application/pdf;base64," + Buffer.from("%PDF-1.4 x").toString("base64");
const NO_PRAZO = new Date("2026-12-09T15:00:00Z");   // término 07/12 (segunda): prazo 10/12
const VENCIDO = new Date("2026-12-11T15:00:00Z");
const corpo = (r) => r.json();

let tabelas, sessao;
beforeEach(() => {
  tabelas = {
    auxilio: [{ id_auxilio: 1, fk_pessoa_id_pessoa: ANA, status_auxilio: "Verba liberada", fk_competicao_id_competicao: 10, valor_auxilio: 300, liberado_em: "2026-11-20" }],
    competicao: [{ id_competicao: 10, nome_evento: "Copa", data: "2026-12-05", data_termino: "2026-12-07", cidade_uf: "BH/MG", modalidade: "Atletismo" }],
    pessoa: [{ id_pessoa: ANA, nome: "Ana Souza" }],
    comprovante: [], documento: [], pendencia: [], prestacao_contas: [], feriado: [],
  };
  sessao = { id: ANA, db: supabaseFalso(tabelas) };
});

const nota = (extra = {}) => ({ tipo: "Transporte", em_nome_de: "Prefeitura", valor: 120.5, data: "2026-12-05", arquivo: PDF, ...extra });
const doc = (categoria) => tabelas.documento.push({ id_documento: tabelas.documento.length + 500, fk_pessoa_id_pessoa: ANA, fk_auxilio_id_auxilio: 1, categoria, caminho: `${ANA}/${categoria}/x${tabelas.documento.length}.pdf`, enviado_em: "2026-12-08T10:00:00Z" });

describe("devolução (RN10)", () => {
  it("concedido - aprovados; gasto maior não devolve", () => {
    assert.equal(valorDaDevolucao(300, 120.5), 179.5);
    assert.equal(valorDaDevolucao(300, 450), 0);
  });
});

describe("prestação do atleta (C06-C10)", () => {
  it("nota com arquivo; nota fora da Prefeitura só avisa; Outra exige descrição", async () => {
    const r = await corpo(await PrestacaoService.adicionarNota(sessao, 1, nota()));
    assert.equal(r.aviso, null);
    assert.equal(tabelas.comprovante[0].fk_documento_id_documento, tabelas.documento[0].id_documento);
    assert.equal(tabelas.documento[0].categoria, "nota-fiscal");
    const fora = await corpo(await PrestacaoService.adicionarNota(sessao, 1, nota({ em_nome_de: "Atleta" })));
    assert.match(fora.aviso, /Prefeitura/);
    const outra = await corpo(await PrestacaoService.adicionarNota(sessao, 1, nota({ tipo: "Outra" })));
    assert.deepEqual(outra.erro.campos, ["descricao"]);
  });

  it("prazo de 3 dias úteis depois do término e totais", async () => {
    await PrestacaoService.adicionarNota(sessao, 1, nota());
    const p = await corpo(await PrestacaoService.ver(sessao, 1, NO_PRAZO));
    assert.equal(p.prazo, "2026-12-10");
    assert.equal(p.prazo_vencido, false);
    assert.equal(p.total_gasto, 120.5);
  });

  it("envio exige nota, certificado e print; fora do prazo, 409", async () => {
    let r = await corpo(await PrestacaoService.enviar(sessao, 1, NO_PRAZO));
    assert.deepEqual(r.erro.campos, ["notas", "certificado", "post-redes"]);
    await PrestacaoService.adicionarNota(sessao, 1, nota());
    doc("certificado"); doc("post-redes");
    assert.equal((await corpo(await PrestacaoService.enviar(sessao, 1, VENCIDO))).erro.codigo, "PRAZO_DA_PRESTACAO_VENCIDO");
    r = await corpo(await PrestacaoService.enviar(sessao, 1, NO_PRAZO));
    assert.equal(r.situacao, "Prestação em análise");
    assert.equal(tabelas.prestacao_contas[0].valor_total_gasto, 120.5);
    // em análise, o atleta não mexe mais
    assert.equal((await PrestacaoService.adicionarNota(sessao, 1, nota())).status, 409);
  });

  it("remove nota não analisada e o arquivo dela", async () => {
    const { id } = await corpo(await PrestacaoService.adicionarNota(sessao, 1, nota()));
    assert.equal((await PrestacaoService.removerNota(sessao, id)).status, 200);
    assert.equal(tabelas.comprovante.length, 0);
    assert.equal(tabelas.documento.length, 0);
  });
});

describe("análise da Secretaria (S11-S14)", () => {
  beforeEach(async () => {
    await PrestacaoService.adicionarNota(sessao, 1, nota({ valor: 200 }));
    await PrestacaoService.adicionarNota(sessao, 1, nota({ valor: 50, tipo: "Alimentação" }));
    tabelas.auxilio[0].status_auxilio = "Prestação em análise";
  });

  it("recusa exige motivo; concluir com nota pendente, 409; devolução = concedido - aprovados", async () => {
    const [n1, n2] = tabelas.comprovante;
    assert.equal((await PrestacaoService.analisarNota(sessao, n2.id_comprovante, { situacao: "Reprovado" })).status, 422);
    await PrestacaoService.analisarNota(sessao, n1.id_comprovante, { situacao: "Aprovado" });
    assert.equal((await corpo(await PrestacaoService.decidir(sessao, 1, { acao: "concluir" }, NO_PRAZO))).erro.codigo, "NOTAS_PENDENTES");
    await PrestacaoService.analisarNota(sessao, n2.id_comprovante, { situacao: "Reprovado", motivo: "Nota de bebida alcoólica." });
    const r = await corpo(await PrestacaoService.decidir(sessao, 1, { acao: "concluir" }, NO_PRAZO));
    assert.deepEqual([r.situacao, r.devolucao_valor], ["Devolução", 100]);
    assert.equal((await corpo(await PrestacaoService.confirmarDevolucao(sessao, 1))).situacao, "Encerrado");
    assert.ok(tabelas.auxilio[0].devolucao_confirmada_em);
    assert.equal(tabelas.documento.length, 0); // encerrar apaga os documentos do pedido
  });

  it("tudo aprovado e sem devolução: encerra e apaga os documentos", async () => {
    tabelas.auxilio[0].valor_auxilio = 250;
    for (const n of tabelas.comprovante) await PrestacaoService.analisarNota(sessao, n.id_comprovante, { situacao: "Aprovado" });
    const r = await corpo(await PrestacaoService.decidir(sessao, 1, { acao: "concluir" }, NO_PRAZO));
    assert.equal(r.situacao, "Encerrado");
    assert.equal(sessao.db.arquivos.size, 0);
  });

  it("pedir correção: prazo de 3 dias úteis a partir de hoje", async () => {
    const r = await corpo(await PrestacaoService.decidir(sessao, 1, { acao: "corrigir", itens: [{ item: "Nota 2", comentario: "Ilegível" }] }, NO_PRAZO));
    assert.deepEqual([r.situacao, r.prazo], ["Correção da prestação", "2026-12-14"]);
    const p = await corpo(await PrestacaoService.ver(sessao, 1, NO_PRAZO));
    assert.equal(p.prazo, "2026-12-14");
  });
});
