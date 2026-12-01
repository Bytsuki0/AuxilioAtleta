import { Buffer } from 'node:buffer';
import { erro, falha } from '../http.js';
import { diaEmBrasilia, idadeEm } from '../regras.js';
import { anexoI, anexoIII, anexoIV, listaDeDespesas, juntar, paginaDeAviso, nomeDoArquivo } from '../pdf/formularios.js';
import { detectarTipo } from './documentoService.js';
import SolicitacaoService from './solicitacaoService.js';
import PrestacaoService from './prestacaoService.js';

/**
 * PDFs do pedido (Fase 9, ADR-11):
 *  - formulário preenchido (Anexo I, III ou IV) para o atleta baixar, assinar
 *    à caneta ou pelo gov.br e enviar de volta (Q48);
 *  - PDF único, na ordem do checklist da SESPP (seção 2.8 do plano), com as
 *    páginas automáticas da prestação (Q46). O atleta baixa o mesmo PDF da
 *    Secretaria depois de enviar (Q45, Q57).
 * Nome do arquivo: DD_MM_AAAA Nome do Atleta.pdf (Q47).
 */

const ANEXOS = { I: anexoI, III: anexoIII, IV: anexoIV };
const NOME_ANEXO = { I: 'Anexo I - Requerimento', III: 'Anexo III - Autorizacao dos pais', IV: 'Anexo IV - Termo de compromisso' };

