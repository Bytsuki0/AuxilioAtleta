import { describe, it } from "node:test";
import assert from "node:assert/strict";
import SolicitacaoService from "../../backend/services/solicitacaoService.js";
import DocumentoService from "../../backend/services/documentoService.js";
import SecretariaService from "../../backend/services/secretariaService.js";
import PrestacaoService from "../../backend/services/prestacaoService.js";
import PdfService from "../../backend/services/pdfService.js";
import { supabaseFalso } from "./supabaseFalso.js";

/**
 * Fase 11: um processo inteiro, do pedido ao encerramento, passando pelos
 * serviços na ordem em que as telas os chamam, num banco só:
 * atleta envia (A09) → Secretaria pede correção (S07) → atleta corrige (C04)
 * → Secretaria defere (S06) e libera (S09) → atleta presta contas (C06)
 * → Secretaria aprova parte das notas e conclui (S11, S13) → Devolução
 * → Secretaria confirma o pagamento (S14) → Encerrado, documentos do pedido apagados.
 */
const ANA = "aaaaaaaa-0000-0000-0000-00000000000a";
const PDF = "data:application/pdf;base64," + Buffer.from("%PDF-1.4 x").toString("base64");
const corpo = async (r) => { const b = await r.clone().json(); return { status: r.status, ...b }; };

const DIA_DO_PEDIDO = new Date("2026-12-01T15:00:00Z");
const DIA_DA_CORRECAO = new Date("2026-12-03T15:00:00Z");
const DIA_DA_DECISAO = new Date("2026-12-04T15:00:00Z");
const DEPOIS_DA_COMPETICAO = new Date("2027-01-22T15:00:00Z"); // término 21/01 (quinta)
const DIA_DA_ANALISE = new Date("2027-01-27T15:00:00Z");

const SECOES = {
  atleta: { modalidade_principal: "Atletismo", paratleta: false, recebe_bolsa_atleta: false, contrato_formal_entidade: false },
  competicao: { nome_evento: "Copa", modalidade: "Atletismo", categoria: "Adulto", nivel: "Estadual", cidade_uf: "Belo Horizonte/MG",
    data_inicio: "2027-01-20", data_termino: "2027-01-21" },
  entidade: { nome: "Clube Paraisense" },
  despesas: { transporte: true, hospedagem: false, alimentacao: true, taxa_inscricao: false },
  conta: { titular: "atleta", banco: "Caixa", agencia: "0456", conta: "12345-6", tipo_conta: "Corrente" },
  termos: { aceito: true },
  declaracao: { aceito: true },
};
const DOCUMENTOS = ["rg", "requerimento", "termo-compromisso", "competicao", "residencia-atual", "residencia-antiga", "certidao-criminal"];

function banco() {
  const tabelas = {
    pessoa: [{ id_pessoa: ANA, nome: "Ana Souza", data_nascimento: "1990-01-01", cpf: "52998224725" }],
    configuracao: [{ id: true, solicitacoes_fechadas: false, mensagem_fechado: null, bloqueio_por_prestacao: true,
      faixas_km: [{ ateKm: 100, valor: 200 }, { ateKm: 200, valor: 300 }, { ateKm: null, valor: 400 }], valor_maximo_atleta: null }],
    ciclo_verba: [{ ano: 2026, verba_total: 100000 }], // teto R$ 1.000,00
    auxilio: [], atleta: [], competicao: [], entidade_desportiva: [], dados_bancarios: [], documento: [],
    dependente: [], pendencia: [], evento: [], feriado: [], comprovante: [], prestacao_contas: [],
    endereco: [], telefones: [], usuario: [],
  };
  return { tabelas, db: supabaseFalso(tabelas) };
}

