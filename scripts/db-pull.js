#!/usr/bin/env node
/**
 * Traz o schema ATUAL do Supabase para o repositório. Só lê o banco, exceto
 * com --baseline (que registra a migration inicial como já aplicada).
 *
 *   npm run db:pull                 escreve supabase/schema.sql (foto do banco)
 *   npm run db:pull -- --snippets   também baixa os scripts salvos no SQL Editor
 *                                   para supabase/snippets/ (histórico)
 *   npm run db:pull -- --baseline   cria a 1ª migration a partir do banco atual
 *                                   e a marca como aplicada. Só uma vez.
 *
 * Precisa de: SUPABASE_URL no .dev.vars e, no terminal,
 *   $env:SUPABASE_ACCESS_TOKEN = "sbp_..."
 */

import fs from "node:fs";
import path from "node:path";
import { conectarManagementApi, temFlag } from "./lib/contexto.js";
import { RAIZ } from "./lib/env.js";
import { introspectar, renderizar } from "./lib/schema-dump.js";
import { PASTA_MIGRATIONS, lerMigrationsLocais, checksum, versaoAgora, slug } from "./lib/migrations.js";
import { marcarComoAplicada } from "./lib/executar-migrations.js";

const ARQUIVO_SCHEMA = path.join(RAIZ, "supabase", "schema.sql");
const PASTA_SNIPPETS = path.join(RAIZ, "supabase", "snippets");

const rel = (p) => path.relative(process.cwd(), p);

async function baixarSnippets(api) {
  let lista;
  try {
    lista = await api.listarSnippets();
  } catch (erro) {
    if (erro.status !== 403) throw erro;
    console.warn("    Sem permissão para ler os snippets do SQL Editor (HTTP 403).");
    console.warn("     O seu papel na organização do Supabase não dá acesso a eles. Peça a um Owner/Admin");
    console.warn("     (ou ao autor dos scripts) para rodar: npm run db:pull -- --snippets");
    return;
  }
  if (!lista.length) {
    console.log("  Nenhum snippet visível para este token.");
    console.log("  Snippets privados só aparecem para quem os criou: peça ao autor rodar este comando,");
    console.log("  ou compartilhar os snippets com o projeto no SQL Editor.");
    return;
  }
  fs.mkdirSync(PASTA_SNIPPETS, { recursive: true });
  for (const resumo of lista) {
    const s = await api.lerSnippet(resumo.id);
    const sql = s?.content?.sql;
    if (typeof sql !== "string") continue;
    const criado = (s.inserted_at || "").replace(/\D/g, "").slice(0, 14) || "00000000000000";
    const nome = `${criado}_${slug(s.name || "sem_nome") || "sem_nome"}_${String(s.id).slice(0, 8)}.sql`;
    const cabecalho = [
      `-- Snippet do SQL Editor: ${s.name}`,
      `-- Autor:       ${s.owner?.username ?? "?"}`,
      `-- Criado em:   ${s.inserted_at ?? "?"}`,
      `-- Alterado em: ${s.updated_at ?? "?"}`,
      `-- Visibilidade: ${s.visibility ?? "?"}`,
      `-- Baixado por \`npm run db:pull -- --snippets\`. Histórico apenas: NÃO é migration.`,
      "",
      "",
    ].join("\n");
    fs.writeFileSync(path.join(PASTA_SNIPPETS, nome), cabecalho + sql.replace(/\r\n/g, "\n") + "\n", "utf8");
  }
  console.log(`  ✓ ${lista.length} snippet(s) em ${rel(PASTA_SNIPPETS)}/`);
}

async function criarBaseline(api, sql) {
  const existentes = lerMigrationsLocais();
  if (existentes.length) {
    console.error(`\n--baseline só pode ser usado com supabase/migrations/ vazia (há ${existentes.length} arquivo(s)).`);
    console.error("Para mudanças novas, use `npm run migrate:new -- nome`.");
    process.exit(1);
  }
  const version = versaoAgora();
  const name = "schema_inicial";
  const arquivo = `${version}_${name}.sql`;
  const conteudo =
    "-- Schema criado à mão no SQL Editor antes de o projeto usar migrations.\n" +
    "-- Gerado por `npm run db:pull -- --baseline` e marcado como já aplicado.\n\n" +
    sql;

  fs.mkdirSync(PASTA_MIGRATIONS, { recursive: true });
  fs.writeFileSync(path.join(PASTA_MIGRATIONS, arquivo), conteudo, "utf8");
  await marcarComoAplicada(api.query, { version, name, sql: conteudo, checksum: checksum(conteudo) });
  console.log(`  ✓ ${rel(path.join(PASTA_MIGRATIONS, arquivo))} criada e registrada como aplicada`);
}

async function main() {
  const api = conectarManagementApi();
  console.log(`Projeto: ${api.projectRef}\n`);

  process.stdout.write("  Lendo o schema do banco ... ");
  const sql = renderizar(await introspectar(api.query));
  console.log("✓");

  const cabecalho =
    "-- Foto do schema atual do banco. Gerado por `npm run db:pull` — NÃO editar.\n" +
    "-- Para mudar o banco, crie uma migration (npm run migrate:new -- nome).\n" +
    "-- Rodar o db:pull de novo e ver o `git diff` mostra mudanças feitas fora das migrations.\n\n";
  fs.mkdirSync(path.dirname(ARQUIVO_SCHEMA), { recursive: true });
  fs.writeFileSync(ARQUIVO_SCHEMA, cabecalho + sql, "utf8");
  console.log(`  ✓ ${rel(ARQUIVO_SCHEMA)}`);

  if (temFlag("--snippets")) await baixarSnippets(api);
  if (temFlag("--baseline")) await criarBaseline(api, sql);
}

main().catch((erro) => {
  console.error(`\nFalhou: ${erro.message}`);
  process.exit(1);
});
