-- =====================================================================
-- Auxílio Atleta (prototype) · functions
-- Every business rule is enforced HERE, on the server. The browser only
-- repeats some checks for instant feedback.
--
-- Errors are raised as P0001 with a plain Portuguese message (shown to the
-- person as it is) and a machine code in HINT (see ApiErrorCode in types.ts).
-- =====================================================================

-- Drop first so return types and signatures can change between versions.
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname <> 'touch_updated_at'
  loop
    execute 'drop function if exists ' || f.sig || ' cascade';
  end loop;
end $$;

-- ============================================================== helpers

create function public.fail(p_message text, p_hint text) returns void
language plpgsql as $$
begin
  raise exception using errcode = 'P0001', message = p_message, hint = p_hint;
end $$;

-- "Today" is always the calendar day in São Paulo.
create function public.today_sp() returns date
language sql stable as $$
  select (now() at time zone 'America/Sao_Paulo')::date
$$;

create function public.only_digits(v text) returns text
language sql immutable as $$
  select regexp_replace(coalesce(v, ''), '\D', '', 'g')
$$;

-- "Validação do CPF": checksum only (it does not ask the Receita Federal).
create function public.is_valid_cpf(v text) returns boolean
language plpgsql immutable as $$
declare
  cpf text := public.only_digits(v);
  s int;
  r int;
begin
  if length(cpf) <> 11 or cpf ~ '^(\d)\1{10}$' then
    return false;
  end if;
  s := 0;
  for i in 1..9 loop s := s + substr(cpf, i, 1)::int * (11 - i); end loop;
  r := (s * 10) % 11;
  if r = 10 then r := 0; end if;
  if r <> substr(cpf, 10, 1)::int then return false; end if;
  s := 0;
  for i in 1..10 loop s := s + substr(cpf, i, 1)::int * (12 - i); end loop;
  r := (s * 10) % 11;
  if r = 10 then r := 0; end if;
  return r = substr(cpf, 11, 1)::int;
end $$;

-- Skips Saturdays and Sundays. Holidays are ignored in the MVP.
create function public.add_business_days(d date, n int) returns date
language plpgsql immutable as $$
declare
  r date := d;
  remaining int := n;
begin
  while remaining > 0 loop
    r := r + 1;
    if extract(isodow from r) < 6 then remaining := remaining - 1; end if;
  end loop;
  return r;
end $$;

create function public.to_date_safe(v text) returns date
language plpgsql immutable as $$
begin
  if v is null or v !~ '^\d{4}-\d{2}-\d{2}$' then return null; end if;
  return v::date;
exception when others then
  return null;
end $$;

create function public.fmt_date(d date) returns text language sql immutable as $$ select to_char(d, 'DD/MM/YYYY') $$;
create function public.fmt_day(d date) returns text language sql immutable as $$ select to_char(d, 'DD/MM') $$;
create function public.first_name(v text) returns text language sql immutable as $$ select split_part(btrim(coalesce(v, '')), ' ', 1) $$;

create function public.doc_label(t public.doc_type) returns text
language sql immutable as $$
  select case t
    when 'rg_atleta' then 'RG do atleta'
    when 'cpf_atleta' then 'CPF do atleta'
    when 'comprovante_residencia' then 'Comprovante de residência'
    when 'rg_responsavel' then 'RG do responsável'
    when 'cpf_responsavel' then 'CPF do responsável'
    when 'termo_consentimento' then 'Termo de consentimento assinado'
  end
$$;

create function public.status_label(s public.request_status) returns text
language sql immutable as $$
  select case s
    when 'enviado' then 'Enviado'
    when 'em_analise' then 'Em análise'
    when 'pendente_correcao' then 'Pendente de correção'
    when 'apto' then 'Apto'
    when 'deferido' then 'Deferido'
    when 'indeferido' then 'Indeferido'
    when 'aguardando_prestacao' then 'Aguardando prestação de contas'
    when 'prestacao_entregue' then 'Prestação entregue'
  end
$$;

-- Documents the request must carry. Minors add the responsible person's documents and the signed consent.
create function public.required_docs(p_is_minor boolean) returns public.doc_type[]
language sql immutable as $$
  select case when p_is_minor
    then array['rg_atleta', 'cpf_atleta', 'comprovante_residencia', 'rg_responsavel', 'cpf_responsavel', 'termo_consentimento']::public.doc_type[]
    else array['rg_atleta', 'cpf_atleta', 'comprovante_residencia']::public.doc_type[]
  end
