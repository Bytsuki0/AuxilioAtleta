import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import CepService from "../../backend/services/cepService.js";
import AuthService from "../../backend/services/authService.js";
import LeiService from "../../backend/services/leiService.js";
import { onRequestGet as getCep } from "../../functions/api/cep.js";

const VIACEP_SSP = {
  cep: "37950-001", logradouro: "Praça Doutor Joaquim Mário", bairro: "Centro",
  localidade: "São Sebastião do Paraíso", uf: "MG", ibge: "3164704",
};
const VIACEP_OUTRA = {
  cep: "37960-000", logradouro: "", bairro: "", localidade: "São Tomás de Aquino", uf: "MG", ibge: "3165107",
};
const BRASILAPI_SSP_GERAL = {
  cep: "37950000", state: "MG", city: "São Sebastião do Paraíso", neighborhood: "", street: "",
  ibge: { city: "3164704", state: "31" },
};

// Troca o fetch global por respostas fixas, por serviço
let fetchOriginal;
let chamadas;
function servicos({ viacep, brasilapi }) {
  globalThis.fetch = async (url) => {
    const servico = String(url).includes("viacep") ? viacep : brasilapi;
    chamadas.push(String(url));
    if (servico instanceof Error) throw servico;
    return Response.json(servico.corpo ?? {}, { status: servico.status ?? 200 });
  };
}

beforeEach(() => { fetchOriginal = globalThis.fetch; chamadas = []; });
afterEach(() => { globalThis.fetch = fetchOriginal; });

describe("CepService.verificar", () => {
  it("aceita CEP de São Sebastião do Paraíso pelo ViaCEP, sem chamar a BrasilAPI", async () => {
    servicos({ viacep: { corpo: VIACEP_SSP }, brasilapi: new Error("não devia chamar") });
    const r = await CepService.verificar("37950-001");
    assert.equal(r.situacao, "ok");
    assert.deepEqual(r.endereco, {
      cep: "37950001", rua: "Praça Doutor Joaquim Mário", bairro: "Centro", cidade: "São Sebastião do Paraíso", uf: "MG",
    });
    assert.equal(chamadas.length, 1);
  });

  it("recusa CEP de outra cidade", async () => {
    servicos({ viacep: { corpo: VIACEP_OUTRA }, brasilapi: new Error("não devia chamar") });
    assert.equal((await CepService.verificar("37960000")).situacao, "fora");
  });

  it("CEP geral que o ViaCEP não tem: a BrasilAPI confirma", async () => {
    servicos({ viacep: { corpo: { erro: "true" } }, brasilapi: { corpo: BRASILAPI_SSP_GERAL } });
    const r = await CepService.verificar("37950000");
    assert.equal(r.situacao, "ok");
    assert.equal(r.endereco.rua, "");
  });

  it("nenhum serviço conhece: não encontrado", async () => {
    servicos({ viacep: { corpo: { erro: "true" } }, brasilapi: { status: 404, corpo: { message: "x" } } });
    assert.equal((await CepService.verificar("00000001")).situacao, "nao_encontrado");
  });

  it("ViaCEP fora do ar: usa a BrasilAPI (compara o nome da cidade se não vier IBGE)", async () => {
    servicos({
      viacep: new Error("timeout"),
      brasilapi: { corpo: { ...BRASILAPI_SSP_GERAL, ibge: undefined, city: "Sao Sebastiao do Paraiso" } },
    });
    assert.equal((await CepService.verificar("37950000")).situacao, "ok");
  });

  it("os dois fora do ar: indisponível", async () => {
    servicos({ viacep: new Error("timeout"), brasilapi: { status: 500 } });
    assert.equal((await CepService.verificar("37950001")).situacao, "indisponivel");
  });

  it("formato errado nem consulta", async () => {
    servicos({ viacep: new Error("não devia chamar"), brasilapi: new Error("não devia chamar") });
    assert.equal((await CepService.verificar("3795")).situacao, "invalido");
    assert.equal(chamadas.length, 0);
  });
});

