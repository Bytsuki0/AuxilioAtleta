import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import PrazosService from "../../backend/services/prazosService.js";
import { textoDoAviso, montarEmail, enviarEmail, avisarSituacao } from "../../backend/avisos.js";
import { supabaseFalso } from "./supabaseFalso.js";

const ANA = "aaaaaaaa-0000-0000-0000-00000000000a";
const PAI = "bbbbbbbb-0000-0000-0000-00000000000b";
const AGORA = new Date("2026-12-11T15:00:00Z"); // 11/12/2026

let tabelas, db;
beforeEach(() => {
  tabelas = {
    competicao: [
      { id_competicao: 1, data: "2026-12-05", data_termino: "2026-12-07" }, // prazo da prestação: 10/12 (vencido)
      { id_competicao: 2, data: "2026-12-11", data_termino: "2026-12-12" }, // começa hoje
      { id_competicao: 3, data: "2027-02-01", data_termino: "2027-02-02" },
    ],
    auxilio: [
      { id_auxilio: 1, fk_pessoa_id_pessoa: ANA, status_auxilio: "Verba liberada", fk_competicao_id_competicao: 1, valor_auxilio: 300 },
      { id_auxilio: 2, fk_pessoa_id_pessoa: ANA, status_auxilio: "Em análise", fk_competicao_id_competicao: 2 },
      { id_auxilio: 3, fk_pessoa_id_pessoa: ANA, status_auxilio: "Pendências", fk_competicao_id_competicao: 3 },
      { id_auxilio: 4, fk_pessoa_id_pessoa: ANA, status_auxilio: "Correção da prestação", fk_competicao_id_competicao: 1, valor_auxilio: 400 },
    ],
    pendencia: [
      { id_pendencia: 1, fk_auxilio_id_auxilio: 3, prazo: "2026-12-01", resolvida_em: null }, // vencido: só marca
      { id_pendencia: 2, fk_auxilio_id_auxilio: 4, prazo: "2026-12-10", resolvida_em: null },
    ],
    comprovante: [{ id_comprovante: 1, fk_auxilio_id_auxilio: 4, valor: 150, status_comprovante: "Aprovado" }],
    documento: [{ id_documento: 9, fk_auxilio_id_auxilio: 2, fk_pessoa_id_pessoa: ANA, categoria: "competicao", caminho: `${ANA}/competicao/x.pdf` }],
    feriado: [],
  };
  db = supabaseFalso(tabelas);
});

describe("job diário (D5, Q1, Q27, Q28)", () => {
  it("prestação vencida vira devolução; competição começada sem decisão encerra; prazo de correção vencido só marca", async () => {
    const mudou = await PrazosService.rodar(db, AGORA);
    assert.deepEqual(mudou.map((m) => [m.id, m.para]), [[1, "Devolução"], [2, "Encerrado"], [4, "Devolução"]]);
    assert.equal(tabelas.auxilio[0].devolucao_valor, 300);
    assert.equal(tabelas.auxilio[1].motivo, "Competição realizada sem decisão");
    assert.equal(tabelas.documento.length, 0); // encerrar apaga os documentos do pedido
    assert.equal(tabelas.auxilio[2].status_auxilio, "Pendências");
    assert.equal(tabelas.auxilio[3].devolucao_valor, 250);
  });

  it("antes do prazo, nada muda", async () => {
    const mudou = await PrazosService.rodar(db, new Date("2026-12-09T15:00:00Z"));
    assert.deepEqual(mudou, []);
  });
});

describe("avisos por e-mail (Fase 10)", () => {
  it("texto por situação, sem aviso para as que não pedem", () => {
    assert.match(textoDoAviso({ situacao: "Deferido", competicao: "Copa", valor: 300 }).linhas[0], /R\$\s?300,00/);
    assert.match(textoDoAviso({ situacao: "Indeferido", motivo: "Sem verba no ciclo", motivo_descricao: "Saldo zerado." }).linhas[1], /Sem verba no ciclo\. Saldo zerado\./);
    assert.equal(textoDoAviso({ situacao: "Em análise" }), null);
  });

  it("e-mail só com o primeiro nome e o link, com HTML escapado", () => {
    const m = montarEmail({ para: "a@x.com", nome: "Ana Souza", assunto: "x", linhas: ["<b>oi</b>"], link: "https://site/#C01" });
    assert.match(m.textContent, /^Olá, Ana!/);
    assert.match(m.htmlContent, /&lt;b&gt;oi&lt;\/b&gt;/);
    assert.doesNotMatch(m.textContent, /Souza/);
  });

  it("sem chave do Brevo não envia nem quebra; com chave, manda para o responsável do dependente", async () => {
    assert.equal(await enviarEmail({}, { subject: "x" }), false);
    tabelas.pessoa = [{ id_pessoa: ANA, nome: "Ana Souza" }, { id_pessoa: PAI, nome: "Beto Souza" }];
    tabelas.dependente = [{ id_dependente: 1, fk_pessoa_id_pessoa: ANA, fk_responsavel_id_usuario: PAI }];
    tabelas.usuario = [{ id_usuario: PAI, email: "beto@x.com" }];
    tabelas.auxilio[0].status_auxilio = "Deferido";
    const enviados = [];
    const fetchFalso = async (url, init) => { enviados.push(JSON.parse(init.body)); return { ok: true, status: 201 }; };
    const ok = await avisarSituacao({ BREVO_API_KEY: "k", AVISOS_REMETENTE: "auxilio@pref.gov.br", SITE_URL: "https://site" }, db, 1, { fetchFn: fetchFalso });
    assert.equal(ok, true);
    assert.equal(enviados[0].to[0].email, "beto@x.com");
    assert.match(enviados[0].textContent, /Olá, Beto!/);
    assert.match(enviados[0].textContent, /https:\/\/site\/#C01/);
  });
});
