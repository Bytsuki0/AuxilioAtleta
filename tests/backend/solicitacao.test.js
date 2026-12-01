import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import SolicitacaoService from "../../backend/services/solicitacaoService.js";
import DocumentoService from "../../backend/services/documentoService.js";
import { supabaseFalso } from "./supabaseFalso.js";

const EU = "aaaaaaaa-0000-0000-0000-00000000000a";
const FILHO = "cccccccc-0000-0000-0000-00000000000c";
const AGORA = new Date("2026-12-01T15:00:00Z"); // 01/12/2026 em Brasília
const PDF = "data:application/pdf;base64," + Buffer.from("%PDF-1.4 x").toString("base64");
const corpo = (r) => r.json();

let tabelas, sessao;
beforeEach(() => {
  tabelas = {
    pessoa: [
      { id_pessoa: EU, data_nascimento: "1990-01-01" },
      { id_pessoa: FILHO, data_nascimento: "2012-06-01" }, // 14 anos
    ],
    dependente: [{ id_dependente: 1, fk_pessoa_id_pessoa: FILHO, fk_responsavel_id_usuario: EU }],
    configuracao: [{ id: true, solicitacoes_fechadas: false, mensagem_fechado: null, bloqueio_por_prestacao: true }],
    auxilio: [], atleta: [], competicao: [], entidade_desportiva: [], dados_bancarios: [], documento: [],
  };
  sessao = { id: EU, db: supabaseFalso(tabelas) };
});

const SECOES = {
  atleta: { modalidade_principal: "Atletismo", paratleta: false, recebe_bolsa_atleta: false, contrato_formal_entidade: false },
  competicao: { nome_evento: "Copa", modalidade: "Atletismo", categoria: "Sub-18", nivel: "Estadual", cidade_uf: "Belo Horizonte/MG",
    data_inicio: "2027-01-20", data_termino: "2027-01-21" }, // 50 dias depois de 01/12
  entidade: { nome: "Clube Paraisense" },
  despesas: { transporte: true, hospedagem: false, alimentacao: true, taxa_inscricao: false },
  conta: { titular: "atleta", banco: "Caixa", agencia: "0456", conta: "12345-6", tipo_conta: "Corrente" },
  termos: { aceito: true },
  declaracao: { aceito: true },
};

async function rascunho(pessoa = EU) {
  const { id } = await corpo(await SolicitacaoService.criar(sessao, { pessoa }, AGORA));
  for (const [secao, dados] of Object.entries(SECOES)) {
    const r = await SolicitacaoService.salvar(sessao, id, secao, dados);
    assert.equal(r.status, 200, `seção ${secao}: ${JSON.stringify(await r.clone().json())}`);
  }
  return id;
}

async function documentos(id, pessoa, categorias) {
  for (const categoria of categorias) {
    const ehId = ["rg", "cnh", "certidao-nascimento"].includes(categoria);
    const r = await DocumentoService.enviar(sessao, { categoria, arquivo: PDF, pessoa, ...(ehId ? {} : { auxilio: id }) });
    assert.equal(r.status, 201, categoria);
  }
}

const ADULTO = ["rg", "requerimento", "termo-compromisso", "competicao", "residencia-atual", "residencia-antiga", "certidao-criminal"];

describe("abrir o pedido", () => {
  it("abre rascunho e cria o perfil de atleta", async () => {
    const res = await SolicitacaoService.criar(sessao, {}, AGORA);
    assert.equal(res.status, 201);
    assert.equal(tabelas.atleta.length, 1);
    assert.equal(tabelas.auxilio[0].fk_pessoa_id_pessoa, EU);
  });

  it("solicitações fechadas: não abre e mostra a mensagem dela (Q22)", async () => {
    tabelas.configuracao[0].solicitacoes_fechadas = true;
    tabelas.configuracao[0].mensagem_fechado = "Voltamos em março.";
    const r = await corpo(await SolicitacaoService.criar(sessao, {}, AGORA));
    assert.deepEqual(r.erro, { codigo: "SOLICITACOES_FECHADAS", mensagem: "Voltamos em março." });
  });

  it("dependente com 18 anos não tem pedido novo (Q36); pessoa de fora, não", async () => {
    tabelas.pessoa[1].data_nascimento = "2008-11-30";
    assert.equal((await corpo(await SolicitacaoService.criar(sessao, { pessoa: FILHO }, AGORA))).erro.codigo, "DEPENDENTE_MAIOR");
    assert.equal((await SolicitacaoService.criar(sessao, { pessoa: "bbbbbbbb-0000-0000-0000-00000000000b" }, AGORA)).status, 404);
  });
});

