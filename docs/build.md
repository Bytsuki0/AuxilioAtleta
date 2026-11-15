# Build: how the prototype is made

Read [product-spec.md](product-spec.md) first: it defines every rule this file implements. This file covers the data model, security, stack, seed/reset and the definition of done.

## Done means

The build is done when **all** of these hold, checked on a phone over the public URL:

1. The **demo path** below runs end to end with no manual database edits.
2. Every rule in product-spec "Business rules" and "Status machine" is enforced **on the server** (inside the `security definer` functions), with the client check only for instant feedback.
3. The anon role can read nothing except through the token functions (try a direct `select` on each table as anon: every one fails).
4. `reset.sql` leaves empty tables and an empty bucket, then re-seeds.
5. The banner "Protótipo: não envie documentos reais." is on every screen.

## Demo path (60 seconds) [DECIDIDO]

This is both the pitch demo and the build's acceptance test. **Default: a recorded video made the night before by Gustavo. The live link is the backup.**

One athlete, one flow, on a phone screen:
1. The athlete starts a request **without Gmail** and enters the competition date. The allowed window appears.
2. Fills in the data and documents. **One document is wrong** (for example, an expired proof of address). Submits, and the protocol and link appear.
3. Switch to the **servidora's queue**, sorted by deadline. She opens the request, accepts the other documents, and **rejects that one with a reason**. The simulated pendência e-mail appears.
4. Back to the athlete via the private link. They **re-upload only that document**.
5. The servidora accepts it, and the request becomes **Apto**.
6. End on **"Aguardando prestação de contas"**, after "Deferir" and "Simular fim da competição". Show nothing else.

## Seed / reset [PROPOSTA]

- `seed.sql`: 6 to 8 fictional requests across all statuses (including one "Atrasada" and one minor). Fictional names and neighbourhoods, generated CPFs, placeholder files. Plus the one request used in the demo, ready for its scripted path.
- `reset.sql`: truncate every table and empty the bucket, then re-seed. Run it before and after the pitch.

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
   - **Wipe the tables and the bucket before and after the pitch** (see "Seed / reset" above).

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

### 8.2.1 What was built (2026-11-14)

The prototype lives in [`web/`](../web). Framework: **Vite + React + Tailwind v4** (not Next.js: the build machine did not have the memory for it; it deploys to Vercel the same way).

- Run: `cd web && npm install && npm run dev` (http://localhost:3000). Keys are in `web/.env.local` (git-ignored); `web/.env.example` lists them.
- Database: `web/supabase/schema.sql`, `functions.sql`, `seed.sql`, `reset.sql`. Apply with `npm run db:apply` (rebuilds everything), `npm run db:reset` (empty tables and bucket, re-seed: run before and after the pitch).
- Checks: `npm run test:rpc` (76 server-rule checks over the real API) and `node scripts/e2e-demo.mjs` (the demo path on a phone viewport; screenshots in `web/shots/demo/`).
- Added to the sketch in §6.2: table `window_overrides`. The servidora creates a "liberação" code in the queue and the athlete opens `/pedido?liberacao=CODE`.
- The review concludes on its own when no document is left pending: any rejected → Pendente de correção (+ e-mail); all accepted → Apto.
- Seed protocols are AA-2026-0033 to 0041, with fixed private links `/p/00000000-0000-4000-8000-0000000000NN`; the first live request after a reset is AA-2026-0042.
- Prototype shortcuts, marked as such on screen: "Preencher com exemplo" on the form (the adult example carries the old proof of address for the demo), "usar exemplo" on each upload, and a one-tap demo login for the servidora (remove `VITE_DEMO_STAFF_*` to hide it).
- Brand in the UI is the **Sporttech** logo with "Auxílio Atleta" as the product name; `APP_NAME` is still open in [open-items.md](open-items.md).

### 8.3 What's real and what's simulated [DECIDIDO]

| Real | Simulated |
|---|---|
| Request form, window check, CPF checksum | E-mails: a toast "📧 E-mail enviado para …" plus a preview, logged in `email_log`, never sent |
| Uploads to Supabase Storage, one field per document | Window override: a simple button with a reason |
| Servidora login, queue, accept/reject per doc with reason | End of competition: button "Simular fim da competição" |
| Statuses and timeline, private link, re-upload of rejected docs | Prestação de contas: button "Marcar como entregue" |

