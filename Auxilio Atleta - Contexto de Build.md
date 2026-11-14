# Auxílio Atleta: build context

Everything needed to build the prototype later, without re-reading the Miro board or the grilling session.

- **Team:** FiveTech, Grupo B, Fator S Agita / Inova Paraíso 2026
- **Board:** https://miro.com/app/board/uXjVENj0V4U=/ ("Cópia de Agita · Grupo B")
- **Decisions locked:** 2026-11-14 (grilling session). On the board, look for the light-blue stickies marked `[grill 14/11]`.
- **Labels in this file:** **[DECIDIDO]** = the team agreed. **[PROPOSTA]** = a suggested implementation detail the team can change freely. **[VERIFICAR]** = a fact still to confirm.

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
2. **Validação do CPF**: checksum only. Label it "validação do CPF", never "conferência" (see §8.1).
3. **Submission window**: computed from the competition date. The form shows the allowed dates and **blocks** submission outside them, with a plain explanation. **The servidora can override** (the system records who did it and why), since it's unknown whether the law allows exceptions.
4. **Minors**: when the athlete is under 18, the responsible person fills in the form and the athlete's details. The responsible person's documents and the **signed consent form** become required fields, and the form offers a downloadable consent model. The servidora accepts or rejects them like any other document.
5. **No login for the athlete.** On submit they get a **protocol number** and a **private link**, "sent by e-mail" (simulated in the prototype). The link shows the status and lets them **re-upload only the rejected documents**. Pitch line: *"Sem precisar de Gmail."*
6. **Servidora's queue**: sorted by deadline, nearest competition first.
7. **Review one document at a time**: accept or reject, with a reason.
8. **Statuses**: see §4.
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
- Every transition writes a row to `request_events` (see §6), which drives the timeline on the athlete's page.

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

## 6. Data model [PROPOSTA]

### 6.1 Data fields from the board (Mercado frame)

| Group | Fields |
|---|---|
| Athlete | RG, CPF, sexo, escolaridade, nacionalidade, raça/cor, endereço, telefone, e-mail, cidade |
| Responsible person (minors only) | The same fields, plus consent |
| Documents | Comprovante de residência; termo de consentimento assinado |

[VERIFICAR] the official checklist PDF ("check-list de documentos necessários para o auxílio esporte", linked from the Prefeitura page). It may add documents, such as a competition invitation or proof of registration, or bank details.

### 6.2 Schema sketch (Supabase / Postgres)

```sql
create type request_status as enum (
  'enviado','em_analise','pendente_correcao','apto',
  'deferido','indeferido','aguardando_prestacao','prestacao_entregue'
);
create type doc_status as enum ('pendente','aceito','recusado');
create type doc_type as enum (
  'rg_atleta','cpf_atleta','comprovante_residencia',
  'rg_responsavel','cpf_responsavel','termo_consentimento'
  -- extend after checking the official checklist
);

create table requests (
  id uuid primary key default gen_random_uuid(),
  protocol text unique not null,             -- e.g. AA-2026-0042
  access_token uuid unique not null default gen_random_uuid(),
  status request_status not null default 'enviado',

  -- athlete
  athlete_name text not null,
  athlete_cpf text not null,                 -- digits only, checksum-validated
  athlete_birth_date date not null,
  athlete_sex text, athlete_education text, athlete_nationality text,
  athlete_race text, athlete_address text, athlete_city text,
  athlete_phone text, athlete_email text not null,
  sport text,

  -- responsible person (required when is_minor)
  is_minor boolean not null,
  guardian_name text, guardian_cpf text, guardian_email text, guardian_phone text,

  -- competition
  competition_name text not null,
  competition_city text,
  competition_start_date date not null,
  competition_end_date date not null,

  -- window override
  window_override boolean not null default false,
  override_reason text, override_by uuid,

  -- decision + accountability
  decision_reason text,                      -- required for indeferido
  accountability_due_date date,
  accountability_delivered_at timestamptz,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table request_documents (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references requests(id) on delete cascade,
  type doc_type not null,
  storage_path text not null,
  status doc_status not null default 'pendente',
  rejection_reason text,
  version int not null default 1,            -- bumps on re-upload
  uploaded_at timestamptz not null default now(),
  reviewed_at timestamptz,
  unique (request_id, type)                  -- keep only the current version
);

create table request_events (                -- timeline + audit
  id bigint generated always as identity primary key,
  request_id uuid not null references requests(id) on delete cascade,
  from_status request_status, to_status request_status,
  actor text not null,                       -- 'atleta' | 'servidora' | 'sistema'
  note text,
  created_at timestamptz not null default now()
);

create table email_log (                     -- SIMULATED e-mails, shown in the UI
  id bigint generated always as identity primary key,
  request_id uuid not null references requests(id) on delete cascade,
  kind text not null,                        -- confirmacao | pendencia | resultado | lembrete_prestacao
  to_address text not null,
  subject text not null,
  body text not null,
  created_at timestamptz not null default now()
);

create table staff (user_id uuid primary key references auth.users(id));
```