$$;

create function public.require_field(p_value text, p_label text) returns void
language plpgsql as $$
begin
  if nullif(btrim(coalesce(p_value, '')), '') is null then
    perform public.fail('Falta preencher: ' || p_label || '. Preencha e envie de novo.', 'campo_obrigatorio');
  end if;
end $$;

create function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.staff where user_id = auth.uid())
$$;

create function public.require_staff() returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then
    perform public.fail('Entre com a conta da Secretaria para continuar.', 'nao_autorizado');
  end if;
end $$;

-- Who receives the (simulated) e-mails: the responsible person when the athlete is a minor.
create function public.contact_email(r public.requests) returns text
language sql immutable as $$
  select case when r.is_minor and nullif(btrim(coalesce(r.guardian_email, '')), '') is not null
    then r.guardian_email else r.athlete_email end
$$;

create function public.contact_first_name(r public.requests) returns text
language sql immutable as $$
  select public.first_name(case when r.is_minor and nullif(btrim(coalesce(r.guardian_name, '')), '') is not null
    then r.guardian_name else r.athlete_name end)
$$;

-- Every status change goes through here: it writes the timeline row.
create function public.set_status(
  p_id uuid, p_to public.request_status, p_actor text, p_note text, p_at timestamptz default now()
) returns void
language plpgsql as $$
declare v_from public.request_status;
begin
  select status into v_from from public.requests where id = p_id for update;
  update public.requests set status = p_to where id = p_id;
  insert into public.request_events (request_id, from_status, to_status, actor, note, created_at)
  values (p_id, v_from, p_to, p_actor, p_note, p_at);
end $$;

-- ===================================================== simulated e-mails
-- Rows in email_log. NOTHING is ever sent. `{{link}}` is written literally:
-- the UI swaps it for the athlete's private link.

create function public.log_email(
  r public.requests, p_kind text, p_subject text, p_body text, p_at timestamptz default now()
) returns jsonb
language plpgsql as $$
declare e public.email_log%rowtype;
begin
  insert into public.email_log (request_id, kind, to_address, subject, body, created_at)
  values (r.id, p_kind, public.contact_email(r), p_subject, p_body, p_at)
  returning * into e;
  return jsonb_build_object('kind', e.kind, 'to_address', e.to_address, 'subject', e.subject,
                            'body', e.body, 'created_at', e.created_at);
end $$;

create function public.email_confirmacao(r public.requests, p_at timestamptz default now()) returns jsonb
language sql as $$
  select public.log_email(r, 'confirmacao',
    format('Pedido %s recebido', r.protocol),
    format(E'Olá, %s!\n\nRecebemos o seu pedido de Auxílio Atleta.\n\nProtocolo: %s\nCompetição: %s, de %s a %s\n\nAcompanhe o pedido por este link, que é só seu:\n{{link}}\n\nGuarde este link. É por ele que você vê o andamento e corrige um documento, se precisar.\n\nSecretaria Municipal de Esporte e Lazer',
      public.contact_first_name(r), r.protocol, r.competition_name,
      public.fmt_date(r.competition_start_date), public.fmt_date(r.competition_end_date)),
    p_at)
$$;

create function public.email_pendencia(r public.requests, p_at timestamptz default now()) returns jsonb
language plpgsql as $$
declare
  n int;
  lines text;
begin
  select count(*), string_agg('• ' || public.doc_label(d.type) || ': ' || coalesce(d.rejection_reason, ''), E'\n' order by d.type)
    into n, lines
  from public.request_documents d
  where d.request_id = r.id and d.status = 'recusado';

  return public.log_email(r, 'pendencia',
    format('Pedido %s: corrija %s', r.protocol, case when n = 1 then '1 documento' else n || ' documentos' end),
    format(E'Olá, %s!\n\nA Secretaria conferiu o pedido %s e pediu uma correção:\n\n%s\n\n%s\n\nEnvie o documento corrigido por este link:\n{{link}}\n\nSecretaria Municipal de Esporte e Lazer',
      public.contact_first_name(r), r.protocol, lines,
      case when n = 1 then 'Corrija só este documento; o resto do pedido está guardado.'
           else 'Corrija só estes documentos; o resto do pedido está guardado.' end),
    p_at);
