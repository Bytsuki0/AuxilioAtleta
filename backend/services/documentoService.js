import { Buffer } from 'node:buffer';
import { json, erro, falha, erroDoBanco } from '../http.js';

/**
 * Documentos: todo arquivo do bucket `documentos` e a linha dele na tabela
 * `documento` (candidato C da revisão de arquitetura).
 *
 * É o único lugar que decide de quem é a pasta (a própria pessoa ou um
 * dependente dela), liga o arquivo ao pedido, lista, entrega e apaga. O tipo
 * do arquivo vem dos primeiros bytes; o caminho é gerado aqui.
 *
 * `db` é o cliente do Supabase de quem chama (`sessao.db`): o RLS da tabela e
 * do Storage confere de novo o dono (ou a Secretaria com aal2, na leitura).
 */

const BUCKET = 'documentos';
const LIMITE = 10 * 1024 * 1024;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Identidade fica na conta (sem pedido). Uma só por pessoa: a nova substitui a anterior (Q18, Q25, Q32). */
export const IDENTIDADE = ['rg', 'cnh', 'certidao-nascimento'];

/** Do pedido, um só por pedido: o novo substitui o anterior. Certificado e post podem ser vários; currículo é um por item. */
const UM_POR_PEDIDO = [
  'requerimento', 'termo-compromisso', 'termo-pais', 'competicao', 'residencia-atual', 'residencia-antiga',
  'certidao-criminal', 'boletim-ou-declaracao', 'comprovante-devolucao',
];

/** Documentos de um pedido; saem quando ele é encerrado (Q10, Q26). O depósito é da Secretaria. */
export const DO_PEDIDO = [
  'requerimento', 'termo-compromisso', 'termo-pais', 'competicao', 'curriculo', 'residencia-atual',
  'residencia-antiga', 'certidao-criminal', 'boletim-ou-declaracao', 'certificado', 'post-redes',
  'comprovante-devolucao',
];

// ------------------------------------------------------------- bytes e tipo

/** Base64 puro ou "data:...;base64,...". Bytes, [] se não for base64, null se passar de 10 MB. */
export function deBase64(texto) {
  if (typeof texto !== 'string') return [];
  const base64 = texto.replace(/^data:[\w.+/-]*;base64,/, '').replace(/\s/g, '').replace(/-/g, '+').replace(/_/g, '/');
  // 10 MB em base64 dá no máximo 13.981.016 caracteres: corta antes de converter
  if (base64.length > 13981016) return null;
  if (!base64 || base64.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) return [];
  const bytes = Buffer.from(base64, 'base64');
  return bytes.length > LIMITE ? null : bytes;
}

