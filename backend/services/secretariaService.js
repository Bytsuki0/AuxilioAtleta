import { json, erro, falha, erroDoBanco } from '../http.js';
import { ler, dadosInvalidos, opcional, T } from '../entrada.js';
import {
  janela, diaEmBrasilia, empatesDoDia, valorDaFaixa, tetoDaVerba, saldoDaVerba,
  MOTIVOS_INDEFERIMENTO, prazoPadraoCorrecao, prazoPrestacao, MENSAGEM_FECHADO,
} from '../regras.js';
import SolicitacaoService from './solicitacaoService.js';
import DocumentoService from './documentoService.js';

/**
 * Área da Secretaria (S02-S09, S15): fila, análise, decisão, liberação da verba,
 * painel e configuração do programa.
 *
 * Toda rota daqui é do nível 'secretaria' (papel admin e aal2). `sessao.db` é o
 * cliente dela: as políticas do banco conferem de novo que é admin com aal2, e
 * os triggers gravam a linha do tempo como "Secretaria". As regras do programa
 * (valor pela faixa de km, saldo, prazos) vêm de backend/regras.js.
 */

/** Na fila: o que espera decisão ou liberação, sempre na ordem do primeiro envio (Q5, Q23). */
const NA_FILA = ['Em análise', 'Pendências', 'Deferido'];
/** Em Encerrados (S15): o que saiu do fluxo, ou espera o pagamento da devolução. */
const ENCERRADOS = ['Indeferido', 'Encerrado', 'Devolução'];
/** Prestação de contas em curso (Fase 8): o painel mostra o prazo de cada uma. */
const EM_PRESTACAO = ['Verba liberada', 'Prestação em análise', 'Correção da prestação'];
const SITUACOES = [
  'Em análise', 'Pendências', 'Deferido', 'Verba liberada', 'Prestação em análise',
  'Correção da prestação', 'Devolução', 'Indeferido', 'Encerrado',
];

const DEFERIR = { km: (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= 20000 ? { valor: v } : null) };
const INDEFERIR = { motivo: T.lista(MOTIVOS_INDEFERIMENTO), descricao: T.texto(2000) };
const PENDENCIA = { item: T.texto(100), comentario: T.texto(1000) };
const LIBERAR = { liberado_em: T.dia() };
const VERBA = {
  ano: T.inteiro(2020, 2100),
  verba_total: (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 1e12 ? { valor: Math.round(v * 100) / 100 } : null),
};
const FERIADO = { dia: T.dia(), descricao: T.texto(100) };
const CONFIGURACAO = {
  solicitacoes_fechadas: opcional(T.booleano()),
  mensagem_fechado: opcional(T.texto(300)),
  bloqueio_por_prestacao: opcional(T.booleano()),
};

const anoDe = (instante) => Number(diaEmBrasilia(new Date(instante)).slice(0, 4));
const reais = (v) => Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

class SecretariaService {
  // ------------------------------------------------------------- fila (S03)

  // GET /api/secretaria/fila: pedidos que esperam decisão ou liberação, na ordem do primeiro envio
  static async fila(sessao, agora = new Date()) {
    const { data, error } = await sessao.db.from('auxilio').select('*').in('status_auxilio', NA_FILA).order('enviado_em');
    if (error) return falha('secretaria', 'montar a fila', error);
    const pedidos = data.filter((a) => a.enviado_em).sort((a, b) => new Date(a.enviado_em) - new Date(b.enviado_em));
    const itens = await this.resumir(sessao.db, pedidos, agora);
    if (itens instanceof Response) return itens;
    return json(200, itens);
  }

  // GET /api/secretaria/encerrados: indeferidos, encerrados e devoluções (S15), do mais recente
  static async encerrados(sessao, agora = new Date()) {
    const { data, error } = await sessao.db.from('auxilio').select('*').in('status_auxilio', ENCERRADOS).order('enviado_em', { ascending: false });
    if (error) return falha('secretaria', 'listar os encerrados', error);
    const itens = await this.resumir(sessao.db, data.filter((a) => a.enviado_em), agora);
    if (itens instanceof Response) return itens;
    return json(200, itens.reverse());
  }

