-- =====================================================================
-- Auxílio Atleta (prototype) · seed
-- 9 FICTIONAL requests, one per situation, so every screen has something
-- to show. Nobody here is a real person; the CPFs are made-up numbers that
-- only pass the checksum. Dates are relative to today, so the seed is
-- always coherent. Each request walks the same helpers the real flow uses
-- (set_status, email_*), so timelines and e-mails look exactly like live ones.
--
-- Protocols AA-<year>-0033 … 0041. Private links (fixed, for testing):
--   /p/00000000-0000-4000-8000-0000000000NN   with NN = 33 … 41
-- The files are the fictitious examples uploaded to `seed/` by db.mjs.
-- =====================================================================

create function pg_temp.cpf_from(base text) returns text
language plpgsql as $$
declare
  s int := 0;
  d1 int;
  d2 int;
begin
  for i in 1..9 loop s := s + substr(base, i, 1)::int * (11 - i); end loop;
  d1 := (s * 10) % 11;
  if d1 = 10 then d1 := 0; end if;
  s := d1 * 2;
  for i in 1..9 loop s := s + substr(base, i, 1)::int * (12 - i); end loop;
  d2 := (s * 10) % 11;
  if d2 = 10 then d2 := 0; end if;
  return base || d1::text || d2::text;
end $$;

create function pg_temp.seed_request(
  p_nn int, p_status public.request_status,
  p_name text, p_cpf_base text, p_birth date, p_sex text, p_sport text,
  p_address text, p_phone text, p_email text,
  p_comp text, p_comp_city text, p_start date, p_days int,
  p_created timestamptz,
  p_guardian_name text default null, p_guardian_cpf_base text default null,
  p_guardian_email text default null, p_guardian_phone text default null,
  p_override_reason text default null,
  p_decision_reason text default null,
  p_rejected public.doc_type default null, p_rejection_reason text default null
) returns uuid
language plpgsql as $$
declare
  r public.requests%rowtype;
  v_minor boolean := p_guardian_name is not null;
  v_end date := p_start + p_days;
  v_t timestamptz;
begin
  insert into public.requests (
    protocol, access_token, status,
    athlete_name, athlete_cpf, athlete_birth_date, athlete_sex, athlete_education, athlete_nationality,
    athlete_race, athlete_address, athlete_city, athlete_phone, athlete_email, sport,
    is_minor, guardian_name, guardian_cpf, guardian_email, guardian_phone,
    competition_name, competition_city, competition_start_date, competition_end_date,
    window_override, override_reason, accountability_due_date, created_at
  ) values (
    'AA-' || to_char(p_created at time zone 'America/Sao_Paulo', 'YYYY') || '-' || lpad(p_nn::text, 4, '0'),
    ('00000000-0000-4000-8000-' || lpad(p_nn::text, 12, '0'))::uuid, 'enviado',
    p_name, pg_temp.cpf_from(p_cpf_base), p_birth, p_sex, null, 'Brasileira',
    null, p_address, 'São Sebastião do Paraíso', p_phone, p_email, p_sport,
    v_minor, p_guardian_name,
    case when v_minor then pg_temp.cpf_from(p_guardian_cpf_base) end, p_guardian_email, p_guardian_phone,
    p_comp, p_comp_city, p_start, v_end,
    p_override_reason is not null, p_override_reason, public.add_business_days(v_end, 3), p_created
  ) returning * into r;

  insert into public.request_documents (request_id, type, storage_path, uploaded_at)
  select r.id, t, 'seed/' || t::text || '.jpg', p_created
  from unnest(public.required_docs(v_minor)) as t;

  insert into public.request_events (request_id, from_status, to_status, actor, note, created_at)
  values (r.id, null, 'enviado', 'atleta',
          case when p_override_reason is not null then 'Pedido enviado com prazo liberado pela Secretaria' else 'Pedido enviado' end,
          p_created);
  perform public.email_confirmacao(r, p_created);
  if p_status = 'enviado' then return r.id; end if;

  -- the servidora opens it the next working moment
  v_t := p_created + interval '23 hours';
  perform public.set_status(r.id, 'em_analise', 'servidora', 'A Secretaria começou a conferir os documentos', v_t);
  if p_status = 'em_analise' then
    update public.request_documents set status = 'aceito', reviewed_at = v_t + interval '5 minutes'
     where request_id = r.id and type in ('rg_atleta', 'cpf_atleta');
    return r.id;
  end if;

  if p_status = 'pendente_correcao' then
    update public.request_documents set status = 'aceito', reviewed_at = v_t + interval '6 minutes'
     where request_id = r.id and type <> p_rejected;
    update public.request_documents
       set status = 'recusado', rejection_reason = p_rejection_reason, reviewed_at = v_t + interval '8 minutes',
           storage_path = case when p_rejected = 'comprovante_residencia'
                               then 'seed/comprovante_residencia_antigo.jpg' else storage_path end
     where request_id = r.id and type = p_rejected;
    perform public.set_status(r.id, 'pendente_correcao', 'sistema',
      'Correção pedida em: ' || public.doc_label(p_rejected), v_t + interval '8 minutes');
    select * into r from public.requests where id = r.id;
    perform public.email_pendencia(r, v_t + interval '8 minutes');
    return r.id;
  end if;

  update public.request_documents set status = 'aceito', reviewed_at = v_t + interval '10 minutes'
   where request_id = r.id;
  perform public.set_status(r.id, 'apto', 'sistema', 'Todos os documentos foram aceitos', v_t + interval '10 minutes');
  if p_status = 'apto' then return r.id; end if;

  v_t := v_t + interval '1 day';
  if p_status = 'indeferido' then
    update public.requests set decision_reason = p_decision_reason where id = r.id;
    perform public.set_status(r.id, 'indeferido', 'servidora', 'Pedido indeferido: ' || p_decision_reason, v_t);
    select * into r from public.requests where id = r.id;
    perform public.email_resultado(r, v_t);
    return r.id;
  end if;
  perform public.set_status(r.id, 'deferido', 'servidora', 'Pedido deferido pela Secretaria', v_t);
  select * into r from public.requests where id = r.id;
  perform public.email_resultado(r, v_t);
  if p_status = 'deferido' then return r.id; end if;

  -- the competition is over
  v_t := (v_end::timestamp + interval '18 hours') at time zone 'America/Sao_Paulo';
  perform public.set_status(r.id, 'aguardando_prestacao', 'sistema',
    'Competição encerrada. Prestação de contas até ' || public.fmt_date(r.accountability_due_date), v_t);
  select * into r from public.requests where id = r.id;
  perform public.email_lembrete(r, v_t);
  if p_status = 'aguardando_prestacao' then return r.id; end if;

  v_t := v_t + interval '2 days';
  update public.requests set accountability_delivered_at = v_t where id = r.id;
  perform public.set_status(r.id, 'prestacao_entregue', 'servidora', 'Prestação de contas entregue', v_t);
  return r.id;
end $$;

do $$
declare
  d date := public.today_sp();
  v_id uuid;
