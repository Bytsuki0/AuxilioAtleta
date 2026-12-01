# Pessoa, usuário e dependente

`pessoa` guarda os dados de alguém. `usuario` é o login. **Todo usuário é uma pessoa, mas nem toda
pessoa é um usuário:** o dependente (atleta menor de 18 anos) é uma pessoa sem login, cadastrada e
gerida por um adulto responsável.

Migrations: `supabase/migrations/20261125212538_usuario_e_responsavel_do_dependente.sql` e
`supabase/migrations/20261126001142_seguranca_regras_do_banco.sql` (regras de idade, datas, limite e CPF).
Teste: `supabase/tests/rls_usuario_dependente.sql` (o `npm test` roda o mesmo arquivo em `tests/db/rls.test.js`).

## As tabelas

```
auth.users ─ id ──────────┐
                          │  quem tem login: os três ids são o mesmo uuid
usuario ─ id_usuario ─────┤
          email           │  (o e-mail do login, acompanha o auth.users)
                          │
pessoa ── id_pessoa ──────┘  quem não tem login: id aleatório
   ▲
   │ fk_pessoa_id_pessoa         (a criança, uma vez só)
dependente
   │ fk_responsavel_id_usuario   (o adulto) ──► usuario
   │ vinculo                     'Pai' | 'Mãe' | 'Responsável legal'
```

- **Quem tem login:** `auth.users.id = usuario.id_usuario = pessoa.id_pessoa`. Por isso `auth.uid()`
  continua sendo "a minha pessoa" em todas as políticas.
- **Dependente:** uma `pessoa` com id aleatório e sem `usuario`, com exatamente um responsável.
- **Admin da Secretaria:** continua só em `admins → auth.users`, sem `pessoa` nem `usuario`.

## Quem pode o quê

| Ação | Como | Regra |
|---|---|---|
| Cadastrar-se | inserir a própria `pessoa` com `id_pessoa = auth.uid()`; o trigger `pessoa_cria_usuario` cria o `usuario` | só a própria pessoa, com 18 anos ou mais |
| Cadastrar dependente | `rpc('cadastrar_dependente', { p_nome, p_cpf, p_data_nascimento, p_genero, p_vinculo, p_rg })` | quem chama vira o responsável; precisa ter cadastro e 18+; o dependente precisa ter menos de 18; no máximo 5 dependentes por conta e 3 cadastros a cada 24 h |
| Mudar a data de nascimento | `update pessoa set data_nascimento = ...` | o dependente continua menor de 18 e quem tem conta continua com 18+ |
| Ver e editar os dados do dependente | as mesmas políticas da própria pessoa, via `private.pessoas_geridas()` (eu + meus dependentes) | só o responsável (e o admin) |
| Atleta, auxílio, conta bancária e documentos do dependente | ficam na `pessoa` do dependente; o responsável age por ele | igual aos dados do próprio adulto |
| Remover um dependente | apagar a `pessoa` dele: saem o vínculo, o atleta, o currículo, a entidade e a conta | bloqueado se ele tiver auxílio |
| Transferir um dependente | `update dependente set fk_responsavel_id_usuario = ...` | só o admin |
| Excluir a conta | apagar o login (`auth.users`); o trigger `usuario_remove_pessoa` apaga a pessoa | bloqueado se houver auxílio ou dependentes |

O banco recusa: inserir em `dependente` direto, apagar só o vínculo, cadastrar uma pessoa com id
diferente do próprio login e o responsável passar o dependente para outra pessoa.

## Regras para quem escreve código

- **Políticas novas** de dado que pertence a uma pessoa: `fk_pessoa_id_pessoa in (select private.pessoas_geridas())`,
  e não `= auth.uid()`. Equipes (`equipe`, `equipe_pessoa`) continuam ligadas ao adulto logado.
- **Arquivos do dependente** vão para a pasta da pessoa dele no bucket `documentos`:
  `<id_pessoa do dependente>/<categoria>/<uuid>.pdf`, e cada um vira uma linha em `documento` (veja
  `docs/processo-auxilio.md`).
- **Pedido de auxílio do dependente:** `auxilio.fk_pessoa_id_pessoa` é a pessoa do dependente. A conta
  bancária também fica na pessoa dele (a FK composta `auxilio → dados_bancarios` exige), mesmo quando o
  titular é o responsável: `dados_bancarios.fk_titular_id_pessoa` aponta para o titular, que só pode ser o
  próprio atleta ou o responsável por ele (trigger `dados_bancarios_confere_titular`). Nome, CPF e RG do
  titular vêm da `pessoa` dele.
- **RG:** `pessoa.rg` guarda só dígitos (e um X final) e `pessoa.rg_uf` a UF; a unicidade é RG + UF. Raça/cor
  não existe mais (Q19).
- **Login por CPF** (backend): `pessoa.cpf → usuario.email`. Dependente não tem `usuario`, então não entra.
- **E-mail** fica em `usuario.email`, nunca em `pessoa`. Ele acompanha o `auth.users` sozinho: o trigger
  ainda se chama `sincroniza_email_pessoa` (nome antigo, mantido para não mexer no schema `auth`), mas a
  função atualiza `usuario`.
- **Erros do `cadastrar_dependente`:** `42501` (sem cadastro ou responsável menor de idade), `22023`
  (dependente com 18 anos ou mais), `54000` (limite de dependentes: 5 por conta ou 3 a cada 24 h), `23514`
  (CPF com dígitos verificadores errados) e `23505` (CPF ou RG já cadastrado: responda com mensagem genérica).
- **Erros do cadastro e da edição da pessoa:** `22023` (conta de menor de 18 anos, ou data de nascimento que
  quebra a regra de idade) e `23514` (CPF inválido). Na conta bancária, `23514` também é titular que não é o
  atleta nem o responsável.
- **Datas da Secretaria:** `auxilio.data_requerimento` é a data em que o pedido foi gravado e
  `prestacao_contas.data_limite` só a Secretaria define. O valor que o atleta mandar é ignorado (sem erro), como
  o status.

## Quando o dependente fizer 18 anos (ainda não implementado)

Com a secret key, o backend cria o login com o mesmo id da pessoa dele
(`clienteAdmin(env).auth.admin.createUser({ id: <id_pessoa do dependente>, email })`), insere o
`usuario` e apaga o vínculo em `dependente`. Atleta, auxílios e documentos continuam com ele.
