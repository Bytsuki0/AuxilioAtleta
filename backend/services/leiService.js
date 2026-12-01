import { json, erro, falha, erroDoBanco } from '../http.js';
import { clientePublico } from '../db/supabase.js';
import { ler, dadosInvalidos, opcional, T } from '../entrada.js';
import { deBase64, detectarTipo } from './documentoService.js';
import LeiDb from '../db/leiDb.js';

const BUCKET = 'leis';
const LEI = { titulo: T.texto(200), numero: opcional(T.texto(50)), descricao: opcional(T.texto(2000)) };

class LeiService {
  // Lista as leis com o endereço do PDF na própria API (o front não acessa o Storage)
  static async listar(env) {
    const { data, error } = await LeiDb.listar(clientePublico(env));

    if (error) return falha('lei', 'buscar as leis', error);
    return json(200, data.map((lei) => ({ ...lei, url: `/api/leis/arquivo?id=${lei.id_lei}` })));
  }


  static async arquivo(env, id, metodo = 'GET') {
    if (!/^[1-9]\d*$/.test(String(id ?? ''))) return erro(400, 'ID_INVALIDO', 'Id inválido.');

    const supabase = clientePublico(env);
    const { data, error } = await LeiDb.buscarArquivo(supabase, id);
    if (error) return falha('lei', 'buscar a lei', error);
    if (!data) return erro(404, 'LEI_NAO_ENCONTRADA', 'Lei não encontrada.');

    const caminho = data.arquivo_caminho;
    const { data: publico } = supabase.storage.from(BUCKET).getPublicUrl(caminho);

    let origem;
    try {
      origem = await fetch(publico.publicUrl, { cf: { cacheTtl: 3600, cacheEverything: true } });
    } catch (e) {
      console.error('[lei] baixar o arquivo:', e.message);
      return erro(502, 'ARQUIVO_INDISPONIVEL', 'Não foi possível abrir o documento agora.');
    }

    if (origem.status === 400 || origem.status === 404) {
      return erro(404, 'ARQUIVO_NAO_ENCONTRADO', 'Documento ainda não disponível.');
    }
    if (!origem.ok) {
      console.error('[lei] baixar o arquivo: status', origem.status);
      return erro(502, 'ARQUIVO_INDISPONIVEL', 'Não foi possível abrir o documento agora.');
    }

    const headers = new Headers({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${caminho.replace(/[^\w.-]/g, '_')}"`,
      'Cache-Control': 'public, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
    });
    const tamanho = origem.headers.get('Content-Length');
    if (tamanho) headers.set('Content-Length', tamanho);

    if (metodo === 'HEAD') {
      await origem.body?.cancel();
      return new Response(null, { status: 200, headers });
    }
    return new Response(origem.body, { status: 200, headers });
  }

  // Escrita: só a Secretaria (rota no nível 'secretaria'). `db` é o cliente dela:
  // as políticas da tabela e do bucket conferem admin com aal2.

  // POST /api/leis: { titulo, numero?, descricao?, arquivo } (PDF em base64, até 10 MB)
  static async inserir(db, dados) {
    const { valores, invalidos } = ler(dados, LEI);
    const pdf = this.lerPdf(dados?.arquivo);
    if (pdf instanceof Response) {
      if (!invalidos.length) return pdf;
      invalidos.push('arquivo');
    }
    if (invalidos.length) return dadosInvalidos(invalidos);

    const caminho = `${crypto.randomUUID()}.pdf`;
    const enviado = await db.storage.from(BUCKET).upload(caminho, pdf, { contentType: 'application/pdf', upsert: false });
    if (enviado.error) return falha('lei', 'enviar o PDF', enviado.error);
    const { data, error } = await db.from('lei').insert({ ...valores, arquivo_caminho: caminho }).select('id_lei, titulo, numero, descricao').single();
    if (error) {
      await db.storage.from(BUCKET).remove([caminho]);
      return erroDoBanco(error, { origem: 'lei', acao: 'cadastrar a lei' });
    }
    return json(201, { ...data, url: `/api/leis/arquivo?id=${data.id_lei}` });
  }

  // PUT /api/leis?id=: { titulo, numero?, descricao?, arquivo? } (o PDF novo substitui o antigo)
  static async atualizar(db, id, dados) {
    const atual = await LeiDb.buscarArquivo(db, id);
    if (atual.error) return falha('lei', 'buscar a lei', atual.error);
    if (!atual.data) return erro(404, 'LEI_NAO_ENCONTRADA', 'Lei não encontrada.');
    const { valores, invalidos } = ler(dados, LEI);
    let pdf = null;
    if (dados?.arquivo) {
      pdf = this.lerPdf(dados.arquivo);
      if (pdf instanceof Response) invalidos.push('arquivo');
    }
    if (invalidos.length) return dadosInvalidos(invalidos);

    const mudar = { ...valores };
    let novo = null;
    if (pdf) {
      novo = `${crypto.randomUUID()}.pdf`;
      const enviado = await db.storage.from(BUCKET).upload(novo, pdf, { contentType: 'application/pdf', upsert: false });
      if (enviado.error) return falha('lei', 'enviar o PDF', enviado.error);
      mudar.arquivo_caminho = novo;
    }
    const { data, error } = await db.from('lei').update(mudar).eq('id_lei', Number(id)).select('id_lei, titulo, numero, descricao').maybeSingle();
    if (error) {
      if (novo) await db.storage.from(BUCKET).remove([novo]);
      return erroDoBanco(error, { origem: 'lei', acao: 'atualizar a lei' });
    }
    if (novo) await db.storage.from(BUCKET).remove([atual.data.arquivo_caminho]);
    return json(200, { ...data, url: `/api/leis/arquivo?id=${data.id_lei}` });
  }

  // DELETE /api/leis?id=
  static async excluir(db, id) {
    const atual = await LeiDb.buscarArquivo(db, id);
    if (atual.error) return falha('lei', 'buscar a lei', atual.error);
    if (!atual.data) return erro(404, 'LEI_NAO_ENCONTRADA', 'Lei não encontrada.');
    const { error } = await db.from('lei').delete().eq('id_lei', Number(id));
    if (error) return erroDoBanco(error, { origem: 'lei', acao: 'excluir a lei' });
    const removido = await db.storage.from(BUCKET).remove([atual.data.arquivo_caminho]);
    if (removido.error) console.error('[lei] apagar o PDF:', removido.error.message);
    return json(200, { id_lei: Number(id) });
  }

  /** PDF em base64 de até 10 MB, conferido pelos primeiros bytes. Bytes ou a resposta de erro. */
  static lerPdf(arquivo) {
    const bytes = deBase64(arquivo);
    if (bytes === null) return erro(413, 'ARQUIVO_GRANDE', 'O PDF passa de 10 MB.', ['arquivo']);
    if (!bytes.length || detectarTipo(bytes)?.extensao !== 'pdf') return erro(415, 'TIPO_INVALIDO', 'Envie a lei em PDF.', ['arquivo']);
    return bytes;
  }

}

export default LeiService;
