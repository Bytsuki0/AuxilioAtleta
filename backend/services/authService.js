import { json, erro, falha, erroDoBanco } from '../http.js';
import { clientePublico, clienteDoUsuario, clienteAdmin } from '../db/supabase.js';
import { ler, dadosInvalidos, T } from '../entrada.js';
import { DADOS_PESSOAIS, ENDERECO, CONTATO, conferirRg, rgLimpo } from '../esquemas.js';
import Sessao from '../sessao.js';
import PessoaDb from '../db/pessoaDb.js';
import UsuarioDb from '../db/usuarioDb.js';
import CepService from './cepService.js';

// Passo 1 do cadastro (P02)
const ACESSO = {
  nome: T.nome(150),
  cpf: T.cpf(),
  data_nascimento: T.data({ minIdade: 18 }),
  email: T.email(),
  celular: T.celular(),
  senha: T.senha(),
  confirmar_senha: T.igualA('senha'),
  aceite_termos: T.verdadeiro(),
};

// Cadastro completo (P02 a P04), na ordem das telas
const CADASTRO = {
  ...ACESSO,
  ...DADOS_PESSOAIS,
  ...ENDERECO,
  telefone_fixo: CONTATO.telefone_fixo,
};

const EMAIL = { email: T.email() };
const CODIGO = { email: T.email(), codigo: T.codigo() };

class AuthService {
  // Confere os dados do passo 1 e se CPF e e-mail estão livres
  static async verificar(env, dados) {
    const { valores, invalidos } = ler(dados, ACESSO);
    if (invalidos.length) return dadosInvalidos(invalidos);

    const indisponivel = await this.conferirDisponivel(env, valores);
    if (indisponivel) return indisponivel;
    return json(200, { mensagem: 'Dados disponíveis.' });
  }

  // Valida o cadastro completo, guarda os dados no Auth e envia o código por e-mail
  static async cadastro(env, dados) {
    const { valores, invalidos } = ler(dados, CADASTRO);
    // RG digitado com a UF na frente ("MG12345678"): ela tem de bater com a UF escolhida
    conferirRg(valores, invalidos);
    if (invalidos.length) return dadosInvalidos(invalidos);

    // O CEP precisa existir e ser do município. Se os serviços de CEP caírem, o cadastro segue
    const { situacao } = await CepService.verificar(valores.cep);
    if (situacao === 'fora') return CepService.foraDoMunicipio();
    if (situacao === 'nao_encontrado') return erro(422, 'DADOS_INVALIDOS', 'CEP não encontrado.', ['cep']);
    if (situacao === 'indisponivel') console.warn('[auth] cadastro sem conferir o CEP: serviços indisponíveis');

    const indisponivel = await this.conferirDisponivel(env, valores);
    if (indisponivel) return indisponivel;

    const { error } = await clientePublico(env).auth.signUp({
      email: valores.email,
      password: valores.senha,
      options: { data: this.montarCadastro(valores) },
    });

    if (error?.code === 'weak_password') return erro(422, 'SENHA_FRACA', 'Senha muito fraca.');
    if (error?.status === 429) return this.muitasTentativas();
    if (error) return falha('auth', 'criar a conta', error);
    return json(201, { mensagem: 'Enviamos um código para o seu e-mail.' });
  }

  // Confirma o e-mail com o código, grava o cadastro e já deixa logado
  static async confirmar(env, dados) {
    const { valores, invalidos } = ler(dados, CODIGO);
    if (invalidos.length) return this.codigoObrigatorio();

    const { data, error } = await clientePublico(env).auth.verifyOtp({ email: valores.email, token: valores.codigo, type: 'email' });

    if (error?.code === 'otp_expired') return this.codigoInvalido();
    if (error?.status === 429) return this.muitasTentativas();
    if (error) return falha('auth', 'confirmar o e-mail', error);

    const sessao = await this.concluirCadastro(env, data.session);
    if (sessao instanceof Response) return sessao;
    return Sessao.gravar(json(200, this.usuario(sessao.user)), sessao);
  }

