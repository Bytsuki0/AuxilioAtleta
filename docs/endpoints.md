# Endpoints da API

Base: `http://localhost:8788` (local) ou `https://sesspsoft.pages.dev` (produção).

Todo erro volta no mesmo formato:

```json
{ "erro": { "codigo": "DADOS_INVALIDOS", "mensagem": "Confira os campos destacados.", "campos": ["cpf"] } }
```

`campos` só aparece quando há campos com problema.

### Erros comuns a todas as rotas

| Resposta | Quando |
|---|---|
| 401 `NAO_AUTENTICADO` | rota de quem está logado, sem sessão válida (os cookies são apagados) |
| 403 `SEM_PERMISSAO` | o papel não serve para a rota (conta da Secretaria em rota de atleta, ou o contrário), ou o banco recusou pelo RLS |
| 403 `MFA_NECESSARIO` | rota da Secretaria, sem a verificação em duas etapas nesta sessão |
| 403 `ORIGEM_INVALIDA` | POST/PUT/PATCH/DELETE vindo de outro site (`Origin` ou `Sec-Fetch-Site`) |
| 405 `METODO_NAO_PERMITIDO` | a rota existe, mas não com esse método |
| 409 `JA_EXISTE` / `EM_USO` | registro repetido / ligado a outros registros |
| 429 `LIMITE` | limite do banco (ex.: dependentes por conta); a mensagem diz qual |
| 503 `SERVICO_INDISPONIVEL` | o Auth não respondeu ao conferir a sessão (os cookies ficam) |

Mensagens das regras do banco (em português) chegam ao usuário; as do próprio Postgres, não (`erroDoBanco` em `backend/http.js`).

### Níveis de acesso

Cada rota declara o seu (`backend/sessao.js`): **público** (sem sessão), **logado** (sessão de atleta), **secretaria** (papel `admin` no token, pelo `custom_access_token_hook`, e `aal2`). Sem o `app_role` no token, a pessoa é atleta.

## Configuração do front

| Método | URL | Resposta |
|---|---|---|
| GET | `/api/config` | 200 `{ "turnstile": "<chave pública>" }` ou `{ "turnstile": null }` se o Turnstile estiver desligado |

## Saúde

| Método | URL | Resposta |
|---|---|---|
| GET | `/api/health` | 200 `{ "status": "ok", "servico": "sesspsoft-api" }` |

## Escolaridades

| Método | URL | Body | Resposta |
|---|---|---|---|
| GET | `/api/escolaridades` | | 200, lista |
| GET | `/api/escolaridades?id=1` | | 200, ou 404 |
| POST | `/api/escolaridades` | `{ "descricao": "Ensino médio" }` | 201, 409 `JA_EXISTE` ou 422 |
| PUT | `/api/escolaridades?id=1` | `{ "descricao": "Ensino médio completo" }` | 200, 404, 409 ou 422 |
| DELETE | `/api/escolaridades?id=1` | | 200, 404 ou 409 `EM_USO` |

GET é público. POST, PUT e DELETE são do nível **secretaria**; a escrita usa o cliente da própria pessoa, e as políticas do banco conferem de novo que é admin com `aal2`. `descricao`: até 50 caracteres.

## Nacionalidades

| Método | URL | Resposta |
|---|---|---|
| GET | `/api/nacionalidades` | 200, lista `[{ "id_nacionalidade", "nacionalidade" }]` |

## CEP

| Método | URL | Resposta |
|---|---|---|
| GET | `/api/cep?cep=37950-001` | 200 `{ "cep": "37950001", "rua", "bairro", "cidade", "uf" }` |

Consulta o ViaCEP e, se ele falhar ou não conhecer o CEP, a BrasilAPI (que tem os CEPs gerais, como `37950-000`).