  // ---------------------------------------------------------- análise (S04)

  // GET /api/secretaria/solicitacao?id=: o pedido inteiro, a pessoa, as marcas da fila e a verba
  static async ver(sessao, id, agora = new Date()) {
    const pedido = await SolicitacaoService.buscar(sessao.db, id);
    if (pedido instanceof Response) return pedido;
    if (pedido.status_auxilio === 'Rascunho') return erro(404, 'PEDIDO_NAO_ENCONTRADO', 'Pedido não encontrado.');

    const tudo = await SolicitacaoService.montar(sessao.db, pedido);
    const [resumo] = await this.resumir(sessao.db, [pedido], agora);
    const pessoa = await this.dadosDaPessoa(sessao.db, pedido.fk_pessoa_id_pessoa);
    if (pessoa instanceof Response) return pessoa;
    let responsavel = null;
    if (tudo.eh_dependente) {
      const dep = await sessao.db.from('dependente').select('fk_responsavel_id_usuario, vinculo').eq('fk_pessoa_id_pessoa', pedido.fk_pessoa_id_pessoa).maybeSingle();
      if (dep.data) {
        const r = await this.dadosDaPessoa(sessao.db, dep.data.fk_responsavel_id_usuario);
        if (!(r instanceof Response)) responsavel = { ...r, vinculo: dep.data.vinculo };
      }
    }
    const config = await this.configuracao(sessao.db);
    if (config instanceof Response) return config;
    const verba = await this.verbaDoAno(sessao.db, anoDe(agora));
    if (verba instanceof Response) return verba;

    return json(200, {
      ...tudo,
      ordem: resumo.ordem,
      marcas: resumo.marcas,
      idade_no_envio: pedido.idade_no_envio,
      km_distancia: pedido.km_distancia,
      deferido_em: pedido.deferido_em,
      pessoa_dados: pessoa,
      responsavel,
      verba,
      faixas_km: config.faixas_km,
      motivos: MOTIVOS_INDEFERIMENTO,
      prazo_padrao: tudo.competicao?.data_inicio ? prazoPadraoCorrecao(tudo.competicao.data_inicio) : null,
    });
  }

  // ---------------------------------------------------------- decisão (S06-S08)

  /**
   * POST /api/secretaria/decisao?id=: { acao, ... }
   *  - deferir:   { km } ida e volta; o valor é o da faixa (Q39, Q40). Sem saldo, 409 SEM_VERBA (Q21).
   *  - corrigir:  { itens: [{ item, comentario }], prazo? } (padrão: véspera da competição, Q28).
   *  - indeferir: { motivo, descricao } (Q34).
   */
  static async decidir(sessao, id, dados, agora = new Date()) {
    const pedido = await SolicitacaoService.buscar(sessao.db, id);
    if (pedido instanceof Response) return pedido;
    const acao = dados?.acao;
    if (acao === 'deferir') return this.deferir(sessao, pedido, dados, agora);
    if (acao === 'corrigir') return this.pedirCorrecoes(sessao, pedido, dados, agora);
    if (acao === 'indeferir') return this.indeferir(sessao, pedido, dados);
    return erro(422, 'DADOS_INVALIDOS', 'Escolha deferir, pedir correções ou indeferir.', ['acao']);
  }

