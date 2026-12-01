import { json, erro, falha, erroDoBanco } from '../http.js';
import { ler, dadosInvalidos } from '../entrada.js';
import { DADOS_PESSOAIS, ENDERECO, CONTATO, conferirRg, rgLimpo } from '../esquemas.js';
import { clientePublico, clienteAdmin } from '../db/supabase.js';
import PerfilDb from '../db/perfilDb.js';
import CepService from './cepService.js';
import DocumentoService from './documentoService.js';

// O que a pessoa pode mudar no próprio cadastro. CPF e e-mail não mudam por aqui.
const PERFIL = { ...DADOS_PESSOAIS, ...ENDERECO, ...CONTATO };

// Tudo o que a pessoa (e os dependentes dela) tem no sistema, para o "baixar meus dados" (LGPD art. 18)
const TABELAS_DO_TITULAR = [
  'pessoa', 'usuario', 'endereco', 'telefones', 'dependente', 'atleta', 'competicao', 'entidade_desportiva',
  'dados_bancarios', 'auxilio', 'documento', 'pendencia', 'evento', 'prestacao_contas', 'comprovante',
];

class PerfilService {
  // GET /api/perfil: o cadastro da própria pessoa, nos mesmos nomes do cadastro
  static async ver(sessao) {
    const { db, id } = sessao;
    const [pessoa, usuario, endereco, telefones] = await Promise.all([
      PerfilDb.pessoa(db, id), PerfilDb.email(db, id), PerfilDb.endereco(db, id), PerfilDb.telefones(db, id),
    ]);
    const error = pessoa.error || usuario.error || endereco.error || telefones.error;
    if (error) return falha('perfil', 'buscar o seu cadastro', error);
    if (!pessoa.data) return erro(404, 'CADASTRO_PENDENTE', 'Seu cadastro ainda não foi concluído.');

    const p = pessoa.data, e = endereco.data ?? {}, t = telefones.data ?? {};
    return json(200, {
      id: p.id_pessoa,
      email: usuario.data?.email ?? sessao.email,
      cpf: p.cpf,
      nome: p.nome,
      data_nascimento: p.data_nascimento,
      rg: p.rg,
      rg_uf: p.rg_uf,
      orgao_expedidor: p.orgao_expedidor,
      genero: p.genero,
      estado_civil: p.estado_civil,
      id_nacionalidade: p.fk_nacionalidade_id_nacionalidade,
      id_escolaridade: p.fk_escolaridade_id_escolaridade,
      vinculo_empregaticio: p.vinculo_empregaticio,
      nome_mae: p.filiacao_mae,
      nome_pai: p.filiacao_pai,
      mora_desde: p.tempo_residencia ? p.tempo_residencia.slice(0, 7) : null,
      cep: e.cep ?? null,
      rua: e.rua ?? null,
      numero: e.numero ?? null,
      complemento: e.complemento ?? null,
      bairro: e.bairro ?? null,
      celular: t.telefone_celular ?? null,
      telefone_fixo: t.telefone_fixo ?? null,
    });
  }

  // PUT /api/perfil: o corpo inteiro, como no cadastro (sem CPF, e-mail e senha)
  static async atualizar(sessao, dados) {
    const { valores, invalidos } = ler(dados, PERFIL);
    conferirRg(valores, invalidos);
    if (invalidos.length) return dadosInvalidos(invalidos);

    const { situacao } = await CepService.verificar(valores.cep);
    if (situacao === 'fora') return CepService.foraDoMunicipio();
    if (situacao === 'nao_encontrado') return erro(422, 'DADOS_INVALIDOS', 'CEP não encontrado.', ['cep']);

    const { db, id } = sessao;
    const pessoa = await PerfilDb.atualizarPessoa(db, id, {
      nome: valores.nome,
      data_nascimento: valores.data_nascimento,
      rg: rgLimpo(valores.rg),
      rg_uf: valores.rg_uf,
      orgao_expedidor: valores.orgao_expedidor,
      genero: valores.genero,
      estado_civil: valores.estado_civil,
      fk_nacionalidade_id_nacionalidade: valores.id_nacionalidade,
      fk_escolaridade_id_escolaridade: valores.id_escolaridade,
      vinculo_empregaticio: valores.vinculo_empregaticio,
      filiacao_mae: valores.nome_mae,
      filiacao_pai: valores.nome_pai,
      tempo_residencia: `${valores.mora_desde}-01`,
    });
    if (pessoa.error) return this.erroDoCadastro(pessoa.error, 'salvar os seus dados');
    if (!pessoa.data) return erro(404, 'CADASTRO_PENDENTE', 'Seu cadastro ainda não foi concluído.');

    const endereco = {
      cep: valores.cep, rua: valores.rua, numero: valores.numero, complemento: valores.complemento,
      bairro: valores.bairro, cidade: 'São Sebastião do Paraíso', estado_uf: 'MG',
    };
    const atual = await PerfilDb.endereco(db, id);
    if (atual.error) return falha('perfil', 'salvar o endereço', atual.error);
    const salvouEndereco = atual.data
      ? await PerfilDb.atualizarEndereco(db, atual.data.id_endereco, endereco)
      : await PerfilDb.inserirEndereco(db, { ...endereco, fk_pessoa_id_pessoa: id });
    if (salvouEndereco.error) return this.erroDoCadastro(salvouEndereco.error, 'salvar o endereço');

    const telefones = { telefone_celular: valores.celular, telefone_fixo: valores.telefone_fixo };
    const tel = await PerfilDb.telefones(db, id);
    if (tel.error) return falha('perfil', 'salvar os telefones', tel.error);
    const salvouTelefones = tel.data
      ? await PerfilDb.atualizarTelefones(db, tel.data.id_telefone, telefones)
      : await PerfilDb.inserirTelefones(db, { ...telefones, fk_pessoa_id_pessoa: id });
    if (salvouTelefones.error) return this.erroDoCadastro(salvouTelefones.error, 'salvar os telefones');

    return this.ver(sessao);
  }

