/**
 * Reconstrói o schema do banco como SQL a partir do catálogo do Postgres.
 *
 * Serve para trazer para o repositório tudo o que foi criado à mão pelo SQL
 * Editor (tabelas, funções, triggers, políticas de RLS, views, grants...),
 * sem precisar da senha do banco nem de pg_dump/Docker: só consultas
 * normais, enviadas pela Management API.
 *
 * `introspectar(query)` só LÊ o catálogo. `renderizar(dump)` é puro e
 * transforma o resultado em SQL. Os dois são testados juntos em
 * tests/scripts/schema-dump.test.js (ida e volta num Postgres real).
 *
 * Não captura (fica de fora por não ser schema): dados das tabelas,
 * usuários do Auth, configurações do painel (Auth, SMTP, URLs), Edge
 * Functions, jobs do pg_cron e arquivos do Storage.
 */

/** Schemas que pertencem ao Postgres ou ao próprio Supabase. */
export const SCHEMAS_DO_SISTEMA = [
  "information_schema",
  "auth",
  "storage",
  "realtime",
  "_realtime",
  "extensions",
  "graphql",
  "graphql_public",
  "vault",
  "pgsodium",
  "pgsodium_masks",
  "net",
  "supabase_functions",
  "supabase_migrations",
  "cron",
  "pgbouncer",
  "_analytics",
  "pgtle",
];

const lit = (s) => `'${String(s).replace(/'/g, "''")}'`;

/** Objeto não pertence a uma extensão (ex.: funções do uuid-ossp). */
const naoDeExtensao = (oid) =>
  `not exists (select 1 from pg_depend d where d.objid = ${oid} and d.deptype = 'e')`;

/** Embrulha uma consulta para devolver uma única coluna JSON com todas as linhas. */
const comoJson = (sql) => `select coalesce(json_agg(x), '[]'::json) as linhas from (${sql}) x`;

