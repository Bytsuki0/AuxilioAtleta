/**
 * Regras do programa Auxílio Atleta, num lugar só (ASR07: quando a lei mudar,
 * muda aqui, com teste). Funções puras: datas, idades, km e configuração
 * entram; decisões saem. Nada de banco, rede ou relógio escondido: "hoje" e
 * "agora" vêm sempre como parâmetro.
 *
 * Fontes: Lei Municipal nº 4.817/2021, Anexo I e checklist da SESPP (pasta
 * "Secretaria Atual") e as decisões Q1-Q58 do plano do MVP.
 *
 * Datas de calendário são texto 'AAAA-MM-DD'. O dia vale no horário de
 * Brasília (UTC-3, sem horário de verão desde 2019).
 */

const UM_DIA = 24 * 60 * 60 * 1000;
const FUSO_BRASILIA = -3 * 60 * 60 * 1000;

const comoData = (dia) => new Date(`${dia}T00:00:00Z`);
const comoDia = (data) => data.toISOString().slice(0, 10);
const somarDias = (dia, n) => comoDia(new Date(comoData(dia).getTime() + n * UM_DIA));
const diasEntre = (de, ate) => Math.round((comoData(ate) - comoData(de)) / UM_DIA);

/** Dia de calendário em Brasília para um instante (Date). */
export function diaEmBrasilia(instante) {
  return comoDia(new Date(instante.getTime() + FUSO_BRASILIA));
}

// ------------------------------------------------------------- janela (RN01)

/** O pedido é feito de 90 a 45 dias antes do início da competição. */
export const JANELA = { minimoDias: 45, maximoDias: 90 };

/**
 * Situação do pedido em relação à janela. Fora da janela o envio é aceito,
 * com aviso, e a Secretaria decide (Q20).
 * Devolve { dentro, dias, de, ate }: `de` e `ate` são as datas de início de
 * competição que estariam dentro da janela se o pedido fosse enviado hoje.
 */
export function janela(dataInicioCompeticao, diaDoEnvio) {
  const dias = diasEntre(diaDoEnvio, dataInicioCompeticao);
  return {
    dentro: dias >= JANELA.minimoDias && dias <= JANELA.maximoDias,
    dias,
    de: somarDias(diaDoEnvio, JANELA.minimoDias),
    ate: somarDias(diaDoEnvio, JANELA.maximoDias),
  };
}

// ------------------------------------------------- valor pela distância (Q39)

/**
 * Tabela do Anexo I: valor fixo pela distância de ida e volta, qualquer que
 * seja a duração do evento. É configuração (a lei pode mudar); esta é a padrão.
 */
export const FAIXAS_PADRAO = [
  { ateKm: 100, valor: 200 },
  { ateKm: 200, valor: 300 },
  { ateKm: Infinity, valor: 400 },
];

/**
 * Valor concedido para a distância de ida e volta em km. Distância inválida devolve null.
 * `faixas` pode vir de `configuracao.faixas_km`, onde a última faixa (sem limite)
 * tem `ateKm: null`, porque JSON não tem infinito.
 */
export function valorDaFaixa(kmIdaEVolta, faixas = FAIXAS_PADRAO) {
  const km = Number(kmIdaEVolta);
  if (!Number.isFinite(km) || km <= 0) return null;
  const limite = (f) => (f.ateKm === null || f.ateKm === undefined ? Infinity : Number(f.ateKm));
  const faixa = [...faixas].sort((a, b) => limite(a) - limite(b)).find((f) => km <= limite(f));
  return faixa ? Number(faixa.valor) : null;
}

// ------------------------------------------- prazo da prestação (RN09, Q42)

/** Dia útil: segunda a sexta, fora dos feriados (nacionais e os municipais cadastrados). */
export function diaUtil(dia, feriados = []) {
  const semana = comoData(dia).getUTCDay();
  return semana !== 0 && semana !== 6 && !feriados.includes(dia);
}

/** Prestação de contas: até 3 dias úteis depois do término da competição. Devolve o último dia. */
export const DIAS_UTEIS_PRESTACAO = 3;
export function prazoPrestacao(dataTermino, feriados = [], diasUteis = DIAS_UTEIS_PRESTACAO) {
  let dia = dataTermino;
  for (let contados = 0; contados < diasUteis; ) {
    dia = somarDias(dia, 1);
    if (diaUtil(dia, feriados)) contados++;
  }
  return dia;
}

/** O prazo vale até 23:59:59 do último dia, em Brasília. */
export function prazoVencido(ultimoDia, agora) {
  return agora.getTime() > new Date(`${ultimoDia}T23:59:59.999-03:00`).getTime();
}

// ------------------------------------------- idade e documentos (RN05-RN08)

/** Anos completos em `dia` para quem nasceu em `nascimento`. */
export function idadeEm(nascimento, dia) {
  const [an, mn, dn] = nascimento.split('-').map(Number);
  const [a, m, d] = dia.split('-').map(Number);
  return a - an - (m < mn || (m === mn && d < dn) ? 1 : 0);
}

