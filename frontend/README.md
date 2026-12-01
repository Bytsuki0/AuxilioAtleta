# Auxílio Atleta — protótipo em HTML, CSS e JavaScript

Gerado a partir do arquivo Figma `telas-v2` com **todas as telas** e todos os textos.

## Como abrir
Rode `npm run dev` e abra http://localhost:8788. O portal do atleta abre na tela de boas-vindas. Direto do disco só abrem as telas de quem não está logado: sem a API, ninguém está logado.

## Guardas de navegação
São só experiência de uso: quem protege os dados é a API.

- **Sessão:** as telas `data-auth="in"` só aparecem depois que `/api/auth/sessao` confirma quem está logado. Enquanto a API não responde, nenhuma tela aparece; sem sessão ou sem conexão (10 s sem resposta), vai para o login (P01).
- **Passos:** nos assistentes P02-P04, A01-A09 e D01-D10, um passo só abre depois que o anterior passou no botão principal. Abrir `#A05` direto leva ao primeiro passo ainda não concluído. Ao chegar ao fim (A09, D10), o próximo pedido começa do primeiro passo.
- **CSP:** `frontend/_headers` proíbe script e estilo em linha. Nada de `<script>` sem `src`, `style=""` ou `onclick` no HTML: use os arquivos de `css/` e `js/` (estilo vindo de dados vai por `data-largura` ou pelo `element.style` no JS).

## Ligado à API
`js/api.js` é a única porta para `/api/...` (veja `docs/endpoints.md`). `js/conta.js` liga estas telas:

| Tela | O que faz |
|---|---|
| P01 · Entrar | `POST /api/auth/login` (só e-mail). E-mail não confirmado manda um código novo e leva à P04c |
| P02 · Passo 1 | `POST /api/auth/verificar` (CPF e e-mail livres, senha e confirmação) |
| P03 · Passo 2 | escolaridade e nacionalidade vêm de `/api/escolaridades` e `/api/nacionalidades` |
| P04 · Passo 3 | o CEP é conferido em `/api/cep` (só São Sebastião do Paraíso) e preenche rua e bairro; "Criar conta" → `POST /api/auth/cadastro` |
| P04c · Código | `POST /api/auth/confirmar`; "Reenviar" → `/api/auth/reenviar` |
| R01–R03 · Recuperar senha | `recuperar`, e a R03 manda código e nova senha juntos para `novaSenha` |
| Termos (pop-up do passo 1) | lista de `/api/leis`; o PDF vem de `/api/leis/arquivo` |
| "Sair" e telas logadas | `/api/auth/sessao` decide quem está logado; sem sessão, as telas A, C e D voltam ao login |

As telas A, C, D e a Secretaria também falam com a API, cada área no seu arquivo (tabela abaixo). Senhas nunca são guardadas, e "Sair" apaga o que ficou no navegador.

| Arquivo | Conteúdo |
|---|---|
| `index.html` | Portal do atleta (P01–P05, A01–A09, D01–D10, C01–C12). Responsivo: layout de celular abaixo de 900px e de computador acima disso |
| `secretaria.html` | Área da Secretaria (S01–S16). As telas S05–S09, S12 e S13 são janelas modais |
| `css/styles.css` | Estilos: tokens do Figma como variáveis CSS e os componentes |
| `css/utilities.css` | Espaçamentos, raios e cores tirados do auto-layout do Figma |
| `css/fonts.css`, `fonts/` | Inter e Lexend hospedadas no próprio site (nada do Google Fonts; ver `fonts/LEIA-ME.md`) |
| `js/main.js` | Navegação e interações |
| `js/perfil.js` | "Meu cadastro" (P06, com o documento de identidade), dependentes (D01 lista da API, D02 cadastra e envia o RG ou a certidão) e os direitos da LGPD (baixar dados, excluir conta). Caixa de upload com `data-documento` sobe de verdade por `/api/documentos`; as outras continuam só no navegador até a Fase 5 |
| `js/solicitacao.js` | Pedido de auxílio: liga A01 a A09 (atleta) e D03 a D10 (dependente) a `/api/solicitacoes`, seção por seção, com os documentos e o envio |
| `js/processos.js` | Acompanhamento: listas de C01 (em andamento) e C11 (histórico), detalhe do processo (C02, C03, C05, C12: situação, avisos, auxílio, linha do tempo) e C04 (pendências, onde corrigir e reenvio por `/api/solicitacoes/corrigir`) |
| `js/prestacao.js` | Prestação de contas do atleta: C06 e C09 (notas, certificados, print e resultado; enviar), C07 (uma nota por vez), C08 (em análise) e C10 (devolução e comprovante), ligadas a `/api/prestacao` |
| `js/secretaria.js` | Área da Secretaria: login com verificação em duas etapas (S01), painel (S02), fila (S03), análise com os diálogos de decisão (S04-S09), encerrados (S15) e configurações (S16). Expõe `window.Secretaria` |
| `js/secretaria-prestacao.js` | Prestações na Secretaria: lista (S10), análise nota por nota (S11), pedir correção (S12), concluir (S13) e devolução (S14) |

