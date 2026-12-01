-- Foto do schema atual do banco. Gerado por `npm run db:pull` — NÃO editar.
-- Para mudar o banco, crie uma migration (npm run migrate:new -- nome).
-- Rodar o db:pull de novo e ver o `git diff` mostra mudanças feitas fora das migrations.

-- ==================================================================
-- Extensões
-- ==================================================================

create extension if not exists pg_stat_statements with schema extensions;
create extension if not exists pgcrypto with schema extensions;
create extension if not exists supabase_vault with schema vault;
create extension if not exists "uuid-ossp" with schema extensions;

-- ==================================================================
-- Schemas
-- ==================================================================

create schema if not exists "private";

-- ==================================================================
-- Tabelas
-- ==================================================================

create table private.auditoria (
  id bigint generated always as identity not null,
  ocorrido_em timestamp with time zone default now() not null,
  usuario uuid,
  papel text,
  tabela text not null,
  operacao text not null,
  antes jsonb,
  depois jsonb
);

create table public.admins (
  user_id uuid not null,
  created_at timestamp with time zone default now()
);

create table public.atleta (
  id_atleta bigint generated always as identity not null,
  paratleta boolean,
  recebe_bolsa_atleta boolean,
  fk_pessoa_id_pessoa uuid not null,
  contrato_formal_entidade boolean,
  modalidade_principal character varying(50)
);

create table public.auxilio (
  id_auxilio bigint generated always as identity not null,
  status_auxilio character varying(50) default 'Rascunho'::character varying not null,
  justificativa text,
  data_requerimento date,
  valor_auxilio numeric(10,2),
  transporte boolean,
  hospedagem boolean,
  quant_diaria integer,
  alimentacao boolean,
  taxa_inscricao boolean,
  km_distancia numeric(8,2),
  fk_dados_bancarios_id_dadobancario bigint,
  fk_competicao_id_competicao bigint,
  fk_pessoa_id_pessoa uuid not null,
  enviado_em timestamp with time zone,
  idade_no_envio smallint,
  deferido_em timestamp with time zone,
  relevancia text,
  motivo character varying(60),
  motivo_descricao text,
  liberado_em date,
  devolucao_valor numeric(10,2),
  devolucao_confirmada_em timestamp with time zone,
  termos_aceitos_em timestamp with time zone,
  declaracao_em timestamp with time zone
);

create table public.ciclo_verba (
  ano smallint not null,
  verba_total numeric(14,2) not null,
  teto numeric(14,2) generated always as (round((verba_total * 0.01), 2)) stored,
  atualizado_em timestamp with time zone default now() not null
);

create table public.competicao (
  id_competicao bigint generated always as identity not null,
  nome_evento character varying(150) not null,
  modalidade character varying(100),
  categoria character varying(50),
  local character varying(150),
  data date,
  realizacao character varying(150),
  comprovacao text,
  resultado_comppassada character varying(100),
  nivel_comppassada character varying(50),
  fk_atleta_id_atleta bigint,
  fk_equipe_id_equipe bigint,
  data_termino date,
  fk_auxilio_id_auxilio bigint,
  cidade_uf character varying(60)
);

create table public.comprovante (
  id_comprovante bigint generated always as identity not null,
  fk_auxilio_id_auxilio bigint not null,
  fk_prestacao_de_contas_id_prestdecontas bigint,
  comprovante_foto text,
  status_comprovante character varying(50) default 'Pendente'::character varying not null,
  tipo_despesa character varying(50),
  data_emissao date,
  valor numeric(10,2),
  cnpj_emissor character(14),
  descricao text,
  emitida_em_nome_de character varying(20),
  fk_documento_id_documento bigint,
  motivo_recusa text
);

create table public.configuracao (
  id boolean default true not null,
  solicitacoes_fechadas boolean default false not null,
  mensagem_fechado text,
  bloqueio_por_prestacao boolean default true not null,
  faixas_km jsonb default '[{"ateKm": 100, "valor": 200}, {"ateKm": 200, "valor": 300}, {"ateKm": null, "valor": 400}]'::jsonb not null,
  valor_maximo_atleta numeric(10,2),
  atualizado_em timestamp with time zone default now() not null
);

create table public.dados_bancarios (
  id_dadobancario bigint generated always as identity not null,
  banco character varying(50) not null,
  agencia character varying(10) not null,
  conta character varying(20) not null,
  fk_pessoa_id_pessoa uuid not null,
  fk_titular_id_pessoa uuid not null,
  tipo_conta character varying(10)
);

create table public.dependente (
  id_dependente bigint generated always as identity not null,
  fk_pessoa_id_pessoa uuid not null,
  fk_responsavel_id_usuario uuid not null,
  vinculo character varying(20) not null
);

create table public.documento (
  id_documento bigint generated always as identity not null,
  fk_pessoa_id_pessoa uuid not null,
  fk_auxilio_id_auxilio bigint,
  categoria character varying(40) not null,
  caminho text not null,
  enviado_em timestamp with time zone default now() not null,
  fk_competicao_id_competicao bigint
);

create table public.endereco (
  id_endereco bigint generated always as identity not null,
  rua character varying(150) not null,
  numero character varying(10) not null,
  bairro character varying(50) not null,
  cep character(8) not null,
  cidade character varying(50) not null,
  estado_uf character varying(25) not null,
  ativo boolean default true,
  fk_pessoa_id_pessoa uuid,
  fk_entidade_desportiva_id_entidade_desportiva bigint,
  fk_equipe_id_equipe bigint,
  complemento character varying(100)
);

create table public.entidade_desportiva (
  id_entdesportiva bigint generated always as identity not null,
  nome character varying(150) not null,
  email character varying(150),
  numero_atleta character varying(30),
  cnpj character(14),
  fk_atleta_id_atleta bigint
);

create table public.equipe (
  id_equipe bigint generated always as identity not null,
  nome_equipe character varying(30) not null,
  razao_social character varying(150),
  telefone character varying(15),
  email character varying(50),
  termo_compromisso text,
  criado_por uuid default auth.uid()
);

create table public.equipe_pessoa (
  id_equipe_pessoa bigint generated always as identity not null,
  lider boolean,
  fk_pessoa_id_pessoa uuid not null,
  fk_equipe_id_equipe bigint not null
);

create table public.escolaridade (
  id_escolaridade bigint generated always as identity not null,
  descricao character varying(50) not null
);

create table public.evento (
  id_evento bigint generated always as identity not null,
  fk_auxilio_id_auxilio bigint not null,
  situacao character varying(50) not null,
  ocorrido_em timestamp with time zone default now() not null,
  autor uuid,
  origem character varying(15) not null
);

create table public.feriado (
  dia date not null,
  descricao character varying(100) not null
);

create table public.lei (
  id_lei bigint generated always as identity not null,
  titulo character varying(200) not null,
  numero character varying(50),
  descricao text,
  arquivo_caminho text not null,
  criado_em timestamp with time zone default now() not null
);

create table public.nacionalidade (
  id_nacionalidade bigint generated always as identity not null,
  nacionalidade character varying(50) not null
);

create table public.pendencia (
  id_pendencia bigint generated always as identity not null,
  fk_auxilio_id_auxilio bigint not null,
  item character varying(100) not null,
  comentario text not null,
  prazo date,
  criada_em timestamp with time zone default now() not null,
  resolvida_em timestamp with time zone
);

create table public.pessoa (
  id_pessoa uuid default gen_random_uuid() not null,
  nome character varying(150) not null,
  cpf character(11) not null,
  data_nascimento date not null,
  tempo_residencia date,
  vinculo_empregaticio boolean,
  rg character varying(20),
  orgao_expedidor character varying(20),
  genero character varying(20),
  estado_civil character varying(30),
  filiacao_pai character varying(150),
  filiacao_mae character varying(150),
  fk_escolaridade_id_escolaridade bigint,
  fk_nacionalidade_id_nacionalidade bigint,
  termos_aceitos_em timestamp with time zone,
  rg_uf character(2)
);

create table public.prestacao_contas (
  id_prestacao_conta bigint generated always as identity not null,
  data_limite date,
  data_entrega date,
  relatorio_resultado text,
  status_prestacao_contas character varying(50) default 'Pendente'::character varying not null,
  valor_total_gasto numeric(10,2),
  fk_auxilio_id_auxilio bigint not null,
  colocacao character varying(100)
);

create table public.telefones (
  id_telefone bigint generated always as identity not null,
  telefone_celular character varying(15),
  telefone_fixo character varying(15),
  fk_pessoa_id_pessoa uuid not null
);

create table public.usuario (
  id_usuario uuid not null,
  email character varying(150) not null,
  created_at timestamp with time zone default now() not null
);


-- ==================================================================
-- Funções
-- ==================================================================

set check_function_bodies = false;

CREATE OR REPLACE FUNCTION private.cnpj_valido(p_cnpj text)
 RETURNS boolean
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
declare
  v_pesos integer[] := array[6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  v_soma integer;
  v_resto integer;
begin
  if p_cnpj is null or p_cnpj !~ '^[0-9]{14}$' or p_cnpj ~ '^(.)\1{13}$' then
    return false;
  end if;
  -- dígito 13: pesos 5..2,9..2 nos 12 primeiros; dígito 14: pesos 6..2,9..2 nos 13 primeiros
  for v_posicao in 13..14 loop
    v_soma := 0;
    for i in 1..(v_posicao - 1) loop
      v_soma := v_soma + substr(p_cnpj, i, 1)::integer * v_pesos[i + 14 - v_posicao];
    end loop;
    v_resto := v_soma % 11;
    if (case when v_resto < 2 then 0 else 11 - v_resto end) <> substr(p_cnpj, v_posicao, 1)::integer then
      return false;
    end if;
  end loop;
  return true;
end;
$function$;

CREATE OR REPLACE FUNCTION private.confere_titular_da_conta()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if new.fk_titular_id_pessoa = new.fk_pessoa_id_pessoa then
    return new;
  end if;
  if exists (
    select 1 from public.dependente d
    where d.fk_pessoa_id_pessoa = new.fk_pessoa_id_pessoa
      and d.fk_responsavel_id_usuario = new.fk_titular_id_pessoa
  ) then
    return new;
  end if;
  raise exception 'O titular da conta precisa ser o atleta ou o responsável por ele.'
    using errcode = '23514';
end;
$function$;

CREATE OR REPLACE FUNCTION private.cpf_valido(p_cpf text)
 RETURNS boolean
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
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
$function$;

CREATE OR REPLACE FUNCTION private.eh_dono_atleta(p_id_atleta bigint)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from public.atleta
    where id_atleta = p_id_atleta
      and fk_pessoa_id_pessoa in (select private.pessoas_geridas())
  );
$function$;

