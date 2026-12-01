import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import SecretariaService from "../../backend/services/secretariaService.js";
import MfaService from "../../backend/services/mfaService.js";
import { saldoDaVerba, tetoDaVerba, prazoPadraoCorrecao } from "../../backend/regras.js";
import { supabaseFalso } from "./supabaseFalso.js";

const ANA = "aaaaaaaa-0000-0000-0000-00000000000a";
const BETO = "bbbbbbbb-0000-0000-0000-00000000000b";
const CAIO = "cccccccc-0000-0000-0000-00000000000c"; // dependente de Beto
const AGORA = new Date("2026-12-01T15:00:00Z"); // 01/12/2026 em Brasília
const PDF = "data:application/pdf;base64," + Buffer.from("%PDF-1.4 x").toString("base64");
const corpo = (r) => r.json();

// Pedido já enviado, com a competição dele
function pedido(id, pessoa, situacao, enviado, competicao, extra = {}) {
  return { id_auxilio: id, fk_pessoa_id_pessoa: pessoa, status_auxilio: situacao, enviado_em: enviado, fk_competicao_id_competicao: competicao, ...extra };
}

let tabelas, sessao;
beforeEach(() => {
  tabelas = {
    pessoa: [
      { id_pessoa: ANA, nome: "Ana Souza", data_nascimento: "1990-01-01", cpf: "52998224725" },
      { id_pessoa: BETO, nome: "Beto Lima", data_nascimento: "1985-01-01" },
      { id_pessoa: CAIO, nome: "Caio Lima", data_nascimento: "2012-01-01" },
    ],
    dependente: [{ id_dependente: 1, fk_pessoa_id_pessoa: CAIO, fk_responsavel_id_usuario: BETO, vinculo: "Pai" }],
    competicao: [
      { id_competicao: 10, nome_evento: "Copa", modalidade: "Atletismo", data: "2027-01-20", data_termino: "2027-01-21", cidade_uf: "BH/MG" },
      { id_competicao: 11, nome_evento: "Torneio", modalidade: "Judô", data: "2027-02-10", data_termino: "2027-02-10", cidade_uf: "SP/SP" },
      // enviado em 01/12 para competição em 05/12: fora da janela
      { id_competicao: 12, nome_evento: "Regional", modalidade: "Natação", data: "2026-12-05", data_termino: "2026-12-06", cidade_uf: "Franca/SP" },
      { id_competicao: 13, nome_evento: "Antiga", modalidade: "Atletismo", data: "2026-06-01", data_termino: "2026-06-02", cidade_uf: "BH/MG" },
    ],
    auxilio: [
      pedido(1, ANA, "Em análise", "2026-11-20T13:00:00Z", 10),
      pedido(2, BETO, "Em análise", "2026-11-20T18:00:00Z", 11),
      pedido(3, CAIO, "Pendências", "2026-11-21T12:00:00Z", 12),
      pedido(4, ANA, "Encerrado", "2026-03-01T12:00:00Z", 13, { deferido_em: "2026-04-01T12:00:00Z", liberado_em: "2026-04-02", valor_auxilio: 200 }),
      pedido(5, BETO, "Rascunho", null, null),
    ],
    pendencia: [{ id_pendencia: 1, fk_auxilio_id_auxilio: 3, item: "RG", comentario: "Ilegível", prazo: "2026-11-30", resolvida_em: null }],
    configuracao: [{ id: true, solicitacoes_fechadas: false, mensagem_fechado: null, bloqueio_por_prestacao: true,
      faixas_km: [{ ateKm: 100, valor: 200 }, { ateKm: 200, valor: 300 }, { ateKm: null, valor: 400 }], valor_maximo_atleta: null }],
    ciclo_verba: [{ ano: 2026, verba_total: 100000 }], // teto R$ 1.000,00
    documento: [], evento: [], feriado: [], atleta: [], dados_bancarios: [], entidade_desportiva: [],
    endereco: [], telefones: [], usuario: [],
  };
  sessao = { id: "ffffffff-0000-0000-0000-00000000000f", papel: "secretaria", aal: "aal2", db: supabaseFalso(tabelas) };
});