describe("GET /api/cep", () => {
  const pedir = (cep) => getCep({ request: new Request(`http://x/api/cep?cep=${cep}`) });

  it("200 com o endereço", async () => {
    servicos({ viacep: { corpo: VIACEP_SSP }, brasilapi: { status: 500 } });
    const res = await pedir("37950-001");
    assert.equal(res.status, 200);
    assert.equal((await res.json()).bairro, "Centro");
  });

  it("422 CEP_FORA_DO_MUNICIPIO com campos", async () => {
    servicos({ viacep: { corpo: VIACEP_OUTRA }, brasilapi: { status: 500 } });
    const res = await pedir("37960000");
    assert.equal(res.status, 422);
    assert.deepEqual((await res.json()).erro.campos, ["cep"]);
  });

  it("404, 503 e 422 de formato", async () => {
    servicos({ viacep: { corpo: { erro: "true" } }, brasilapi: { status: 404 } });
    assert.equal((await pedir("00000001")).status, 404);
    servicos({ viacep: new Error("x"), brasilapi: new Error("x") });
    assert.equal((await pedir("37950001")).status, 503);
    assert.equal((await pedir("abc")).status, 422);
  });
});

describe("POST /api/auth/cadastro confere o CEP", () => {
  const CADASTRO = {
    nome: "Ana Souza", cpf: "529.982.247-25", data_nascimento: "2000-05-10", email: "ana@email.com",
    celular: "(35) 99999-9999", senha: "senha1234", confirmar_senha: "senha1234", aceite_termos: true,
    rg: "MG-12.345.678", orgao_expedidor: "SSP", rg_uf: "MG", genero: "Feminino", estado_civil: "Solteira",
    id_nacionalidade: 1, id_escolaridade: 1, vinculo_empregaticio: false, nome_mae: "Maria Aparecida Souza",
    nome_pai: "", cep: "37960-000", rua: "Rua das Acácias", numero: "245", complemento: "", bairro: "Centro",
    mora_desde: "2020-01", telefone_fixo: "",
  };

  it("CEP de outra cidade volta 422 antes de chegar no Supabase", async () => {
    servicos({ viacep: { corpo: VIACEP_OUTRA }, brasilapi: { status: 500 } });
    // env vazio: se passasse do CEP, quebraria por falta de SUPABASE_URL
    const res = await AuthService.cadastro({}, CADASTRO);
    assert.equal(res.status, 422);
    const { erro } = await res.json();
    assert.equal(erro.codigo, "CEP_FORA_DO_MUNICIPIO");
    assert.deepEqual(erro.campos, ["cep"]);
  });

  it("UF na frente do RG diferente da UF escolhida: 422 no rg, antes do CEP", async () => {
    servicos({ viacep: new Error("não devia chamar"), brasilapi: new Error("não devia chamar") });
    const res = await AuthService.cadastro({}, { ...CADASTRO, rg: "SP-12.345.678", rg_uf: "MG" });
    assert.equal(res.status, 422);
    assert.deepEqual((await res.json()).erro.campos, ["rg"]);
  });

  it("órgão fora da lista e UF faltando: os dois campos voltam", async () => {
    servicos({ viacep: new Error("não devia chamar"), brasilapi: new Error("não devia chamar") });
    const { rg_uf, ...semUf } = CADASTRO;
    const res = await AuthService.cadastro({}, { ...semUf, orgao_expedidor: "SSP/MG" });
    assert.deepEqual((await res.json()).erro.campos, ["orgao_expedidor", "rg_uf"]);
  });
});

describe("GET /api/leis/arquivo", () => {
  it("id inválido volta 400 sem consultar o banco", async () => {
    const res = await LeiService.arquivo({}, "abc");
    assert.equal(res.status, 400);
    assert.equal((await res.json()).erro.codigo, "ID_INVALIDO");
  });
});
