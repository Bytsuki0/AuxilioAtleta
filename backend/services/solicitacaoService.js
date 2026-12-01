import { json, erro, falha, erroDoBanco } from '../http.js';
import { ler, dadosInvalidos, opcional, T } from '../entrada.js';
import { janela, idadeEm, diaEmBrasilia, documentosExigidos, podeEnviar } from '../regras.js';
import DocumentoService, { IDENTIDADE } from './documentoService.js';

/**
 * Pedido de auxílio (telas A01-A09 e D03-D10): rascunho por seções e envio.
 *
 * Cada tela salva a sua seção (PUT ?secao=). O envio confere tudo de novo com
 * as regras do programa (backend/regras.js) e muda a situação para Em análise;
 * o banco grava a hora do primeiro envio e a idade (trigger auxilio_registra_marcos).
 * `sessao.db` é o cliente de quem está logado: o RLS só deixa mexer nos pedidos
 * da própria pessoa e dos dependentes dela.
 */

const NIVEIS = ['Municipal', 'Regional', 'Estadual', 'Nacional', 'Internacional'];
const EDITAVEL = ['Rascunho', 'Pendências'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Seções do rascunho, nos nomes do corpo da API
const SECOES = {
  // A01: perfil de atleta (fica no atleta e vale para os próximos pedidos)
  atleta: {
    modalidade_principal: T.texto(50),
    paratleta: T.booleano(),
    recebe_bolsa_atleta: T.booleano(),
    contrato_formal_entidade: T.booleano(),
  },
  // A02/D03: a competição pedida
  competicao: {
    nome_evento: T.texto(150),
    realizacao: opcional(T.texto(150)),
    modalidade: T.texto(100),
    categoria: T.texto(50),
    nivel: T.lista(NIVEIS),
    cidade_uf: T.texto(60),
    local: opcional(T.texto(150)),
    data_inicio: T.dia(),
    data_termino: T.dia(),
  },
  // A03/D04: entidade desportiva (fica no atleta)
  entidade: {
    nome: T.texto(150),
    email: opcional(T.email()),
    numero_atleta: opcional(T.texto(30)),
    cnpj: opcional(T.cnpj()),
  },
  // despesas e relevância (Anexo I §5 e §6, Q41)
  despesas: {
    transporte: T.booleano(),
    hospedagem: T.booleano(),
    quant_diaria: opcional(T.inteiro(1, 60)),
    alimentacao: T.booleano(),
    taxa_inscricao: T.booleano(),
    relevancia: opcional(T.texto(2000)),
  },
  // A06/D07: conta (titular é o atleta ou o responsável, Q33)
  conta: {
    titular: T.lista(['atleta', 'responsavel']),
    banco: T.texto(50),
    agencia: T.digitos(10),
    conta: T.digitos(20),
    tipo_conta: T.lista(['Corrente', 'Poupança']),
  },
  // A07/D08 e A08/D09
  termos: { aceito: T.verdadeiro() },
  declaracao: { aceito: T.verdadeiro() },
};

const ITEM_CURRICULO = {
  nome_evento: T.texto(150),
  data: T.dia(),
  colocacao: T.texto(100),
  nivel: T.lista(NIVEIS),
};

class SolicitacaoService {
  // POST /api/solicitacoes: { pessoa? } abre um rascunho para a própria pessoa ou um dependente
  static async criar(sessao, dados, agora = new Date()) {
    const pessoa = dados?.pessoa ?? sessao.id;
    const alvo = await this.pessoaDoPedido(sessao, pessoa, agora);
    if (alvo instanceof Response) return alvo;

    const config = await this.configuracao(sessao.db);
    if (config instanceof Response) return config;
    // fechado: o botão "Pedir auxílio" não abre pedido novo (Q22)
    if (config.solicitacoes_fechadas) {
      const p = podeEnviar({ fechado: true, mensagem: config.mensagem_fechado ?? '' });
      return erro(409, p.codigo, p.mensagem);
    }

    const atleta = await this.garantirAtleta(sessao.db, pessoa);
    if (atleta instanceof Response) return atleta;

    const { data, error } = await sessao.db.from('auxilio').insert({ fk_pessoa_id_pessoa: pessoa }).select('id_auxilio').single();
    if (error) return erroDoBanco(error, { origem: 'solicitacao', acao: 'abrir o pedido' });
    return json(201, { id: data.id_auxilio });
  }

  // GET /api/solicitacoes: os pedidos da pessoa e dos dependentes
  static async listar(sessao) {
    const { data, error } = await sessao.db.from('auxilio')
      .select('id_auxilio, status_auxilio, enviado_em, fk_pessoa_id_pessoa, competicao:competicao!fk_auxilio_competicao(nome_evento, data, data_termino, cidade_uf)')
      .order('id_auxilio', { ascending: false });
    if (error) return falha('solicitacao', 'listar os pedidos', error);
    return json(200, data.map((a) => ({
      id: a.id_auxilio, situacao: a.status_auxilio, enviado_em: a.enviado_em, pessoa: a.fk_pessoa_id_pessoa,
      competicao: a.competicao ? { nome_evento: a.competicao.nome_evento, data_inicio: a.competicao.data, data_termino: a.competicao.data_termino, cidade_uf: a.competicao.cidade_uf } : null,
    })));
  }

  // GET /api/solicitacoes?id=: o pedido inteiro, nas seções do rascunho
  static async ver(sessao, id) {
    const pedido = await this.buscar(sessao.db, id);
    if (pedido instanceof Response) return pedido;
    return json(200, await this.montar(sessao.db, pedido));
  }

  // PUT /api/solicitacoes?id=&secao=: salva uma seção do rascunho
  static async salvar(sessao, id, secao, dados) {
    const esquema = SECOES[secao];
    if (!esquema) return erro(400, 'SECAO_INVALIDA', 'Seção inválida.');
    const pedido = await this.buscar(sessao.db, id);
    if (pedido instanceof Response) return pedido;
    if (!EDITAVEL.includes(pedido.status_auxilio)) return this.travado();

    const { valores, invalidos } = ler(dados, esquema);
    if (secao === 'competicao' && valores.data_inicio && valores.data_termino && valores.data_termino < valores.data_inicio) invalidos.push('data_termino');
    if (secao === 'despesas' && valores.hospedagem && !valores.quant_diaria && !invalidos.includes('quant_diaria')) invalidos.push('quant_diaria');
    if (secao === 'conta' && valores.titular === 'responsavel' && pedido.fk_pessoa_id_pessoa === sessao.id) invalidos.push('titular');
    if (invalidos.length) return dadosInvalidos(invalidos);

    const db = sessao.db;
    const pessoa = pedido.fk_pessoa_id_pessoa;
    let r;
    if (secao === 'atleta') {
      const atleta = await this.garantirAtleta(db, pessoa);
      if (atleta instanceof Response) return atleta;
      r = await db.from('atleta').update(valores).eq('id_atleta', atleta);
    } else if (secao === 'competicao') {
      const atleta = await this.garantirAtleta(db, pessoa);
      if (atleta instanceof Response) return atleta;
      const linha = {
        nome_evento: valores.nome_evento, realizacao: valores.realizacao, modalidade: valores.modalidade,
        categoria: valores.categoria, nivel_comppassada: valores.nivel, cidade_uf: valores.cidade_uf,
        local: valores.local, data: valores.data_inicio, data_termino: valores.data_termino,
      };
      if (pedido.fk_competicao_id_competicao) {
        r = await db.from('competicao').update(linha).eq('id_competicao', pedido.fk_competicao_id_competicao);
      } else {
        const nova = await db.from('competicao').insert({ ...linha, fk_atleta_id_atleta: atleta }).select('id_competicao').single();
        if (nova.error) return erroDoBanco(nova.error, { origem: 'solicitacao', acao: 'salvar a competição' });
        r = await db.from('auxilio').update({ fk_competicao_id_competicao: nova.data.id_competicao }).eq('id_auxilio', pedido.id_auxilio);
      }
    } else if (secao === 'entidade') {
      const atleta = await this.garantirAtleta(db, pessoa);
      if (atleta instanceof Response) return atleta;
      const atual = await db.from('entidade_desportiva').select('id_entdesportiva').eq('fk_atleta_id_atleta', atleta).limit(1).maybeSingle();
      if (atual.error) return falha('solicitacao', 'buscar a entidade', atual.error);
      r = atual.data
        ? await db.from('entidade_desportiva').update(valores).eq('id_entdesportiva', atual.data.id_entdesportiva)
        : await db.from('entidade_desportiva').insert({ ...valores, fk_atleta_id_atleta: atleta });
    } else if (secao === 'despesas') {
      r = await db.from('auxilio').update({ ...valores, quant_diaria: valores.hospedagem ? valores.quant_diaria : null }).eq('id_auxilio', pedido.id_auxilio);
    } else if (secao === 'conta') {
      const titular = valores.titular === 'responsavel' ? sessao.id : pessoa;
      const conta = { banco: valores.banco, agencia: valores.agencia, conta: valores.conta, tipo_conta: valores.tipo_conta, fk_titular_id_pessoa: titular };
      if (pedido.fk_dados_bancarios_id_dadobancario) {
        r = await db.from('dados_bancarios').update(conta).eq('id_dadobancario', pedido.fk_dados_bancarios_id_dadobancario);
      } else {
        const nova = await db.from('dados_bancarios').insert({ ...conta, fk_pessoa_id_pessoa: pessoa }).select('id_dadobancario').single();
        if (nova.error) return erroDoBanco(nova.error, { origem: 'solicitacao', acao: 'salvar a conta' });
        r = await db.from('auxilio').update({ fk_dados_bancarios_id_dadobancario: nova.data.id_dadobancario }).eq('id_auxilio', pedido.id_auxilio);
      }
    } else if (secao === 'termos') {
      r = await db.from('auxilio').update({ termos_aceitos_em: new Date().toISOString() }).eq('id_auxilio', pedido.id_auxilio);
    } else if (secao === 'declaracao') {
      r = await db.from('auxilio').update({ declaracao_em: new Date().toISOString() }).eq('id_auxilio', pedido.id_auxilio);
    }
    if (r?.error) return erroDoBanco(r.error, { origem: 'solicitacao', acao: `salvar ${secao}` });
    return this.ver(sessao, pedido.id_auxilio);
  }

  // POST /api/solicitacoes/curriculo?id=: um item do currículo (até 10, dos últimos 12 meses)
  static async adicionarCurriculo(sessao, id, dados, agora = new Date()) {
    const pedido = await this.buscar(sessao.db, id);
    if (pedido instanceof Response) return pedido;
    if (!EDITAVEL.includes(pedido.status_auxilio)) return this.travado();

    const { valores, invalidos } = ler(dados, ITEM_CURRICULO);
    const hoje = diaEmBrasilia(agora);
    const umAnoAtras = `${Number(hoje.slice(0, 4)) - 1}${hoje.slice(4)}`;
    if (valores.data && (valores.data > hoje || valores.data < umAnoAtras)) invalidos.push('data');
    if (invalidos.length) return dadosInvalidos(invalidos);

    const atuais = await sessao.db.from('competicao').select('id_competicao').eq('fk_auxilio_id_auxilio', pedido.id_auxilio);
    if (atuais.error) return falha('solicitacao', 'contar o currículo', atuais.error);
    if (atuais.data.length >= 10) return erro(409, 'CURRICULO_CHEIO', 'O currículo aceita até 10 competições.');

    const atleta = await this.garantirAtleta(sessao.db, pedido.fk_pessoa_id_pessoa);
    if (atleta instanceof Response) return atleta;
    const { data, error } = await sessao.db.from('competicao').insert({
      nome_evento: valores.nome_evento, data: valores.data, resultado_comppassada: valores.colocacao,
      nivel_comppassada: valores.nivel, fk_atleta_id_atleta: atleta, fk_auxilio_id_auxilio: pedido.id_auxilio,
    }).select('id_competicao').single();
    if (error) return erroDoBanco(error, { origem: 'solicitacao', acao: 'adicionar a competição' });
    return json(201, { id: data.id_competicao });
  }

  // DELETE /api/solicitacoes/curriculo?item=: tira o item e o comprovante dele
  static async removerCurriculo(sessao, item) {
    if (!/^[1-9]\d*$/.test(String(item ?? ''))) return erro(400, 'ID_INVALIDO', 'Id inválido.');
    const { data, error } = await sessao.db.from('competicao').select('id_competicao, fk_auxilio_id_auxilio')
      .eq('id_competicao', Number(item)).not('fk_auxilio_id_auxilio', 'is', null).maybeSingle();
    if (error) return falha('solicitacao', 'buscar o item', error);
    if (!data) return erro(404, 'ITEM_NAO_ENCONTRADO', 'Competição não encontrada.');
    const pedido = await this.buscar(sessao.db, data.fk_auxilio_id_auxilio);
    if (pedido instanceof Response) return pedido;
    if (!EDITAVEL.includes(pedido.status_auxilio)) return this.travado();

    const docs = await sessao.db.from('documento').select('id_documento, caminho').eq('fk_competicao_id_competicao', data.id_competicao);
    if (docs.error) return falha('solicitacao', 'buscar o comprovante', docs.error);
    if (docs.data.length) {
      const semArquivo = await DocumentoService.apagarLinhas(sessao.db, docs.data);
      if (semArquivo) return semArquivo;
    }
    const apagado = await sessao.db.from('competicao').delete().eq('id_competicao', data.id_competicao);
    if (apagado.error) return erroDoBanco(apagado.error, { origem: 'solicitacao', acao: 'remover a competição' });
    return json(200, { id: data.id_competicao });
  }

  // POST /api/solicitacoes/enviar?id=: { confirmar_fora_da_janela? }
  static async enviar(sessao, id, dados, agora = new Date()) {
    const pedido = await this.buscar(sessao.db, id);
    if (pedido instanceof Response) return pedido;
    if (pedido.status_auxilio !== 'Rascunho') return erro(409, 'JA_ENVIADO', 'Este pedido já foi enviado.');

    const alvo = await this.pessoaDoPedido(sessao, pedido.fk_pessoa_id_pessoa, agora);
    if (alvo instanceof Response) return alvo;

    const config = await this.configuracao(sessao.db);
    if (config instanceof Response) return config;
    const pendente = await sessao.db.from('auxilio').select('id_auxilio', { count: 'exact', head: true })
      .eq('fk_pessoa_id_pessoa', pedido.fk_pessoa_id_pessoa).eq('status_auxilio', 'Devolução');
    if (pendente.error) return falha('solicitacao', 'conferir as prestações', pendente.error);
    const pode = podeEnviar({
      fechado: config.solicitacoes_fechadas, mensagem: config.mensagem_fechado ?? '',
      bloqueioLigado: config.bloqueio_por_prestacao, pendenciaFinanceira: pendente.count > 0,
    });
    if (!pode.pode) return erro(409, pode.codigo, pode.mensagem);

    const tudo = await this.montar(sessao.db, pedido);
    const faltando = this.faltando(tudo, alvo.idade, sessao);
    if (faltando.length) return erro(422, 'PEDIDO_INCOMPLETO', 'Ainda falta preencher ou enviar algumas partes do pedido.', faltando);

    // fora da janela de 90 a 45 dias: envia só depois do aviso (Q20); a Secretaria decide
    const j = janela(tudo.competicao.data_inicio, diaEmBrasilia(agora));
    if (!j.dentro && dados?.confirmar_fora_da_janela !== true) {
      const resposta = erro(409, 'FORA_DA_JANELA', `A competição está fora do prazo de 90 a 45 dias. Para hoje, o início teria de ser entre ${j.de} e ${j.ate}. Você pode enviar mesmo assim; a Secretaria decide.`);
      return resposta;
    }

    const { error } = await sessao.db.from('auxilio').update({ status_auxilio: 'Em análise' }).eq('id_auxilio', pedido.id_auxilio);
    if (error) return erroDoBanco(error, { origem: 'solicitacao', acao: 'enviar o pedido' });
    const enviado = await this.buscar(sessao.db, pedido.id_auxilio);
    if (enviado instanceof Response) return enviado;
    return json(200, { id: enviado.id_auxilio, situacao: enviado.status_auxilio, enviado_em: enviado.enviado_em, fora_da_janela: !j.dentro });
  }

  // POST /api/solicitacoes/corrigir?id=: { confirmar_fora_da_janela? } reenvia depois das correções
  static async corrigir(sessao, id, dados, agora = new Date()) {
    const pedido = await this.buscar(sessao.db, id);
    if (pedido instanceof Response) return pedido;
    if (pedido.status_auxilio !== 'Pendências') return erro(409, 'SEM_PENDENCIAS', 'Este pedido não tem correções pedidas.');

    const hoje = diaEmBrasilia(agora);
    const abertas = await sessao.db.from('pendencia').select('id_pendencia, prazo')
      .eq('fk_auxilio_id_auxilio', pedido.id_auxilio).is('resolvida_em', null);
    if (abertas.error) return falha('solicitacao', 'buscar as pendências', abertas.error);
    // prazo vencido: o pedido volta para a Secretaria decidir (Q28); o solicitante não reenvia
    if (abertas.data.some((x) => x.prazo && x.prazo < hoje)) {
      return erro(409, 'PRAZO_DE_CORRECAO_VENCIDO', 'O prazo para corrigir terminou. A Secretaria vai decidir sobre o pedido.');
    }

    const alvo = await this.pessoaDoPedido(sessao, pedido.fk_pessoa_id_pessoa, agora);
    if (alvo instanceof Response && alvo.status !== 409) return alvo; // com 18 durante o processo, continua com o responsável (Q13)
    const tudo = await this.montar(sessao.db, pedido);
    const faltando = this.faltando(tudo, pedido.idade_no_envio ?? alvo.idade, sessao);
    if (faltando.length) return erro(422, 'PEDIDO_INCOMPLETO', 'Ainda falta preencher ou enviar algumas partes do pedido.', faltando);

    // a janela vale em relação ao primeiro envio: só muda se a data da competição mudou (Q12)
    const j = janela(tudo.competicao.data_inicio, diaEmBrasilia(new Date(pedido.enviado_em ?? agora)));
    if (!j.dentro && dados?.confirmar_fora_da_janela !== true) {
      return erro(409, 'FORA_DA_JANELA', `Com a data nova, a competição fica fora do prazo de 90 a 45 dias contado do primeiro envio. Você pode reenviar mesmo assim; a Secretaria decide.`);
    }

    if (abertas.data.length) {
      const r = await sessao.db.from('pendencia').update({ resolvida_em: new Date().toISOString() })
        .in('id_pendencia', abertas.data.map((x) => x.id_pendencia));
      if (r.error) return erroDoBanco(r.error, { origem: 'solicitacao', acao: 'marcar as correções' });
    }
    // volta para Em análise; a ordem de entrada (enviado_em) não muda (RN03)
    const { error } = await sessao.db.from('auxilio').update({ status_auxilio: 'Em análise' }).eq('id_auxilio', pedido.id_auxilio);
    if (error) return erroDoBanco(error, { origem: 'solicitacao', acao: 'reenviar o pedido' });
    return json(200, { id: pedido.id_auxilio, situacao: 'Em análise', enviado_em: pedido.enviado_em });
  }

  // ----------------------------------------------------------- auxiliares

  /** O que ainda falta para enviar (nomes das seções e "documento:<categoria>"). */
  static faltando(t, idade, sessao) {
    const falta = [];
    if (!t.atleta?.modalidade_principal || t.atleta.contrato_formal_entidade === null) falta.push('atleta');
    if (!t.competicao?.data_inicio || !t.competicao?.data_termino) falta.push('competicao');
    if (!t.entidade?.nome) falta.push('entidade');
    const d = t.despesas;
    if (!(d.transporte || d.hospedagem || d.alimentacao || d.taxa_inscricao)) falta.push('despesas');
    if (!t.conta) falta.push('conta');
    if (!t.termos_aceitos_em) falta.push('termos');
    if (!t.declaracao_em) falta.push('declaracao');

    const doPedido = new Set(t.documentos.map((x) => x.categoria));
    for (const doc of documentosExigidos(idade)) {
      if (doc === 'curriculo') continue; // currículo é opcional; cada item tem o seu comprovante (abaixo)
      if (doc === 'identidade') { if (!t.identidade) falta.push('documento:identidade'); continue; }
      if (doc === 'identidade-responsavel') { if (!t.identidade_responsavel) falta.push('documento:identidade-responsavel'); continue; }
      if (!doPedido.has(doc)) falta.push(`documento:${doc}`);
    }
    for (const item of t.curriculo) if (!item.comprovante) falta.push(`documento:curriculo:${item.id}`);
    return falta;
  }

  /** O pedido nas seções do rascunho, mais documentos e situação. */
  static async montar(db, p) {
    const pessoa = p.fk_pessoa_id_pessoa;
    const [atleta, competicao, conta, curriculo, docs, identidade, dependente, eventos, pendencias] = await Promise.all([
      db.from('atleta').select('id_atleta, modalidade_principal, paratleta, recebe_bolsa_atleta, contrato_formal_entidade').eq('fk_pessoa_id_pessoa', pessoa).maybeSingle(),
      p.fk_competicao_id_competicao
        ? db.from('competicao').select('*').eq('id_competicao', p.fk_competicao_id_competicao).maybeSingle()
        : Promise.resolve({ data: null }),
      p.fk_dados_bancarios_id_dadobancario
        ? db.from('dados_bancarios').select('banco, agencia, conta, tipo_conta, fk_titular_id_pessoa').eq('id_dadobancario', p.fk_dados_bancarios_id_dadobancario).maybeSingle()
        : Promise.resolve({ data: null }),
      db.from('competicao').select('id_competicao, nome_evento, data, resultado_comppassada, nivel_comppassada').eq('fk_auxilio_id_auxilio', p.id_auxilio).order('data'),
      db.from('documento').select('id_documento, categoria, fk_competicao_id_competicao, enviado_em').eq('fk_auxilio_id_auxilio', p.id_auxilio),
      db.from('documento').select('id_documento, categoria').eq('fk_pessoa_id_pessoa', pessoa).is('fk_auxilio_id_auxilio', null).in('categoria', IDENTIDADE),
      db.from('dependente').select('fk_responsavel_id_usuario').eq('fk_pessoa_id_pessoa', pessoa).maybeSingle(),
      db.from('evento').select('situacao, ocorrido_em, origem').eq('fk_auxilio_id_auxilio', p.id_auxilio).order('ocorrido_em'),
      db.from('pendencia').select('id_pendencia, item, comentario, prazo, criada_em, resolvida_em').eq('fk_auxilio_id_auxilio', p.id_auxilio).order('criada_em'),
    ]);
    const entidade = atleta.data
      ? await db.from('entidade_desportiva').select('nome, email, numero_atleta, cnpj').eq('fk_atleta_id_atleta', atleta.data.id_atleta).limit(1).maybeSingle()
      : { data: null };
    let identidadeResponsavel = null;
    if (dependente.data) {
      const r = await db.from('documento').select('id_documento').eq('fk_pessoa_id_pessoa', dependente.data.fk_responsavel_id_usuario)
        .is('fk_auxilio_id_auxilio', null).in('categoria', IDENTIDADE).limit(1).maybeSingle();
      identidadeResponsavel = r.data ?? null;
    }
    const docsPedido = docs.data ?? [];
    const c = competicao.data;
    return {
      id: p.id_auxilio,
      situacao: p.status_auxilio,
      pessoa,
      eh_dependente: !!dependente.data,
      enviado_em: p.enviado_em,
      atleta: atleta.data ? {
        modalidade_principal: atleta.data.modalidade_principal, paratleta: atleta.data.paratleta,
        recebe_bolsa_atleta: atleta.data.recebe_bolsa_atleta, contrato_formal_entidade: atleta.data.contrato_formal_entidade,
      } : null,
      competicao: c ? {
        nome_evento: c.nome_evento, realizacao: c.realizacao, modalidade: c.modalidade, categoria: c.categoria,
        nivel: c.nivel_comppassada, cidade_uf: c.cidade_uf, local: c.local, data_inicio: c.data, data_termino: c.data_termino,
        comprovante: docsPedido.some((d) => d.categoria === 'competicao'),
      } : null,
      entidade: entidade.data ?? null,
      curriculo: (curriculo.data ?? []).map((i) => ({
        id: i.id_competicao, nome_evento: i.nome_evento, data: i.data, colocacao: i.resultado_comppassada, nivel: i.nivel_comppassada,
        comprovante: docsPedido.find((d) => d.fk_competicao_id_competicao === i.id_competicao)?.id_documento ?? null,
      })),
      despesas: {
        transporte: !!p.transporte, hospedagem: !!p.hospedagem, quant_diaria: p.quant_diaria,
        alimentacao: !!p.alimentacao, taxa_inscricao: !!p.taxa_inscricao, relevancia: p.relevancia,
      },
      conta: conta.data ? {
        titular: conta.data.fk_titular_id_pessoa === pessoa ? 'atleta' : 'responsavel',
        banco: conta.data.banco, agencia: conta.data.agencia, conta: conta.data.conta, tipo_conta: conta.data.tipo_conta,
      } : null,
      // o que a Secretaria registrou (Q34, Q35, Q39); os valores só aparecem depois da decisão
      motivo: p.motivo,
      motivo_descricao: p.motivo_descricao,
      valor_auxilio: p.valor_auxilio,
      liberado_em: p.liberado_em,
      eventos: (eventos.data ?? []).map((e) => ({ situacao: e.situacao, quando: e.ocorrido_em, origem: e.origem })),
      pendencias: (pendencias.data ?? []).map((x) => ({
        id: x.id_pendencia, item: x.item, comentario: x.comentario, prazo: x.prazo, criada_em: x.criada_em, resolvida_em: x.resolvida_em,
      })),
      termos_aceitos_em: p.termos_aceitos_em,
      declaracao_em: p.declaracao_em,
      identidade: identidade.data?.[0] ? { id: identidade.data[0].id_documento, categoria: identidade.data[0].categoria } : null,
      identidade_responsavel: identidadeResponsavel ? { id: identidadeResponsavel.id_documento } : null,
      documentos: docsPedido.filter((d) => !d.fk_competicao_id_competicao || d.categoria === 'competicao')
        .map((d) => ({ id: d.id_documento, categoria: d.categoria, enviado_em: d.enviado_em })),
    };
  }

  static async buscar(db, id) {
    if (!/^[1-9]\d*$/.test(String(id ?? ''))) return erro(400, 'ID_INVALIDO', 'Id inválido.');
    const { data, error } = await db.from('auxilio').select('*').eq('id_auxilio', Number(id)).maybeSingle();
    if (error) return falha('solicitacao', 'buscar o pedido', error);
    return data ?? erro(404, 'PEDIDO_NAO_ENCONTRADO', 'Pedido não encontrado.');
  }

  // a própria pessoa ou um dependente dela; dependente com 18 anos não tem pedido novo (Q36)
  static async pessoaDoPedido(sessao, pessoa, agora) {
    if (!UUID.test(String(pessoa ?? ''))) return erro(422, 'DADOS_INVALIDOS', 'Pessoa inválida.', ['pessoa']);
    const { data, error } = await sessao.db.from('pessoa').select('id_pessoa, data_nascimento').eq('id_pessoa', pessoa).maybeSingle();
    if (error) return falha('solicitacao', 'buscar a pessoa', error);
    if (!data) return erro(404, 'PESSOA_NAO_ENCONTRADA', 'Pessoa não encontrada.');
    const idade = idadeEm(data.data_nascimento, diaEmBrasilia(agora));
    if (pessoa !== sessao.id && idade >= 18) {
      return erro(409, 'DEPENDENTE_MAIOR', 'Com 18 anos, o dependente faz o pedido pela própria conta.');
    }
    return { pessoa, idade };
  }

  static async garantirAtleta(db, pessoa) {
    const atual = await db.from('atleta').select('id_atleta').eq('fk_pessoa_id_pessoa', pessoa).maybeSingle();
    if (atual.error) return falha('solicitacao', 'buscar o atleta', atual.error);
    if (atual.data) return atual.data.id_atleta;
    const novo = await db.from('atleta').insert({ fk_pessoa_id_pessoa: pessoa }).select('id_atleta').single();
    if (novo.error) return erroDoBanco(novo.error, { origem: 'solicitacao', acao: 'criar o perfil de atleta' });
    return novo.data.id_atleta;
  }

  static async configuracao(db) {
    const { data, error } = await db.from('configuracao').select('*').maybeSingle();
    if (error) return falha('solicitacao', 'ler a configuração', error);
    return data ?? { solicitacoes_fechadas: false, bloqueio_por_prestacao: true };
  }

  static travado() {
    return erro(409, 'PEDIDO_TRAVADO', 'Este pedido já foi enviado e não pode ser alterado agora.');
  }
}

export default SolicitacaoService;