describe("regras da verba e da decisão", () => {
  it("teto é 1% da verba; saldo = teto - (concedido - devolvido) (Q3, Q4)", () => {
    assert.equal(tetoDaVerba(4800000), 48000);
    assert.deepEqual(saldoDaVerba(1000, [{ valor: 300 }, { valor: 400, devolvido: 150.5 }]),
      { teto: 1000, concedido: 700, devolvido: 150.5, saldo: 450.5 });
  });

  it("prazo padrão para corrigir: a véspera da competição (Q28)", () => {
    assert.equal(prazoPadraoCorrecao("2027-01-01"), "2026-12-31");
  });
});

describe("fila (S03)", () => {
  it("só enviados que esperam decisão ou liberação, na ordem do primeiro envio, com as marcas", async () => {
    const fila = await corpo(await SecretariaService.fila(sessao, AGORA));
    assert.deepEqual(fila.map((p) => p.id), [1, 2, 3]);
    assert.deepEqual(fila.map((p) => p.ordem), [2, 3, 4]); // o pedido 4 (março) foi o primeiro envio

    const [ana, beto, caio] = fila;
    // 1 e 2 no mesmo dia em Brasília: empate, com os fatos da RN04 ao lado
    assert.equal(ana.marcas.empate, true);
    assert.equal(beto.marcas.empate, true);
    assert.equal(caio.marcas.empate, false);
    // Ana já recebeu (pedido 4); Atletismo já foi deferido em 2026; Judô não
    assert.equal(ana.marcas.nunca_recebeu, false);
    assert.equal(ana.marcas.modalidade_nao_contemplada, false);
    assert.equal(beto.marcas.nunca_recebeu, true);
    assert.equal(beto.marcas.modalidade_nao_contemplada, true);
    // pedido 3: fora da janela e com prazo de correção vencido (Q28)
    assert.equal(caio.marcas.fora_da_janela, true);
    assert.equal(caio.marcas.prazo_vencido, true);
    assert.equal(caio.responsavel.nome, "Beto Lima");
    assert.equal(ana.marcas.fora_da_janela, false);
  });

  it("encerrados: indeferidos, encerrados e devoluções", async () => {
    const lista = await corpo(await SecretariaService.encerrados(sessao, AGORA));
    assert.deepEqual(lista.map((p) => p.id), [4]);
  });
});

describe("análise (S04)", () => {
  it("traz o pedido, a pessoa, o responsável, a verba e o prazo padrão", async () => {
    const r = await corpo(await SecretariaService.ver(sessao, 3, AGORA));
    assert.equal(r.pessoa_dados.nome, "Caio Lima");
    assert.equal(r.responsavel.nome, "Beto Lima");
    assert.equal(r.responsavel.vinculo, "Pai");
    assert.equal(r.verba.saldo, 800); // 1.000 - 200 do pedido 4
    assert.equal(r.prazo_padrao, "2026-12-04");
    assert.equal(r.marcas.prazo_vencido, true);
  });

  it("rascunho não aparece para a Secretaria", async () => {
    assert.equal((await SecretariaService.ver(sessao, 5, AGORA)).status, 404);
  });
});

