/**
 * Lógica das migrations, separada da rede para poder ser testada.
 *
 * Formato do arquivo: supabase/migrations/<AAAAMMDDHHMMSS>_<nome>.sql
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { RAIZ } from "./env.js";

export const PASTA_MIGRATIONS = path.join(RAIZ, "supabase", "migrations");

const PADRAO_ARQUIVO = /^(\d{14})_([a-z0-9][a-z0-9_]*)\.sql$/;

export const SQL_CRIAR_TABELA_CONTROLE = `
create schema if not exists supabase_migrations;
create table if not exists supabase_migrations.schema_migrations (
  version text not null primary key
);
alter table supabase_migrations.schema_migrations add column if not exists statements text[];
alter table supabase_migrations.schema_migrations add column if not exists name text;
`;

export const SQL_LISTAR_APLICADAS = `
select version, name, md5(coalesce(array_to_string(statements, ''), '')) as checksum
from supabase_migrations.schema_migrations
order by version
`;

/** Remove BOM e converte CRLF -> LF, para o checksum ser o mesmo no Windows e no Linux. */
export function normalizarSql(sql) {
  return sql.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
}

export function checksum(sql) {
  return crypto.createHash("md5").update(normalizarSql(sql), "utf8").digest("hex");
}

export function interpretarNomeArquivo(arquivo) {
  const m = PADRAO_ARQUIVO.exec(arquivo);
  return m ? { version: m[1], name: m[2] } : null;
}

/** Lê os .sql da pasta de migrations, em ordem de versão. */
export function lerMigrationsLocais(pasta = PASTA_MIGRATIONS) {
  if (!fs.existsSync(pasta)) return [];
  return fs
    .readdirSync(pasta)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map((arquivo) => {
      const sql = normalizarSql(fs.readFileSync(path.join(pasta, arquivo), "utf8"));
      const info = interpretarNomeArquivo(arquivo);
      return { arquivo, version: info?.version ?? null, name: info?.name ?? null, sql, checksum: checksum(sql) };
    });
}


export function planejar(locais, aplicadas) {
  const porVersao = new Map(aplicadas.map((a) => [a.version, a]));
  const versoesLocais = new Set(locais.map((l) => l.version));
  const ultimaAplicada = aplicadas.reduce((max, a) => (a.version > max ? a.version : max), "");

  const pendentes = locais.filter((l) => !porVersao.has(l.version));
  return {
    pendentes,
    foraDeOrdem: pendentes.filter((l) => l.version < ultimaAplicada),
    alteradas: locais.filter((l) => {
      const a = porVersao.get(l.version);
      return a && a.checksum && a.checksum !== l.checksum;
    }),
    soNoBanco: aplicadas.filter((a) => !versoesLocais.has(a.version)),
  };
}


function delimitador(texto) {
  let tag = "migration";
  while (texto.includes(`$${tag}$`)) tag += "_";
  return `$${tag}$`;
}


export function literal(texto) {
  const d = delimitador(texto);
  return `${d}${texto}${d}`;
}

export function sqlRegistrar(m) {
  return (
    `insert into supabase_migrations.schema_migrations (version, name, statements) ` +
    `values (${literal(m.version)}, ${literal(m.name)}, array[${literal(m.sql)}]);`
  );
}


export function sqlAplicar(m) {
  return `${m.sql}\n;\n${sqlRegistrar(m)}\n`;
}

export function slug(texto) {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}


export function versaoAgora(data = new Date()) {
  return data.toISOString().replace(/\D/g, "").slice(0, 14);
}


/**
 * As regras de segurança valem para as migrations DEPOIS desta versão. As
 * anteriores já estão aplicadas e não podem ser editadas (duas têm
 * `using (true)` sem o marcador).
 */
export const INICIO_REGRAS_DE_SEGURANCA = "20261125212538";

const MARCADOR_USING_TRUE = "lint:permitir-using-true";