| Resposta | Quando |
|---|---|
| 200 | CEP de São Sebastião do Paraíso - MG (IBGE `3164704`); `rua` e `bairro` podem vir vazios no CEP geral |
| 404 `CEP_NAO_ENCONTRADO` | CEP não existe |
| 422 `CEP_FORA_DO_MUNICIPIO` | CEP de outra cidade |
| 422 `DADOS_INVALIDOS` | não tem 8 números |
| 503 `CEP_INDISPONIVEL` | os dois serviços fora do ar (o front deixa seguir) |

## Leis (termos do cadastro)

| Método | URL | Resposta |
|---|---|---|
| GET | `/api/leis` | 200, lista `[{ "id_lei", "titulo", "numero", "descricao", "url" }]` |
| GET / HEAD | `/api/leis/arquivo?id=1` | 200 com o PDF (`Content-Type: application/pdf`, `inline`) |

O PDF fica no bucket público `leis` do Supabase, com o nome de `lei.arquivo_caminho`. A API repassa o arquivo em streaming, e o front nunca acessa o Storage. `HEAD` serve para conferir se o arquivo existe antes de mostrar.

| Resposta | Quando |
|---|---|
| 400 `ID_INVALIDO` | id não numérico |
| 404 `LEI_NAO_ENCONTRADA` | não há lei com esse id |
| 404 `ARQUIVO_NAO_ENCONTRADO` | a lei existe, mas o PDF não está no bucket |
| 502 `ARQUIVO_INDISPONIVEL` | o Storage não respondeu |

## Perfil (meu cadastro)

Nível **logado** (atleta).

| Método | URL | Body | Resposta |
|---|---|---|---|
| GET | `/api/perfil` | | 200 com o cadastro, nos mesmos nomes do `cadastro` (mais `id`, `email`, `cpf`), ou 404 `CADASTRO_PENDENTE` |
| PUT | `/api/perfil` | o mesmo corpo do `cadastro`, sem `cpf`, `email`, `senha`, `confirmar_senha` e `aceite_termos`, e com `celular` | 200 com o cadastro salvo; 422 `DADOS_INVALIDOS` + `campos`; 422 `CEP_FORA_DO_MUNICIPIO`; 409 `RG_EM_USO` |
| GET | `/api/perfil/exportar` | | 200, anexo `meus-dados-auxilio-atleta.json`: tudo da pessoa e dos dependentes, tabela por tabela (LGPD art. 18) |

O PUT valida como o cadastro (`backend/esquemas.js`) e confere o CEP de novo. CPF e e-mail não mudam por aqui.

## Conta

| Método | URL | Body | Resposta |
|---|---|---|---|
| DELETE | `/api/conta` | `{ "senha": "..." }` | 200 e apaga os cookies; 422 sem senha; 401 `CREDENCIAIS_INVALIDAS`; 409 `CONTA_COM_PEDIDO` ou `CONTA_COM_DEPENDENTES` |

Nível **logado**. Exclui o login e, em cascata, o cadastro (LGPD art. 18). Com pedido de auxílio, a exclusão passa pela Secretaria; com dependentes, remova-os antes. Usa a secret key (`SUPABASE_SECRET_KEY`).

## Dependentes

Nível **logado**. O `id` é o id da pessoa do dependente.

| Método | URL | Body | Resposta |
|---|---|---|---|
| GET | `/api/dependentes` | | 200, lista `{ id, nome, cpf, data_nascimento, idade, maior_de_idade, genero, rg, rg_uf, vinculo }` |
| POST | `/api/dependentes` | `{ "nome", "cpf", "data_nascimento", "genero", "vinculo", "rg"?, "rg_uf"? }` | 201 `{ id }`; 422 `DADOS_INVALIDOS` + `campos` ou com a mensagem do banco (idade); 409 `CPF_EM_USO`; 429 `LIMITE` (5 por conta, 3 a cada 24 h) |
| PUT | `/api/dependentes?id=` | o mesmo, sem `cpf` | 200 `{ id }`; 404 `DEPENDENTE_NAO_ENCONTRADO`; 422 |
| DELETE | `/api/dependentes?id=` | | 200 `{ id }`; 404; 409 `DEPENDENTE_COM_PEDIDO` |