function consultas(schemas) {
  const emSchemas = `any(array[${schemas.map(lit).join(", ")}]::text[])`;

  return {
    extensoes: `
      select e.extname as nome, quote_ident(e.extname) as qnome, quote_ident(n.nspname) as schema
      from pg_extension e join pg_namespace n on n.oid = e.extnamespace
      where e.extname <> 'plpgsql'
      order by e.extname`,

    enums: `
      select format('%I.%I', n.nspname, t.typname) as qnome,
             (select json_agg(quote_literal(e.enumlabel) order by e.enumsortorder)
                from pg_enum e where e.enumtypid = t.oid) as valores
      from pg_type t join pg_namespace n on n.oid = t.typnamespace
      where t.typtype = 'e' and n.nspname = ${emSchemas} and ${naoDeExtensao("t.oid")}
      order by 1`,

    dominios: `
      select format('%I.%I', n.nspname, t.typname) as qnome,
             format_type(t.typbasetype, t.typtypmod) as base,
             t.typnotnull as not_null, t.typdefault as padrao,
             (select json_agg(format('constraint %I %s', c.conname, pg_get_constraintdef(c.oid)) order by c.conname)
                from pg_constraint c where c.contypid = t.oid) as checks
      from pg_type t join pg_namespace n on n.oid = t.typnamespace
      where t.typtype = 'd' and n.nspname = ${emSchemas} and ${naoDeExtensao("t.oid")}
      order by 1`,

    sequencias: `
      select format('%I.%I', n.nspname, c.relname) as qnome,
             format_type(s.seqtypid, null) as tipo,
             s.seqstart::text as inicio, s.seqincrement::text as incremento,
             s.seqmin::text as minimo, s.seqmax::text as maximo,
             s.seqcache::text as cache, s.seqcycle as ciclo,
             (select format('%s.%I', d.refobjid::regclass, a.attname)
                from pg_depend d
                join pg_attribute a on a.attrelid = d.refobjid and a.attnum = d.refobjsubid
               where d.objid = c.oid and d.classid = 'pg_class'::regclass
                 and d.refclassid = 'pg_class'::regclass and d.deptype = 'a'
               limit 1) as dono
      from pg_sequence s
      join pg_class c on c.oid = s.seqrelid
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = ${emSchemas} and ${naoDeExtensao("c.oid")}
        and not exists (select 1 from pg_depend d where d.objid = c.oid and d.deptype = 'i')
      order by 1`,

    tabelas: `
      select format('%I.%I', n.nspname, c.relname) as qnome,
             c.relrowsecurity as rls, c.relforcerowsecurity as force_rls,
             quote_literal(obj_description(c.oid, 'pg_class')) as comentario,
             (select json_agg(json_build_object(
                       'nome', quote_ident(a.attname),
                       'tipo', format_type(a.atttypid, a.atttypmod),
                       'not_null', a.attnotnull,
                       'padrao', pg_get_expr(ad.adbin, ad.adrelid),
                       'padrao_usa_funcao', exists (
                          select 1 from pg_depend d
                          join pg_proc p on p.oid = d.refobjid
                          join pg_namespace pn on pn.oid = p.pronamespace
                          where d.classid = 'pg_attrdef'::regclass and d.objid = ad.oid
                            and d.refclassid = 'pg_proc'::regclass and pn.nspname = ${emSchemas}),
                       'identidade', a.attidentity,
                       'gerada', a.attgenerated,
                       'collation', case when a.attcollation <> 0 and a.attcollation <> t.typcollation
                                         then (select format('%I.%I', cn.nspname, co.collname)
                                                 from pg_collation co join pg_namespace cn on cn.oid = co.collnamespace
                                                where co.oid = a.attcollation) end,
                       'comentario', quote_literal(col_description(c.oid, a.attnum)))
                     order by a.attnum)
                from pg_attribute a
                join pg_type t on t.oid = a.atttypid
                left join pg_attrdef ad on ad.adrelid = a.attrelid and ad.adnum = a.attnum
               where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped) as colunas
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where c.relkind in ('r', 'p') and not c.relispartition
        and n.nspname = ${emSchemas} and ${naoDeExtensao("c.oid")}
      order by 1`,

    restricoes: `
      select format('%I.%I', n.nspname, c.relname) as tabela, quote_ident(con.conname) as nome,
             con.contype as tipo, pg_get_constraintdef(con.oid) as definicao
      from pg_constraint con
      join pg_class c on c.oid = con.conrelid
      join pg_namespace n on n.oid = c.relnamespace
      where con.contype in ('p', 'u', 'x', 'c', 'f') and con.conislocal
        and c.relkind in ('r', 'p') and n.nspname = ${emSchemas} and ${naoDeExtensao("c.oid")}
      order by case con.contype when 'p' then 0 when 'u' then 1 when 'x' then 2 when 'c' then 3 else 4 end, 1, 2`,

    indices: `
      select pg_get_indexdef(i.indexrelid) as definicao
      from pg_index i
      join pg_class ci on ci.oid = i.indexrelid
      join pg_class ct on ct.oid = i.indrelid
      join pg_namespace n on n.oid = ct.relnamespace
      where n.nspname = ${emSchemas} and ${naoDeExtensao("ct.oid")}
        and not exists (select 1 from pg_constraint con
                         where con.conindid = i.indexrelid and con.contype in ('p', 'u', 'x'))
      order by n.nspname, ct.relname, ci.relname`,

    funcoes: `
      select format('%I.%I(%s)', n.nspname, p.proname, pg_get_function_identity_arguments(p.oid)) as assinatura,
             case p.prokind when 'p' then 'procedure' else 'function' end as tipo,
             pg_get_functiondef(p.oid) as definicao,
             quote_literal(obj_description(p.oid, 'pg_proc')) as comentario,
             (select json_agg(distinct case when a.grantee = 0 then 'public' else pg_get_userbyid(a.grantee) end)
                from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
               where a.privilege_type = 'EXECUTE') as executam
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where p.prokind in ('f', 'p') and n.nspname = ${emSchemas} and ${naoDeExtensao("p.oid")}
      order by n.nspname, p.proname, pg_get_function_identity_arguments(p.oid)`,

    views: `
      select format('%I.%I', n.nspname, c.relname) as qnome, c.relkind as tipo,
             pg_get_viewdef(c.oid, true) as definicao,
             array_to_string(c.reloptions, ', ') as opcoes,
             quote_literal(obj_description(c.oid, 'pg_class')) as comentario
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where c.relkind in ('v', 'm') and n.nspname = ${emSchemas} and ${naoDeExtensao("c.oid")}
      order by c.oid`,

    // Inclui triggers em tabelas do Supabase (ex.: auth.users) que chamam
    // funções nossas — o clássico "criar perfil quando um usuário se cadastra".
    triggers: `
      select format('%I.%I', n.nspname, c.relname) as tabela, quote_ident(t.tgname) as nome,
             pg_get_triggerdef(t.oid, true) as definicao, t.tgenabled as habilitado
      from pg_trigger t
      join pg_class c on c.oid = t.tgrelid
      join pg_namespace n on n.oid = c.relnamespace
      join pg_proc p on p.oid = t.tgfoid
      join pg_namespace pn on pn.oid = p.pronamespace
      where not t.tgisinternal and ${naoDeExtensao("t.oid")}
        and (n.nspname = ${emSchemas} or pn.nspname = ${emSchemas})
      order by 1, 2`,

    // Políticas das nossas tabelas e também as do Storage (storage.objects).
    politicas: `
      select format('%I.%I', schemaname, tablename) as tabela, schemaname as schema,
             quote_ident(policyname) as nome, permissive as permissiva,
             (select string_agg(case when r = 'public' then 'public' else quote_ident(r) end, ', ')
                from unnest(roles) r) as papeis,
             cmd as comando, qual as usando, with_check as checagem
      from pg_policies
      where schemaname = ${emSchemas} or schemaname = 'storage'
      order by 1, 3`,

    // Privilégios de tabelas/views para os papéis da API do Supabase.
    grants: `
      select format('%I.%I', n.nspname, c.relname) as qnome,
             pg_get_userbyid(c.relowner) as dono,
             (select json_agg(json_build_object(
                       'papel', case when a.grantee = 0 then 'public' else pg_get_userbyid(a.grantee) end,
                       'privilegio', a.privilege_type))
                from aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) a) as acl
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where c.relkind in ('r', 'p', 'v', 'm') and n.nspname = ${emSchemas} and ${naoDeExtensao("c.oid")}
      order by 1`,

    // Privilégios por coluna (ex.: `grant update (nome, ...) on pessoa`): o
    // relacl da consulta acima não os mostra.
    grantsColunas: `
      select format('%I.%I', n.nspname, c.relname) as qnome, quote_ident(a.attname) as coluna,
             case when x.grantee = 0 then 'public' else pg_get_userbyid(x.grantee) end as papel,
             x.privilege_type as privilegio
      from pg_attribute a
      join pg_class c on c.oid = a.attrelid
      join pg_namespace n on n.oid = c.relnamespace
      cross join lateral aclexplode(a.attacl) x
      where a.attacl is not null and a.attnum > 0 and not a.attisdropped
        and c.relkind in ('r', 'p', 'v', 'm') and n.nspname = ${emSchemas} and ${naoDeExtensao("c.oid")}
      order by 1, 3, 4, a.attnum`,

    // Quem usa cada schema nosso (ex.: usage em private para authenticated).
    grantsSchemas: `
      select quote_ident(n.nspname) as qnome, pg_get_userbyid(n.nspowner) as dono,
             (select json_agg(json_build_object(
                       'papel', case when x.grantee = 0 then 'public' else pg_get_userbyid(x.grantee) end,
                       'privilegio', x.privilege_type))
                from aclexplode(coalesce(n.nspacl, acldefault('n', n.nspowner))) x) as acl
      from pg_namespace n
      where n.nspname = ${emSchemas}
      order by 1`,

    // O que os objetos NOVOS recebem (alter default privileges): é isso que
    // decide se uma tabela ou função nova nasce aberta para a API.
    privilegiosPadrao: `
      select pg_get_userbyid(d.defaclrole) as dono, quote_ident(n.nspname) as schema,
             d.defaclobjtype as tipo,
             (select json_agg(json_build_object(
                       'papel', case when x.grantee = 0 then 'public' else pg_get_userbyid(x.grantee) end,
                       'privilegio', x.privilege_type))
                from aclexplode(d.defaclacl) x) as acl
      from pg_default_acl d
      left join pg_namespace n on n.oid = d.defaclnamespace
      where d.defaclnamespace = 0 or n.nspname = ${emSchemas}
      order by 1, 2 nulls first, 3`,

    realtime: `
      select format('%I.%I', schemaname, tablename) as tabela
      from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = ${emSchemas}
      order by 1`,

    // Triggers de banco (ex.: o rls_auto_enable, que liga RLS em toda tabela nova).
    eventTriggers: `
      select quote_ident(e.evtname) as nome, e.evtevent as evento, e.evtenabled as habilitado,
             format('%I.%I', pn.nspname, p.proname) as funcao,
             (select string_agg(quote_literal(t), ', ') from unnest(e.evttags) t) as tags
      from pg_event_trigger e
      join pg_proc p on p.oid = e.evtfoid
      join pg_namespace pn on pn.oid = p.pronamespace
      where pn.nspname = ${emSchemas} and ${naoDeExtensao("e.oid")}
      order by 1`,
  };
}

