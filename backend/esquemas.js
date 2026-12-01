/**
 * Esquemas de campos compartilhados (cadastro, perfil, dependentes), nos
 * nomes do corpo da API. Cada um é lido com `ler()` de `entrada.js`.
 */

import { opcional, T, LISTAS, lerRg } from './entrada.js';

/** Identificação e dados pessoais (P03 e o perfil). */
export const DADOS_PESSOAIS = {
  nome: T.nome(150),
  data_nascimento: T.data({ minIdade: 18 }),
  rg: T.rg(),
  orgao_expedidor: T.lista(LISTAS.orgaoExpedidor),
  rg_uf: T.lista(LISTAS.uf),
  genero: T.texto(20),
  estado_civil: T.lista(LISTAS.estadoCivil),
  id_nacionalidade: T.id(),
  id_escolaridade: T.id(),
  vinculo_empregaticio: T.booleano(),
  nome_mae: T.nome(150),
  nome_pai: opcional(T.nome(150)),
};

/** Endereço no município (P04 e o perfil). Cidade e UF são fixas. */
export const ENDERECO = {
  cep: T.cep(),
  rua: T.texto(150),
  numero: T.texto(10),
  complemento: opcional(T.texto(100)),
  bairro: T.texto(50),
  mora_desde: T.mes({ minAnos: 1, depoisDe: 'data_nascimento' }),
};

/** Contato (P02/P04 e o perfil). */
export const CONTATO = {
  celular: T.celular(),
  telefone_fixo: opcional(T.fixo()),
};

/** Dependente (D02). A idade (menor de 18) é conferida pelo banco. */
export const DEPENDENTE = {
  nome: T.nome(150),
  cpf: T.cpf(),
  data_nascimento: T.data(),
  genero: T.texto(20),
  vinculo: T.lista(['Pai', 'Mãe', 'Responsável legal']),
  rg: opcional(T.rg()),
  rg_uf: opcional(T.lista(LISTAS.uf)),
};

/**
 * Regras entre campos do RG, depois do `ler()`: a UF na frente do número tem
 * de bater com `rg_uf`, e RG informado exige a UF. Acrescenta 'rg' ou
 * 'rg_uf' em `invalidos` quando falha.
 */
export function conferirRg(valores, invalidos) {
  if (!valores.rg || invalidos.includes('rg')) return;
  const prefixo = lerRg(valores.rg).uf;
  if (!valores.rg_uf && !invalidos.includes('rg_uf')) invalidos.push('rg_uf');
  else if (prefixo && valores.rg_uf && prefixo !== valores.rg_uf) invalidos.push('rg');
}

/** O RG como o banco guarda: só dígitos (e X final). */
export function rgLimpo(rg) {
  return rg ? lerRg(rg).numero : null;
}
