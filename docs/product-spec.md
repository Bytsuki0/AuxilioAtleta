# Product spec: what the app does

The single source of truth for **behaviour**: problem, scope, features, statuses, rules, screens, e-mail copy. How it is built (schema, security, stack) lives in [build.md](build.md).

Labels: **[DECIDIDO]** the team agreed, change only with the team · **[PROPOSTA]** a suggested detail, change freely · **[VERIFICAR]** a fact still to confirm, tracked in [open-items.md](open-items.md).

---

## 1. The problem

**Problem statement [DECIDIDO]**

> O Auxílio Atleta de Paraíso não usa toda a verba porque pedir é difícil (Gmail obrigatório, documentos confusos, prazo de 45 a 90 dias que ninguém confere) e a servidora, conferindo tudo à mão, só descobre o erro quando já é tarde para corrigir.

- **The quota is not being used up.** Confirmed in the team's interview [FATO]. Unspent budget is the worst outcome: overspending is less bad than leaving money unused.
- **Primary user / operator:** the servidora of the Secretaria Municipal de Esporte e Lazer who handles Auxílio Atleta. (Persona "Carla", 38, is fictional.)
- **Beneficiary:** the amateur athlete, or their responsible person if under 18.
- **Theory of change:** an easier process for the servidora and the athlete means more requests reach "Apto" within the deadline. That puts more of the budget to use, and the record of real demand supports asking for a bigger budget next year.
- **How it works today [FATO]:**
  1. Google Forms, which requires a Gmail account.
  2. The servidora copies everything to Excel and checks it by hand.
  3. Communication is by e-mail, one message at a time.
  4. Prestação de contas is on paper.
- **Interview facts [FATO]:**
  - The secretário researched 78 municipalities and found no viable solution.
  - The Secretaria de Meio Ambiente has the same Google Forms pain (out of scope for now).

### The program (from official sources)

| Item | Value | Source |
|---|---|---|
| Legal basis | Lei Municipal nº 4.817, 23/11/2021 | Prefeitura page |
| Who can apply | Amateur athletes **and teams** from Paraíso who represent the city in competitions at municipal, state, national or international level | Prefeitura page |
| Who submits | The athlete or a responsible person | Prefeitura page |
| When | **At least 45 and at most 90 days before the competition**. Requests are open all year; **there is no edital** | Prefeitura page + team |
| Today's channel | Google Forms (Gmail account required), with documents attached in the form fields | Prefeitura page |
| Prestação de contas | After the competition: fill in, print, sign and deliver the forms to the Secretaria **within 3 business days** after the competition ends | Prefeitura page |
| Budget targets | R$ 38.300 (2022), R$ 42.130 (2023), R$ 46.343 (2024), R$ 50.977,30 (2025) | Câmara (2021–22 news) [VERIFICAR current] |
| Amounts per athlete, covered expenses | Not on the page | Lei 4.817 [VERIFICAR] |
| City population | 71.796 (IBGE, Censo 2022) | Board |

Sources:
- https://www.ssparaiso.mg.gov.br/noticias/4020
- https://camarassparaiso.mg.gov.br/noticias/ppa-loa-suplementacao-aprovados-projetos-sobre-o-orcamento-municipal/
- https://camarassparaiso.mg.gov.br/atas/ata-da-5a-sessao-ordinaria-do-2a-periodo-legislativo-de-2025-da-39a-camara-municipal-de-sao-sebastiao-do-paraiso-mg/
- FAQ that may answer open questions: https://www.ssparaiso.mg.gov.br/noticias/4033

---

## 2. Scope [DECIDIDO]

**In scope**
- Auxílio Atleta only, with requests open all year. Each request is tied to one competition date.
- Individual requests only, filed by the athlete or a responsible person.

**Out of the MVP (pitch these as "next steps")**
- Team requests: the first item after the pilot.
- WhatsApp notices, dashboards and charts, reports.
- Other secretarias, such as Meio Ambiente.
- Uploading the prestação de contas reports. In the MVP it exists only as a status.
- Digital signatures.
- Checking the CPF against the Receita (Serpro).
- Reading proof of address automatically. This was in "Esqueça" on the impact x effort matrix.

**Name:** "Edital Fácil" no longer fits, because there is no edital. Candidates are **"Auxílio Fácil"** and **"Pedido Atleta"**. The team decides (creative roles: Sophia, Isah). This doc uses `APP_NAME` as a placeholder.

---

## 3. MVP features [DECIDIDO]

1. **One field per document**, each with a link or downloadable model where one applies (consent form, examples).
2. **Validação do CPF**: checksum only. Label it "validação do CPF", never "conferência" (see [build.md](build.md), CPF checksum).
3. **Submission window**: computed from the competition date. The form shows the allowed dates and **blocks** submission outside them, with a plain explanation. **The servidora can override** (the system records who did it and why), since it's unknown whether the law allows exceptions.
4. **Minors**: when the athlete is under 18, the responsible person fills in the form and the athlete's details. The responsible person's documents and the **signed consent form** become required fields, and the form offers a downloadable consent model. The servidora accepts or rejects them like any other document.
5. **No login for the athlete.** On submit they get a **protocol number** and a **private link**, "sent by e-mail" (simulated in the prototype). The link shows the status and lets them **re-upload only the rejected documents**. Pitch line: *"Sem precisar de Gmail."*
6. **Servidora's queue**: sorted by deadline, nearest competition first.
7. **Review one document at a time**: accept or reject, with a reason.
8. **Statuses**: see "Status machine" below.
9. **Four e-mails**: confirmation, pendência, result, and a prestação de contas reminder. In the prototype they are **simulated**: shown on screen and logged, never actually sent.

---

## 4. Status machine [DECIDIDO]

