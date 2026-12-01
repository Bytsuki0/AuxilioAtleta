import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import PerfilDb from "../../backend/db/perfilDb.js";
import CepService from "../../backend/services/cepService.js";
import PerfilService from "../../backend/services/perfilService.js";
import DependenteService from "../../backend/services/dependenteService.js";

// Troca as consultas do PerfilDb por respostas fixas e anota as chamadas
let originais;
let chamadas;
function banco(respostas) {
  for (const [nome, fn] of Object.entries(respostas)) {
    PerfilDb[nome] = async (...args) => { chamadas.push([nome, ...args.slice(1)]); return fn(...args.slice(1)); };
  }
}
beforeEach(() => { originais = { ...Object.fromEntries(Object.getOwnPropertyNames(PerfilDb).map((n) => [n, PerfilDb[n]])), verificar: CepService.verificar }; chamadas = []; });
afterEach(() => {
  for (const [n, fn] of Object.entries(originais)) if (n !== "verificar" && typeof fn === "function") PerfilDb[n] = fn;
  CepService.verificar = originais.verificar;
});

const SESSAO = { id: "aaaaaaaa-0000-0000-0000-00000000000a", email: "a@x.com", papel: "atleta", aal: "aal1", db: {} };
const DEP = "cccccccc-0000-0000-0000-00000000000c";
const corpo = async (res) => res.json();
const ok = (data = null) => ({ data, error: null });

describe("dependentes", () => {
  it("lista com a idade de hoje (em Brasília) e marca quem fez 18 (Q36)", async () => {
    banco({ dependentes: () => ok([
      { vinculo: "Mãe", pessoa: { id_pessoa: DEP, nome: "Lia Lima", cpf: "1", data_nascimento: "2012-03-01", genero: "Feminino", rg: null, rg_uf: null } },
      { vinculo: "Pai", pessoa: { id_pessoa: "d2", nome: "Rui Lima", cpf: "2", data_nascimento: "2008-12-01", genero: "Masculino", rg: null, rg_uf: null } },
    ]) });
    // 01/12/2026 01:00 UTC ainda é 30/11 em Brasília: Rui faz 18 só "amanhã"
    const lista = await corpo(await DependenteService.listar(SESSAO, new Date("2026-12-01T01:00:00Z")));
    assert.deepEqual(lista.map((d) => [d.nome, d.idade, d.maior_de_idade, d.vinculo]), [["Lia Lima", 14, false, "Mãe"], ["Rui Lima", 17, false, "Pai"]]);
    const depois = await corpo(await DependenteService.listar(SESSAO, new Date("2026-12-01T12:00:00Z")));
    assert.equal(depois[1].maior_de_idade, true);
  });

  it("cadastro: campos inválidos, RG sem UF e UF da frente diferente", async () => {
    const base = { nome: "Lia Lima", cpf: "529.982.247-25", data_nascimento: "2012-03-01", genero: "Feminino", vinculo: "Mãe" };
    assert.deepEqual((await corpo(await DependenteService.criar(SESSAO, { ...base, vinculo: "Tia", cpf: "1" }))).erro.campos, ["cpf", "vinculo"]);
    assert.deepEqual((await corpo(await DependenteService.criar(SESSAO, { ...base, rg: "12.345.678" }))).erro.campos, ["rg_uf"]);
    assert.deepEqual((await corpo(await DependenteService.criar(SESSAO, { ...base, rg: "SP12345678", rg_uf: "MG" }))).erro.campos, ["rg"]);
    assert.equal(chamadas.length, 0, "não devia chegar ao banco");
  });

  it("cadastro: chama a RPC com o RG limpo e grava a UF depois", async () => {
    banco({ cadastrarDependente: () => ok(DEP), atualizarPessoa: () => ok({ id_pessoa: DEP }) });
    const res = await DependenteService.criar(SESSAO, {
      nome: "Lia Lima", cpf: "529.982.247-25", data_nascimento: "2012-03-01", genero: "Feminino", vinculo: "Mãe",
      rg: "MG-12.345.678", rg_uf: "MG",
    });
    assert.equal(res.status, 201);
    assert.equal(chamadas[0][1].p_rg, "12345678");
    assert.equal(chamadas[0][1].p_cpf, "52998224725");
    assert.deepEqual(chamadas[1], ["atualizarPessoa", DEP, { rg_uf: "MG" }]);
  });

  it("cadastro: as regras do banco chegam com a mensagem dele", async () => {
    const valido = { nome: "Lia Lima", cpf: "52998224725", data_nascimento: "2012-03-01", genero: "Feminino", vinculo: "Mãe" };
    banco({ cadastrarDependente: () => ({ data: null, error: { code: "54000", message: "Limite de 5 dependentes por conta. Procure a Secretaria." } }) });
    const limite = await DependenteService.criar(SESSAO, valido);
    assert.equal(limite.status, 429);
    assert.equal((await corpo(limite)).erro.mensagem, "Limite de 5 dependentes por conta. Procure a Secretaria.");
    banco({ cadastrarDependente: () => ({ data: null, error: { code: "23505", message: "CPF ou RG já cadastrado. Procure a Secretaria." } }) });
    assert.equal((await corpo(await DependenteService.criar(SESSAO, valido))).erro.codigo, "CPF_EM_USO");
  });

  it("editar e remover: id inválido, dependente de outra pessoa, e com pedido", async () => {
    assert.equal((await DependenteService.excluir(SESSAO, "abc")).status, 400);
    banco({ dependente: () => ok(null) });
    assert.equal((await DependenteService.excluir(SESSAO, DEP)).status, 404);
    // com pedido: recusa antes de apagar qualquer arquivo
    const comPedido = { ...SESSAO, db: { from: () => ({ select() { return this; }, eq: async () => ({ count: 1, error: null }) }) } };
    banco({ dependente: () => ok({ id_dependente: 1 }), excluirPessoa: () => { throw new Error("não devia apagar"); } });
    const res = await DependenteService.excluir(comPedido, DEP);
    assert.equal(res.status, 409);
    assert.equal((await corpo(res)).erro.codigo, "DEPENDENTE_COM_PEDIDO");
  });
});