  static async deferir(sessao, pedido, dados, agora) {
    if (pedido.status_auxilio !== 'Em análise') return this.foraDeAnalise(pedido);
    const { valores, invalidos } = ler(dados, DEFERIR);
    if (invalidos.length) return erro(422, 'DADOS_INVALIDOS', 'Informe a distância de ida e volta, em km.', invalidos);

    const config = await this.configuracao(sessao.db);
    if (config instanceof Response) return config;
    const valor = valorDaFaixa(valores.km, config.faixas_km ?? undefined);
    if (valor === null) return erro(422, 'DADOS_INVALIDOS', 'Distância fora da tabela de km.', ['km']);

    // o pedido consome a verba do ano do deferimento (Q3)
    const ano = anoDe(agora);
    const verba = await this.verbaDoAno(sessao.db, ano);
    if (verba instanceof Response) return verba;
    if (!verba.cadastrada) return erro(409, 'VERBA_NAO_CADASTRADA', `Cadastre a verba de ${ano} no painel antes de deferir.`);
    if (verba.saldo < valor) {
      return erro(409, 'SEM_VERBA', `Saldo de ${ano}: ${reais(verba.saldo)}, menor que ${reais(valor)}. Sem verba no ciclo, o pedido é indeferido com esse motivo.`);
    }
    // valor máximo por atleta no ano: configuração, desligada por padrão (Q37)
    if (config.valor_maximo_atleta != null) {
      const doAtleta = verba.pedidos.filter((p) => p.pessoa === pedido.fk_pessoa_id_pessoa)
        .reduce((s, p) => s + Number(p.valor ?? 0) - Number(p.devolvido ?? 0), 0);
      if (doAtleta + valor > Number(config.valor_maximo_atleta)) {
        return erro(409, 'ACIMA_DO_MAXIMO', `Com este pedido, o atleta passaria do valor máximo de ${reais(config.valor_maximo_atleta)} no ano.`);
      }
    }

    const { error } = await sessao.db.from('auxilio')
      .update({ status_auxilio: 'Deferido', km_distancia: valores.km, valor_auxilio: valor })
      .eq('id_auxilio', pedido.id_auxilio);
    if (error) return erroDoBanco(error, { origem: 'secretaria', acao: 'deferir o pedido' });
    return json(200, {
      id: pedido.id_auxilio, situacao: 'Deferido', km: valores.km, valor,
      saldo_antes: verba.saldo, saldo_depois: Math.round((verba.saldo - valor) * 100) / 100,
    });
  }

  static async pedirCorrecoes(sessao, pedido, dados, agora) {
    if (pedido.status_auxilio !== 'Em análise') return this.foraDeAnalise(pedido);
    const itens = Array.isArray(dados?.itens) ? dados.itens : [];
    if (!itens.length || itens.length > 20) return erro(422, 'DADOS_INVALIDOS', 'Informe de 1 a 20 itens para corrigir.', ['itens']);
    const lidos = itens.map((i) => ler(i, PENDENCIA));
    if (lidos.some((l) => l.invalidos.length)) {
      return erro(422, 'DADOS_INVALIDOS', 'Cada item precisa do que corrigir (até 100 letras) e de um comentário.', ['itens']);
    }

    const competicao = pedido.fk_competicao_id_competicao
      ? await sessao.db.from('competicao').select('data').eq('id_competicao', pedido.fk_competicao_id_competicao).maybeSingle()
      : { data: null };
    const hoje = diaEmBrasilia(agora);
    let prazo = dados?.prazo ?? null;
    if (prazo === null && competicao.data?.data) prazo = prazoPadraoCorrecao(competicao.data.data);
    if (prazo !== null && (!T.dia()(prazo) || prazo < hoje)) return erro(422, 'DADOS_INVALIDOS', 'O prazo precisa ser hoje ou depois.', ['prazo']);

    const novas = lidos.map((l) => ({ fk_auxilio_id_auxilio: pedido.id_auxilio, item: l.valores.item, comentario: l.valores.comentario, prazo }));
    const inseridas = await sessao.db.from('pendencia').insert(novas);
    if (inseridas.error) return erroDoBanco(inseridas.error, { origem: 'secretaria', acao: 'registrar as correções' });
    // a ordem de entrada não muda (RN03): enviado_em fica como está
    const { error } = await sessao.db.from('auxilio').update({ status_auxilio: 'Pendências' }).eq('id_auxilio', pedido.id_auxilio);
    if (error) return erroDoBanco(error, { origem: 'secretaria', acao: 'pedir as correções' });
    return json(200, { id: pedido.id_auxilio, situacao: 'Pendências', prazo, itens: novas.length });
  }