Cada tela tem um endereço próprio, por exemplo `index.html#C06` e `secretaria.html#S04`. As guardas de sessão e de passo continuam valendo para quem abre o endereço direto.

## Interações
- Os botões e links seguem a navegação do protótipo do Figma, inclusive o "Voltar".
- Campos editáveis com máscara (CPF, CNPJ, CEP, telefone, data e valor), opções em chips e caixas de seleção.
- Envio de arquivo de verdade: clique ou arraste o arquivo, com limite de 10 MB.
- Prazo de 45 a 90 dias: uma data de início fora do prazo na A02 leva para a A02e. Corrigir a data traz de volta.
- O botão "Adicionar à lista" do currículo esportivo inclui a competição na lista, até 10.
- Na Secretaria: modais, botão "Sinalizar", busca nas tabelas, menu lateral que vira gaveta no celular, e "Recusar" na S11 abre a S12.
- Ações sem backend (baixar PDF, gov.br e outras) mostram uma mensagem de confirmação.

## Telas adicionadas (fora do Figma)
- **R01 · Recuperar senha**: aberta pelo link "Esqueci minha senha" do login. Pede o e-mail.
- **R02 · Código de verificação**: 6 quadrados para o código enviado por e-mail, "Reenviar código" com contagem de 1 minuto e dica sobre a pasta de Spam. Os quadrados aceitam só números, avançam sozinhos e aceitam colar o código inteiro.
- **R03 · Nova senha**: nova senha e confirmação (mínimo de 8 caracteres, com letras e números). Ao salvar, já entra na conta.
- **P04c · Confirmar e-mail**: depois do último passo do cadastro, pede o código de 6 dígitos enviado ao e-mail informado e leva ao início.

## Tema Rough Minimal (versão redesenhada)
- `css/rough-minimal.css`: visual minimalista com bordas levemente irregulares, paleta oficial azul, ciano, verde, preto e branco, traços nítidos, botões sem gradientes e detalhes de textura.
- Aplicado às telas internas do portal (P01–P05, A, D, C) e a todas as telas e modais da Secretaria (S).
- A tela de boas-vindas P00, com a foto da quadra, foi preservada.
- O tema é ativado automaticamente por `js/main.js` durante a navegação; os formulários e interações continuam iguais.

### Paleta oficial preservada nas telas internas
- Azul escuro `#0650A1`: cabeçalhos, ações principais.
- Azul médio `#047DD9`: seleção, andamento e detalhes. Texto e links usam `#0470C3` (`--primaria`), um pouco mais escuro, para passar de 4,5:1 no branco (WCAG AA).
- Ciano `#04C2F9`: detalhes e destaques.
- Verde `#45CF0D`: pequenos sinais de sucesso e faixas decorativas.
- Preto `#09090A`: textos e contraste.
- Azul claro `#73CDE8`: fundos leves com transparência.
- Branco `#FFFFFF`: superfícies e divisões.

A tela de boas-vindas (P00, em `index.html`) não recebe o tema minimalista.
