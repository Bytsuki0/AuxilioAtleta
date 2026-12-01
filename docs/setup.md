# Como rodar o SESSPSoft na sua máquina

## 1. Pré-requisitos
- **Git** — https://git-scm.com
- **Node.js 20 ou mais novo** — https://nodejs.org
  Confira no terminal:
  ```
  node -v
  npm -v
  ```

## 2. Baixar o projeto
```
git clone <URL-DO-REPOSITORIO> (Pedir pro serjo)
cd SESSPSoft
```

## 3. Instalar as dependências
```
npm install
```
Isso cria a pasta `node_modules/`.

## 4. Configurar as chaves
Copie `.dev.vars.example` para `.dev.vars` e preencha (Supabase → Project Settings → API):

```
SUPABASE_URL=https://....supabase.co
SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
```

Esses dois não são segredo, mas o `.dev.vars` continua fora do Git (`.gitignore`).

As chaves **sensíveis nunca vão para arquivo**. Quando precisar delas, defina
no terminal (PowerShell), na mesma janela em que vai rodar o comando:

```powershell
$env:SUPABASE_ACCESS_TOKEN = "sbp_..."        # para npm run migrate / db:pull / gen:types
$env:SUPABASE_SECRET_KEY   = "sb_secret_..."  # para npm run dev, só se o backend usar clienteAdmin
$env:BREVO_API_KEY        = "xkeysib-..."    # avisos por e-mail (opcional: sem ela, o aviso só vai para o log)
$env:AVISOS_REMETENTE     = "auxilio@..."    # remetente verificado no Brevo
$env:PRAZOS_SEGREDO       = "..."            # job diário: 32 caracteres ou mais, o mesmo do Worker workers/prazos
```

Elas somem quando a janela do terminal é fechada. Se alguém colocar uma delas
no `.dev.vars`, os scripts ignoram e avisam.

## 5. Rodar
```
npm run dev
```

## 5.1 Testes
Os testes usam o runner que já vem no Node (`node:test`), sem instalar nada.
```
npm test          # roda todos os *.test.js da pasta tests/
npm run check     # confere as migrations + testes (o mesmo que o CI roda no PR)
```

## 5.2 Banco de dados
Mudanças no banco são feitas por migrations, não pelo SQL Editor.
Veja `docs/banco-de-dados.md`.

## 6. Conferir se está funcionando
Abra http://localhost:8788/api/health deve aparecer:
```
{"status":"ok","servico":"sesspsoft-api"}
```

## Estrutura de pastas
```
frontend/       telas (HTML, CSS, JS do front) — é o que a Cloudflare serve
functions/api/  rotas da API: cada arquivo vira uma URL (esse arquivo é regra da Cloudflare)
backend/         código do backend
  http.js       respostas padronizadas pra facilitar a vida (json, erro, lerJson)
  services/     validação dos dados + regras de negócio
  db/           conexão e consultas ao Supabase (supabase.js)
supabase/
  migrations/   mudanças no banco, em ordem (npm run migrate)
  schema.sql    foto do banco atual (npm run db:pull) — não editar
scripts/        comandos do npm (migrate, db:pull, gen:types, dev...)
  lib/          código compartilhado entre os scripts
tests/          testes automatizados (npm test)
docs/           documentação do projeto
```

## Regras do projeto
- O front **nunca** acessa o Supabase direto: tudo passa por `/api/...`.
- Nunca commitar `.dev.vars` ou qualquer chave.
- Trabalhar em branch própria e abrir pull request para a `dev` Gugu vai ficar por contaa de aprovar PR da galerinha .

## Problemas comuns
| Erro | Solução |
|---|---|
| `node` não é reconhecido | Instale o Node e reabra o terminal |
| `Could not resolve '...'` | Caminho de import errado ou faltando `.js` no final |
| Porta 8788 em uso | Feche outro `npm run dev` aberto (`Ctrl+C`) |
| Mudança não aparece | Pare (`Ctrl+C`) e rode `npm run dev` de novo |