  static async indeferir(sessao, pedido, dados) {
    if (!['Em análise', 'Pendências'].includes(pedido.status_auxilio)) return this.foraDeAnalise(pedido);
    const { valores, invalidos } = ler(dados, INDEFERIR);
    if (invalidos.length) return erro(422, 'DADOS_INVALIDOS', 'Escolha o assunto e escreva a descrição que o atleta vai ler.', invalidos);
    const { error } = await sessao.db.from('auxilio')
      .update({ status_auxilio: 'Indeferido', motivo: valores.motivo, motivo_descricao: valores.descricao })
      .eq('id_auxilio', pedido.id_auxilio);
    if (error) return erroDoBanco(error, { origem: 'secretaria', acao: 'indeferir o pedido' });
    return json(200, { id: pedido.id_auxilio, situacao: 'Indeferido', motivo: valores.motivo });
  }

  // ---------------------------------------------------------- liberação (S09)

  // POST /api/secretaria/liberacao?id=: { liberado_em, comprovante? } data do depósito e, se houver, o comprovante (Q35)
  static async liberar(sessao, id, dados, agora = new Date()) {
    const pedido = await SolicitacaoService.buscar(sessao.db, id);
    if (pedido instanceof Response) return pedido;
    if (pedido.status_auxilio !== 'Deferido') return erro(409, 'NAO_DEFERIDO', 'Só pedido deferido tem a verba liberada.');
    const { valores, invalidos } = ler(dados, LIBERAR);
    const hoje = diaEmBrasilia(agora);
    const deferido = pedido.deferido_em ? diaEmBrasilia(new Date(pedido.deferido_em)) : null;
    if (!invalidos.length && (valores.liberado_em > hoje || (deferido && valores.liberado_em < deferido))) invalidos.push('liberado_em');
    if (invalidos.length) return erro(422, 'DADOS_INVALIDOS', 'A data do depósito vai do deferimento até hoje.', invalidos);

    let comprovante = null;
    if (dados?.comprovante) {
      comprovante = await DocumentoService.guardarDeposito(sessao.db, pedido.fk_pessoa_id_pessoa, pedido.id_auxilio, dados.comprovante);
      if (comprovante instanceof Response) return comprovante;
    }
    const { error } = await sessao.db.from('auxilio')
      .update({ status_auxilio: 'Verba liberada', liberado_em: valores.liberado_em })
      .eq('id_auxilio', pedido.id_auxilio);
    if (error) return erroDoBanco(error, { origem: 'secretaria', acao: 'registrar a liberação' });
    return json(200, { id: pedido.id_auxilio, situacao: 'Verba liberada', liberado_em: valores.liberado_em, comprovante: comprovante?.id ?? null });
  }

  // ------------------------------------------------------------- painel (S02)

