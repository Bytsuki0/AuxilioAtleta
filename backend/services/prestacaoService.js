import { json, erro, falha, erroDoBanco } from '../http.js';
import { ler, dadosInvalidos, opcional, T } from '../entrada.js';
import { diaEmBrasilia, prazoPrestacao, prazoVencido, valorDaDevolucao } from '../regras.js';
import SolicitacaoService from './solicitacaoService.js';
import DocumentoService from './documentoService.js';

/**
 * Prestação de contas (C06-C10 do atleta, S10-S14 da Secretaria).
 *
 * Depois da verba liberada, o atleta tem até 3 dias úteis depois do término da
 * competição (Q11, Q42) para enviar: as notas (tipo, em nome de quem, valor,
 * data, CNPJ do emissor e a imagem), ao menos um certificado e o print da
 * divulgação (Q56, RN16). Colocação e relatório são opcionais.
 *
 * A Secretaria aprova ou recusa nota por nota, pode pedir correção (o reenvio
 * tem o mesmo prazo de 3 dias úteis, contado do pedido de correção), e conclui:
 * a devolução é o concedido menos os aprovados (RN10). Sem devolução, ou com a
 * devolução confirmada, o processo é encerrado e os documentos do pedido saem
 * do bucket (Doc. §7.1); ficam só os de identidade, que são da conta.
 *
 * `sessao.db` é o cliente de quem está logado (o RLS confere o dono ou a Secretaria com aal2).
 */

export const TIPOS_DE_DESPESA = ['Transporte', 'Hospedagem', 'Alimentação', 'Inscrição', 'Outra'];
export const EM_NOME_DE = ['Prefeitura', 'Atleta', 'Responsável', 'Outro'];
/** O atleta mexe na prestação só nestas situações. */
const ABERTA = ['Verba liberada', 'Correção da prestação'];
/** A Secretaria acompanha estas na S10. */
export const NA_PRESTACAO = ['Verba liberada', 'Prestação em análise', 'Correção da prestação', 'Devolução'];

const NOTA = {
  tipo: T.lista(TIPOS_DE_DESPESA),
  em_nome_de: T.lista(EM_NOME_DE),
  valor: (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 && v < 1e7 ? { valor: Math.round(v * 100) / 100 } : null),
  data: T.dia(),
  cnpj: opcional(T.cnpj()),
  descricao: opcional(T.texto(500)),
};
const DADOS = { colocacao: opcional(T.texto(100)), relatorio: opcional(T.texto(4000)) };
const ITEM = { item: T.texto(100), comentario: T.texto(1000) };

class PrestacaoService {
  // ------------------------------------------------------------- atleta

  // GET /api/prestacao?id=: notas, certificados, print, prazo e totais
  static async ver(sessao, id, agora = new Date()) {
    const pedido = await SolicitacaoService.buscar(sessao.db, id);
    if (pedido instanceof Response) return pedido;
    if (!NA_PRESTACAO.includes(pedido.status_auxilio) && pedido.status_auxilio !== 'Encerrado') {
      return erro(409, 'SEM_PRESTACAO', 'Este pedido ainda não tem prestação de contas.');
    }
    return json(200, await this.montar(sessao.db, pedido, agora));
  }

  // PUT /api/prestacao?id=: { colocacao?, relatorio? }
  static async salvar(sessao, id, dados, agora = new Date()) {
    const pedido = await this.aberta(sessao, id);
    if (pedido instanceof Response) return pedido;
    const { valores, invalidos } = ler(dados, DADOS);
    if (invalidos.length) return dadosInvalidos(invalidos);
    const prestacao = await this.garantirPrestacao(sessao.db, pedido.id_auxilio);
    if (prestacao instanceof Response) return prestacao;
    const r = await sessao.db.from('prestacao_contas')
      .update({ colocacao: valores.colocacao ?? null, relatorio_resultado: valores.relatorio ?? null })
      .eq('id_prestacao_conta', prestacao.id_prestacao_conta);
    if (r.error) return erroDoBanco(r.error, { origem: 'prestacao', acao: 'salvar a prestação' });
    return json(200, await this.montar(sessao.db, pedido, agora));
  }