---

## 7. Security [DECIDIDO principles, PROPOSTA implementation]

The prototype is a **public URL on a slide with no athlete login**, so security has to be right even with fake data.

1. **RLS on every table.** The anon role gets **no direct `select` on `requests`**, and no direct access at all to `request_documents`, `request_events` or `email_log`.
2. **The athlete reaches a request only through `security definer` functions that take the token:**
   - `submit_request(payload jsonb) → (protocol, access_token)`. It re-validates the CPF checksum, the window and the minor rules **on the server**, writes an `enviado` event, and logs the confirmation e-mail.
   - `get_request_by_token(token uuid) → json`. Returns the status, the timeline, and each document's type, status and rejection reason. **It never returns the stored files** and returns only the personal data the page needs.
   - `replace_document(token uuid, type doc_type, storage_path text)`. Allowed only for a document whose status is `recusado`. Sets it back to `pendente`, bumps `version`, and moves the request to `em_analise` once nothing is still `recusado`.
3. **Storage:**
   - The `documentos` bucket is **private**.
   - Bucket limits: `file_size_limit = 2 MB`, `allowed_mime_types = image/jpeg, image/png, application/pdf`.
   - Anon may **insert only** (no select, update or delete), under a random path prefix.
   - Staff view files through **short-lived signed URLs**.
4. **Staff:**
   - One Supabase Auth e-mail/password account for the servidora.
   - Policies check `exists (select 1 from staff where user_id = auth.uid())`.
   - Only staff can list the queue, read full data, review documents and change statuses.
5. **The token is the key.** Use `gen_random_uuid()` (122 random bits) and never derive it from the protocol. The protocol alone must not open the request.
6. **Event hygiene:**
   - A fixed banner on every screen: **"Protótipo: não envie documentos reais."**
   - Fake data only.
   - **Wipe the tables and the bucket before and after the pitch** (see §11, `reset.sql`).

LGPD line for the pitch [DECIDIDO]:
> "No piloto, os dados ficam sob controle da prefeitura, só a servidora do Auxílio Atleta acessa, e coletamos só o que a Lei 4.817 já exige."

---

## 8. Implementation notes

### 8.1 CPF checksum ("validação do CPF")

```ts
export function isValidCpf(input: string): boolean {
  const cpf = input.replace(/\D/g, '');
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  const digit = (len: number) => {
    let sum = 0;
    for (let i = 0; i < len; i++) sum += Number(cpf[i]) * (len + 1 - i);
    const r = (sum * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return digit(9) === Number(cpf[9]) && digit(10) === Number(cpf[10]);
}
```

- Run it on the client for instant feedback, and again inside `submit_request`.
- Seed data must use **randomly generated CPFs that pass the checksum**, never real ones.

### 8.2 Stack [DECIDIDO: Vercel + Supabase; framework PROPOSTA]
- Front end on **Vercel**, mobile-first, opens on any phone. Suggested: Next.js (App Router) + `@supabase/supabase-js`. Any framework Vercel hosts works.
- **Supabase:** Postgres, Auth (staff only), Storage, RPC functions.
- Free-tier Supabase projects **pause when idle**. Open the app about 1 hour before the pitch to wake it.

### 8.3 What's real and what's simulated [DECIDIDO]

| Real | Simulated |
|---|---|
| Request form, window check, CPF checksum | E-mails: a toast "📧 E-mail enviado para …" plus a preview, logged in `email_log`, never sent |
| Uploads to Supabase Storage, one field per document | Window override: a simple button with a reason |
| Servidora login, queue, accept/reject per doc with reason | End of competition: button "Simular fim da competição" |
| Statuses and timeline, private link, re-upload of rejected docs | Prestação de contas: button "Marcar como entregue" |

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