describe("seções do rascunho", () => {
  it("recusa término antes do início, hospedagem sem diárias e responsável como titular da própria conta", async () => {
    const { id } = await corpo(await SolicitacaoService.criar(sessao, {}, AGORA));
    const campos = async (secao, dados) => (await corpo(await SolicitacaoService.salvar(sessao, id, secao, dados))).erro.campos;
    assert.deepEqual(await campos("competicao", { ...SECOES.competicao, data_termino: "2027-01-19" }), ["data_termino"]);
    assert.deepEqual(await campos("despesas", { ...SECOES.despesas, hospedagem: true }), ["quant_diaria"]);
    assert.deepEqual(await campos("conta", { ...SECOES.conta, titular: "responsavel" }), ["titular"]);
    assert.equal((await SolicitacaoService.salvar(sessao, id, "inventada", {})).status, 400);
  });

  it("salva a competição pedida e liga ao pedido; enviado, trava", async () => {
    const id = await rascunho();
    const p = await corpo(await SolicitacaoService.ver(sessao, id));
    assert.equal(p.competicao.nivel, "Estadual");
    assert.equal(p.conta.titular, "atleta");
    tabelas.auxilio[0].status_auxilio = "Em análise";
    assert.equal((await corpo(await SolicitacaoService.salvar(sessao, id, "entidade", SECOES.entidade))).erro.codigo, "PEDIDO_TRAVADO");
  });

  it("currículo: até 10, dos últimos 12 meses; remover tira o comprovante", async () => {
    const { id } = await corpo(await SolicitacaoService.criar(sessao, {}, AGORA));
    const item = { nome_evento: "Troféu", data: "2026-08-16", colocacao: "2º lugar", nivel: "Estadual" };
    assert.deepEqual((await corpo(await SolicitacaoService.adicionarCurriculo(sessao, id, { ...item, data: "2025-11-30" }, AGORA))).erro.campos, ["data"]);
    const { id: idItem } = await corpo(await SolicitacaoService.adicionarCurriculo(sessao, id, item, AGORA));
    assert.equal((await DocumentoService.enviar(sessao, { categoria: "curriculo", arquivo: PDF, auxilio: id, competicao: idItem })).status, 201);
    assert.equal((await SolicitacaoService.removerCurriculo(sessao, idItem)).status, 200);
    assert.equal(tabelas.documento.length + sessao.db.arquivos.size, 0);
  });
});

describe("enviar", () => {
  it("adulto completo e dentro da janela: vai para Em análise", async () => {
    const id = await rascunho();
    await documentos(id, EU, ADULTO);
    const r = await corpo(await SolicitacaoService.enviar(sessao, id, {}, AGORA));
    assert.equal(r.situacao, "Em análise");
    assert.equal(r.fora_da_janela, false);
  });

  it("incompleto: diz o que falta (seções e documentos pela idade)", async () => {
    const { id } = await corpo(await SolicitacaoService.criar(sessao, {}, AGORA));
    const r = await corpo(await SolicitacaoService.enviar(sessao, id, {}, AGORA));
    assert.equal(r.erro.codigo, "PEDIDO_INCOMPLETO");
    for (const x of ["atleta", "competicao", "despesas", "conta", "termos", "documento:identidade", "documento:certidao-criminal"]) {
      assert.ok(r.erro.campos.includes(x), x);
    }
    assert.ok(!r.erro.campos.includes("documento:termo-pais"), "adulto não precisa do termo dos pais");
  });

  it("dependente de 14 anos: termo dos pais, identidade do responsável e boletim; sem certidão criminal", async () => {
    const id = await rascunho(FILHO);
    await documentos(id, FILHO, ["certidao-nascimento", "requerimento", "termo-compromisso", "competicao", "residencia-atual", "residencia-antiga"]);
    const falta = (await corpo(await SolicitacaoService.enviar(sessao, id, {}, AGORA))).erro.campos;
    assert.deepEqual(falta.sort(), ["documento:boletim-ou-declaracao", "documento:identidade-responsavel", "documento:termo-pais"]);
    await documentos(id, FILHO, ["termo-pais", "boletim-ou-declaracao"]);
    await documentos(id, EU, ["rg"]);
    assert.equal((await SolicitacaoService.enviar(sessao, id, {}, AGORA)).status, 200);
  });

  it("fora da janela: avisa e só envia com a confirmação (Q20)", async () => {
    const id = await rascunho();
    await SolicitacaoService.salvar(sessao, id, "competicao", { ...SECOES.competicao, data_inicio: "2026-12-10", data_termino: "2026-12-11" });
    await documentos(id, EU, ADULTO);
    const aviso = await corpo(await SolicitacaoService.enviar(sessao, id, {}, AGORA));
    assert.equal(aviso.erro.codigo, "FORA_DA_JANELA");
    const r = await corpo(await SolicitacaoService.enviar(sessao, id, { confirmar_fora_da_janela: true }, AGORA));
    assert.deepEqual([r.situacao, r.fora_da_janela], ["Em análise", true]);
  });

  it("bloqueio por prestação: devolução pendente barra; com a chave desligada, passa (Q43, Q58)", async () => {
    const id = await rascunho();
    await documentos(id, EU, ADULTO);
    tabelas.auxilio.push({ id_auxilio: 1, fk_pessoa_id_pessoa: EU, status_auxilio: "Devolução" });
    assert.equal((await corpo(await SolicitacaoService.enviar(sessao, id, {}, AGORA))).erro.codigo, "PRESTACAO_PENDENTE");
    tabelas.configuracao[0].bloqueio_por_prestacao = false;
    assert.equal((await SolicitacaoService.enviar(sessao, id, {}, AGORA)).status, 200);
  });
});

