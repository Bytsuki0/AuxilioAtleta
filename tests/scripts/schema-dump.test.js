import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { introspectar, renderizar } from "../../scripts/lib/schema-dump.js";

// Mesmo formato que `introspectar` devolve (copiado de uma leitura real do
// catálogo do Postgres) para um schema feito à mão com o que é típico no Supabase.
const DUMP = {
  schemas: ["financeiro", "public"],
  extensoes: [],
  enums: [{ qnome: "public.status_pedido", valores: ["'pendente'", "'aprovado'", "'recusado'"] }],
  dominios: [
    { qnome: "public.cpf", base: "text", not_null: false, padrao: null, checks: ["constraint cpf_check CHECK ((VALUE ~ '^\\d{11}$'::text))"] },
  ],
  sequencias: [
    {
      qnome: "public.pedidos_id_seq", tipo: "bigint", inicio: "1", incremento: "1", minimo: "1",
      maximo: "9223372036854775807", cache: "1", ciclo: false, dono: "pedidos.id",
    },
  ],
  tabelas: [
    {
      qnome: "public.pedidos", rls: true, force_rls: false, comentario: "'Pedidos de auxílio'",
      colunas: [
        { nome: "id", tipo: "bigint", not_null: true, padrao: "nextval('pedidos_id_seq'::regclass)", padrao_usa_funcao: false, identidade: "", gerada: "", collation: null, comentario: null },
        { nome: "codigo", tipo: "integer", not_null: true, padrao: null, padrao_usa_funcao: false, identidade: "a", gerada: "", collation: null, comentario: null },
        { nome: "status", tipo: "status_pedido", not_null: true, padrao: "'pendente'::status_pedido", padrao_usa_funcao: false, identidade: "", gerada: "", collation: null, comentario: null },
        { nome: "protocolo", tipo: "text", not_null: false, padrao: "gerar_protocolo()", padrao_usa_funcao: true, identidade: "", gerada: "", collation: null, comentario: null },
        { nome: "valor", tipo: "numeric(10,2)", not_null: false, padrao: null, padrao_usa_funcao: false, identidade: "", gerada: "", collation: null, comentario: "'Em reais, it''s'" },
        { nome: "valor_dobro", tipo: "numeric", not_null: false, padrao: "(valor * (2)::numeric)", padrao_usa_funcao: false, identidade: "", gerada: "s", collation: null, comentario: null },
        { nome: '"Observação"', tipo: "text", not_null: false, padrao: null, padrao_usa_funcao: false, identidade: "", gerada: "", collation: null, comentario: null },
      ],
    },
  ],
  restricoes: [
    { tabela: "public.pedidos", nome: "pedidos_pkey", tipo: "p", definicao: "PRIMARY KEY (id)" },
    { tabela: "public.pedidos", nome: "pedidos_valor_check", tipo: "c", definicao: "CHECK ((valor >= (0)::numeric))" },
  ],
  indices: [{ definicao: "CREATE INDEX pedidos_status_idx ON public.pedidos USING btree (status)" }],
  funcoes: [
    {
      assinatura: "public.eh_admin()", tipo: "function", comentario: null, executam: ["authenticated", "postgres", "service_role"],
      definicao: "CREATE OR REPLACE FUNCTION public.eh_admin()\n RETURNS boolean\n LANGUAGE sql\nAS $function$ select true $function$\n",
    },
    {
      assinatura: "public.gerar_protocolo()", tipo: "function", comentario: null, executam: ["anon", "authenticated", "postgres", "public", "service_role"],
      definicao: "CREATE OR REPLACE FUNCTION public.gerar_protocolo()\n RETURNS text\n LANGUAGE sql\nAS $function$ select 'P-1' $function$\n",
    },
  ],
  views: [
    { qnome: "public.pedidos_abertos", tipo: "v", opcoes: "security_invoker=on", comentario: null, definicao: " SELECT id\n   FROM pedidos\n  WHERE status = 'pendente'::status_pedido;" },
  ],
  triggers: [
    { tabela: "auth.users", nome: "ao_criar_usuario", habilitado: "O", definicao: "CREATE TRIGGER ao_criar_usuario AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION novo_usuario()" },
  ],
  politicas: [
    { tabela: "public.pedidos", schema: "public", nome: '"admin insere"', permissiva: "PERMISSIVE", papeis: "authenticated", comando: "INSERT", usando: null, checagem: "eh_admin()" },
    { tabela: "storage.objects", schema: "storage", nome: '"ler fotos"', permissiva: "PERMISSIVE", papeis: "public", comando: "SELECT", usando: "(bucket_id = 'fotos'::text)", checagem: null },
  ],
  grants: [
    {
      qnome: "public.pedidos", dono: "postgres",
      acl: ["SELECT", "INSERT", "UPDATE", "DELETE"].flatMap((p) => [
        { papel: "postgres", privilegio: p },
        { papel: "authenticated", privilegio: p },
        { papel: "service_role", privilegio: p },
      ]).concat([{ papel: "anon", privilegio: "SELECT" }]),
    },
  ],
  realtime: [{ tabela: "public.pedidos" }],
  eventTriggers: [
    { nome: "ensure_rls", evento: "ddl_command_end", habilitado: "O", funcao: "public.rls_auto_enable", tags: "'CREATE TABLE', 'SELECT INTO'" },
  ],
  buckets: [{ id: "'fotos'", nome: "'fotos'", publico: true, limite: "5242880", tipos: "'{image/png}'::text[]" }],
};

