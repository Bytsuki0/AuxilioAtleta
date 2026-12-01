import { json, erro, falha, erroDoBanco } from '../http.js';
import { clientePublico } from '../db/supabase.js';
import { ler, T } from '../entrada.js';
import NacionalidadeDb from '../db/nacionalidadeDb.js';

class NacionalidadeService {
  // Lista todas as nacionalidades (usada no passo 2 do cadastro)
  static async listar(env) {
    const { data, error } = await NacionalidadeDb.listar(clientePublico(env));

    if (error) return falha('nacionalidade', 'buscar as nacionalidades', error);
    return json(200, data);
  }

  // Escrita: só a Secretaria (rota no nível 'secretaria'); as políticas do banco conferem admin com aal2

  static async inserir(db, dados) {
    const nacionalidade = this.ler(dados);
    if (!nacionalidade) return this.obrigatoria();
    const { data, error } = await db.from('nacionalidade').insert({ nacionalidade }).select('id_nacionalidade, nacionalidade').single();
    if (error) return erroDoBanco(error, { origem: 'nacionalidade', acao: 'inserir a nacionalidade' });
    return json(201, data);
  }

  static async atualizar(db, id, dados) {
    const nacionalidade = this.ler(dados);
    if (!nacionalidade) return this.obrigatoria();
    const { data, error } = await db.from('nacionalidade').update({ nacionalidade }).eq('id_nacionalidade', Number(id))
      .select('id_nacionalidade, nacionalidade').maybeSingle();
    if (error) return erroDoBanco(error, { origem: 'nacionalidade', acao: 'atualizar a nacionalidade' });
    return data ? json(200, data) : this.naoEncontrada();
  }

  static async excluir(db, id) {
    const { data, error } = await db.from('nacionalidade').delete().eq('id_nacionalidade', Number(id))
      .select('id_nacionalidade').maybeSingle();
    if (error) {
      return erroDoBanco(error, {
        origem: 'nacionalidade', acao: 'excluir a nacionalidade',
        trocas: { '23503': erro(409, 'EM_USO', 'Nacionalidade em uso. Não é possível excluir.') },
      });
    }
    return data ? json(200, data) : this.naoEncontrada();
  }

  static ler(dados) {
    return ler(dados, { nacionalidade: T.texto(50) }).valores.nacionalidade ?? '';
  }

  static obrigatoria() {
    return erro(422, 'DADOS_INVALIDOS', 'Informe a nacionalidade.', ['nacionalidade']);
  }

  static naoEncontrada() {
    return erro(404, 'NAO_ENCONTRADA', 'Nacionalidade não encontrada.');
  }
}

export default NacionalidadeService;