  // GET /api/secretaria/painel?ano=: verba, concedido, devolvido, saldo, contagem por situação e a configuração
  static async painel(sessao, anoPedido, agora = new Date()) {
    const ano = anoPedido == null ? anoDe(agora) : Number(anoPedido);
    if (!Number.isInteger(ano) || ano < 2020 || ano > 2100) return erro(400, 'ANO_INVALIDO', 'Ano inválido.');
    const verba = await this.verbaDoAno(sessao.db, ano);
    if (verba instanceof Response) return verba;
    const config = await this.configuracao(sessao.db);
    if (config instanceof Response) return config;

    const { data, error } = await sessao.db.from('auxilio').select('*').in('status_auxilio', SITUACOES);
    if (error) return falha('secretaria', 'contar os pedidos', error);
    const porSituacao = Object.fromEntries(SITUACOES.map((s) => [s, 0]));
    for (const a of data) porSituacao[a.status_auxilio] += 1;

    const naFila = data.filter((a) => NA_FILA.includes(a.status_auxilio) && a.enviado_em)
      .sort((a, b) => new Date(a.enviado_em) - new Date(b.enviado_em));
    const fila = await this.resumir(sessao.db, naFila, agora);
    if (fila instanceof Response) return fila;

    // prestações em curso, com o prazo de 3 dias úteis depois do término (Q42)
    const feriados = await sessao.db.from('feriado').select('dia');
    const dias = (feriados.data ?? []).map((f) => f.dia);
    const emPrestacao = data.filter((a) => EM_PRESTACAO.includes(a.status_auxilio));
    const resumoPrestacao = await this.resumir(sessao.db, emPrestacao, agora);
    if (resumoPrestacao instanceof Response) return resumoPrestacao;
    const prestacoes = resumoPrestacao
      .map((p) => ({ ...p, prazo_prestacao: p.competicao?.data_termino ? prazoPrestacao(p.competicao.data_termino, dias) : null }))
      .sort((a, b) => String(a.prazo_prestacao).localeCompare(String(b.prazo_prestacao)));

    return json(200, {
      ano,
      verba: { cadastrada: verba.cadastrada, verba_total: verba.verba_total, teto: verba.teto, concedido: verba.concedido, devolvido: verba.devolvido, saldo: verba.saldo },
      // o painel só avisa; a chave não liga sozinha (Q22)
      saldo_zerado: verba.cadastrada && verba.saldo <= 0,
      por_situacao: porSituacao,
      atencao: {
        pendencias: porSituacao['Pendências'],
        devolucoes: porSituacao['Devolução'],
        prazo_vencido: fila.filter((p) => p.marcas.prazo_vencido).length,
      },
      fila: fila.slice(0, 5),
      prestacoes: prestacoes.slice(0, 5),
      configuracao: this.semInterno(config),
    });
  }

  // ------------------------------------------------------ configuração (S02)

  // PUT /api/secretaria/configuracao: chave "solicitações fechadas" com a mensagem e chave do bloqueio (Q22, Q43)
  static async configurar(sessao, dados) {
    const { valores, invalidos } = ler(dados, CONFIGURACAO);
    const mudar = {};
    for (const campo of Object.keys(CONFIGURACAO)) if (dados && campo in dados && valores[campo] !== undefined) mudar[campo] = valores[campo];
    if (dados && 'mensagem_fechado' in dados && !dados.mensagem_fechado) mudar.mensagem_fechado = null;
    if (dados && 'faixas_km' in dados) {
      const faixas = this.lerFaixas(dados.faixas_km);
      if (!faixas) invalidos.push('faixas_km');
      else mudar.faixas_km = faixas;
    }
    if (dados && 'valor_maximo_atleta' in dados) {
      const v = dados.valor_maximo_atleta;
      if (v === null || v === '') mudar.valor_maximo_atleta = null;
      else if (typeof v === 'number' && v > 0 && v < 1e9) mudar.valor_maximo_atleta = Math.round(v * 100) / 100;
      else invalidos.push('valor_maximo_atleta');
    }
    if (invalidos.length) return dadosInvalidos(invalidos);
    if (!Object.keys(mudar).length) return erro(422, 'DADOS_INVALIDOS', 'Nada para mudar.');

    const { error } = await sessao.db.from('configuracao').update({ ...mudar, atualizado_em: new Date().toISOString() }).eq('id', true);
    if (error) return erroDoBanco(error, { origem: 'secretaria', acao: 'salvar a configuração' });
    const config = await this.configuracao(sessao.db);
    if (config instanceof Response) return config;
    return json(200, this.semInterno(config));
  }

  // PUT /api/secretaria/verba: { ano, verba_total } a verba anual da Secretaria; o teto é 1% (RN02)
  static async definirVerba(sessao, dados) {
    const { valores, invalidos } = ler(dados, VERBA);
    if (invalidos.length) return dadosInvalidos(invalidos);
    const atual = await sessao.db.from('ciclo_verba').select('ano').eq('ano', valores.ano).maybeSingle();
    if (atual.error) return falha('secretaria', 'buscar a verba', atual.error);
    const linha = { verba_total: valores.verba_total, atualizado_em: new Date().toISOString() };
    const r = atual.data
      ? await sessao.db.from('ciclo_verba').update(linha).eq('ano', valores.ano)
      : await sessao.db.from('ciclo_verba').insert({ ano: valores.ano, ...linha });
    if (r.error) return erroDoBanco(r.error, { origem: 'secretaria', acao: 'salvar a verba' });
    const verba = await this.verbaDoAno(sessao.db, valores.ano);
    if (verba instanceof Response) return verba;
    const { pedidos, ...resumo } = verba;
    return json(200, { ano: valores.ano, ...resumo });
  }

