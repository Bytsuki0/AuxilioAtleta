# Miro board: reading and writing

Board: **"Cópia de Agita · Grupo B"** · https://miro.com/app/board/uXjVENj0V4U=/
Use this `/app/board/` URL for every Miro tool call; `welcomeonboard` share links are rejected.

## Frame map

Each frame is 5984 × 3740. Read a frame with `canvas_read_as_svg` and its id in `widget_ids`; use `canvas_search` (`matches`) to find single items.

| Frame | Id | Holds |
|---|---|---|
| (untitled) "Comece aqui" | 3458764690444806161 | Workshop rules, agenda, AI rules, slogan ideas |
| 00 · Time e setup | 3458764690444806162 | Team FiveTech, roles, the 10 questions of the day |
| 01 · Problema | 3458764690444806163 | Persona Carla, jobs to be done, problem statement, risky assumptions |
| 02 · Mercado | 3458764690444806164 | Size and cost of the problem, benchmarks, a brecha, competitor analysis (10 direct, map, gaps, price) |
| 03 · Solução | 3458764690444806165 | Ideas and votes, solution, value proposition, impact × effort matrix, MVP and journeys |
| 04 · Protótipo | 3458764690444806166 | Prototype link, screen map, demo script, real vs simulated |
| 05 · Validação | 3458764690444806167 | Who to hear, conversation notes |
| 06 · Modelo | 3458764690444806168 | Adoption path, costs, indicators, risks |
| 07 · Pitch | 3458764690444806169 | 5-minute script, deck, rehearsal |
| Canvas do projeto | 3458764690444806170 | Project canvas (filled from module 06) |
| Entrega do time | 3458764690444806171 | Final delivery: deck link, prototype link, final doc, presenters — **Sunday by 9:40** |
| Estacionamento e dúvidas | 3458764690444806172 | Blocking questions for the monitors |

## How a module frame reads

Every module frame (01–07) has the same three stages, left column top to bottom:

1. **PENSA · ENTRADA**: white boxes. The team's own input, written **without AI**. Read them as the team's voice; add to them only when the user asks.
2. **PERGUNTA**: the "Prompt de conversa" doc at x 2656. The prompt the team pastes into their AI chat.
3. **POSTA · SAÍDA**: green boxes (fill `#e6f2ec`) and one dark box (fill `#2d4a4b`, the frame's headline output). They receive the blocks of the "Prompt de geração" doc at x 4320; each block goes to the box with the same name.

Content goes **inside** a box as stickies, matching what the team already did:
- **yellow** stickies = the content of a SAÍDA box;
- **light_yellow** = team input in ENTRADA boxes;
- **light_blue** stickies tagged `[grill 14/11]` = decisions locked in the grilling session (frames 01, 03, 04, 05, 06, at y ≈ 2801). These outrank older stickies in the same frame;
- in 02, competitor stickies use colour for threat: **red** alta, **orange** média, **light_green** baixa.

Free space for additions in a frame: x 2656–5888, y ≈ 2450–3700, below the two prompt docs. In 02 it is already taken by the competitor analysis; check with a read before placing.

Every line of board content ends in an evidence tag (see AGENTS.md).

## Writing with `canvas_update_from_svg`

- **Wrap new items in the frame's full group**: `<g data-miro-id="FRAME_ID" transform="translate(X,Y)" data-frame="TITLE">` plus its `<rect data-type="frame" …>` background. Coordinates inside are frame-relative. A bare `<g>` is ignored and the items land at absolute canvas coordinates, outside the frame.
- Edit an existing item by its `data-miro-id` from the latest read or result; omitted attributes keep their board value. New items carry no `data-miro-id`.
- Deleting is permanent: list the exact items and get the user's yes first.
- Text in `data-content` is escaped HTML on one line (`&lt;b&gt;`, `&lt;br /&gt;`, `&amp;`).

**Done** when a re-read of the frame shows every new item inside its target box and no overlaps with existing items.