---

## 11. Demo (60 seconds) [DECIDIDO]

**Default: a recorded video made the night before by Gustavo. The live link is the backup.**

One athlete, one flow, on a phone screen:
1. The athlete starts a request **without Gmail** and enters the competition date. The allowed window appears.
2. Fills in the data and documents. **One document is wrong** (for example, an expired proof of address). Submits, and the protocol and link appear.
3. Switch to the **servidora's queue**, sorted by deadline. She opens the request, accepts the other documents, and **rejects that one with a reason**. The simulated pendência e-mail appears.
4. Back to the athlete via the private link. They **re-upload only that document**.
5. The servidora accepts it, and the request becomes **Apto**.
6. End on **"Aguardando prestação de contas"**, after "Deferir" and "Simular fim da competição". Show nothing else.

Seed / reset [PROPOSTA]:
- `seed.sql`: 6 to 8 fictional requests across all statuses (including one "Atrasada" and one minor). Fictional names and neighbourhoods, generated CPFs, placeholder files. Plus the one request used in the demo, ready for its scripted path.
- `reset.sql`: truncate every table and empty the bucket, then re-seed. Run it before and after the pitch.

---

## 12. Pitch framing [DECIDIDO]

- **Open with a real person:** a real, anonymized case from the servidora of an athlete who lost the auxílio. If you don't have one, use a composite and say so ("imagine o Pedro…"). Never present an invented story as real.
- **Lead with cultural value and opportunity**:
  - Talents who don't compete, or who end up representing other cities.
  - An unused auxílio budget is opportunity the city loses.
  - Leave **direct cost out of the pitch**.
- **"Quem paga?"**, in one sentence:
  > "Um piloto gratuito de 30 dias em Paraíso. O modelo comercial nasce dos números do piloto."
  - Then go back to cultural value.
  - The price range from the Mercado frame (R$ 300–800/month per secretaria) is for Q&A only.
- **Success measures:**
  - Requests that reach "Apto" within the deadline.
  - Budget used ÷ budget available.
  - Requests lost to documents or the deadline.
- **Market one-liner (from the board):**
  - The main rival is Forms + Excel (free, everyone knows it).
  - The gap is something specialized and cheap, for municipal aid, needing no IT team.
  - Differentiators: accept or reject per document, a queue sorted by the competition date, and the minor's responsible person and consent in the same flow.

---

## 13. Validation plan (Rai) [DECIDIDO]

In this order, writing each person's exact words on one sticky in "Anotações das conversas" (frame 05):
1. **The servidora:** walk through the last request step by step. How many failed because of documents or the deadline? Would accepting each document separately have saved them? Also ask for the real case for the opening story.
2. **3 to 5 athletes or parents:** did the Gmail account, the document list or the deadline ever get in their way?
3. **2 people using the prototype on their own phones, with no help:** can they finish a request?

---

## 14. Team

| Person | Animal | Role |
|---|---|---|
| Gustavo | Águia | Solution vision; **builds the prototype**; records the demo video |
| Rai | Cachorro | Validation conversations; presentation |
| Sophia | Cachorro | User journey and accessibility; creative |
| Isah | Lobo | Checks sources and numbers (FATO x HIPÓTESE); creative |
| Vini | Lobo/Tubarão | Schedule and deadlines; presentation |

Module leads: M1 Isah · M2 Vini · M3 Sophia · M4 Gustavo · M5 Rai · M6 Isah · M7 Rai. Delivery: **Sunday by 9:40**.

---

## 15. Open items

- [ ] Pick the name (replace `APP_NAME`).
- [ ] Read the official document checklist PDF and the FAQ (`noticias/4033`). Update `doc_type` and the form fields.
- [ ] Read Lei 4.817/2021:
  - calendar or business days for the 45/90 rule;
  - age cut-off date for minors;
  - amounts and covered expenses;
  - whether exceptions to the window exist.
- [ ] Current budget and amount actually spent (supports the "quota not used" fact with numbers).
- [ ] A real, anonymized opening case from the servidora.
- [ ] Decide whether "Indeferido" can also come from "Em análise".
