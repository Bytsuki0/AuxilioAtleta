import { json, erro, falha, erroDoBanco } from '../http.js';
import { clientePublico } from '../db/supabase.js';
import { ler, T } from '../entrada.js';
import EscolaridadeDb from '../db/escolaridadeDb.js';

class EscolaridadeService {
  // Lista todas as escolaridades
  static async listar(env) {
    const { data, error } = await EscolaridadeDb.listar(clientePublico(env));

    if (error) return falha('escolaridade', 'buscar as escolaridades', error);
    return json(200, data);
  }

  // Busca uma escolaridade por id
  static async buscar(env, id) {
    const { data, error } = await EscolaridadeDb.buscar(clientePublico(env), id);

    if (error) return falha('escolaridade', 'buscar a escolaridade', error);
    if (!data) return this.naoEncontrada();
    return json(200, data);
  }

  // Escrita: só a Secretaria (rota no nível 'secretaria'). `db` é o cliente da própria pessoa:
  // as políticas do banco conferem de novo que é admin com aal2.

  // Insere uma nova escolaridade
  static async inserir(db, dados) {
    const descricao = this.lerDescricao(dados);
    if (!descricao) return this.descricaoObrigatoria();

    const { data, error } = await EscolaridadeDb.inserir(db, { descricao });

    if (error) return erroDoBanco(error, { origem: 'escolaridade', acao: 'inserir a escolaridade', trocas: { '23505': this.jaExiste() } });
    return json(201, data);
  }

  // Atualiza uma escolaridade existente
  static async atualizar(db, id, dados) {
    const descricao = this.lerDescricao(dados);
    if (!descricao) return this.descricaoObrigatoria();

    const { data, error } = await EscolaridadeDb.atualizar(db, id, { descricao });

    if (error) return erroDoBanco(error, { origem: 'escolaridade', acao: 'atualizar a escolaridade', trocas: { '23505': this.jaExiste() } });
    if (!data) return this.naoEncontrada();
    return json(200, data);
  }

  // Remove uma escolaridade por id
  static async excluir(db, id) {
    const { data, error } = await EscolaridadeDb.excluir(db, id);

    // 23503 = algum cadastro usa essa escolaridade
    if (error) {
      return erroDoBanco(error, {
        origem: 'escolaridade',
        acao: 'excluir a escolaridade',
        trocas: { '23503': erro(409, 'EM_USO', 'Escolaridade em uso. Não é possível excluir.') },
      });
    }
    if (!data) return this.naoEncontrada();
    return json(200, data);
  }

  // Auxiliares
  static lerDescricao(dados) {
    return ler(dados, { descricao: T.texto(50) }).valores.descricao ?? '';
  }

  static jaExiste() {
    return erro(409, 'JA_EXISTE', 'Já existe uma escolaridade com essa descrição.', ['descricao']);
  }

  static descricaoObrigatoria() {
    return erro(422, 'DADOS_INVALIDOS', 'Informe a descrição.');
  }

  static naoEncontrada() {
    return erro(404, 'NAO_ENCONTRADA', 'Escolaridade não encontrada.');
  }

}

export default EscolaridadeService;