  // POST /api/prestacao/notas?id=: { tipo, em_nome_de, valor, data, cnpj?, descricao?, arquivo }
  static async adicionarNota(sessao, id, dados) {
    const pedido = await this.aberta(sessao, id);
    if (pedido instanceof Response) return pedido;
    const { valores, invalidos } = ler(dados, NOTA);
    // "Outra" (material esportivo e o que não dá para prever) exige descrição (Q8, Q24)
    if (valores.tipo === 'Outra' && !valores.descricao && !invalidos.includes('descricao')) invalidos.push('descricao');
    if (!dados?.arquivo) invalidos.push('arquivo');
    if (invalidos.length) return dadosInvalidos(invalidos);

    const prestacao = await this.garantirPrestacao(sessao.db, pedido.id_auxilio);
    if (prestacao instanceof Response) return prestacao;
    const arquivo = await DocumentoService.guardar(sessao.db, { pessoa: pedido.fk_pessoa_id_pessoa, auxilio: pedido.id_auxilio, categoria: 'nota-fiscal', arquivo: dados.arquivo });
    if (arquivo instanceof Response) return arquivo;

    const { data, error } = await sessao.db.from('comprovante').insert({
      fk_auxilio_id_auxilio: pedido.id_auxilio, fk_prestacao_de_contas_id_prestdecontas: prestacao.id_prestacao_conta,
      tipo_despesa: valores.tipo, emitida_em_nome_de: valores.em_nome_de, valor: valores.valor, data_emissao: valores.data,
      cnpj_emissor: valores.cnpj ?? null, descricao: valores.descricao ?? null, fk_documento_id_documento: arquivo.id,
    }).select('id_comprovante').single();
    if (error) {
      await this.apagarDocumento(sessao.db, arquivo.id);
      return erroDoBanco(error, { origem: 'prestacao', acao: 'registrar a nota' });
    }
    // nota fora do CNPJ da Prefeitura não bloqueia: só avisa (Q44, Q55)
    return json(201, { id: data.id_comprovante, aviso: valores.em_nome_de === 'Prefeitura' ? null : 'A regra pede a nota no CNPJ da Prefeitura. A Secretaria vai analisar esta.' });
  }

  // DELETE /api/prestacao/notas?nota=: tira uma nota ainda não analisada e o arquivo dela
  static async removerNota(sessao, nota) {
    if (!/^[1-9]\d*$/.test(String(nota ?? ''))) return erro(400, 'ID_INVALIDO', 'Id inválido.');
    const { data, error } = await sessao.db.from('comprovante').select('id_comprovante, fk_auxilio_id_auxilio, status_comprovante, fk_documento_id_documento')
      .eq('id_comprovante', Number(nota)).maybeSingle();
    if (error) return falha('prestacao', 'buscar a nota', error);
    if (!data) return erro(404, 'NOTA_NAO_ENCONTRADA', 'Nota não encontrada.');
    const pedido = await this.aberta(sessao, data.fk_auxilio_id_auxilio);
    if (pedido instanceof Response) return pedido;
    if (data.status_comprovante !== 'Pendente') return erro(409, 'NOTA_ANALISADA', 'A Secretaria já analisou esta nota; ela fica no histórico.');
    const r = await sessao.db.from('comprovante').delete().eq('id_comprovante', data.id_comprovante);
    if (r.error) return erroDoBanco(r.error, { origem: 'prestacao', acao: 'remover a nota' });
    if (data.fk_documento_id_documento) await this.apagarDocumento(sessao.db, data.fk_documento_id_documento);
    return json(200, { id: data.id_comprovante });
  }