const SQL_SCHEMAS = `
  select n.nspname as nome
  from pg_namespace n
  where n.nspname not like 'pg\\_%'
    and n.nspname <> all(array[${SCHEMAS_DO_SISTEMA.map(lit).join(", ")}]::text[])
    and not exists (select 1 from pg_depend d where d.objid = n.oid and d.deptype = 'e')
  order by n.nspname`;

const SQL_BUCKETS = `
  select quote_literal(id) as id, quote_literal(name) as nome, public as publico,
         coalesce(file_size_limit::text, 'null') as limite,
         coalesce(quote_literal(allowed_mime_types::text) || '::text[]', 'null') as tipos
  from storage.buckets order by id`;

/**
 * Lê o catálogo do banco. `query(sql)` deve devolver as linhas do resultado.
 */
export async function introspectar(query) {
  const umaColunaJson = async (sql) => {
    const linhas = await query(comoJson(sql));
    const valor = linhas[0]?.linhas ?? [];
    return typeof valor === "string" ? JSON.parse(valor) : valor;
  };

  const schemas = (await umaColunaJson(SQL_SCHEMAS)).map((s) => s.nome);
  const dump = { schemas };
  for (const [nome, sql] of Object.entries(consultas(schemas))) {
    dump[nome] = await umaColunaJson(sql);
  }

  const [{ existe } = {}] = await umaColunaJson(
    `select to_regclass('storage.buckets') is not null as existe`
  );
  dump.buckets = existe ? await umaColunaJson(SQL_BUCKETS) : [];
  return dump;
}