describe("ponta a ponta: pedido, análise, prestação e encerramento", () => {
  it("um processo completo com correção e devolução", async () => {
    const { tabelas, db } = banco();
    const ana = { id: ANA, papel: "atleta", aal: "aal1", db };
    const sec = { id: "ffffffff-0000-0000-0000-00000000000f", papel: "secretaria", aal: "aal2", db };

    // A01-A09: rascunho, seções, documentos e envio
    const { id } = await corpo(await SolicitacaoService.criar(ana, { pessoa: ANA }, DIA_DO_PEDIDO));
    for (const [secao, dados] of Object.entries(SECOES)) {
      const r = await SolicitacaoService.salvar(ana, id, secao, dados);
      assert.equal(r.status, 200, `seção ${secao}`);
    }
    for (const categoria of DOCUMENTOS) {
      const ehId = categoria === "rg";
      const r = await DocumentoService.enviar(ana, { categoria, arquivo: PDF, pessoa: ANA, ...(ehId ? {} : { auxilio: id }) });
      assert.equal(r.status, 201, categoria);
    }
    let r = await corpo(await SolicitacaoService.enviar(ana, id, {}, DIA_DO_PEDIDO));
    assert.equal(r.situacao, "Em análise");

    // S03: o pedido está na fila
    const fila = await (await SecretariaService.fila(sec, DIA_DO_PEDIDO)).json();
    assert.ok(fila.some((p) => (p.id ?? p.id_auxilio) === id), "pedido na fila");

    // S07: pede correção de um item
    r = await corpo(await SecretariaService.decidir(sec, id, { acao: "corrigir", itens: [{ item: "Comprovante de residência atual", comentario: "Ilegível" }] }, DIA_DO_PEDIDO));
    assert.equal(r.situacao, "Pendências", JSON.stringify(r));

    // C04: corrige e reenvia; volta para Em análise sem perder a ordem
    const ordem = tabelas.auxilio[0].enviado_em;
    r = await corpo(await SolicitacaoService.corrigir(ana, id, {}, DIA_DA_CORRECAO));
    assert.equal(r.situacao, "Em análise", JSON.stringify(r));
    assert.equal(tabelas.auxilio[0].enviado_em, ordem);

    // S06 e S09: defere pela faixa de km e libera com o comprovante
    r = await corpo(await SecretariaService.decidir(sec, id, { acao: "deferir", km: 150 }, DIA_DA_DECISAO));
    assert.equal(r.situacao, "Deferido", JSON.stringify(r));
    assert.equal(r.valor, 300);
    r = await corpo(await SecretariaService.liberar(sec, id, { liberado_em: "2026-12-04", comprovante: PDF }, DIA_DA_DECISAO));
    assert.equal(r.situacao, "Verba liberada", JSON.stringify(r));

    // C06: duas notas, certificado e print; envia no prazo
    const n1 = await corpo(await PrestacaoService.adicionarNota(ana, id, { tipo: "Transporte", em_nome_de: "Prefeitura", valor: 120.5, data: "2027-01-20", arquivo: PDF }));
    const n2 = await corpo(await PrestacaoService.adicionarNota(ana, id, { tipo: "Alimentação", em_nome_de: "Prefeitura", valor: 80, data: "2027-01-21", arquivo: PDF }));
    assert.equal(n1.status, 201);
    for (const categoria of ["certificado", "post-redes"]) {
      assert.equal((await DocumentoService.enviar(ana, { categoria, arquivo: PDF, pessoa: ANA, auxilio: id })).status, 201, categoria);
    }
    r = await corpo(await PrestacaoService.enviar(ana, id, DEPOIS_DA_COMPETICAO));
    assert.equal(r.situacao, "Prestação em análise", JSON.stringify(r));

    // S05: o PDF único sai com tudo
    const pdf = await PdfService.unico(sec, id, DEPOIS_DA_COMPETICAO);
    assert.equal(pdf.status, 200, "PDF único");
    assert.equal(pdf.headers.get("Content-Type"), "application/pdf");

    // S11 e S13: aprova uma nota, recusa a outra e conclui; sobra devolução
    assert.equal((await PrestacaoService.analisarNota(sec, n1.id, { situacao: "Aprovado" })).status, 200);
    assert.equal((await PrestacaoService.analisarNota(sec, n2.id, { situacao: "Reprovado", motivo: "Sem itens discriminados." })).status, 200);
    r = await corpo(await PrestacaoService.decidir(sec, id, { acao: "concluir" }, DIA_DA_ANALISE));
    assert.equal(r.situacao, "Devolução", JSON.stringify(r));
    assert.equal(tabelas.auxilio[0].devolucao_valor, 179.5); // 300 - 120,50

    // S14: confirma o pagamento; encerra e apaga os documentos do pedido
    r = await corpo(await PrestacaoService.confirmarDevolucao(sec, id));
    assert.equal(r.situacao, "Encerrado", JSON.stringify(r));
    const restantes = tabelas.documento.map((d) => d.categoria);
    assert.deepEqual(restantes, ["rg"], "só a identidade fica");
  });
});
