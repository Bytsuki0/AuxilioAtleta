-- =====================================================================
-- Auxílio Atleta (prototype) · schema
-- Full rebuild: drops the app's objects and recreates them. ALL DATA IS LOST.
-- Run with `npm run db:apply` (then functions.sql runs right after).
-- Rules live in docs/product-spec.md; the shapes in docs/build.md §6.
-- =====================================================================

drop table if exists
  public.email_log, public.request_events, public.request_documents,
  public.window_overrides, public.requests, public.staff cascade;
drop sequence if exists public.protocol_seq;
drop type if exists public.request_status, public.doc_status, public.doc_type cascade;

-- ---------------------------------------------------------------- types
create type public.request_status as enum (
  'enviado', 'em_analise', 'pendente_correcao', 'apto',
  'deferido', 'indeferido', 'aguardando_prestacao', 'prestacao_entregue'
);
create type public.doc_status as enum ('pendente', 'aceito', 'recusado');
-- The enum order is the order documents are listed everywhere.
create type public.doc_type as enum (
  'rg_atleta', 'cpf_atleta', 'comprovante_residencia',
  'rg_responsavel', 'cpf_responsavel', 'termo_consentimento'
  -- extend after checking the official checklist [VERIFICAR]
);

-- Protocol numbers: AA-<year>-<4 digits>. The seed uses 0033..0041, so the
-- first live request after a reset is AA-<year>-0042.
create sequence public.protocol_seq start with 42;

-- --------------------------------------------------------------- tables
create table public.staff (
  user_id uuid primary key references auth.users (id) on delete cascade
);

create table public.requests (
  id uuid primary key default gen_random_uuid(),
  protocol text unique not null,
  -- The token is the key to the athlete's private page. Never derived from the protocol.
  access_token uuid unique not null default gen_random_uuid(),
  status public.request_status not null default 'enviado',

  -- athlete
  athlete_name text not null,
  athlete_cpf text not null,                 -- digits only, checksum-validated
  athlete_birth_date date not null,
  athlete_sex text,
  athlete_education text,
  athlete_nationality text,
  athlete_race text,
  athlete_address text,
  athlete_city text,
  athlete_phone text,
  athlete_email text not null,
  sport text,

  -- responsible person (required when is_minor)
  is_minor boolean not null,
  guardian_name text,
  guardian_cpf text,
  guardian_email text,
  guardian_phone text,

  -- competition
  competition_name text not null,
  competition_city text,
  competition_start_date date not null,
  competition_end_date date not null,

  -- window override ("liberação")
  window_override boolean not null default false,
  override_reason text,
  override_by uuid,

  -- decision + prestação de contas
  decision_reason text,                      -- required for indeferido
  accountability_due_date date,              -- competition end + 3 business days
  accountability_delivered_at timestamptz,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.request_documents (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.requests (id) on delete cascade,
  type public.doc_type not null,
  storage_path text not null,
  status public.doc_status not null default 'pendente',
  rejection_reason text,
  version int not null default 1,            -- bumps on re-upload
  uploaded_at timestamptz not null default now(),
  reviewed_at timestamptz,
  unique (request_id, type)                  -- only the current version is kept
);

create table public.request_events (         -- timeline + audit
  id bigint generated always as identity primary key,
  request_id uuid not null references public.requests (id) on delete cascade,
  from_status public.request_status,
  to_status public.request_status,
  actor text not null check (actor in ('atleta', 'servidora', 'sistema')),
  note text,
  created_at timestamptz not null default now()
);

create table public.email_log (              -- SIMULATED e-mails: shown in the UI, never sent
  id bigint generated always as identity primary key,
  request_id uuid not null references public.requests (id) on delete cascade,
  kind text not null check (kind in ('confirmacao', 'pendencia', 'resultado', 'lembrete_prestacao')),
  to_address text not null,
  subject text not null,
  body text not null,
  created_at timestamptz not null default now()
);

create table public.window_overrides (       -- "liberação": lets one request in outside the 45–90 day window
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  reason text not null,
  created_by uuid,                           -- who allowed it
  created_at timestamptz not null default now(),
  used_at timestamptz,
  used_by_request uuid references public.requests (id) on delete set null
);

create index requests_queue_idx on public.requests (competition_start_date, created_at);
create index request_documents_request_idx on public.request_documents (request_id);
create index request_events_request_idx on public.request_events (request_id, created_at, id);
create index email_log_request_idx on public.email_log (request_id, created_at, id);

create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger requests_touch_updated_at
  before update on public.requests
  for each row execute function public.touch_updated_at();

-- ------------------------------------------------------------- security
-- RLS on every table. The anon role has NO policy and no table privilege:
-- the athlete reaches a request only through the token functions.
alter table public.staff enable row level security;
alter table public.requests enable row level security;
alter table public.request_documents enable row level security;
alter table public.request_events enable row level security;
alter table public.email_log enable row level security;
alter table public.window_overrides enable row level security;

revoke all on public.staff, public.requests, public.request_documents,
  public.request_events, public.email_log, public.window_overrides
  from anon, authenticated, public;
grant select on public.staff, public.requests, public.request_documents,
  public.request_events, public.email_log, public.window_overrides
  to authenticated;

create policy "staff: own row" on public.staff
  for select to authenticated using (user_id = auth.uid());
create policy "staff reads requests" on public.requests
  for select to authenticated using (exists (select 1 from public.staff s where s.user_id = auth.uid()));
create policy "staff reads documents" on public.request_documents
  for select to authenticated using (exists (select 1 from public.staff s where s.user_id = auth.uid()));
create policy "staff reads events" on public.request_events
  for select to authenticated using (exists (select 1 from public.staff s where s.user_id = auth.uid()));
create policy "staff reads e-mail log" on public.email_log
  for select to authenticated using (exists (select 1 from public.staff s where s.user_id = auth.uid()));
create policy "staff reads overrides" on public.window_overrides
  for select to authenticated using (exists (select 1 from public.staff s where s.user_id = auth.uid()));

-- -------------------------------------------------------------- storage
-- Private bucket; only images or PDF, up to 2 MB.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documentos', 'documentos', false, 2097152, array['image/jpeg', 'image/png', 'application/pdf'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Anyone may ADD a file (insert only: no read, update or delete).
drop policy if exists "documentos: qualquer um envia" on storage.objects;
create policy "documentos: qualquer um envia" on storage.objects
  for insert to anon, authenticated
  with check (bucket_id = 'documentos');

-- Only the servidora reads files (through short-lived signed URLs).
drop policy if exists "documentos: servidora le" on storage.objects;
create policy "documentos: servidora le" on storage.objects
  for select to authenticated
  using (bucket_id = 'documentos' and exists (select 1 from public.staff s where s.user_id = auth.uid()));