`vinculo`: Pai, Mãe ou Responsável legal. `rg` é opcional (criança sem RG usa a certidão de nascimento nos documentos); com `rg`, `rg_uf` é obrigatória. `idade` é a de hoje em Brasília; `maior_de_idade` avisa que o responsável não abre pedido novo para ele (Q36).

## Pedido de auxílio (solicitações)

Nível **logado** (atleta). O pedido é da própria pessoa ou de um dependente dela (`backend/services/solicitacaoService.js`).

| Método | URL | Body | Resposta |
|---|---|---|---|
| POST | `/api/solicitacoes` | `{ "pessoa"? }` | 201 `{ id }` (Rascunho); 409 `SOLICITACOES_FECHADAS` (mensagem da Secretaria) ou `DEPENDENTE_MAIOR` |
| GET | `/api/solicitacoes` | | 200, lista `{ id, situacao, enviado_em, pessoa, competicao }` |
| GET | `/api/solicitacoes?id=` | | 200 com o pedido inteiro: `atleta`, `competicao`, `entidade`, `curriculo`, `despesas`, `conta`, aceites, `identidade`, `identidade_responsavel`, `documentos`, `motivo`, `motivo_descricao`, `valor_auxilio`, `liberado_em`, `eventos` (`{ situacao, quando, origem }`) e `pendencias` (`{ id_pendencia, item, comentario, prazo, criada_em, resolvida_em }`) |
| PUT | `/api/solicitacoes?id=&secao=` | a seção | 200 com o pedido; 422 + `campos`; 409 `PEDIDO_TRAVADO` fora de Rascunho e Pendências |
| POST | `/api/solicitacoes/curriculo?id=` | `{ nome_evento, data, colocacao, nivel }` | 201 `{ id }`; 422 (data fora dos últimos 12 meses); 409 `CURRICULO_CHEIO` (10) |
| DELETE | `/api/solicitacoes/curriculo?item=` | | 200; apaga também o comprovante do item |
| POST | `/api/solicitacoes/enviar?id=` | `{ "confirmar_fora_da_janela"? }` | 200 `{ id, situacao, enviado_em, fora_da_janela }`; 422 `PEDIDO_INCOMPLETO` + `campos`; 409 `FORA_DA_JANELA`, `SOLICITACOES_FECHADAS`, `PRESTACAO_PENDENTE`, `JA_ENVIADO` |
| POST | `/api/solicitacoes/corrigir?id=` | `{ "confirmar_fora_da_janela"? }` | 200 `{ id, situacao, enviado_em }` (volta a Em análise e fecha as pendências abertas); 409 `SEM_PENDENCIAS` (fora de Pendências), `PRAZO_DE_CORRECAO_VENCIDO`, `FORA_DA_JANELA`; 422 `PEDIDO_INCOMPLETO` + `campos` |

Seções (`secao`):

- `atleta`: `modalidade_principal`, `paratleta`, `recebe_bolsa_atleta`, `contrato_formal_entidade` (fica no atleta).
- `competicao`: `nome_evento`, `realizacao`?, `modalidade`, `categoria`, `nivel` (Municipal, Regional, Estadual, Nacional, Internacional), `cidade_uf`, `local`?, `data_inicio`, `data_termino` (≥ início).
- `entidade`: `nome`, `email`?, `numero_atleta`?, `cnpj`? (com DV).
- `despesas`: `transporte`, `hospedagem`, `quant_diaria` (com hospedagem), `alimentacao`, `taxa_inscricao`, `relevancia`?.
- `conta`: `titular` (`atleta` ou `responsavel`, este só em pedido de dependente), `banco`, `agencia`, `conta`, `tipo_conta` (Corrente, Poupança).
- `termos` e `declaracao`: `{ "aceito": true }`.

No envio: `campos` de `PEDIDO_INCOMPLETO` traz as seções que faltam e os documentos pela idade no envio (`documento:identidade`, `documento:identidade-responsavel`, `documento:termo-pais`, `documento:boletim-ou-declaracao`, `documento:certidao-criminal`...; `documento:curriculo:<id>` para item sem comprovante). Fora da janela de 90 a 45 dias, a API devolve `FORA_DA_JANELA` com as datas que caberiam; reenviando com `confirmar_fora_da_janela`, o pedido vai e a Secretaria decide (Q20). O banco grava a hora do primeiro envio e a idade.

Na correção (Pendências), a completude usa a idade do primeiro envio e a janela conta a partir da data do primeiro envio (Q12); `enviado_em` não muda. Se alguma pendência aberta tem prazo vencido, o reenvio é recusado (Q28).

Documentos do pedido sobem por `POST /api/documentos` com `auxilio`; o comprovante de um item do currículo leva também `competicao` (o id do item).

Formulários e PDF (Fase 9, `backend/services/pdfService.js`, com o `pdf-lib`):

| Método | URL | Resposta |
|---|---|---|
| GET | `/api/solicitacoes/formulario?id=&anexo=` (`I`, `III` ou `IV`) | 200 PDF do formulário preenchido com os dados do pedido, para assinar (Q48); 409 `NAO_SE_APLICA` (Anexo III de maior de 18) |
| GET | `/api/solicitacoes/pdf?id=` | 200 o PDF completo, o mesmo da Secretaria, depois do envio (Q45, Q57); 409 `NAO_ENVIADO` em Rascunho |

O PDF único segue o checklist da SESPP: Anexo I (o assinado que o atleta enviou ou, sem ele, o gerado com um aviso), identidade do atleta e do responsável, Anexo III, comprovantes do currículo, Anexo IV, comprovante da competição, os dois de residência, boletim ou declaração, certidão criminal; com prestação, a lista de despesas, as notas por data, os certificados e o print. Arquivo protegido ou corrompido vira uma página de aviso. Nome: `DD_MM_AAAA Nome do Atleta.pdf`, com a data de início da competição e sem acento (Q47).

## Prestação de contas (atleta)

Nível **logado** (`backend/services/prestacaoService.js`). Aberta em Verba liberada e Correção da prestação.

| Método | URL | Body | Resposta |
|---|---|---|---|
| GET | `/api/prestacao?id=` | | 200 `{ id, situacao, competicao, valor_concedido, prazo, prazo_vencido, notas, total_gasto, total_aprovado, devolucao_valor, certificados, post, comprovante_devolucao, colocacao, relatorio, pendencias }`; 409 `SEM_PRESTACAO` |
| PUT | `/api/prestacao?id=` | `{ colocacao?, relatorio? }` | 200 com a prestação; 409 `PRESTACAO_TRAVADA` |
| POST | `/api/prestacao/notas?id=` | `{ tipo, em_nome_de, valor, data, cnpj?, descricao?, arquivo }` | 201 `{ id, aviso }` (aviso quando a nota não está no CNPJ da Prefeitura, Q44); 422 + `campos` ("Outra" exige `descricao`) |
| DELETE | `/api/prestacao/notas?nota=` | | 200; 409 `NOTA_ANALISADA` |
| POST | `/api/prestacao/enviar?id=` | | 200 `{ id, situacao, total_gasto }`; 422 `PRESTACAO_INCOMPLETA` (`notas`, `certificado`, `post-redes`); 409 `PRAZO_DA_PRESTACAO_VENCIDO` |

- `tipo`: Transporte, Hospedagem, Alimentação, Inscrição, Outra. `em_nome_de`: Prefeitura, Atleta, Responsável, Outro.
- Prazo: 3 dias úteis depois do término, até 23:59 de Brasília (Q11, Q42). Na correção, 3 dias úteis a partir do pedido de correção.
- Certificados, print da divulgação e comprovante da devolução sobem por `POST /api/documentos` (`certificado`, `post-redes`, `comprovante-devolucao`, com `auxilio`). A imagem de cada nota fica na tabela `documento` com a categoria `nota-fiscal`.

## Secretaria

Nível **secretaria** (papel `admin` e `aal2`), menos a sessão e a verificação em duas etapas, que são **qualquer** e recusam conta de atleta com 403 `SEM_PERMISSAO` (`backend/services/secretariaService.js`, `mfaService.js`, `prestacaoService.js`).

| Método | URL | Body | Resposta |
|---|---|---|---|
| GET | `/api/secretaria/sessao` | | 200 `{ id, email, papel, aal, mfa }`; `mfa`: `cadastrar` (primeiro acesso), `verificar` (digitar o código) ou `ok` |
| POST | `/api/secretaria/mfa/cadastrar` | | 201 `{ fator, qr_code, segredo, uri }` (aplicativo autenticador, TOTP); 409 `MFA_JA_CADASTRADO` |
| POST | `/api/secretaria/mfa/verificar` | `{ codigo, fator? }` | 200 `{ aal: "aal2" }` e os cookies da sessão nova; 400 `CODIGO_INVALIDO`; 409 `MFA_NAO_CADASTRADO` |
| GET | `/api/secretaria/fila` | | 200, pedidos em Em análise, Pendências e Deferido pela ordem do primeiro envio, com `ordem` e `marcas` |
| GET | `/api/secretaria/encerrados` | | 200, Indeferido, Encerrado e Devolução |
| GET | `/api/secretaria/solicitacao?id=` | | 200, o pedido inteiro (como o do atleta) mais `pessoa_dados`, `responsavel`, `marcas`, `ordem`, `verba`, `faixas_km`, `motivos`, `prazo_padrao` |
| POST | `/api/secretaria/decisao?id=` | `{ acao: "deferir", km }` | 200 `{ valor, saldo_antes, saldo_depois }`; 409 `SEM_VERBA`, `VERBA_NAO_CADASTRADA`, `ACIMA_DO_MAXIMO`, `SITUACAO_NAO_PERMITE` |
| POST | `/api/secretaria/decisao?id=` | `{ acao: "corrigir", itens: [{ item, comentario }], prazo? }` | 200 `{ situacao: "Pendências", prazo }` (padrão: véspera da competição, Q28) |
| POST | `/api/secretaria/decisao?id=` | `{ acao: "indeferir", motivo, descricao }` | 200; vale também em Pendências (prazo vencido) |
| POST | `/api/secretaria/liberacao?id=` | `{ liberado_em, comprovante? }` | 200 `{ situacao: "Verba liberada" }`; a data vai do deferimento até hoje (Q35) |
| GET | `/api/secretaria/painel?ano=` | | 200 `{ ano, verba, saldo_zerado, por_situacao, atencao, fila, prestacoes, configuracao }` |
| PUT | `/api/secretaria/configuracao` | `{ solicitacoes_fechadas?, mensagem_fechado?, bloqueio_por_prestacao?, faixas_km?, valor_maximo_atleta? }` | 200 com a configuração |
| PUT | `/api/secretaria/verba` | `{ ano, verba_total }` | 200 `{ ano, teto, concedido, devolvido, saldo }` (teto = 1%, RN02) |
| GET, POST, DELETE | `/api/secretaria/feriados` (`?dia=` no DELETE) | `{ dia, descricao }` | feriados que não contam como dia útil (Q42) |
| GET | `/api/secretaria/pdf?id=` | | 200 o PDF único (S05) |
| GET | `/api/secretaria/prestacoes` | | 200, prestações em curso e devoluções, por prazo |
| GET | `/api/secretaria/prestacao?id=` | | 200 a prestação com o nome do atleta |
| POST | `/api/secretaria/prestacao/nota?nota=` | `{ situacao, motivo? }` (`Aprovado`, `Reprovado` ou `Pendente`) | 200; recusar exige `motivo` |
| POST | `/api/secretaria/prestacao/decisao?id=` | `{ acao: "corrigir", itens }` ou `{ acao: "concluir" }` | concluir: com devolução (concedido - aprovados, RN10) vai para Devolução; sem, encerra; 409 `NOTAS_PENDENTES` |
| POST | `/api/secretaria/devolucao?id=` | | 200, confirma o pagamento e encerra |

- Valor do deferimento: o da faixa de km de ida e volta (`configuracao.faixas_km`, Q39); ela não altera o valor. O saldo é do ano do deferimento: teto - (concedido - devolvido) (Q3, Q4).
- Marcas da fila: `fora_da_janela`, `prazo_vencido` (correção), `empate` (mesmo dia em Brasília, Q5) e os fatos da RN04, `modalidade_nao_contemplada` e `nunca_recebeu` (Q6). A fila nunca é reordenada.
- Encerrar (sem devolução, com a devolução confirmada ou pelo job) **apaga os documentos do pedido** no bucket; ficam só os de identidade.
- Depois de cada decisão, liberação e conclusão, o solicitante (ou o responsável, se for dependente) recebe um e-mail de aviso (`backend/avisos.js`).
- Cadastros da Secretaria: `POST/PUT/DELETE /api/escolaridades`, `/api/nacionalidades` (`{ nacionalidade }`) e `/api/leis` (`{ titulo, numero?, descricao?, arquivo }`, PDF em base64; no PUT o novo substitui o antigo).

## Job diário

`POST /api/interno/prazos` com `Authorization: Bearer <PRAZOS_SEGREDO>` (sem o segredo, 401). Chamado uma vez por dia pelo Worker `workers/prazos` (Cron Trigger, 06:00 em Brasília). Roda com a secret key, então a linha do tempo grava "Sistema" (`backend/services/prazosService.js`):

- prestação não enviada no prazo: Devolução integral;
- correção da prestação não reenviada no prazo: Devolução do concedido - aprovados (ou encerra, se não houver);
- competição começou em Em análise ou Pendências: Encerrado, motivo "Competição realizada sem decisão" (Q27);
- prazo de correção do pedido vencido: não muda nada; a fila mostra a marca (Q28).

Responde 200 `{ mudou: [{ id, de, para }] }` e avisa cada solicitante por e-mail.

## Documentos

Cada arquivo do bucket privado `documentos` tem uma linha na tabela `documento` (`backend/services/documentoService.js`). O arquivo vai e volta em base64 dentro do JSON; o tipo vem dos primeiros bytes (PDF, JPG ou PNG), até 10 MB; o caminho no bucket é gerado pela API e não sai dela.

| Método | URL | Nível | Body | Resposta |
|---|---|---|---|---|
| POST | `/api/documentos` | logado | `{ "categoria", "arquivo": "data:...;base64,...", "pessoa"?, "auxilio"? }` | 201 `{ id, pessoa, auxilio, categoria, enviado_em, tipo, tamanho }` |
| GET | `/api/documentos?pessoa=&auxilio=` | logado | | 200, lista `{ id, pessoa, auxilio, categoria, enviado_em }` (sem o conteúdo) |
| GET | `/api/documentos/arquivo?id=` | qualquer | | 200 `{ ..., tipo, tamanho, arquivo }` (base64). O RLS deixa o dono e a Secretaria com `aal2`; para o resto, 404 |
| DELETE | `/api/documentos?id=` | logado | | 200 `{ id }`: apaga o arquivo e a linha |

- `pessoa`: a própria pessoa (padrão) ou um dependente dela; outra pessoa dá 404 `PESSOA_NAO_ENCONTRADA`.
- Identidade (`rg`, `cnh`, `certidao-nascimento`) fica na conta, **sem** `auxilio`; a nova substitui as anteriores da mesma pessoa.
- Do pedido (**com** `auxilio` da mesma pessoa): `requerimento`, `termo-compromisso`, `termo-pais`, `competicao`, `curriculo`, `residencia-atual`, `residencia-antiga`, `certidao-criminal`, `boletim-ou-declaracao`, `certificado`, `post-redes`, `comprovante-devolucao`. O `comprovante-deposito` é da Secretaria.
- Erros: 413 `ARQUIVO_GRANDE`, 415 `TIPO_INVALIDO`, 422 `DADOS_INVALIDOS` + `campos`, 404 `PEDIDO_NAO_ENCONTRADO` / `ARQUIVO_NAO_ENCONTRADO`.
- Remover um dependente ou excluir a conta apaga antes os arquivos da pessoa no bucket.

## Autenticação

A sessão fica em dois cookies HttpOnly (`sb_access` e `sb_refresh`), que o navegador envia sozinho. O front não lê nem guarda token. O token é conferido no backend pela chave pública do projeto (`getClaims()`); se o access venceu, a API renova uma vez e a resposta leva os cookies novos.

**Turnstile:** `verificar`, `cadastro`, `login` e `recuperar` exigem o campo `"turnstile"` (token do widget da Cloudflare) quando `TURNSTILE_SITE_KEY` e `TURNSTILE_SECRET_KEY` existem. Sem token válido: 403 `VERIFICACAO_HUMANA`; Cloudflare sem resposta: 503 `VERIFICACAO_INDISPONIVEL`. Com uma das chaves faltando, fica desligado.

### Fluxo do cadastro

1. Passo 1, "Continuar" → `POST /api/auth/verificar`
2. Passo 3, "Criar conta" → `POST /api/auth/cadastro` (o código vai para o e-mail)
3. Tela do código → `POST /api/auth/confirmar` (grava o cadastro e já deixa logado)

### POST `/api/auth/verificar`

Valida o passo 1 e confere se o CPF e o e-mail estão livres.

```json
{
  "nome": "Ana Souza",
  "cpf": "529.982.247-25",
  "data_nascimento": "2000-05-10",
  "email": "ana@email.com",
  "celular": "(35) 99999-9999",
  "senha": "senha1234",
  "confirmar_senha": "senha1234",
  "aceite_termos": true
}
```

| Resposta | Quando |
|---|---|
| 200 | dados válidos e livres |
| 409 `CPF_EM_USO` / `EMAIL_EM_USO` | já cadastrado |
| 422 `DADOS_INVALIDOS` + `campos` | algum campo inválido |

Regras (`backend/entrada.js`): nome com ao menos duas palavras, só letras, espaço, apóstrofo e hífen; CPF com dígitos verificadores válidos; data que existe, 18 anos ou mais e até 120; celular com DDD válido e começando por 9; senha com 8 ou mais caracteres, letras e números; `confirmar_senha` igual a `senha`; `aceite_termos` igual a `true`. CPF, celular e CEP podem vir com ou sem máscara.

### POST `/api/auth/cadastro`

Os 3 passos juntos. Valida tudo de novo e envia o código de 6 dígitos.

```json
{
  "nome": "Ana Souza",
  "cpf": "529.982.247-25",
  "data_nascimento": "2000-05-10",
  "email": "ana@email.com",
  "celular": "(35) 99999-9999",
  "senha": "senha1234",
  "confirmar_senha": "senha1234",
  "aceite_termos": true,
  "rg": "MG-12.345.678",
  "orgao_expedidor": "SSP",
  "rg_uf": "MG",
  "genero": "Feminino",
  "estado_civil": "Solteira",
  "id_nacionalidade": 1,
  "id_escolaridade": 1,
  "vinculo_empregaticio": false,
  "nome_mae": "Maria Aparecida Souza",
  "nome_pai": "",
  "cep": "37950-001",
  "rua": "Rua das Acácias",
  "numero": "245",
  "complemento": "",
  "bairro": "Centro",
  "mora_desde": "2020-01",
  "telefone_fixo": ""
}
```

| Resposta | Quando |
|---|---|
| 201 | código enviado |
| 409 / 422 | como no `verificar` |
| 422 `CEP_FORA_DO_MUNICIPIO` / `DADOS_INVALIDOS` (`campos: ["cep"]`) | CEP de outra cidade ou que não existe |
| 429 `MUITAS_TENTATIVAS` | limite de envio |

Opcionais: `nome_pai` (mesma regra do nome), `complemento`, `telefone_fixo` (10 dígitos, DDD válido, começa de 2 a 5). `mora_desde` no formato `aaaa-mm`, há pelo menos 1 ano e não antes do nascimento. Cidade e UF não são enviadas: o back grava São Sebastião do Paraíso - MG.

`rg`: até 20 caracteres; sem pontos, traços e espaços, de 5 a 14 dígitos com um X final opcional, sem todos os dígitos iguais, e pode começar pela UF (`MG12345678`), que precisa bater com `rg_uf`; a CIN (número do CPF) vale. Grava só os dígitos (e o X), com a UF à parte. `rg_uf`: sigla de uma das 27 UFs. `orgao_expedidor`: SSP, PC, DETRAN, IFP, IGP, IIRGD, SDS, SESP, SEJUSP, SJS, POLITEC, ITEP, DGPC ou Outro. `estado_civil`: um dos valores da tela. Raça/cor não é mais pedida (Q19). `nome_mae`: mesma regra do nome.

O CEP é conferido como no `GET /api/cep`. Se os serviços de CEP estiverem fora do ar, o cadastro segue sem a conferência.

### POST `/api/auth/confirmar`

```json
{ "email": "ana@email.com", "codigo": "123456" }
```

| Resposta | Quando |
|---|---|
| 200 `{ "id", "email" }` + cookies | cadastro gravado, usuário logado |
| 400 `CODIGO_INVALIDO` | código errado ou expirado |
| 409 `CPF_EM_USO` | CPF ou RG cadastrado nesse meio-tempo |
| 422 `DADOS_INVALIDOS` | o banco recusou algum dado |

### POST `/api/auth/reenviar`

```json
{ "email": "ana@email.com" }
```
200 sempre (não revela se o e-mail existe), ou 429.

### POST `/api/auth/login`

```json
{ "email": "ana@email.com", "senha": "senha1234" }
```

| Resposta | Quando |
|---|---|
| 200 `{ "id", "email" }` + cookies | logado |
| 401 `CREDENCIAIS_INVALIDAS` | e-mail ou senha errados |
| 403 `EMAIL_NAO_CONFIRMADO` | falta confirmar o código |

### POST `/api/auth/logout`

Sem body. 200 e apaga os cookies.

### GET `/api/auth/sessao`

Sem body. 200 `{ "id", "email", "nome", "papel", "aal" }` para qualquer sessão válida (renova o cookie se precisar), 401 `NAO_AUTENTICADO` ou 503 `SERVICO_INDISPONIVEL`. `nome` vem da `pessoa` e é `null` se o cadastro ainda não foi gravado. `papel` é `atleta` ou `secretaria`; `aal` é `aal1` ou `aal2` (verificação em duas etapas). O portal do atleta trata uma conta da Secretaria como deslogada.

### POST `/api/auth/recuperar`

```json
{ "email": "ana@email.com" }
```
200 sempre, e o código chega no e-mail se a conta existir.

### POST `/api/auth/novaSenha`

```json
{ "email": "ana@email.com", "codigo": "123456", "senha": "novaSenha123" }
```

| Resposta | Quando |
|---|---|
| 200 + cookies | senha trocada, usuário logado |
| 400 `CODIGO_INVALIDO` | código errado ou expirado |
| 422 `SENHA_IGUAL` / `DADOS_INVALIDOS` | senha igual à anterior ou fraca |