function respostaPdf(bytes, nome) {
  const ascii = nome.replace(/[^\x20-\x7E]/g, '_').replace(/"/g, '');
  return new Response(bytes, {
    status: 200,
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(nome)}`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

class PdfService {
  // GET /api/solicitacoes/formulario?id=&anexo=I|III|IV
  static async formulario(sessao, id, anexo, agora = new Date()) {
    if (!ANEXOS[anexo]) return erro(400, 'ANEXO_INVALIDO', 'Escolha o Anexo I, III ou IV.');
    const pedido = await SolicitacaoService.buscar(sessao.db, id);
    if (pedido instanceof Response) return pedido;
    const d = await this.dados(sessao.db, pedido, agora);
    if (d instanceof Response) return d;
    if (anexo === 'III' && !d.responsavel) return erro(409, 'NAO_SE_APLICA', 'O Anexo III é só para atleta menor de 18 anos.');
    const doc = await ANEXOS[anexo](d);
    return respostaPdf(await doc.save(), `${NOME_ANEXO[anexo]} - ${nomeDoArquivo(d.competicao?.data_inicio, d.atleta.nome)}`);
  }

  // GET /api/solicitacoes/pdf?id= (atleta, depois do envio) e GET /api/secretaria/pdf?id=
  static async unico(sessao, id, agora = new Date()) {
    const pedido = await SolicitacaoService.buscar(sessao.db, id);
    if (pedido instanceof Response) return pedido;
    if (pedido.status_auxilio === 'Rascunho') return erro(409, 'NAO_ENVIADO', 'O PDF completo fica disponível depois do envio.');
    const d = await this.dados(sessao.db, pedido, agora);
    if (d instanceof Response) return d;
    const t = d.tudo;
    const doPedido = (cat) => t.documentos.filter((x) => x.categoria === cat);
    const partes = [];
    const anexar = async (nome, idDoc) => {
      if (!idDoc) return;
      const arq = await this.baixar(sessao.db, idDoc);
      partes.push(arq ? { nome, ...arq } : { nome, doc: await paginaDeAviso(`Arquivo não encontrado: ${nome}`, 'O documento não está mais no armazenamento.') });
    };
    const assinadoOuGerado = async (nome, categoria, gerar) => {
      const enviado = doPedido(categoria)[0];
      if (enviado) await anexar(nome, enviado.id);
      else partes.push({ nome, doc: await paginaDeAviso(`${nome}: versão assinada não enviada`, 'Abaixo, o formulário preenchido pelo sistema, sem assinatura.') }, { nome, doc: await gerar(d) });
    };

    // ordem do checklist da SESPP (seção 2.8 do plano)
    await assinadoOuGerado('Anexo I - Requerimento', 'requerimento', anexoI);
    await anexar('Identidade do atleta', t.identidade?.id);
    if (d.responsavel) await anexar('Identidade do responsável', t.identidade_responsavel?.id);
    if (d.responsavel) await assinadoOuGerado('Anexo III - Autorização dos pais', 'termo-pais', anexoIII);
    for (const item of t.curriculo) await anexar(`Currículo: ${item.nome_evento}`, item.comprovante);
    await assinadoOuGerado('Anexo IV - Termo de compromisso', 'termo-compromisso', anexoIV);
    for (const [cat, nome] of [
      ['competicao', 'Comprovante da competição'], ['residencia-atual', 'Comprovante de residência atual'],
      ['residencia-antiga', 'Comprovante de residência de 1 ano atrás'], ['boletim-ou-declaracao', 'Boletim ou declaração escolar'],
      ['certidao-criminal', 'Certidão criminal negativa'],
    ]) for (const x of doPedido(cat)) await anexar(nome, x.id);

    // prestação de contas (Q46): lista de despesas, notas por data, certificados e o print (RN16)
    if (d.prestacao && d.prestacao.notas.length) {
      partes.push({ nome: 'Lista de despesas', doc: await listaDeDespesas(d) });
      for (const n of [...d.prestacao.notas].sort((a, b) => String(a.data).localeCompare(String(b.data)))) await anexar(`Nota ${n.tipo} ${n.data}`, n.documento);
      for (const c of d.prestacao.certificados) await anexar('Certificado', c.id);
      for (const p of d.prestacao.post) await anexar('Print da divulgação', p.id);
    }

    const nome = nomeDoArquivo(d.competicao?.data_inicio, d.atleta.nome);
    const doc = await juntar(partes, nome.replace(/\.pdf$/, ''));
    return respostaPdf(await doc.save(), nome);
  }

  // ----------------------------------------------------------- auxiliares

  /** Tudo o que os formulários precisam, já lido do banco (o RLS vale). */
  static async dados(db, pedido, agora) {
    try {
      const tudo = await SolicitacaoService.montar(db, pedido);
      const atleta = await this.pessoa(db, pedido.fk_pessoa_id_pessoa);
      if (!atleta) return erro(404, 'PESSOA_NAO_ENCONTRADA', 'Pessoa não encontrada.');
      let responsavel = null;
      if (tudo.eh_dependente) {
        const dep = await db.from('dependente').select('fk_responsavel_id_usuario').eq('fk_pessoa_id_pessoa', pedido.fk_pessoa_id_pessoa).maybeSingle();
        if (dep.data) responsavel = await this.pessoa(db, dep.data.fk_responsavel_id_usuario);
      }
      const titular = tudo.conta?.titular === 'responsavel' && responsavel ? responsavel : atleta;
      const config = await db.from('configuracao').select('faixas_km').maybeSingle();
      const hoje = diaEmBrasilia(agora);
      let prestacao = null;
      if (['Verba liberada', 'Prestação em análise', 'Correção da prestação', 'Devolução', 'Encerrado'].includes(pedido.status_auxilio)) {
        prestacao = await PrestacaoService.montar(db, pedido, agora);
      }
      return {
        tudo, hoje, atleta, responsavel, prestacao,
        idade: pedido.idade_no_envio ?? (atleta.nascimento ? idadeEm(atleta.nascimento, hoje) : null),
        competicao: tudo.competicao, entidade: tudo.entidade, curriculo: tudo.curriculo, despesas: tudo.despesas,
        conta: tudo.conta ? { ...tudo.conta, titular_nome: titular.nome, titular_cpf: titular.cpf, titular_rg: [titular.rg, titular.rg_uf].filter(Boolean).join(' ') } : null,
        valor_auxilio: pedido.valor_auxilio, faixas: config.data?.faixas_km ?? null,
      };
    } catch (e) {
      return falha('pdf', 'montar os dados do PDF', e);
    }
  }

  static async pessoa(db, id) {
    const [p, end, tel, usu] = await Promise.all([
      db.from('pessoa').select('*').eq('id_pessoa', id).maybeSingle(),
      db.from('endereco').select('cep, rua, numero, complemento, bairro, cidade, estado_uf').eq('fk_pessoa_id_pessoa', id).eq('ativo', true).limit(1).maybeSingle(),
      db.from('telefones').select('telefone_celular, telefone_fixo').eq('fk_pessoa_id_pessoa', id).limit(1).maybeSingle(),
      db.from('usuario').select('email').eq('id_usuario', id).maybeSingle(),
    ]);
    if (!p.data) return null;
    const x = p.data;
    const [nac, esc, atl] = await Promise.all([
      x.fk_nacionalidade_id_nacionalidade ? db.from('nacionalidade').select('nacionalidade').eq('id_nacionalidade', x.fk_nacionalidade_id_nacionalidade).maybeSingle() : { data: null },
      x.fk_escolaridade_id_escolaridade ? db.from('escolaridade').select('descricao').eq('id_escolaridade', x.fk_escolaridade_id_escolaridade).maybeSingle() : { data: null },
      db.from('atleta').select('paratleta, recebe_bolsa_atleta, contrato_formal_entidade').eq('fk_pessoa_id_pessoa', id).maybeSingle(),
    ]);
    const e = end.data;
    return {
      nome: x.nome, cpf: x.cpf, nascimento: x.data_nascimento, rg: x.rg, rg_uf: x.rg_uf, orgao: x.orgao_expedidor,
      genero: x.genero, estado_civil: x.estado_civil, pai: x.filiacao_pai, mae: x.filiacao_mae, mora_desde: x.tempo_residencia,
      nacionalidade: nac.data?.nacionalidade ?? null, escolaridade: esc.data?.descricao ?? null,
      endereco: e ? [`${e.rua}${e.numero ? `, ${e.numero}` : ''}`, e.complemento, e.bairro].filter(Boolean).join(' - ') : null,
      cidade_uf: e ? `${e.cidade}/${e.estado_uf}` : null, cep: e?.cep ?? null,
      fixo: tel.data?.telefone_fixo ?? null, celular: tel.data?.telefone_celular ?? null, email: usu.data?.email ?? null,
      paratleta: atl.data?.paratleta ?? null, bolsa: atl.data?.recebe_bolsa_atleta ?? null, contrato: atl.data?.contrato_formal_entidade ?? null,
    };
  }

  /** Bytes e tipo de um documento do bucket, ou null. */
  static async baixar(db, idDocumento) {
    const linha = await db.from('documento').select('caminho').eq('id_documento', Number(idDocumento)).maybeSingle();
    if (!linha.data) return null;
    const { data, error } = await db.storage.from('documentos').download(linha.data.caminho);
    if (error || !data) return null;
    const bytes = new Uint8Array(await data.arrayBuffer());
    const tipo = detectarTipo(Buffer.from(bytes));
    return tipo ? { bytes, mime: tipo.mime } : null;
  }
}

export default PdfService;