  // POST /api/prestacao/enviar?id=: confere tudo e manda para a Secretaria
  static async enviar(sessao, id, agora = new Date()) {
    const pedido = await this.aberta(sessao, id);
    if (pedido instanceof Response) return pedido;
    const p = await this.montar(sessao.db, pedido, agora);
    if (p.prazo_vencido) {
      return erro(409, 'PRAZO_DA_PRESTACAO_VENCIDO', `O prazo da prestação terminou em ${p.prazo.split('-').reverse().join('/')}. A Secretaria vai calcular a devolução.`);
    }
    const falta = [];
    if (!p.notas.some((n) => n.situacao !== 'Reprovado')) falta.push('notas');
    if (!p.certificados.length) falta.push('certificado');
    if (!p.post.length) falta.push('post-redes');
    if (falta.length) return erro(422, 'PRESTACAO_INCOMPLETA', 'Envie ao menos uma nota, um certificado de participação ou premiação e o print da divulgação.', falta);

    const prestacao = await this.garantirPrestacao(sessao.db, pedido.id_auxilio);
    if (prestacao instanceof Response) return prestacao;
    const r = await sessao.db.from('prestacao_contas')
      .update({ data_entrega: diaEmBrasilia(agora), valor_total_gasto: p.total_gasto })
      .eq('id_prestacao_conta', prestacao.id_prestacao_conta);
    if (r.error) return erroDoBanco(r.error, { origem: 'prestacao', acao: 'registrar a entrega' });
    if (p.pendencias.some((x) => !x.resolvida_em)) {
      const abertas = p.pendencias.filter((x) => !x.resolvida_em).map((x) => x.id);
      const rp = await sessao.db.from('pendencia').update({ resolvida_em: new Date().toISOString() }).in('id_pendencia', abertas);
      if (rp.error) return erroDoBanco(rp.error, { origem: 'prestacao', acao: 'marcar as correções' });
    }
    const { error } = await sessao.db.from('auxilio').update({ status_auxilio: 'Prestação em análise' }).eq('id_auxilio', pedido.id_auxilio);
    if (error) return erroDoBanco(error, { origem: 'prestacao', acao: 'enviar a prestação' });
    return json(200, { id: pedido.id_auxilio, situacao: 'Prestação em análise', total_gasto: p.total_gasto });
  }

  // ---------------------------------------------------------- Secretaria

  // GET /api/secretaria/prestacoes: verba liberada, em análise, em correção e devoluções (S10)
  static async listar(sessao, agora = new Date()) {
    const { data, error } = await sessao.db.from('auxilio').select('*').in('status_auxilio', NA_PRESTACAO);
    if (error) return falha('prestacao', 'listar as prestações', error);
    const itens = [];
    for (const pedido of data) {
      const p = await this.montar(sessao.db, pedido, agora);
      const pessoa = await sessao.db.from('pessoa').select('nome').eq('id_pessoa', pedido.fk_pessoa_id_pessoa).maybeSingle();
      itens.push({
        id: p.id, situacao: p.situacao, pessoa: { id: pedido.fk_pessoa_id_pessoa, nome: pessoa.data?.nome ?? null },
        competicao: p.competicao, prazo: p.prazo, prazo_vencido: p.prazo_vencido, valor_concedido: p.valor_concedido,
        total_gasto: p.total_gasto, total_aprovado: p.total_aprovado, devolucao_valor: p.devolucao_valor,
        notas: p.notas.length, entregue_em: p.entregue_em,
      });
    }
    itens.sort((a, b) => String(a.prazo).localeCompare(String(b.prazo)));
    return json(200, itens);
  }

  // GET /api/secretaria/prestacao?id=: a prestação com o nome do atleta (S11, S14)
  static async verDaSecretaria(sessao, id, agora = new Date()) {
    const pedido = await SolicitacaoService.buscar(sessao.db, id);
    if (pedido instanceof Response) return pedido;
    const p = await this.montar(sessao.db, pedido, agora);
    const pessoa = await sessao.db.from('pessoa').select('nome, cpf').eq('id_pessoa', pedido.fk_pessoa_id_pessoa).maybeSingle();
    return json(200, { ...p, pessoa: { id: pedido.fk_pessoa_id_pessoa, nome: pessoa.data?.nome ?? null, cpf: pessoa.data?.cpf ?? null } });
  }