CREATE OR REPLACE FUNCTION private.eh_dono_auxilio(p_id_auxilio bigint)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from public.auxilio
    where id_auxilio = p_id_auxilio
      and fk_pessoa_id_pessoa in (select private.pessoas_geridas())
  );
$function$;

CREATE OR REPLACE FUNCTION private.eh_dono_entidade(p_id_entidade bigint)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1
    from public.entidade_desportiva e
    join public.atleta a on a.id_atleta = e.fk_atleta_id_atleta
    where e.id_entdesportiva = p_id_entidade
      and a.fk_pessoa_id_pessoa in (select private.pessoas_geridas())
  );
$function$;

CREATE OR REPLACE FUNCTION private.eh_lider_equipe(p_id_equipe bigint)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from public.equipe_pessoa
    where fk_equipe_id_equipe = p_id_equipe
      and fk_pessoa_id_pessoa = (select auth.uid())
      and lider is true
  );
$function$;

CREATE OR REPLACE FUNCTION private.eh_membro_equipe(p_id_equipe bigint)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from public.equipe_pessoa
    where fk_equipe_id_equipe = p_id_equipe
      and fk_pessoa_id_pessoa = (select auth.uid())
  );
$function$;

CREATE OR REPLACE FUNCTION private.equipe_adiciona_lider()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if new.criado_por is not null then
    insert into public.equipe_pessoa (lider, fk_pessoa_id_pessoa, fk_equipe_id_equipe)
    values (true, new.criado_por, new.id_equipe);
  end if;
  return null;
end;
$function$;

CREATE OR REPLACE FUNCTION private.forca_status_pendente()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if current_user in ('postgres', 'service_role') or (select private.is_admin()) then
    return new;
  end if;

  if tg_table_name = 'auxilio' then
    if tg_op = 'INSERT' then
      new.status_auxilio := 'Rascunho';
    elsif new.status_auxilio is distinct from old.status_auxilio
      and (old.status_auxilio, new.status_auxilio) not in (
        ('Rascunho', 'Em análise'),                       -- enviar
        ('Pendências', 'Em análise'),                     -- reenviar corrigido
        ('Verba liberada', 'Prestação em análise'),       -- prestar contas
        ('Correção da prestação', 'Prestação em análise') -- reenviar a prestação
      ) then
      new.status_auxilio := old.status_auxilio;
    end if;
  elsif tg_table_name = 'comprovante' then
    if tg_op = 'INSERT' then new.status_comprovante := 'Pendente';
    else new.status_comprovante := old.status_comprovante;
    end if;
  elsif tg_table_name = 'prestacao_contas' then
    if tg_op = 'INSERT' then new.status_prestacao_contas := 'Pendente';
    else new.status_prestacao_contas := old.status_prestacao_contas;
    end if;
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION private.is_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
           select 1 from public.admins where user_id = (select auth.uid())
         )
     and coalesce((select auth.jwt() ->> 'aal'), 'aal1') = 'aal2';
$function$;

CREATE OR REPLACE FUNCTION private.pessoa_cria_usuario()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
$function$;

CREATE OR REPLACE FUNCTION private.pessoas_geridas()
 RETURNS SETOF uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select (select auth.uid())
  union all
  select d.fk_pessoa_id_pessoa
  from public.dependente d
  where d.fk_responsavel_id_usuario = (select auth.uid());
$function$;

CREATE OR REPLACE FUNCTION private.protege_campos_da_pendencia()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if current_user in ('postgres', 'service_role') or (select private.is_admin()) then
    return new;
  end if;
  new.item := old.item;
  new.comentario := old.comentario;
  new.prazo := old.prazo;
  new.fk_auxilio_id_auxilio := old.fk_auxilio_id_auxilio;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION private.protege_campos_do_auxilio()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_status text;
begin
  if current_user in ('postgres', 'service_role') or (select private.is_admin()) then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.valor_auxilio := null;
    new.km_distancia := null;
    new.motivo := null;
    new.motivo_descricao := null;
    new.liberado_em := null;
    new.devolucao_valor := null;
    new.devolucao_confirmada_em := null;
    return new;
  end if;

  if old.status_auxilio not in ('Rascunho', 'Pendências') then
    v_status := new.status_auxilio;
    new := old;
    new.status_auxilio := v_status;
    return new;
  end if;

  new.valor_auxilio := old.valor_auxilio;
  new.km_distancia := old.km_distancia;
  new.motivo := old.motivo;
  new.motivo_descricao := old.motivo_descricao;
  new.liberado_em := old.liberado_em;
  new.devolucao_valor := old.devolucao_valor;
  new.devolucao_confirmada_em := old.devolucao_confirmada_em;
  new.fk_pessoa_id_pessoa := old.fk_pessoa_id_pessoa;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION private.protege_campos_do_comprovante()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if current_user in ('postgres', 'service_role') or (select private.is_admin()) then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.motivo_recusa := null;
  else
    new.motivo_recusa := old.motivo_recusa;
    new.fk_auxilio_id_auxilio := old.fk_auxilio_id_auxilio;
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION private.protege_data_nascimento()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
$function$;

CREATE OR REPLACE FUNCTION private.protege_datas_da_secretaria()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
$function$;

CREATE OR REPLACE FUNCTION private.registra_auditoria()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  insert into private.auditoria (usuario, papel, tabela, operacao, antes, depois)
  values (
    (select auth.uid()),
    coalesce((select auth.jwt() ->> 'role'), session_user),
    tg_table_name,
    tg_op,
    case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end
  );
  return null;
end;
$function$;

CREATE OR REPLACE FUNCTION private.registra_evento_do_auxilio()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if tg_op = 'UPDATE' and new.status_auxilio is not distinct from old.status_auxilio then
    return null;
  end if;
  insert into public.evento (fk_auxilio_id_auxilio, situacao, autor, origem)
  values (
    new.id_auxilio,
    new.status_auxilio,
    (select auth.uid()),
    -- security definer: aqui current_user é o dono da função, então o papel vem do token.
    -- Secret key (service_role), job diário e SQL direto (sem token) contam como Sistema.
    case
      when coalesce((select auth.jwt() ->> 'role'), '') <> 'authenticated' then 'Sistema'
      when (select private.is_admin()) then 'Secretaria'
      else 'Solicitante'
    end
  );
  return null;
end;
$function$;

CREATE OR REPLACE FUNCTION private.registra_marcos_do_auxilio()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_nascimento date;
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if tg_op = 'INSERT' then
    new.enviado_em := null;
    new.idade_no_envio := null;
    new.deferido_em := null;
    return new;
  end if;

  new.enviado_em := old.enviado_em;
  new.idade_no_envio := old.idade_no_envio;
  new.deferido_em := old.deferido_em;

  if old.enviado_em is null and new.status_auxilio = 'Em análise' then
    select data_nascimento into v_nascimento from public.pessoa where id_pessoa = new.fk_pessoa_id_pessoa;
    new.enviado_em := now();
    new.idade_no_envio := extract(year from age(v_hoje, v_nascimento))::smallint;
  end if;
  if old.deferido_em is null and new.status_auxilio = 'Deferido' then
    new.deferido_em := now();
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION private.sincroniza_email_pessoa()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  -- o nome é de quando o e-mail morava em pessoa; agora ele mora em usuario
  update public.usuario set email = new.email where id_usuario = new.id;
  return null;
end;
$function$;

CREATE OR REPLACE FUNCTION private.usuario_remove_pessoa()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  delete from public.pessoa where id_pessoa = old.id_usuario;
  return null;
end;
$function$;