describe("perfil", () => {
  const PERFIL = {
    nome: "Ana Souza", data_nascimento: "2000-05-10", rg: "12.345.678", orgao_expedidor: "SSP", rg_uf: "MG",
    genero: "Feminino", estado_civil: "Solteira", id_nacionalidade: 1, id_escolaridade: 1, vinculo_empregaticio: false,
    nome_mae: "Maria Aparecida Souza", nome_pai: "", cep: "37950-001", rua: "Rua A", numero: "10", complemento: "",
    bairro: "Centro", mora_desde: "2020-01", celular: "(35) 99999-9999", telefone_fixo: "",
  };

  it("ver: devolve nos mesmos nomes do cadastro", async () => {
    banco({
      pessoa: () => ok({ id_pessoa: SESSAO.id, nome: "Ana Souza", cpf: "52998224725", tempo_residencia: "2020-01-01", filiacao_mae: "Maria", fk_escolaridade_id_escolaridade: 2 }),
      email: () => ok({ email: "a@x.com" }),
      endereco: () => ok({ cep: "37950001", rua: "Rua A" }),
      telefones: () => ok({ telefone_celular: "35999999999" }),
    });
    const p = await corpo(await PerfilService.ver(SESSAO));
    assert.equal(p.mora_desde, "2020-01");
    assert.equal(p.nome_mae, "Maria");
    assert.equal(p.id_escolaridade, 2);
    assert.equal(p.celular, "35999999999");
  });

  it("salvar: campos inválidos não chegam ao banco; CEP de fora volta 422", async () => {
    const r = await corpo(await PerfilService.atualizar(SESSAO, { ...PERFIL, celular: "123", estado_civil: "Noivo" }));
    assert.deepEqual(r.erro.campos, ["estado_civil", "celular"]);
    CepService.verificar = async () => ({ situacao: "fora" });
    assert.equal((await corpo(await PerfilService.atualizar(SESSAO, PERFIL))).erro.codigo, "CEP_FORA_DO_MUNICIPIO");
    assert.equal(chamadas.length, 0);
  });

  it("salvar: grava pessoa com o RG limpo, cria endereço e telefone se não houver", async () => {
    CepService.verificar = async () => ({ situacao: "ok" });
    banco({
      atualizarPessoa: () => ok({ id_pessoa: SESSAO.id }),
      endereco: () => ok(null), inserirEndereco: () => ok(),
      telefones: () => ok(null), inserirTelefones: () => ok(),
      pessoa: () => ok({ id_pessoa: SESSAO.id }), email: () => ok({ email: "a@x.com" }),
    });
    const res = await PerfilService.atualizar(SESSAO, PERFIL);
    assert.equal(res.status, 200);
    const pessoa = chamadas.find((c) => c[0] === "atualizarPessoa")[2];
    assert.equal(pessoa.rg, "12345678");
    assert.equal(pessoa.tempo_residencia, "2020-01-01");
    assert.equal(pessoa.filiacao_pai, null);
    const end = chamadas.find((c) => c[0] === "inserirEndereco")[1];
    assert.deepEqual([end.cep, end.cidade, end.estado_uf, end.fk_pessoa_id_pessoa], ["37950001", "São Sebastião do Paraíso", "MG", SESSAO.id]);
  });

  it("exportar: vem como anexo e sem cache", async () => {
    banco({ tudo: (tabela) => ok([{ tabela }]) });
    const res = await PerfilService.exportar(SESSAO);
    assert.match(res.headers.get("Content-Disposition"), /attachment/);
    assert.equal(res.headers.get("Cache-Control"), "no-store");
    assert.ok((await corpo(res)).dados.auxilio);
  });

  it("excluir conta: pede a senha; com pedido ou dependentes, não exclui", async () => {
    assert.equal((await PerfilService.excluirConta({}, SESSAO, {})).status, 422);
    banco({ contarAuxilios: () => ({ count: 1, error: null }) });
    assert.equal((await corpo(await PerfilService.excluirConta({}, SESSAO, { senha: "x" }))).erro.codigo, "CONTA_COM_PEDIDO");
    banco({ contarAuxilios: () => ({ count: 0, error: null }), dependentes: () => ok([{}]) });
    assert.equal((await corpo(await PerfilService.excluirConta({}, SESSAO, { senha: "x" }))).erro.codigo, "CONTA_COM_DEPENDENTES");
  });
});
