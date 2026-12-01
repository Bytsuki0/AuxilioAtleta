/**
 * Entrada: lê o corpo de uma requisição contra uma lista de tipos de campo.
 *
 *   const { valores, invalidos } = ler(dados, { cpf: T.cpf(), nome: T.nome(150), ... });
 *
 * `valores` traz cada campo já limpo (sem máscara, sem espaços nas pontas);
 * `invalidos` traz os nomes dos campos recusados, na ordem do esquema, para o
 * front marcar (`erro.campos`). Cada tipo é uma função pura (valor, dados) que
 * devolve { valor } ou null; `opcional(tipo)` aceita o campo vazio.
 */

import { erro } from './http.js';

const texto = (v) => (typeof v === 'string' ? v.trim() : '');
const digitos = (v) => String(v ?? '').replace(/\D/g, '');

/** Lê `dados` contra `esquema` ({ campo: tipo }). */
export function ler(dados, esquema) {
  const valores = {};
  const invalidos = [];
  for (const [campo, tipo] of Object.entries(esquema)) {
    const r = tipo(dados?.[campo], dados ?? {});
    if (r) valores[campo] = r.valor;
    else invalidos.push(campo);
  }
  return { valores, invalidos };
}

/** 422 padrão com os campos recusados. */
export function dadosInvalidos(campos) {
  return erro(422, 'DADOS_INVALIDOS', 'Confira os campos destacados.', campos);
}

// ------------------------------------------------------------ regras puras

export function cpfValido(cpf) {
  if (!/^\d{11}$/.test(cpf) || /^(\d)\1{10}$/.test(cpf)) return false;
  for (const t of [9, 10]) {
    let soma = 0;
    for (let i = 0; i < t; i++) soma += cpf[i] * (t + 1 - i);
    if (((soma * 10) % 11) % 10 !== Number(cpf[t])) return false;
  }
  return true;
}

export function cnpjValido(cnpj) {
  if (!/^\d{14}$/.test(cnpj) || /^(\d)\1{13}$/.test(cnpj)) return false;
  const dv = (base) => {
    const pesos = base.length === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const resto = pesos.reduce((s, p, i) => s + p * Number(base[i]), 0) % 11;
    return resto < 2 ? 0 : 11 - resto;
  };
  return dv(cnpj.slice(0, 12)) === Number(cnpj[12]) && dv(cnpj.slice(0, 13)) === Number(cnpj[13]);
}

/** DDDs em uso no Brasil (plano de numeração da Anatel). */
export const DDDS = new Set([
  11, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 24, 27, 28, 31, 32, 33, 34, 35, 37, 38,
  41, 42, 43, 44, 45, 46, 47, 48, 49, 51, 53, 54, 55, 61, 62, 63, 64, 65, 66, 67, 68, 69,
  71, 73, 74, 75, 77, 79, 81, 82, 83, 84, 85, 86, 87, 88, 89, 91, 92, 93, 94, 95, 96, 97, 98, 99,
]);

export const UFS = new Set([
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA',
  'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO',
]);

/**
 * RG (decisão Q31 do grilling): o número não tem formato nacional, então a
 * conferência é de forma. Maiúsculas, sem pontos, traços, barras e espaços;
 * um prefixo de UF (ex.: "MG12345678") é separado; sobram de 5 a 14
 * caracteres, só dígitos e um X final opcional, sem todos os dígitos iguais.
 * A CIN usa o CPF como número e passa por esta regra. Sem dígito verificador.
 * Devolve { numero, uf } ou null.
 */
export function lerRg(valor) {
  let rg = texto(valor).toUpperCase().replace(/[.\-/\s]/g, '');
  let uf = null;
  const prefixo = rg.slice(0, 2);
  if (/^[A-Z]{2}/.test(rg) && UFS.has(prefixo)) {
    uf = prefixo;
    rg = rg.slice(2);
  }
  if (!/^\d{4,13}[\dX]$/.test(rg)) return null;
  if (/^(\d)\1+X?$/.test(rg)) return null;
  return { numero: rg, uf };
}

