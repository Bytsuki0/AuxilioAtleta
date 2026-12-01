# Auditoria de segurança do banco de dados (Supabase)

**Análise feita em:** 18/11/2026
**Arquivos analisados:** `supabase/migrations/20261116231252_schema_inicial.sql` (a única migration, um baseline já marcado como aplicado), `supabase/schema.sql` (foto do banco gerada pelo `npm run db:pull`), `scripts/lib/schema-dump.js`, `scripts/lib/migrations.js`, `scripts/dev.js`, `backend/db/supabase.js`, `backend/http.js` e `functions/api/`.
**Referência de boas práticas:** skill `supabase-postgres-best-practices` (regras `security-rls-basics`, `security-rls-performance`, `security-privileges`, `schema-foreign-key-indexes`, `schema-constraints`, `schema-data-types`, `schema-primary-keys`).

> **Atualização (25/11/2026):** a migration `20261125212538_usuario_e_responsavel_do_dependente` separou o login (`usuario`) da pessoa. O e-mail saiu de `pessoa` e foi para `usuario.email`, as políticas de dono passaram a usar `private.pessoas_geridas()` (eu + meus dependentes) e o teste da seção 6 foi substituído por `supabase/tests/rls_usuario_dependente.sql`. Os trechos de F02, F06 e da seção 6 que citam `pessoa.email` ou `fk_pessoa_id_pessoa = auth.uid()` mostram o estado anterior. Veja `docs/modelo-pessoa-usuario.md`.

> **Atualização (26/11/2026):** a migration `20261126001142_seguranca_regras_do_banco` adicionou:
> - o bloqueio de login anônimo no bucket `documentos`;
> - conta só para quem tem 18 anos ou mais, e data de nascimento coerente depois do cadastro;
> - `data_requerimento` e `data_limite` definidas só pela Secretaria;
> - o limite de dependentes por conta;
> - a checagem dos dígitos verificadores do CPF (a nota do F14).
>
> O lint ganhou as regras do F16 (item 2), e o `db:pull` passou a mostrar as permissões por coluna, de schema e os privilégios padrão (item 3). O `npm test` roda o teste do SQL Editor num Postgres local (`tests/db/rls.test.js`).

---

## Sumário

