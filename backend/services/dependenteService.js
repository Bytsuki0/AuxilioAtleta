import { json, erro, falha, erroDoBanco } from '../http.js';
import { ler, dadosInvalidos } from '../entrada.js';
import { DEPENDENTE, conferirRg, rgLimpo } from '../esquemas.js';
import { idadeEm, diaEmBrasilia } from '../regras.js';
import PerfilDb from '../db/perfilDb.js';
import DocumentoService from './documentoService.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

class DependenteService {
  // GET /api/dependentes: os dependentes de quem está logado, com a idade de hoje
  static async listar(sessao, agora = new Date()) {
    const { data, error } = await PerfilDb.dependentes(sessao.db, sessao.id);
    if (error) return falha('dependente', 'buscar os dependentes', error);
    const hoje = diaEmBrasilia(agora);
    return json(200, data.map(({ vinculo, pessoa }) => {
      const idade = idadeEm(pessoa.data_nascimento, hoje);
      return {
        id: pessoa.id_pessoa,
        nome: pessoa.nome,
        cpf: pessoa.cpf,
        data_nascimento: pessoa.data_nascimento,
        idade,
        // com 18 anos o responsável não abre pedido novo para ele (Q36)
        maior_de_idade: idade >= 18,
        genero: pessoa.genero,
        rg: pessoa.rg,
        rg_uf: pessoa.rg_uf,
        vinculo,
      };
    }));
  }

  // POST /api/dependentes: pela RPC cadastrar_dependente, que confere a idade e os limites (5 por conta, 3 em 24 h)
  static async criar(sessao, dados) {
    const { valores, invalidos } = ler(dados, DEPENDENTE);
    conferirRg(valores, invalidos);
    if (invalidos.length) return dadosInvalidos(invalidos);

    const { data: id, error } = await PerfilDb.cadastrarDependente(sessao.db, {
      p_nome: valores.nome,
      p_cpf: valores.cpf,
      p_data_nascimento: valores.data_nascimento,
      p_genero: valores.genero,
      p_vinculo: valores.vinculo,
      p_rg: rgLimpo(valores.rg),
    });
    if (error) return this.erro(error, 'cadastrar o dependente');

    // a RPC não recebe a UF do RG: grava logo depois, como o responsável
    if (valores.rg_uf) {
      const uf = await PerfilDb.atualizarPessoa(sessao.db, id, { rg_uf: valores.rg_uf });
      if (uf.error) return this.erro(uf.error, 'salvar a UF do RG');
    }
    return json(201, { id });
  }

  // PUT /api/dependentes?id=: nome, nascimento (continua menor de 18), gênero, RG e vínculo. CPF não muda.
  static async atualizar(sessao, id, dados) {
    const naoEhDele = await this.conferirDono(sessao, id);
    if (naoEhDele) return naoEhDele;

    const { cpf, ...semCpf } = DEPENDENTE;
    const { valores, invalidos } = ler(dados, semCpf);
    conferirRg(valores, invalidos);
    if (invalidos.length) return dadosInvalidos(invalidos);

    const pessoa = await PerfilDb.atualizarPessoa(sessao.db, id, {
      nome: valores.nome,
      data_nascimento: valores.data_nascimento,
      genero: valores.genero,
      rg: rgLimpo(valores.rg),
      rg_uf: valores.rg ? valores.rg_uf : null,
    });
    if (pessoa.error) return this.erro(pessoa.error, 'salvar o dependente');

    const vinculo = await PerfilDb.atualizarVinculo(sessao.db, id, valores.vinculo);
    if (vinculo.error) return this.erro(vinculo.error, 'salvar o vínculo');
    return json(200, { id });
  }

  // DELETE /api/dependentes?id=: apaga a pessoa do dependente (e o que é dela). Com pedido de auxílio, não.
  static async excluir(sessao, id) {
    const naoEhDele = await this.conferirDono(sessao, id);
    if (naoEhDele) return naoEhDele;

    // com pedido, o banco recusa a exclusão abaixo; então os arquivos só saem quando não há pedido
    const { count, error: erroPedidos } = await sessao.db.from('auxilio')
      .select('id_auxilio', { count: 'exact', head: true }).eq('fk_pessoa_id_pessoa', id);
    if (erroPedidos) return falha('dependente', 'conferir os pedidos', erroPedidos);
    if (count > 0) return this.comPedido();
    const semArquivos = await DocumentoService.apagarDaPessoa(sessao.db, id);
    if (semArquivos) return semArquivos;

    const { data, error } = await PerfilDb.excluirPessoa(sessao.db, id);
    if (error) {
      return erroDoBanco(error, {
        origem: 'dependente',
        acao: 'remover o dependente',
        trocas: { '23503': this.comPedido() },
      });
    }
    if (!data) return this.naoEncontrado();
    return json(200, { id });
  }

  // O id é a pessoa de um dependente de quem está logado (e não a própria pessoa)
  static async conferirDono(sessao, id) {
    if (!UUID.test(id ?? '')) return erro(400, 'ID_INVALIDO', 'Id inválido.');
    const { data, error } = await PerfilDb.dependente(sessao.db, sessao.id, id);
    if (error) return falha('dependente', 'buscar o dependente', error);
    return data ? null : this.naoEncontrado();
  }

  static comPedido() {
    return erro(409, 'DEPENDENTE_COM_PEDIDO', 'Este dependente tem pedido de auxílio e não pode ser removido. Procure a Secretaria.');
  }

  static naoEncontrado() {
    return erro(404, 'DEPENDENTE_NAO_ENCONTRADO', 'Dependente não encontrado.');
  }

  static erro(error, acao) {
    return erroDoBanco(error, {
      origem: 'dependente',
      acao,
      trocas: {
        '23505': erro(409, 'CPF_EM_USO', 'CPF ou RG já cadastrado. Procure a Secretaria.', ['cpf']),
        '23514': erro(422, 'DADOS_INVALIDOS', 'Confira os campos destacados.', ['cpf']),
      },
    });
  }
}

export default DependenteService;
