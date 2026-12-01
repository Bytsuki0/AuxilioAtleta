# Fontes

| Arquivo | Fonte | Caracteres |
|---|---|---|
| `inter-latin.woff2`, `inter-latin-ext.woff2` | Inter (variável, pesos 400 a 700) | latim e latim estendido |
| `lexend-latin.woff2`, `lexend-latin-ext.woff2` | Lexend (variável, pesos 400 a 700) | latim e latim estendido |

Baixadas do Google Fonts (`fonts.gstatic.com`) em 30/11/2026 e declaradas em `css/fonts.css`. Ficam no próprio site para que a página não mande o IP de quem a abre para o Google (LGPD, Documento do Projeto §15.2) e para que a CSP (`frontend/_headers`) aceite só o próprio site.

As duas fontes são distribuídas sob a SIL Open Font License 1.1 (https://openfontlicense.org): podem ser usadas, embutidas e redistribuídas livremente, desde que não sejam vendidas sozinhas.

Para atualizar: baixe de novo o CSS de `https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Lexend:wght@400;500;600;700&display=swap` com um navegador moderno, pegue os arquivos dos blocos `latin` e `latin-ext` e troque os `unicode-range` em `css/fonts.css` se tiverem mudado.