  // ---------------------------------------------------- feriados (Q42)

  // GET /api/secretaria/feriados
  static async feriados(sessao) {
    const { data, error } = await sessao.db.from('feriado').select('dia, descricao').order('dia');
    if (error) return falha('secretaria', 'listar os feriados', error);
    return json(200, data);
  }

  // POST /api/secretaria/feriados: { dia, descricao }
  static async adicionarFeriado(sessao, dados) {
    const { valores, invalidos } = ler(dados, FERIADO);
    if (invalidos.length) return dadosInvalidos(invalidos);
    const { error } = await sessao.db.from('feriado').insert(valores);
    if (error) return erroDoBanco(error, { origem: 'secretaria', acao: 'cadastrar o feriado', trocas: { '23505': erro(409, 'JA_EXISTE', 'Já há um feriado nesse dia.', ['dia']) } });
    return json(201, valores);
  }

  // DELETE /api/secretaria/feriados?dia=
  static async removerFeriado(sessao, dia) {
    if (!T.dia()(dia)) return erro(400, 'DIA_INVALIDO', 'Dia inválido.');
    const { error } = await sessao.db.from('feriado').delete().eq('dia', dia);
    if (error) return erroDoBanco(error, { origem: 'secretaria', acao: 'remover o feriado' });
    return json(200, { dia });
  }

  // ----------------------------------------------------------- auxiliares

