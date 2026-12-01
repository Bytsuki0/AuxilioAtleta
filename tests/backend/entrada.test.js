import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { ler, opcional, T, lerRg, cpfValido, cnpjValido, dataReal } from "../../backend/entrada.js";

const HOJE = () => new Date("2026-11-30T12:00:00Z");
const passa = (tipo, valor, dados = {}) => tipo(valor, dados)?.valor;
const recusa = (tipo, valor, dados = {}) => assert.equal(tipo(valor, dados), null, `devia recusar ${JSON.stringify(valor)}`);

describe("ler()", () => {
  it("devolve os valores limpos e os campos recusados, na ordem do esquema", () => {
    const r = ler({ cpf: "529.982.247-25", email: " Ana@X.com ", celular: "123" }, { email: T.email(), cpf: T.cpf(), celular: T.celular() });
    assert.deepEqual(r.valores, { email: "ana@x.com", cpf: "52998224725" });
    assert.deepEqual(r.invalidos, ["celular"]);
  });

  it("corpo ausente: todo campo obrigatório é recusado", () => {
    assert.deepEqual(ler(null, { a: T.texto(5), b: opcional(T.texto(5)) }).invalidos, ["a"]);
  });

  it("opcional aceita vazio como null", () => {
    assert.deepEqual(ler({ x: "  " }, { x: opcional(T.fixo()) }).valores, { x: null });
    assert.deepEqual(ler({ x: "1" }, { x: opcional(T.fixo()) }).invalidos, ["x"]);
  });
});

describe("tipos", () => {
  it("CPF e CNPJ com dígitos verificadores", () => {
    assert.ok(cpfValido("52998224725"));
    assert.ok(!cpfValido("52998224724"));
    assert.ok(!cpfValido("11111111111"));
    assert.ok(cnpjValido("11222333000181"));
    assert.ok(!cnpjValido("11222333000180"));
    assert.ok(!cnpjValido("00000000000000"));
    assert.equal(passa(T.cnpj(), "11.222.333/0001-81"), "11222333000181");
  });

  it("nome: duas palavras, só letras, espaço, apóstrofo e hífen", () => {
    assert.equal(passa(T.nome(), "  Ana   D'Ávila-Souza "), "Ana D'Ávila-Souza");
    recusa(T.nome(), "Ana");
    recusa(T.nome(), "Ana 2 Souza");
    recusa(T.nome(), "Ana - ");
    recusa(T.nome(10), "Ana Souza Lima");
  });

  it("celular: DDD válido e começa por 9", () => {
    assert.equal(passa(T.celular(), "(35) 99999-9999"), "35999999999");
    recusa(T.celular(), "(20) 99999-9999");
    recusa(T.celular(), "(35) 89999-9999");
    recusa(T.celular(), "3599999999");
  });

  it("fixo: DDD válido e primeiro dígito de 2 a 5", () => {
    assert.equal(passa(T.fixo(), "(35) 3531-2807"), "3535312807");
    recusa(T.fixo(), "(35) 9531-2807");
    recusa(T.fixo(), "(10) 3531-2807");
  });

  it("data: existe, não é futura, até 120 anos e idade mínima", () => {
    assert.ok(dataReal("2024-02-29"));
    assert.equal(dataReal("2025-02-29"), null);
    assert.equal(dataReal("2026-02-31"), null);
    const nasc = T.data({ minIdade: 18, hoje: HOJE });
    assert.equal(passa(nasc, "2008-11-30"), "2008-11-30");
    recusa(nasc, "2008-12-01");
    recusa(T.data({ hoje: HOJE }), "2026-12-01");
    recusa(T.data({ hoje: HOJE }), "1900-01-01");
  });

  it("mês: mora há 1 ano e não antes do nascimento", () => {
    const mora = T.mes({ minAnos: 1, depoisDe: "data_nascimento", hoje: HOJE });
    assert.equal(passa(mora, "2025-11", { data_nascimento: "2000-01-01" }), "2025-11");
    recusa(mora, "2025-12", { data_nascimento: "2000-01-01" });
    recusa(mora, "1999-12", { data_nascimento: "2000-01-15" });
    assert.equal(passa(mora, "2000-01", { data_nascimento: "2000-01-15" }), "2000-01");
    recusa(mora, "2025-13");
  });

  it("senha, confirmação, código, id, booleano, aceite e lista", () => {
    assert.equal(passa(T.senha(), "senha123"), "senha123");
    recusa(T.senha(), "senhasenha");
    recusa(T.senha(), "1234567a".slice(0, 7));
    assert.equal(passa(T.igualA("senha"), "x", { senha: "x" }), "x");
    recusa(T.igualA("senha"), "y", { senha: "x" });
    assert.equal(passa(T.codigo(), " 123456 "), "123456");
    recusa(T.codigo(), "12345");
    assert.equal(passa(T.id(), "7"), 7);
    recusa(T.id(), 0);
    recusa(T.booleano(), "true");
    recusa(T.verdadeiro(), "true");
    assert.equal(passa(T.lista(["Casada", "Casado"]), " Casada "), "Casada");
    recusa(T.lista(["Casada"]), "casada");
  });
});

describe("RG (Q31)", () => {
  it("normaliza e separa a UF do prefixo", () => {
    assert.deepEqual(lerRg("MG-12.345.678"), { numero: "12345678", uf: "MG" });
    assert.deepEqual(lerRg("12.345.678-x"), { numero: "12345678X", uf: null });
    assert.deepEqual(lerRg("sp 1234567"), { numero: "1234567", uf: "SP" });
  });

  it("aceita a CIN (número do CPF)", () => {
    assert.ok(lerRg("529.982.247-25"));
  });

  it("recusa texto, curto, longo, todos iguais e X no meio", () => {
    for (const ruim of ["abc", "1234", "123456789012345", "0000000", "1111111X", "12X45678", "XX12345678", ""]) {
      assert.equal(lerRg(ruim), null, ruim);
    }
  });

  it("o tipo rg devolve o texto como veio e limita a 20 caracteres", () => {
    assert.equal(passa(T.rg(), " MG-12.345.678 "), "MG-12.345.678");
    recusa(T.rg(), "MG - 1 2 . 3 4 5 . 6 7 8 - 9");
  });
});
