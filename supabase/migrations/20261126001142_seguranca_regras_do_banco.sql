-- seguranca regras do banco
--
-- Este arquivo roda numa transação só: se algo falhar, nada é aplicado.
-- Não use BEGIN/COMMIT. Depois de aplicada (npm run migrate), NÃO edite
-- esta migration: crie outra.
--
-- Regras que só o banco garante (a API do Supabase é alcançável sem passar
-- pelo /api, então o backend não substitui nada disto):
--   1. login anônimo não usa o bucket documentos
--   2. só maiores de 18 anos criam a própria conta
--   3. a data de nascimento não quebra as regras de idade depois do cadastro
--   4. data do requerimento e prazo da prestação de contas: só a Secretaria
--   5. limite de dependentes por conta (5 no total, 3 a cada 24 h)
--   6. CPF com dígitos verificadores válidos
-- Teste: supabase/tests/rls_usuario_dependente.sql
--
-- ANTES DE APLICAR, rode no SQL Editor (só leitura). Se aparecer alguma
-- linha, as constraints de CPF entram como NOT VALID: valem para linhas
-- novas, e as linhas listadas só podem ser editadas depois de corrigir o CPF.
--
--   with c as (
--     select 'pessoa' as tabela, cpf from public.pessoa
--     union all
--     select 'dados_bancarios', cpf from public.dados_bancarios
--   )
--   select tabela, count(*) as invalidos
--   from c
--   where cpf ~ '^(.)\1{10}$'
--      or (select sum(substr(cpf, i, 1)::int * (11 - i)) from generate_series(1, 9) i) * 10 % 11 % 10 <> substr(cpf, 10, 1)::int
--      or (select sum(substr(cpf, i, 1)::int * (12 - i)) from generate_series(1, 10) i) * 10 % 11 % 10 <> substr(cpf, 11, 1)::int
--   group by tabela;

-- ==================================================================
-- 1. Storage: login anônimo não usa o bucket documentos
-- ==================================================================
-- As tabelas já têm a política restritiva *_bloqueia_anonimo; o Storage não
-- tinha. Só importa se alguém ligar "Anonymous sign-ins" no painel.
create policy documentos_bloqueia_anonimo on storage.objects
  as restrictive for all to authenticated
  using (
    bucket_id <> 'documentos'
    or (select (auth.jwt() ->> 'is_anonymous')::boolean) is not true
  )
  with check (
    bucket_id <> 'documentos'
    or (select (auth.jwt() ->> 'is_anonymous')::boolean) is not true
  );

-- ==================================================================
-- 2. Só maiores de 18 anos criam a própria conta
-- ==================================================================
-- Mesma regra da tela de cadastro. O menor entra como dependente, pela
-- public.cadastrar_dependente (a pessoa dele tem id aleatório e não passa
-- por este ramo).
create or replace function private.pessoa_cria_usuario()
 returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_email text;
begin
  if new.id_pessoa is distinct from (select auth.uid()) then
    return null;
  end if;
  if new.data_nascimento > (current_date - interval '18 years')::date then
    raise exception 'Só maiores de 18 anos criam conta. Menores entram como dependentes de um responsável.'
      using errcode = '22023';
  end if;
  select u.email into v_email from auth.users u where u.id = new.id_pessoa;
  if v_email is null then
    raise exception 'O login precisa de um e-mail antes do cadastro da pessoa';
  end if;
  insert into public.usuario (id_usuario, email) values (new.id_pessoa, v_email);
  return null;
end;
$$;
revoke execute on function private.pessoa_cria_usuario() from public, anon, authenticated, service_role;

-- ==================================================================
-- 3. Data de nascimento coerente com as regras de idade
-- ==================================================================
-- Só age quando a data muda: quem faz 18 anos com o tempo não é afetado.
-- Vale para todos (inclusive admin e secret key): um dependente com 18+ ou
-- uma conta de menor quebram o modelo (docs/modelo-pessoa-usuario.md).
create or replace function private.protege_data_nascimento()
 returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_maioridade date := (current_date - interval '18 years')::date;