  // Reenvia o código de confirmação
  static async reenviar(env, dados) {
    const { valores, invalidos } = ler(dados, EMAIL);
    if (invalidos.length) return this.emailInvalido();

    const { error } = await clientePublico(env).auth.resend({ type: 'signup', email: valores.email });

    if (error?.status === 429) return this.muitasTentativas();
    if (error) return falha('auth', 'reenviar o código', error);
    return json(200, { mensagem: 'Se o e-mail estiver cadastrado, enviamos um novo código.' });
  }

  // Entra com e-mail e senha
  static async login(env, dados) {
    const { valores, invalidos } = ler(dados, EMAIL);
    const senha = dados?.senha;
    if (invalidos.length || typeof senha !== 'string') return erro(422, 'DADOS_INVALIDOS', 'Informe e-mail e senha.');

    const { data, error } = await clientePublico(env).auth.signInWithPassword({ email: valores.email, password: senha });

    if (error?.code === 'invalid_credentials') return erro(401, 'CREDENCIAIS_INVALIDAS', 'E-mail ou senha incorretos.');
    if (error?.code === 'email_not_confirmed') return erro(403, 'EMAIL_NAO_CONFIRMADO', 'Confirme seu e-mail antes de entrar.');
    if (error?.status === 429) return this.muitasTentativas();
    if (error) return falha('auth', 'entrar', error);

    // Se o cadastro ficou pendente na confirmação, tenta gravar de novo
    const sessao = await this.concluirCadastro(env, data.session);
    if (sessao instanceof Response) return sessao;
    return Sessao.gravar(json(200, this.usuario(sessao.user)), sessao);
  }

  // Envia o código para trocar a senha
  static async recuperar(env, dados) {
    const { valores, invalidos } = ler(dados, EMAIL);
    if (invalidos.length) return this.emailInvalido();

    const { error } = await clientePublico(env).auth.resetPasswordForEmail(valores.email);

    if (error?.status === 429) return this.muitasTentativas();
    if (error) return falha('auth', 'enviar o código', error);
    return json(200, { mensagem: 'Se o e-mail estiver cadastrado, enviamos um código.' });
  }

  // Confere o código e grava a nova senha
  static async novaSenha(env, dados) {
    const { valores, invalidos } = ler(dados, CODIGO);
    if (invalidos.length) return this.codigoObrigatorio();
    const senha = ler(dados, { senha: T.senha() });
    if (senha.invalidos.length) return dadosInvalidos(['senha']);

    // O mesmo cliente guarda a sessão do código para o updateUser
    const supabase = clientePublico(env);
    const { data, error } = await supabase.auth.verifyOtp({ email: valores.email, token: valores.codigo, type: 'recovery' });

    if (error?.code === 'otp_expired') return this.codigoInvalido();
    if (error?.status === 429) return this.muitasTentativas();
    if (error) return falha('auth', 'conferir o código', error);

    const { error: erroSenha } = await supabase.auth.updateUser({ password: senha.valores.senha });

    if (erroSenha?.code === 'same_password') return erro(422, 'SENHA_IGUAL', 'A nova senha precisa ser diferente da atual.');
    if (erroSenha?.code === 'weak_password') return erro(422, 'SENHA_FRACA', 'Senha muito fraca.');
    if (erroSenha) return falha('auth', 'trocar a senha', erroSenha);
    return Sessao.gravar(json(200, this.usuario(data.user)), data.session);
  }

  // Quem está logado: id, e-mail, nome, papel e nível de verificação
  static async sessao(sessao) {
    const { data, error } = await PessoaDb.buscarNome(sessao.db, sessao.id);
    if (error) console.error('[auth] buscar o nome:', error.code, error.message);
    return json(200, { id: sessao.id, email: sessao.email, nome: data?.nome ?? null, papel: sessao.papel, aal: sessao.aal });
  }

  // Auxiliares
  static async conferirDisponivel(env, valores) {
    const db = clienteAdmin(env);

    const { data: pessoa, error } = await PessoaDb.buscarPorCpf(db, valores.cpf);
    if (error) return falha('auth', 'verificar o CPF', error);
    if (pessoa) return erro(409, 'CPF_EM_USO', 'CPF já cadastrado.');

    const { data: usuario, error: erroEmail } = await UsuarioDb.buscarPorEmail(db, valores.email);
    if (erroEmail) return falha('auth', 'verificar o e-mail', erroEmail);
    if (usuario) return erro(409, 'EMAIL_EM_USO', 'E-mail já cadastrado.');

    return null;
  }

  static async concluirCadastro(env, session) {
    const pendente = session.user.user_metadata;
    if (!pendente?.cpf) return session;

    const { error } = await clienteDoUsuario(env, session.access_token).rpc('completar_cadastro');

    if (error) {
      const invalido = erro(422, 'DADOS_INVALIDOS', 'Dados do cadastro inválidos. Procure a Secretaria.');
      return erroDoBanco(error, {
        origem: 'auth',
        acao: 'concluir o cadastro',
        trocas: { '23505': erro(409, 'CPF_EM_USO', 'CPF ou RG já cadastrado. Procure a Secretaria.'), '23503': invalido, '23514': invalido },
      });
    }

    // Tira os dados do cadastro do Auth (o Supabase guarda sub e email ali, esses ficam)
    const limpar = Object.fromEntries(
      Object.keys(pendente)
        .filter((chave) => !['sub', 'email', 'email_verified', 'phone_verified'].includes(chave))
        .map((chave) => [chave, null])
    );
    const { error: erroLimpar } = await clienteAdmin(env).auth.admin.updateUserById(session.user.id, { user_metadata: limpar });
    if (erroLimpar) console.error('[auth] limpar metadata:', erroLimpar.code, erroLimpar.message);

    // Token novo, já sem os dados do cadastro
    const { data, error: erroSessao } = await clientePublico(env).auth.refreshSession({ refresh_token: session.refresh_token });
    if (erroSessao) return falha('auth', 'renovar a sessão', erroSessao);
    return data.session;
  }

  static montarCadastro(v) {
    return {
      nome: v.nome,
      cpf: v.cpf,
      data_nascimento: v.data_nascimento,
      celular: v.celular,
      // RG guardado limpo (só dígitos e X final) e a UF à parte (Q31)
      rg: rgLimpo(v.rg),
      rg_uf: v.rg_uf,
      orgao_expedidor: v.orgao_expedidor,
      genero: v.genero,
      estado_civil: v.estado_civil,
      id_nacionalidade: v.id_nacionalidade,
      id_escolaridade: v.id_escolaridade,
      vinculo_empregaticio: v.vinculo_empregaticio,
      nome_mae: v.nome_mae,
      nome_pai: v.nome_pai,
      cep: v.cep,
      rua: v.rua,
      numero: v.numero,
      complemento: v.complemento,
      bairro: v.bairro,
      cidade: 'São Sebastião do Paraíso',
      estado_uf: 'MG',
      tempo_residencia: `${v.mora_desde}-01`,
      telefone_fixo: v.telefone_fixo,
      aceite_termos_em: new Date().toISOString(),
    };
  }

  static usuario(user) {
    return { id: user.id, email: user.email };
  }

  static emailInvalido() {
    return erro(422, 'DADOS_INVALIDOS', 'Informe um e-mail válido.');
  }

  static codigoObrigatorio() {
    return erro(422, 'DADOS_INVALIDOS', 'Informe o e-mail e o código de 6 dígitos.');
  }

  static codigoInvalido() {
    return erro(400, 'CODIGO_INVALIDO', 'Código inválido ou expirado.');
  }

  static muitasTentativas() {
    return erro(429, 'MUITAS_TENTATIVAS', 'Muitas tentativas. Aguarde um pouco.');
  }
}

export default AuthService;