/** Regras de docs/auditoria-seguranca-banco.md (F16) e da comparação com o UCU. */
function regrasDeSeguranca(m, erro) {
  if (m.version <= INICIO_REGRAS_DE_SEGURANCA) return;
  const sql = m.sql
    .replace(/--[^\n]*/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/'(?:[^']|'')*'/g, "''"); // o conteúdo de strings não conta

  // tabela nova em public sem RLS fica aberta para a API
  for (const [, tabela] of sql.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?(?!if\b)(?:public\.)?(\w+)\b(?!\.)/gi)) {
    const ligaRls = new RegExp(`alter\\s+table\\s+(?:if\\s+exists\\s+)?(?:only\\s+)?(?:public\\.)?${tabela}\\s+enable\\s+row\\s+level\\s+security`, "i");
    if (!ligaRls.test(sql)) erro(`tabela ${tabela} criada sem "enable row level security"`);
  }

  // TRUNCATE ignora a RLS; ALL inclui TRUNCATE, TRIGGER, REFERENCES e MAINTAIN
  for (const [, privilegios, beneficiarios] of sql.matchAll(/\bgrant\s+([^;]*?)\s+on\b[^;]*?\bto\b([^;]*)/gi)) {
    if (/\b(all|truncate|trigger|references|maintain)\b/i.test(privilegios) && /\b(anon|authenticated|public)\b/i.test(beneficiarios)) {
      erro("GRANT de ALL/TRUNCATE/TRIGGER/REFERENCES/MAINTAIN para anon/authenticated/public");
    }
  }

  if (/\b(using|with\s+check)\s*\(\s*true\s*\)/i.test(sql) && !m.sql.includes(MARCADOR_USING_TRUE)) {
    erro(`política com "using (true)"/"with check (true)": só vale para tabela de domínio (marque com -- ${MARCADOR_USING_TRUE})`);
  }

  if (/\b(senha|password|passwd)\w*\s+(text|varchar|character|char|bytea)\b/i.test(sql)) {
    erro("coluna de senha: senha de usuário fica só no Supabase Auth (auth.users)");
  }

  // security definer roda com os privilégios do dono: sem search_path fixo
  // (e sem public nele), um objeto com o mesmo nome pode ser chamado no lugar
  for (const [funcao, tag] of sql.matchAll(/create\s+(?:or\s+replace\s+)?function\b[\s\S]*?(\$\w*\$)[\s\S]*?\1[^;]*;/gi)) {
    const inicio = funcao.indexOf(tag);
    const fim = funcao.lastIndexOf(tag);
    const atributos = funcao.slice(0, inicio) + funcao.slice(fim + tag.length);
    if (!/\bsecurity\s+definer\b/i.test(atributos)) continue;
    const nome = /function\s+([\w."]+)/i.exec(atributos)?.[1] ?? "?";
    const caminho = /\bset\s+search_path\s*(?:=|to)\s*([^\n]*)/i.exec(atributos)?.[1];
    if (caminho === undefined) erro(`função ${nome} é security definer sem "set search_path = ''"`);
    else if (/\bpublic\b/i.test(caminho)) erro(`função ${nome} é security definer com public no search_path (use "set search_path = ''")`);
  }
}

export function lintMigrations(migrations) {
  const problemas = [];
  const vistas = new Map();

  for (const m of migrations) {
    const erro = (msg) => problemas.push(`${m.arquivo}: ${msg}`);

    if (!m.version) {
      erro("nome fora do padrão AAAAMMDDHHMMSS_nome_em_snake_case.sql (use `npm run migrate:new -- nome`)");
      continue;
    }
    if (vistas.has(m.version)) erro(`mesma versão de ${vistas.get(m.version)}`);
    vistas.set(m.version, m.arquivo);

    const semComentarios = m.sql.replace(/--[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "");
    if (!semComentarios.trim()) erro("arquivo vazio");
    if (/^\s*(begin|commit|rollback|start\s+transaction)\s*;/im.test(semComentarios)) {
      erro("não use BEGIN/COMMIT: o `npm run migrate` já aplica cada arquivo numa transação");
    }
    if (/\bconcurrently\b/i.test(semComentarios)) {
      erro("CONCURRENTLY não roda dentro de transação; crie o índice sem CONCURRENTLY");
    }
    regrasDeSeguranca(m, erro);
  }
  return problemas;
}