begin
  if new.data_nascimento is not distinct from old.data_nascimento then
    return new;
  end if;
  if new.data_nascimento <= v_maioridade
     and exists (select 1 from public.dependente d where d.fk_pessoa_id_pessoa = new.id_pessoa) then
    raise exception 'O dependente precisa ter menos de 18 anos. Para corrigir, procure a Secretaria.'
      using errcode = '22023';
  end if;
  if new.data_nascimento > v_maioridade
     and exists (select 1 from public.usuario u where u.id_usuario = new.id_pessoa) then
    raise exception 'Quem tem conta precisa ter 18 anos ou mais.'
      using errcode = '22023';
  end if;
  return new;
end;
$$;
revoke execute on function private.protege_data_nascimento() from public, anon, authenticated, service_role;

create trigger pessoa_protege_data_nascimento
  before update of data_nascimento on public.pessoa
  for each row execute function private.protege_data_nascimento();

-- ==================================================================
-- 4. Datas que só a Secretaria define
-- ==================================================================
-- Sem isso o atleta podia antedatar o requerimento e estender o próprio prazo
-- da prestação de contas. Como no forca_status_pendente, o valor enviado é
-- ignorado (não dá erro). Não é security definer de propósito: o
-- current_user precisa ser o de quem chama.
create or replace function private.protege_datas_da_secretaria()
 returns trigger language plpgsql set search_path = ''
as $$
begin
  -- backend com secret key (service_role), migrations/painel (postgres) e admins definem as datas
  if current_user in ('postgres', 'service_role') then
    return new;
  end if;
  if (select private.is_admin()) then
    return new;
  end if;

  if tg_table_name = 'auxilio' then
    if tg_op = 'INSERT' then
      -- o servidor roda em UTC; depois das 21h o current_date já é amanhã no Brasil
      new.data_requerimento := (now() at time zone 'America/Sao_Paulo')::date;
    else
      new.data_requerimento := old.data_requerimento;
    end if;
  elsif tg_table_name = 'prestacao_contas' then
    if tg_op = 'INSERT' then
      new.data_limite := null;
    else
      new.data_limite := old.data_limite;
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function private.protege_datas_da_secretaria() from public, anon, authenticated, service_role;

create trigger auxilio_protege_datas
  before insert or update on public.auxilio
  for each row execute function private.protege_datas_da_secretaria();
create trigger prestacao_contas_protege_datas
  before insert or update on public.prestacao_contas
  for each row execute function private.protege_datas_da_secretaria();

-- ==================================================================
-- 5. Limite de dependentes por conta
-- ==================================================================
-- Cadastrar o CPF de outra pessoa como dependente impede essa pessoa de se
-- cadastrar. O limite contém o abuso em massa: 5 dependentes por conta e 3
-- cadastros a cada 24 h. Os cadastros recentes saem da auditoria, então
-- apagar e cadastrar de novo continua contando.
create index if not exists auditoria_usuario_tabela_idx
  on private.auditoria (usuario, tabela, ocorrido_em);

create or replace function public.cadastrar_dependente(
  p_nome text,
  p_cpf text,
  p_data_nascimento date,
  p_genero text,
  p_vinculo text,
  p_rg text default null
)
 returns uuid
 language plpgsql
 security definer
 set search_path = ''
as $$
declare
  v_responsavel uuid := (select auth.uid());
  v_nascimento_responsavel date;
  v_id uuid;