describe("deferir (Q39, Q40, Q21)", () => {
  it("valor pela faixa de km ida e volta, com o saldo antes e depois", async () => {
    const r = await corpo(await SecretariaService.decidir(sessao, 1, { acao: "deferir", km: 150 }, AGORA));
    assert.deepEqual(r, { id: 1, situacao: "Deferido", km: 150, valor: 300, saldo_antes: 800, saldo_depois: 500 });
    assert.equal(tabelas.auxilio[0].status_auxilio, "Deferido");
    assert.equal(tabelas.auxilio[0].valor_auxilio, 300);
  });

  it("sem saldo: 409 SEM_VERBA (ela indefere com o motivo)", async () => {
    tabelas.ciclo_verba[0].verba_total = 50000; // teto 500, saldo 300
    const r = await SecretariaService.decidir(sessao, 1, { acao: "deferir", km: 250 }, AGORA);
    assert.equal(r.status, 409);
    assert.equal((await corpo(r)).erro.codigo, "SEM_VERBA");
  });

  it("sem verba cadastrada no ano: 409", async () => {
    tabelas.ciclo_verba = [];
    assert.equal((await corpo(await SecretariaService.decidir(sessao, 1, { acao: "deferir", km: 50 }, AGORA))).erro.codigo, "VERBA_NAO_CADASTRADA");
  });

  it("valor máximo por atleta, quando ligado (Q37)", async () => {
    tabelas.configuracao[0].valor_maximo_atleta = 300; // Ana já recebeu 200 em 2026
    const r = await corpo(await SecretariaService.decidir(sessao, 1, { acao: "deferir", km: 150 }, AGORA));
    assert.equal(r.erro.codigo, "ACIMA_DO_MAXIMO");
  });

  it("km inválido: 422; fora de Em análise: 409", async () => {
    assert.equal((await SecretariaService.decidir(sessao, 1, { acao: "deferir", km: 0 }, AGORA)).status, 422);
    assert.equal((await SecretariaService.decidir(sessao, 3, { acao: "deferir", km: 50 }, AGORA)).status, 409);
    assert.equal((await SecretariaService.decidir(sessao, 1, { acao: "aprovar" }, AGORA)).status, 422);
  });
});

describe("pedir correções (Q28)", () => {
  it("registra os itens com o prazo padrão (véspera da competição) e vai para Pendências", async () => {
    const r = await corpo(await SecretariaService.decidir(sessao, 1, {
      acao: "corrigir", itens: [{ item: "Comprovante de residência", comentario: "Mais de 3 meses" }, { item: "RG", comentario: "Verso" }],
    }, AGORA));
    assert.deepEqual(r, { id: 1, situacao: "Pendências", prazo: "2027-01-19", itens: 2 });
    const novas = tabelas.pendencia.filter((p) => p.fk_auxilio_id_auxilio === 1);
    assert.equal(novas.length, 2);
    assert.equal(tabelas.auxilio[0].status_auxilio, "Pendências");
    assert.equal(tabelas.auxilio[0].enviado_em, "2026-11-20T13:00:00Z"); // a ordem não muda
  });

  it("prazo no passado ou item sem comentário: 422", async () => {
    assert.equal((await SecretariaService.decidir(sessao, 1, { acao: "corrigir", itens: [{ item: "RG", comentario: "x" }], prazo: "2026-11-01" }, AGORA)).status, 422);
    assert.equal((await SecretariaService.decidir(sessao, 1, { acao: "corrigir", itens: [{ item: "RG" }] }, AGORA)).status, 422);
    assert.equal((await SecretariaService.decidir(sessao, 1, { acao: "corrigir", itens: [] }, AGORA)).status, 422);
  });
});

describe("indeferir (Q34)", () => {
  it("assunto da lista e descrição; vale também em Pendências (prazo vencido)", async () => {
    const r = await corpo(await SecretariaService.decidir(sessao, 3, { acao: "indeferir", motivo: "Prazo de correção vencido", descricao: "O RG não foi reenviado." }, AGORA));
    assert.equal(r.situacao, "Indeferido");
    assert.equal(tabelas.auxilio[2].motivo_descricao, "O RG não foi reenviado.");
  });

  it("sem descrição ou com assunto fora da lista: 422", async () => {
    const r = await corpo(await SecretariaService.decidir(sessao, 1, { acao: "indeferir", motivo: "Porque sim", descricao: "" }, AGORA));
    assert.deepEqual(r.erro.campos, ["motivo", "descricao"]);
  });
});

