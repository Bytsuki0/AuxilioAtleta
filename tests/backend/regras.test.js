import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  janela, valorDaFaixa, diaUtil, prazoPrestacao, prazoVencido, idadeEm,
  documentosExigidos, empatesDoDia, podeEnviar, diaEmBrasilia, MENSAGEM_FECHADO,
} from "../../backend/regras.js";

describe("janela de 90 a 45 dias (RN01)", () => {
  it("45 e 90 dias estão dentro; 44 e 91, fora", () => {
    assert.equal(janela("2027-01-14", "2026-11-30").dentro, true); // 45
    assert.equal(janela("2027-02-28", "2026-11-30").dentro, true); // 90
    assert.equal(janela("2027-01-13", "2026-11-30").dentro, false); // 44
    assert.equal(janela("2027-03-01", "2026-11-30").dentro, false); // 91
  });

  it("diz as datas de competição que caberiam", () => {
    const j = janela("2026-12-10", "2026-11-30");
    assert.deepEqual({ dias: j.dias, de: j.de, ate: j.ate }, { dias: 10, de: "2027-01-14", ate: "2027-02-28" });
  });
});

describe("valor pela distância de ida e volta (Q39)", () => {
  it("faixas do Anexo I", () => {
    assert.equal(valorDaFaixa(1), 200);
    assert.equal(valorDaFaixa(100), 200);
    assert.equal(valorDaFaixa(100.5), 300);
    assert.equal(valorDaFaixa(200), 300);
    assert.equal(valorDaFaixa(201), 400);
    assert.equal(valorDaFaixa(740), 400);
  });

  it("distância inválida não tem valor", () => {
    for (const km of [0, -5, "abc", null, NaN]) assert.equal(valorDaFaixa(km), null);
  });

  it("lê a tabela de configuracao.faixas_km (última faixa com ateKm null)", () => {
    const doBanco = [{ ateKm: 100, valor: 200 }, { ateKm: 200, valor: 300 }, { ateKm: null, valor: 400 }];
    assert.equal(valorDaFaixa(90, doBanco), 200);
    assert.equal(valorDaFaixa(5000, doBanco), 400);
  });

  it("aceita outra tabela (configuração)", () => {
    assert.equal(valorDaFaixa(150, [{ ateKm: Infinity, valor: 999 }, { ateKm: 120, valor: 1 }]), 999);
    assert.equal(valorDaFaixa(100, [{ ateKm: Infinity, valor: 999 }, { ateKm: 120, valor: 1 }]), 1);
  });
});

describe("prazo da prestação: 3 dias úteis depois do término (Q42)", () => {
  it("término na quarta: vence na segunda", () => {
    assert.equal(prazoPrestacao("2026-12-02"), "2026-12-07");
  });

  it("término na sexta: vence na quarta", () => {
    assert.equal(prazoPrestacao("2026-12-04"), "2026-12-09");
  });

  it("pula feriados", () => {
    assert.equal(prazoPrestacao("2026-12-02", ["2026-12-03"]), "2026-12-08");
    assert.equal(diaUtil("2026-12-25", ["2026-12-25"]), false);
    assert.equal(diaUtil("2026-12-05"), false); // sábado
  });

  it("vale até 23:59 do último dia, em Brasília", () => {
    assert.equal(prazoVencido("2026-12-07", new Date("2026-12-08T02:59:00Z")), false); // 23:59 em Brasília
    assert.equal(prazoVencido("2026-12-07", new Date("2026-12-08T03:00:01Z")), true);
  });
});

describe("idade e documentos (RN05-RN08)", () => {
  it("idade em anos completos", () => {
    assert.equal(idadeEm("2008-11-30", "2026-11-30"), 18);
    assert.equal(idadeEm("2008-12-01", "2026-11-30"), 17);
    assert.equal(idadeEm("2008-02-29", "2026-02-28"), 17);
  });

  it("menor de 16: termo dos pais, identidade do responsável e boletim; sem certidão", () => {
    const d = documentosExigidos(15);
    for (const x of ["termo-pais", "identidade-responsavel", "boletim-ou-declaracao"]) assert.ok(d.includes(x), x);
    assert.ok(!d.includes("certidao-criminal"));
  });

  it("16 e 17: termo dos pais, sem boletim nem certidão", () => {
    const d = documentosExigidos(17);
    assert.ok(d.includes("termo-pais"));
    assert.ok(!d.includes("boletim-ou-declaracao"));
    assert.ok(!d.includes("certidao-criminal"));
  });

  it("18 ou mais: certidão criminal, sem documentos de menor", () => {
    const d = documentosExigidos(18);
    assert.ok(d.includes("certidao-criminal"));
    assert.ok(!d.includes("termo-pais") && !d.includes("boletim-ou-declaracao"));
  });

  it("todos: requerimento, termo de compromisso, identidade e os dois comprovantes de residência", () => {
    for (const idade of [10, 30]) {
      for (const x of ["requerimento", "termo-compromisso", "identidade", "competicao", "curriculo", "residencia-atual", "residencia-antiga"]) {
        assert.ok(documentosExigidos(idade).includes(x), `${idade}: ${x}`);
      }
    }
  });
});

describe("empate do dia (Q5, Q23)", () => {
  it("agrupa pedidos do mesmo dia em Brasília, na ordem de envio", () => {
    const grupos = empatesDoDia([
      { id: 3, enviadoEm: "2026-11-30T20:00:00Z" },
      { id: 1, enviadoEm: "2026-11-30T10:00:00Z" },
      { id: 2, enviadoEm: "2026-12-01T02:30:00Z" }, // 23:30 do dia 30 em Brasília
      { id: 4, enviadoEm: "2026-12-01T03:30:00Z" }, // já é dia 1
    ]);
    assert.deepEqual(grupos, [[1, 3, 2]]);
  });

  it("dia em Brasília", () => {
    assert.equal(diaEmBrasilia(new Date("2026-12-01T02:59:59Z")), "2026-11-30");
  });
});

describe("pode enviar? (Q22, Q43, Q58)", () => {
  it("solicitações fechadas, com a mensagem dela ou a padrão", () => {
    assert.deepEqual(podeEnviar({ fechado: true }), { pode: false, codigo: "SOLICITACOES_FECHADAS", mensagem: MENSAGEM_FECHADO });
    assert.equal(podeEnviar({ fechado: true, mensagem: " Volta em março. " }).mensagem, "Volta em março.");
  });

  it("bloqueio por prestação: ligado por padrão, desligável", () => {
    assert.equal(podeEnviar({ pendenciaFinanceira: true }).codigo, "PRESTACAO_PENDENTE");
    assert.deepEqual(podeEnviar({ pendenciaFinanceira: true, bloqueioLigado: false }), { pode: true });
    assert.deepEqual(podeEnviar(), { pode: true });
  });
});
