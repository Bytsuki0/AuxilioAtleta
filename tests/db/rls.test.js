/**
 * Testa as regras do banco (RLS, grants, triggers e RPC) sem tocar no Supabase.
 *
 * Sobe um Postgres em memória (PGlite), imita o mínimo do Supabase (papéis,
 * auth.uid()/auth.jwt(), auth.users e Storage), aplica TODAS as migrations e
 * roda supabase/tests/rls_usuario_dependente.sql, o mesmo script do SQL Editor.
 *
 * Cada regra também é quebrada de propósito (controle negativo): o script
 * TEM de falhar. Um teste que nunca falhou não prova nada.
 *
 * Limites: o PGlite não é o Supabase. Storage, Auth e o papel postgres reais
 * não estão aqui; por isso o script continua sendo rodado no SQL Editor depois
 * de cada migration.
 */

import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { RAIZ } from "../../scripts/lib/env.js";
import { lerMigrationsLocais, PASTA_MIGRATIONS } from "../../scripts/lib/migrations.js";
import { introspectar, renderizar } from "../../scripts/lib/schema-dump.js";

const TESTE_SQL = path.join(RAIZ, "supabase", "tests", "rls_usuario_dependente.sql");
const USUARIO = "20261125212538_usuario_e_responsavel_do_dependente.sql";
const REGRAS = "20261126001142_seguranca_regras_do_banco.sql";
const ATLETA_UNICO = "20261130041139_atleta_unico_por_pessoa.sql";
const ALINHAMENTO = "20261201003350_alinhamento_mvp.sql";

// O que o Supabase já traz e as migrations pressupõem.
const SUPABASE_FALSO = `
create role anon nologin noinherit;
create role authenticated nologin noinherit;
create role service_role nologin noinherit bypassrls;
create role supabase_auth_admin nologin noinherit;

create schema auth;
create schema extensions;
create schema storage;
grant usage on schema public, auth, storage, extensions to anon, authenticated, service_role;

create table auth.users (
  id uuid primary key,
  email varchar(255),
  is_anonymous boolean not null default false,
  created_at timestamptz default now()
);

create function auth.uid() returns uuid language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
  )::uuid
$$;
create function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')
  )::jsonb
$$;

create table storage.buckets (
  id text primary key, name text not null, public boolean default false,
  file_size_limit bigint, allowed_mime_types text[]
);
create table storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text references storage.buckets (id),
  name text,
  owner uuid,
  unique (bucket_id, name)
);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language plpgsql immutable as $$
declare _parts text[];
begin
  select string_to_array(name, '/') into _parts;
  return _parts[1:array_length(_parts, 1) - 1];
end $$;
grant all on storage.objects, storage.buckets to anon, authenticated, service_role;

-- o que o Supabase concede por padrão aos objetos novos criados pelo postgres em public
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
`;

const ler = (arquivo) => fs.readFileSync(arquivo, "utf8").replace(/^﻿/, "").replace(/\r\n/g, "\n");
// o PGlite não traz as extensões do Supabase (pgcrypto, uuid-ossp, vault...)
const semExtensoes = (sql) => sql.replace(/^\s*create extension[^\n]*$/gim, "-- (extensão ignorada no PGlite)");

/** Trecho exato de uma migration, para quebrar e restaurar uma regra sem reescrevê-la à mão. */
function trecho(arquivo, regex) {
  const encontrado = ler(path.join(PASTA_MIGRATIONS, arquivo)).match(regex);
  assert.ok(encontrado, `trecho ${regex} não encontrado em ${arquivo}`);
  return encontrado[0];
}

async function rodarTeste(db) {
  try {
    const resultados = await db.exec(ler(TESTE_SQL));
    const linha = resultados.flatMap((r) => r.rows).find((r) => r.resultado);
    return { passou: linha?.resultado === "todos os testes passaram" };
  } catch (e) {
    await db.exec("rollback").catch(() => {});
    return { passou: false, erro: e.message };
  }
}