const SQL = renderizar(DUMP);

describe("db:pull — renderizar", () => {
  it("gera cada tipo de objeto", () => {
    const esperado = [
      'create schema if not exists "financeiro";',
      "create type public.status_pedido as enum ('pendente', 'aprovado', 'recusado');",
      "create domain public.cpf as text constraint cpf_check",
      "create sequence if not exists public.pedidos_id_seq as bigint",
      "  id bigint default nextval('pedidos_id_seq'::regclass) not null,",
      "  codigo integer generated always as identity not null,",
      "  valor_dobro numeric generated always as ((valor * (2)::numeric)) stored,",
      '  "Observação" text\n);',
      "set check_function_bodies = false;",
      "AS $function$ select true $function$;",
      "alter table public.pedidos alter column protocolo set default gerar_protocolo();",
      "alter table only public.pedidos add constraint pedidos_pkey PRIMARY KEY (id);",
      "CREATE INDEX pedidos_status_idx ON public.pedidos USING btree (status);",
      "alter sequence public.pedidos_id_seq owned by pedidos.id;",
      "create or replace view public.pedidos_abertos with (security_invoker=on) as\nSELECT id",
      "EXECUTE FUNCTION novo_usuario();",
      "alter table public.pedidos enable row level security;",
      'create policy "admin insere" on public.pedidos\n  as permissive\n  for insert\n  to authenticated\n  with check (eh_admin());',
      'drop policy if exists "ler fotos" on storage.objects;\ncreate policy "ler fotos" on storage.objects',
      "revoke all on table public.pedidos from anon;\ngrant select on table public.pedidos to anon;",
      "revoke execute on function public.eh_admin() from public, anon;",
      "drop event trigger if exists ensure_rls;\ncreate event trigger ensure_rls on ddl_command_end\n  when tag in ('CREATE TABLE', 'SELECT INTO')\n  execute function public.rls_auto_enable();",
      "alter publication supabase_realtime add table public.pedidos;",
      "values ('fotos', 'fotos', true, 5242880, '{image/png}'::text[])\non conflict (id) do nothing;",
      "comment on table public.pedidos is 'Pedidos de auxílio';",
      "comment on column public.pedidos.valor is 'Em reais, it''s';",
    ];
    for (const trecho of esperado) assert.ok(SQL.includes(trecho), `faltou:\n${trecho}`);
  });

  it("coloca os objetos numa ordem que o Postgres aceita", () => {
    const pos = (trecho) => {
      const i = SQL.indexOf(trecho);
      assert.notEqual(i, -1, `faltou: ${trecho}`);
      return i;
    };
    const ordem = [
      "create type public.status_pedido",   // tipos antes das tabelas que os usam
      "create sequence",                    // sequência antes do default nextval()
      "create table public.pedidos",        // tabela antes de função que retorna `setof tabela`
      "CREATE OR REPLACE FUNCTION",         // função antes do default/política que a chama
      "set default gerar_protocolo()",
      "add constraint pedidos_pkey",
      "create or replace view",
      "CREATE TRIGGER",
      "enable row level security",
      "create policy",
    ];
    for (let i = 1; i < ordem.length; i++) {
      assert.ok(pos(ordem[i - 1]) < pos(ordem[i]), `"${ordem[i - 1]}" deveria vir antes de "${ordem[i]}"`);
    }
  });

  it("não gera grants que já são o padrão do Supabase", () => {
    assert.ok(!/from authenticated|from service_role/.test(SQL));
    assert.ok(!SQL.includes("gerar_protocolo() from"));
  });

  it("agrupa tabelas com as mesmas permissões num comando só", () => {
    // Formato do banco real: a API não recebe select/insert/update/delete por padrão.
    const restritos = ["MAINTAIN", "REFERENCES", "TRIGGER", "TRUNCATE"];
    const tudo = [...restritos, "SELECT", "INSERT", "UPDATE", "DELETE"];
    const tabela = (qnome) => ({
      qnome,
      dono: "postgres",
      acl: [
        ...tudo.map((p) => ({ papel: "postgres", privilegio: p })),
        ...["anon", "authenticated", "service_role"].flatMap((papel) => restritos.map((p) => ({ papel, privilegio: p }))),
      ],
    });
    const sql = renderizar({ ...DUMP, grants: [tabela("public.a"), tabela("public.b")], funcoes: [] });
    assert.ok(sql.includes("revoke all on table\n  public.a,\n  public.b\nfrom anon;"));
    assert.ok(sql.includes("grant maintain, references, trigger, truncate on table\n  public.a,\n  public.b\nto service_role;"));
    assert.equal(sql.match(/^revoke all/gm).length, 3);
    assert.equal(sql.match(/^grant /gm).length, 3);
  });

  it("default que chama função não fica dentro do create table", () => {
    assert.ok(!SQL.includes("protocolo text default"));
  });

  it("mostra permissões por coluna, de schema e os privilégios padrão de objetos novos", () => {
    const sql = renderizar({
      ...DUMP,
      grantsColunas: [
        { qnome: "public.pedidos", coluna: "status", papel: "authenticated", privilegio: "UPDATE" },
        { qnome: "public.pedidos", coluna: "valor", papel: "authenticated", privilegio: "UPDATE" },
      ],
      grantsSchemas: [
        {
          qnome: "financeiro", dono: "postgres",
          acl: [
            { papel: "postgres", privilegio: "USAGE" },
            { papel: "postgres", privilegio: "CREATE" },
            { papel: "authenticated", privilegio: "USAGE" },
          ],
        },
      ],
      privilegiosPadrao: [
        // sem schema: a lista substitui o padrão do Postgres (execute para PUBLIC)
        { dono: "postgres", schema: null, tipo: "f", acl: [{ papel: "postgres", privilegio: "EXECUTE" }] },
        {
          dono: "postgres", schema: "public", tipo: "r",
          acl: [
            { papel: "service_role", privilegio: "SELECT" },
            { papel: "service_role", privilegio: "INSERT" },
          ],
        },
      ],
    });
    for (const trecho of [
      "grant update (status, valor) on table public.pedidos to authenticated;",
      "grant usage on schema financeiro to authenticated;",
      "alter default privileges for role postgres revoke all on functions from public;",
      "alter default privileges for role postgres in schema public grant insert, select on tables to service_role;",
    ]) {
      assert.ok(sql.includes(trecho), `faltou:\n${trecho}`);
    }
    assert.ok(!sql.includes("on schema financeiro to postgres"), "o dono do schema não entra");
  });
});

describe("db:pull — introspectar", () => {
  it("banco sem nada criado gera um arquivo vazio", async () => {
    const consultas = [];
    const query = async (sql) => {
      consultas.push(sql);
      return [{ linhas: [] }];
    };
    assert.equal(renderizar(await introspectar(query)).trim(), "");
    assert.ok(consultas.length > 10);
    assert.ok(consultas.every((sql) => !/\b(insert|update|delete|drop|alter|create)\b/i.test(sql.replace(/'[^']*'/g, ""))),
      "introspectar só pode ler");
  });

  it("aceita JSON vindo como texto (alguns drivers não convertem)", async () => {
    let n = 0;
    const query = async () => [{ linhas: n++ === 0 ? '[{"nome":"public"}]' : "[]" }];
    const dump = await introspectar(query);
    assert.deepEqual(dump.schemas, ["public"]);
    assert.deepEqual(dump.buckets, []);
  });
});
