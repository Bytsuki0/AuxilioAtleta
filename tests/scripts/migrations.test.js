import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  checksum,
  INICIO_REGRAS_DE_SEGURANCA,
  interpretarNomeArquivo,
  lerMigrationsLocais,
  lintMigrations,
  literal,
  planejar,
  slug,
  sqlAplicar,
  versaoAgora,
} from "../../scripts/lib/migrations.js";
import { aplicarPendentes, marcarComoAplicada } from "../../scripts/lib/executar-migrations.js";

function migration(version, name, sql) {
  return { arquivo: `${version}_${name}.sql`, version, name, sql, checksum: checksum(sql) };
}

const M1 = migration("20261101000000", "criar_atletas", "create table public.atletas (id serial primary key, nome text not null);");
const M2 = migration("20261102000000", "add_email", "alter table public.atletas add column email text;");
const M3 = migration("20261103000000", "add_cpf", "alter table public.atletas add column cpf text;");

/** Finge ser o banco: guarda o SQL recebido e falha quando `falharEm` aparece no texto. */
function bancoFalso({ falharEm } = {}) {
  const enviados = [];
  const query = async (sql) => {
    enviados.push(sql);
    if (falharEm && sql.includes(falharEm)) throw new Error("erro simulado");
    return [];
  };
  return { query, enviados };
}

describe("aplicarPendentes", () => {
  it("garante a tabela de controle e aplica em ordem, cada migration junto com o seu registro", async () => {
    const { query, enviados } = bancoFalso();
    await aplicarPendentes(query, [M1, M2]);

    assert.equal(enviados.length, 3);
    assert.match(enviados[0], /create table if not exists supabase_migrations\.schema_migrations/);
    assert.equal(enviados[1], sqlAplicar(M1));
    assert.equal(enviados[2], sqlAplicar(M2));
  });

  it("para na primeira que falha e informa qual foi e quais já tinham sido aplicadas", async () => {
    const { query, enviados } = bancoFalso({ falharEm: M2.sql });
    await assert.rejects(aplicarPendentes(query, [M1, M2, M3]), (erro) => {
      assert.equal(erro.migration, M2);
      assert.deepEqual(erro.aplicadasAntes, [M1]);
      return true;
    });
    assert.ok(!enviados.some((sql) => sql.includes(M3.sql)), "não pode seguir depois da falha");
  });

  it("baseline: só registra, não executa o SQL da migration", async () => {
    const { query, enviados } = bancoFalso();
    await marcarComoAplicada(query, M1);
    assert.match(enviados.at(-1), /^insert into supabase_migrations\.schema_migrations/);
    assert.ok(!enviados.some((sql) => sql.startsWith(M1.sql)));
  });
});

describe("sqlAplicar", () => {
  it("envia a migration e o registro no MESMO texto (uma transação só)", () => {
    const sql = sqlAplicar(M1);
    assert.ok(sql.startsWith(M1.sql));
    assert.match(sql, /insert into supabase_migrations\.schema_migrations \(version, name, statements\)/);
  });

  it("o literal escolhe um delimitador que não aparece no texto", () => {
    const texto = `select 'olá, $migration$ ''mundo''' $$;`;
    const l = literal(texto);
    assert.ok(l.startsWith("$migration_$"));
    assert.equal(l.slice("$migration_$".length, -"$migration_$".length), texto);
  });
});

describe("planejar", () => {
  const aplicada = (m) => ({ version: m.version, name: m.name, checksum: m.checksum });

  it("separa aplicadas e pendentes", () => {
    const plano = planejar([M1, M2], [aplicada(M1)]);
    assert.deepEqual(plano.pendentes, [M2]);
    assert.deepEqual(plano.alteradas, []);
  });

  it("detecta migration editada depois de aplicada", () => {
    const editada = migration(M1.version, M1.name, M1.sql + "\n-- mudei");
    assert.deepEqual(planejar([editada], [aplicada(M1)]).alteradas, [editada]);
  });

  it("aponta migrations fora de ordem e as que só existem no banco", () => {
    const plano = planejar([M1], [aplicada(M2)]);
    assert.deepEqual(plano.foraDeOrdem, [M1]);
    assert.deepEqual(plano.soNoBanco.map((m) => m.version), [M2.version]);
  });
});