  // GET /api/perfil/exportar: os dados da pessoa e dos dependentes, como o banco guarda (LGPD art. 18, II)
  static async exportar(sessao) {
    const dados = {};
    for (const tabela of TABELAS_DO_TITULAR) {
      const { data, error } = await PerfilDb.tudo(sessao.db, tabela);
      if (error) return falha('perfil', `exportar ${tabela}`, error);
      dados[tabela] = data;
    }
    const resposta = json(200, { exportado_em: new Date().toISOString(), titular: sessao.id, dados });
    resposta.headers.set('Content-Disposition', 'attachment; filename="meus-dados-auxilio-atleta.json"');
    resposta.headers.set('Cache-Control', 'no-store');
    return resposta;
  }

  // DELETE /api/conta: apaga a conta e o cadastro (LGPD art. 18, VI). Pede a senha de novo.
  static async excluirConta(env, sessao, dados) {
    const senha = typeof dados?.senha === 'string' ? dados.senha : '';
    if (!senha) return erro(422, 'DADOS_INVALIDOS', 'Digite a sua senha para confirmar.', ['senha']);

    // Pedido de auxílio é registro financeiro e dependentes precisam de um responsável:
    // nesses casos a exclusão passa pela Secretaria. Confere antes da senha, para só
    // abrir a sessão de conferência quando a exclusão vai acontecer.
    const { count, error } = await PerfilDb.contarAuxilios(sessao.db);
    if (error) return falha('perfil', 'conferir os pedidos', error);
    if (count > 0) {
      return erro(409, 'CONTA_COM_PEDIDO', 'Há pedidos de auxílio nesta conta. Para excluí-la, procure a Secretaria.');
    }
    const deps = await PerfilDb.dependentes(sessao.db, sessao.id);
    if (deps.error) return falha('perfil', 'conferir os dependentes', deps.error);
    if (deps.data.length) {
      return erro(409, 'CONTA_COM_DEPENDENTES', 'Remova os seus dependentes antes de excluir a conta.');
    }

    const conferida = await clientePublico(env).auth.signInWithPassword({ email: sessao.email, password: senha });
    if (conferida.error?.code === 'invalid_credentials') return erro(401, 'CREDENCIAIS_INVALIDAS', 'Senha incorreta.', ['senha']);
    if (conferida.error?.status === 429) return erro(429, 'MUITAS_TENTATIVAS', 'Muitas tentativas. Aguarde um pouco.');
    if (conferida.error) return falha('perfil', 'conferir a senha', conferida.error);

    // os arquivos da pessoa saem do bucket antes (a cascata do banco só tira as linhas)
    const semArquivos = await DocumentoService.apagarDaPessoa(sessao.db, sessao.id);
    if (semArquivos) return semArquivos;

    // Apagar o login apaga usuario e pessoa em cascata (trigger usuario_remove_pessoa)
    const apagada = await clienteAdmin(env).auth.admin.deleteUser(sessao.id);
    if (apagada.error) return falha('perfil', 'excluir a conta', apagada.error);
    return json(200, { mensagem: 'Conta excluída.' });
  }

  static erroDoCadastro(error, acao) {
    return erroDoBanco(error, {
      origem: 'perfil',
      acao,
      trocas: { '23505': erro(409, 'RG_EM_USO', 'RG já cadastrado. Procure a Secretaria.', ['rg']) },
    });
  }
}

export default PerfilService;