/**
 * Documentos de um pedido pela idade do atleta no primeiro envio (Q13).
 * Identidade: RG ou CNH (Q18, Q25). Menor de 18: termo dos pais (Anexo III)
 * e identidade do responsável (Q51). Menor de 16: boletim ou declaração da
 * escola (RN08, Q54). 18 ou mais: certidão criminal (RN06, Q53).
 * Residência: os dois comprovantes, o atual e um de mais de um ano (Q52).
 */
export function documentosExigidos(idadeNoEnvio) {
  const docs = [
    'requerimento',
    'termo-compromisso',
    'identidade',
    'competicao',
    'curriculo',
    'residencia-atual',
    'residencia-antiga',
  ];
  if (idadeNoEnvio < 18) docs.push('termo-pais', 'identidade-responsavel');
  if (idadeNoEnvio < 16) docs.push('boletim-ou-declaracao');
  if (idadeNoEnvio >= 18) docs.push('certidao-criminal');
  return docs;
}

// --------------------------------------------------- empate do dia (Q5, Q23)

/**
 * Pedidos enviados no mesmo dia (em Brasília) formam um grupo de empate. A
 * fila nunca é reordenada: o indicador só avisa a Secretaria, que decide.
 * Recebe [{ id, enviadoEm: Date | ISO }] e devolve os grupos com 2 ou mais
 * ids, na ordem de envio.
 */
export function empatesDoDia(pedidos) {
  const porDia = new Map();
  const ordenados = [...pedidos].sort((a, b) => new Date(a.enviadoEm) - new Date(b.enviadoEm));
  for (const p of ordenados) {
    const dia = diaEmBrasilia(new Date(p.enviadoEm));
    porDia.set(dia, [...(porDia.get(dia) ?? []), p.id]);
  }
  return [...porDia.values()].filter((grupo) => grupo.length > 1);
}

// ------------------------------------- pode enviar? (Q22, Q43, Q58)

/**
 * Se um pedido pode ser enviado agora.
 *  - `fechado`: a Secretaria fechou as solicitações (com `mensagem` própria ou a padrão).
 *  - `bloqueioLigado`: chave do bloqueio por prestação (ligada por padrão, Anexo I §8).
 *  - `pendenciaFinanceira`: o atleta do pedido tem prestação vencida ou devolução pendente.
 * Devolve { pode: true } ou { pode: false, codigo, mensagem }.
 */
export const MENSAGEM_FECHADO = 'As solicitações para o Auxílio Atleta estão fechadas por enquanto.';
export function podeEnviar({ fechado = false, mensagem = '', bloqueioLigado = true, pendenciaFinanceira = false } = {}) {
  if (fechado) return { pode: false, codigo: 'SOLICITACOES_FECHADAS', mensagem: mensagem.trim() || MENSAGEM_FECHADO };
  if (bloqueioLigado && pendenciaFinanceira) {
    return {
      pode: false,
      codigo: 'PRESTACAO_PENDENTE',
      mensagem: 'Há uma prestação de contas vencida ou uma devolução pendente em nome deste atleta. Regularize antes de pedir de novo.',
    };
  }
  return { pode: true };
}

// ------------------------------------------------ verba do ano (RN02, Q3, Q4)

/** Teto do programa: 1% da verba anual da Secretaria (RN02), em centavos exatos. */
export function tetoDaVerba(verbaTotal) {
  return Math.round(Number(verbaTotal) * 100 * 0.01) / 100;
}

/**
 * Saldo do ano: teto - (concedido - devolvido) dos pedidos deferidos naquele ano.
 * O pedido consome a verba do ano do deferimento (Q3); a devolução confirmada
 * volta para o saldo do ano que pagou (Q4). `deferidos`: [{ valor, devolvido }].
 */
export function saldoDaVerba(teto, deferidos = []) {
  const centavos = (v) => Math.round(Number(v ?? 0) * 100);
  const concedido = deferidos.reduce((s, d) => s + centavos(d.valor), 0);
  const devolvido = deferidos.reduce((s, d) => s + centavos(d.devolvido), 0);
  const saldo = centavos(teto) - (concedido - devolvido);
  return { teto: Number(teto), concedido: concedido / 100, devolvido: devolvido / 100, saldo: saldo / 100 };
}

// --------------------------------------------- decisão da Secretaria (Q28, Q34)

/** Assuntos do indeferimento (Q34); sempre com uma descrição digitada por ela. */
export const MOTIVOS_INDEFERIMENTO = [
  'Sem verba no ciclo',
  'Fora da janela de 90 a 45 dias',
  'Documentação incompleta ou inválida',
  'Não atende aos requisitos da Lei 4.817/2021',
  'Prazo de correção vencido',
  'Outro',
];

/** Prazo padrão para corrigir: o dia anterior ao início da competição (Q28). */
export function prazoPadraoCorrecao(dataInicioCompeticao) {
  return somarDias(dataInicioCompeticao, -1);
}

// --------------------------------------------------- devolução (RN10)

/** Devolução = concedido - notas aprovadas; gasto acima do concedido não gera devolução. */
export function valorDaDevolucao(concedido, aprovados) {
  const centavos = Math.round(Number(concedido ?? 0) * 100) - Math.round(Number(aprovados ?? 0) * 100);
  return centavos > 0 ? centavos / 100 : 0;
}