/* ------------------------------------------------------------------ */

const PAPEIS_DA_API = ["anon", "authenticated", "service_role"];

/** defaclobjtype do pg_default_acl -> nome usado no alter default privileges. */
const OBJETOS_PADRAO = { r: "tables", S: "sequences", f: "functions", T: "types", n: "schemas" };

/**
 * Junta a ACL (sem o dono) em grupos de papéis com os mesmos privilégios:
 * [{ privilegios: "insert, select", papeis: "anon, authenticated" }].
 */
function privilegiosPorPapel(acl, dono) {
  const porPapel = new Map();
  for (const a of acl || []) {
    if (a.papel === dono) continue;
    if (!porPapel.has(a.papel)) porPapel.set(a.papel, new Set());
    porPapel.get(a.papel).add(a.privilegio.toLowerCase());
  }
  const grupos = new Map();
  for (const [papel, privilegios] of porPapel) {
    const chave = [...privilegios].sort().join(", ");
    if (!grupos.has(chave)) grupos.set(chave, []);
    grupos.get(chave).push(papel);
  }
  return [...grupos].map(([privilegios, papeis]) => ({ privilegios, papeis: papeis.join(", ") }));
}

function secao(titulo, linhas) {
  if (!linhas.length) return "";
  return `-- ${"=".repeat(66)}\n-- ${titulo}\n-- ${"=".repeat(66)}\n\n${linhas.join("\n")}\n\n`;
}