/** PDF, JPG ou PNG pelos primeiros bytes (nunca pelo nome nem pelo que o front diz). */
export function detectarTipo(bytes) {
  const comeca = (...assinatura) => assinatura.every((byte, i) => bytes[i] === byte);
  if (comeca(0x25, 0x50, 0x44, 0x46, 0x2d)) return { mime: 'application/pdf', extensao: 'pdf' };
  if (comeca(0xff, 0xd8, 0xff)) return { mime: 'image/jpeg', extensao: 'jpg' };
  if (comeca(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return { mime: 'image/png', extensao: 'png' };
  return null;
}

const paraBase64 = (bytes, mime) => `data:${mime ?? 'application/octet-stream'};base64,${Buffer.from(bytes).toString('base64')}`;

const resumo = (d) => ({
  id: d.id_documento, pessoa: d.fk_pessoa_id_pessoa, auxilio: d.fk_auxilio_id_auxilio,
  categoria: d.categoria, enviado_em: d.enviado_em,
});

class DocumentoService {
  // POST /api/documentos: { categoria, arquivo, pessoa?, auxilio? }
  static async enviar(sessao, dados) {
    const categoria = dados?.categoria;
    const ehIdentidade = IDENTIDADE.includes(categoria);
    if (!ehIdentidade && !DO_PEDIDO.includes(categoria)) return this.invalido('Categoria inválida.', 'categoria');

    const lido = this.lerArquivo(dados?.arquivo);
    if (lido instanceof Response) return lido;
    const { bytes, tipo } = lido;

    const pessoa = dados?.pessoa ?? sessao.id;
    const deFora = await this.conferirPessoa(sessao, pessoa);
    if (deFora) return deFora;

    let auxilio = null;
    if (ehIdentidade) {
      if (dados?.auxilio != null) return this.invalido('Documento de identidade fica na conta, não no pedido.', 'auxilio');
    } else {
      auxilio = Number(dados?.auxilio);
      if (!Number.isInteger(auxilio) || auxilio <= 0) return this.invalido('Informe o pedido do documento.', 'auxilio');
      const doPedido = await sessao.db.from('auxilio').select('id_auxilio')
        .eq('id_auxilio', auxilio).eq('fk_pessoa_id_pessoa', pessoa).maybeSingle();
      if (doPedido.error) return falha('documento', 'conferir o pedido', doPedido.error);
      if (!doPedido.data) return erro(404, 'PEDIDO_NAO_ENCONTRADO', 'Pedido não encontrado.');
    }

    // comprovante de um item do currículo: aponta para o item, que tem de ser deste pedido
    let competicao = null;
    if (categoria === 'curriculo') {
      competicao = Number(dados?.competicao);
      if (!Number.isInteger(competicao) || competicao <= 0) return this.invalido('Informe a competição do currículo.', 'competicao');
      const item = await sessao.db.from('competicao').select('id_competicao')
        .eq('id_competicao', competicao).eq('fk_auxilio_id_auxilio', auxilio).maybeSingle();
      if (item.error) return falha('documento', 'conferir a competição', item.error);
      if (!item.data) return erro(404, 'ITEM_NAO_ENCONTRADO', 'Competição do currículo não encontrada.');
    }

    // O nome é gerado aqui: o front não escolhe onde o arquivo fica
    const caminho = `${pessoa}/${categoria}/${crypto.randomUUID()}.${tipo.extensao}`;
    const armazenado = await sessao.db.storage.from(BUCKET).upload(caminho, bytes, { contentType: tipo.mime, upsert: false });
    if (armazenado.error) return falha('documento', 'enviar o arquivo', armazenado.error);

    const linha = await sessao.db.from('documento')
      .insert({ fk_pessoa_id_pessoa: pessoa, fk_auxilio_id_auxilio: auxilio, fk_competicao_id_competicao: competicao, categoria, caminho })
      .select('id_documento, fk_pessoa_id_pessoa, fk_auxilio_id_auxilio, categoria, enviado_em')
      .single();
    if (linha.error) {
      // sem a linha, o arquivo ficaria órfão no bucket
      await sessao.db.storage.from(BUCKET).remove([caminho]);
      return erroDoBanco(linha.error, { origem: 'documento', acao: 'registrar o documento' });
    }

    // o novo substitui o anterior: identidade da pessoa (RG ou CNH, Q25), documento único do
    // pedido e o comprovante de cada item do currículo
    let antigos = null;
    const outros = () => sessao.db.from('documento').select('id_documento, caminho').neq('id_documento', linha.data.id_documento);
    if (ehIdentidade) antigos = outros().eq('fk_pessoa_id_pessoa', pessoa).is('fk_auxilio_id_auxilio', null);
    else if (UM_POR_PEDIDO.includes(categoria)) antigos = outros().eq('fk_auxilio_id_auxilio', auxilio).eq('categoria', categoria);
    else if (competicao) antigos = outros().eq('fk_competicao_id_competicao', competicao);
    if (antigos) {
      const { data, error } = await antigos;
      if (!error && data.length) await this.apagarLinhas(sessao.db, data);
    }

    return json(201, { ...resumo(linha.data), tipo: tipo.mime, tamanho: bytes.length });
  }

  // GET /api/documentos?pessoa=&auxilio=: os documentos (sem o conteúdo)
  static async listar(sessao, { pessoa, auxilio } = {}) {
    const dono = pessoa ?? sessao.id;
    const deFora = await this.conferirPessoa(sessao, dono);
    if (deFora) return deFora;

    let consulta = sessao.db.from('documento')
      .select('id_documento, fk_pessoa_id_pessoa, fk_auxilio_id_auxilio, categoria, enviado_em')
      .eq('fk_pessoa_id_pessoa', dono).order('enviado_em');
    if (auxilio != null) consulta = consulta.eq('fk_auxilio_id_auxilio', Number(auxilio));
    const { data, error } = await consulta;
    if (error) return falha('documento', 'listar os documentos', error);
    return json(200, data.map(resumo));
  }

  // GET /api/documentos/arquivo?id=: o conteúdo em base64. O RLS decide: o dono ou a Secretaria (aal2).
  static async baixar(sessao, id) {
    const linha = await this.buscar(sessao.db, id);
    if (linha instanceof Response) return linha;

    const { data, error } = await sessao.db.storage.from(BUCKET).download(linha.caminho);
    if (error?.status === 404 || ['404', 'not_found', 'NoSuchKey'].includes(String(error?.statusCode))) return this.naoEncontrado();
    if (error) return falha('documento', 'baixar o arquivo', error);

    const bytes = Buffer.from(await data.arrayBuffer());
    const tipo = detectarTipo(bytes);
    return json(200, { ...resumo(linha), tipo: tipo?.mime ?? null, tamanho: bytes.length, arquivo: paraBase64(bytes, tipo?.mime) });
  }

  // DELETE /api/documentos?id=: apaga o arquivo e a linha
  static async excluir(sessao, id) {
    const linha = await this.buscar(sessao.db, id);
    if (linha instanceof Response) return linha;
    const apagou = await this.apagarLinhas(sessao.db, [linha]);
    if (apagou) return apagou;
    return json(200, { id: linha.id_documento });
  }

  /**
   * Encerramento do pedido (Fase 8, Doc. §7.1): apaga do bucket e da tabela todos
   * os documentos do pedido. A identidade, que fica na conta, não sai.
   * Devolve null se deu certo, ou a resposta de erro.
   */
  static async apagarDoPedido(db, idAuxilio) {
    const { data, error } = await db.from('documento').select('id_documento, caminho').eq('fk_auxilio_id_auxilio', idAuxilio);
    if (error) return falha('documento', 'buscar os documentos do pedido', error);
    return data.length ? this.apagarLinhas(db, data) : null;
  }

  /**
   * Antes de a pessoa sair (dependente removido, conta excluída): apaga do bucket
   * e da tabela todos os documentos dela. Sem isso, a cascata do banco tiraria as
   * linhas e deixaria os arquivos no bucket. Devolve null ou a resposta de erro.
   */
  static async apagarDaPessoa(db, idPessoa) {
    const { data, error } = await db.from('documento').select('id_documento, caminho').eq('fk_pessoa_id_pessoa', idPessoa);
    if (error) return falha('documento', 'buscar os documentos da pessoa', error);
    return data.length ? this.apagarLinhas(db, data) : null;
  }

  /**
   * Comprovante do depósito (Secretaria, S09, Q35): fica na pasta do atleta,
   * ligado ao pedido; o novo substitui o anterior. `db` é o cliente da Secretaria
   * (o RLS confere admin com aal2). Devolve { id } ou a resposta de erro.
   */
  static guardarDeposito(db, pessoa, auxilio, arquivo) {
    return this.guardar(db, { pessoa, auxilio, categoria: 'comprovante-deposito', arquivo, substituir: true });
  }

  /**
   * Grava um arquivo do pedido sem passar pelas regras do POST /api/documentos
   * (quem chama já conferiu o pedido): comprovante do depósito e notas da
   * prestação. `substituir` apaga os anteriores da mesma categoria no pedido.
   * Devolve { id } ou a resposta de erro.
   */
  static async guardar(db, { pessoa, auxilio, categoria, arquivo, substituir = false }) {
    const lido = this.lerArquivo(arquivo);
    if (lido instanceof Response) return lido;
    const caminho = `${pessoa}/${categoria}/${crypto.randomUUID()}.${lido.tipo.extensao}`;
    const armazenado = await db.storage.from(BUCKET).upload(caminho, lido.bytes, { contentType: lido.tipo.mime, upsert: false });
    if (armazenado.error) return falha('documento', 'enviar o arquivo', armazenado.error);
    const linha = await db.from('documento')
      .insert({ fk_pessoa_id_pessoa: pessoa, fk_auxilio_id_auxilio: auxilio, categoria, caminho })
      .select('id_documento').single();
    if (linha.error) {
      await db.storage.from(BUCKET).remove([caminho]);
      return erroDoBanco(linha.error, { origem: 'documento', acao: 'registrar o arquivo' });
    }
    if (substituir) {
      const antigos = await db.from('documento').select('id_documento, caminho')
        .eq('fk_auxilio_id_auxilio', auxilio).eq('categoria', categoria).neq('id_documento', linha.data.id_documento);
      if (!antigos.error && antigos.data.length) await this.apagarLinhas(db, antigos.data);
    }
    return { id: linha.data.id_documento };
  }

  // ----------------------------------------------------------- auxiliares

  /** Base64 de até 10 MB, PDF, JPG ou PNG pelos primeiros bytes. { bytes, tipo } ou a resposta de erro. */
  static lerArquivo(arquivo) {
    const bytes = deBase64(arquivo);
    if (bytes === null) return erro(413, 'ARQUIVO_GRANDE', 'O arquivo passa de 10 MB.', ['arquivo']);
    if (!bytes.length) return this.invalido('Arquivo vazio ou fora do formato base64.', 'arquivo');
    const tipo = detectarTipo(bytes);
    if (!tipo) return erro(415, 'TIPO_INVALIDO', 'Envie um arquivo PDF, JPG ou PNG.', ['arquivo']);
    return { bytes, tipo };
  }

  // Arquivo primeiro: se a linha não sair, o arquivo some e a linha fica (aparece como não encontrado)
  static async apagarLinhas(db, linhas) {
    const removido = await db.storage.from(BUCKET).remove(linhas.map((l) => l.caminho));
    if (removido.error) return falha('documento', 'apagar o arquivo', removido.error);
    const apagado = await db.from('documento').delete().in('id_documento', linhas.map((l) => l.id_documento));
    if (apagado.error) return falha('documento', 'apagar o documento', apagado.error);
    return null;
  }

  static async buscar(db, id) {
    if (!/^[1-9]\d*$/.test(String(id ?? ''))) return erro(400, 'ID_INVALIDO', 'Id inválido.');
    const { data, error } = await db.from('documento')
      .select('id_documento, fk_pessoa_id_pessoa, fk_auxilio_id_auxilio, categoria, caminho, enviado_em')
      .eq('id_documento', Number(id)).maybeSingle();
    if (error) return falha('documento', 'buscar o documento', error);
    return data ?? this.naoEncontrado();
  }

  // A pasta é da própria pessoa ou de um dependente dela
  static async conferirPessoa(sessao, pessoa) {
    if (pessoa === sessao.id) return null;
    if (!UUID.test(String(pessoa ?? ''))) return this.invalido('Pessoa inválida.', 'pessoa');
    const { data, error } = await sessao.db.from('dependente').select('id_dependente')
      .eq('fk_responsavel_id_usuario', sessao.id).eq('fk_pessoa_id_pessoa', pessoa).maybeSingle();
    if (error) return falha('documento', 'conferir a pessoa', error);
    return data ? null : erro(404, 'PESSOA_NAO_ENCONTRADA', 'Pessoa não encontrada.');
  }

  static invalido(mensagem, campo) {
    return erro(422, 'DADOS_INVALIDOS', mensagem, [campo]);
  }

  static naoEncontrado() {
    return erro(404, 'ARQUIVO_NAO_ENCONTRADO', 'Arquivo não encontrado.');
  }
}

export default DocumentoService;
