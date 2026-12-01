import {
  SQL_CRIAR_TABELA_CONTROLE,
  SQL_LISTAR_APLICADAS,
  planejar,
  sqlAplicar,
  sqlRegistrar,
} from "./migrations.js";

export async function lerAplicadas(query) {
  await query(SQL_CRIAR_TABELA_CONTROLE);
  return query(SQL_LISTAR_APLICADAS);
}

export async function situacao(query, locais) {
  return planejar(locais, await lerAplicadas(query));
}

/**
 * Aplica as migrations pendentes, uma por vez, em ordem.
 * Para na primeira que falhar (ela é desfeita por inteiro, sem registro).
 */
export async function aplicarPendentes(query, pendentes, { aoIniciar = () => {}, aoConcluir = () => {} } = {}) {
  await query(SQL_CRIAR_TABELA_CONTROLE);
  const aplicadas = [];
  for (const m of pendentes) {
    aoIniciar(m);
    try {
      await query(sqlAplicar(m));
    } catch (erro) {
      erro.migration = m;
      erro.aplicadasAntes = aplicadas;
      throw erro;
    }
    aplicadas.push(m);
    aoConcluir(m);
  }
  return aplicadas;
}

/** Registra uma migration como aplicada SEM rodá-la (usado no baseline). */
export async function marcarComoAplicada(query, m) {
  await query(SQL_CRIAR_TABELA_CONTROLE);
  await query(sqlRegistrar(m));
}