  // POST /api/secretaria/prestacao/nota?nota=: { situacao: 'Aprovado' | 'Reprovado', motivo? }
  static async analisarNota(sessao, nota, dados) {
    if (!/^[1-9]\d*$/.test(String(nota ?? ''))) return erro(400, 'ID_INVALIDO', 'Id inválido.');
    const situacao = dados?.situacao;
    if (!['Aprovado', 'Reprovado', 'Pendente'].includes(situacao)) return erro(422, 'DADOS_INVALIDOS', 'Aprove ou recuse a nota.', ['situacao']);
    const motivo = typeof dados?.motivo === 'string' ? dados.motivo.trim().slice(0, 1000) : '';
    if (situacao === 'Reprovado' && !motivo) return erro(422, 'DADOS_INVALIDOS', 'Diga por que a nota foi recusada; o atleta lê esse texto.', ['motivo']);
    const { data, error } = await sessao.db.from('comprovante').select('id_comprovante, fk_auxilio_id_auxilio').eq('id_comprovante', Number(nota)).maybeSingle();
    if (error) return falha('prestacao', 'buscar a nota', error);
    if (!data) return erro(404, 'NOTA_NAO_ENCONTRADA', 'Nota não encontrada.');
    const pedido = await SolicitacaoService.buscar(sessao.db, data.fk_auxilio_id_auxilio);
    if (pedido instanceof Response) return pedido;
    if (pedido.status_auxilio !== 'Prestação em análise') return this.foraDeAnalise(pedido);
    const r = await sessao.db.from('comprovante')
      .update({ status_comprovante: situacao, motivo_recusa: situacao === 'Reprovado' ? motivo : null })
      .eq('id_comprovante', data.id_comprovante);
    if (r.error) return erroDoBanco(r.error, { origem: 'prestacao', acao: 'analisar a nota' });
    return json(200, { id: data.id_comprovante, situacao });
  }

  /**
   * POST /api/secretaria/prestacao/decisao?id=:
   *  - { acao: 'corrigir', itens: [{ item, comentario }] } prazo de 3 dias úteis a partir de hoje
   *  - { acao: 'concluir' } todas as notas analisadas; devolução = concedido - aprovados (RN10).
   *    Sem devolução, o processo é encerrado (os documentos do pedido saem).
   */
  static async decidir(sessao, id, dados, agora = new Date()) {
    const pedido = await SolicitacaoService.buscar(sessao.db, id);
    if (pedido instanceof Response) return pedido;
    if (pedido.status_auxilio !== 'Prestação em análise') return this.foraDeAnalise(pedido);
    const p = await this.montar(sessao.db, pedido, agora);

    if (dados?.acao === 'corrigir') {
      const itens = Array.isArray(dados.itens) ? dados.itens : [];
      const lidos = itens.map((i) => ler(i, ITEM));
      if (!itens.length || itens.length > 20 || lidos.some((l) => l.invalidos.length)) {
        return erro(422, 'DADOS_INVALIDOS', 'Informe de 1 a 20 itens, cada um com o que corrigir e um comentário.', ['itens']);
      }
      const feriados = await this.feriados(sessao.db);
      const prazo = prazoPrestacao(diaEmBrasilia(agora), feriados);
      const novas = lidos.map((l) => ({ fk_auxilio_id_auxilio: pedido.id_auxilio, item: l.valores.item, comentario: l.valores.comentario, prazo }));
      const ins = await sessao.db.from('pendencia').insert(novas);
      if (ins.error) return erroDoBanco(ins.error, { origem: 'prestacao', acao: 'registrar as correções' });
      const { error } = await sessao.db.from('auxilio').update({ status_auxilio: 'Correção da prestação' }).eq('id_auxilio', pedido.id_auxilio);
      if (error) return erroDoBanco(error, { origem: 'prestacao', acao: 'pedir a correção' });
      return json(200, { id: pedido.id_auxilio, situacao: 'Correção da prestação', prazo });
    }

    if (dados?.acao === 'concluir') {
      if (p.notas.some((n) => n.situacao === 'Pendente')) return erro(409, 'NOTAS_PENDENTES', 'Aprove ou recuse todas as notas antes de concluir.');
      const devolucao = valorDaDevolucao(p.valor_concedido, p.total_aprovado);
      if (devolucao > 0) {
        const { error } = await sessao.db.from('auxilio').update({ status_auxilio: 'Devolução', devolucao_valor: devolucao }).eq('id_auxilio', pedido.id_auxilio);
        if (error) return erroDoBanco(error, { origem: 'prestacao', acao: 'registrar a devolução' });
        return json(200, { id: pedido.id_auxilio, situacao: 'Devolução', devolucao_valor: devolucao, total_aprovado: p.total_aprovado });
      }
      const fim = await this.encerrar(sessao.db, pedido.id_auxilio, { devolucao_valor: 0 });
      if (fim) return fim;
      return json(200, { id: pedido.id_auxilio, situacao: 'Encerrado', devolucao_valor: 0, total_aprovado: p.total_aprovado });
    }
    return erro(422, 'DADOS_INVALIDOS', 'Escolha pedir correção ou concluir.', ['acao']);
  }