describe("liberar a verba (Q35)", () => {
  beforeEach(() => Object.assign(tabelas.auxilio[0], { status_auxilio: "Deferido", deferido_em: "2026-11-28T12:00:00Z", valor_auxilio: 300 }));

  it("data do depósito e comprovante, que fica na pasta do atleta", async () => {
    const r = await corpo(await SecretariaService.liberar(sessao, 1, { liberado_em: "2026-11-30", comprovante: PDF }, AGORA));
    assert.equal(r.situacao, "Verba liberada");
    assert.equal(tabelas.auxilio[0].liberado_em, "2026-11-30");
    const doc = tabelas.documento.find((d) => d.id_documento === r.comprovante);
    assert.equal(doc.categoria, "comprovante-deposito");
    assert.ok(doc.caminho.startsWith(`${ANA}/comprovante-deposito/`));
    assert.equal(sessao.db.arquivos.size, 1);
  });

  it("data antes do deferimento ou no futuro: 422; pedido não deferido: 409", async () => {
    assert.equal((await SecretariaService.liberar(sessao, 1, { liberado_em: "2026-11-27" }, AGORA)).status, 422);
    assert.equal((await SecretariaService.liberar(sessao, 1, { liberado_em: "2026-12-02" }, AGORA)).status, 422);
    assert.equal((await SecretariaService.liberar(sessao, 2, { liberado_em: "2026-11-30" }, AGORA)).status, 409);
  });
});

describe("painel e configuração (S02)", () => {
  it("verba do ano, devolução confirmada volta ao saldo, contagens e aviso de saldo zero", async () => {
    Object.assign(tabelas.auxilio[3], { devolucao_valor: 50, devolucao_confirmada_em: "2026-05-01T12:00:00Z" });
    const p = await corpo(await SecretariaService.painel(sessao, undefined, AGORA));
    assert.equal(p.ano, 2026);
    assert.deepEqual(p.verba, { cadastrada: true, verba_total: 100000, teto: 1000, concedido: 200, devolvido: 50, saldo: 850 });
    assert.equal(p.saldo_zerado, false);
    assert.equal(p.por_situacao["Em análise"], 2);
    assert.equal(p.por_situacao["Pendências"], 1);
    assert.equal(p.atencao.prazo_vencido, 1);
    assert.deepEqual(p.fila.map((x) => x.id), [1, 2, 3]);
    assert.equal(p.configuracao.solicitacoes_fechadas, false);

    tabelas.ciclo_verba[0].verba_total = 15000; // teto 150 < 200 - 50
    assert.equal((await corpo(await SecretariaService.painel(sessao, undefined, AGORA))).saldo_zerado, true);
  });

  it("liga a chave das solicitações fechadas com a mensagem e troca as faixas de km", async () => {
    const r = await corpo(await SecretariaService.configurar(sessao, {
      solicitacoes_fechadas: true, mensagem_fechado: "Voltamos em março.",
      faixas_km: [{ ateKm: 150, valor: 250 }, { ateKm: null, valor: 450 }],
    }));
    assert.equal(r.solicitacoes_fechadas, true);
    assert.equal(r.mensagem_fechado, "Voltamos em março.");
    assert.deepEqual(r.faixas_km, [{ ateKm: 150, valor: 250 }, { ateKm: null, valor: 450 }]);
  });

  it("faixas fora de ordem ou sem a última sem limite: 422", async () => {
    for (const faixas_km of [[{ ateKm: 200, valor: 1 }, { ateKm: 100, valor: 2 }, { ateKm: null, valor: 3 }], [{ ateKm: 100, valor: 1 }], []]) {
      assert.equal((await SecretariaService.configurar(sessao, { faixas_km })).status, 422);
    }
  });

  it("verba do ano: cadastra e atualiza", async () => {
    let r = await corpo(await SecretariaService.definirVerba(sessao, { ano: 2027, verba_total: 4800000 }));
    assert.equal(r.teto, 48000);
    r = await corpo(await SecretariaService.definirVerba(sessao, { ano: 2026, verba_total: 200000 }));
    assert.deepEqual([r.teto, r.saldo], [2000, 1800]);
    assert.equal(tabelas.ciclo_verba.length, 2);
  });

  it("feriados: cadastra, lista e remove", async () => {
    assert.equal((await SecretariaService.adicionarFeriado(sessao, { dia: "2027-01-20", descricao: "São Sebastião" })).status, 201);
    assert.equal((await corpo(await SecretariaService.feriados(sessao))).length, 1);
    assert.equal((await SecretariaService.removerFeriado(sessao, "2027-01-20")).status, 200);
    assert.equal(tabelas.feriado.length, 0);
    assert.equal((await SecretariaService.adicionarFeriado(sessao, { dia: "20/01/2027", descricao: "x" })).status, 422);
  });
});