/** Data AAAA-MM-DD que existe no calendário (31/02 não passa). */
export function dataReal(valor) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(valor ?? '')) return null;
  const d = new Date(`${valor}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === valor ? d : null;
}

const anosAtras = (hoje, anos) => new Date(Date.UTC(hoje.getUTCFullYear() - anos, hoje.getUTCMonth(), hoje.getUTCDate()));

// ------------------------------------------------------------------- tipos

const ok = (valor) => ({ valor });

/** Aceita vazio (devolve null); se veio algo, aplica o tipo. */
export const opcional = (tipo) => (v, dados) =>
  v === undefined || v === null || (typeof v === 'string' && v.trim() === '') ? ok(null) : tipo(v, dados);

export const T = {
  /** Texto livre, obrigatório, até `max` caracteres. */
  texto: (max) => (v) => {
    const t = texto(v);
    return t && t.length <= max ? ok(t) : null;
  },

  /** Nome de pessoa: ao menos duas palavras, só letras, espaço, apóstrofo e hífen. */
  nome: (max = 150) => (v) => {
    const t = texto(v).replace(/\s+/g, ' ');
    if (!t || t.length > max) return null;
    if (!/^[\p{L}' -]+$/u.test(t) || t.split(' ').filter((p) => /\p{L}/u.test(p)).length < 2) return null;
    return ok(t);
  },

  email: () => (v) => {
    const e = texto(v).toLowerCase();
    return e.length <= 150 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? ok(e) : null;
  },

  cpf: () => (v) => (cpfValido(digitos(v)) ? ok(digitos(v)) : null),

  cnpj: () => (v) => (cnpjValido(digitos(v)) ? ok(digitos(v)) : null),

  /** Celular com DDD válido e começando por 9 (11 dígitos). */
  celular: () => (v) => {
    const d = digitos(v);
    return /^\d{2}9\d{8}$/.test(d) && DDDS.has(Number(d.slice(0, 2))) ? ok(d) : null;
  },

  /** Telefone fixo com DDD válido e primeiro dígito de 2 a 5 (10 dígitos). */
  fixo: () => (v) => {
    const d = digitos(v);
    return /^\d{2}[2-5]\d{7}$/.test(d) && DDDS.has(Number(d.slice(0, 2))) ? ok(d) : null;
  },

  cep: () => (v) => (/^\d{8}$/.test(digitos(v)) ? ok(digitos(v)) : null),

  /** Código de 6 dígitos (confirmação de e-mail e nova senha). */
  codigo: () => (v) => {
    const c = String(v ?? '').trim();
    return /^\d{6}$/.test(c) ? ok(c) : null;
  },

  /** Senha: 8 ou mais, com letra e número. Não é limpa (espaços contam). */
  senha: () => (v) => (typeof v === 'string' && v.length >= 8 && /[a-zA-Z]/.test(v) && /\d/.test(v) ? ok(v) : null),

  /** Igual a outro campo do mesmo corpo (ex.: confirmar a senha). */
  igualA: (outro) => (v, dados) => (typeof v === 'string' && v === dados[outro] ? ok(v) : null),

  /** Inteiro positivo (ids). */
  id: () => (v) => (/^[1-9]\d*$/.test(String(v ?? '')) ? ok(Number(v)) : null),

  booleano: () => (v) => (typeof v === 'boolean' ? ok(v) : null),

  /** Só `true` vale (aceite de termos). */
  verdadeiro: () => (v) => (v === true ? ok(true) : null),

  /** Um dos valores da lista, exatamente. */
  lista: (valores) => (v) => {
    const t = texto(v);
    return valores.includes(t) ? ok(t) : null;
  },

  /** RG pela regra da Q31. Devolve o texto como veio (sem espaços nas pontas); a forma limpa sai de `lerRg`. */
  rg: () => (v) => (texto(v).length <= 20 && lerRg(v) ? ok(texto(v)) : null),

  /** Data real AAAA-MM-DD, passada ou futura (ex.: início da competição). */
  dia: () => (v) => (dataReal(v) ? ok(v) : null),

  /** Inteiro entre `min` e `max`. */
  inteiro: (min, max) => (v) => (Number.isInteger(v) && v >= min && v <= max ? ok(v) : null),

  /** Só dígitos, de 1 a `max` (agência, conta). Aceita com máscara. */
  digitos: (max) => (v) => {
    const d = String(v ?? '').replace(/[\s.-]/g, '');
    return /^\d+[0-9Xx]?$/.test(d) && d.length <= max ? ok(d.toUpperCase()) : null;
  },

  /**
   * Data real, não futura e de no máximo 120 anos atrás.
   * Opções: `minIdade` (anos completos na data de hoje).
   */
  data: ({ minIdade = 0, hoje = () => new Date() } = {}) => (v) => {
    const d = dataReal(v);
    if (!d) return null;
    const agora = hoje();
    if (d > agora || d < anosAtras(agora, 120)) return null;
    if (minIdade && d > anosAtras(agora, minIdade)) return null;
    return ok(v);
  },

  /**
   * Mês AAAA-MM. Opções: `minAnos` (o mês precisa ter começado há pelo menos
   * esse tempo, ex.: mora no município há 1 ano) e `depoisDe` (campo de data
   * que o mês não pode anteceder, ex.: o nascimento).
   */
  mes: ({ minAnos = 0, depoisDe = null, hoje = () => new Date() } = {}) => (v, dados) => {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(v ?? '')) return null;
    const inicio = new Date(`${v}-01T00:00:00Z`);
    const agora = hoje();
    if (inicio > agora || inicio > anosAtras(agora, minAnos)) return null;
    const antes = depoisDe && dataReal(dados[depoisDe]);
    if (antes && inicio < new Date(Date.UTC(antes.getUTCFullYear(), antes.getUTCMonth(), 1))) return null;
    return ok(v);
  },
};

/** Listas fechadas usadas nas telas. */
export const LISTAS = {
  estadoCivil: ['Solteira', 'Solteiro', 'Casada', 'Casado', 'União estável', 'Divorciada', 'Divorciado', 'Viúva', 'Viúvo'],
  // Órgãos que emitem RG (Q31); "Outro" cobre os raros que não estão aqui
  orgaoExpedidor: ['SSP', 'PC', 'DETRAN', 'IFP', 'IGP', 'IIRGD', 'SDS', 'SESP', 'SEJUSP', 'SJS', 'POLITEC', 'ITEP', 'DGPC', 'Outro'],
  uf: [...UFS],
};