  // POST /api/secretaria/devolucao?id=: confirma o pagamento da devolução e encerra (Q29)
  static async confirmarDevolucao(sessao, id) {
    const pedido = await SolicitacaoService.buscar(sessao.db, id);
    if (pedido instanceof Response) return pedido;
    if (pedido.status_auxilio !== 'Devolução') return this.foraDeAnalise(pedido);
    const fim = await this.encerrar(sessao.db, pedido.id_auxilio, { devolucao_confirmada_em: new Date().toISOString() });
    if (fim) return fim;
    return json(200, { id: pedido.id_auxilio, situacao: 'Encerrado' });
  }

  // ----------------------------------------------------------- auxiliares

  /** Encerra e apaga os documentos do pedido (Doc. §7.1). Null se deu certo, ou a resposta de erro. */
  static async encerrar(db, idAuxilio, campos = {}) {
    const { error } = await db.from('auxilio').update({ status_auxilio: 'Encerrado', ...campos }).eq('id_auxilio', idAuxilio);
    if (error) return erroDoBanco(error, { origem: 'prestacao', acao: 'encerrar o processo' });
    const apagou = await DocumentoService.apagarDoPedido(db, idAuxilio);
    if (apagou) console.error('[prestacao] encerrado sem apagar todos os documentos do pedido', idAuxilio);
    return null;
  }