describe("corrigir (Q12, Q28)", () => {
  async function enviadoComPendencia(prazo) {
    const id = await rascunho();
    await documentos(id, EU, ADULTO);
    await SolicitacaoService.enviar(sessao, id, {}, AGORA);
    const pedido = tabelas.auxilio.find((a) => a.id_auxilio === id);
    // o que o banco e a Secretaria fariam: grava o envio, pede correção com prazo
    Object.assign(pedido, { status_auxilio: "Pendências", enviado_em: "2026-12-01T15:00:00Z", idade_no_envio: 36 });
    tabelas.pendencia = [{ id_pendencia: 1, fk_auxilio_id_auxilio: id, item: "Entidade", comentario: "E-mail errado", prazo, criada_em: "2026-12-02T10:00:00Z", resolvida_em: null }];
    return id;
  }

  it("reenvia: pendências resolvidas, volta para Em análise e a ordem de entrada fica", async () => {
    const id = await enviadoComPendencia("2026-12-10");
    const r = await corpo(await SolicitacaoService.corrigir(sessao, id, {}, new Date("2026-12-05T12:00:00Z")));
    assert.deepEqual([r.situacao, r.enviado_em], ["Em análise", "2026-12-01T15:00:00Z"]);
    assert.ok(tabelas.pendencia[0].resolvida_em);
    const detalhe = await corpo(await SolicitacaoService.ver(sessao, id));
    assert.equal(detalhe.pendencias.length, 1);
  });

  it("prazo de correção vencido: não reenvia (a Secretaria decide)", async () => {
    const id = await enviadoComPendencia("2026-12-03");
    const r = await corpo(await SolicitacaoService.corrigir(sessao, id, {}, new Date("2026-12-05T12:00:00Z")));
    assert.equal(r.erro.codigo, "PRAZO_DE_CORRECAO_VENCIDO");
  });

  it("janela conta do primeiro envio: mudar a data para fora pede confirmação", async () => {
    const id = await enviadoComPendencia("2026-12-30");
    // 50 dias depois do primeiro envio ainda vale, mesmo que hoje já seja 20 dias depois
    assert.equal((await SolicitacaoService.corrigir(sessao, id, {}, new Date("2026-12-21T12:00:00Z"))).status, 200);
    tabelas.auxilio.find((a) => a.id_auxilio === id).status_auxilio = "Pendências";
    tabelas.pendencia[0].resolvida_em = null;
    await SolicitacaoService.salvar(sessao, id, "competicao", { ...SECOES.competicao, data_inicio: "2026-12-28", data_termino: "2026-12-28" });
    assert.equal((await corpo(await SolicitacaoService.corrigir(sessao, id, {}, new Date("2026-12-21T12:00:00Z")))).erro.codigo, "FORA_DA_JANELA");
    assert.equal((await SolicitacaoService.corrigir(sessao, id, { confirmar_fora_da_janela: true }, new Date("2026-12-21T12:00:00Z"))).status, 200);
  });

  it("sem pendências: não há o que reenviar", async () => {
    const id = await rascunho();
    assert.equal((await corpo(await SolicitacaoService.corrigir(sessao, id, {}, AGORA))).erro.codigo, "SEM_PENDENCIAS");
  });
});
