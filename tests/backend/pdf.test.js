import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { PDFDocument } from "pdf-lib";
import PdfService from "../../backend/services/pdfService.js";
import { anexoI, nomeDoArquivo, limpo, juntar } from "../../backend/pdf/formularios.js";
import { supabaseFalso } from "./supabaseFalso.js";

const ANA = "aaaaaaaa-0000-0000-0000-00000000000a";
const PAI = "bbbbbbbb-0000-0000-0000-00000000000b";
const AGORA = new Date("2026-12-01T15:00:00Z");

async function pdfDeUmaPagina(texto) {
  const d = await PDFDocument.create();
  d.addPage().drawText(texto);
  return Buffer.from(await d.save());
}

async function base({ menor = false } = {}) {
  const arquivo = await pdfDeUmaPagina("anexo");
  const tabelas = {
    pessoa: [
      { id_pessoa: ANA, nome: "Ána Souza", cpf: "52998224725", data_nascimento: menor ? "2012-03-10" : "1990-03-10", rg: "123456", rg_uf: "MG", orgao_expedidor: "SSP", genero: "Feminino", estado_civil: "Solteira", fk_nacionalidade_id_nacionalidade: 1, tempo_residencia: "2015-03-01" },
      { id_pessoa: PAI, nome: "Beto Souza", cpf: "11144477735", data_nascimento: "1980-01-01", rg: "998877", rg_uf: "MG", orgao_expedidor: "SSP" },
    ],
    nacionalidade: [{ id_nacionalidade: 1, nacionalidade: "Brasileira" }],
    endereco: [{ fk_pessoa_id_pessoa: ANA, rua: "Rua das Acácias", numero: "245", bairro: "Centro", cidade: "São Sebastião do Paraíso", estado_uf: "MG", cep: "37950000", ativo: true }],
    dependente: menor ? [{ id_dependente: 1, fk_pessoa_id_pessoa: ANA, fk_responsavel_id_usuario: PAI }] : [],
    atleta: [{ id_atleta: 5, fk_pessoa_id_pessoa: ANA, paratleta: false, recebe_bolsa_atleta: false, contrato_formal_entidade: true, modalidade_principal: "Atletismo" }],
    auxilio: [{ id_auxilio: 1, fk_pessoa_id_pessoa: ANA, status_auxilio: "Em análise", enviado_em: "2026-11-20T12:00:00Z", fk_competicao_id_competicao: 10, transporte: true, hospedagem: true, quant_diaria: 2, relevancia: "Representar a cidade — no estadual.", valor_auxilio: 300 }],
    competicao: [{ id_competicao: 10, nome_evento: "Copa Mineira", modalidade: "Atletismo", categoria: "Sub-23", nivel_comppassada: "Estadual", cidade_uf: "Belo Horizonte/MG", data: "2027-01-20", data_termino: "2027-01-21" }],
    documento: [
      { id_documento: 1, fk_pessoa_id_pessoa: ANA, fk_auxilio_id_auxilio: null, categoria: "rg", caminho: `${ANA}/rg/a.pdf` },
      { id_documento: 2, fk_pessoa_id_pessoa: ANA, fk_auxilio_id_auxilio: 1, categoria: "competicao", caminho: `${ANA}/competicao/b.pdf` },
      { id_documento: 3, fk_pessoa_id_pessoa: ANA, fk_auxilio_id_auxilio: 1, categoria: "residencia-atual", caminho: `${ANA}/residencia-atual/c.jpg` },
    ],
    entidade_desportiva: [{ id_entdesportiva: 1, fk_atleta_id_atleta: 5, nome: "Clube Paraisense", cnpj: "11222333000181" }],
    configuracao: [{ id: true, faixas_km: [{ ateKm: 100, valor: 200 }, { ateKm: 200, valor: 300 }, { ateKm: null, valor: 400 }] }],
    evento: [], pendencia: [], comprovante: [], prestacao_contas: [], feriado: [], telefones: [], usuario: [], escolaridade: [], dados_bancarios: [],
  };
  const db = supabaseFalso(tabelas);
  // JPEG mínimo válido não é necessário: um "jpg" inválido testa a página de aviso
  db.arquivos.set(`${ANA}/rg/a.pdf`, arquivo);
  db.arquivos.set(`${ANA}/competicao/b.pdf`, arquivo);
  db.arquivos.set(`${ANA}/residencia-atual/c.jpg`, Buffer.from([0xff, 0xd8, 0xff, 0x00, 0x01]));
  return { id: ANA, db };
}

describe("PDFs do pedido (Fase 9)", () => {
  it("nome do arquivo: DD_MM_AAAA Nome do Atleta.pdf, sem acento (Q47)", () => {
    assert.equal(nomeDoArquivo("2026-06-01", "João da Silva"), "01_06_2026 Joao da Silva.pdf");
    assert.equal(limpo("a – b “c” 😀"), 'a - b "c" ');
  });

  it("Anexo I preenchido e PDF único na ordem do checklist", async () => {
    const sessao = await base();
    const r = await PdfService.formulario(sessao, 1, "I", AGORA);
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("Content-Type"), "application/pdf");
    const anexo = Buffer.from(await r.arrayBuffer());
    if (process.env.PDF_AMOSTRA) writeFileSync(process.env.PDF_AMOSTRA, anexo); // para olhar o layout
    assert.ok((await PDFDocument.load(anexo)).getPageCount() >= 1);
    assert.equal((await PdfService.formulario(sessao, 1, "III", AGORA)).status, 409); // maior de 18

    const u = await PdfService.unico(sessao, 1, AGORA);
    assert.equal(u.status, 200);
    assert.match(u.headers.get("Content-Disposition"), /20_01_2027 Ana Souza\.pdf/);
    const doc = await PDFDocument.load(Buffer.from(await u.arrayBuffer()));
    // aviso + Anexo I gerado, RG, Anexo IV (aviso + gerado), competição, residência (aviso: imagem inválida)
    assert.ok(doc.getPageCount() >= 7, `páginas: ${doc.getPageCount()}`);
  });

  it("menor: Anexo III com o responsável; rascunho não tem PDF único", async () => {
    const sessao = await base({ menor: true });
    assert.equal((await PdfService.formulario(sessao, 1, "III", AGORA)).status, 200);
    sessao.db.from("auxilio"); // nada
    const tabelaRascunho = await base();
    await tabelaRascunho.db.from("auxilio").update({ status_auxilio: "Rascunho" }).eq("id_auxilio", 1);
    assert.equal((await PdfService.unico(tabelaRascunho, 1, AGORA)).status, 409);
  });

  it("juntar não perde o resto quando um arquivo está corrompido", async () => {
    const ok = await PDFDocument.load(await pdfDeUmaPagina("x"));
    const final = await juntar([{ nome: "ruim", bytes: Buffer.from("%PDF-quebrado"), mime: "application/pdf" }, { nome: "bom", doc: ok }], "t");
    assert.equal(final.getPageCount(), 2);
  });

  it("anexo I aguenta texto longo e caracteres fora da fonte", async () => {
    const d = { atleta: { nome: "Zoë 😀 " + "x".repeat(300) }, hoje: "2026-12-01", curriculo: [], despesas: {}, competicao: {} };
    assert.ok((await anexoI(d)).getPageCount() >= 1);
  });
});