begin
  -- 0033 · prestação entregue · competition ended 40 days ago
  perform pg_temp.seed_request(33, 'prestacao_entregue',
    'Rafael Monteiro Dias', '412587963', date '1998-05-09', 'Masculino', 'Ciclismo',
    'Rua das Mangueiras, 310 · Alto da Colina', '(35) 99999-0133', 'rafael.dias@exemplo.com',
    'Volta Ciclística do Sul de Minas', 'Poços de Caldas', d - 42, 2,
    ((d - 42 - 70)::timestamp + interval '10 hours') at time zone 'America/Sao_Paulo');

  -- 0034 · aguardando prestação, ATRASADA · competition ended 12 days ago
  perform pg_temp.seed_request(34, 'aguardando_prestacao',
    'Camila Andrade Nunes', '385219746', date '2001-11-30', 'Feminino', 'Judô',
    'Rua dos Girassóis, 75 · Parque das Águas', '(35) 99999-0134', 'camila.nunes@exemplo.com',
    'Copa Minas de Judô', 'Uberlândia', d - 14, 2,
    ((d - 14 - 65)::timestamp + interval '10 hours') at time zone 'America/Sao_Paulo');

  -- 0035 · aguardando prestação, still within the 3 business days · competition ended yesterday
  perform pg_temp.seed_request(35, 'aguardando_prestacao',
    'Thiago Barbosa Lima', '527948163', date '1995-02-17', 'Masculino', 'Xadrez',
    'Rua das Palmeiras, 18 · Jardim das Palmeiras', '(35) 99999-0135', 'thiago.lima@exemplo.com',
    'Aberto de Xadrez de Franca', 'Franca', d - 2, 1,
    ((d - 2 - 80)::timestamp + interval '10 hours') at time zone 'America/Sao_Paulo');

  -- 0036 · indeferido · competition in 20 days
  perform pg_temp.seed_request(36, 'indeferido',
    'Juliana Castro Reis', '296174385', date '2003-07-04', 'Feminino', 'Skate',
    'Rua do Sol, 402 · Morada do Sol', '(35) 99999-0136', 'juliana.reis@exemplo.com',
    'Circuito Paulista de Skate Amador', 'São Paulo', d + 20, 1,
    ((d + 20 - 50)::timestamp + interval '10 hours') at time zone 'America/Sao_Paulo',
    p_decision_reason => 'A competição não faz parte do calendário oficial da modalidade.');

  -- 0037 · deferido · competition in 25 days
  perform pg_temp.seed_request(37, 'deferido',
    'Bruno Carvalho Pires', '641829357', date '1999-09-21', 'Masculino', 'Taekwondo',
    'Rua das Acácias, 256 · Vila Esperança', '(35) 99999-0137', 'bruno.pires@exemplo.com',
    'Open Ribeirão Preto de Taekwondo', 'Ribeirão Preto', d + 25, 1,
    ((d + 25 - 55)::timestamp + interval '10 hours') at time zone 'America/Sao_Paulo');

  -- 0038 · apto · competition in 38 days · submitted after the window closed, with a liberação
  v_id := pg_temp.seed_request(38, 'apto',
    'Larissa Moura Teixeira', '758312964', date '2002-01-12', 'Feminino', 'Tênis de mesa',
    'Rua das Hortênsias, 64 · Alto da Colina', '(35) 99999-0138', 'larissa.teixeira@exemplo.com',
    'Circuito Mineiro de Tênis de Mesa', 'Belo Horizonte', d + 38, 1,
    now() - interval '3 days',
    p_override_reason => 'A convocação da federação chegou depois do prazo.');
  insert into public.window_overrides (code, reason, created_at, used_at, used_by_request)
  values ('K7M2QX9A', 'A convocação da federação chegou depois do prazo.',
          now() - interval '3 days 2 hours', now() - interval '3 days', v_id);

  -- 0039 · pendente de correção · MINOR (16) with the responsible person · consent form rejected
  perform pg_temp.seed_request(39, 'pendente_correcao',
    'Miguel Araújo Santos', '913574268', (d + 47 - interval '16 years 4 months')::date, 'Masculino', 'Natação',
    'Rua dos Ipês, 48 · Jardim das Palmeiras', '(35) 99999-0139', 'sandra.santos@exemplo.com',
    'Festival Sudeste de Natação Juvenil', 'Ribeirão Preto', d + 47, 1,
    now() - interval '50 hours',
    p_guardian_name => 'Sandra Araújo Santos', p_guardian_cpf_base => '174963825',
    p_guardian_email => 'sandra.santos@exemplo.com', p_guardian_phone => '(35) 99999-0139',
    p_rejected => 'termo_consentimento', p_rejection_reason => 'O termo está sem a assinatura do responsável.');

  -- 0040 · em análise · competition in 55 days · two documents accepted, one still to check
  perform pg_temp.seed_request(40, 'em_analise',
    'Fernanda Rocha Martins', '862493571', date '2000-04-28', 'Feminino', 'Atletismo',
    'Rua das Orquídeas, 133 · Parque das Águas', '(35) 99999-0140', 'fernanda.martins@exemplo.com',
    'Corrida Regional de Passos', 'Passos', d + 55, 2,
    now() - interval '26 hours');

  -- 0041 · enviado · competition in 70 days · nothing checked yet
  perform pg_temp.seed_request(41, 'enviado',
    'Gabriel Souza Prado', '349761852', date '2004-10-06', 'Masculino', 'Karatê',
    'Rua das Violetas, 9 · Morada do Sol', '(35) 99999-0141', 'gabriel.prado@exemplo.com',
    'Campeonato Mineiro de Karatê', 'Belo Horizonte', d + 70, 1,
    now() - interval '2 hours');
end $$;

-- The next live request is AA-<year>-0042.
alter sequence public.protocol_seq restart with 42;

select protocol, status, competition_start_date from public.requests order by competition_start_date;