end $$;

create function public.email_resultado(r public.requests, p_at timestamptz default now()) returns jsonb
language sql as $$
  select case when r.status = 'indeferido' then
    public.log_email(r, 'resultado',
      format('Pedido %s: indeferido', r.protocol),
      format(E'Olá, %s!\n\nO pedido %s foi indeferido pela Secretaria Municipal de Esporte e Lazer.\n\nMotivo: %s\n\nEm caso de dúvida, fale com a Secretaria de Esporte e Lazer.\n\nSecretaria Municipal de Esporte e Lazer',
        public.contact_first_name(r), r.protocol, coalesce(r.decision_reason, '')),
      p_at)
  else
    public.log_email(r, 'resultado',
      format('Pedido %s: deferido', r.protocol),
      format(E'Olá, %s!\n\nO pedido %s foi deferido pela Secretaria Municipal de Esporte e Lazer.\n\nDepois da competição, entregue a prestação de contas na Secretaria em até 3 dias úteis após o fim da competição.\n\nAcompanhe pelo seu link:\n{{link}}\n\nSecretaria Municipal de Esporte e Lazer',
        public.contact_first_name(r), r.protocol),
      p_at)
  end
$$;

create function public.email_lembrete(r public.requests, p_at timestamptz default now()) returns jsonb
language sql as $$
  select public.log_email(r, 'lembrete_prestacao',
    format('Prestação de contas até %s', public.fmt_day(r.accountability_due_date)),
    format(E'Olá, %s!\n\nA competição %s terminou. Agora falta a prestação de contas do pedido %s.\n\nO que entregar: os formulários de prestação de contas preenchidos, impressos e assinados.\nOnde: na Secretaria Municipal de Esporte e Lazer.\nPrazo: até %s (3 dias úteis depois do fim da competição).\n\nOs formulários estão na página da Prefeitura:\nhttps://www.ssparaiso.mg.gov.br/noticias/4020\n\nSecretaria Municipal de Esporte e Lazer',
      public.contact_first_name(r), r.competition_name, r.protocol, public.fmt_date(r.accountability_due_date)),
    p_at)
$$;

-- ========================================================== json shapes

create function public.events_json(p_id uuid) returns jsonb
language sql stable as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'from_status', e.from_status, 'to_status', e.to_status, 'actor', e.actor,
    'note', e.note, 'created_at', e.created_at) order by e.created_at, e.id), '[]'::jsonb)
  from public.request_events e where e.request_id = p_id
$$;

create function public.emails_json(p_id uuid) returns jsonb
language sql stable as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'kind', m.kind, 'to_address', m.to_address, 'subject', m.subject,
    'body', m.body, 'created_at', m.created_at) order by m.created_at, m.id), '[]'::jsonb)
  from public.email_log m where m.request_id = p_id
$$;

create function public.is_late(r public.requests) returns boolean
language sql stable as $$
  select r.status = 'aguardando_prestacao' and r.accountability_due_date is not null
     and public.today_sp() > r.accountability_due_date
$$;

-- What the athlete's private page gets: no CPF, no address, no phone, no file paths.
create function public.public_request_json(r public.requests) returns jsonb
language sql stable as $$
  select jsonb_build_object(
    'protocol', r.protocol,
    'status', r.status,
    'is_minor', r.is_minor,
    'athlete_name', r.athlete_name,
    'contact_email', public.contact_email(r),
    'sport', r.sport,
    'competition_name', r.competition_name,
    'competition_city', r.competition_city,
    'competition_start_date', r.competition_start_date,
    'competition_end_date', r.competition_end_date,
    'window_override', r.window_override,
    'decision_reason', r.decision_reason,
    'accountability_due_date', r.accountability_due_date,
    'accountability_delivered_at', r.accountability_delivered_at,
    'is_late', public.is_late(r),
    'created_at', r.created_at,
    'updated_at', r.updated_at,
    'documents', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'type', d.type, 'status', d.status, 'rejection_reason', d.rejection_reason,
        'version', d.version, 'uploaded_at', d.uploaded_at, 'reviewed_at', d.reviewed_at) order by d.type), '[]'::jsonb)
      from public.request_documents d where d.request_id = r.id),
    'events', public.events_json(r.id),
    'emails', public.emails_json(r.id)
  )
$$;