1. [Como usar este relatório](#1-como-usar-este-relatório)
2. [Resumo executivo](#2-resumo-executivo)
3. [O estado real do banco hoje](#3-o-estado-real-do-banco-hoje)
4. [Falhas e correções (F01 a F20)](#4-falhas-e-correções)
5. [Ordem de aplicação das migrations](#5-ordem-de-aplicação-das-migrations)
6. [Teste de RLS para rodar no SQL Editor](#6-teste-de-rls-para-rodar-no-sql-editor)
7. [Checklist final](#7-checklist-final)
8. [Apêndice A: boas práticas que não são falhas de segurança](#apêndice-a-boas-práticas-que-não-são-falhas-de-segurança)
9. [Apêndice B: referências](#apêndice-b-referências)

---

## 1. Como usar este relatório

- **Nunca edite a migration `20261116231252_schema_inicial.sql`.** Ela já está aplicada (veja `docs/banco-de-dados.md`). Toda correção vira uma **migration nova**:
  ```powershell
  npm run migrate:new -- seguranca grants   # cria supabase/migrations/<data>_seguranca_grants.sql
  # cole o SQL da correção no arquivo
  npm run lint:migrations
  # PR -> merge -> npm run migrate -> npm run db:pull (commitar o schema.sql junto)
  ```
- Cada falha segue o mesmo formato: **Severidade · Onde · Problema · Trecho atual · Como corrigir · Como verificar**.
- A **ordem** em que os blocos devem ser aplicados está na [seção 5](#5-ordem-de-aplicação-das-migrations). Ela não é a mesma ordem de numeração das falhas, porque algumas correções dependem de outras (por exemplo, as políticas do F02 precisam da coluna nova do F03).
- **Como os exemplos foram testados:** todos os blocos "Como corrigir" foram executados, na ordem da seção 5, por cima da migration atual, num Postgres 17 descartável (PGlite) com uma simulação mínima do Supabase: papéis `anon`/`authenticated`/`service_role`, `auth.uid()`, `auth.jwt()`, `auth.users` e `storage.objects`. **41 verificações de comportamento passaram.** Entre elas: A não vê os dados de B, anon não lê nada, TRUNCATE é negado, ninguém se autoaprova e admin só aprova com MFA. **Não foram testados no Supabase real:** o Storage de verdade, o hook no painel do Auth, as permissões de event trigger e os privilégios padrão do papel `supabase_admin`. **Aplique primeiro num projeto de teste (ou branch do Supabase)** antes de produção.
- As consultas de diagnóstico e o teste da seção 6 só **leem** o banco, ou terminam em `ROLLBACK`. Rodá-los no SQL Editor não quebra a regra "nenhuma mudança fora das migrations".

---

## 2. Resumo executivo

| # | Falha | Severidade | Onde |
|---|---|---|---|
| F01 | RLS ligada, mas **nenhuma política** em nenhuma tabela | **Crítica** | migration `:309-324` |
| F02 | Dados pessoais sem isolamento por dono (`auth.uid()`) | **Crítica** | `pessoa`, `telefones`, `dependente`, `dados_bancarios`, `atleta`, `auxilio` |
| F03 | Tabelas sem dono identificável ou com dono opcional, e auxílio pode apontar para a conta bancária de outra pessoa | **Crítica** | `dados_bancarios :90-99`, `auxilio :59`, `prestacao_contas :176-183`, `endereco`, `competicao` |
| F04 | Tabelas com dono indireto sem helpers seguros (risco de recursão e lentidão) | **Crítica** | `comprovante`, `prestacao_contas`, `competicao`, `entidade_desportiva`, `equipe`, `equipe_pessoa`, `endereco` |
| F05 | Tabelas de domínio e `admins` sem regra definida | Alta | `escolaridade`, `nacionalidade`, `admins` |
| F06 | Plano de guardar **senha de usuário em tabela própria** em vez do Supabase Auth | **Crítica** (se implementado) | telas de login e cadastro; `pessoa` |
| F07 | `TRUNCATE`, `TRIGGER`, `REFERENCES` e `MAINTAIN` concedidos para `anon` e `authenticated` (o TRUNCATE ignora a RLS), e `service_role` sem SELECT/INSERT/UPDATE/DELETE | **Alta** | migration `:330-423` |
| F08 | Privilégios padrão: tabela e função nova nascem abertas para a API, e falta USAGE no schema `private` | Alta | migration `:17` e o `alter default privileges` do Supabase |
| F09 | JWT não configurado: backend não valida token, políticas não usam o JWT, chaves legadas, `user_metadata`, usuário anônimo | **Alta** | `backend/db/supabase.js:28-33`, `functions/api/` |
| F10 | Admin sem MFA (uma senha vazada expõe todos os cadastros) | Alta | `private.is_admin()` `:218-227` |
| F11 | Trigger de status **não ligado a nenhuma tabela**, com erro de digitação e sem cobrir UPDATE (usuário pode se autoaprovar) | **Alta** | `private.forca_status_pendente()` `:199-216` |
| F12 | Dono pode editar o próprio CPF/e-mail/id, e o e-mail pode divergir da conta | Alta | `pessoa :157-174` |
| F13 | Dados sensíveis (LGPD) e documentos em colunas `text`, sem Storage privado e sem auditoria | Média | `atleta :31-37`, `pessoa`, `dependente`, `comprovante`, `dados_bancarios` |
| F14 | Nenhum CHECK (CPF com máscara burla o UNIQUE, valores negativos, status livre) e ON DELETE incoerente | Média | todas as tabelas, FKs `:284-303` |
| F15 | Nenhum índice nas 18 FKs que as políticas vão usar | Média | migration (não existe seção de índices) |
| F16 | Drift: `ensure_rls` existe no banco mas não em migration, e o lint e o `db:pull` não cobrem segurança | Média | `schema.sql:310-313`, `scripts/lib/migrations.js:117-141`, `scripts/lib/schema-dump.js` |
| F17 | Mensagens de erro do Postgres podem vazar dados (CPF já cadastrado) | Média | `pessoa_cpf_key :282`, `backend/http.js` |
| F18 | `rls_auto_enable` executável por PUBLIC e engole erros em silêncio | Baixa | migration `:229-259`, `:430-432` |
| F19 | FORCE RLS (informativo: não aplicar aqui) | Info | todas as tabelas |
| F20 | `scripts/dev.js` passa a secret key na linha de comando | Baixa | `scripts/dev.js:19-28` |

---

## 3. O estado real do banco hoje

O `schema.sql` é gerado pelo `scripts/lib/schema-dump.js`. A seção "Permissões" lista, para cada papel, **o que ele de fato tem** quando difere do dono da tabela (`schema-dump.js:428-462`). Lendo isso, a migration e o `schema.sql` dizem o seguinte:

| Papel | SELECT / INSERT / UPDATE / DELETE | TRUNCATE / TRIGGER / REFERENCES / MAINTAIN | Políticas de RLS |
|---|---|---|---|
| `anon` (visitante) | **não tem** | **tem**, em 15 tabelas | nenhuma |
| `authenticated` (logado) | **não tem** | **tem**, em 15 tabelas | nenhuma |
| `service_role` (secret key) | **não tem** (nem em `admins`) | **tem**, em 16 tabelas | ignora RLS |

Além disso:

- A RLS está ligada nas 16 tabelas, mas **não existe nenhum `create policy`**.
- **Não existe nenhum trigger**: `private.forca_status_pendente()` está criada, mas solta.
- **Não existe nenhum índice** além das PKs e dos UNIQUE de `pessoa`.
- **Não existe nenhum bucket** no Storage.
- O event trigger `ensure_rls` está no `schema.sql` (`:310-313`), mas **não está em nenhuma migration**.
- **Nenhuma senha, connection string, `sb_secret_...`, `sbp_...` ou JWT** aparece no repositório ou no histórico do git, em todas as branches.

> **Importante:** hoje o banco **não está público. Está trancado e inoperante.** RLS ligada sem política significa "ninguém vê nenhuma linha", e nem o `service_role` tem permissão de SELECT. O perigo real está em três pontos:
> 1. O **TRUNCATE** concedido para `anon`/`authenticated` **ignora a RLS** (F07).
> 2. O "conserto rápido" que quase todo mundo faz (`grant all ... to anon, authenticated` + `create policy ... using (true)`, ou passar a usar o `service_role` para tudo) deixa **o cadastro de todo mundo** visível para todo mundo.
> 3. A URL do projeto e a publishable key **não são segredo**. Qualquer pessoa pode criar uma conta no Auth do projeto e chamar `https://<projeto>.supabase.co/rest/v1/pessoa` direto, com o próprio JWT, **sem passar pelo `/api`**. A regra "o front nunca acessa o Supabase direto" (`docs/setup.md`) é organização, não segurança. **Quem protege os dados é a RLS.**

### Consultas para conferir o banco ao vivo (só leitura)

Rode no SQL Editor para confirmar que o banco de produção está igual ao `schema.sql`:

```sql
-- 1) Políticas existentes (hoje: nenhuma linha)
select schemaname, tablename, policyname, roles, cmd, qual, with_check
from pg_policies
where schemaname in ('public', 'storage')
order by 1, 2, 3;

-- 2) O que cada papel da API pode fazer em cada tabela (inclui MAINTAIN, que o information_schema não mostra)
select c.relname as tabela,
       a.grantee::regrole as papel,
       string_agg(a.privilege_type, ', ' order by a.privilege_type) as privilegios
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
cross join lateral aclexplode(c.relacl) a
where n.nspname = 'public'
  and c.relkind in ('r', 'p')
  and a.grantee in ('anon'::regrole, 'authenticated'::regrole, 'service_role'::regrole)
group by 1, 2
order by 1, 2;

-- 3) RLS ligada / forçada
select c.relname as tabela, c.relrowsecurity as rls_ligada, c.relforcerowsecurity as rls_forcada
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind in ('r', 'p')
order by 1;

-- 4) Privilégios padrão: o que uma tabela/função NOVA ganha automaticamente
select pg_get_userbyid(d.defaclrole) as dono,
       d.defaclnamespace::regnamespace as schema,
       d.defaclobjtype as tipo,          -- r = tabela, S = sequência, f = função
       d.defaclacl as acl
from pg_default_acl d
order by 1, 2, 3;

-- 5) Triggers nas nossas tabelas (hoje: nenhum)
select tgrelid::regclass as tabela, tgname as trigger, tgfoid::regproc as funcao
from pg_trigger
where not tgisinternal
order by 1, 2;

-- 6) Quem pode usar o schema private
select nspname, nspacl from pg_namespace where nspname = 'private';

-- 7) Event triggers
select evtname, evtevent, evtfoid::regproc as funcao, evtenabled from pg_event_trigger;
```

---

## 4. Falhas e correções

### F01 — RLS ligada, mas sem nenhuma política

**Severidade:** Crítica · **Onde:** `supabase/migrations/20261116231252_schema_inicial.sql:309-324` (e a ausência de qualquer `create policy` no arquivo)

**Problema**

No Postgres, uma tabela com RLS ligada e sem políticas não mostra nenhuma linha para quem não ignora a RLS. Na prática, isso leva a três situações:

1. O app não funciona com o usuário logado. A única saída que "funciona" é o backend usar o `clienteAdmin` (`service_role`), que **ignora a RLS**. Aí a privacidade de cada atleta depende de o backend lembrar de colocar `.eq('fk_pessoa_id_pessoa', usuario.id)` em **toda** consulta. Um esquecimento expõe todos os cadastros. É exatamente o padrão "incorreto" da regra `security-rls-basics`, em que a filtragem fica só na aplicação.
2. O conserto típico, `using (true)`, torna tudo público.
3. Como explicado na seção 3, a API do Supabase é acessível direto. A RLS é a única barreira.

**Modelo de acesso proposto** (todas as políticas deste relatório seguem esta tabela):

| Quem | Papel no Postgres | O que pode |
|---|---|---|
| Visitante sem login | `anon` | só ler `escolaridade` e `nacionalidade` |
| Atleta/cidadão logado | `authenticated` | ler e editar **só as próprias linhas** (e as das equipes de que participa) |
| Servidor da Secretaria | `authenticated` + linha em `public.admins` + sessão com MFA (`aal2`) | ler tudo, analisar e mudar status |
| Backend com a secret key | `service_role` | tudo (ignora RLS); usar **só** para o que nenhuma política cobre |

**Regras para escrever as políticas** (`security-rls-basics` e `security-rls-performance`):

- **Uma política por comando** (`for select`, `for insert`, `for update`, `for delete`) em vez de `for all`.
- **Sempre `to authenticated`** (ou `to anon` explícito). Sem o `to`, a política vale para `public`, isto é, para todos os papéis.
- Use **`(select auth.uid())`**, e não `auth.uid()` direto: com o `select`, o Postgres calcula o valor **uma vez por consulta** em vez de uma vez por linha. O mesmo vale para `(select private.is_admin())`. Funções que recebem uma coluna da linha, como `private.eh_dono_auxilio(fk_auxilio_id_auxilio)`, são chamadas direto, porque o `select` não ajuda nesse caso.
- O **`using`** filtra as linhas que já existem. O **`with check`** valida a linha nova ou alterada. **UPDATE precisa dos dois**, senão o usuário consegue "doar" uma linha para outra pessoa.
- **Junte dono e admin numa política só** (`... or (select private.is_admin())`). Várias políticas permissivas para o mesmo comando são todas avaliadas e deixam a consulta mais lenta.
- **Índice** em toda coluna usada nas políticas (F15).

**Trecho atual**

```sql
-- linhas 309-324
alter table public.admins enable row level security;
alter table public.atleta enable row level security;
alter table public.auxilio enable row level security;
-- ... (as 16 tabelas)
alter table public.telefones enable row level security;

-- e NENHUM "create policy" em todo o arquivo
```

**Como corrigir:** as políticas completas estão no F02, F04 e F05. Antes delas, aplique o F07 (grants), o F08 (USAGE no `private`) e o F03 (colunas de dono). A ordem está na seção 5.

**Como verificar:** a consulta 1 da seção 3 deve listar políticas para todas as tabelas, menos `admins`. O teste da seção 6 deve terminar com `usuário A: OK` e `anon: OK`.

---

### F02 — Dados pessoais sem isolamento por dono

**Severidade:** Crítica · **Onde:** `pessoa :157-174`, `telefones :185-190`, `dependente :101-106`, `dados_bancarios :90-99`, `atleta :28-39`, `auxilio :41-60`

**Problema**

Não existe nenhuma regra ligando uma linha ao usuário logado. O schema já está preparado para isso: `pessoa.id_pessoa` é o próprio `auth.users.id` (linha 302), e as tabelas filhas têm `fk_pessoa_id_pessoa`. Falta escrever "só o dono vê e edita" usando o `auth.uid()`, que vem do `sub` do JWT.

**Trecho atual**

```sql
-- linhas 157-160 e 302
create table public.pessoa (
  id_pessoa uuid not null,
  nome character varying(150) not null,
  email character varying(150) not null,
  -- ...
);
alter table only public.pessoa add constraint pessoa_id_pessoa_fkey FOREIGN KEY (id_pessoa) REFERENCES auth.users(id) ON DELETE CASCADE;
-- e nenhuma política
```

**Como corrigir**

`pessoa`: o próprio cadastro. O INSERT também exige que o e-mail seja o mesmo da conta, lido do JWT.

<!-- migration:4 -->
```sql
create policy pessoa_select on public.pessoa
  for select to authenticated
  using (id_pessoa = (select auth.uid()) or (select private.is_admin()));

create policy pessoa_insert on public.pessoa
  for insert to authenticated
  with check (
    id_pessoa = (select auth.uid())
    and lower(email) = lower((select auth.jwt() ->> 'email'))
  );

create policy pessoa_update on public.pessoa
  for update to authenticated
  using (id_pessoa = (select auth.uid()))
  with check (id_pessoa = (select auth.uid()));
-- Sem política de DELETE: a pessoa sai junto com a conta (auth.users -> on delete cascade).
```

`telefones`, `dependente` e `dados_bancarios`: o mesmo modelo para toda tabela com `fk_pessoa_id_pessoa`. O `dados_bancarios` **depende do F03**, que cria a coluna.

<!-- migration:4 -->
```sql
-- ---------- telefones ----------
create policy telefones_select on public.telefones
  for select to authenticated
  using (fk_pessoa_id_pessoa = (select auth.uid()) or (select private.is_admin()));
create policy telefones_insert on public.telefones
  for insert to authenticated
  with check (fk_pessoa_id_pessoa = (select auth.uid()));
create policy telefones_update on public.telefones
  for update to authenticated
  using (fk_pessoa_id_pessoa = (select auth.uid()))
  with check (fk_pessoa_id_pessoa = (select auth.uid()));
create policy telefones_delete on public.telefones
  for delete to authenticated
  using (fk_pessoa_id_pessoa = (select auth.uid()));

-- ---------- dependente ----------
create policy dependente_select on public.dependente
  for select to authenticated
  using (fk_pessoa_id_pessoa = (select auth.uid()) or (select private.is_admin()));
create policy dependente_insert on public.dependente
  for insert to authenticated
  with check (fk_pessoa_id_pessoa = (select auth.uid()));
create policy dependente_update on public.dependente
  for update to authenticated
  using (fk_pessoa_id_pessoa = (select auth.uid()))
  with check (fk_pessoa_id_pessoa = (select auth.uid()));
create policy dependente_delete on public.dependente
  for delete to authenticated
  using (fk_pessoa_id_pessoa = (select auth.uid()));

-- ---------- dados_bancarios (coluna criada no F03) ----------
create policy dados_bancarios_select on public.dados_bancarios
  for select to authenticated
  using (fk_pessoa_id_pessoa = (select auth.uid()) or (select private.is_admin()));
create policy dados_bancarios_insert on public.dados_bancarios
  for insert to authenticated
  with check (fk_pessoa_id_pessoa = (select auth.uid()));
create policy dados_bancarios_update on public.dados_bancarios
  for update to authenticated
  using (fk_pessoa_id_pessoa = (select auth.uid()))
  with check (fk_pessoa_id_pessoa = (select auth.uid()));
create policy dados_bancarios_delete on public.dados_bancarios
  for delete to authenticated
  using (fk_pessoa_id_pessoa = (select auth.uid()));
```

`atleta` e `auxilio`. O atleta não tem DELETE, porque os documentos ficam guardados para a análise. O auxílio só pode ser editado pelo dono enquanto estiver `Pendente`. O status em si é protegido pelo trigger do F11. A competição escolhida precisa ser uma que o usuário enxerga: a subconsulta passa pela RLS de `competicao`. A conta bancária é garantida pela FK composta do F03.

<!-- migration:4 -->
```sql
-- ---------- atleta ----------
create policy atleta_select on public.atleta
  for select to authenticated
  using (fk_pessoa_id_pessoa = (select auth.uid()) or (select private.is_admin()));
create policy atleta_insert on public.atleta
  for insert to authenticated
  with check (fk_pessoa_id_pessoa = (select auth.uid()));
create policy atleta_update on public.atleta
  for update to authenticated
  using (fk_pessoa_id_pessoa = (select auth.uid()))
  with check (fk_pessoa_id_pessoa = (select auth.uid()));

-- ---------- auxilio ----------
create policy auxilio_select on public.auxilio
  for select to authenticated
  using (fk_pessoa_id_pessoa = (select auth.uid()) or (select private.is_admin()));

create policy auxilio_insert on public.auxilio
  for insert to authenticated
  with check (
    fk_pessoa_id_pessoa = (select auth.uid())
    and (
      auxilio.fk_competicao_id_competicao is null
      or exists (select 1 from public.competicao c
                 where c.id_competicao = auxilio.fk_competicao_id_competicao)
    )
  );

create policy auxilio_update on public.auxilio
  for update to authenticated
  using (
    (fk_pessoa_id_pessoa = (select auth.uid()) and status_auxilio = 'Pendente')
    or (select private.is_admin())
  )
  with check (
    (
      fk_pessoa_id_pessoa = (select auth.uid())
      and (
        auxilio.fk_competicao_id_competicao is null
        or exists (select 1 from public.competicao c
                   where c.id_competicao = auxilio.fk_competicao_id_competicao)
      )
    )
    or (select private.is_admin())
  );
-- Sem DELETE: pedido de auxílio é registro público/financeiro.
```

**Como verificar:** o teste da seção 6. Logado como A, `select * from public.pessoa` devolve uma linha só, e inserir telefone para B dá `new row violates row-level security policy`.

---

### F03 — Tabelas sem dono identificável ou com dono opcional

**Severidade:** Crítica · **Onde:** `dados_bancarios :90-99`, `auxilio.fk_pessoa_id_pessoa :59`, `prestacao_contas :176-183`, `endereco :117-119`, `competicao :73-74`, FKs `:287` e `:292`

**Problema**

- **`dados_bancarios` não tem ligação com a pessoa.** O dono só é descoberto indiretamente, por um `auxilio` que aponte para a conta. Uma conta cadastrada antes do auxílio não tem dono, e não dá para escrever "só o dono vê". Pior: **nada impede que o auxílio de A aponte para a conta bancária de B**, e isso é desvio de pagamento.
- **`auxilio.fk_pessoa_id_pessoa` aceita nulo.** Um auxílio sem dono fica invisível para todo mundo menos o admin, e cria a tentação de escrever políticas com `is null`.
- **`prestacao_contas` não aponta para nada.** Ela só é ligada por meio dos comprovantes. Uma prestação sem comprovante não tem dono, e um comprovante do auxílio X pode ser pendurado na prestação do auxílio Y.
- **`endereco` e `competicao` são "polimórficas"**: o endereço pode ser de pessoa, de entidade ou de equipe, e a competição pode ser de atleta ou de equipe. Como todas as FKs são opcionais, uma linha pode ficar **sem dono nenhum** ou com **dois donos** ao mesmo tempo. No segundo caso, a política de um dos donos vaza a linha para o outro.
- **`equipe` não registra quem criou.** Sem isso, não existe como definir o primeiro líder.

**Trecho atual**

```sql
-- linhas 90-99: nenhuma coluna aponta para pessoa
create table public.dados_bancarios (
  id_dadobancario bigint generated always as identity not null,
  nome character varying(100) not null,
  banco character varying(50) not null,
  agencia character varying(10) not null,
  conta character varying(20) not null,
  nome_titular character varying(150) not null,
  cpf character(11) not null,
  rg character varying(20)
);

-- linha 59: dono opcional
  fk_pessoa_id_pessoa uuid

-- linha 287: FK simples, aceita conta de qualquer pessoa
alter table only public.auxilio add constraint fk_auxilio_dados_bancarios FOREIGN KEY (fk_dados_bancarios_id_dadobancario) REFERENCES dados_bancarios(id_dadobancario);

-- linhas 176-183: prestação de contas sem auxílio
create table public.prestacao_contas (
  id_prestacao_conta bigint generated always as identity not null,
  data_limite date,
  data_entrega date,
  relatorio_resultado text,
  status_prestacao_contas character varying(50),
  valor_total_gasto numeric(10,2)
);
```

**Como corrigir**

Aplique **antes das políticas**. Os `update` preenchem as linhas que já existem. Se sobrar alguma linha sem dono, o `set not null` falha, e isso é de propósito: resolva essas linhas à mão. O primeiro bloco `do $$` mostra o padrão idempotente da regra `schema-constraints` (o Postgres não tem `ADD CONSTRAINT IF NOT EXISTS`).

<!-- migration:2 -->
```sql
-- 3.1 dados_bancarios ganha um dono
alter table public.dados_bancarios add column if not exists fk_pessoa_id_pessoa uuid;

update public.dados_bancarios d
   set fk_pessoa_id_pessoa = a.fk_pessoa_id_pessoa
  from public.auxilio a
 where a.fk_dados_bancarios_id_dadobancario = d.id_dadobancario
   and d.fk_pessoa_id_pessoa is null;
alter table public.dados_bancarios alter column fk_pessoa_id_pessoa set not null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'fk_dados_bancarios_pessoa'
      and conrelid = 'public.dados_bancarios'::regclass
  ) then
    alter table public.dados_bancarios
      add constraint fk_dados_bancarios_pessoa
      foreign key (fk_pessoa_id_pessoa) references public.pessoa (id_pessoa) on delete cascade;
  end if;
end $$;

-- 3.2 todo auxílio tem dono
alter table public.auxilio alter column fk_pessoa_id_pessoa set not null;

-- 3.3 o auxílio só pode usar dados bancários DA MESMA pessoa (FK composta)
alter table public.dados_bancarios
  add constraint dados_bancarios_id_pessoa_key unique (id_dadobancario, fk_pessoa_id_pessoa);
alter table public.auxilio drop constraint fk_auxilio_dados_bancarios;
alter table public.auxilio
  add constraint fk_auxilio_dados_bancarios
  foreign key (fk_dados_bancarios_id_dadobancario, fk_pessoa_id_pessoa)
  references public.dados_bancarios (id_dadobancario, fk_pessoa_id_pessoa);

-- 3.4 prestação de contas pertence a UM auxílio
alter table public.prestacao_contas add column if not exists fk_auxilio_id_auxilio bigint;

update public.prestacao_contas p
   set fk_auxilio_id_auxilio = c.fk_auxilio_id_auxilio
  from public.comprovante c
 where c.fk_prestacao_de_contas_id_prestdecontas = p.id_prestacao_conta
   and p.fk_auxilio_id_auxilio is null;
alter table public.prestacao_contas alter column fk_auxilio_id_auxilio set not null;

alter table public.prestacao_contas
  add constraint fk_prestacao_auxilio
    foreign key (fk_auxilio_id_auxilio) references public.auxilio (id_auxilio),
  add constraint prestacao_contas_auxilio_key unique (fk_auxilio_id_auxilio),
  add constraint prestacao_contas_id_auxilio_key unique (id_prestacao_conta, fk_auxilio_id_auxilio);

-- o comprovante só entra na prestação de contas DO MESMO auxílio
alter table public.comprovante drop constraint fk_comprovante_prestacao;
alter table public.comprovante
  add constraint fk_comprovante_prestacao
  foreign key (fk_prestacao_de_contas_id_prestdecontas, fk_auxilio_id_auxilio)
  references public.prestacao_contas (id_prestacao_conta, fk_auxilio_id_auxilio);

-- 3.5 tabelas "polimórficas": exatamente um dono por linha
alter table public.endereco
  add constraint endereco_um_dono check (
    num_nonnulls(fk_pessoa_id_pessoa, fk_entidade_desportiva_id_entidade_desportiva, fk_equipe_id_equipe) = 1
  );
alter table public.competicao
  add constraint competicao_um_dono check (
    num_nonnulls(fk_atleta_id_atleta, fk_equipe_id_equipe) = 1
  );

-- 3.6 equipe registra quem criou (o criador vira líder automaticamente: ver F04)
alter table public.equipe
  add column if not exists criado_por uuid default auth.uid()
  references public.pessoa (id_pessoa) on delete set null;
```

> Por que FK composta? A FK `(fk_dados_bancarios_id_dadobancario, fk_pessoa_id_pessoa)` só aceita uma conta cujo dono seja **o mesmo dono do auxílio**. Quem garante a regra é o banco, sem subconsulta na política e sem depender do backend.
>
> **Decisão de negócio pendente:** confirme se uma competição é sempre de **exatamente um** atleta **ou** de uma equipe (é o que o `competicao_um_dono` assume). Se a Secretaria cadastrar competições "gerais", o modelo muda.

**Como verificar**

```sql
-- nada deve sobrar sem dono antes de aplicar
select count(*) from public.auxilio where fk_pessoa_id_pessoa is null;
select count(*) from public.endereco
 where num_nonnulls(fk_pessoa_id_pessoa, fk_entidade_desportiva_id_entidade_desportiva, fk_equipe_id_equipe) <> 1;
select count(*) from public.competicao where num_nonnulls(fk_atleta_id_atleta, fk_equipe_id_equipe) <> 1;
```

Depois de aplicar, A tentar criar um auxílio com a conta de B dá `violates foreign key constraint "fk_auxilio_dados_bancarios"`.

---

### F04 — Tabelas com dono indireto, sem helpers seguros

**Severidade:** Crítica · **Onde:** `comprovante :77-88`, `prestacao_contas :176-183`, `competicao :62-75`, `entidade_desportiva :122-129`, `equipe :131-138`, `equipe_pessoa :140-145`, `endereco :108-120`

**Problema**

O dono dessas linhas está a um ou dois JOINs de distância: comprovante → auxílio → pessoa, competição → atleta → pessoa, e assim por diante. Escrever a política com subconsultas em tabelas que **também** têm RLS causa dois problemas. Primeiro, fica lento, porque cada linha dispara outra consulta com outra política. Segundo, em `equipe_pessoa`, uma política que consulta a própria tabela dá **`infinite recursion detected in policy`**.

A solução da regra `security-rls-performance` são funções helper `SECURITY DEFINER`. Elas leem as tabelas sem passar pela RLS, e por isso precisam obedecer às regras abaixo:

- moram num schema **não exposto** (`private`);
- **sempre comparam com `auth.uid()` por dentro**: nunca recebem o id do usuário como parâmetro;
- usam `set search_path = ''` e nomes completos (`public.tabela`);
- têm o `EXECUTE` revogado de `public` e `anon`. Elas precisam do `EXECUTE` para `authenticated`, porque é o usuário quem executa a política.

**Trecho atual**

```sql
-- linhas 77-80: o comprovante só sabe o auxílio
create table public.comprovante (
  id_comprovante bigint generated always as identity not null,
  fk_auxilio_id_auxilio bigint not null,
  fk_prestacao_de_contas_id_prestdecontas bigint,
  -- ...
);
-- linhas 140-145: membros da equipe
create table public.equipe_pessoa (
  id_equipe_pessoa bigint generated always as identity not null,
  lider boolean,
  fk_pessoa_id_pessoa uuid not null,
  fk_equipe_id_equipe bigint not null
);
-- e nenhuma função de apoio além de private.is_admin()
```

**Como corrigir**

Primeiro os helpers e o trigger "quem cria a equipe vira líder". Sem esse trigger, ninguém consegue inserir o primeiro membro, porque só um líder pode inserir em `equipe_pessoa`.

<!-- migration:3 -->
```sql
create or replace function private.eh_dono_atleta(p_id_atleta bigint)
 returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.atleta
    where id_atleta = p_id_atleta
      and fk_pessoa_id_pessoa = (select auth.uid())
  );
$$;

create or replace function private.eh_dono_auxilio(p_id_auxilio bigint)
 returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.auxilio
    where id_auxilio = p_id_auxilio
      and fk_pessoa_id_pessoa = (select auth.uid())
  );
$$;

create or replace function private.eh_dono_entidade(p_id_entidade bigint)
 returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.entidade_desportiva e
    join public.atleta a on a.id_atleta = e.fk_atleta_id_atleta
    where e.id_entdesportiva = p_id_entidade
      and a.fk_pessoa_id_pessoa = (select auth.uid())
  );
$$;

create or replace function private.eh_membro_equipe(p_id_equipe bigint)
 returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.equipe_pessoa
    where fk_equipe_id_equipe = p_id_equipe
      and fk_pessoa_id_pessoa = (select auth.uid())
  );
$$;

create or replace function private.eh_lider_equipe(p_id_equipe bigint)
 returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.equipe_pessoa
    where fk_equipe_id_equipe = p_id_equipe
      and fk_pessoa_id_pessoa = (select auth.uid())
      and lider is true
  );
$$;

revoke execute on function
  private.eh_dono_atleta(bigint), private.eh_dono_auxilio(bigint), private.eh_dono_entidade(bigint),
  private.eh_membro_equipe(bigint), private.eh_lider_equipe(bigint)
from public, anon;
grant execute on function
  private.eh_dono_atleta(bigint), private.eh_dono_auxilio(bigint), private.eh_dono_entidade(bigint),
  private.eh_membro_equipe(bigint), private.eh_lider_equipe(bigint)
to authenticated;

-- Quem cria a equipe vira líder automaticamente
create or replace function private.equipe_adiciona_lider()
 returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.criado_por is not null then
    insert into public.equipe_pessoa (lider, fk_pessoa_id_pessoa, fk_equipe_id_equipe)
    values (true, new.criado_por, new.id_equipe);
  end if;
  return null;
end;
$$;
revoke execute on function private.equipe_adiciona_lider() from public, anon, authenticated, service_role;

create trigger equipe_adiciona_lider
  after insert on public.equipe
  for each row execute function private.equipe_adiciona_lider();
```

Depois, as políticas:

<!-- migration:4 -->
```sql
-- ---------- comprovante (dono = dono do auxílio) ----------
create policy comprovante_select on public.comprovante
  for select to authenticated
  using (private.eh_dono_auxilio(fk_auxilio_id_auxilio) or (select private.is_admin()));
create policy comprovante_insert on public.comprovante
  for insert to authenticated
  with check (private.eh_dono_auxilio(fk_auxilio_id_auxilio));
create policy comprovante_update on public.comprovante
  for update to authenticated
  using (
    (private.eh_dono_auxilio(fk_auxilio_id_auxilio) and status_comprovante = 'Pendente')
    or (select private.is_admin())
  )
  with check (private.eh_dono_auxilio(fk_auxilio_id_auxilio) or (select private.is_admin()));
create policy comprovante_delete on public.comprovante
  for delete to authenticated
  using (private.eh_dono_auxilio(fk_auxilio_id_auxilio) and status_comprovante = 'Pendente');

-- ---------- prestacao_contas (dono = dono do auxílio; coluna nova do F03) ----------
create policy prestacao_contas_select on public.prestacao_contas
  for select to authenticated
  using (private.eh_dono_auxilio(fk_auxilio_id_auxilio) or (select private.is_admin()));
create policy prestacao_contas_insert on public.prestacao_contas
  for insert to authenticated
  with check (private.eh_dono_auxilio(fk_auxilio_id_auxilio));
create policy prestacao_contas_update on public.prestacao_contas
  for update to authenticated
  using (
    (private.eh_dono_auxilio(fk_auxilio_id_auxilio) and status_prestacao_contas = 'Pendente')
    or (select private.is_admin())
  )
  with check (private.eh_dono_auxilio(fk_auxilio_id_auxilio) or (select private.is_admin()));

-- ---------- competicao (do atleta ou da equipe) ----------
create policy competicao_select on public.competicao
  for select to authenticated
  using (
    private.eh_dono_atleta(fk_atleta_id_atleta)
    or private.eh_membro_equipe(fk_equipe_id_equipe)
    or (select private.is_admin())
  );
create policy competicao_insert on public.competicao
  for insert to authenticated
  with check (private.eh_dono_atleta(fk_atleta_id_atleta) or private.eh_lider_equipe(fk_equipe_id_equipe));
create policy competicao_update on public.competicao
  for update to authenticated
  using (private.eh_dono_atleta(fk_atleta_id_atleta) or private.eh_lider_equipe(fk_equipe_id_equipe))
  with check (private.eh_dono_atleta(fk_atleta_id_atleta) or private.eh_lider_equipe(fk_equipe_id_equipe));
create policy competicao_delete on public.competicao
  for delete to authenticated
  using (private.eh_dono_atleta(fk_atleta_id_atleta) or private.eh_lider_equipe(fk_equipe_id_equipe));

-- ---------- entidade_desportiva (do atleta) ----------
create policy entidade_desportiva_select on public.entidade_desportiva
  for select to authenticated
  using (private.eh_dono_atleta(fk_atleta_id_atleta) or (select private.is_admin()));
create policy entidade_desportiva_insert on public.entidade_desportiva
  for insert to authenticated
  with check (private.eh_dono_atleta(fk_atleta_id_atleta));
create policy entidade_desportiva_update on public.entidade_desportiva
  for update to authenticated
  using (private.eh_dono_atleta(fk_atleta_id_atleta))
  with check (private.eh_dono_atleta(fk_atleta_id_atleta));
create policy entidade_desportiva_delete on public.entidade_desportiva
  for delete to authenticated
  using (private.eh_dono_atleta(fk_atleta_id_atleta));

-- ---------- equipe ----------
create policy equipe_select on public.equipe
  for select to authenticated
  using (
    criado_por = (select auth.uid())
    or private.eh_membro_equipe(id_equipe)
    or (select private.is_admin())
  );
create policy equipe_insert on public.equipe
  for insert to authenticated
  with check (criado_por = (select auth.uid()));
create policy equipe_update on public.equipe
  for update to authenticated
  using (private.eh_lider_equipe(id_equipe))
  with check (private.eh_lider_equipe(id_equipe));

-- ---------- equipe_pessoa ----------
create policy equipe_pessoa_select on public.equipe_pessoa
  for select to authenticated
  using (
    fk_pessoa_id_pessoa = (select auth.uid())
    or private.eh_membro_equipe(fk_equipe_id_equipe)
    or (select private.is_admin())
  );
create policy equipe_pessoa_insert on public.equipe_pessoa
  for insert to authenticated
  with check (private.eh_lider_equipe(fk_equipe_id_equipe));
create policy equipe_pessoa_update on public.equipe_pessoa
  for update to authenticated
  using (private.eh_lider_equipe(fk_equipe_id_equipe))
  with check (private.eh_lider_equipe(fk_equipe_id_equipe));
create policy equipe_pessoa_delete on public.equipe_pessoa
  for delete to authenticated
  using (private.eh_lider_equipe(fk_equipe_id_equipe) or fk_pessoa_id_pessoa = (select auth.uid()));

-- ---------- endereco (da pessoa, da equipe ou da entidade) ----------
create policy endereco_select on public.endereco
  for select to authenticated
  using (
    fk_pessoa_id_pessoa = (select auth.uid())
    or private.eh_membro_equipe(fk_equipe_id_equipe)
    or private.eh_dono_entidade(fk_entidade_desportiva_id_entidade_desportiva)
    or (select private.is_admin())
  );
create policy endereco_insert on public.endereco
  for insert to authenticated
  with check (
    fk_pessoa_id_pessoa = (select auth.uid())
    or private.eh_lider_equipe(fk_equipe_id_equipe)
    or private.eh_dono_entidade(fk_entidade_desportiva_id_entidade_desportiva)
  );
create policy endereco_update on public.endereco
  for update to authenticated
  using (
    fk_pessoa_id_pessoa = (select auth.uid())
    or private.eh_lider_equipe(fk_equipe_id_equipe)
    or private.eh_dono_entidade(fk_entidade_desportiva_id_entidade_desportiva)
  )
  with check (
    fk_pessoa_id_pessoa = (select auth.uid())
    or private.eh_lider_equipe(fk_equipe_id_equipe)
    or private.eh_dono_entidade(fk_entidade_desportiva_id_entidade_desportiva)
  );
create policy endereco_delete on public.endereco
  for delete to authenticated
  using (
    fk_pessoa_id_pessoa = (select auth.uid())
    or private.eh_lider_equipe(fk_equipe_id_equipe)
    or private.eh_dono_entidade(fk_entidade_desportiva_id_entidade_desportiva)
  );
```

> Por que `equipe_select` aceita `criado_por = auth.uid()`? Com `insert ... returning` (que o supabase-js usa quando você encadeia `.select()`), o Postgres confere a política de SELECT **antes** de o trigger inserir o líder. Sem essa condição, o criador recebe erro de RLS ao criar a própria equipe.
>
> **Decisão de negócio pendente:** do jeito que está, um líder adiciona qualquer pessoa à equipe pelo `id`, sem o aceite dela. Se for preciso o aceite, crie uma tabela de convites.

**Como verificar:** logado como A, criar uma equipe com `returning` funciona, e A aparece como líder. B não vê a equipe de A. Um `select` em `equipe_pessoa` não dá erro de recursão.

---

### F05 — Tabelas de domínio e a tabela `admins`

**Severidade:** Alta · **Onde:** `escolaridade :147-150`, `nacionalidade :152-155`, `admins :23-26`

**Problema**

As listas do formulário não são dados pessoais e podem ser lidas por qualquer um. Hoje, porém, ninguém consegue ler, e não há regra para quem pode escrever. Já a tabela `admins` decide quem tem acesso a **todos** os cadastros, e por isso nunca pode ser lida nem alterada pela API.

**Trecho atual**

```sql
-- linhas 147-155
create table public.escolaridade (
  id_escolaridade bigint generated always as identity not null,
  descricao character varying(50) not null
);
create table public.nacionalidade (
  id_nacionalidade bigint generated always as identity not null,
  nacionalidade character varying(50) not null
);
```

**Como corrigir**

O `using (true)` é aceitável **só aqui**. O comentário `lint:permitir-using-true` é para a regra de lint sugerida no F16.

<!-- migration:4 -->
```sql
-- lint:permitir-using-true  (tabelas de domínio, sem dado pessoal)
create policy escolaridade_select on public.escolaridade
  for select to anon, authenticated
  using (true);
create policy escolaridade_insert on public.escolaridade
  for insert to authenticated
  with check ((select private.is_admin()));
create policy escolaridade_update on public.escolaridade
  for update to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));
create policy escolaridade_delete on public.escolaridade
  for delete to authenticated
  using ((select private.is_admin()));

create policy nacionalidade_select on public.nacionalidade
  for select to anon, authenticated
  using (true);
create policy nacionalidade_insert on public.nacionalidade
  for insert to authenticated
  with check ((select private.is_admin()));
create policy nacionalidade_update on public.nacionalidade
  for update to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));
create policy nacionalidade_delete on public.nacionalidade
  for delete to authenticated
  using ((select private.is_admin()));

-- public.admins: de propósito SEM política e SEM grant para anon/authenticated.
-- private.is_admin() é SECURITY DEFINER e consegue ler a tabela mesmo assim.
```

**Como verificar:** como `anon`, `select * from public.escolaridade` funciona, e `select * from public.admins` dá `permission denied`.

---

### F06 — Senha de usuário em tabela própria (fora do Supabase Auth)

**Severidade:** Crítica (se for implementado) · **Onde:** hoje **não existe** coluna de senha no schema, e nenhuma senha aparece no repositório ou no histórico do git. O risco é o plano de guardar a senha dos atletas e servidores numa tabela própria. As telas da branch `frontend-yasmin` pedem "CPF ou e-mail + senha" (atleta) e "e-mail institucional + senha" (Secretaria).

**Problema**

1. **Quebra a RLS inteira.** O `auth.uid()` lê o `sub` do **JWT emitido pelo Supabase Auth**. Um login feito "na mão", comparando a senha numa tabela, não gera esse JWT. Sobram duas saídas, ambas péssimas: usar o `service_role` para tudo (sem RLS), ou gerar JWT na mão com o JWT secret do projeto, que é o segredo mais crítico que existe.
2. **Hash fraco.** O comum é aparecer `md5()`/`sha256()` sem salt, ou um `crypt()` com custo baixo. O Supabase Auth usa bcrypt e ninguém da equipe precisa tocar nisso.
3. **Força bruta e enumeração.** Uma função `public.login(cpf, senha)` vira `POST /rest/v1/rpc/login`, aberta para o `anon`, sem limite de tentativas. Ela também responde "esse CPF existe?".
4. **Perde de graça:** confirmação de e-mail, "esqueci minha senha", MFA (necessário no F10), limite de tentativas, CAPTCHA, revogação de sessão e refresh token.
5. **LGPD:** um vazamento dessa tabela expõe senhas que as pessoas reutilizam em outros serviços.

**Exemplo do que NÃO fazer**

```sql
-- NÃO FAÇA ISTO
alter table public.pessoa add column senha text;

create function public.login(p_cpf text, p_senha text)
returns boolean language sql security definer as $$
  select exists (select 1 from public.pessoa where cpf = p_cpf and senha = md5(p_senha));
$$;
```

**Como corrigir**

- **O schema já está pronto para o Supabase Auth:** `pessoa.id_pessoa → auth.users(id)` (linha 302). A senha fica **só** em `auth.users.encrypted_password` (bcrypt), que a API não expõe.
- **Cadastro:** o backend chama `signUp`. Depois do login, grava `pessoa` com o cliente do usuário, e a política `pessoa_insert` do F02 exige `id = auth.uid()` e o e-mail igual ao da conta.
- **Login por CPF:** só o backend traduz CPF em e-mail, e a resposta é **sempre a mesma** para CPF inexistente e para senha errada. Exemplo com os helpers que já existem em `backend/http.js` e `backend/db/supabase.js`:

```js
// functions/api/login.js (exemplo)
import { json, erro, lerJson } from '../../backend/http.js';
import { clientePublico, clienteAdmin } from '../../backend/db/supabase.js';

const loginInvalido = () => erro(401, 'LOGIN_INVALIDO', 'CPF/e-mail ou senha inválidos.');

export async function onRequestPost({ request, env }) {
  const corpo = await lerJson(request);
  const login = String(corpo?.login ?? '').trim();
  const senha = String(corpo?.senha ?? '');
  if (!login || !senha) return loginInvalido();

  let email = login;
  const cpf = login.replace(/\D/g, '');
  if (!login.includes('@') && cpf.length === 11) {
    // Só o backend faz CPF -> e-mail. NUNCA crie uma RPC pública para isso.
    const { data } = await clienteAdmin(env).from('pessoa').select('email').eq('cpf', cpf).maybeSingle();
    if (!data) return loginInvalido(); // mesma resposta da senha errada
    email = data.email;
  }

  const { data, error } = await clientePublico(env).auth.signInWithPassword({ email, password: senha });
  if (error) return loginInvalido();

  return json(200, {
    access_token: data.session.access_token,
    refresh_token: data.session.refresh_token,
    expires_at: data.session.expires_at,
  });
}
```

> A diferença de tempo entre "CPF não existe" (resposta rápida) e "senha errada" (o bcrypt é lento) ainda pode revelar se o CPF existe. Limite de tentativas e CAPTCHA reduzem bastante esse risco.

- **Configurações do Auth no painel** (os nomes dos menus podem variar um pouco):
  - *Authentication → Providers → Email*: **confirmar e-mail** ligado, **mudança de e-mail segura** ligada, **tamanho mínimo de senha ≥ 8** e exigência de **letras e números** (o front já promete isso). Ligue a **proteção contra senhas vazadas** se o plano tiver.
  - *Proteção contra ataques/bots*: **CAPTCHA** (Cloudflare Turnstile ou hCaptcha) no cadastro, no login e na recuperação de senha. Revise os **rate limits**.
  - **Login anônimo desligado** (veja o F09).
  - Admins (Secretaria) entram por **convite** (`auth.admin.inviteUserByEmail`), nunca pelo cadastro público.
- **Se já houver senhas numa tabela** (protótipo ou sistema antigo): crie os usuários com `supabase.auth.admin.createUser`. O Auth aceita importar hash bcrypt pelo campo `password_hash` (confira na documentação da versão do supabase-js). Se o hash não for bcrypt, force a redefinição de senha. Depois, `alter table ... drop column senha` numa migration.
- **Lint:** a regra sugerida no F16 reprova qualquer coluna `senha`/`password` em migration.

**Como verificar**

```sql
-- não pode existir coluna de senha fora do schema auth
select table_schema, table_name, column_name
from information_schema.columns
where column_name ~* '(senha|password|passwd)'
  and table_schema not in ('auth', 'pg_catalog', 'information_schema');
```

---

### F07 — GRANTs perigosos para `anon` e `authenticated` (e `service_role` sem DML)

**Severidade:** Alta · **Onde:** `supabase/migrations/20261116231252_schema_inicial.sql:330-423`

**Problema**

A migration revoga tudo e depois devolve justamente os privilégios **mais perigosos**, para os papéis da API:

- **`TRUNCATE`** apaga todas as linhas de uma vez e **não passa pela RLS**: nenhuma política é consultada.
- **`TRIGGER`** permite criar triggers na tabela. Um trigger roda em toda escrita de **qualquer** usuário e pode copiar os dados para outro lugar.
- **`REFERENCES`** permite criar uma FK que aponta para a tabela. Isso serve de "oráculo": tentar inserir um CPF e ver se dá erro de FK revela se ele existe.
- **`MAINTAIN`** (Postgres 17) permite `VACUUM`, `ANALYZE`, `REINDEX`, `CLUSTER`, `REFRESH MATERIALIZED VIEW` e `LOCK TABLE`. Um `LOCK ... ACCESS EXCLUSIVE` trava a tabela para todo mundo, o que é negação de serviço.

Hoje o PostgREST não oferece esses comandos, então eles não podem ser disparados pela API. Mas basta uma função `security invoker` com SQL dinâmico, uma extensão nova ou qualquer caminho futuro de SQL arbitrário para isso virar um desastre. A regra `security-privileges` (menor privilégio) diz para dar **só o que é usado**.

Além disso, o **`service_role` não tem SELECT/INSERT/UPDATE/DELETE em nenhuma tabela**, então o `clienteAdmin` do backend leva `permission denied` hoje. O risco é alguém "consertar" isso com um `grant all ... to anon, authenticated, service_role`.

**Trecho atual**

```sql
-- linhas 334-339 (o mesmo padrão se repete até a linha 423 em 15 tabelas)
revoke all on table public.atleta from anon;
grant maintain, references, trigger, truncate on table public.atleta to anon;
revoke all on table public.atleta from authenticated;
grant maintain, references, trigger, truncate on table public.atleta to authenticated;
revoke all on table public.atleta from service_role;
grant maintain, references, trigger, truncate on table public.atleta to service_role;
```

**Como corrigir**

O GRANT diz **qual comando** o papel pode usar. A política de RLS diz **quais linhas**. Os dois são necessários.

<!-- migration:1 -->
```sql
-- 1) Tira TUDO de anon e authenticated (inclui TRUNCATE, TRIGGER, REFERENCES e MAINTAIN)
revoke all on table
  public.admins, public.atleta, public.auxilio, public.competicao, public.comprovante,
  public.dados_bancarios, public.dependente, public.endereco, public.entidade_desportiva,
  public.equipe, public.equipe_pessoa, public.escolaridade, public.nacionalidade,
  public.pessoa, public.prestacao_contas, public.telefones
from anon, authenticated;

-- 2) service_role (backend com a SUPABASE_SECRET_KEY): só ler/escrever linhas.
--    Ele IGNORA a RLS: o backend só pode usá-lo depois de confirmar que quem chama é admin.
revoke all on table
  public.admins, public.atleta, public.auxilio, public.competicao, public.comprovante,
  public.dados_bancarios, public.dependente, public.endereco, public.entidade_desportiva,
  public.equipe, public.equipe_pessoa, public.escolaridade, public.nacionalidade,
  public.pessoa, public.prestacao_contas, public.telefones
from service_role;
grant select, insert, update, delete on table
  public.admins, public.atleta, public.auxilio, public.competicao, public.comprovante,
  public.dados_bancarios, public.dependente, public.endereco, public.entidade_desportiva,
  public.equipe, public.equipe_pessoa, public.escolaridade, public.nacionalidade,
  public.pessoa, public.prestacao_contas, public.telefones
to service_role;

-- 3) authenticated: só os comandos que alguma política vai liberar
grant select, insert, update, delete on table
  public.telefones, public.dependente, public.dados_bancarios, public.endereco,
  public.comprovante, public.competicao, public.entidade_desportiva
to authenticated;
grant select, insert, update on table
  public.atleta, public.auxilio, public.prestacao_contas
to authenticated;
grant select, insert on table public.pessoa, public.equipe to authenticated;  -- UPDATE por coluna: ver F12
grant update (nome_equipe, razao_social, telefone, email, termo_compromisso) on table public.equipe to authenticated;
grant select, insert, delete on table public.equipe_pessoa to authenticated;
grant update (lider) on table public.equipe_pessoa to authenticated;

-- 4) Tabelas de domínio: leitura para todos, escrita só admin (a política decide)
grant select on table public.escolaridade, public.nacionalidade to anon, authenticated;
grant insert, update, delete on table public.escolaridade, public.nacionalidade to authenticated;

-- public.admins: NENHUM grant para anon/authenticated.
```

> Não é preciso dar `USAGE` nas sequências: as PKs são `generated always as identity`, e o insert funciona sem grant na sequência (isso foi testado).

**Como verificar:** rode a consulta 2 da seção 3. `anon` deve aparecer só em `escolaridade`/`nacionalidade` com `SELECT`. Nenhum papel da API pode ter `TRUNCATE`, `TRIGGER`, `REFERENCES` ou `MAINTAIN`.

---

### F08 — Privilégios padrão e o schema `private`

**Severidade:** Alta · **Onde:** `supabase/migrations/20261116231252_schema_inicial.sql:17` (`create schema if not exists "private";`). Os privilégios padrão do Supabase não aparecem no repositório.

**Problema**

- O Supabase configura `alter default privileges` para que **toda tabela, sequência e função nova** em `public` nasça com acesso total para `anon`, `authenticated` e `service_role`. O event trigger `ensure_rls` liga a RLS na tabela nova, mas **não mexe nos grants**. Para funções é pior: **toda função nova em `public` vira `POST /rest/v1/rpc/<nome>` aberta para o `anon`**, inclusive as `SECURITY DEFINER`, que ignoram a RLS.
- O `db:pull` não captura `pg_default_acl` (F16), então essa configuração é invisível no repositório.
- As políticas vão chamar `private.is_admin()` e os helpers do F04, e **quem executa a política é o próprio usuário**. Sem `USAGE` no schema `private`, toda consulta dá `permission denied for schema private`.

**Trecho atual**

```sql
-- linha 17: schema criado, mas sem grant de uso
create schema if not exists "private";
-- e nenhum "alter default privileges" no arquivo
```

**Como corrigir**

<!-- migration:1 -->
```sql
-- Tabelas, sequências e funções criadas DAQUI PRA FRENTE pelo postgres
-- não nascem abertas para a API: cada migration concede o que precisar.
alter default privileges for role postgres in schema public
  revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke all on functions from anon, authenticated;
-- O Postgres dá EXECUTE para PUBLIC em toda função nova; isso tira o padrão global.
alter default privileges for role postgres
  revoke execute on functions from public;

-- As políticas chamam funções do schema private: authenticated precisa de USAGE.
-- Isso NÃO expõe o schema na API (ele continua fora de "Exposed schemas").
grant usage on schema private to authenticated;
```

> Confira em *Project Settings → Data API → Exposed schemas* que **`private` não está na lista**. Só `public` (e `graphql_public`, se usarem GraphQL) devem estar.

**Como verificar:** rode a consulta 4 da seção 3, que não deve mais listar `anon`/`authenticated` nas linhas de `postgres`/`public`. Teste também: crie uma tabela de teste numa transação, confira na consulta 2 que ela não tem grant para `anon` e dê `rollback`.

---

### F09 — JWT e autenticação não configurados

**Severidade:** Alta · **Onde:** `backend/db/supabase.js:28-33` (o `clienteDoUsuario` aceita qualquer string como token), `functions/api/` (nenhuma rota lê ou valida o token) e a migration (nenhuma política usa `auth.uid()`/`auth.jwt()`)

**Problema**

1. **Nenhuma rota valida o JWT.** Quando as rotas forem escritas, o erro clássico é decodificar o token com `atob`/`jwt-decode` e confiar no `sub` **sem verificar a assinatura**. Assim, qualquer pessoa forja um token com o id de outra.
2. **As políticas não usam o JWT** (F01/F02).
3. **Chaves:** o projeto já usa `sb_publishable_...`/`sb_secret_...`, o que é bom. Falta migrar para as **JWT Signing Keys assimétricas**. Com elas, os tokens são assinados com uma chave privada que só o Supabase tem, o backend verifica com a chave pública (JWKS) sem chamar o Auth, e o **JWT secret legado (HS256) pode ser revogado**: quem tiver o secret antigo deixa de conseguir forjar tokens.
4. **`user_metadata` é editável pelo próprio usuário** (`supabase.auth.updateUser({ data: { role: 'admin' } })`). Nunca use `auth.jwt() -> 'user_metadata'` em política. Papel vem de tabela (`admins`) ou de `app_metadata`.
5. **Usuários anônimos:** se alguém ligar "Anonymous sign-ins" no Auth, o anônimo também recebe o papel `authenticated` e passaria por todas as políticas.
6. **Validade do token:** o padrão é 1 hora. Não aumente. A rotação de refresh token deve ficar ligada.

**Trecho atual**

```js
// backend/db/supabase.js:28-33: o token é repassado sem nenhuma verificação
export function clienteDoUsuario(env, accessToken) {
  return createClient(exigir(env, 'SUPABASE_URL'), exigir(env, 'SUPABASE_PUBLISHABLE_KEY'), {
    ...OPCOES_SERVIDOR,
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
}
```

**Como corrigir**

**1. Validar o token no backend** com `auth.getClaims()`. Com as chaves assimétricas, ele verifica a assinatura localmente pelo JWKS. Com a chave legada, ele consulta o Auth.

```js
// backend/auth.js (novo)
import { clientePublico, clienteDoUsuario } from './db/supabase.js';

/** Devolve { id, claims, db } ou null. `db` é o cliente do usuário: a RLS se aplica. */
export async function autenticar(request, env) {
  const cabecalho = request.headers.get('Authorization') ?? '';
  const token = cabecalho.startsWith('Bearer ') ? cabecalho.slice(7) : null;
  if (!token) return null;

  const { data, error } = await clientePublico(env).auth.getClaims(token);
  if (error || !data?.claims?.sub) return null;

  return { id: data.claims.sub, claims: data.claims, db: clienteDoUsuario(env, token) };
}
```

```js
// functions/api/meu-cadastro.js (exemplo de uso)
import { json, erro } from '../../backend/http.js';
import { autenticar } from '../../backend/auth.js';

export async function onRequestGet({ request, env }) {
  const usuario = await autenticar(request, env);
  if (!usuario) return erro(401, 'NAO_AUTENTICADO', 'Faça login novamente.');

  // Sem .eq('id_pessoa', ...): quem filtra é a RLS. Mesmo se esquecer, não vaza.
  const { data, error } = await usuario.db.from('pessoa').select('*').maybeSingle();
  if (error) return erro(500, 'ERRO_INTERNO', 'Erro inesperado.');
  return json(200, data);
}
```

Regra para o backend: **operação de usuário usa `usuario.db`** (com RLS). As operações de admin também usam `usuario.db`, porque as políticas já liberam o admin com `aal2`. O `clienteAdmin` (`service_role`) fica só para o que **nenhuma política cobre**: corrigir CPF, cadastrar admin e traduzir CPF em e-mail no login. Nesses casos, sempre **depois** de checar quem chama.

**2. No painel do Supabase** (os nomes dos menus podem variar):
- *Project Settings → JWT Keys*: migrar para chave assimétrica (ECC P-256) e, depois que tudo funcionar, **revogar o JWT secret legado**.
- *Project Settings → API Keys*: **desativar as chaves legadas `anon`/`service_role`**. Elas são JWTs assinados com o secret legado, e o projeto já usa as chaves novas.
- *Authentication*: manter a validade do JWT em ≤ 3600 s e a rotação de refresh token ligada; **login anônimo desligado**; **MFA (TOTP) habilitado** (veja o F10).

**3. Política restritiva contra usuário anônimo** (defesa extra caso alguém ligue o login anônimo). Políticas `as restrictive` são somadas com **AND** às outras:

<!-- migration:4 -->
```sql
do $$
declare
  t text;
begin
  foreach t in array array[
    'atleta', 'auxilio', 'competicao', 'comprovante', 'dados_bancarios', 'dependente',
    'endereco', 'entidade_desportiva', 'equipe', 'equipe_pessoa', 'pessoa',
    'prestacao_contas', 'telefones'
  ] loop
    execute format(
      'create policy %I on public.%I as restrictive for all to authenticated
         using ((select (auth.jwt() ->> ''is_anonymous'')::boolean) is not true)
         with check ((select (auth.jwt() ->> ''is_anonymous'')::boolean) is not true)',
      t || '_bloqueia_anonimo', t
    );
  end loop;
end $$;
```

**4. (Opcional) Custom Access Token Hook.** Coloca `app_role` no JWT para o **front** decidir que tela mostrar. A autorização no banco **continua** no `private.is_admin()`, porque o JWT só é atualizado na renovação do token (até 1 h de atraso para tirar o acesso de alguém).

<!-- migration:9 -->
```sql
-- lint:permitir-using-true  (leitura de admins só pelo papel interno do Auth)
create or replace function public.custom_access_token_hook(event jsonb)
 returns jsonb
 language plpgsql
 stable
 set search_path = ''
as $$
declare
  claims jsonb := event -> 'claims';
  papel text;
begin
  select case when exists (
           select 1 from public.admins where user_id = (event ->> 'user_id')::uuid
         ) then 'admin' else 'atleta' end
    into papel;
  claims := jsonb_set(claims, '{app_role}', to_jsonb(papel));
  return jsonb_set(event, '{claims}', claims);
end;
$$;

grant execute on function public.custom_access_token_hook(jsonb) to supabase_auth_admin;
revoke execute on function public.custom_access_token_hook(jsonb) from public, anon, authenticated, service_role;
grant select on table public.admins to supabase_auth_admin;
create policy admins_leitura_hook on public.admins
  for select to supabase_auth_admin
  using (true);
-- Depois: Authentication -> Hooks -> Customize Access Token -> escolher esta função.
```

**Como verificar:** uma requisição sem token, com token expirado ou com assinatura alterada recebe `401`. No SQL, os claims com `"is_anonymous": true` não enxergam nenhuma linha. Como `authenticated`, `select public.custom_access_token_hook('{}')` dá `permission denied`.

---

### F10 — Admin sem MFA e sem processo de cadastro

**Severidade:** Alta · **Onde:** `private.is_admin()`, linhas `:218-227`

**Problema**

A função em si está **bem escrita** e deve ser mantida: é `SECURITY DEFINER`, usa `search_path = ''`, fica no schema `private`, compara com `auth.uid()` por dentro e tem o EXECUTE revogado do `anon`. O problema é o que ela libera. Um admin enxerga **todos** os CPFs, contas bancárias, antecedentes criminais e dados de menores. Hoje basta a senha: um phishing contra um servidor da Secretaria significa vazamento total. Também não há processo definido para alguém virar ou deixar de ser admin.

**Trecho atual**

```sql
-- linhas 218-227
CREATE OR REPLACE FUNCTION private.is_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from public.admins where user_id = (select auth.uid())
  );
$function$;
```

**Como corrigir**

Exija MFA: o JWT de uma sessão que passou pelo segundo fator vem com `aal = 'aal2'`.

<!-- migration:3 -->
```sql
create or replace function private.is_admin()
 returns boolean
 language sql
 stable security definer
 set search_path = ''
as $$
  select exists (
           select 1 from public.admins where user_id = (select auth.uid())
         )
     and coalesce((select auth.jwt() ->> 'aal'), 'aal1') = 'aal2';
$$;

revoke execute on function private.is_admin() from public, anon, service_role;
grant execute on function private.is_admin() to authenticated;
```

> **Aplique junto com a tela de MFA.** Sem ela, os admins perdem os poderes. No front da Secretaria: `supabase.auth.mfa.enroll({ factorType: 'totp' })` no primeiro acesso e `supabase.auth.mfa.challengeAndVerify(...)` em todo login.

**Cadastro e remoção de admin**, só por SQL (migration de dados ou SQL Editor, com registro no PR) ou pelo backend com `service_role`. **Nunca pela API.**

```sql
insert into public.admins (user_id)
select id from auth.users where email = 'servidor@prefeitura.gov.br';

delete from public.admins
where user_id = (select id from auth.users where email = 'servidor@prefeitura.gov.br');
```

Tirar alguém da tabela corta o acesso **na hora**. É por isso que a autorização fica na tabela, e não num claim do JWT.

**Como verificar:** com claims `"aal":"aal1"`, um admin não consegue aprovar auxílio (0 linhas afetadas). Com `"aal":"aal2"`, consegue (testado).

---

### F11 — Trigger de status não ligado, com erro de digitação e sem cobrir UPDATE

**Severidade:** Alta · **Onde:** `private.forca_status_pendente()`, linhas `:199-216` (o erro de digitação está na linha 211). Não existe nenhum `create trigger` na migration nem no `schema.sql`.

**Problema**

1. **A função nunca roda.** Ela foi criada, mas não está ligada a nenhuma tabela. Assim que houver grant de INSERT, um atleta consegue criar um auxílio já com `status_auxilio = 'Aprovado'`.
2. **Erro de digitação:** `new.status_prestacao_contat`, quando a coluna real é `status_prestacao_contas`. Com `set check_function_bodies = false` (linha 197), o Postgres não reclama na criação. O erro só aparece na primeira prestação de contas: `record "new" has no field "status_prestacao_contat"`.
3. **Não protege o UPDATE.** Mesmo ligada a um trigger, a lógica só força `Pendente`. Num UPDATE, o usuário mudaria `Pendente → Aprovado`.
4. **Bloquearia o backend.** Com o `service_role`, o `auth.uid()` é nulo, então `is_admin()` dá falso e a função forçaria `Pendente`. A Secretaria não conseguiria aprovar pelo backend.
5. O status não tem `default` nem `not null`.

**Trecho atual**

```sql
-- linhas 199-216
CREATE OR REPLACE FUNCTION private.forca_status_pendente()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if not private.is_admin() then
    if tg_table_name = 'auxilio' then
      new.status_auxilio := 'Pendente';
    elsif tg_table_name = 'comprovante' then
      new.status_comprovante := 'Pendente';
    elsif tg_table_name = 'prestacao_contas' then
      new.status_prestacao_contat := 'Pendente';   -- <- coluna não existe
    end if;
  end if;
  return new;
end;
$function$;
-- ... e nenhum CREATE TRIGGER usando esta função
```

**Como corrigir**

<!-- migration:5 -->
```sql
-- Status sempre começa como 'Pendente' e nunca fica nulo
alter table public.auxilio alter column status_auxilio set default 'Pendente';
alter table public.comprovante alter column status_comprovante set default 'Pendente';
alter table public.prestacao_contas alter column status_prestacao_contas set default 'Pendente';

update public.auxilio set status_auxilio = 'Pendente' where status_auxilio is null;
update public.comprovante set status_comprovante = 'Pendente' where status_comprovante is null;
update public.prestacao_contas set status_prestacao_contas = 'Pendente' where status_prestacao_contas is null;

alter table public.auxilio alter column status_auxilio set not null;
alter table public.comprovante alter column status_comprovante set not null;
alter table public.prestacao_contas alter column status_prestacao_contas set not null;

-- Função corrigida: nome de coluna certo, cobre INSERT e UPDATE e libera o backend/migrations
create or replace function private.forca_status_pendente()
 returns trigger
 language plpgsql
 set search_path = ''
as $$
begin
  -- backend com secret key (service_role), migrations/painel (postgres) e admins podem mudar status
  if current_user in ('postgres', 'service_role') or (select private.is_admin()) then
    return new;
  end if;

  if tg_op = 'INSERT' then
    case tg_table_name
      when 'auxilio' then new.status_auxilio := 'Pendente';
      when 'comprovante' then new.status_comprovante := 'Pendente';
      when 'prestacao_contas' then new.status_prestacao_contas := 'Pendente';
      else null;
    end case;
  else  -- UPDATE: quem não é admin não muda o status
    case tg_table_name
      when 'auxilio' then new.status_auxilio := old.status_auxilio;
      when 'comprovante' then new.status_comprovante := old.status_comprovante;
      when 'prestacao_contas' then new.status_prestacao_contas := old.status_prestacao_contas;
      else null;
    end case;
  end if;
  return new;
end;
$$;

revoke execute on function private.forca_status_pendente() from public, anon, authenticated, service_role;

-- O que faltava: ligar a função às tabelas
create trigger auxilio_forca_status_pendente
  before insert or update on public.auxilio
  for each row execute function private.forca_status_pendente();
create trigger comprovante_forca_status_pendente
  before insert or update on public.comprovante
  for each row execute function private.forca_status_pendente();
create trigger prestacao_contas_forca_status_pendente
  before insert or update on public.prestacao_contas
  for each row execute function private.forca_status_pendente();
```

> Se houver outros campos que **só a Secretaria** define (por exemplo, `valor_auxilio` aprovado ou `prestacao_contas.data_limite`), proteja-os do mesmo jeito: no UPDATE, `new.campo := old.campo` para quem não é admin.

**Como verificar:** logado como A, `insert ... status_auxilio = 'Aprovado' returning status_auxilio` devolve `Pendente`, e `update ... set status_auxilio = 'Aprovado'` mantém `Pendente` (testado).

---

### F12 — Campos que o próprio usuário não deveria editar

**Severidade:** Alta · **Onde:** `pessoa :157-174` (`email :160`, `cpf :163`), `pessoa_cpf_key :282`; `equipe.criado_por` (F03)

**Problema**

Se o UPDATE for liberado na tabela inteira, três coisas ficam possíveis:

- o dono **troca o próprio CPF**. O CPF é a identidade do benefício: trocá-lo depois da análise é fraude, ou um jeito de "tomar" o CPF de outra pessoa antes que ela se cadastre;
- o dono troca o e-mail do cadastro para um diferente do e-mail da conta, o que gera relatórios e notificações para o endereço errado;
- sem o `with check`, o dono poderia trocar o `id_pessoa`.

**Trecho atual**

```sql
-- linhas 157-163
create table public.pessoa (
  id_pessoa uuid not null,
  nome character varying(150) not null,
  email character varying(150) not null,
  raca character varying(20),
  cpf character(11) not null,
  -- ...
);
```

**Como corrigir**

Use **grant por coluna**. Os grants por coluna valem para **todo** o `authenticated`, inclusive os admins. Por isso, a correção de CPF é feita pela Secretaria via backend com `service_role` e fica registrada na auditoria do F13.

<!-- migration:5 -->
```sql
-- O dono edita o próprio cadastro, MENOS id_pessoa, cpf e email
revoke update on table public.pessoa from authenticated;
grant update (
  nome, raca, data_nascimento, tempo_residencia, vinculo_empregaticio, rg,
  orgao_expedidor, genero, estado_civil, filiacao_pai, filiacao_mae,
  fk_escolaridade_id_escolaridade, fk_nacionalidade_id_nacionalidade
) on table public.pessoa to authenticated;

-- O e-mail do cadastro acompanha o e-mail da conta (fonte da verdade: auth.users)
create or replace function private.sincroniza_email_pessoa()
 returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  update public.pessoa set email = new.email where id_pessoa = new.id;
  return null;
end;
$$;
revoke execute on function private.sincroniza_email_pessoa() from public, anon, authenticated, service_role;

create trigger sincroniza_email_pessoa
  after update of email on auth.users
  for each row
  when (old.email is distinct from new.email)
  execute function private.sincroniza_email_pessoa();
```

> Alternativa mais simples: **apagar a coluna `pessoa.email`** e ler o e-mail de `auth.users` no backend. Isso elimina a duplicação.

**Como verificar:** logado como A, `update public.pessoa set cpf = '...'` dá `permission denied`, e `update public.pessoa set nome = '...'` funciona (testado).

---

### F13 — Dados sensíveis (LGPD) e documentos sem proteção adequada

**Severidade:** Média · **Onde:** `atleta :31-37` (`hist_criminal`, comprovantes, termos, `documento_digitalizado`), `pessoa.raca :161`, `pessoa.genero :168`, `dependente :103-104`, `comprovante.comprovante_foto :81`, `equipe.termo_compromisso :137`, `dados_bancarios :96-98`

**Problema**

- **Documentos guardados como `text`.** Ou é base64 dentro da tabela (enorme, vai inteiro em todo `select *` e não tem controle por arquivo), ou é a URL de um bucket público (qualquer pessoa com o link abre). Não existe nenhum bucket criado.
- **Dados sensíveis pela LGPD:** origem racial (`raca`, art. 5º, II) e `paratleta`, que pode revelar dado de saúde (também sensível). **Antecedentes criminais** são dado de altíssimo risco. Em `dependente` há dados de **crianças e adolescentes** (art. 14: consentimento de um dos pais e melhor interesse).
- **Duplicação:** `dados_bancarios` repete `cpf`, `rg` e `nome_titular`, que já estão em `pessoa`.
- **Sem trilha** de quem alterou o quê.

**Trecho atual**

```sql
-- linhas 28-39
create table public.atleta (
  id_atleta bigint generated always as identity not null,
  paratleta boolean,
  hist_criminal text,
  comprovante_residencial_novo text,
  comprovante_residencial_velho text,
  termo_imagem text,
  recebe_bolsa_atleta boolean,
  termo_compromisso text,
  documento_digitalizado text,
  fk_pessoa_id_pessoa uuid not null
);
```

**Como corrigir**

**1. Bucket privado no Storage**, com uma pasta por usuário. A tabela guarda **só o caminho** (`<uid>/arquivo.pdf`). A Secretaria vê os arquivos por **URL assinada** gerada no backend (`storage.from('documentos').createSignedUrl(caminho, 60)`).

<!-- migration:7 -->
```sql
-- Bucket PRIVADO para documentos (10 MB, só PDF/JPG/PNG)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documentos', 'documentos', false, 10485760,
        array['application/pdf', 'image/jpeg', 'image/png'])
on conflict (id) do nothing;

-- Cada usuário só mexe na própria pasta: documentos/<auth.uid()>/arquivo.pdf
create policy documentos_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'documentos'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or (select private.is_admin())
    )
  );
create policy documentos_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'documentos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
create policy documentos_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'documentos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
-- Sem política de UPDATE: um documento enviado não pode ser sobrescrito.

-- A tabela guarda só o CAMINHO, e o caminho tem que estar na pasta do dono
alter table public.atleta
  add constraint atleta_documentos_na_pasta_do_dono check (
        (hist_criminal                 is null or hist_criminal                 like fk_pessoa_id_pessoa::text || '/%')
    and (comprovante_residencial_novo  is null or comprovante_residencial_novo  like fk_pessoa_id_pessoa::text || '/%')
    and (comprovante_residencial_velho is null or comprovante_residencial_velho like fk_pessoa_id_pessoa::text || '/%')
    and (termo_imagem                  is null or termo_imagem                  like fk_pessoa_id_pessoa::text || '/%')
    and (termo_compromisso             is null or termo_compromisso             like fk_pessoa_id_pessoa::text || '/%')
    and (documento_digitalizado        is null or documento_digitalizado        like fk_pessoa_id_pessoa::text || '/%')
  );
```

Aplique a mesma ideia a `dependente`, `comprovante.comprovante_foto` e `equipe.termo_compromisso`. Para a equipe e o comprovante, a pasta do dono passa a ser a do líder ou a do dono do auxílio.

**2. Trilha de auditoria** das escritas em tabelas sensíveis. Ela fica no schema `private`, fora da API.

<!-- migration:7 -->
```sql
create table if not exists private.auditoria (
  id          bigint generated always as identity primary key,
  ocorrido_em timestamptz not null default now(),
  usuario     uuid,
  papel       text,
  tabela      text not null,
  operacao    text not null,
  antes       jsonb,
  depois      jsonb
);
revoke all on table private.auditoria from public, anon, authenticated;

create or replace function private.registra_auditoria()
 returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into private.auditoria (usuario, papel, tabela, operacao, antes, depois)
  values (
    (select auth.uid()),
    coalesce((select auth.jwt() ->> 'role'), session_user),
    tg_table_name,
    tg_op,
    case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end
  );
  return null;
end;
$$;
revoke execute on function private.registra_auditoria() from public, anon, authenticated, service_role;

create trigger auditoria_pessoa
  after insert or update or delete on public.pessoa
  for each row execute function private.registra_auditoria();
create trigger auditoria_dados_bancarios
  after insert or update or delete on public.dados_bancarios
  for each row execute function private.registra_auditoria();
create trigger auditoria_auxilio
  after insert or update or delete on public.auxilio
  for each row execute function private.registra_auditoria();
create trigger auditoria_atleta
  after insert or update or delete on public.atleta
  for each row execute function private.registra_auditoria();
```

> A auditoria copia a linha inteira, **inclusive o CPF**. Defina um prazo de retenção (por exemplo, apagar após N anos com `pg_cron`). Para auditar **leituras** (quem consultou o quê), use a extensão `pgaudit`, que o Supabase oferece.

**3. Minimização:** se o titular da conta for **sempre** a própria pessoa, remova `cpf`, `rg` e `nome_titular` de `dados_bancarios`. Se puder ser um terceiro (por exemplo, o pai de um atleta menor), mantenha, mas registre o motivo. Só peça `hist_criminal` e `raca` se houver base legal no edital do auxílio.

**Como verificar:** logado como A, enviar `documentos/<uid de B>/rg.pdf` dá erro de RLS, e gravar `atleta.hist_criminal = '<uid de B>/hist.pdf'` viola o CHECK (testado).

---

### F14 — Integridade: nenhuma validação e ON DELETE incoerente

**Severidade:** Média · **Onde:** todas as tabelas (não existe nenhum `CHECK`) e FKs `:284-303`

**Problema**

- **CPF com máscara burla o UNIQUE.** `123.456.789-09` e `12345678909` são textos diferentes, então a mesma pessoa consegue **duas contas** e dois auxílios. O mesmo vale para CEP e CNPJ.
- **Valores negativos** em `valor_*`, `quant_diaria` e `km_distancia` distorcem somas e relatórios financeiros.
- **Status em texto livre** (`'aprovado'`, `'APROVADO'`, `'Aprovadoo'`) confunde as regras que comparam `status = 'Pendente'` (políticas e trigger).
- **ON DELETE:** quando uma conta é apagada (`auth.users`), o `cascade` chega a `pessoa`, mas `telefones`, `dependente`, `endereco` e `equipe_pessoa` estão com `NO ACTION`, e a exclusão **falha**. O usuário não consegue exercer o direito de exclusão da LGPD, ou alguém apaga na mão e deixa órfãos.

**Trecho atual**

```sql
-- linha 163: CPF sem validação de formato
  cpf character(11) not null,
-- linha 282: o UNIQUE não pega CPF com máscara
alter table only public.pessoa add constraint pessoa_cpf_key UNIQUE (cpf);
-- linha 303: sem ON DELETE
alter table only public.telefones add constraint fk_telefones_pessoa FOREIGN KEY (fk_pessoa_id_pessoa) REFERENCES pessoa(id_pessoa);
```

**Como corrigir**

<!-- migration:2 -->
```sql
-- Formatos (só dígitos; a máscara fica no front)
alter table public.pessoa
  add constraint pessoa_cpf_formato check (cpf ~ '^[0-9]{11}$'),
  add constraint pessoa_email_formato check (email ~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$');
alter table public.dados_bancarios
  add constraint dados_bancarios_cpf_formato check (cpf ~ '^[0-9]{11}$');
alter table public.endereco
  add constraint endereco_cep_formato check (cep ~ '^[0-9]{8}$'),
  add constraint endereco_uf_formato check (estado_uf ~ '^[A-Z]{2}$');
alter table public.entidade_desportiva
  add constraint entidade_desportiva_cnpj_formato check (cnpj ~ '^[0-9]{14}$');
alter table public.comprovante
  add constraint comprovante_cnpj_formato check (cnpj_emissor ~ '^[0-9]{14}$');

-- Valores nunca negativos
alter table public.auxilio
  add constraint auxilio_valores_nao_negativos check (
    valor_auxilio >= 0 and valor_transporte >= 0 and valor_hospedagem >= 0
    and valor_alimentacao >= 0 and valor_taxa_inscricao >= 0
    and quant_diaria >= 0 and km_distancia >= 0
  );
alter table public.comprovante
  add constraint comprovante_valor_nao_negativo check (valor >= 0);
alter table public.prestacao_contas
  add constraint prestacao_contas_valor_nao_negativo check (valor_total_gasto >= 0);

-- Status só aceita valores conhecidos (AJUSTE a lista para a regra de negócio real)
alter table public.auxilio
  add constraint auxilio_status_valido
  check (status_auxilio in ('Pendente', 'Em análise', 'Aprovado', 'Reprovado'));
alter table public.comprovante
  add constraint comprovante_status_valido
  check (status_comprovante in ('Pendente', 'Aprovado', 'Reprovado'));
alter table public.prestacao_contas
  add constraint prestacao_contas_status_valido
  check (status_prestacao_contas in ('Pendente', 'Aprovado', 'Reprovado'));

-- ON DELETE: dados pessoais saem junto com a pessoa (direito de exclusão da LGPD)
alter table public.telefones
  drop constraint fk_telefones_pessoa,
  add constraint fk_telefones_pessoa
    foreign key (fk_pessoa_id_pessoa) references public.pessoa (id_pessoa) on delete cascade;
alter table public.dependente
  drop constraint fk_dependente_pessoa,
  add constraint fk_dependente_pessoa
    foreign key (fk_pessoa_id_pessoa) references public.pessoa (id_pessoa) on delete cascade;
alter table public.endereco
  drop constraint fk_endereco_pessoa,
  add constraint fk_endereco_pessoa
    foreign key (fk_pessoa_id_pessoa) references public.pessoa (id_pessoa) on delete cascade;
alter table public.equipe_pessoa
  drop constraint fk_equipe_pessoa_pessoa,
  add constraint fk_equipe_pessoa_pessoa
    foreign key (fk_pessoa_id_pessoa) references public.pessoa (id_pessoa) on delete cascade;
-- auxilio fica SEM cascade de propósito: é registro financeiro (prestação de contas
-- pública). Excluir uma pessoa com auxílio exige um fluxo de anonimização (decisão a registrar).
```

> **Se já houver dados** que violem alguma regra, crie o CHECK com `not valid` (vale só para linhas novas), corrija os dados e depois rode `alter table ... validate constraint <nome>;`.
>
> O CHECK de formato não valida os **dígitos verificadores** do CPF. Faça isso no backend, ou crie uma função `private.cpf_valido(text)` e use no CHECK.

**Como verificar:** `insert` com `cpf = '123.456.789-09'` viola `pessoa_cpf_formato`. Apagar um usuário de teste em `auth.users` remove a pessoa, os telefones e os endereços dele.

---

### F15 — Nenhum índice nas FKs usadas pelas políticas

**Severidade:** Média · **Onde:** a migration não tem nenhuma seção de índices. As 18 FKs (`:285-303`, menos as que são PK) estão sem índice.

**Problema**

O Postgres **não cria índice em FK sozinho** (regra `schema-foreign-key-indexes`). As políticas rodam **para cada linha** e comparam exatamente essas colunas (`fk_pessoa_id_pessoa = auth.uid()`, `eh_dono_auxilio(fk_auxilio_id_auxilio)`...). Sem índice, cada consulta varre a tabela inteira. Com muitos cadastros, isso fica lento o bastante para derrubar o banco: uma negação de serviço "acidental" (regra `security-rls-performance`). Os `ON DELETE CASCADE` do F14 também travam a tabela filha inteira.

**Trecho atual**

```sql
-- linhas 285-303: só as FKs, nenhum "create index"
alter table only public.atleta add constraint fk_atleta_pessoa FOREIGN KEY (fk_pessoa_id_pessoa) REFERENCES pessoa(id_pessoa) ON DELETE CASCADE;
alter table only public.auxilio add constraint fk_auxilio_competicao FOREIGN KEY (fk_competicao_id_competicao) REFERENCES competicao(id_competicao);
-- ...
```

**Como corrigir** (sem `CONCURRENTLY`, porque o `npm run migrate` roda cada arquivo numa transação):

<!-- migration:6 -->
```sql
create index if not exists atleta_fk_pessoa_idx on public.atleta (fk_pessoa_id_pessoa);
create index if not exists auxilio_fk_pessoa_idx on public.auxilio (fk_pessoa_id_pessoa);
create index if not exists auxilio_fk_dados_bancarios_idx on public.auxilio (fk_dados_bancarios_id_dadobancario);
create index if not exists auxilio_fk_competicao_idx on public.auxilio (fk_competicao_id_competicao);
create index if not exists competicao_fk_atleta_idx on public.competicao (fk_atleta_id_atleta);
create index if not exists competicao_fk_equipe_idx on public.competicao (fk_equipe_id_equipe);
create index if not exists comprovante_fk_auxilio_idx on public.comprovante (fk_auxilio_id_auxilio);
create index if not exists comprovante_fk_prestacao_idx on public.comprovante (fk_prestacao_de_contas_id_prestdecontas);
create index if not exists dados_bancarios_fk_pessoa_idx on public.dados_bancarios (fk_pessoa_id_pessoa);
create index if not exists dependente_fk_pessoa_idx on public.dependente (fk_pessoa_id_pessoa);
create index if not exists endereco_fk_pessoa_idx on public.endereco (fk_pessoa_id_pessoa);
create index if not exists endereco_fk_entidade_idx on public.endereco (fk_entidade_desportiva_id_entidade_desportiva);
create index if not exists endereco_fk_equipe_idx on public.endereco (fk_equipe_id_equipe);
create index if not exists entidade_desportiva_fk_atleta_idx on public.entidade_desportiva (fk_atleta_id_atleta);
create index if not exists equipe_criado_por_idx on public.equipe (criado_por);
create index if not exists equipe_pessoa_fk_pessoa_idx on public.equipe_pessoa (fk_pessoa_id_pessoa);
create index if not exists pessoa_fk_escolaridade_idx on public.pessoa (fk_escolaridade_id_escolaridade);
create index if not exists pessoa_fk_nacionalidade_idx on public.pessoa (fk_nacionalidade_id_nacionalidade);
create index if not exists telefones_fk_pessoa_idx on public.telefones (fk_pessoa_id_pessoa);

-- Uma pessoa entra uma vez só em cada equipe; o índice do UNIQUE também
-- atende eh_membro_equipe()/eh_lider_equipe() (equipe primeiro, pessoa depois).
alter table public.equipe_pessoa
  add constraint equipe_pessoa_equipe_pessoa_key unique (fk_equipe_id_equipe, fk_pessoa_id_pessoa);
```

> Se cada pessoa só pode ter **um** registro de atleta, troque o `atleta_fk_pessoa_idx` por `alter table public.atleta add constraint atleta_pessoa_key unique (fk_pessoa_id_pessoa);`.

**Como verificar** (consulta da regra `schema-foreign-key-indexes`; deve voltar vazia):

```sql
select conrelid::regclass as tabela, a.attname as coluna_fk
from pg_constraint c
join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any(c.conkey)
where c.contype = 'f'
  and c.connamespace = 'public'::regnamespace
  and not exists (
    select 1 from pg_index i
    where i.indrelid = c.conrelid and a.attnum = any(i.indkey)
  )
order by 1, 2;
```

Hoje ela devolve 18 linhas.

---

### F16 — Drift entre banco e migrations, e ferramentas sem regras de segurança

**Severidade:** Média · **Onde:** `supabase/schema.sql:310-313` (event trigger que não existe em nenhuma migration), `scripts/lib/migrations.js:117-141` (lint) e `scripts/lib/schema-dump.js` (dump)

**Problema**

- O event trigger `ensure_rls` foi criado **fora das migrations**, pelo painel ou pelo SQL Editor, depois do baseline. Quem recriar o banco do zero com `npm run migrate` fica **sem a RLS automática**.
- O `db:pull` não captura `pg_default_acl` (privilégios padrão, F08) nem os grants de schema (`USAGE` em `private`). Uma mudança de segurança feita no painel passa despercebida no `git diff`.
- O `lintMigrations` só confere o nome do arquivo, arquivo vazio, `BEGIN`/`COMMIT` e `CONCURRENTLY`. Nada impede um PR com tabela sem RLS, `grant all ... to anon`, `using (true)` ou coluna `senha`.

**Trecho atual**

```sql
-- supabase/schema.sql:310-313 (está no banco, não está na migration)
drop event trigger if exists ensure_rls;
create event trigger ensure_rls on ddl_command_end
  when tag in ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
  execute function public.rls_auto_enable();
```

**Como corrigir**

**1.** Coloque o event trigger numa migration. O bloco completo, junto com a correção do F18, está no F18.

**2.** Adicione as regras de segurança ao lint, em `scripts/lib/migrations.js`, dentro do `for` do `lintMigrations`, depois das checagens que já existem. **A migration baseline fica isenta**, porque ela já está aplicada e contém os grants antigos.

```js
// scripts/lib/migrations.js
const BASELINE = "20261116231252"; // gerada do banco antigo: não reprovar

function regrasDeSeguranca(m, erro) {
  if (m.version === BASELINE) return;
  const sql = m.sql
    .replace(/--[^\n]*/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/'(?:[^']|'')*'/g, "''"); // ignora textos entre aspas

  for (const [, tabela] of sql.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?(?!if\b)(?:public\.)?(\w+)\b(?!\.)/gi)) {
    const ligaRls = new RegExp(`alter\\s+table\\s+(?:only\\s+)?(?:public\\.)?${tabela}\\s+enable\\s+row\\s+level\\s+security`, "i");
    if (!ligaRls.test(sql)) erro(`tabela ${tabela} criada sem "enable row level security"`);
  }
  if (/\bgrant\b[^;]*\b(all|truncate|trigger|references|maintain)\b[^;]*\bto\b[^;]*\b(anon|authenticated|public)\b/i.test(sql)) {
    erro("GRANT de ALL/TRUNCATE/TRIGGER/REFERENCES/MAINTAIN para anon/authenticated/public");
  }
  if (/\busing\s*\(\s*true\s*\)/i.test(sql) && !m.sql.includes("lint:permitir-using-true")) {
    erro('política com "using (true)": só vale para tabela de domínio (marque com -- lint:permitir-using-true)');
  }
  if (/\b(senha|password|passwd)\w*\s+(text|varchar|character|char|bytea)\b/i.test(sql)) {
    erro("coluna de senha: senha de usuário fica só no Supabase Auth (auth.users)");
  }
}

// dentro do for de lintMigrations, depois das checagens existentes:
//   regrasDeSeguranca(m, erro);
```

Essas regras foram testadas contra a migration atual (passa, por ser o baseline), contra todos os blocos deste relatório (só acusam o `using (true)` quando falta o marcador) e contra um exemplo ruim (acusa as 4 regras).

**3.** No `schema-dump.js`, inclua duas consultas novas e as renderize numa seção "Privilégios padrão e de schema". As consultas podem ser a 4 e a 6 da seção 3. Também vale um teste em `tests/scripts/schema-dump.test.js`.

**4.** Reforce a regra do `docs/banco-de-dados.md`: o SQL Editor é **só para leitura**, incluindo os botões de "ativar RLS/auto RLS" do painel. Toda mudança vira migration.

**Como verificar:** `npm run lint:migrations` reprova uma migration de teste com `create table public.x (...)` sem RLS. Depois de `npm run migrate` num banco vazio, a consulta 7 da seção 3 mostra o `ensure_rls`.

---

### F17 — Mensagens de erro do Postgres podem vazar dados

**Severidade:** Média · **Onde:** `pessoa_cpf_key :282` e `pessoa_rg_key :283`; `backend/http.js` (a função `erro()` repassa o que receber)

**Problema**

Quando um CPF repetido é inserido, o Supabase devolve `code: '23505'`, `message: 'duplicate key value violates unique constraint "pessoa_cpf_key"'` e `details: 'Key (cpf)=(12345678909) already exists.'`. Se o backend repassar `error.message`/`error.details` para o front, ele **confirma que aquele CPF está cadastrado** (enumeração) e expõe nomes de tabelas e colunas.

**Trecho atual**

```js
// backend/http.js: a função é genérica; o risco está em quem chamar assim:
// return erro(400, 'ERRO', error.message);   <- NÃO
export function erro(status, codigo, mensagem, campos = []) {
  const corpo = { erro: { codigo, mensagem } };
  // ...
}
```

**Como corrigir:** traduza os códigos do Postgres para mensagens genéricas, e registre o detalhe só no log do servidor.

```js
// backend/erros-banco.js (novo)
import { erro } from './http.js';

export function erroDoBanco(error) {
  console.error('[supabase]', error); // detalhe só no log do servidor
  switch (error?.code) {
    case '23505': return erro(409, 'CADASTRO_DUPLICADO', 'Não foi possível concluir o cadastro. Procure a Secretaria.');
    case '23503':
    case '23514': return erro(422, 'DADOS_INVALIDOS', 'Confira os dados informados.');
    case '42501': return erro(403, 'SEM_PERMISSAO', 'Você não tem permissão para esta ação.');
    default:      return erro(500, 'ERRO_INTERNO', 'Erro inesperado. Tente novamente.');
  }
}
```

**Como verificar:** um cadastro com CPF repetido responde `409 CADASTRO_DUPLICADO`, sem o número do CPF nem o nome da constraint.

---

### F18 — `public.rls_auto_enable` executável por PUBLIC e silenciosa ao falhar

**Severidade:** Baixa · **Onde:** linhas `:229-259` (o `exception when others` está em `:250-253`) e `:430-432`

**Problema**

- Os `revoke` das linhas 430-432 tiram o EXECUTE de `anon`, `authenticated` e `service_role`, mas **não de `PUBLIC`**, e todos os papéis herdam de `PUBLIC`. O risco prático é baixo, porque uma função `event_trigger` não pode ser chamada diretamente. Mesmo assim, é uma função `SECURITY DEFINER` no schema exposto.
- O bloco `exception when others` só escreve no log (`raise log`). Se ligar a RLS falhar, **a tabela é criada sem RLS e ninguém fica sabendo**.
- A função só cobre o schema `public`. Se um dia expuserem outro schema, ele fica sem RLS automática.

> Se essa função foi criada por um recurso do painel do Supabase ("ativar RLS automaticamente"), confira se editar o painel depois não a sobrescreve.

**Trecho atual**

```sql
-- linhas 246-253
      BEGIN
        SELECT c.relname INTO tbl FROM pg_catalog.pg_class c WHERE c.oid = cmd.objid;
        EXECUTE format('alter table if exists %I.%I enable row level security', cmd.schema_name, tbl);
        RAISE LOG 'rls_auto_enable: enabled RLS on %', cmd.object_identity;
      EXCEPTION
        WHEN OTHERS THEN
          RAISE LOG 'rls_auto_enable: failed to enable RLS on %', cmd.object_identity;
      END;
-- linha 430: sem "public" na lista
revoke execute on function public.rls_auto_enable() from anon;
```

**Como corrigir** (este bloco também resolve o item 1 do F16):

<!-- migration:8 -->
```sql
-- Se não conseguir ligar a RLS, a criação da tabela FALHA (antes só ia para o log)
create or replace function public.rls_auto_enable()
 returns event_trigger
 language plpgsql
 security definer
 set search_path = 'pg_catalog'
as $$
declare
  cmd record;
  tbl name;
begin
  for cmd in
    select *
    from pg_event_trigger_ddl_commands()
    where command_tag in ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      and object_type in ('table', 'partitioned table')
  loop
    if cmd.schema_name = 'public' then
      select c.relname into tbl from pg_catalog.pg_class c where c.oid = cmd.objid;
      execute format('alter table if exists %I.%I enable row level security', cmd.schema_name, tbl);
      raise log 'rls_auto_enable: enabled RLS on %', cmd.object_identity;
    end if;
  end loop;
end;
$$;
revoke execute on function public.rls_auto_enable() from public, anon, authenticated, service_role;

-- F16: o event trigger existe no banco, mas não existia em nenhuma migration
drop event trigger if exists ensure_rls;
create event trigger ensure_rls on ddl_command_end
  when tag in ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
  execute function public.rls_auto_enable();
```

**Como verificar:** numa transação, `create table public.teste (id int);` e depois `select relrowsecurity from pg_class where oid = 'public.teste'::regclass;` deve dar `true`. Termine com `rollback`.

---

### F19 — FORCE ROW LEVEL SECURITY (informativo)

**Severidade:** Informativo · **Onde:** todas as tabelas (`relforcerowsecurity = false`)

A regra `security-rls-basics` sugere `force row level security` para que nem o dono da tabela escape da RLS. **Aqui ela não deve ser aplicada.** O dono das tabelas é o `postgres`, que no Supabase tem o atributo `BYPASSRLS` (confira com `select rolbypassrls from pg_roles where rolname = 'postgres';`). Nesse caso, o FORCE não muda nada para ele. E se o `postgres` **não** tiver o atributo, o FORCE quebraria os helpers `SECURITY DEFINER` do F04, que dependem de ler as tabelas sem RLS. Em vez disso: mantenha poucas funções `SECURITY DEFINER`, todas no `private`, todas com `auth.uid()` por dentro, e revise-as no PR.

---

### F20 — `scripts/dev.js` passa a secret key na linha de comando

**Severidade:** Baixa · **Onde:** `scripts/dev.js:19-28`

**Problema**

A `SUPABASE_SECRET_KEY` vai como argumento: `npx wrangler pages dev --binding SUPABASE_SECRET_KEY=sb_secret_...`. Argumentos de processo ficam visíveis para **qualquer programa da máquina** (`ps aux` no Linux, coluna "Linha de comando" no Gerenciador de Tarefas). Com `shell: true` no Windows, eles ainda passam pelo `cmd.exe`, que interpreta caracteres especiais. É um vazamento local, mas é **a chave que ignora toda a RLS**.

**Trecho atual**

```js
// scripts/dev.js:19-28
const args = ["wrangler", "pages", "dev", ...process.argv.slice(2)];
for (const nome of REPASSAR) {
  const valor = process.env[nome];
  if (valor) {
    args.push("--binding", `${nome}=${valor}`);
    // ...
  }
}
const filho = spawn("npx", args, { stdio: "inherit", shell: process.platform === "win32" });
```

**Como corrigir:**
- Só defina `SUPABASE_SECRET_KEY` no terminal quando a rota que você está testando realmente usar o `clienteAdmin`. Com o F09, quase nada vai precisar dele.
- Prefira repassar a chave **por variável de ambiente do processo filho** (`spawn(..., { env: { ...process.env } })`), usando a opção do wrangler de ler variáveis do ambiente, em vez de `--binding` na linha de comando. Confira na documentação da versão instalada do wrangler qual opção existe.
- Use uma **secret key só de desenvolvimento**, num projeto Supabase de teste, nunca a de produção. Se ela vazar, revogue em *Project Settings → API Keys*.

---

## 5. Ordem de aplicação das migrations

Cada linha é **uma migration nova** (`npm run migrate:new -- <nome>`). Copie para o arquivo os blocos indicados, **na ordem em que aparecem neste documento**.

| # | Nome sugerido | Blocos | Observação |
|---|---|---|---|
| 1 | `seguranca grants e privilegios padrao` | F07, F08 | não quebra nada: hoje já não há acesso |
| 2 | `seguranca donos e integridade` | F03, F14 | confira as linhas órfãs **antes** (consultas do F03) |
| 3 | `seguranca funcoes helper` | F04 (helpers e trigger da equipe), F10 (`is_admin` com MFA) | aplique o F10 junto com a tela de MFA do front |
| 4 | `seguranca politicas rls` | F02, F04 (políticas), F05, F09 (bloqueio de anônimo) | a partir daqui o app começa a funcionar com o usuário logado |
| 5 | `seguranca status e campos protegidos` | F11, F12 | |
| 6 | `seguranca indices` | F15 | |
| 7 | `seguranca storage e auditoria` | F13 | |
| 8 | `seguranca rls automatica` | F18 (que inclui o item 1 do F16) | |
| 9 | *(opcional)* `auth custom access token hook` | F09 (hook) | depois, ativar no painel do Auth |

Depois de cada `npm run migrate`, rode `npm run db:pull`, commite o `supabase/schema.sql` junto e rode o teste da seção 6. Fora do banco: F06 (login/cadastro e painel do Auth), F09 (`backend/auth.js` e o painel de JWT), F16 (lint e dump), F17 (`erroDoBanco`) e F20 (`dev.js`).

> **Nunca aplique direto em produção primeiro.** Use um projeto Supabase de teste (ou um branch) para rodar as 9 migrations e o teste da seção 6.

---

## 6. Teste de RLS para rodar no SQL Editor

> **Desatualizado:** use `supabase/tests/rls_usuario_dependente.sql`. Este script grava `pessoa.email`, que não existe mais desde a migration `20261125212538_usuario_e_responsavel_do_dependente`.

Este script cria dois usuários de teste, finge ser o usuário A chamando pela API, depois finge ser um visitante sem login, e **desfaz tudo no final** (`rollback`). Se alguma regra estiver errada, ele para com uma mensagem `FALHOU: ...` ou com uma falha de `assert`.

Ele foi validado nos dois sentidos. Com as correções aplicadas, roda e mostra `usuário A: OK` / `anon: OK`. Num banco inseguro (`grant all` + `using (true)`), ele para com `A deveria ver só a própria pessoa`.

```sql
begin;

-- Usuários de teste (tudo some no ROLLBACK do final)
insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'teste.a@exemplo.com'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'teste.b@exemplo.com');
insert into public.pessoa (id_pessoa, nome, email, cpf, data_nascimento) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Teste A', 'teste.a@exemplo.com', '00000000191', '2000-01-01'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'Teste B', 'teste.b@exemplo.com', '00000000272', '2000-01-01');
insert into public.telefones (telefone_celular, fk_pessoa_id_pessoa)
values ('11999990000', 'bbbbbbbb-0000-0000-0000-000000000002');

-- Daqui pra baixo o banco age como se o usuário A estivesse chamando pela API
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated","email":"teste.a@exemplo.com","aal":"aal1"}',
  true
);

do $$
begin
  assert (select count(*) from public.pessoa) = 1, 'A deveria ver só a própria pessoa';
  assert (select count(*) from public.telefones) = 0, 'A não deveria ver o telefone de B';

  begin
    insert into public.telefones (telefone_celular, fk_pessoa_id_pessoa)
    values ('1', 'bbbbbbbb-0000-0000-0000-000000000002');
    raise exception 'FALHOU: A inseriu telefone para B';
  exception when insufficient_privilege then null;  -- 42501: a RLS barrou (esperado)
  end;

  begin
    truncate public.pessoa;
    raise exception 'FALHOU: A conseguiu dar TRUNCATE';
  exception when insufficient_privilege then null;
  end;

  insert into public.auxilio (fk_pessoa_id_pessoa, status_auxilio)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'Aprovado');
  assert (select status_auxilio from public.auxilio limit 1) = 'Pendente',
    'A conseguiu se autoaprovar';

  raise notice 'usuário A: OK';
end $$;

-- Agora como visitante sem login (anon)
reset role;
set local role anon;
do $$
begin
  begin
    perform 1 from public.pessoa;
    raise exception 'FALHOU: anon leu a tabela pessoa';
  exception when insufficient_privilege then null;
  end;
  raise notice 'anon: OK';
end $$;

rollback;
```

> Para automatizar no CI, transforme o script em testes **pgTAP** (`supabase test db`) ou num teste do `node:test` que use o `clienteDoUsuario` com dois usuários reais de um projeto de teste.

---

## 7. Checklist final

Conferido em 30/11/2026 no banco real (foto do schema e da configuração do Auth tirada nesse dia). Item sem `[x]` ainda falta ou não pôde ser conferido; o motivo está ao lado.

**Banco (migrations)**
- [ ] F07: nenhum papel da API com TRUNCATE/TRIGGER/REFERENCES/MAINTAIN; `service_role` com DML. **Falta:** `public.lei` (criada depois) dá `maintain, references, trigger, truncate` ao `service_role`
- [ ] F08: privilégios padrão revogados; `usage on schema private` para `authenticated`; `private` fora dos Exposed schemas. **Falta:** o privilégio padrão do `postgres` no `public` ainda dá `maintain, references, trigger, truncate` ao `service_role` (é por isso que a `lei` nasceu assim). O `usage on schema private` está certo. "Exposed schemas" é do painel: não conferido
- [x] F03: `dados_bancarios.fk_pessoa_id_pessoa`, `prestacao_contas.fk_auxilio_id_auxilio`, FKs compostas, `num_nonnulls`, `equipe.criado_por`
- [x] F14: CHECKs de formato, valor e status; ON DELETE CASCADE nos dados pessoais
- [x] F04 e F10: helpers `private.eh_*`, trigger do líder, `is_admin()` com `aal2`
- [x] F02, F04, F05 e F09: políticas em todas as tabelas (menos `admins`) e política restritiva contra anônimo
- [x] F11: `forca_status_pendente` corrigida **e ligada** às 3 tabelas
- [x] F12: UPDATE por coluna em `pessoa`; trigger de sincronização do e-mail
- [ ] F15: consulta de FK sem índice voltando vazia. **Não conferido** (precisa rodar a consulta no SQL Editor)
- [x] F13: bucket `documentos` privado, políticas do Storage e auditoria
- [x] F18/F16: `rls_auto_enable` sem PUBLIC, falhando alto; `ensure_rls` numa migration

**Supabase (painel)**
- [ ] JWT Signing Keys assimétricas; JWT secret legado revogado; chaves legadas `anon`/`service_role` desativadas. **Parcial:** a chave ES256 já está publicada no JWKS; secret legado e chaves legadas não conferidos
- [ ] Confirmação de e-mail, senha ≥ 8 com letras e números, proteção contra senha vazada, CAPTCHA, rate limits. **Parcial:** confirmação de e-mail ligada e rate limits definidos; no painel a senha mínima é 6 sem exigir letras e números (a API exige 8), proteção contra senha vazada e CAPTCHA desligados
- [x] Login anônimo desligado; MFA (TOTP) ligado e obrigatório para a Secretaria (`is_admin()` exige `aal2`)
- [ ] (Opcional) Custom Access Token Hook ativado. **Desligado.** Deixa de ser opcional com o módulo Sessão: sem ele, o token não traz o `app_role` e ninguém entra como Secretaria

**Código**
- [x] Nenhuma senha em tabela própria; login e cadastro via Supabase Auth (F06)
- [ ] `backend/auth.js` com `getClaims()`; rotas usam `usuario.db`, com o `clienteAdmin` só para exceções (F09). Planejado no módulo Sessão (Fase 1)
- [ ] `erroDoBanco()` em vez de repassar `error.message` (F17). Planejado na Fase 1
- [x] Lint de segurança nas migrations e privilégios padrão no `db:pull` (F16)
- [ ] `dev.js` sem a secret key na linha de comando (F20). O `scripts/dev.js` ainda passa a secret como `--binding` na linha de comando

**Validação**
- [ ] Teste da seção 6 passando no projeto de teste
- [ ] *Advisors → Security Advisor* do painel sem alertas de RLS/segurança

---

## Apêndice A: boas práticas que não são falhas de segurança

Itens da skill `supabase-postgres-best-practices` que valem para uma migration futura de "limpeza". Não são urgentes.

- **Tipos de texto** (`schema-data-types`): prefira `text` + `check (char_length(x) <= n)` a `varchar(n)`. Alguns limites atuais são curtos demais para dados reais: `equipe.nome_equipe varchar(30)`, `equipe.email varchar(50)`, `competicao.nome_evento varchar(50)`, `endereco.cidade varchar(50)`.
- **`estado_uf varchar(25)`**: guarde a sigla (`char(2)` ou `text` com o CHECK do F14).
- **Booleanos que aceitam nulo** (`paratleta`, `recebe_bolsa_atleta`, `transporte`, `hospedagem`, `alimentacao`, `taxa_inscricao`, `vinculo_empregaticio`, `lider`): use `not null default false`. "Nulo" vira um terceiro estado que confunde as regras.
- **`pessoa.tempo_residencia date`**: o nome sugere duração. Avalie `residente_desde date` ou `meses_residencia integer`.
- **`created_at` e `updated_at timestamptz`** em todas as tabelas: só `admins` tem `created_at` hoje. Eles ajudam na auditoria e nos prazos de prestação de contas.
- **Chaves primárias** (`schema-primary-keys`): `bigint generated always as identity` está **correto**. Mantenha.
- **Identificadores em minúsculas** (`schema-lowercase-identifiers`): **correto**. Os nomes de FK são longos e inconsistentes (`fk_prestacao_de_contas_id_prestdecontas`), mas renomear agora quebra código. Deixe para quando o backend estiver estável.
- **Extensão `uuid-ossp`**: desnecessária, porque o Postgres já tem `gen_random_uuid()`. É inofensiva.

---

## Apêndice B: referências

**Skill `supabase-postgres-best-practices`:** `security-rls-basics`, `security-rls-performance`, `security-privileges`, `schema-foreign-key-indexes`, `schema-constraints`, `schema-data-types`, `schema-primary-keys`, `schema-lowercase-identifiers`.

**Supabase**
- Row Level Security: https://supabase.com/docs/guides/database/postgres/row-level-security
- Performance de RLS: https://supabase.com/docs/guides/database/postgres/row-level-security#rls-performance-recommendations
- Hardening da Data API: https://supabase.com/docs/guides/database/hardening-data-api
- JWT Signing Keys: https://supabase.com/docs/guides/auth/signing-keys
- MFA: https://supabase.com/docs/guides/auth/auth-mfa
- Custom Access Token Hook: https://supabase.com/docs/guides/auth/auth-hooks/custom-access-token-hook
- Controle de acesso do Storage: https://supabase.com/docs/guides/storage/security/access-control

**PostgreSQL**
- Políticas de linha: https://www.postgresql.org/docs/current/ddl-rowsecurity.html
- Privilégios: https://www.postgresql.org/docs/current/ddl-priv.html
- `ALTER DEFAULT PRIVILEGES`: https://www.postgresql.org/docs/current/sql-alterdefaultprivileges.html

**LGPD**
- Lei nº 13.709/2018: https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm
