# Pedido de auxílio no banco

Como o pedido (`auxilio`) e o que gira em torno dele ficam no banco depois da migration
`20261201003350_alinhamento_mvp.sql`. As regras de negócio que não são de banco (janela de 90 a 45 dias,
valor pela faixa de km, prazo em dias úteis, documentos pela idade) ficam em `backend/regras.js`.

## Situações (`auxilio.status_auxilio`)

`Rascunho` → `Em análise` → `Pendências` ↔ `Em análise` → `Deferido` ou `Indeferido` → `Verba liberada` →
`Prestação em análise` ↔ `Correção da prestação` → `Encerrado` (ou `Devolução` → `Encerrado`).

Não existe "Aguardando verba": sem verba, a Secretaria indefere com o motivo "Sem verba no ciclo" (Q21).

## Quem muda o quê

| Quem | Pode |
|---|---|
| Solicitante (atleta ou responsável) | criar (nasce `Rascunho`, sem valor); editar em `Rascunho` e `Pendências`; mudar a situação só de `Rascunho`/`Pendências` para `Em análise` e de `Verba liberada`/`Correção da prestação` para `Prestação em análise`. Qualquer outra mudança é ignorada, sem erro |
| Secretaria (admin com `aal2`) | tudo: situação, valor, km, motivo, liberação, devolução |
| Backend com a secret key e job diário (`service_role`) | tudo (as mudanças por prazo, Q1) |

Fora de `Rascunho` e `Pendências` o pedido trava para o solicitante: só a situação anda (trigger
`auxilio_protege_campos`). Valor, km, motivo, liberação e devolução são sempre da Secretaria.

## Marcos gravados pelo banco

O trigger `auxilio_registra_marcos` grava e ninguém muda depois, nem a Secretaria:

| Coluna | Quando |
|---|---|
| `enviado_em` | primeira vez em `Em análise`: é a ordem da fila (RN03) |
| `idade_no_envio` | junto com `enviado_em`, em anos completos na data de Brasília: decide os documentos (Q13) |
| `deferido_em` | primeira vez em `Deferido`: o ano dele é o ano da verba (Q3) |

## Outras colunas do pedido

- `km_distancia` é **ida e volta** (Q40); `valor_auxilio` é o da faixa (Q39). Os valores por despesa saíram:
  o atleta só marca `transporte`, `hospedagem` (com `quant_diaria`), `alimentacao` e `taxa_inscricao`.
- `motivo` (lista fechada) e `motivo_descricao` (sempre junto): indeferimento e encerramento (Q34).
  `Indeferido` exige motivo.
- `relevancia`: "relevância para o município" do Anexo I, opcional.
- `liberado_em` (data do depósito), `devolucao_valor` e `devolucao_confirmada_em`.

## Tabelas em volta do pedido

| Tabela | Para quê | Quem escreve |
|---|---|---|
| `documento` | todo arquivo do bucket `documentos`: categoria e caminho. Identidade (`rg`, `cnh`, `certidao-nascimento`) fica na conta, sem pedido; o resto é do pedido e sai quando ele é encerrado | dono (menos `comprovante-deposito`) e Secretaria |
| `pendencia` | itens que a Secretaria pede para corrigir, com prazo (Q28) | Secretaria; o solicitante só marca `resolvida_em` |
| `evento` | linha do tempo: cada mudança de situação, com a origem (`Solicitante`, `Secretaria` ou `Sistema`) | só o trigger `auxilio_registra_evento` |
| `ciclo_verba` | verba anual e teto de 1% (RN02) | Secretaria |
| `configuracao` | uma linha: solicitações fechadas e mensagem (Q22), bloqueio por prestação (Q43), faixas de km (Q39), valor máximo por atleta (desligado) | Secretaria; leitura pública |
| `feriado` | dias que não contam no prazo de 3 dias úteis (Q42) | Secretaria; leitura pública |

Saldo do ano: `ciclo_verba.teto` menos (concedido menos devolvido) dos pedidos com `deferido_em` naquele ano (Q4).

## Comprovantes da prestação

`comprovante.tipo_despesa` é uma de Transporte, Hospedagem, Alimentação, Inscrição ou Outra; `Outra` exige
`descricao` (Q24). `emitida_em_nome_de` (Prefeitura, Atleta, Responsável, Outro) só avisa a Secretaria quando
não é a Prefeitura (Q44, Q55). CNPJ do emissor e da entidade desportiva têm os dígitos conferidos
(`private.cnpj_valido`).