-- Everything the servidora sees.
create function public.admin_request_json(p_id uuid) returns jsonb
language plpgsql stable as $$
declare r public.requests%rowtype;
begin
  select * into r from public.requests where id = p_id;
  if not found then
    perform public.fail('Não encontramos este pedido. Volte para a fila e abra de novo.', 'pedido_nao_encontrado');
  end if;
  return jsonb_build_object(
    'id', r.id, 'protocol', r.protocol, 'access_token', r.access_token, 'status', r.status,
    'athlete_name', r.athlete_name, 'athlete_cpf', r.athlete_cpf, 'athlete_birth_date', r.athlete_birth_date,
    'athlete_sex', r.athlete_sex, 'athlete_education', r.athlete_education,
    'athlete_nationality', r.athlete_nationality, 'athlete_race', r.athlete_race,
    'athlete_address', r.athlete_address, 'athlete_city', r.athlete_city,
    'athlete_phone', r.athlete_phone, 'athlete_email', r.athlete_email, 'sport', r.sport,
    'is_minor', r.is_minor, 'guardian_name', r.guardian_name, 'guardian_cpf', r.guardian_cpf,
    'guardian_email', r.guardian_email, 'guardian_phone', r.guardian_phone
  ) || jsonb_build_object(
    'competition_name', r.competition_name, 'competition_city', r.competition_city,
    'competition_start_date', r.competition_start_date, 'competition_end_date', r.competition_end_date,
    'window_open', r.competition_start_date - 90, 'window_close', r.competition_start_date - 45,
    'days_until_competition', r.competition_start_date - public.today_sp(),
    'window_override', r.window_override, 'override_reason', r.override_reason,
    'decision_reason', r.decision_reason,
    'accountability_due_date', r.accountability_due_date,
    'accountability_delivered_at', r.accountability_delivered_at,
    'is_late', public.is_late(r),
    'created_at', r.created_at, 'updated_at', r.updated_at,
    'documents', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', d.id, 'type', d.type, 'status', d.status, 'rejection_reason', d.rejection_reason,
        'version', d.version, 'uploaded_at', d.uploaded_at, 'reviewed_at', d.reviewed_at,
        'storage_path', d.storage_path) order by d.type), '[]'::jsonb)
      from public.request_documents d where d.request_id = r.id),
    'events', public.events_json(r.id),
    'emails', public.emails_json(r.id)
  );
end $$;

-- ================================================ athlete (no login) RPC

-- The 45–90 day window for a competition start date, as the server sees it today.
create function public.check_window(p_start date) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'today', public.today_sp(),
    'window_open', p_start - 90,
    'window_close', p_start - 45,
    'allowed', public.today_sp() between p_start - 90 and p_start - 45,
    'days_until_competition', p_start - public.today_sp())
$$;

create function public.check_override_code(p_code text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'valid', o.code is not null,
    'reason', o.reason)
  from (select 1) one
  left join public.window_overrides o
    on o.code = upper(btrim(coalesce(p_code, ''))) and o.used_at is null
$$;

