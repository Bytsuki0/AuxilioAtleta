# Banco de dados (Supabase) — migrations

**Regra:** ninguém altera o banco pelo SQL Editor do Supabase. Toda mudança
de schema vira um arquivo em `supabase/migrations/`, passa por PR e é
aplicada com `npm run migrate`. Assim o repositório é a fonte da verdade e
qualquer um consegue recriar o banco do zero.

## Configuração (uma vez por máquina)

1. `.dev.vars` com `SUPABASE_URL` e `SUPABASE_PUBLISHABLE_KEY` (veja `docs/setup.md`).
2. Um **Personal Access Token** do Supabase:
   https://supabase.com/dashboard/account/tokens — sua conta precisa ser
   membro da organização dona do projeto.

O token é sensível: **nunca** vai para arquivo. Defina no terminal, na mesma
janela em que vai rodar os comandos (vale até fechar a janela):

```powershell
$env:SUPABASE_ACCESS_TOKEN = "sbp_..."
```

## Dia a dia

```powershell
npm run migrate:new -- criar tabela atletas   # cria supabase/migrations/<data>_criar_tabela_atletas.sql
# escreva o SQL no arquivo
npm run lint:migrations                        # confere o arquivo (sem acessar o banco)
# abra o PR; depois do merge:
npm run migrate:status                         # o que está aplicado / pendente
npm run migrate                                # mostra o plano, pede confirmação e aplica
npm run db:pull                                # atualiza supabase/schema.sql — commite junto
```

Como o `migrate` funciona:

- Cada arquivo roda numa transação: se der erro, **nada** dele fica no banco.
  Por isso não use `BEGIN`/`COMMIT` nem `CONCURRENTLY` nas migrations.
- O que já foi aplicado fica em `supabase_migrations.schema_migrations`
  (a mesma tabela da CLI oficial; aparece no painel em Database → Migrations).
- **Nunca edite uma migration já aplicada.** O `migrate` avisa se perceber;
  para corrigir algo, crie uma migration nova.

## Comandos

| Comando | O que faz | Mexe no banco? |
|---|---|---|
| `npm run migrate:new -- nome` | cria um arquivo de migration vazio | não |
| `npm run lint:migrations` | valida nomes e conteúdo das migrations | não |
| `npm run migrate:status` | lista aplicadas e pendentes | só cria a tabela de controle |
| `npm run migrate` | aplica as pendentes | **sim** |
| `npm run db:pull` | grava `supabase/schema.sql` (foto do banco atual) | não |
| `npm run db:pull -- --snippets` | baixa os scripts salvos no SQL Editor para `supabase/snippets/` | não |
| `npm run db:pull -- --baseline` | transforma o banco atual na 1ª migration (só uma vez) | registra a migration |
| `npm run gen:types` | gera `backend/db/database.types.ts` | não |

## Modelo de dados

- Pessoa, usuário (login) e dependente: `docs/modelo-pessoa-usuario.md`.
- Pedido de auxílio (situações, quem muda o quê, documentos, linha do tempo, verba): `docs/processo-auxilio.md`.
- O teste das regras de acesso
  fica em `supabase/tests/rls_usuario_dependente.sql` (rode no SQL Editor; ele termina em `rollback`).
- O `npm test` roda esse mesmo teste num Postgres local (PGlite, em `tests/db/rls.test.js`), depois de
  aplicar todas as migrations. Ele também quebra cada regra de propósito e exige que o teste falhe. Mudou
  uma regra? Atualize o `.sql` do teste e, se for regra nova, inclua um controle negativo.

## Regras de segurança do lint

Para migrations depois de `20261125212538`, o `npm run lint:migrations` reprova:

- tabela criada em `public` sem `enable row level security`;
- `grant` de ALL/TRUNCATE/TRIGGER/REFERENCES/MAINTAIN para `anon`, `authenticated` ou `public`;
- política com `using (true)` ou `with check (true)` sem o comentário `-- lint:permitir-using-true`
  (só para tabela de domínio, como `escolaridade`);
- coluna de senha (senha fica só no Supabase Auth);
- função `security definer` sem `set search_path = ''` (ou com `public` no search_path).

## Pegando mudanças feitas fora das migrations

`supabase/schema.sql` é uma foto do banco. Se alguém mexer pelo SQL Editor,
rodar `npm run db:pull` e olhar o `git diff supabase/schema.sql` mostra
exatamente o que mudou. Transforme a diferença numa migration.

O `db:pull` reconstrói: extensões, schemas, enums, domains, sequências,
tabelas, constraints, índices, funções, views, triggers (inclusive em
`auth.users`), RLS e políticas (inclusive do Storage), permissões que
diferem do padrão do Supabase (inclusive as por coluna), permissões de
schema, privilégios padrão de objetos novos (`alter default privileges`),
Realtime e buckets. **Não** traz: dados,
usuários, configurações do painel (Auth, e-mails, URLs), Edge Functions e
jobs do pg_cron.
