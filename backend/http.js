// Respostas padronizadas da API: todo erro sai como { erro: { codigo, mensagem, campos? } }

export function json(status, dados) {
  return Response.json(dados, { status });
}

export function erro(status, codigo, mensagem, campos = []) {
  const corpo = { erro: { codigo, mensagem } };
  if (campos.length > 0) corpo.erro.campos = campos;
  return Response.json(corpo, { status });
}

export async function lerJson(request) {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

export function metodoNaoPermitido() {
  return erro(405, 'METODO_NAO_PERMITIDO', 'Método não permitido nesta rota.');
}

/** Erro inesperado: registra no log (sem dados pessoais) e devolve 500. */
export function falha(origem, acao, error) {
  console.error(`[${origem}] ${acao}:`, error?.status ?? '', error?.code ?? '', error?.message ?? error);
  return erro(500, 'ERRO_INTERNO', `Não foi possível ${acao}.`);
}

// As funções do banco levantam as próprias mensagens, em português e com
// inicial maiúscula ("Limite de 5 dependentes por conta..."). As do Postgres
// são em inglês e começam com minúscula ("duplicate key value violates...") e
// podem citar tabelas e colunas: essas nunca vão para o usuário.
const mensagemNossa = (error) => /^[A-ZÀ-Ý]/.test(error?.message ?? '');

const PADRAO = {
  '23505': [409, 'JA_EXISTE', 'Já existe um cadastro com esses dados.'],
  '23503': [409, 'EM_USO', 'Há outros registros ligados a este.'],
  '23514': [422, 'DADOS_INVALIDOS', 'Os dados estão fora das regras do cadastro.'],
  '23502': [422, 'DADOS_INVALIDOS', 'Falta um dado obrigatório.'],
  '22023': [422, 'DADOS_INVALIDOS', 'Dados inválidos.'],
  '22P02': [422, 'DADOS_INVALIDOS', 'Dados em formato inválido.'],
  '22001': [422, 'DADOS_INVALIDOS', 'Um dos dados passou do tamanho máximo.'],
  '54000': [429, 'LIMITE', 'Limite atingido. Tente mais tarde.'],
  '42501': [403, 'SEM_PERMISSAO', 'Você não tem permissão para isso.'],
};

/**
 * Traduz um erro do Supabase/Postgres para a resposta da API.
 * `trocas` substitui a resposta de um código ({ '23505': erro(409, 'CPF_EM_USO', ...) }).
 * Código desconhecido vira 500 pelo `falha`.
 */
export function erroDoBanco(error, { origem = 'api', acao = 'concluir a operação', trocas = {} } = {}) {
  const codigo = error?.code;
  if (trocas[codigo]) return trocas[codigo];
  const padrao = PADRAO[codigo];
  if (!padrao) return falha(origem, acao, error);
  const [status, cod, mensagem] = padrao;
  return erro(status, cod, mensagemNossa(error) ? error.message : mensagem);
}