create function public.submit_request(payload jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  a jsonb := case when jsonb_typeof(payload -> 'athlete') = 'object' then payload -> 'athlete' else '{}'::jsonb end;
  g jsonb := case when jsonb_typeof(payload -> 'guardian') = 'object' then payload -> 'guardian' else '{}'::jsonb end;
  c jsonb := case when jsonb_typeof(payload -> 'competition') = 'object' then payload -> 'competition' else '{}'::jsonb end;
  docs jsonb := case when jsonb_typeof(payload -> 'documents') = 'array' then payload -> 'documents' else '[]'::jsonb end;
  v_today date := public.today_sp();
  v_birth date := public.to_date_safe(a ->> 'birth_date');
  v_start date := public.to_date_safe(c ->> 'start_date');
  v_end date := public.to_date_safe(c ->> 'end_date');
  v_cpf text := public.only_digits(a ->> 'cpf');
  v_gcpf text := public.only_digits(g ->> 'cpf');
  v_code text := upper(nullif(btrim(coalesce(payload ->> 'override_code', '')), ''));
  v_override public.window_overrides%rowtype;
  v_use_override boolean := false;
  v_minor boolean;
  v_required public.doc_type[];
  v_missing text;
  r public.requests%rowtype;
  v_email jsonb;
begin
  -- 1. required fields
  perform public.require_field(a ->> 'name', 'nome do atleta');
  perform public.require_field(a ->> 'cpf', 'CPF do atleta');
  perform public.require_field(v_birth::text, 'data de nascimento');
  perform public.require_field(a ->> 'address', 'endereço');
  perform public.require_field(a ->> 'city', 'cidade');
  perform public.require_field(a ->> 'phone', 'telefone');
  perform public.require_field(a ->> 'email', 'e-mail');
  perform public.require_field(a ->> 'sport', 'modalidade');
  perform public.require_field(c ->> 'name', 'nome da competição');
  perform public.require_field(c ->> 'city', 'cidade da competição');
  perform public.require_field(v_start::text, 'data de início da competição');
  perform public.require_field(v_end::text, 'data de fim da competição');

  -- 2. validação do CPF
  if not public.is_valid_cpf(v_cpf) then
    perform public.fail('O CPF do atleta não é válido. Confira os números e tente de novo.', 'cpf_invalido');
  end if;

  -- 3. dates
  if v_end < v_start then
    perform public.fail('A data de fim da competição não pode ser antes da data de início. Corrija as datas.', 'datas_invalidas');
  end if;
  if v_start < v_today then
    perform public.fail('A competição precisa começar em uma data futura. Corrija a data de início.', 'datas_invalidas');
  end if;
  if v_birth > v_today then
    perform public.fail('A data de nascimento não pode ser no futuro. Corrija a data de nascimento.', 'datas_invalidas');
  end if;

  -- 4. submission window: from 90 to 45 days before the competition, both ends included
  if not (v_today between v_start - 90 and v_start - 45) then
    if v_code is null then
      perform public.fail(format(
        'Pedidos devem ser feitos entre 45 e 90 dias antes da competição. Para esta data, o prazo é de %s a %s. Em caso de dúvida, fale com a Secretaria de Esporte e Lazer.',
        public.fmt_day(v_start - 90), public.fmt_day(v_start - 45)), 'fora_da_janela');
    end if;
    select * into v_override from public.window_overrides
      where code = v_code and used_at is null for update;
    if not found then
      perform public.fail('Este código de liberação não vale mais. Peça um novo à Secretaria de Esporte e Lazer.', 'liberacao_invalida');
    end if;
    v_use_override := true;
  end if;

  -- 5. under 18 on the day the competition starts: the responsible person is required
  v_minor := extract(year from age(v_start::timestamp, v_birth::timestamp)) < 18;
  if v_minor then
    if nullif(btrim(coalesce(g ->> 'name', '')), '') is null
       or nullif(btrim(coalesce(g ->> 'cpf', '')), '') is null
       or nullif(btrim(coalesce(g ->> 'email', '')), '') is null
       or nullif(btrim(coalesce(g ->> 'phone', '')), '') is null then
      perform public.fail('O atleta tem menos de 18 anos. Preencha os dados do responsável e envie de novo.', 'responsavel_obrigatorio');
    end if;
    if not public.is_valid_cpf(v_gcpf) then
      perform public.fail('O CPF do responsável não é válido. Confira os números e tente de novo.', 'cpf_responsavel_invalido');
    end if;
  end if;

  -- 6. one file per required document, and the file must really be in the bucket
  v_required := public.required_docs(v_minor);
  select string_agg(public.doc_label(req.t), ', ' order by req.t) into v_missing
  from unnest(v_required) as req(t)
  where not exists (
    select 1
    from jsonb_array_elements(docs) d
    join storage.objects o on o.bucket_id = 'documentos' and o.name = d ->> 'storage_path'
    where d ->> 'type' = req.t::text);
  if v_missing is not null then
    perform public.fail('Falta enviar: ' || v_missing || '. Envie e tente de novo.', 'documento_faltando');
  end if;

  -- 7. write
  insert into public.requests (
    protocol, status,
    athlete_name, athlete_cpf, athlete_birth_date, athlete_sex, athlete_education, athlete_nationality,
    athlete_race, athlete_address, athlete_city, athlete_phone, athlete_email, sport,
    is_minor, guardian_name, guardian_cpf, guardian_email, guardian_phone,
    competition_name, competition_city, competition_start_date, competition_end_date,
    window_override, override_reason, override_by, accountability_due_date
  ) values (
    'AA-' || to_char(v_today, 'YYYY') || '-' || lpad(nextval('public.protocol_seq')::text, 4, '0'), 'enviado',
    btrim(a ->> 'name'), v_cpf, v_birth,
    nullif(btrim(coalesce(a ->> 'sex', '')), ''), nullif(btrim(coalesce(a ->> 'education', '')), ''),
    nullif(btrim(coalesce(a ->> 'nationality', '')), ''), nullif(btrim(coalesce(a ->> 'race', '')), ''),
    btrim(a ->> 'address'), btrim(a ->> 'city'), btrim(a ->> 'phone'), lower(btrim(a ->> 'email')), btrim(a ->> 'sport'),
    v_minor,
    case when v_minor then btrim(g ->> 'name') end,
    case when v_minor then v_gcpf end,
    case when v_minor then lower(btrim(g ->> 'email')) end,
    case when v_minor then btrim(g ->> 'phone') end,
    btrim(c ->> 'name'), btrim(c ->> 'city'), v_start, v_end,
    v_use_override,
    case when v_use_override then v_override.reason end,
    case when v_use_override then v_override.created_by end,
    public.add_business_days(v_end, 3)
  ) returning * into r;

  insert into public.request_documents (request_id, type, storage_path)
  select r.id, req.t,
         (select d ->> 'storage_path' from jsonb_array_elements(docs) d where d ->> 'type' = req.t::text limit 1)
  from unnest(v_required) as req(t);

  insert into public.request_events (request_id, from_status, to_status, actor, note)
  values (r.id, null, 'enviado', 'atleta',
          case when v_use_override then 'Pedido enviado com prazo liberado pela Secretaria' else 'Pedido enviado' end);

  if v_use_override then
    update public.window_overrides set used_at = now(), used_by_request = r.id where id = v_override.id;
  end if;

  v_email := public.email_confirmacao(r);

  return jsonb_build_object(
    'protocol', r.protocol,
    'access_token', r.access_token,
    'status', r.status,
    'is_minor', r.is_minor,
    'window_open', v_start - 90,
    'window_close', v_start - 45,
    'email', v_email);
end $$;

create function public.get_request_by_token(p_token uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r public.requests%rowtype;
begin
  select * into r from public.requests where access_token = p_token;
  if not found then
    perform public.fail('Não encontramos este pedido. Confira se o link está completo.', 'pedido_nao_encontrado');
  end if;
  return public.public_request_json(r);
end $$;

-- The athlete swaps a REJECTED document for a new file. Nothing else can be replaced.
create function public.replace_document(p_token uuid, p_type public.doc_type, p_storage_path text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r public.requests%rowtype;
  d public.request_documents%rowtype;
begin
  select * into r from public.requests where access_token = p_token for update;
  if not found then
    perform public.fail('Não encontramos este pedido. Confira se o link está completo.', 'pedido_nao_encontrado');
  end if;

  select * into d from public.request_documents where request_id = r.id and type = p_type;
  if not found or d.status <> 'recusado' then
    perform public.fail('Este documento não precisa de correção.', 'documento_nao_recusado');
  end if;

  if not exists (select 1 from storage.objects o where o.bucket_id = 'documentos' and o.name = p_storage_path) then
    perform public.fail('Falta enviar: ' || public.doc_label(p_type) || '. Envie e tente de novo.', 'documento_faltando');
  end if;

  update public.request_documents
     set storage_path = p_storage_path, status = 'pendente', rejection_reason = null,
         reviewed_at = null, version = version + 1, uploaded_at = now()
   where id = d.id;

  if r.status = 'pendente_correcao'
     and not exists (select 1 from public.request_documents where request_id = r.id and status = 'recusado') then
    perform public.set_status(r.id, 'em_analise', 'atleta', 'Documento corrigido enviado');
  end if;

  select * into r from public.requests where id = r.id;
  return public.public_request_json(r);
end $$;

-- ====================================================== servidora RPC

create function public.admin_list_requests() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_staff();
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', r.id, 'protocol', r.protocol, 'status', r.status,
      'athlete_name', r.athlete_name, 'sport', r.sport, 'is_minor', r.is_minor,
      'competition_name', r.competition_name, 'competition_city', r.competition_city,
      'competition_start_date', r.competition_start_date, 'competition_end_date', r.competition_end_date,
      'days_until_competition', r.competition_start_date - public.today_sp(),
      'window_override', r.window_override,
      'accountability_due_date', r.accountability_due_date,
      'is_late', public.is_late(r),
      'docs_total', (select count(*) from public.request_documents d where d.request_id = r.id),
      'docs_accepted', (select count(*) from public.request_documents d where d.request_id = r.id and d.status = 'aceito'),
      'docs_rejected', (select count(*) from public.request_documents d where d.request_id = r.id and d.status = 'recusado'),
      'docs_pending', (select count(*) from public.request_documents d where d.request_id = r.id and d.status = 'pendente'),
      'created_at', r.created_at, 'updated_at', r.updated_at
    ) order by r.competition_start_date, r.created_at), '[]'::jsonb)
    from public.requests r);