begin
  select p.data_nascimento into v_nascimento_responsavel
  from public.usuario u
  join public.pessoa p on p.id_pessoa = u.id_usuario
  where u.id_usuario = v_responsavel;

  if not found then
    raise exception 'Só quem concluiu o próprio cadastro pode adicionar dependentes.'
      using errcode = '42501';
  end if;
  if v_nascimento_responsavel > (current_date - interval '18 years')::date then
    raise exception 'O responsável precisa ter 18 anos ou mais.'
      using errcode = '42501';
  end if;
  if p_data_nascimento is null or p_data_nascimento <= (current_date - interval '18 years')::date then
    raise exception 'O dependente precisa ter menos de 18 anos.'
      using errcode = '22023';
  end if;

  -- duas chamadas ao mesmo tempo do mesmo responsável não passam juntas pela contagem
  perform pg_advisory_xact_lock(hashtext(v_responsavel::text));

  if (select count(*) from public.dependente d
      where d.fk_responsavel_id_usuario = v_responsavel) >= 5 then
    raise exception 'Limite de 5 dependentes por conta. Procure a Secretaria.'
      using errcode = '54000';
  end if;
  if (select count(*) from private.auditoria a
      where a.usuario = v_responsavel
        and a.tabela = 'dependente'
        and a.operacao = 'INSERT'
        and a.ocorrido_em > now() - interval '24 hours') >= 3 then
    raise exception 'Limite de 3 dependentes cadastrados a cada 24 horas. Tente mais tarde ou procure a Secretaria.'
      using errcode = '54000';
  end if;

  begin
    insert into public.pessoa (nome, cpf, data_nascimento, genero, rg)
    values (p_nome, p_cpf, p_data_nascimento, p_genero, p_rg)
    returning id_pessoa into v_id;
  exception when unique_violation then
    -- mensagem genérica: não repete o documento nem diz de quem ele é
    raise exception 'CPF ou RG já cadastrado. Procure a Secretaria.'
      using errcode = '23505';
  end;

  insert into public.dependente (fk_pessoa_id_pessoa, fk_responsavel_id_usuario, vinculo)
  values (v_id, v_responsavel, p_vinculo);

  return v_id;
end;
$$;
revoke execute on function public.cadastrar_dependente(text, text, date, text, text, text) from public, anon, service_role;
grant execute on function public.cadastrar_dependente(text, text, date, text, text, text) to authenticated;

-- ==================================================================
-- 6. CPF com dígitos verificadores válidos
-- ==================================================================
-- O CHECK de formato (11 dígitos) já existe; este confere os dois dígitos
-- verificadores e recusa os 11 dígitos iguais. A CHECK executa com o papel
-- de quem grava, por isso o execute vai para authenticated e service_role
-- (sem ele, o insert pela API e pela secret key falharia).
create or replace function private.cpf_valido(p_cpf text)
 returns boolean language plpgsql immutable set search_path = ''
as $$
declare
  v_soma integer;
begin
  if p_cpf is null or p_cpf !~ '^[0-9]{11}$' or p_cpf ~ '^(.)\1{10}$' then
    return false;
  end if;
  -- posição 10: pesos 10..2 nos 9 primeiros; posição 11: pesos 11..2 nos 10 primeiros
  for v_posicao in 10..11 loop
    v_soma := 0;
    for i in 1..(v_posicao - 1) loop
      v_soma := v_soma + substr(p_cpf, i, 1)::integer * (v_posicao + 1 - i);
    end loop;
    if v_soma * 10 % 11 % 10 <> substr(p_cpf, v_posicao, 1)::integer then
      return false;
    end if;
  end loop;
  return true;
end;
$$;
revoke execute on function private.cpf_valido(text) from public, anon;
grant execute on function private.cpf_valido(text) to authenticated, service_role;

-- NOT VALID: vale já para linhas novas e editadas; as existentes são
-- conferidas logo abaixo.
alter table public.pessoa
  add constraint pessoa_cpf_valido check (private.cpf_valido(cpf)) not valid;
alter table public.dados_bancarios
  add constraint dados_bancarios_cpf_valido check (private.cpf_valido(cpf)) not valid;

do $$
begin
  if not exists (select 1 from public.pessoa where not private.cpf_valido(cpf)) then
    alter table public.pessoa validate constraint pessoa_cpf_valido;
  else
    raise notice 'pessoa tem CPF inválido: pessoa_cpf_valido fica NOT VALID até corrigir (veja a consulta no topo)';
  end if;
  if not exists (select 1 from public.dados_bancarios where not private.cpf_valido(cpf)) then
    alter table public.dados_bancarios validate constraint dados_bancarios_cpf_valido;
  else
    raise notice 'dados_bancarios tem CPF inválido: dados_bancarios_cpf_valido fica NOT VALID até corrigir (veja a consulta no topo)';
  end if;
end $$;
