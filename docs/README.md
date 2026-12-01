# Auxílio Atleta — protótipo em HTML, CSS e JavaScript

Gerado a partir do arquivo Figma `telas-v2` com **todas as telas** e todos os textos.

## Como abrir
Abra `index.html` no navegador (funciona direto do disco, sem servidor). Ele abre o portal do atleta, na tela de boas-vindas.

| Arquivo | Conteúdo |
|---|---|
| `index.html` | Portal do atleta (P01–P05, A01–A09, D01–D10, C01–C12). Responsivo: layout de celular abaixo de 900px e de computador acima disso |
| `secretaria.html` | Área da Secretaria (S01–S15). As telas S05–S09, S12 e S13 são janelas modais |
| `css/styles.css` | Estilos: tokens do Figma como variáveis CSS e os componentes |
| `css/utilities.css` | Espaçamentos, raios e cores tirados do auto-layout do Figma |
| `js/main.js` | Navegação e interações |

Cada tela tem um endereço próprio, por exemplo `index.html#C06` e `secretaria.html#S04`. As guardas de sessão e de passo continuam valendo para quem abre o endereço direto.

## Interações
- Os botões e links seguem a navegação do protótipo do Figma, inclusive o "Voltar".
- Campos editáveis com máscara (CPF, CNPJ, CEP, telefone, data e valor), opções em chips e caixas de seleção.
- Envio de arquivo de verdade: clique ou arraste o arquivo, com limite de 10 MB.
- Prazo de 45 a 90 dias: uma data de início fora do prazo na A02 leva para a A02e. Corrigir a data traz de volta.
- O botão "Adicionar à lista" do currículo esportivo inclui a competição na lista, até 10.
- Na Secretaria: modais, botão "Sinalizar", busca nas tabelas, menu lateral que vira gaveta no celular, e "Recusar" na S11 abre a S12.
- Ações sem backend (baixar PDF, gov.br e outras) mostram uma mensagem de confirmação.

## Tema Rough Minimal (versão redesenhada)
- `css/rough-minimal.css`: visual minimalista com bordas levemente irregulares, paleta oficial azul, ciano, verde, preto e branco, traços nítidos, botões sem gradientes e detalhes de textura.
- Aplicado às telas internas do portal (P01–P05, A, D, C) e a todas as telas e modais da Secretaria (S).
- A tela de boas-vindas P00, com a foto da quadra, foi preservada.
- O tema é ativado automaticamente por `js/main.js` durante a navegação; os formulários e interações continuam iguais.

### Paleta oficial preservada nas telas internas
- Azul escuro `#0650A1`: cabeçalhos, ações principais.
- Azul médio `#047DD9`: links, seleção, andamento.
- Ciano `#04C2F9`: detalhes e destaques.
- Verde `#45CF0D`: pequenos sinais de sucesso e faixas decorativas.
- Preto `#09090A`: textos e contraste.
- Azul claro `#73CDE8`: fundos leves com transparência.
- Branco `#FFFFFF`: superfícies e divisões.

A tela de boas-vindas (P00, em `index.html`) não recebe o tema minimalista.