end $$;

create function public.admin_get_request(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_staff();
  return public.admin_request_json(p_id);
end $$;

-- The servidora opened the request: enviado → em_analise.
create function public.admin_open_request(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_status public.request_status;
begin
  perform public.require_staff();
  select status into v_status from public.requests where id = p_id for update;
  if found and v_status = 'enviado' then
    perform public.set_status(p_id, 'em_analise', 'servidora', 'A Secretaria começou a conferir os documentos');
  end if;
  return public.admin_request_json(p_id);
end $$;

-- Accept or reject ONE document. When none is left pending, the system concludes the review.
create function public.admin_review_document(p_document_id uuid, p_accept boolean, p_reason text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  d public.request_documents%rowtype;
  r public.requests%rowtype;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_pending int;
  v_rejected int;
  v_labels text;
begin
  perform public.require_staff();
  select * into d from public.request_documents where id = p_document_id;
  if not found then
    perform public.fail('Não encontramos este documento. Atualize a página e tente de novo.', 'pedido_nao_encontrado');
  end if;
  select * into r from public.requests where id = d.request_id for update;

  if r.status = 'enviado' then
    perform public.set_status(r.id, 'em_analise', 'servidora', 'A Secretaria começou a conferir os documentos');
    r.status := 'em_analise';
  end if;
  if r.status <> 'em_analise' then
    perform public.fail(format('Este pedido está em "%s" e não permite conferir documentos agora.',
      public.status_label(r.status)), 'transicao_invalida');
  end if;
  if not coalesce(p_accept, false) and v_reason is null then
    perform public.fail('Escreva o motivo da recusa para o atleta saber o que corrigir.', 'motivo_obrigatorio');
  end if;

  update public.request_documents
     set status = case when p_accept then 'aceito' else 'recusado' end::public.doc_status,
         rejection_reason = case when p_accept then null else v_reason end,
         reviewed_at = now()
   where id = d.id;

  select count(*) filter (where status = 'pendente'), count(*) filter (where status = 'recusado'),
         string_agg(public.doc_label(type), ', ' order by type) filter (where status = 'recusado')
    into v_pending, v_rejected, v_labels
  from public.request_documents where request_id = r.id;

  if v_pending = 0 then
    if v_rejected > 0 then
      perform public.set_status(r.id, 'pendente_correcao', 'sistema', 'Correção pedida em: ' || v_labels);
      select * into r from public.requests where id = r.id;
      perform public.email_pendencia(r);
    else
      perform public.set_status(r.id, 'apto', 'sistema', 'Todos os documentos foram aceitos');
    end if;
  end if;

  return public.admin_request_json(r.id);
end $$;

-- The human decision. Only from "Apto": the system never decides merit.
create function public.admin_decide(p_id uuid, p_decision text, p_reason text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r public.requests%rowtype;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  perform public.require_staff();
  select * into r from public.requests where id = p_id for update;
  if not found then
    perform public.fail('Não encontramos este pedido. Volte para a fila e abra de novo.', 'pedido_nao_encontrado');
  end if;
  if p_decision is null or p_decision not in ('deferido', 'indeferido') then
    perform public.fail('Escolha deferir ou indeferir o pedido.', 'transicao_invalida');
  end if;
  if r.status <> 'apto' then
    perform public.fail(format('Só é possível decidir um pedido que está em "Apto". Este está em "%s".',
      public.status_label(r.status)), 'transicao_invalida');
  end if;
  if p_decision = 'indeferido' and v_reason is null then
    perform public.fail('Escreva o motivo do indeferimento.', 'motivo_obrigatorio');
  end if;

  update public.requests set decision_reason = case when p_decision = 'indeferido' then v_reason end where id = r.id;
  perform public.set_status(r.id, p_decision::public.request_status, 'servidora',
    case when p_decision = 'deferido' then 'Pedido deferido pela Secretaria' else 'Pedido indeferido: ' || v_reason end);
  select * into r from public.requests where id = r.id;
  perform public.email_resultado(r);
  return public.admin_request_json(r.id);
end $$;

-- Prototype button: pretends the competition is over. deferido → aguardando_prestacao.
create function public.admin_simulate_competition_end(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r public.requests%rowtype;
begin
  perform public.require_staff();
  select * into r from public.requests where id = p_id for update;
  if not found then
    perform public.fail('Não encontramos este pedido. Volte para a fila e abra de novo.', 'pedido_nao_encontrado');
  end if;
  if r.status <> 'deferido' then
    perform public.fail(format('Só um pedido "Deferido" passa para a prestação de contas. Este está em "%s".',
      public.status_label(r.status)), 'transicao_invalida');
  end if;
  perform public.set_status(r.id, 'aguardando_prestacao', 'sistema',
    'Competição encerrada (simulação). Prestação de contas até ' || public.fmt_date(r.accountability_due_date));
  select * into r from public.requests where id = r.id;
  perform public.email_lembrete(r);
  return public.admin_request_json(r.id);
end $$;

create function public.admin_mark_accountability_delivered(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r public.requests%rowtype;
begin
  perform public.require_staff();
  select * into r from public.requests where id = p_id for update;
  if not found then
    perform public.fail('Não encontramos este pedido. Volte para a fila e abra de novo.', 'pedido_nao_encontrado');
  end if;
  if r.status <> 'aguardando_prestacao' then
    perform public.fail(format('Só dá para marcar a entrega de um pedido em "Aguardando prestação de contas". Este está em "%s".',
      public.status_label(r.status)), 'transicao_invalida');
  end if;
  update public.requests set accountability_delivered_at = now() where id = r.id;
  perform public.set_status(r.id, 'prestacao_entregue', 'servidora', 'Prestação de contas entregue');
  return public.admin_request_json(r.id);
end $$;

-- Window override: a code the athlete uses to submit outside the 45–90 day window.
-- The system records who allowed it and why.
create function public.admin_create_override(p_reason text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';  -- no 0/O/1/I
  v_code text;
  o public.window_overrides%rowtype;
begin
  perform public.require_staff();
  if v_reason is null then
    perform public.fail('Escreva o motivo da liberação.', 'motivo_obrigatorio');
  end if;
  loop
    select string_agg(substr(v_alphabet, 1 + floor(random() * length(v_alphabet))::int, 1), '')
      into v_code from generate_series(1, 8);
    exit when not exists (select 1 from public.window_overrides where code = v_code);
  end loop;
  insert into public.window_overrides (code, reason, created_by)
  values (v_code, v_reason, auth.uid()) returning * into o;
  return jsonb_build_object('code', o.code, 'reason', o.reason, 'created_at', o.created_at,
                            'used_at', null, 'used_by_protocol', null);
end $$;

create function public.admin_list_overrides() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_staff();
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'code', o.code, 'reason', o.reason, 'created_at', o.created_at, 'used_at', o.used_at,
      'used_by_protocol', (select r.protocol from public.requests r where r.id = o.used_by_request)
    ) order by o.created_at desc), '[]'::jsonb)
    from public.window_overrides o);
end $$;

-- =============================================================== grants
-- Nobody calls the helpers directly; only the RPCs below are exposed.
revoke execute on all functions in schema public from public, anon, authenticated;

grant execute on function
  public.is_staff(),
  public.check_window(date),
  public.check_override_code(text),
  public.submit_request(jsonb),
  public.get_request_by_token(uuid),
  public.replace_document(uuid, public.doc_type, text)
to anon, authenticated;

grant execute on function
  public.admin_list_requests(),
  public.admin_get_request(uuid),
  public.admin_open_request(uuid),
  public.admin_review_document(uuid, boolean, text),
  public.admin_decide(uuid, text, text),
  public.admin_simulate_competition_end(uuid),
  public.admin_mark_accountability_delivered(uuid),
  public.admin_create_override(text),
  public.admin_list_overrides()
to authenticated;

-- Tell the API layer the functions changed.
notify pgrst, 'reload schema';
