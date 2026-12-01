#!/usr/bin/env node
/**
 *   npm run migrate              mostra o plano, pede confirmação e aplica
 *   npm run migrate -- --yes     aplica sem perguntar (CI)
 *   npm run migrate:status       só mostra o que está aplicado/pendente
 * Precisa de: SUPABASE_URL no .dev.vars e, no terminal,
 *   $env:SUPABASE_ACCESS_TOKEN = "sbp_..."
 */

import readline from "node:readline/promises";
import { conectarManagementApi, temFlag } from "./lib/contexto.js";
import { lerMigrationsLocais, lintMigrations } from "./lib/migrations.js";
import { situacao, aplicarPendentes } from "./lib/executar-migrations.js";

const SO_STATUS = temFlag("--status");
const SEM_PERGUNTAR = temFlag("--yes");

async function confirmar(pergunta) {
  if (!process.stdin.isTTY) return false;
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const resposta = await rl.question(pergunta);
  rl.close();
  return /^s(im)?$|^y(es)?$/i.test(resposta.trim());
}

async function main() {
  const api = conectarManagementApi();
  console.log(`Projeto: ${api.projectRef}\n`);

  const locais = lerMigrationsLocais();
  const problemas = lintMigrations(locais);
  if (problemas.length) {
    console.error("Corrija as migrations antes (npm run lint:migrations):");
    for (const p of problemas) console.error(`  ✗ ${p}`);
    process.exit(1);
  }

  const plano = await situacao(api.query, locais);

  for (const m of plano.soNoBanco) {
    console.warn(`⚠  ${m.version}_${m.name} está aplicada no banco mas não existe neste branch (faça git pull).`);
  }
  for (const m of plano.alteradas) {
    console.warn(`⚠  ${m.arquivo} foi EDITADA depois de aplicada. A edição não vai rodar: crie uma migration nova.`);
  }
  for (const m of plano.foraDeOrdem) {
    console.warn(`⚠  ${m.arquivo} é mais antiga que a última aplicada (branch antiga?). Será aplicada mesmo assim.`);
  }

  const aplicadasNoBanco = locais.length - plano.pendentes.length;
  console.log(`Aplicadas: ${aplicadasNoBanco}   Pendentes: ${plano.pendentes.length}`);
  for (const m of plano.pendentes) console.log(`  • ${m.arquivo}`);

  if (SO_STATUS) return;
  if (!plano.pendentes.length) {
    console.log("\nNada a fazer: o banco já está em dia.");
    return;
  }

  if (!SEM_PERGUNTAR) {
    const ok = await confirmar(`\nAplicar ${plano.pendentes.length} migration(s) em ${api.projectRef}? [s/N] `);
    if (!ok) {
      console.log("Cancelado. (Fora de um terminal interativo, use --yes.)");
      process.exit(1);
    }
  }

  console.log();
  try {
    await aplicarPendentes(api.query, plano.pendentes, {
      aoIniciar: (m) => process.stdout.write(`  Aplicando ${m.arquivo} ... `),
      aoConcluir: () => console.log("✓"),
    });
  } catch (erro) {
    console.log("✗");
    console.error(`\n${erro.migration.arquivo} falhou e foi desfeita por inteiro (nada dela ficou no banco):`);
    console.error(`  ${erro.message}`);
    if (erro.aplicadasAntes?.length) {
      console.error(`As ${erro.aplicadasAntes.length} anteriores continuam aplicadas.`);
    }
    process.exit(1);
  }

  await api.recarregarSchemaPostgrest();
  console.log(`\n✓ ${plano.pendentes.length} migration(s) aplicada(s).`);
  console.log("  Se mudou tabelas/funções, rode `npm run gen:types` e `npm run db:pull` e commite o resultado.");
}

main().catch((erro) => {
  console.error(`\nFalhou: ${erro.message}`);
  process.exit(1);
});