  /**
   * Resumo de cada pedido para as listas: pessoa, competição e as marcas da fila
   * (fora da janela, prazo de correção vencido, empate do dia e os fatos da RN04).
   * A ordem é a posição pelo primeiro envio entre todos os pedidos enviados.
   */
  static async resumir(db, pedidos, agora) {
    if (!pedidos.length) return [];
    const ids = pedidos.map((p) => p.id_auxilio);
    const pessoas = [...new Set(pedidos.map((p) => p.fk_pessoa_id_pessoa))];
    const competicoes = pedidos.map((p) => p.fk_competicao_id_competicao).filter(Boolean);
    const [nomes, comps, deps, abertas, enviados, historico] = await Promise.all([
      db.from('pessoa').select('id_pessoa, nome').in('id_pessoa', pessoas),
      competicoes.length ? db.from('competicao').select('id_competicao, nome_evento, modalidade, data, data_termino, cidade_uf').in('id_competicao', competicoes) : { data: [] },
      db.from('dependente').select('fk_pessoa_id_pessoa, fk_responsavel_id_usuario').in('fk_pessoa_id_pessoa', pessoas),
      db.from('pendencia').select('fk_auxilio_id_auxilio, prazo').in('fk_auxilio_id_auxilio', ids).is('resolvida_em', null),
      db.from('auxilio').select('id_auxilio, enviado_em').not('enviado_em', 'is', null),
      // para a RN04: quem já recebeu e que modalidades já foram deferidas no ano
      db.from('auxilio').select('id_auxilio, fk_pessoa_id_pessoa, fk_competicao_id_competicao, deferido_em, liberado_em').not('deferido_em', 'is', null),
    ]);
    for (const r of [nomes, comps, deps, abertas, enviados, historico]) if (r.error) return falha('secretaria', 'montar a lista', r.error);

    const responsaveis = [...new Set((deps.data ?? []).map((d) => d.fk_responsavel_id_usuario))].filter((r) => !pessoas.includes(r));
    const nomesResp = responsaveis.length ? await db.from('pessoa').select('id_pessoa, nome').in('id_pessoa', responsaveis) : { data: [] };
    const nome = new Map([...(nomes.data ?? []), ...(nomesResp.data ?? [])].map((p) => [p.id_pessoa, p.nome]));
    const comp = new Map((comps.data ?? []).map((c) => [c.id_competicao, c]));
    const resp = new Map((deps.data ?? []).map((d) => [d.fk_pessoa_id_pessoa, d.fk_responsavel_id_usuario]));

    const ordem = new Map((enviados.data ?? []).slice()
      .sort((a, b) => new Date(a.enviado_em) - new Date(b.enviado_em))
      .map((a, i) => [a.id_auxilio, i + 1]));
    const hoje = diaEmBrasilia(agora);
    const ano = anoDe(agora);

    // modalidades deferidas no ano (a da competição, Q6) e pessoas que já receberam
    const histComps = (historico.data ?? []).map((h) => h.fk_competicao_id_competicao).filter((c) => c && !comp.has(c));
    const extra = histComps.length ? await db.from('competicao').select('id_competicao, modalidade').in('id_competicao', histComps) : { data: [] };
    const modalidadeDe = new Map([...(comps.data ?? []), ...(extra.data ?? [])].map((c) => [c.id_competicao, c.modalidade]));
    const chave = (m) => String(m ?? '').trim().toLocaleLowerCase('pt-BR');
    const modalidadesDoAno = new Set((historico.data ?? [])
      .filter((h) => anoDe(h.deferido_em) === ano)
      .map((h) => chave(modalidadeDe.get(h.fk_competicao_id_competicao))));
    const jaRecebeu = new Set((historico.data ?? []).filter((h) => h.liberado_em).map((h) => h.fk_pessoa_id_pessoa));

    // empate do dia só entre os que esperam decisão (Q5, Q23)
    const emAnalise = pedidos.filter((p) => ['Em análise', 'Pendências'].includes(p.status_auxilio));
    const empatados = new Set(empatesDoDia(emAnalise.map((p) => ({ id: p.id_auxilio, enviadoEm: p.enviado_em }))).flat());

    return pedidos.map((p) => {
      const c = comp.get(p.fk_competicao_id_competicao);
      const pendencias = (abertas.data ?? []).filter((x) => x.fk_auxilio_id_auxilio === p.id_auxilio);
      const responsavel = resp.get(p.fk_pessoa_id_pessoa);
      return {
        id: p.id_auxilio,
        situacao: p.status_auxilio,
        enviado_em: p.enviado_em,
        ordem: ordem.get(p.id_auxilio) ?? null,
        pessoa: { id: p.fk_pessoa_id_pessoa, nome: nome.get(p.fk_pessoa_id_pessoa) ?? null },
        responsavel: responsavel ? { id: responsavel, nome: nome.get(responsavel) ?? null } : null,
        competicao: c ? { nome_evento: c.nome_evento, modalidade: c.modalidade, data_inicio: c.data, data_termino: c.data_termino, cidade_uf: c.cidade_uf } : null,
        valor_auxilio: p.valor_auxilio,
        motivo: p.motivo,
        marcas: {
          fora_da_janela: !!(c?.data && p.enviado_em && !janela(c.data, diaEmBrasilia(new Date(p.enviado_em))).dentro),
          prazo_vencido: p.status_auxilio === 'Pendências' && pendencias.some((x) => x.prazo && x.prazo < hoje),
          empate: empatados.has(p.id_auxilio),
          modalidade_nao_contemplada: !!c?.modalidade && !modalidadesDoAno.has(chave(c.modalidade)),
          nunca_recebeu: !jaRecebeu.has(p.fk_pessoa_id_pessoa),
        },
      };
    });
  }