  /** A prestação inteira, como as telas mostram. */
  static async montar(db, pedido, agora) {
    const [competicao, notas, docs, pendencias, prestacao, feriados] = await Promise.all([
      pedido.fk_competicao_id_competicao
        ? db.from('competicao').select('nome_evento, data, data_termino, cidade_uf, modalidade').eq('id_competicao', pedido.fk_competicao_id_competicao).maybeSingle()
        : { data: null },
      db.from('comprovante').select('*').eq('fk_auxilio_id_auxilio', pedido.id_auxilio).order('data_emissao'),
      db.from('documento').select('id_documento, categoria, enviado_em').eq('fk_auxilio_id_auxilio', pedido.id_auxilio),
      db.from('pendencia').select('id_pendencia, item, comentario, prazo, criada_em, resolvida_em').eq('fk_auxilio_id_auxilio', pedido.id_auxilio).order('criada_em'),
      db.from('prestacao_contas').select('*').eq('fk_auxilio_id_auxilio', pedido.id_auxilio).maybeSingle(),
      this.feriados(db),
    ]);
    const c = competicao.data;
    const docsPedido = docs.data ?? [];
    const lista = (notas.data ?? []).map((n) => ({
      id: n.id_comprovante, tipo: n.tipo_despesa, em_nome_de: n.emitida_em_nome_de, valor: Number(n.valor), data: n.data_emissao,
      cnpj: n.cnpj_emissor, descricao: n.descricao, situacao: n.status_comprovante, motivo_recusa: n.motivo_recusa ?? null,
      documento: n.fk_documento_id_documento ?? null,
    }));
    const soma = (arr) => Math.round(arr.reduce((s, n) => s + n.valor * 100, 0)) / 100;
    const abertas = (pendencias.data ?? []).filter((x) => !x.resolvida_em);
    // prazo: 3 dias úteis depois do término; em correção, o da correção (mesma duração)
    let prazo = c?.data_termino ? prazoPrestacao(c.data_termino, feriados) : null;
    if (pedido.status_auxilio === 'Correção da prestação' && abertas.length) prazo = abertas.map((x) => x.prazo).filter(Boolean).sort().pop() ?? prazo;
    const concedido = pedido.valor_auxilio === null || pedido.valor_auxilio === undefined ? 0 : Number(pedido.valor_auxilio);
    const aprovado = soma(lista.filter((n) => n.situacao === 'Aprovado'));
    return {
      id: pedido.id_auxilio,
      situacao: pedido.status_auxilio,
      pessoa_do_pedido: pedido.fk_pessoa_id_pessoa,
      enviado_em: pedido.enviado_em,
      competicao: c ? { nome_evento: c.nome_evento, data_inicio: c.data, data_termino: c.data_termino, cidade_uf: c.cidade_uf, modalidade: c.modalidade } : null,
      valor_concedido: concedido,
      liberado_em: pedido.liberado_em,
      prazo,
      prazo_vencido: !!prazo && ABERTA.includes(pedido.status_auxilio) && prazoVencido(prazo, agora),
      notas: lista,
      total_gasto: soma(lista.filter((n) => n.situacao !== 'Reprovado')),
      total_aprovado: aprovado,
      devolucao_valor: pedido.devolucao_valor ?? (pedido.status_auxilio === 'Prestação em análise' ? valorDaDevolucao(concedido, aprovado) : null),
      devolucao_confirmada_em: pedido.devolucao_confirmada_em ?? null,
      certificados: docsPedido.filter((d) => d.categoria === 'certificado').map((d) => ({ id: d.id_documento, enviado_em: d.enviado_em })),
      post: docsPedido.filter((d) => d.categoria === 'post-redes').map((d) => ({ id: d.id_documento, enviado_em: d.enviado_em })),
      comprovante_devolucao: docsPedido.filter((d) => d.categoria === 'comprovante-devolucao').map((d) => ({ id: d.id_documento, enviado_em: d.enviado_em }))[0] ?? null,
      comprovante_deposito: docsPedido.filter((d) => d.categoria === 'comprovante-deposito').map((d) => ({ id: d.id_documento }))[0] ?? null,
      colocacao: prestacao.data?.colocacao ?? null,
      relatorio: prestacao.data?.relatorio_resultado ?? null,
      entregue_em: prestacao.data?.data_entrega ?? null,
      pendencias: (pendencias.data ?? []).filter((x) => !pedido.liberado_em || x.criada_em >= pedido.liberado_em)
        .map((x) => ({ id: x.id_pendencia, item: x.item, comentario: x.comentario, prazo: x.prazo, criada_em: x.criada_em, resolvida_em: x.resolvida_em })),
    };
  }

  // o pedido da pessoa com a prestação aberta para ela mexer
  static async aberta(sessao, id) {
    const pedido = await SolicitacaoService.buscar(sessao.db, id);
    if (pedido instanceof Response) return pedido;
    if (!ABERTA.includes(pedido.status_auxilio)) return erro(409, 'PRESTACAO_TRAVADA', 'A prestação de contas deste pedido não está aberta para mudanças.');
    return pedido;
  }

  static async garantirPrestacao(db, idAuxilio) {
    const atual = await db.from('prestacao_contas').select('id_prestacao_conta').eq('fk_auxilio_id_auxilio', idAuxilio).maybeSingle();
    if (atual.error) return falha('prestacao', 'buscar a prestação', atual.error);
    if (atual.data) return atual.data;
    const nova = await db.from('prestacao_contas').insert({ fk_auxilio_id_auxilio: idAuxilio }).select('id_prestacao_conta').single();
    if (nova.error) return erroDoBanco(nova.error, { origem: 'prestacao', acao: 'abrir a prestação' });
    return nova.data;
  }

  static async apagarDocumento(db, idDocumento) {
    const { data } = await db.from('documento').select('id_documento, caminho').eq('id_documento', idDocumento);
    if (data?.length) await DocumentoService.apagarLinhas(db, data);
  }

  static async feriados(db) {
    const { data } = await db.from('feriado').select('dia');
    return (data ?? []).map((f) => f.dia);
  }

  static foraDeAnalise(pedido) {
    return erro(409, 'SITUACAO_NAO_PERMITE', `O processo está em "${pedido.status_auxilio}" e não aceita esta ação.`);
  }
}

export default PrestacaoService;