```
Enviado → Em análise → Pendente de correção ⇄ Em análise → Apto → Deferido | Indeferido
Deferido → Aguardando prestação de contas → Prestação entregue
                       (shows as "Atrasada" once the 3-business-day deadline passes)
```

| Status (UI) | enum value | Set by | Trigger |
|---|---|---|---|
| Enviado | `enviado` | system | athlete submits |
| Em análise | `em_analise` | servidora | opens or starts reviewing; also after the athlete re-uploads every rejected doc |
| Pendente de correção | `pendente_correcao` | system | review finished with ≥1 document rejected |
| Apto | `apto` | system | every required document accepted |
| Deferido | `deferido` | servidora | human decision (the secretaria decides) |
| Indeferido | `indeferido` | servidora | human decision; **free-text reason required** |
| Aguardando prestação de contas | `aguardando_prestacao` | system | competition end date passes (prototype: button "Simular fim da competição") |
| Prestação entregue | `prestacao_entregue` | servidora | marks the paper reports as delivered |
| *(Atrasada)* | derived, not stored | — | `now > accountability_due_date` and not delivered |

Rules:
- **"Apto" means only that the documents are complete and valid.** The system **does not** decide merit and **does not** show the remaining budget [DECIDIDO].
- "Indeferido" is only reachable from "Apto" [PROPOSTA; the team can allow it from "Em análise" too].
- Every transition writes a row to `request_events` (see [build.md](build.md), data model), which drives the timeline on the athlete's page.

---

## 5. Business rules

### 5.1 Submission window [DECIDIDO rule, PROPOSTA details]
- `window_open = competition_start_date − 90 days`
- `window_close = competition_start_date − 45 days`
- The request is allowed if `window_open ≤ today ≤ window_close`, inclusive.
- Counted in calendar days, timezone `America/Sao_Paulo` [VERIFICAR in Lei 4.817: calendar or business days, and counted from the start date?].
- On the form, as soon as the competition date is entered, show:
  > "Para esta competição, o pedido pode ser feito de **dd/mm** até **dd/mm**."
- If the date is outside the window, block with:
  > "Pedidos devem ser feitos entre 45 e 90 dias antes da competição. Para esta data, o prazo é de dd/mm a dd/mm. Em caso de dúvida, fale com a Secretaria de Esporte e Lazer."
- **Override:** the servidora can create or unlock a request outside the window. Store `window_override = true`, plus `override_reason` and `override_by`.

### 5.2 Prestação de contas deadline
- `accountability_due_date = competition_end_date + 3 business days`. Skip Saturdays and Sundays; holidays are ignored in the MVP [PROPOSTA].

### 5.3 Minor detection
- `is_minor = age(birth_date) < 18` on the competition start date [PROPOSTA; the alternative is the submission date. VERIFICAR].

### 5.4 Queue order
- Primary: `competition_start_date` ascending.
- Each row shows "faltam N dias" until the competition.
- Filters by status. Hide closed statuses by default (`indeferido`, `prestacao_entregue`).


---

## 9. Screens [PROPOSTA, derived from the decided flows]

**Athlete (mobile, no login)**

1. **Início** (`/`)
   - What the auxílio is and who can apply.
   - The 45–90 day rule, in one sentence.
   - Buttons: **"Fazer pedido"** and **"Acompanhar pedido"**.
2. **Pedido, step 1: Competição** (`/pedido`)
   - Name, city, start and end dates.
   - The allowed window appears live; the form blocks if outside it.
3. **Step 2: Atleta**
   - Personal data, with live CPF validation.
   - The birth date decides minor or not, and shows the **Responsável** section if needed.
4. **Step 3: Documentos**
   - One upload field per document, each with a "ver modelo" or "onde conseguir" link.
   - For minors, the consent form with a download for its model.
5. **Confirmação**
   - The protocol number and the private link (copy button).
   - The simulated confirmation e-mail preview.
6. **Acompanhar** (`/p/[token]`)
   - Status timeline.
   - Each document with ✅ / ❌ and the reason.
   - Re-upload **only** the rejected ones.
   - Shows the prestação de contas deadline when relevant.

**Servidora**

7. **Login** (`/admin/login`)
8. **Fila** (`/admin`)
   - Requests sorted by competition date, with "faltam N dias".
   - Status chips and a filter.
   - "Atrasada" badge on late prestação de contas.
9. **Detalhe** (`/admin/pedido/[id]`)
   - The data.
   - Each document with a preview (signed URL), and **Aceitar** / **Recusar** (reason required).
   - **Deferir** / **Indeferir** (reason required for indeferir).
   - Override of the window.
   - "Simular fim da competição" and "Marcar prestação entregue".
   - The `email_log` for this request.

**UX constraints (persona and accessibility):**
- Plain Portuguese and big tap targets.
- High contrast, for older parents.
- Every error message says what to do next.

---

## 10. The four e-mails (simulated) [DECIDIDO list, PROPOSTA copy]

1. **Confirmação**
   - Subject: "Pedido AA-2026-0042 recebido"
   - Body: protocol, competition, private link, "guarde este link".
2. **Pendência**
   - Subject: "Pedido AA-2026-0042: corrija 1 documento"
   - Body: which document and the reason, plus the link. "Corrija só este documento; o resto do pedido está guardado."
3. **Resultado**
   - Subject: "Pedido AA-2026-0042: deferido" (or "indeferido")
   - Body: the decision (plus the reason if indeferido). If deferido, the prestação de contas rule (3 business days after the competition).
4. **Lembrete de prestação de contas** (sent on the competition end date)
   - Subject: "Prestação de contas até dd/mm"
   - Body: what to deliver, where, and the deadline. Link to the forms folder on Drive.