const fim = (sql) => sql.trim().replace(/;\s*$/, "") + ";";

function colunaSql(col) {
  let s = `  ${col.nome} ${col.tipo}`;
  if (col.collation) s += ` collate ${col.collation}`;
  if (col.gerada === "s") s += ` generated always as (${col.padrao}) stored`;
  else if (col.identidade === "a") s += " generated always as identity";
  else if (col.identidade === "d") s += " generated by default as identity";
  else if (col.padrao != null && !col.padrao_usa_funcao) s += ` default ${col.padrao}`;
  if (col.not_null) s += " not null";
  return s;
}

/** Transforma o resultado de `introspectar` em um arquivo SQL. */
export function renderizar(dump) {
  const out = [];

  out.push(
    secao("Extensões", dump.extensoes.map((e) => `create extension if not exists ${e.qnome} with schema ${e.schema};`))
  );

  out.push(
    secao(
      "Schemas",
      dump.schemas.filter((s) => s !== "public").map((s) => `create schema if not exists "${s.replace(/"/g, '""')}";`)
    )
  );

  out.push(
    secao("Tipos", [
      ...dump.enums.map((t) => `create type ${t.qnome} as enum (${(t.valores || []).join(", ")});`),
      ...dump.dominios.map((d) => {
        let s = `create domain ${d.qnome} as ${d.base}`;
        if (d.padrao) s += ` default ${d.padrao}`;
        if (d.not_null) s += " not null";
        for (const c of d.checks || []) s += ` ${c}`;
        return s + ";";
      }),
    ])
  );

  out.push(
    secao(
      "Sequências",
      dump.sequencias.map(
        (s) =>
          `create sequence if not exists ${s.qnome} as ${s.tipo} increment by ${s.incremento} ` +
          `minvalue ${s.minimo} maxvalue ${s.maximo} start with ${s.inicio} cache ${s.cache}${s.ciclo ? " cycle" : ""};`
      )
    )
  );

  out.push(
    secao(
      "Tabelas",
      dump.tabelas.map((t) => `create table ${t.qnome} (\n${(t.colunas || []).map(colunaSql).join(",\n")}\n);\n`)
    )
  );

  // Funções vêm depois das tabelas (podem retornar `setof tabela`) e antes de
  // constraints/defaults/triggers/políticas (que podem chamá-las).
  out.push(
    secao(
      "Funções",
      dump.funcoes.length
        ? ["set check_function_bodies = false;\n", ...dump.funcoes.map((f) => fim(f.definicao) + "\n")]
        : []
    )
  );

  const defaultsAdiados = dump.tabelas.flatMap((t) =>
    (t.colunas || [])
      .filter((c) => c.padrao != null && c.padrao_usa_funcao && !c.gerada && !c.identidade)
      .map((c) => `alter table ${t.qnome} alter column ${c.nome} set default ${c.padrao};`)
  );
  out.push(secao("Valores padrão que chamam funções", defaultsAdiados));

  out.push(
    secao(
      "Constraints",
      dump.restricoes.map((r) => `alter table only ${r.tabela} add constraint ${r.nome} ${r.definicao};`)
    )
  );

  out.push(secao("Índices", dump.indices.map((i) => fim(i.definicao))));

  out.push(
    secao(
      "Sequências: dono",
      dump.sequencias.filter((s) => s.dono).map((s) => `alter sequence ${s.qnome} owned by ${s.dono};`)
    )
  );

  out.push(
    secao(
      "Views",
      dump.views.map((v) => {
        const opcoes = v.opcoes ? ` with (${v.opcoes})` : "";
        const corpo = v.definicao.trim().replace(/;\s*$/, "");
        return v.tipo === "m"
          ? `create materialized view ${v.qnome}${opcoes} as\n${corpo};\n`
          : `create or replace view ${v.qnome}${opcoes} as\n${corpo};\n`;
      })
    )
  );

  out.push(
    secao(
      "Triggers",
      dump.triggers.flatMap((t) => {
        const linhas = [fim(t.definicao)];
        if (t.habilitado === "D") linhas.push(`alter table ${t.tabela} disable trigger ${t.nome};`);
        return linhas;
      })
    )
  );

  out.push(
    secao(
      "Event triggers",
      (dump.eventTriggers || []).flatMap((e) => {
        const quando = e.tags ? `\n  when tag in (${e.tags})` : "";
        const linhas = [
          `drop event trigger if exists ${e.nome};`,
          `create event trigger ${e.nome} on ${e.evento}${quando}\n  execute function ${e.funcao}();`,
        ];
        if (e.habilitado === "D") linhas.push(`alter event trigger ${e.nome} disable;`);
        return linhas;
      })
    )
  );

  out.push(
    secao(
      "Row Level Security",
      dump.tabelas.flatMap((t) => [
        ...(t.rls ? [`alter table ${t.qnome} enable row level security;`] : []),
        ...(t.force_rls ? [`alter table ${t.qnome} force row level security;`] : []),
      ])
    )
  );

  out.push(
    secao(
      "Políticas",
      dump.politicas.map((p) => {
        // Políticas do Storage ficam em tabela do Supabase: recriar sem erro.
        const antes = p.schema === "storage" ? `drop policy if exists ${p.nome} on ${p.tabela};\n` : "";
        let s = `${antes}create policy ${p.nome} on ${p.tabela}\n  as ${p.permissiva.toLowerCase()}\n  for ${p.comando.toLowerCase()}\n  to ${p.papeis}`;
        if (p.usando) s += `\n  using (${p.usando})`;
        if (p.checagem) s += `\n  with check (${p.checagem})`;
        return s + ";\n";
      })
    )
  );

  // Grants: só o que DIFERE do padrão do Supabase (que dá tudo para
  // anon/authenticated/service_role em tabelas e funções do public).
  // Tabelas com a mesma situação são agrupadas num comando só.
  const revogar = new Map(); // papel -> [tabelas]
  const conceder = new Map(); // "papel|privilegios" -> { papel, privilegios, tabelas }
  for (const g of dump.grants) {
    const privilegiosDe = (papel) =>
      new Set((g.acl || []).filter((a) => a.papel === papel).map((a) => a.privilegio));
    const doDono = privilegiosDe(g.dono);
    for (const papel of PAPEIS_DA_API) {
      const tem = privilegiosDe(papel);
      if (tem.size === doDono.size && [...tem].every((p) => doDono.has(p))) continue;
      if (!revogar.has(papel)) revogar.set(papel, []);
      revogar.get(papel).push(g.qnome);
      if (!tem.size) continue;
      const privilegios = [...tem].sort().join(", ").toLowerCase();
      const chave = `${papel}|${privilegios}`;
      if (!conceder.has(chave)) conceder.set(chave, { papel, privilegios, tabelas: [] });
      conceder.get(chave).tabelas.push(g.qnome);
    }
  }
  const comando = (inicio, tabelas, fim) =>
    tabelas.length === 1
      ? `${inicio} ${tabelas[0]} ${fim};`
      : `${inicio}\n  ${tabelas.join(",\n  ")}\n${fim};`;
  const grants = [
    ...[...revogar].map(([papel, tabelas]) => comando("revoke all on table", tabelas, `from ${papel}`)),
    ...[...conceder.values()].map((c) => comando(`grant ${c.privilegios} on table`, c.tabelas, `to ${c.papel}`)),
  ];
  // Por coluna: uma linha por tabela, papel e privilégio, com as colunas juntas.
  const porColuna = new Map();
  for (const g of dump.grantsColunas || []) {
    const chave = `${g.qnome}|${g.papel}|${g.privilegio}`;
    if (!porColuna.has(chave)) porColuna.set(chave, { ...g, colunas: [] });
    porColuna.get(chave).colunas.push(g.coluna);
  }
  for (const c of porColuna.values()) {
    grants.push(`grant ${c.privilegio.toLowerCase()} (${c.colunas.join(", ")}) on table ${c.qnome} to ${c.papel};`);
  }
  for (const f of dump.funcoes) {
    const executam = new Set(f.executam || []);
    const sem = ["public", ...PAPEIS_DA_API].filter((papel) => !executam.has(papel));
    if (sem.length) grants.push(`revoke execute on ${f.tipo} ${f.assinatura} from ${sem.join(", ")};`);
  }
  out.push(secao("Permissões (diferenças em relação ao padrão do Supabase)", grants));

  // Schemas e objetos novos. No privilégio padrão sem schema, a lista do banco
  // SUBSTITUI o padrão do Postgres (ex.: execute de funções para PUBLIC), por
  // isso ele começa revogando de public.
  const padrao = [];
  for (const s of dump.grantsSchemas || []) {
    for (const { privilegios, papeis } of privilegiosPorPapel(s.acl, s.dono)) {
      padrao.push(`grant ${privilegios} on schema ${s.qnome} to ${papeis};`);
    }
  }
  for (const d of dump.privilegiosPadrao || []) {
    const objeto = OBJETOS_PADRAO[d.tipo] ?? d.tipo;
    const alvo = `alter default privileges for role ${d.dono}${d.schema ? ` in schema ${d.schema}` : ""}`;
    if (!d.schema) padrao.push(`${alvo} revoke all on ${objeto} from public;`);
    for (const { privilegios, papeis } of privilegiosPorPapel(d.acl, d.dono)) {
      padrao.push(`${alvo} grant ${privilegios} on ${objeto} to ${papeis};`);
    }
  }
  out.push(secao("Schemas e objetos novos (privilégios padrão)", padrao));

  out.push(
    secao(
      "Realtime",
      dump.realtime.map((r) => `alter publication supabase_realtime add table ${r.tabela};`)
    )
  );

  out.push(
    secao(
      "Storage: buckets",
      dump.buckets.map(
        (b) =>
          `insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)\n` +
          `values (${b.id}, ${b.nome}, ${b.publico}, ${b.limite}, ${b.tipos})\non conflict (id) do nothing;`
      )
    )
  );

  out.push(
    secao("Comentários", [
      ...dump.tabelas.flatMap((t) => [
        ...(t.comentario ? [`comment on table ${t.qnome} is ${t.comentario};`] : []),
        ...(t.colunas || [])
          .filter((c) => c.comentario)
          .map((c) => `comment on column ${t.qnome}.${c.nome} is ${c.comentario};`),
      ]),
      ...dump.views.filter((v) => v.comentario).map((v) =>
        `comment on ${v.tipo === "m" ? "materialized view" : "view"} ${v.qnome} is ${v.comentario};`
      ),
      ...dump.funcoes.filter((f) => f.comentario).map((f) => `comment on ${f.tipo} ${f.assinatura} is ${f.comentario};`),
    ])
  );

  return out.join("").trimEnd() + "\n";
}