describe("regras do banco (PGlite)", () => {
  let db;

  before(async () => {
    db = new PGlite();
    await db.exec(SUPABASE_FALSO);

    const migrations = lerMigrationsLocais();
    const iUsuario = migrations.findIndex((m) => m.arquivo === USUARIO);
    assert.ok(iUsuario >= 0, `${USUARIO} não encontrada`);

    // Uma pessoa já cadastrada antes da separação usuario/pessoa: a cadeia de
    // migrations precisa funcionar com dados, não só num banco vazio.
    for (const m of migrations.slice(0, iUsuario)) await db.exec(semExtensoes(m.sql));
    await db.exec(`
      insert into auth.users (id, email) values ('22222222-2222-2222-2222-222222222222', 'existente@exemplo.com');
      insert into public.pessoa (id_pessoa, nome, email, cpf, data_nascimento)
      values ('22222222-2222-2222-2222-222222222222', 'Existente', 'existente@exemplo.com', '00000002054', '1990-01-01');
    `);
    for (const m of migrations.slice(iUsuario)) {
      try {
        await db.exec(semExtensoes(m.sql));
      } catch (e) {
        throw new Error(`migration ${m.arquivo} falhou: ${e.message}`);
      }
    }
  });

  after(async () => {
    await db?.close();
  });

  it("a pessoa que já existia ganhou usuario e as constraints de CPF e CNPJ foram validadas", async () => {
    const u = await db.query("select id_usuario::text as id, email from public.usuario");
    assert.deepEqual(u.rows, [{ id: "22222222-2222-2222-2222-222222222222", email: "existente@exemplo.com" }]);

    // a conta bancária não guarda mais CPF: o titular é uma pessoa (Fase 2, Q33)
    const c = await db.query(`
      select conname, convalidated from pg_constraint
      where conname in ('pessoa_cpf_valido', 'entidade_desportiva_cnpj_valido', 'comprovante_cnpj_valido') order by conname`);
    assert.deepEqual(c.rows, [
      { conname: "comprovante_cnpj_valido", convalidated: true },
      { conname: "entidade_desportiva_cnpj_valido", convalidated: true },
      { conname: "pessoa_cpf_valido", convalidated: true },
    ]);
  });

  it("supabase/tests/rls_usuario_dependente.sql passa e desfaz tudo", async () => {
    const r = await rodarTeste(db);
    assert.ok(r.passou, `o script falhou: ${r.erro}`);
    const sobra = await db.query("select count(*)::int as n from auth.users where email like 'teste.%'");
    assert.equal(sobra.rows[0].n, 0, "o script deveria terminar em rollback");
  });

  it("a secret key (service_role) grava CNPJ válido e é barrada no inválido", async () => {
    // a CHECK de CNPJ executa com o papel de quem grava: sem o grant, o backend
    // com a secret key quebraria aqui
    const entidade = (cnpj) => `insert into public.entidade_desportiva (nome, cnpj) values ('Clube', '${cnpj}');`;
    await db.exec("begin; set local role service_role;");
    try {
      await db.exec(entidade("11222333000181"));
      await assert.rejects(db.exec(entidade("11222333000180")), /entidade_desportiva_cnpj_valido/);
    } finally {
      await db.exec("rollback");
    }
  });

  it("a conta bancária só aceita o atleta ou o responsável como titular", async () => {
    await db.exec("begin;");
    try {
      await db.exec(`
        insert into auth.users (id, email) values ('33333333-3333-3333-3333-333333333333', 'outro@exemplo.com');
        insert into public.pessoa (id_pessoa, nome, cpf, data_nascimento)
          values ('33333333-3333-3333-3333-333333333333', 'Outro', '00000003026', '1985-01-01');
        insert into public.dados_bancarios (banco, agencia, conta, fk_pessoa_id_pessoa, fk_titular_id_pessoa)
          values ('Caixa', '0456', '1', '22222222-2222-2222-2222-222222222222', '22222222-2222-2222-2222-222222222222');`);
      await assert.rejects(
        db.exec(`insert into public.dados_bancarios (banco, agencia, conta, fk_pessoa_id_pessoa, fk_titular_id_pessoa)
                 values ('Caixa', '0456', '2', '22222222-2222-2222-2222-222222222222', '33333333-3333-3333-3333-333333333333');`),
        /titular da conta precisa ser o atleta ou o responsável/
      );
    } finally {
      await db.exec("rollback");
    }
  });

  it("toda tabela de public tem RLS (rls-audit 1)", async () => {
    const r = await db.query(`
      select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity`);
    assert.deepEqual(r.rows, []);
  });

  it("anon não escreve em nenhuma tabela de public (rls-audit 4)", async () => {
    const r = await db.query(`
      select c.relname, p.privilegio
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      cross join unnest(array['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) as p(privilegio)
      where n.nspname = 'public' and c.relkind in ('r', 'p')
        and has_table_privilege('anon', c.oid, p.privilegio)`);
    assert.deepEqual(r.rows, []);
  });

      it("security definer em public: nenhuma para anon, só cadastrar_dependente e completar_cadastro para authenticated (rls-audit 5)", async () => {
    const executam = async (papel) =>
      (
        await db.query(`
          select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
          where n.nspname = 'public' and p.prosecdef and has_function_privilege('${papel}', p.oid, 'EXECUTE')
          order by 1`)
      ).rows.map((r) => r.proname);
    assert.deepEqual(await executam("anon"), []);
    assert.deepEqual(await executam("authenticated"), ["cadastrar_dependente", "completar_cadastro"]);
  });

  it("o db:pull enxerga as permissões por coluna, de schema e os privilégios padrão", async () => {
    const sql = renderizar(await introspectar(async (consulta) => (await db.query(consulta)).rows));
    for (const trecho of [
      "grant update (nome, data_nascimento, tempo_residencia, vinculo_empregaticio, rg, orgao_expedidor, " +
        "genero, estado_civil, filiacao_pai, filiacao_mae, fk_escolaridade_id_escolaridade, " +
        "fk_nacionalidade_id_nacionalidade, rg_uf) on table public.pessoa to authenticated;",
      "grant update (fk_responsavel_id_usuario, vinculo) on table public.dependente to authenticated;",
      "grant update (item, comentario, prazo, resolvida_em) on table public.pendencia to authenticated;",
      "grant usage on schema private to authenticated;",
      "grant usage on schema public to public, anon, authenticated, service_role;",
      "alter default privileges for role postgres revoke all on functions from public;",
    ]) {
      assert.ok(sql.includes(trecho), `faltou no schema.sql:\n${trecho}`);
    }
    // anon e authenticated não recebem nada em tabela nova de public
    assert.doesNotMatch(sql, /alter default privileges for role postgres in schema public grant [^;]* on tables to (anon|authenticated)/);
  });

  it("a consulta de CPF inválido do cabeçalho da migration acha os CPFs errados", async () => {
    const cabecalho = ler(path.join(PASTA_MIGRATIONS, REGRAS));
    const consulta = cabecalho
      .slice(cabecalho.indexOf("--   with c as ("))
      .split("\n")
      .filter((linha) => linha.startsWith("--   "))
      .map((linha) => linha.slice(5))
      .join("\n")
      // a conta bancária perdeu o CPF na Fase 2 (o titular é uma pessoa): a consulta vale para pessoa
      .replace(/\n\s*union all\n\s*select 'dados_bancarios', cpf from public\.dados_bancarios/, "");
    assert.match(consulta, /group by tabela;$/);

    await db.exec(`
      begin;
      alter table public.pessoa drop constraint pessoa_cpf_valido;
      insert into public.pessoa (nome, cpf, data_nascimento) values
        ('Errado 1', '12345678900', '1990-01-01'),
        ('Errado 2', '11111111111', '1990-01-01');
    `);
    const r = await db.query(consulta);
    await db.exec("rollback");
    assert.deepEqual(r.rows, [{ tabela: "pessoa", invalidos: 2 }]);
  });

  describe("controles negativos: cada regra quebrada tem de reprovar o script", () => {
    const controles = [
      {
        nome: "pessoa visível para todos",
        espera: /A deveria ver a própria pessoa e a do dependente/,
        quebra: "alter policy pessoa_select on public.pessoa using (true);",
        conserta: () =>
          "alter policy pessoa_select on public.pessoa using (id_pessoa in (select private.pessoas_geridas()) or (select private.is_admin()));",
      },
      {
        nome: "insert direto em dependente",
        espera: /A ligou a pessoa de B como dependente/,
        quebra:
          "grant insert on public.dependente to authenticated; " +
          "create policy dependente_insert_quebrada on public.dependente for insert to authenticated with check (true);",
        conserta: () =>
          "drop policy dependente_insert_quebrada on public.dependente; revoke insert on public.dependente from authenticated;",
      },
      {
        nome: "helper ignora os dependentes",
        espera: /A deveria ver a própria pessoa e a do dependente/,
        quebra:
          "create or replace function private.pessoas_geridas() returns setof uuid language sql stable " +
          "security definer set search_path = '' as $$ select (select auth.uid()) $$;",
        conserta: () => trecho(USUARIO, /create or replace function private\.pessoas_geridas\(\)[\s\S]*?\$\$;/),
      },
      {
        nome: "menor de 18 anos cria conta",
        espera: /menor de 18 anos criou a própria conta/,
        quebra: () => trecho(USUARIO, /create or replace function private\.pessoa_cria_usuario\(\)[\s\S]*?\n\$\$;/),
        conserta: () => trecho(REGRAS, /create or replace function private\.pessoa_cria_usuario\(\)[\s\S]*?\n\$\$;/),
      },
      {
        nome: "data de nascimento sem proteção",
        espera: /o dependente ficou com 18 anos ou mais/,
        quebra: "drop trigger pessoa_protege_data_nascimento on public.pessoa;",
        conserta: () => trecho(REGRAS, /create trigger pessoa_protege_data_nascimento[\s\S]*?;/),
      },
      {
        nome: "atleta antedata o requerimento",
        espera: /a data do requerimento deveria ser a do cadastro/,
        quebra: "drop trigger auxilio_protege_datas on public.auxilio;",
        conserta: () => trecho(REGRAS, /create trigger auxilio_protege_datas[\s\S]*?;/),
      },
      {
        nome: "atleta define o prazo da prestação de contas",
        espera: /A definiu o próprio prazo/,
        quebra: "drop trigger prestacao_contas_protege_datas on public.prestacao_contas;",
        conserta: () => trecho(REGRAS, /create trigger prestacao_contas_protege_datas[\s\S]*?;/),
      },
      {
        nome: "cadastro de dependentes sem limite",
        espera: /4º dependente em 24 h/,
        quebra: () => trecho(USUARIO, /create or replace function public\.cadastrar_dependente\([\s\S]*?\n\$\$;/),
        conserta: () => trecho(REGRAS, /create or replace function public\.cadastrar_dependente\([\s\S]*?\n\$\$;/),
      },
      {
        nome: "limite total de dependentes alto demais",
        espera: /6º dependente da mesma conta/,
        quebra: () =>
          trecho(REGRAS, /create or replace function public\.cadastrar_dependente\([\s\S]*?\n\$\$;/).replace(
            "fk_responsavel_id_usuario = v_responsavel) >= 5 then",
            "fk_responsavel_id_usuario = v_responsavel) >= 50 then"
          ),
        conserta: () => trecho(REGRAS, /create or replace function public\.cadastrar_dependente\([\s\S]*?\n\$\$;/),
      },
      {
        nome: "conta bancária com titular de fora",
        espera: /conta bancária com titular de fora/,
        quebra: "drop trigger dados_bancarios_confere_titular on public.dados_bancarios;",
        conserta: () => trecho(ALINHAMENTO, /create trigger dados_bancarios_confere_titular[\s\S]*?;/),
      },
      {
        nome: "atleta defere o próprio pedido",
        espera: /A conseguiu deferir o pedido do dependente/,
        quebra: "drop trigger auxilio_forca_status_pendente on public.auxilio;",
        conserta: () =>
          "create trigger auxilio_forca_status_pendente before insert or update on public.auxilio " +
          "for each row execute function private.forca_status_pendente();",
      },
      {
        nome: "atleta mexe no valor concedido",
        espera: /A mudou o valor concedido/,
        quebra: "drop trigger auxilio_protege_campos on public.auxilio;",
        conserta: () => trecho(ALINHAMENTO, /create trigger auxilio_protege_campos[\s\S]*?;/),
      },
      {
        nome: "documento fora da pasta do dono",
        espera: /documento na pasta de outra pessoa/,
        quebra: "alter table public.documento drop constraint documento_na_pasta_do_dono;",
        conserta: () =>
          "alter table public.documento add constraint documento_na_pasta_do_dono " +
          "check (caminho like fk_pessoa_id_pessoa::text || '/%');",
      },
      {
        nome: "solicitante edita a pendência da Secretaria",
        espera: /A mudou o comentário ou o prazo da Secretaria/,
        quebra: "drop trigger pendencia_protege_campos on public.pendencia;",
        conserta: () => trecho(ALINHAMENTO, /create trigger pendencia_protege_campos[\s\S]*?;/),
      },
      {
        nome: "evento sem trigger",
        espera: /o envio deveria virar evento/,
        quebra: "drop trigger auxilio_registra_evento on public.auxilio;",
        conserta: () => trecho(ALINHAMENTO, /create trigger auxilio_registra_evento[\s\S]*?;/),
      },
      {
        nome: "pessoa com dois cadastros de atleta",
        espera: /segundo atleta para a mesma pessoa/,
        quebra: "alter table public.atleta drop constraint atleta_fk_pessoa_unico;",
        conserta: () => trecho(ATLETA_UNICO, /alter table public\.atleta\s+add constraint atleta_fk_pessoa_unico[\s\S]*?;/),
      },
      {
        nome: "login anônimo usa o bucket documentos",
        espera: /login anônimo viu arquivos/,
        quebra: "drop policy documentos_bloqueia_anonimo on storage.objects;",
        conserta: () => trecho(REGRAS, /create policy documentos_bloqueia_anonimo[\s\S]*?;/),
      },
    ];

    for (const c of controles) {
      it(`reprova: ${c.nome}`, async () => {
        await db.exec(typeof c.quebra === "function" ? c.quebra() : c.quebra);
        const r = await rodarTeste(db);
        await db.exec(c.conserta());
        assert.equal(r.passou, false, "o script passou com a regra quebrada: o teste está cego para ela");
        // e reprovou pelo motivo certo, não por um erro qualquer
        assert.match(r.erro ?? "", c.espera);
      });
    }

    it("depois de restaurar tudo, o script volta a passar", async () => {
      const r = await rodarTeste(db);
      assert.ok(r.passou, `o script falhou depois de restaurar: ${r.erro}`);
    });
  });
});