  /** Verba do ano: teto e saldo (Q3, Q4). Devolve também os pedidos deferidos no ano. */
  static async verbaDoAno(db, ano) {
    const [ciclo, deferidos] = await Promise.all([
      db.from('ciclo_verba').select('ano, verba_total').eq('ano', ano).maybeSingle(),
      db.from('auxilio').select('id_auxilio, fk_pessoa_id_pessoa, valor_auxilio, devolucao_valor, devolucao_confirmada_em, deferido_em').not('deferido_em', 'is', null),
    ]);
    if (ciclo.error) return falha('secretaria', 'buscar a verba', ciclo.error);
    if (deferidos.error) return falha('secretaria', 'somar os deferimentos', deferidos.error);
    const pedidos = deferidos.data.filter((a) => anoDe(a.deferido_em) === ano).map((a) => ({
      id: a.id_auxilio, pessoa: a.fk_pessoa_id_pessoa, valor: a.valor_auxilio,
      devolvido: a.devolucao_confirmada_em ? a.devolucao_valor : 0,
    }));
    const teto = ciclo.data ? tetoDaVerba(ciclo.data.verba_total) : 0;
    return {
      cadastrada: !!ciclo.data,
      verba_total: ciclo.data ? Number(ciclo.data.verba_total) : null,
      ...saldoDaVerba(teto, pedidos),
      pedidos,
    };
  }

  static async dadosDaPessoa(db, id) {
    const [pessoa, endereco, telefones, usuario] = await Promise.all([
      db.from('pessoa').select('id_pessoa, nome, cpf, data_nascimento, rg, rg_uf, orgao_expedidor, genero').eq('id_pessoa', id).maybeSingle(),
      db.from('endereco').select('cep, rua, numero, complemento, bairro, cidade, estado_uf').eq('fk_pessoa_id_pessoa', id).eq('ativo', true).limit(1).maybeSingle(),
      db.from('telefones').select('telefone_celular, telefone_fixo').eq('fk_pessoa_id_pessoa', id).limit(1).maybeSingle(),
      db.from('usuario').select('email').eq('id_usuario', id).maybeSingle(),
    ]);
    if (pessoa.error) return falha('secretaria', 'buscar a pessoa', pessoa.error);
    if (!pessoa.data) return erro(404, 'PESSOA_NAO_ENCONTRADA', 'Pessoa não encontrada.');
    return { ...pessoa.data, endereco: endereco.data ?? null, telefones: telefones.data ?? null, email: usuario.data?.email ?? null };
  }

  static async configuracao(db) {
    const { data, error } = await db.from('configuracao').select('*').maybeSingle();
    if (error) return falha('secretaria', 'ler a configuração', error);
    return data ?? { solicitacoes_fechadas: false, mensagem_fechado: null, bloqueio_por_prestacao: true, faixas_km: null, valor_maximo_atleta: null };
  }

  static semInterno(config) {
    return {
      solicitacoes_fechadas: !!config.solicitacoes_fechadas,
      mensagem_fechado: config.mensagem_fechado ?? null,
      mensagem_padrao: MENSAGEM_FECHADO,
      bloqueio_por_prestacao: config.bloqueio_por_prestacao !== false,
      faixas_km: config.faixas_km ?? null,
      valor_maximo_atleta: config.valor_maximo_atleta ?? null,
    };
  }

  /** Faixas de km: limites crescentes e a última sem limite (ateKm null). Lista limpa ou null. */
  static lerFaixas(faixas) {
    if (!Array.isArray(faixas) || !faixas.length || faixas.length > 10) return null;
    const limpas = [];
    for (const [i, f] of faixas.entries()) {
      const ultima = i === faixas.length - 1;
      const valor = Number(f?.valor);
      if (!Number.isFinite(valor) || valor <= 0) return null;
      if (ultima) {
        if (f.ateKm !== null) return null;
      } else {
        const ate = Number(f?.ateKm);
        if (!Number.isFinite(ate) || ate <= 0 || (limpas.length && ate <= limpas[limpas.length - 1].ateKm)) return null;
      }
      limpas.push({ ateKm: ultima ? null : Number(f.ateKm), valor: Math.round(valor * 100) / 100 });
    }
    return limpas;
  }

  static foraDeAnalise(pedido) {
    return erro(409, 'SITUACAO_NAO_PERMITE', `O pedido está em "${pedido.status_auxilio}" e não aceita esta decisão.`);
  }
}

export default SecretariaService;