// ------------------------------------------------------ verificação em duas etapas

function mfaFalso({ fatores = [], codigoCerto = "123456" } = {}) {
  return {
    removidos: [],
    async fatores() { return { data: fatores, error: null }; },
    async cadastrar() { return { data: { id: "f-novo", totp: { qr_code: "data:image/svg+xml;utf-8,<svg/>", secret: "ABC", uri: "otpauth://x" } }, error: null }; },
    async remover(_t, id) { this.removidos.push(id); return { data: {}, error: null }; },
    async desafiar() { return { data: { id: "d1" }, error: null }; },
    async verificar(_t, _f, _d, codigo) {
      return codigo === codigoCerto
        ? { data: { access_token: "aal2", refresh_token: "r2", expires_in: 3600 }, error: null }
        : { data: null, error: { status: 422, code: "mfa_verification_failed" } };
    },
  };
}

describe("verificação em duas etapas (ADR-06, Q38)", () => {
  const admin = (aal = "aal1") => ({ id: "f", email: "s@x.com", papel: "secretaria", aal, token: "t" });

  it("situação: cadastrar no primeiro acesso, verificar depois, ok com aal2; atleta recebe 403", async () => {
    assert.equal((await corpo(await MfaService.situacao(admin(), mfaFalso()))).mfa, "cadastrar");
    const comApp = mfaFalso({ fatores: [{ id: "f1", factor_type: "totp", status: "verified" }] });
    assert.equal((await corpo(await MfaService.situacao(admin(), comApp))).mfa, "verificar");
    assert.equal((await corpo(await MfaService.situacao(admin("aal2"), mfaFalso()))).mfa, "ok");
    assert.equal((await MfaService.situacao({ ...admin(), papel: "atleta" }, mfaFalso())).status, 403);
  });

  it("cadastrar: recomeça um cadastro não confirmado e devolve o QR code; já cadastrado, 409", async () => {
    const mfa = mfaFalso({ fatores: [{ id: "velho", factor_type: "totp", status: "unverified" }] });
    const r = await corpo(await MfaService.cadastrar(admin(), mfa));
    assert.deepEqual(mfa.removidos, ["velho"]);
    assert.equal(r.fator, "f-novo");
    assert.equal(r.segredo, "ABC");
    const jaTem = mfaFalso({ fatores: [{ id: "f1", factor_type: "totp", status: "verified" }] });
    assert.equal((await MfaService.cadastrar(admin(), jaTem)).status, 409);
  });

  it("verificar: código certo grava a sessão aal2 nos cookies; errado, 400", async () => {
    const mfa = mfaFalso({ fatores: [{ id: "f1", factor_type: "totp", status: "verified" }] });
    const ok = await MfaService.verificar(admin(), { codigo: "123 456" }, mfa);
    assert.equal(ok.status, 200);
    assert.ok(ok.headers.getSetCookie().some((c) => c.startsWith("sb_access=aal2;")));
    const errado = await MfaService.verificar(admin(), { codigo: "000000" }, mfa);
    assert.equal((await corpo(errado)).erro.codigo, "CODIGO_INVALIDO");
    assert.equal((await MfaService.verificar(admin(), { codigo: "12" }, mfa)).status, 422);
    assert.equal((await MfaService.verificar(admin(), { codigo: "123456" }, mfaFalso())).status, 409);
  });
});