describe("nomes e lint", () => {
  it("slug remove acentos e símbolos", () => {
    assert.equal(slug("Criar tabela de Inscrições!"), "criar_tabela_de_inscricoes");
  });

  it("versão tem 14 dígitos em UTC", () => {
    assert.equal(versaoAgora(new Date("2026-11-16T19:30:05Z")), "20261116193005");
  });

  it("interpreta só nomes no padrão", () => {
    assert.deepEqual(interpretarNomeArquivo("20261116193005_criar_atletas.sql"), {
      version: "20261116193005",
      name: "criar_atletas",
    });
    assert.equal(interpretarNomeArquivo("minha-migration.sql"), null);
  });

  it("checksum ignora CRLF e BOM", () => {
    assert.equal(checksum("﻿select 1;\r\n"), checksum("select 1;\n"));
  });

  it("checksum é igual ao md5(texto) do Postgres", () => {
    // select md5('abc')  ->  900150983cd24fb0d6963f7d28e17f72
    assert.equal(checksum("abc"), "900150983cd24fb0d6963f7d28e17f72");
  });

  it("lint barra nome errado, versão repetida, arquivo vazio, BEGIN/COMMIT e CONCURRENTLY", () => {
    const problemas = lintMigrations([
      { arquivo: "x.sql", version: null, sql: "select 1;" },
      migration("20261101000000", "a", "select 1;"),
      migration("20261101000000", "b", "select 1;"),
      migration("20261102000000", "vazia", "-- só comentário\n"),
      migration("20261103000000", "transacao", "begin;\nselect 1;\ncommit;"),
      migration("20261104000000", "indice", "create index concurrently i on t (c);"),
    ]);
    const texto = problemas.join("\n");
    assert.equal(problemas.length, 5);
    assert.match(texto, /x\.sql: nome fora do padrão/);
    assert.match(texto, /mesma versão/);
    assert.match(texto, /vazio/);
    assert.match(texto, /BEGIN\/COMMIT/);
    assert.match(texto, /CONCURRENTLY/);
  });

  it("lint aceita BEGIN/END de corpo de função plpgsql", () => {
    const sql = "create function f() returns void language plpgsql as $$\nbegin\n  perform 1;\nend;\n$$;";
    assert.deepEqual(lintMigrations([migration("20261101000000", "f", sql)]), []);
  });
});

describe("lint: regras de segurança", () => {
  const NOVA = "20261201000000"; // depois de INICIO_REGRAS_DE_SEGURANCA

  const RUIM = `
create table public.inscricao (id bigint primary key, senha_hash text);
grant all on table public.inscricao to authenticated;
grant truncate on public.outra to anon;
create policy aberta on public.inscricao for select to authenticated using (true);
create function public.sem_caminho() returns void language sql security definer as $$ select 1 $$;
create or replace function public.com_public()
 returns void language plpgsql security definer set search_path = public
as $$
begin
  perform 1;
end;
$$;
`;

  it("reprova tabela sem RLS, GRANT perigoso, using (true), coluna de senha e security definer sem search_path", () => {
    const problemas = lintMigrations([migration(NOVA, "ruim", RUIM)]);
    const texto = problemas.join("\n");
    assert.match(texto, /tabela inscricao criada sem "enable row level security"/);
    assert.match(texto, /GRANT de ALL\/TRUNCATE/);
    assert.equal(problemas.filter((p) => /GRANT de ALL/.test(p)).length, 2, "os dois GRANTs perigosos");
    assert.match(texto, /using \(true\)/);
    assert.match(texto, /coluna de senha/);
    assert.match(texto, /public\.sem_caminho é security definer sem "set search_path = ''"/);
    assert.match(texto, /public\.com_public é security definer com public no search_path/);
    assert.equal(problemas.length, 7);
  });

  it("aceita o jeito certo", () => {
    const sql = `
-- lint:permitir-using-true  (tabela de domínio: leitura pública)
create table public.modalidade (id bigint primary key, nome text not null);
alter table public.modalidade enable row level security;
create policy modalidade_select on public.modalidade for select to anon, authenticated using (true);
grant select on table public.modalidade to anon, authenticated;
grant select on all tables in schema public to authenticated;
create table private.registro (id bigint primary key);
create or replace function private.helper()
 returns boolean language sql stable security definer set search_path = ''
as $$ select 'grant all on x to anon; using (true)' is not null $$;
create function public.f() returns void language sql as $$ select 1 $$;
`;
    assert.deepEqual(lintMigrations([migration(NOVA, "certa", sql)]), []);
  });

  it("não reprova as migrations já aplicadas antes das regras", () => {
    assert.deepEqual(lintMigrations([migration(INICIO_REGRAS_DE_SEGURANCA, "antiga", RUIM)]), []);
  });

  it("as migrations do repositório passam", () => {
    assert.deepEqual(lintMigrations(lerMigrationsLocais()), []);
  });
});