CREATE OR REPLACE FUNCTION public.cadastrar_dependente(p_nome text, p_cpf text, p_data_nascimento date, p_genero text, p_vinculo text, p_rg text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
$function$;

CREATE OR REPLACE FUNCTION public.completar_cadastro()
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_id uuid := (select auth.uid());
  v_dados jsonb := (select auth.jwt() -> 'user_metadata');
begin
  if v_id is null or v_dados ->> 'cpf' is null then
    raise exception 'Não há cadastro pendente para esta conta.'
      using errcode = '42501';
  end if;

  begin
    insert into public.pessoa (
      id_pessoa, nome, cpf, data_nascimento, rg, rg_uf, orgao_expedidor, genero,
      estado_civil, vinculo_empregaticio, filiacao_mae, filiacao_pai, tempo_residencia,
      fk_escolaridade_id_escolaridade, fk_nacionalidade_id_nacionalidade, termos_aceitos_em
    ) values (
      v_id,
      v_dados ->> 'nome',
      v_dados ->> 'cpf',
      (v_dados ->> 'data_nascimento')::date,
      v_dados ->> 'rg',
      v_dados ->> 'rg_uf',
      v_dados ->> 'orgao_expedidor',
      v_dados ->> 'genero',
      v_dados ->> 'estado_civil',
      (v_dados ->> 'vinculo_empregaticio')::boolean,
      v_dados ->> 'nome_mae',
      v_dados ->> 'nome_pai',
      (v_dados ->> 'tempo_residencia')::date,
      (v_dados ->> 'id_escolaridade')::bigint,
      (v_dados ->> 'id_nacionalidade')::bigint,
      (v_dados ->> 'aceite_termos_em')::timestamptz
    );
  exception when unique_violation then
    -- mensagem genérica: não repete o documento nem diz de quem ele é
    raise exception 'CPF ou RG já cadastrado. Procure a Secretaria.'
      using errcode = '23505';
  end;

  insert into public.endereco (rua, numero, complemento, bairro, cep, cidade, estado_uf, fk_pessoa_id_pessoa)
  values (
    v_dados ->> 'rua',
    v_dados ->> 'numero',
    v_dados ->> 'complemento',
    v_dados ->> 'bairro',
    v_dados ->> 'cep',
    v_dados ->> 'cidade',
    v_dados ->> 'estado_uf',
    v_id
  );

  insert into public.telefones (telefone_celular, telefone_fixo, fk_pessoa_id_pessoa)
  values (v_dados ->> 'celular', v_dados ->> 'telefone_fixo', v_id);

  return v_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.custom_access_token_hook(event jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare
  claims jsonb := event -> 'claims';
  papel text;
begin
  select case when exists (
           select 1 from public.admins where user_id = (event ->> 'user_id')::uuid
         ) then 'admin' else 'atleta' end
    into papel;
  claims := jsonb_set(claims, '{app_role}', to_jsonb(papel));
  return jsonb_set(event, '{claims}', claims);
end;
$function$;

CREATE OR REPLACE FUNCTION public.rls_auto_enable()
 RETURNS event_trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
declare
  cmd record;
  tbl name;
begin
  for cmd in
    select *
    from pg_event_trigger_ddl_commands()
    where command_tag in ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      and object_type in ('table', 'partitioned table')
  loop
    if cmd.schema_name = 'public' then
      select c.relname into tbl from pg_catalog.pg_class c where c.oid = cmd.objid;
      execute format('alter table if exists %I.%I enable row level security', cmd.schema_name, tbl);
      raise log 'rls_auto_enable: enabled RLS on %', cmd.object_identity;
    end if;
  end loop;
end;
$function$;


-- ==================================================================
-- Constraints
-- ==================================================================

alter table only private.auditoria add constraint auditoria_pkey PRIMARY KEY (id);
alter table only public.admins add constraint admins_pkey PRIMARY KEY (user_id);
alter table only public.atleta add constraint atleta_pkey PRIMARY KEY (id_atleta);
alter table only public.auxilio add constraint auxilio_pkey PRIMARY KEY (id_auxilio);
alter table only public.ciclo_verba add constraint ciclo_verba_pkey PRIMARY KEY (ano);
alter table only public.competicao add constraint competicao_pkey PRIMARY KEY (id_competicao);
alter table only public.comprovante add constraint comprovante_pkey PRIMARY KEY (id_comprovante);
alter table only public.configuracao add constraint configuracao_pkey PRIMARY KEY (id);
alter table only public.dados_bancarios add constraint dados_bancarios_pkey PRIMARY KEY (id_dadobancario);
alter table only public.dependente add constraint dependente_pkey PRIMARY KEY (id_dependente);
alter table only public.documento add constraint documento_pkey PRIMARY KEY (id_documento);
alter table only public.endereco add constraint endereco_pkey PRIMARY KEY (id_endereco);
alter table only public.entidade_desportiva add constraint entidade_desportiva_pkey PRIMARY KEY (id_entdesportiva);
alter table only public.equipe add constraint equipe_pkey PRIMARY KEY (id_equipe);
alter table only public.equipe_pessoa add constraint equipe_pessoa_pkey PRIMARY KEY (id_equipe_pessoa);
alter table only public.escolaridade add constraint escolaridade_pkey PRIMARY KEY (id_escolaridade);
alter table only public.evento add constraint evento_pkey PRIMARY KEY (id_evento);
alter table only public.feriado add constraint feriado_pkey PRIMARY KEY (dia);
alter table only public.lei add constraint lei_pkey PRIMARY KEY (id_lei);
alter table only public.nacionalidade add constraint nacionalidade_pkey PRIMARY KEY (id_nacionalidade);
alter table only public.pendencia add constraint pendencia_pkey PRIMARY KEY (id_pendencia);
alter table only public.pessoa add constraint pessoa_pkey PRIMARY KEY (id_pessoa);
alter table only public.prestacao_contas add constraint prestacao_contas_pkey PRIMARY KEY (id_prestacao_conta);
alter table only public.telefones add constraint telefones_pkey PRIMARY KEY (id_telefone);
alter table only public.usuario add constraint usuario_pkey PRIMARY KEY (id_usuario);
alter table only public.atleta add constraint atleta_fk_pessoa_unico UNIQUE (fk_pessoa_id_pessoa);
alter table only public.dados_bancarios add constraint dados_bancarios_id_pessoa_key UNIQUE (id_dadobancario, fk_pessoa_id_pessoa);
alter table only public.dependente add constraint dependente_pessoa_key UNIQUE (fk_pessoa_id_pessoa);
alter table only public.documento add constraint documento_caminho_key UNIQUE (caminho);
alter table only public.equipe_pessoa add constraint equipe_pessoa_equipe_pessoa_key UNIQUE (fk_equipe_id_equipe, fk_pessoa_id_pessoa);
alter table only public.lei add constraint lei_arquivo_caminho_key UNIQUE (arquivo_caminho);
alter table only public.pessoa add constraint pessoa_cpf_key UNIQUE (cpf);
alter table only public.prestacao_contas add constraint prestacao_contas_auxilio_key UNIQUE (fk_auxilio_id_auxilio);
alter table only public.prestacao_contas add constraint prestacao_contas_id_auxilio_key UNIQUE (id_prestacao_conta, fk_auxilio_id_auxilio);
alter table only public.auxilio add constraint auxilio_indeferido_tem_motivo CHECK ((((status_auxilio)::text <> 'Indeferido'::text) OR (motivo IS NOT NULL)));
alter table only public.auxilio add constraint auxilio_motivo_com_descricao CHECK (((motivo IS NULL) OR (NULLIF(btrim(motivo_descricao), ''::text) IS NOT NULL)));
alter table only public.auxilio add constraint auxilio_motivo_valido CHECK (((motivo IS NULL) OR ((motivo)::text = ANY ((ARRAY['Sem verba no ciclo'::character varying, 'Fora da janela de 90 a 45 dias'::character varying, 'Documentação incompleta ou inválida'::character varying, 'Não atende aos requisitos da Lei 4.817/2021'::character varying, 'Prazo de correção vencido'::character varying, 'Competição realizada sem decisão'::character varying, 'Outro'::character varying])::text[]))));
alter table only public.auxilio add constraint auxilio_status_valido CHECK (((status_auxilio)::text = ANY ((ARRAY['Rascunho'::character varying, 'Em análise'::character varying, 'Pendências'::character varying, 'Indeferido'::character varying, 'Deferido'::character varying, 'Verba liberada'::character varying, 'Prestação em análise'::character varying, 'Correção da prestação'::character varying, 'Devolução'::character varying, 'Encerrado'::character varying])::text[])));
alter table only public.auxilio add constraint auxilio_valores_nao_negativos CHECK (((valor_auxilio >= (0)::numeric) AND (quant_diaria >= 0) AND (km_distancia >= (0)::numeric) AND (devolucao_valor >= (0)::numeric)));
alter table only public.ciclo_verba add constraint ciclo_verba_valores CHECK (((verba_total >= (0)::numeric) AND ((ano >= 2020) AND (ano <= 2100))));
alter table only public.competicao add constraint competicao_datas CHECK (((data IS NULL) OR (data_termino IS NULL) OR (data_termino >= data)));
alter table only public.competicao add constraint competicao_um_dono CHECK ((num_nonnulls(fk_atleta_id_atleta, fk_equipe_id_equipe) = 1));
alter table only public.comprovante add constraint comprovante_cnpj_formato CHECK ((cnpj_emissor ~ '^[0-9]{14}$'::text));
alter table only public.comprovante add constraint comprovante_cnpj_valido CHECK (((cnpj_emissor IS NULL) OR private.cnpj_valido((cnpj_emissor)::text)));
alter table only public.comprovante add constraint comprovante_em_nome_de_valido CHECK (((emitida_em_nome_de IS NULL) OR ((emitida_em_nome_de)::text = ANY ((ARRAY['Prefeitura'::character varying, 'Atleta'::character varying, 'Responsável'::character varying, 'Outro'::character varying])::text[]))));
alter table only public.comprovante add constraint comprovante_outra_com_descricao CHECK ((((tipo_despesa)::text IS DISTINCT FROM 'Outra'::text) OR (NULLIF(btrim(descricao), ''::text) IS NOT NULL)));
alter table only public.comprovante add constraint comprovante_status_valido CHECK (((status_comprovante)::text = ANY (ARRAY[('Pendente'::character varying)::text, ('Aprovado'::character varying)::text, ('Reprovado'::character varying)::text])));
alter table only public.comprovante add constraint comprovante_tipo_valido CHECK (((tipo_despesa IS NULL) OR ((tipo_despesa)::text = ANY ((ARRAY['Transporte'::character varying, 'Hospedagem'::character varying, 'Alimentação'::character varying, 'Inscrição'::character varying, 'Outra'::character varying])::text[]))));
alter table only public.comprovante add constraint comprovante_valor_nao_negativo CHECK ((valor >= (0)::numeric));
alter table only public.configuracao add constraint configuracao_faixas_lista CHECK (((jsonb_typeof(faixas_km) = 'array'::text) AND (jsonb_array_length(faixas_km) > 0)));
alter table only public.configuracao add constraint configuracao_uma_linha CHECK (id);
alter table only public.dados_bancarios add constraint dados_bancarios_tipo_conta_valido CHECK (((tipo_conta IS NULL) OR ((tipo_conta)::text = ANY ((ARRAY['Corrente'::character varying, 'Poupança'::character varying])::text[]))));
alter table only public.dependente add constraint dependente_vinculo_valido CHECK (((vinculo)::text = ANY (ARRAY[('Pai'::character varying)::text, ('Mãe'::character varying)::text, ('Responsável legal'::character varying)::text])));
alter table only public.documento add constraint documento_categoria_valida CHECK (((categoria)::text = ANY ((ARRAY['rg'::character varying, 'cnh'::character varying, 'certidao-nascimento'::character varying, 'requerimento'::character varying, 'termo-compromisso'::character varying, 'termo-pais'::character varying, 'competicao'::character varying, 'curriculo'::character varying, 'residencia-atual'::character varying, 'residencia-antiga'::character varying, 'certidao-criminal'::character varying, 'boletim-ou-declaracao'::character varying, 'certificado'::character varying, 'post-redes'::character varying, 'comprovante-devolucao'::character varying, 'comprovante-deposito'::character varying, 'nota-fiscal'::character varying])::text[])));
alter table only public.documento add constraint documento_escopo CHECK ((((categoria)::text = ANY ((ARRAY['rg'::character varying, 'cnh'::character varying, 'certidao-nascimento'::character varying])::text[])) = (fk_auxilio_id_auxilio IS NULL)));
alter table only public.documento add constraint documento_na_pasta_do_dono CHECK ((caminho ~~ ((fk_pessoa_id_pessoa)::text || '/%'::text)));
alter table only public.endereco add constraint endereco_cep_formato CHECK ((cep ~ '^[0-9]{8}$'::text));
alter table only public.endereco add constraint endereco_uf_formato CHECK (((estado_uf)::text ~ '^[A-Z]{2}$'::text));
alter table only public.endereco add constraint endereco_um_dono CHECK ((num_nonnulls(fk_pessoa_id_pessoa, fk_entidade_desportiva_id_entidade_desportiva, fk_equipe_id_equipe) = 1));
alter table only public.entidade_desportiva add constraint entidade_desportiva_cnpj_formato CHECK ((cnpj ~ '^[0-9]{14}$'::text));
alter table only public.entidade_desportiva add constraint entidade_desportiva_cnpj_valido CHECK (((cnpj IS NULL) OR private.cnpj_valido((cnpj)::text)));
alter table only public.evento add constraint evento_origem_valida CHECK (((origem)::text = ANY ((ARRAY['Solicitante'::character varying, 'Secretaria'::character varying, 'Sistema'::character varying])::text[])));
alter table only public.pessoa add constraint pessoa_cpf_formato CHECK ((cpf ~ '^[0-9]{11}$'::text));
alter table only public.pessoa add constraint pessoa_cpf_valido CHECK (private.cpf_valido((cpf)::text));
alter table only public.pessoa add constraint pessoa_rg_formato CHECK (((rg IS NULL) OR (((rg)::text ~ '^[0-9]{4,13}[0-9X]$'::text) AND ((rg)::text !~ '^(.)\1+X?$'::text)))) NOT VALID;
alter table only public.pessoa add constraint pessoa_rg_uf_valida CHECK (((rg_uf IS NULL) OR (rg_uf = ANY (ARRAY['AC'::bpchar, 'AL'::bpchar, 'AP'::bpchar, 'AM'::bpchar, 'BA'::bpchar, 'CE'::bpchar, 'DF'::bpchar, 'ES'::bpchar, 'GO'::bpchar, 'MA'::bpchar, 'MT'::bpchar, 'MS'::bpchar, 'MG'::bpchar, 'PA'::bpchar, 'PB'::bpchar, 'PR'::bpchar, 'PE'::bpchar, 'PI'::bpchar, 'RJ'::bpchar, 'RN'::bpchar, 'RS'::bpchar, 'RO'::bpchar, 'RR'::bpchar, 'SC'::bpchar, 'SP'::bpchar, 'SE'::bpchar, 'TO'::bpchar]))));
alter table only public.prestacao_contas add constraint prestacao_contas_status_valido CHECK (((status_prestacao_contas)::text = ANY (ARRAY[('Pendente'::character varying)::text, ('Aprovado'::character varying)::text, ('Reprovado'::character varying)::text])));
alter table only public.prestacao_contas add constraint prestacao_contas_valor_nao_negativo CHECK ((valor_total_gasto >= (0)::numeric));
alter table only public.usuario add constraint usuario_email_formato CHECK (((email)::text ~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'::text));
alter table only public.admins add constraint admins_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table only public.atleta add constraint fk_atleta_pessoa FOREIGN KEY (fk_pessoa_id_pessoa) REFERENCES pessoa(id_pessoa) ON DELETE CASCADE;
alter table only public.auxilio add constraint fk_auxilio_competicao FOREIGN KEY (fk_competicao_id_competicao) REFERENCES competicao(id_competicao);
alter table only public.auxilio add constraint fk_auxilio_dados_bancarios FOREIGN KEY (fk_dados_bancarios_id_dadobancario, fk_pessoa_id_pessoa) REFERENCES dados_bancarios(id_dadobancario, fk_pessoa_id_pessoa);
alter table only public.auxilio add constraint fk_auxilio_pessoa FOREIGN KEY (fk_pessoa_id_pessoa) REFERENCES pessoa(id_pessoa);
alter table only public.competicao add constraint fk_competicao_atleta FOREIGN KEY (fk_atleta_id_atleta) REFERENCES atleta(id_atleta) ON DELETE CASCADE;
alter table only public.competicao add constraint fk_competicao_auxilio FOREIGN KEY (fk_auxilio_id_auxilio) REFERENCES auxilio(id_auxilio) ON DELETE CASCADE;
alter table only public.competicao add constraint fk_competicao_equipe FOREIGN KEY (fk_equipe_id_equipe) REFERENCES equipe(id_equipe);
alter table only public.comprovante add constraint fk_comprovante_auxilio FOREIGN KEY (fk_auxilio_id_auxilio) REFERENCES auxilio(id_auxilio);
alter table only public.comprovante add constraint fk_comprovante_documento FOREIGN KEY (fk_documento_id_documento) REFERENCES documento(id_documento) ON DELETE SET NULL;
alter table only public.comprovante add constraint fk_comprovante_prestacao FOREIGN KEY (fk_prestacao_de_contas_id_prestdecontas, fk_auxilio_id_auxilio) REFERENCES prestacao_contas(id_prestacao_conta, fk_auxilio_id_auxilio);
alter table only public.dados_bancarios add constraint fk_dados_bancarios_pessoa FOREIGN KEY (fk_pessoa_id_pessoa) REFERENCES pessoa(id_pessoa) ON DELETE CASCADE;
alter table only public.dados_bancarios add constraint fk_dados_bancarios_titular FOREIGN KEY (fk_titular_id_pessoa) REFERENCES pessoa(id_pessoa) ON DELETE CASCADE;
alter table only public.dependente add constraint fk_dependente_pessoa FOREIGN KEY (fk_pessoa_id_pessoa) REFERENCES pessoa(id_pessoa) ON DELETE CASCADE;
alter table only public.dependente add constraint fk_dependente_responsavel FOREIGN KEY (fk_responsavel_id_usuario) REFERENCES usuario(id_usuario);
alter table only public.documento add constraint fk_documento_auxilio FOREIGN KEY (fk_auxilio_id_auxilio) REFERENCES auxilio(id_auxilio) ON DELETE CASCADE;
alter table only public.documento add constraint fk_documento_competicao FOREIGN KEY (fk_competicao_id_competicao) REFERENCES competicao(id_competicao) ON DELETE CASCADE;
alter table only public.documento add constraint fk_documento_pessoa FOREIGN KEY (fk_pessoa_id_pessoa) REFERENCES pessoa(id_pessoa) ON DELETE CASCADE;
alter table only public.endereco add constraint fk_endereco_entidade FOREIGN KEY (fk_entidade_desportiva_id_entidade_desportiva) REFERENCES entidade_desportiva(id_entdesportiva) ON DELETE CASCADE;
alter table only public.endereco add constraint fk_endereco_equipe FOREIGN KEY (fk_equipe_id_equipe) REFERENCES equipe(id_equipe);
alter table only public.endereco add constraint fk_endereco_pessoa FOREIGN KEY (fk_pessoa_id_pessoa) REFERENCES pessoa(id_pessoa) ON DELETE CASCADE;
alter table only public.entidade_desportiva add constraint fk_entidade_atleta FOREIGN KEY (fk_atleta_id_atleta) REFERENCES atleta(id_atleta) ON DELETE CASCADE;
alter table only public.equipe add constraint equipe_criado_por_fkey FOREIGN KEY (criado_por) REFERENCES pessoa(id_pessoa) ON DELETE SET NULL;
alter table only public.equipe_pessoa add constraint fk_equipe_pessoa_equipe FOREIGN KEY (fk_equipe_id_equipe) REFERENCES equipe(id_equipe);
alter table only public.equipe_pessoa add constraint fk_equipe_pessoa_pessoa FOREIGN KEY (fk_pessoa_id_pessoa) REFERENCES pessoa(id_pessoa) ON DELETE CASCADE;
alter table only public.evento add constraint fk_evento_auxilio FOREIGN KEY (fk_auxilio_id_auxilio) REFERENCES auxilio(id_auxilio) ON DELETE CASCADE;
alter table only public.pendencia add constraint fk_pendencia_auxilio FOREIGN KEY (fk_auxilio_id_auxilio) REFERENCES auxilio(id_auxilio) ON DELETE CASCADE;
alter table only public.pessoa add constraint fk_pessoa_escolaridade FOREIGN KEY (fk_escolaridade_id_escolaridade) REFERENCES escolaridade(id_escolaridade);
alter table only public.pessoa add constraint fk_pessoa_nacionalidade FOREIGN KEY (fk_nacionalidade_id_nacionalidade) REFERENCES nacionalidade(id_nacionalidade);
alter table only public.prestacao_contas add constraint fk_prestacao_auxilio FOREIGN KEY (fk_auxilio_id_auxilio) REFERENCES auxilio(id_auxilio);
alter table only public.telefones add constraint fk_telefones_pessoa FOREIGN KEY (fk_pessoa_id_pessoa) REFERENCES pessoa(id_pessoa) ON DELETE CASCADE;
alter table only public.usuario add constraint usuario_auth_fkey FOREIGN KEY (id_usuario) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table only public.usuario add constraint usuario_pessoa_fkey FOREIGN KEY (id_usuario) REFERENCES pessoa(id_pessoa) ON DELETE CASCADE;

-- ==================================================================
-- Índices
-- ==================================================================

CREATE INDEX auditoria_usuario_tabela_idx ON private.auditoria USING btree (usuario, tabela, ocorrido_em);
CREATE INDEX auxilio_enviado_em_idx ON public.auxilio USING btree (enviado_em) WHERE (enviado_em IS NOT NULL);
CREATE INDEX auxilio_fk_competicao_idx ON public.auxilio USING btree (fk_competicao_id_competicao);
CREATE INDEX auxilio_fk_dados_bancarios_idx ON public.auxilio USING btree (fk_dados_bancarios_id_dadobancario);
CREATE INDEX auxilio_fk_pessoa_idx ON public.auxilio USING btree (fk_pessoa_id_pessoa);
CREATE INDEX competicao_fk_atleta_idx ON public.competicao USING btree (fk_atleta_id_atleta);
CREATE INDEX competicao_fk_auxilio_idx ON public.competicao USING btree (fk_auxilio_id_auxilio);
CREATE INDEX competicao_fk_equipe_idx ON public.competicao USING btree (fk_equipe_id_equipe);
CREATE INDEX comprovante_fk_auxilio_idx ON public.comprovante USING btree (fk_auxilio_id_auxilio);
CREATE INDEX comprovante_fk_documento_idx ON public.comprovante USING btree (fk_documento_id_documento);
CREATE INDEX comprovante_fk_prestacao_idx ON public.comprovante USING btree (fk_prestacao_de_contas_id_prestdecontas);
CREATE INDEX dados_bancarios_fk_pessoa_idx ON public.dados_bancarios USING btree (fk_pessoa_id_pessoa);
CREATE INDEX dados_bancarios_fk_titular_idx ON public.dados_bancarios USING btree (fk_titular_id_pessoa);
CREATE INDEX dependente_fk_responsavel_idx ON public.dependente USING btree (fk_responsavel_id_usuario);
CREATE INDEX documento_fk_auxilio_idx ON public.documento USING btree (fk_auxilio_id_auxilio);
CREATE INDEX documento_fk_competicao_idx ON public.documento USING btree (fk_competicao_id_competicao);
CREATE INDEX documento_fk_pessoa_idx ON public.documento USING btree (fk_pessoa_id_pessoa);
CREATE INDEX endereco_fk_entidade_idx ON public.endereco USING btree (fk_entidade_desportiva_id_entidade_desportiva);
CREATE INDEX endereco_fk_equipe_idx ON public.endereco USING btree (fk_equipe_id_equipe);
CREATE INDEX endereco_fk_pessoa_idx ON public.endereco USING btree (fk_pessoa_id_pessoa);
CREATE INDEX entidade_desportiva_fk_atleta_idx ON public.entidade_desportiva USING btree (fk_atleta_id_atleta);
CREATE INDEX equipe_criado_por_idx ON public.equipe USING btree (criado_por);
CREATE INDEX equipe_pessoa_fk_pessoa_idx ON public.equipe_pessoa USING btree (fk_pessoa_id_pessoa);
CREATE INDEX evento_fk_auxilio_idx ON public.evento USING btree (fk_auxilio_id_auxilio, ocorrido_em);
CREATE INDEX pendencia_fk_auxilio_idx ON public.pendencia USING btree (fk_auxilio_id_auxilio);
CREATE INDEX pessoa_fk_escolaridade_idx ON public.pessoa USING btree (fk_escolaridade_id_escolaridade);
CREATE INDEX pessoa_fk_nacionalidade_idx ON public.pessoa USING btree (fk_nacionalidade_id_nacionalidade);
CREATE UNIQUE INDEX pessoa_rg_uf_key ON public.pessoa USING btree (rg, COALESCE(rg_uf, ''::bpchar)) WHERE (rg IS NOT NULL);
CREATE INDEX telefones_fk_pessoa_idx ON public.telefones USING btree (fk_pessoa_id_pessoa);

-- ==================================================================
-- Triggers
-- ==================================================================

CREATE TRIGGER sincroniza_email_pessoa AFTER UPDATE OF email ON auth.users FOR EACH ROW WHEN (old.email::text IS DISTINCT FROM new.email::text) EXECUTE FUNCTION private.sincroniza_email_pessoa();
CREATE TRIGGER auditoria_atleta AFTER INSERT OR DELETE OR UPDATE ON atleta FOR EACH ROW EXECUTE FUNCTION private.registra_auditoria();
CREATE TRIGGER auditoria_auxilio AFTER INSERT OR DELETE OR UPDATE ON auxilio FOR EACH ROW EXECUTE FUNCTION private.registra_auditoria();
CREATE TRIGGER auxilio_forca_status_pendente BEFORE INSERT OR UPDATE ON auxilio FOR EACH ROW EXECUTE FUNCTION private.forca_status_pendente();
CREATE TRIGGER auxilio_protege_campos BEFORE INSERT OR UPDATE ON auxilio FOR EACH ROW EXECUTE FUNCTION private.protege_campos_do_auxilio();
CREATE TRIGGER auxilio_protege_datas BEFORE INSERT OR UPDATE ON auxilio FOR EACH ROW EXECUTE FUNCTION private.protege_datas_da_secretaria();
CREATE TRIGGER auxilio_registra_evento AFTER INSERT OR UPDATE OF status_auxilio ON auxilio FOR EACH ROW EXECUTE FUNCTION private.registra_evento_do_auxilio();
CREATE TRIGGER auxilio_registra_marcos BEFORE INSERT OR UPDATE ON auxilio FOR EACH ROW EXECUTE FUNCTION private.registra_marcos_do_auxilio();
CREATE TRIGGER comprovante_forca_status_pendente BEFORE INSERT OR UPDATE ON comprovante FOR EACH ROW EXECUTE FUNCTION private.forca_status_pendente();
CREATE TRIGGER comprovante_protege_campos BEFORE INSERT OR UPDATE ON comprovante FOR EACH ROW EXECUTE FUNCTION private.protege_campos_do_comprovante();
CREATE TRIGGER auditoria_dados_bancarios AFTER INSERT OR DELETE OR UPDATE ON dados_bancarios FOR EACH ROW EXECUTE FUNCTION private.registra_auditoria();
CREATE TRIGGER dados_bancarios_confere_titular BEFORE INSERT OR UPDATE OF fk_titular_id_pessoa, fk_pessoa_id_pessoa ON dados_bancarios FOR EACH ROW EXECUTE FUNCTION private.confere_titular_da_conta();
CREATE TRIGGER auditoria_dependente AFTER INSERT OR DELETE OR UPDATE ON dependente FOR EACH ROW EXECUTE FUNCTION private.registra_auditoria();
CREATE TRIGGER auditoria_documento AFTER INSERT OR DELETE OR UPDATE ON documento FOR EACH ROW EXECUTE FUNCTION private.registra_auditoria();
CREATE TRIGGER equipe_adiciona_lider AFTER INSERT ON equipe FOR EACH ROW EXECUTE FUNCTION private.equipe_adiciona_lider();
CREATE TRIGGER pendencia_protege_campos BEFORE UPDATE ON pendencia FOR EACH ROW EXECUTE FUNCTION private.protege_campos_da_pendencia();
CREATE TRIGGER auditoria_pessoa AFTER INSERT OR DELETE OR UPDATE ON pessoa FOR EACH ROW EXECUTE FUNCTION private.registra_auditoria();
CREATE TRIGGER pessoa_cria_usuario AFTER INSERT ON pessoa FOR EACH ROW EXECUTE FUNCTION private.pessoa_cria_usuario();
CREATE TRIGGER pessoa_protege_data_nascimento BEFORE UPDATE OF data_nascimento ON pessoa FOR EACH ROW EXECUTE FUNCTION private.protege_data_nascimento();
CREATE TRIGGER prestacao_contas_forca_status_pendente BEFORE INSERT OR UPDATE ON prestacao_contas FOR EACH ROW EXECUTE FUNCTION private.forca_status_pendente();
CREATE TRIGGER prestacao_contas_protege_datas BEFORE INSERT OR UPDATE ON prestacao_contas FOR EACH ROW EXECUTE FUNCTION private.protege_datas_da_secretaria();
CREATE TRIGGER auditoria_usuario AFTER INSERT OR DELETE OR UPDATE ON usuario FOR EACH ROW EXECUTE FUNCTION private.registra_auditoria();
CREATE TRIGGER usuario_remove_pessoa AFTER DELETE ON usuario FOR EACH ROW EXECUTE FUNCTION private.usuario_remove_pessoa();

-- ==================================================================
-- Event triggers
-- ==================================================================

drop event trigger if exists ensure_rls;
create event trigger ensure_rls on ddl_command_end
  when tag in ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
  execute function public.rls_auto_enable();

-- ==================================================================
-- Row Level Security
-- ==================================================================

alter table public.admins enable row level security;
alter table public.atleta enable row level security;
alter table public.auxilio enable row level security;
alter table public.ciclo_verba enable row level security;
alter table public.competicao enable row level security;
alter table public.comprovante enable row level security;
alter table public.configuracao enable row level security;
alter table public.dados_bancarios enable row level security;
alter table public.dependente enable row level security;
alter table public.documento enable row level security;
alter table public.endereco enable row level security;
alter table public.entidade_desportiva enable row level security;
alter table public.equipe enable row level security;
alter table public.equipe_pessoa enable row level security;
alter table public.escolaridade enable row level security;
alter table public.evento enable row level security;
alter table public.feriado enable row level security;
alter table public.lei enable row level security;
alter table public.nacionalidade enable row level security;
alter table public.pendencia enable row level security;
alter table public.pessoa enable row level security;
alter table public.prestacao_contas enable row level security;
alter table public.telefones enable row level security;
alter table public.usuario enable row level security;

-- ==================================================================
-- Políticas
-- ==================================================================

create policy admins_leitura_hook on public.admins
  as permissive
  for select
  to supabase_auth_admin
  using (true);

create policy atleta_bloqueia_anonimo on public.atleta
  as restrictive
  for all
  to authenticated
  using ((( SELECT ((auth.jwt() ->> 'is_anonymous'::text))::boolean AS bool) IS NOT TRUE))
  with check ((( SELECT ((auth.jwt() ->> 'is_anonymous'::text))::boolean AS bool) IS NOT TRUE));

create policy atleta_insert on public.atleta
  as permissive
  for insert
  to authenticated
  with check ((fk_pessoa_id_pessoa IN ( SELECT private.pessoas_geridas() AS pessoas_geridas)));

create policy atleta_select on public.atleta
  as permissive
  for select
  to authenticated
  using (((fk_pessoa_id_pessoa IN ( SELECT private.pessoas_geridas() AS pessoas_geridas)) OR ( SELECT private.is_admin() AS is_admin)));

create policy atleta_update on public.atleta
  as permissive
  for update
  to authenticated
  using ((fk_pessoa_id_pessoa IN ( SELECT private.pessoas_geridas() AS pessoas_geridas)))
  with check ((fk_pessoa_id_pessoa IN ( SELECT private.pessoas_geridas() AS pessoas_geridas)));

create policy auxilio_bloqueia_anonimo on public.auxilio
  as restrictive
  for all
  to authenticated
  using ((( SELECT ((auth.jwt() ->> 'is_anonymous'::text))::boolean AS bool) IS NOT TRUE))
  with check ((( SELECT ((auth.jwt() ->> 'is_anonymous'::text))::boolean AS bool) IS NOT TRUE));

create policy auxilio_insert on public.auxilio
  as permissive
  for insert
  to authenticated
  with check (((fk_pessoa_id_pessoa IN ( SELECT private.pessoas_geridas() AS pessoas_geridas)) AND ((fk_competicao_id_competicao IS NULL) OR (EXISTS ( SELECT 1
   FROM competicao c
  WHERE (c.id_competicao = auxilio.fk_competicao_id_competicao))))));

create policy auxilio_select on public.auxilio
  as permissive
  for select
  to authenticated
  using (((fk_pessoa_id_pessoa IN ( SELECT private.pessoas_geridas() AS pessoas_geridas)) OR ( SELECT private.is_admin() AS is_admin)));

create policy auxilio_update on public.auxilio
  as permissive
  for update
  to authenticated
  using ((((fk_pessoa_id_pessoa IN ( SELECT private.pessoas_geridas() AS pessoas_geridas)) AND ((status_auxilio)::text = ANY ((ARRAY['Rascunho'::character varying, 'Pendências'::character varying, 'Verba liberada'::character varying, 'Correção da prestação'::character varying])::text[]))) OR ( SELECT private.is_admin() AS is_admin)))
  with check (((fk_pessoa_id_pessoa IN ( SELECT private.pessoas_geridas() AS pessoas_geridas)) OR ( SELECT private.is_admin() AS is_admin)));

create policy ciclo_verba_delete on public.ciclo_verba
  as permissive
  for delete
  to authenticated
  using (( SELECT private.is_admin() AS is_admin));

create policy ciclo_verba_insert on public.ciclo_verba
  as permissive
  for insert
  to authenticated
  with check (( SELECT private.is_admin() AS is_admin));

create policy ciclo_verba_select on public.ciclo_verba
  as permissive
  for select
  to authenticated
  using (( SELECT private.is_admin() AS is_admin));

create policy ciclo_verba_update on public.ciclo_verba
  as permissive
  for update
  to authenticated
  using (( SELECT private.is_admin() AS is_admin))
  with check (( SELECT private.is_admin() AS is_admin));

create policy competicao_bloqueia_anonimo on public.competicao
  as restrictive
  for all
  to authenticated
  using ((( SELECT ((auth.jwt() ->> 'is_anonymous'::text))::boolean AS bool) IS NOT TRUE))
  with check ((( SELECT ((auth.jwt() ->> 'is_anonymous'::text))::boolean AS bool) IS NOT TRUE));

create policy competicao_delete on public.competicao
  as permissive
  for delete
  to authenticated
  using ((private.eh_dono_atleta(fk_atleta_id_atleta) OR private.eh_lider_equipe(fk_equipe_id_equipe)));

create policy competicao_insert on public.competicao
  as permissive
  for insert
  to authenticated
  with check (((private.eh_dono_atleta(fk_atleta_id_atleta) OR private.eh_lider_equipe(fk_equipe_id_equipe)) AND ((fk_auxilio_id_auxilio IS NULL) OR private.eh_dono_auxilio(fk_auxilio_id_auxilio))));

create policy competicao_select on public.competicao
  as permissive
  for select
  to authenticated
  using ((private.eh_dono_atleta(fk_atleta_id_atleta) OR private.eh_membro_equipe(fk_equipe_id_equipe) OR ( SELECT private.is_admin() AS is_admin)));

create policy competicao_update on public.competicao
  as permissive
  for update
  to authenticated
  using ((private.eh_dono_atleta(fk_atleta_id_atleta) OR private.eh_lider_equipe(fk_equipe_id_equipe)))
  with check (((private.eh_dono_atleta(fk_atleta_id_atleta) OR private.eh_lider_equipe(fk_equipe_id_equipe)) AND ((fk_auxilio_id_auxilio IS NULL) OR private.eh_dono_auxilio(fk_auxilio_id_auxilio))));

create policy comprovante_bloqueia_anonimo on public.comprovante
  as restrictive
  for all
  to authenticated
  using ((( SELECT ((auth.jwt() ->> 'is_anonymous'::text))::boolean AS bool) IS NOT TRUE))
  with check ((( SELECT ((auth.jwt() ->> 'is_anonymous'::text))::boolean AS bool) IS NOT TRUE));

create policy comprovante_delete on public.comprovante
  as permissive
  for delete
  to authenticated
  using ((private.eh_dono_auxilio(fk_auxilio_id_auxilio) AND ((status_comprovante)::text = 'Pendente'::text)));

create policy comprovante_insert on public.comprovante
  as permissive
  for insert
  to authenticated
  with check (private.eh_dono_auxilio(fk_auxilio_id_auxilio));

create policy comprovante_select on public.comprovante
  as permissive
  for select
  to authenticated
  using ((private.eh_dono_auxilio(fk_auxilio_id_auxilio) OR ( SELECT private.is_admin() AS is_admin)));

create policy comprovante_update on public.comprovante
  as permissive
  for update
  to authenticated
  using (((private.eh_dono_auxilio(fk_auxilio_id_auxilio) AND ((status_comprovante)::text = 'Pendente'::text)) OR ( SELECT private.is_admin() AS is_admin)))
  with check ((private.eh_dono_auxilio(fk_auxilio_id_auxilio) OR ( SELECT private.is_admin() AS is_admin)));

create policy configuracao_select on public.configuracao
  as permissive
  for select
  to anon, authenticated
  using (true);

create policy configuracao_update on public.configuracao
  as permissive
  for update
  to authenticated
  using (( SELECT private.is_admin() AS is_admin))
  with check (( SELECT private.is_admin() AS is_admin));

create policy dados_bancarios_bloqueia_anonimo on public.dados_bancarios
  as restrictive
  for all
  to authenticated
  using ((( SELECT ((auth.jwt() ->> 'is_anonymous'::text))::boolean AS bool) IS NOT TRUE))
  with check ((( SELECT ((auth.jwt() ->> 'is_anonymous'::text))::boolean AS bool) IS NOT TRUE));

create policy dados_bancarios_delete on public.dados_bancarios
  as permissive
  for delete
  to authenticated
  using ((fk_pessoa_id_pessoa IN ( SELECT private.pessoas_geridas() AS pessoas_geridas)));

create policy dados_bancarios_insert on public.dados_bancarios
  as permissive
  for insert
  to authenticated
  with check ((fk_pessoa_id_pessoa IN ( SELECT private.pessoas_geridas() AS pessoas_geridas)));

create policy dados_bancarios_select on public.dados_bancarios
  as permissive
  for select
  to authenticated
  using (((fk_pessoa_id_pessoa IN ( SELECT private.pessoas_geridas() AS pessoas_geridas)) OR ( SELECT private.is_admin() AS is_admin)));

create policy dados_bancarios_update on public.dados_bancarios
  as permissive
  for update
  to authenticated
  using ((fk_pessoa_id_pessoa IN ( SELECT private.pessoas_geridas() AS pessoas_geridas)))
  with check ((fk_pessoa_id_pessoa IN ( SELECT private.pessoas_geridas() AS pessoas_geridas)));

create policy dependente_bloqueia_anonimo on public.dependente
  as restrictive
  for all
  to authenticated
  using ((( SELECT ((auth.jwt() ->> 'is_anonymous'::text))::boolean AS bool) IS NOT TRUE))
  with check ((( SELECT ((auth.jwt() ->> 'is_anonymous'::text))::boolean AS bool) IS NOT TRUE));

create policy dependente_select on public.dependente
  as permissive
  for select
  to authenticated
  using (((fk_responsavel_id_usuario = ( SELECT auth.uid() AS uid)) OR ( SELECT private.is_admin() AS is_admin)));

create policy dependente_update on public.dependente
  as permissive
  for update
  to authenticated
  using (((fk_responsavel_id_usuario = ( SELECT auth.uid() AS uid)) OR ( SELECT private.is_admin() AS is_admin)))
  with check (((fk_responsavel_id_usuario = ( SELECT auth.uid() AS uid)) OR ( SELECT private.is_admin() AS is_admin)));

create policy documento_bloqueia_anonimo on public.documento
  as restrictive
  for all
  to authenticated
  using ((( SELECT ((auth.jwt() ->> 'is_anonymous'::text))::boolean AS bool) IS NOT TRUE))
  with check ((( SELECT ((auth.jwt() ->> 'is_anonymous'::text))::boolean AS bool) IS NOT TRUE));

create policy documento_delete on public.documento
  as permissive
  for delete
  to authenticated
  using (((fk_pessoa_id_pessoa IN ( SELECT private.pessoas_geridas() AS pessoas_geridas)) OR ( SELECT private.is_admin() AS is_admin)));

create policy documento_insert on public.documento
  as permissive
  for insert
  to authenticated
  with check ((((fk_pessoa_id_pessoa IN ( SELECT private.pessoas_geridas() AS pessoas_geridas)) AND ((categoria)::text <> 'comprovante-deposito'::text)) OR ( SELECT private.is_admin() AS is_admin)));

create policy documento_select on public.documento
  as permissive
  for select
  to authenticated
  using (((fk_pessoa_id_pessoa IN ( SELECT private.pessoas_geridas() AS pessoas_geridas)) OR ( SELECT private.is_admin() AS is_admin)));

create policy endereco_bloqueia_anonimo on public.endereco
  as restrictive
  for all
  to authenticated
  using ((( SELECT ((auth.jwt() ->> 'is_anonymous'::text))::boolean AS bool) IS NOT TRUE))
  with check ((( SELECT ((auth.jwt() ->> 'is_anonymous'::text))::boolean AS bool) IS NOT TRUE));

create policy endereco_delete on public.endereco
  as permissive
  for delete
  to authenticated
  using (((fk_pessoa_id_pessoa IN ( SELECT private.pessoas_geridas() AS pessoas_geridas)) OR private.eh_lider_equipe(fk_equipe_id_equipe) OR private.eh_dono_entidade(fk_entidade_desportiva_id_entidade_desportiva)));

create policy endereco_insert on public.endereco
  as permissive
  for insert
  to authenticated
  with check (((fk_pessoa_id_pessoa IN ( SELECT private.pessoas_geridas() AS pessoas_geridas)) OR private.eh_lider_equipe(fk_equipe_id_equipe) OR private.eh_dono_entidade(fk_entidade_desportiva_id_entidade_desportiva)));

create policy endereco_select on public.endereco
  as permissive
  for select
  to authenticated
  using (((fk_pessoa_id_pessoa IN ( SELECT private.pessoas_geridas() AS pessoas_geridas)) OR private.eh_membro_equipe(fk_equipe_id_equipe) OR private.eh_dono_entidade(fk_entidade_desportiva_id_entidade_desportiva) OR ( SELECT private.is_admin() AS is_admin)));

create policy endereco_update on public.endereco
  as permissive
  for update
  to authenticated
  using (((fk_pessoa_id_pessoa IN ( SELECT private.pessoas_geridas() AS pessoas_geridas)) OR private.eh_lider_equipe(fk_equipe_id_equipe) OR private.eh_dono_entidade(fk_entidade_desportiva_id_entidade_desportiva)))
  with check (((fk_pessoa_id_pessoa IN ( SELECT private.pessoas_geridas() AS pessoas_geridas)) OR private.eh_lider_equipe(fk_equipe_id_equipe) OR private.eh_dono_entidade(fk_entidade_desportiva_id_entidade_desportiva)));

create policy entidade_desportiva_bloqueia_anonimo on public.entidade_desportiva
  as restrictive
  for all
  to authenticated
  using ((( SELECT ((auth.jwt() ->> 'is_anonymous'::text))::boolean AS bool) IS NOT TRUE))
  with check ((( SELECT ((auth.jwt() ->> 'is_anonymous'::text))::boolean AS bool) IS NOT TRUE));

create policy entidade_desportiva_delete on public.entidade_desportiva
  as permissive
  for delete
  to authenticated
  using (private.eh_dono_atleta(fk_atleta_id_atleta));

create policy entidade_desportiva_insert on public.entidade_desportiva
  as permissive
  for insert
  to authenticated
  with check (private.eh_dono_atleta(fk_atleta_id_atleta));

create policy entidade_desportiva_select on public.entidade_desportiva
  as permissive
  for select
  to authenticated
  using ((private.eh_dono_atleta(fk_atleta_id_atleta) OR ( SELECT private.is_admin() AS is_admin)));

create policy entidade_desportiva_update on public.entidade_desportiva
  as permissive
  for update
  to authenticated
  using (private.eh_dono_atleta(fk_atleta_id_atleta))
  with check (private.eh_dono_atleta(fk_atleta_id_atleta));

create policy equipe_bloqueia_anonimo on public.equipe
  as restrictive
  for all
  to authenticated
  using ((( SELECT ((auth.jwt() ->> 'is_anonymous'::text))::boolean AS bool) IS NOT TRUE))
  with check ((( SELECT ((auth.jwt() ->> 'is_anonymous'::text))::boolean AS bool) IS NOT TRUE));

create policy equipe_insert on public.equipe
  as permissive
  for insert
  to authenticated
  with check ((criado_por = ( SELECT auth.uid() AS uid)));

create policy equipe_select on public.equipe
  as permissive
  for select
  to authenticated
  using (((criado_por = ( SELECT auth.uid() AS uid)) OR private.eh_membro_equipe(id_equipe) OR ( SELECT private.is_admin() AS is_admin)));

create policy equipe_update on public.equipe
  as permissive
  for update
  to authenticated
  using (private.eh_lider_equipe(id_equipe))
  with check (private.eh_lider_equipe(id_equipe));

create policy equipe_pessoa_bloqueia_anonimo on public.equipe_pessoa
  as restrictive
  for all
  to authenticated
  using ((( SELECT ((auth.jwt() ->> 'is_anonymous'::text))::boolean AS bool) IS NOT TRUE))
  with check ((( SELECT ((auth.jwt() ->> 'is_anonymous'::text))::boolean AS bool) IS NOT TRUE));

create policy equipe_pessoa_delete on public.equipe_pessoa
  as permissive
  for delete
  to authenticated
  using ((private.eh_lider_equipe(fk_equipe_id_equipe) OR (fk_pessoa_id_pessoa = ( SELECT auth.uid() AS uid))));

create policy equipe_pessoa_insert on public.equipe_pessoa
  as permissive
  for insert
  to authenticated
  with check (private.eh_lider_equipe(fk_equipe_id_equipe));

create policy equipe_pessoa_select on public.equipe_pessoa
  as permissive
  for select
  to authenticated
  using (((fk_pessoa_id_pessoa = ( SELECT auth.uid() AS uid)) OR private.eh_membro_equipe(fk_equipe_id_equipe) OR ( SELECT private.is_admin() AS is_admin)));

create policy equipe_pessoa_update on public.equipe_pessoa
  as permissive
  for update
  to authenticated
  using (private.eh_lider_equipe(fk_equipe_id_equipe))
  with check (private.eh_lider_equipe(fk_equipe_id_equipe));

create policy escolaridade_delete on public.escolaridade
  as permissive
  for delete
  to authenticated
  using (( SELECT private.is_admin() AS is_admin));

create policy escolaridade_insert on public.escolaridade
  as permissive
  for insert
  to authenticated
  with check (( SELECT private.is_admin() AS is_admin));

create policy escolaridade_select on public.escolaridade
  as permissive
  for select
  to anon, authenticated
  using (true);

create policy escolaridade_update on public.escolaridade
  as permissive
  for update
  to authenticated
  using (( SELECT private.is_admin() AS is_admin))
  with check (( SELECT private.is_admin() AS is_admin));

create policy evento_bloqueia_anonimo on public.evento
  as restrictive
  for all
  to authenticated
  using ((( SELECT ((auth.jwt() ->> 'is_anonymous'::text))::boolean AS bool) IS NOT TRUE))
  with check ((( SELECT ((auth.jwt() ->> 'is_anonymous'::text))::boolean AS bool) IS NOT TRUE));

create policy evento_select on public.evento
  as permissive
  for select
  to authenticated
  using ((private.eh_dono_auxilio(fk_auxilio_id_auxilio) OR ( SELECT private.is_admin() AS is_admin)));

create policy feriado_delete on public.feriado
  as permissive
  for delete
  to authenticated
  using (( SELECT private.is_admin() AS is_admin));

create policy feriado_insert on public.feriado
  as permissive
  for insert
  to authenticated
  with check (( SELECT private.is_admin() AS is_admin));

create policy feriado_select on public.feriado
  as permissive
  for select
  to anon, authenticated
  using (true);

create policy feriado_update on public.feriado
  as permissive
  for update
  to authenticated
  using (( SELECT private.is_admin() AS is_admin))
  with check (( SELECT private.is_admin() AS is_admin));

create policy lei_delete on public.lei
  as permissive
  for delete
  to authenticated
  using (( SELECT private.is_admin() AS is_admin));

create policy lei_insert on public.lei
  as permissive
  for insert
  to authenticated
  with check (( SELECT private.is_admin() AS is_admin));

create policy lei_select on public.lei
  as permissive
  for select
  to anon, authenticated
  using (true);

create policy lei_update on public.lei
  as permissive
  for update
  to authenticated
  using (( SELECT private.is_admin() AS is_admin))
  with check (( SELECT private.is_admin() AS is_admin));

create policy nacionalidade_delete on public.nacionalidade
  as permissive
  for delete
  to authenticated
  using (( SELECT private.is_admin() AS is_admin));

create policy nacionalidade_insert on public.nacionalidade
  as permissive
  for insert
  to authenticated
  with check (( SELECT private.is_admin() AS is_admin));

create policy nacionalidade_select on public.nacionalidade
  as permissive
  for select
  to anon, authenticated
  using (true);

create policy nacionalidade_update on public.nacionalidade
  as permissive
  for update
  to authenticated
  using (( SELECT private.is_admin() AS is_admin))
  with check (( SELECT private.is_admin() AS is_admin));

create policy pendencia_bloqueia_anonimo on public.pendencia
  as restrictive
  for all
  to authenticated
  using ((( SELECT ((auth.jwt() ->> 'is_anonymous'::text))::boolean AS bool) IS NOT TRUE))
  with check ((( SELECT ((auth.jwt() ->> 'is_anonymous'::text))::boolean AS bool) IS NOT TRUE));

create policy pendencia_delete on public.pendencia
  as permissive
  for delete
  to authenticated
  using (( SELECT private.is_admin() AS is_admin));

create policy pendencia_insert on public.pendencia
  as permissive
  for insert
  to authenticated
  with check (( SELECT private.is_admin() AS is_admin));

create policy pendencia_select on public.pendencia
  as permissive
  for select
  to authenticated
  using ((private.eh_dono_auxilio(fk_auxilio_id_auxilio) OR ( SELECT private.is_admin() AS is_admin)));

create policy pendencia_update on public.pendencia
  as permissive
  for update
  to authenticated
  using ((private.eh_dono_auxilio(fk_auxilio_id_auxilio) OR ( SELECT private.is_admin() AS is_admin)))
  with check ((private.eh_dono_auxilio(fk_auxilio_id_auxilio) OR ( SELECT private.is_admin() AS is_admin)));

create policy pessoa_bloqueia_anonimo on public.pessoa
  as restrictive
  for all
  to authenticated
  using ((( SELECT ((auth.jwt() ->> 'is_anonymous'::text))::boolean AS bool) IS NOT TRUE))
  with check ((( SELECT ((auth.jwt() ->> 'is_anonymous'::text))::boolean AS bool) IS NOT TRUE));

create policy pessoa_delete on public.pessoa
  as permissive
  for delete
  to authenticated
  using (((id_pessoa <> ( SELECT auth.uid() AS uid)) AND (id_pessoa IN ( SELECT private.pessoas_geridas() AS pessoas_geridas))));

create policy pessoa_insert on public.pessoa
  as permissive
  for insert
  to authenticated
  with check ((id_pessoa = ( SELECT auth.uid() AS uid)));

create policy pessoa_select on public.pessoa
  as permissive
  for select
  to authenticated
  using (((id_pessoa IN ( SELECT private.pessoas_geridas() AS pessoas_geridas)) OR ( SELECT private.is_admin() AS is_admin)));

create policy pessoa_update on public.pessoa
  as permissive
  for update
  to authenticated
  using ((id_pessoa IN ( SELECT private.pessoas_geridas() AS pessoas_geridas)))
  with check ((id_pessoa IN ( SELECT private.pessoas_geridas() AS pessoas_geridas)));

create policy prestacao_contas_bloqueia_anonimo on public.prestacao_contas
  as restrictive
  for all
  to authenticated
  using ((( SELECT ((auth.jwt() ->> 'is_anonymous'::text))::boolean AS bool) IS NOT TRUE))
  with check ((( SELECT ((auth.jwt() ->> 'is_anonymous'::text))::boolean AS bool) IS NOT TRUE));

create policy prestacao_contas_insert on public.prestacao_contas
  as permissive
  for insert
  to authenticated
  with check (private.eh_dono_auxilio(fk_auxilio_id_auxilio));

create policy prestacao_contas_select on public.prestacao_contas
  as permissive
  for select
  to authenticated
  using ((private.eh_dono_auxilio(fk_auxilio_id_auxilio) OR ( SELECT private.is_admin() AS is_admin)));

create policy prestacao_contas_update on public.prestacao_contas
  as permissive
  for update
  to authenticated
  using (((private.eh_dono_auxilio(fk_auxilio_id_auxilio) AND ((status_prestacao_contas)::text = 'Pendente'::text)) OR ( SELECT private.is_admin() AS is_admin)))
  with check ((private.eh_dono_auxilio(fk_auxilio_id_auxilio) OR ( SELECT private.is_admin() AS is_admin)));

create policy telefones_bloqueia_anonimo on public.telefones
  as restrictive
  for all
  to authenticated
  using ((( SELECT ((auth.jwt() ->> 'is_anonymous'::text))::boolean AS bool) IS NOT TRUE))
  with check ((( SELECT ((auth.jwt() ->> 'is_anonymous'::text))::boolean AS bool) IS NOT TRUE));

create policy telefones_delete on public.telefones
  as permissive
  for delete
  to authenticated
  using ((fk_pessoa_id_pessoa IN ( SELECT private.pessoas_geridas() AS pessoas_geridas)));

create policy telefones_insert on public.telefones
  as permissive
  for insert
  to authenticated
  with check ((fk_pessoa_id_pessoa IN ( SELECT private.pessoas_geridas() AS pessoas_geridas)));

create policy telefones_select on public.telefones
  as permissive
  for select
  to authenticated
  using (((fk_pessoa_id_pessoa IN ( SELECT private.pessoas_geridas() AS pessoas_geridas)) OR ( SELECT private.is_admin() AS is_admin)));

create policy telefones_update on public.telefones
  as permissive
  for update
  to authenticated
  using ((fk_pessoa_id_pessoa IN ( SELECT private.pessoas_geridas() AS pessoas_geridas)))
  with check ((fk_pessoa_id_pessoa IN ( SELECT private.pessoas_geridas() AS pessoas_geridas)));

create policy usuario_bloqueia_anonimo on public.usuario
  as restrictive
  for all
  to authenticated
  using ((( SELECT ((auth.jwt() ->> 'is_anonymous'::text))::boolean AS bool) IS NOT TRUE))
  with check ((( SELECT ((auth.jwt() ->> 'is_anonymous'::text))::boolean AS bool) IS NOT TRUE));

create policy usuario_select on public.usuario
  as permissive
  for select
  to authenticated
  using (((id_usuario = ( SELECT auth.uid() AS uid)) OR ( SELECT private.is_admin() AS is_admin)));

drop policy if exists documentos_bloqueia_anonimo on storage.objects;
create policy documentos_bloqueia_anonimo on storage.objects
  as restrictive
  for all
  to authenticated
  using (((bucket_id <> 'documentos'::text) OR (( SELECT ((auth.jwt() ->> 'is_anonymous'::text))::boolean AS bool) IS NOT TRUE)))
  with check (((bucket_id <> 'documentos'::text) OR (( SELECT ((auth.jwt() ->> 'is_anonymous'::text))::boolean AS bool) IS NOT TRUE)));

drop policy if exists documentos_delete on storage.objects;
create policy documentos_delete on storage.objects
  as permissive
  for delete
  to authenticated
  using (((bucket_id = 'documentos'::text) AND (((storage.foldername(name))[1] IN ( SELECT (g.g)::text AS g
   FROM private.pessoas_geridas() g(g))) OR ( SELECT private.is_admin() AS is_admin))));

drop policy if exists documentos_insert on storage.objects;
create policy documentos_insert on storage.objects
  as permissive
  for insert
  to authenticated
  with check (((bucket_id = 'documentos'::text) AND (((storage.foldername(name))[1] IN ( SELECT (g.g)::text AS g
   FROM private.pessoas_geridas() g(g))) OR ( SELECT private.is_admin() AS is_admin))));

drop policy if exists documentos_select on storage.objects;
create policy documentos_select on storage.objects
  as permissive
  for select
  to authenticated
  using (((bucket_id = 'documentos'::text) AND (((storage.foldername(name))[1] IN ( SELECT (g.g)::text AS g
   FROM private.pessoas_geridas() g(g))) OR ( SELECT private.is_admin() AS is_admin))));

drop policy if exists leis_delete on storage.objects;
create policy leis_delete on storage.objects
  as permissive
  for delete
  to authenticated
  using (((bucket_id = 'leis'::text) AND ( SELECT private.is_admin() AS is_admin)));

drop policy if exists leis_insert on storage.objects;
create policy leis_insert on storage.objects
  as permissive
  for insert
  to authenticated
  with check (((bucket_id = 'leis'::text) AND ( SELECT private.is_admin() AS is_admin)));

drop policy if exists leis_update on storage.objects;
create policy leis_update on storage.objects
  as permissive
  for update
  to authenticated
  using (((bucket_id = 'leis'::text) AND ( SELECT private.is_admin() AS is_admin)))
  with check (((bucket_id = 'leis'::text) AND ( SELECT private.is_admin() AS is_admin)));


-- ==================================================================
-- Permissões (diferenças em relação ao padrão do Supabase)
-- ==================================================================

revoke all on table
  private.auditoria,
  public.admins,
  public.atleta,
  public.auxilio,
  public.ciclo_verba,
  public.competicao,
  public.comprovante,
  public.configuracao,
  public.dados_bancarios,
  public.dependente,
  public.documento,
  public.endereco,
  public.entidade_desportiva,
  public.equipe,
  public.equipe_pessoa,
  public.escolaridade,
  public.evento,
  public.feriado,
  public.lei,
  public.nacionalidade,
  public.pendencia,
  public.pessoa,
  public.prestacao_contas,
  public.telefones,
  public.usuario
from anon;
revoke all on table
  private.auditoria,
  public.admins,
  public.atleta,
  public.auxilio,
  public.ciclo_verba,
  public.competicao,
  public.comprovante,
  public.configuracao,
  public.dados_bancarios,
  public.dependente,
  public.documento,
  public.endereco,
  public.entidade_desportiva,
  public.equipe,
  public.equipe_pessoa,
  public.escolaridade,
  public.evento,
  public.feriado,
  public.lei,
  public.nacionalidade,
  public.pendencia,
  public.pessoa,
  public.prestacao_contas,
  public.telefones,
  public.usuario
from authenticated;
revoke all on table
  private.auditoria,
  public.admins,
  public.atleta,
  public.auxilio,
  public.ciclo_verba,
  public.competicao,
  public.comprovante,
  public.configuracao,
  public.dados_bancarios,
  public.dependente,
  public.documento,
  public.endereco,
  public.entidade_desportiva,
  public.equipe,
  public.equipe_pessoa,
  public.escolaridade,
  public.evento,
  public.feriado,
  public.lei,
  public.nacionalidade,
  public.pendencia,
  public.pessoa,
  public.prestacao_contas,
  public.telefones,
  public.usuario
from service_role;
grant delete, insert, select, update on table
  public.admins,
  public.atleta,
  public.auxilio,
  public.ciclo_verba,
  public.competicao,
  public.comprovante,
  public.configuracao,
  public.dados_bancarios,
  public.dependente,
  public.documento,
  public.endereco,
  public.entidade_desportiva,
  public.equipe,
  public.equipe_pessoa,
  public.escolaridade,
  public.evento,
  public.feriado,
  public.nacionalidade,
  public.pendencia,
  public.pessoa,
  public.prestacao_contas,
  public.telefones,
  public.usuario
to service_role;
grant insert, select, update on table
  public.atleta,
  public.auxilio,
  public.prestacao_contas
to authenticated;
grant delete, insert, select, update on table
  public.ciclo_verba,
  public.competicao,
  public.comprovante,
  public.dados_bancarios,
  public.endereco,
  public.entidade_desportiva,
  public.escolaridade,
  public.feriado,
  public.lei,
  public.nacionalidade,
  public.telefones
to authenticated;
grant select on table
  public.configuracao,
  public.escolaridade,
  public.feriado,
  public.lei,
  public.nacionalidade
to anon;
grant select, update on table public.configuracao to authenticated;
grant select on table
  public.dependente,
  public.evento,
  public.usuario
to authenticated;
grant delete, insert, select on table
  public.documento,
  public.equipe_pessoa,
  public.pendencia,
  public.pessoa
to authenticated;
grant insert, select on table public.equipe to authenticated;
grant maintain, references, trigger, truncate on table public.lei to service_role;
grant update (fk_responsavel_id_usuario, vinculo) on table public.dependente to authenticated;
grant update (nome_equipe, razao_social, telefone, email, termo_compromisso) on table public.equipe to authenticated;
grant update (lider) on table public.equipe_pessoa to authenticated;
grant update (item, comentario, prazo, resolvida_em) on table public.pendencia to authenticated;
grant update (nome, data_nascimento, tempo_residencia, vinculo_empregaticio, rg, orgao_expedidor, genero, estado_civil, filiacao_pai, filiacao_mae, fk_escolaridade_id_escolaridade, fk_nacionalidade_id_nacionalidade, rg_uf) on table public.pessoa to authenticated;
revoke execute on function private.cnpj_valido(p_cnpj text) from public, anon;
revoke execute on function private.confere_titular_da_conta() from public, anon, authenticated, service_role;
revoke execute on function private.cpf_valido(p_cpf text) from public, anon;
revoke execute on function private.eh_dono_atleta(p_id_atleta bigint) from public, anon, service_role;
revoke execute on function private.eh_dono_auxilio(p_id_auxilio bigint) from public, anon, service_role;
revoke execute on function private.eh_dono_entidade(p_id_entidade bigint) from public, anon, service_role;
revoke execute on function private.eh_lider_equipe(p_id_equipe bigint) from public, anon, service_role;
revoke execute on function private.eh_membro_equipe(p_id_equipe bigint) from public, anon, service_role;
revoke execute on function private.equipe_adiciona_lider() from public, anon, authenticated, service_role;
revoke execute on function private.forca_status_pendente() from public, anon, authenticated, service_role;
revoke execute on function private.is_admin() from public, anon, service_role;
revoke execute on function private.pessoa_cria_usuario() from public, anon, authenticated, service_role;
revoke execute on function private.pessoas_geridas() from public, anon, service_role;
revoke execute on function private.protege_campos_da_pendencia() from public, anon, authenticated, service_role;
revoke execute on function private.protege_campos_do_auxilio() from public, anon, authenticated, service_role;
revoke execute on function private.protege_campos_do_comprovante() from public, anon, authenticated, service_role;
revoke execute on function private.protege_data_nascimento() from public, anon, authenticated, service_role;
revoke execute on function private.protege_datas_da_secretaria() from public, anon, authenticated, service_role;
revoke execute on function private.registra_auditoria() from public, anon, authenticated, service_role;
revoke execute on function private.registra_evento_do_auxilio() from public, anon, authenticated, service_role;
revoke execute on function private.registra_marcos_do_auxilio() from public, anon, authenticated, service_role;
revoke execute on function private.sincroniza_email_pessoa() from public, anon, authenticated, service_role;
revoke execute on function private.usuario_remove_pessoa() from public, anon, authenticated, service_role;
revoke execute on function public.cadastrar_dependente(p_nome text, p_cpf text, p_data_nascimento date, p_genero text, p_vinculo text, p_rg text) from public, anon, service_role;
revoke execute on function public.completar_cadastro() from public, anon, service_role;
revoke execute on function public.custom_access_token_hook(event jsonb) from public, anon, authenticated, service_role;
revoke execute on function public.rls_auto_enable() from public, anon, authenticated, service_role;

-- ==================================================================
-- Schemas e objetos novos (privilégios padrão)
-- ==================================================================

grant usage on schema private to authenticated;
grant usage on schema public to public, postgres, anon, authenticated, service_role;
alter default privileges for role postgres revoke all on functions from public;
alter default privileges for role postgres in schema public grant maintain, references, trigger, truncate on tables to service_role;
alter default privileges for role supabase_admin in schema public grant select, update, usage on sequences to postgres, anon, authenticated, service_role;
alter default privileges for role supabase_admin in schema public grant execute on functions to postgres, anon, authenticated, service_role;
alter default privileges for role supabase_admin in schema public grant delete, insert, maintain, references, select, trigger, truncate, update on tables to postgres, anon, authenticated, service_role;

-- ==================================================================
-- Storage: buckets
-- ==================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documentos', 'documentos', false, 10485760, '{application/pdf,image/jpeg,image/png}'::text[])
on conflict (id) do nothing;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('leis', 'leis', true, 20971520, '{application/pdf}'::text[])
on conflict (id) do nothing;

-- ==================================================================
-- Comentários
-- ==================================================================

comment on column public.auxilio.valor_auxilio is 'Valor concedido: o da faixa de km (Q39)';
comment on column public.auxilio.km_distancia is 'Distância de ida e volta, em km, informada pela Secretaria (Q40)';
