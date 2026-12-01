-- Schema criado à mão no SQL Editor antes de o projeto usar migrations.
-- Gerado por `npm run db:pull -- --baseline` e marcado como já aplicado.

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

create table public.admins (
  user_id uuid not null,
  created_at timestamp with time zone default now()
);

create table public.atleta (
  id_atleta bigint generated always as identity not null,
  paratleta boolean,
  hist_criminal text,
  comprovante_residencial_novo text,
  comprovante_residencial_velho text,
  termo_imagem text,
  recebe_bolsa_atleta boolean,
  termo_compromisso text,
  documento_digitalizado text,
  fk_pessoa_id_pessoa uuid not null
);

create table public.auxilio (
  id_auxilio bigint generated always as identity not null,
  status_auxilio character varying(50),
  justificativa text,
  data_requerimento date,
  valor_auxilio numeric(10,2),
  transporte boolean,
  valor_transporte numeric(10,2),
  hospedagem boolean,
  valor_hospedagem numeric(10,2),
  quant_diaria integer,
  alimentacao boolean,
  valor_alimentacao numeric(10,2),
  taxa_inscricao boolean,
  valor_taxa_inscricao numeric(10,2),
  km_distancia numeric(8,2),
  fk_dados_bancarios_id_dadobancario bigint,
  fk_competicao_id_competicao bigint,
  fk_pessoa_id_pessoa uuid
);

create table public.competicao (
  id_competicao bigint generated always as identity not null,
  nome_evento character varying(50) not null,
  modalidade character varying(100),
  categoria character varying(50),
  local character varying(150),
  data date,
  realizacao character varying(150),
  comprovacao text,
  resultado_comppassada character varying(100),
  nivel_comppassada character varying(50),
  fk_atleta_id_atleta bigint,
  fk_equipe_id_equipe bigint
);

create table public.comprovante (
  id_comprovante bigint generated always as identity not null,
  fk_auxilio_id_auxilio bigint not null,
  fk_prestacao_de_contas_id_prestdecontas bigint,
  comprovante_foto text,
  status_comprovante character varying(50),
  tipo_despesa character varying(50),
  data_emissao date,
  valor numeric(10,2),
  cnpj_emissor character(14),
  descricao text
);

create table public.dados_bancarios (
  id_dadobancario bigint generated always as identity not null,
  nome character varying(100) not null,
  banco character varying(50) not null,
  agencia character varying(10) not null,
  conta character varying(20) not null,
  nome_titular character varying(150) not null,
  cpf character(11) not null,
  rg character varying(20)
);

create table public.dependente (
  id_dependente bigint generated always as identity not null,
  boletim_ano_letivo_atual text,
  termo_consentimento text,
  fk_pessoa_id_pessoa uuid not null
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
  fk_equipe_id_equipe bigint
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
  termo_compromisso text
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

create table public.nacionalidade (
  id_nacionalidade bigint generated always as identity not null,
  nacionalidade character varying(50) not null
);

create table public.pessoa (
  id_pessoa uuid not null,
  nome character varying(150) not null,
  email character varying(150) not null,
  raca character varying(20),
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
  fk_nacionalidade_id_nacionalidade bigint
);

create table public.prestacao_contas (
  id_prestacao_conta bigint generated always as identity not null,
  data_limite date,
  data_entrega date,
  relatorio_resultado text,
  status_prestacao_contas character varying(50),
  valor_total_gasto numeric(10,2)
);

create table public.telefones (
  id_telefone bigint generated always as identity not null,
  telefone_celular character varying(15),
  telefone_fixo character varying(15),
  fk_pessoa_id_pessoa uuid not null
);


-- ==================================================================
-- Funções
-- ==================================================================

set check_function_bodies = false;

CREATE OR REPLACE FUNCTION private.forca_status_pendente()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if not private.is_admin() then
    if tg_table_name = 'auxilio' then
      new.status_auxilio := 'Pendente';
    elsif tg_table_name = 'comprovante' then
      new.status_comprovante := 'Pendente';
    elsif tg_table_name = 'prestacao_contas' then
      new.status_prestacao_contat := 'Pendente';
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
  );
$function$;

CREATE OR REPLACE FUNCTION public.rls_auto_enable()
 RETURNS event_trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE
  cmd record;
  tbl name;
BEGIN
  FOR cmd IN
    SELECT *
    FROM pg_event_trigger_ddl_commands()
    WHERE command_tag IN ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      AND object_type IN ('table','partitioned table')
  LOOP
     IF cmd.schema_name IS NOT NULL AND cmd.schema_name IN ('public') AND cmd.schema_name NOT IN ('pg_catalog','information_schema') AND cmd.schema_name NOT LIKE 'pg_toast%' AND cmd.schema_name NOT LIKE 'pg_temp%' THEN
      BEGIN
        SELECT c.relname INTO tbl FROM pg_catalog.pg_class c WHERE c.oid = cmd.objid;
        EXECUTE format('alter table if exists %I.%I enable row level security', cmd.schema_name, tbl);
        RAISE LOG 'rls_auto_enable: enabled RLS on %', cmd.object_identity;
      EXCEPTION
        WHEN OTHERS THEN
          RAISE LOG 'rls_auto_enable: failed to enable RLS on %', cmd.object_identity;
      END;
     ELSE
        RAISE LOG 'rls_auto_enable: skip % (either system schema or not in enforced list: %.)', cmd.object_identity, cmd.schema_name;
     END IF;
  END LOOP;
END;
$function$;


-- ==================================================================
-- Constraints
-- ==================================================================

alter table only public.admins add constraint admins_pkey PRIMARY KEY (user_id);
alter table only public.atleta add constraint atleta_pkey PRIMARY KEY (id_atleta);
alter table only public.auxilio add constraint auxilio_pkey PRIMARY KEY (id_auxilio);
alter table only public.competicao add constraint competicao_pkey PRIMARY KEY (id_competicao);
alter table only public.comprovante add constraint comprovante_pkey PRIMARY KEY (id_comprovante);
alter table only public.dados_bancarios add constraint dados_bancarios_pkey PRIMARY KEY (id_dadobancario);
alter table only public.dependente add constraint dependente_pkey PRIMARY KEY (id_dependente);
alter table only public.endereco add constraint endereco_pkey PRIMARY KEY (id_endereco);
alter table only public.entidade_desportiva add constraint entidade_desportiva_pkey PRIMARY KEY (id_entdesportiva);
alter table only public.equipe add constraint equipe_pkey PRIMARY KEY (id_equipe);
alter table only public.equipe_pessoa add constraint equipe_pessoa_pkey PRIMARY KEY (id_equipe_pessoa);
alter table only public.escolaridade add constraint escolaridade_pkey PRIMARY KEY (id_escolaridade);
alter table only public.nacionalidade add constraint nacionalidade_pkey PRIMARY KEY (id_nacionalidade);
alter table only public.pessoa add constraint pessoa_pkey PRIMARY KEY (id_pessoa);
alter table only public.prestacao_contas add constraint prestacao_contas_pkey PRIMARY KEY (id_prestacao_conta);
alter table only public.telefones add constraint telefones_pkey PRIMARY KEY (id_telefone);
alter table only public.pessoa add constraint pessoa_cpf_key UNIQUE (cpf);
alter table only public.pessoa add constraint pessoa_rg_key UNIQUE (rg);
alter table only public.admins add constraint admins_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table only public.atleta add constraint fk_atleta_pessoa FOREIGN KEY (fk_pessoa_id_pessoa) REFERENCES pessoa(id_pessoa) ON DELETE CASCADE;
alter table only public.auxilio add constraint fk_auxilio_competicao FOREIGN KEY (fk_competicao_id_competicao) REFERENCES competicao(id_competicao);
alter table only public.auxilio add constraint fk_auxilio_dados_bancarios FOREIGN KEY (fk_dados_bancarios_id_dadobancario) REFERENCES dados_bancarios(id_dadobancario);
alter table only public.auxilio add constraint fk_auxilio_pessoa FOREIGN KEY (fk_pessoa_id_pessoa) REFERENCES pessoa(id_pessoa);
alter table only public.competicao add constraint fk_competicao_atleta FOREIGN KEY (fk_atleta_id_atleta) REFERENCES atleta(id_atleta);
alter table only public.competicao add constraint fk_competicao_equipe FOREIGN KEY (fk_equipe_id_equipe) REFERENCES equipe(id_equipe);
alter table only public.comprovante add constraint fk_comprovante_auxilio FOREIGN KEY (fk_auxilio_id_auxilio) REFERENCES auxilio(id_auxilio);
alter table only public.comprovante add constraint fk_comprovante_prestacao FOREIGN KEY (fk_prestacao_de_contas_id_prestdecontas) REFERENCES prestacao_contas(id_prestacao_conta);
alter table only public.dependente add constraint fk_dependente_pessoa FOREIGN KEY (fk_pessoa_id_pessoa) REFERENCES pessoa(id_pessoa);
alter table only public.endereco add constraint fk_endereco_entidade FOREIGN KEY (fk_entidade_desportiva_id_entidade_desportiva) REFERENCES entidade_desportiva(id_entdesportiva);
alter table only public.endereco add constraint fk_endereco_equipe FOREIGN KEY (fk_equipe_id_equipe) REFERENCES equipe(id_equipe);
alter table only public.endereco add constraint fk_endereco_pessoa FOREIGN KEY (fk_pessoa_id_pessoa) REFERENCES pessoa(id_pessoa);
alter table only public.entidade_desportiva add constraint fk_entidade_atleta FOREIGN KEY (fk_atleta_id_atleta) REFERENCES atleta(id_atleta);
alter table only public.equipe_pessoa add constraint fk_equipe_pessoa_equipe FOREIGN KEY (fk_equipe_id_equipe) REFERENCES equipe(id_equipe);
alter table only public.equipe_pessoa add constraint fk_equipe_pessoa_pessoa FOREIGN KEY (fk_pessoa_id_pessoa) REFERENCES pessoa(id_pessoa);
alter table only public.pessoa add constraint fk_pessoa_escolaridade FOREIGN KEY (fk_escolaridade_id_escolaridade) REFERENCES escolaridade(id_escolaridade);
alter table only public.pessoa add constraint fk_pessoa_nacionalidade FOREIGN KEY (fk_nacionalidade_id_nacionalidade) REFERENCES nacionalidade(id_nacionalidade);
alter table only public.pessoa add constraint pessoa_id_pessoa_fkey FOREIGN KEY (id_pessoa) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table only public.telefones add constraint fk_telefones_pessoa FOREIGN KEY (fk_pessoa_id_pessoa) REFERENCES pessoa(id_pessoa);

-- ==================================================================
-- Row Level Security
-- ==================================================================

alter table public.admins enable row level security;
alter table public.atleta enable row level security;
alter table public.auxilio enable row level security;
alter table public.competicao enable row level security;
alter table public.comprovante enable row level security;
alter table public.dados_bancarios enable row level security;
alter table public.dependente enable row level security;
alter table public.endereco enable row level security;
alter table public.entidade_desportiva enable row level security;
alter table public.equipe enable row level security;
alter table public.equipe_pessoa enable row level security;
alter table public.escolaridade enable row level security;
alter table public.nacionalidade enable row level security;
alter table public.pessoa enable row level security;
alter table public.prestacao_contas enable row level security;
alter table public.telefones enable row level security;

-- ==================================================================
-- Permissões (diferenças em relação ao padrão do Supabase)
-- ==================================================================

revoke all on table public.admins from anon;
revoke all on table public.admins from authenticated;
revoke all on table public.admins from service_role;
grant maintain, references, trigger, truncate on table public.admins to service_role;
revoke all on table public.atleta from anon;
grant maintain, references, trigger, truncate on table public.atleta to anon;
revoke all on table public.atleta from authenticated;
grant maintain, references, trigger, truncate on table public.atleta to authenticated;
revoke all on table public.atleta from service_role;
grant maintain, references, trigger, truncate on table public.atleta to service_role;
revoke all on table public.auxilio from anon;
grant maintain, references, trigger, truncate on table public.auxilio to anon;
revoke all on table public.auxilio from authenticated;
grant maintain, references, trigger, truncate on table public.auxilio to authenticated;
revoke all on table public.auxilio from service_role;
grant maintain, references, trigger, truncate on table public.auxilio to service_role;
revoke all on table public.competicao from anon;
grant maintain, references, trigger, truncate on table public.competicao to anon;
revoke all on table public.competicao from authenticated;
grant maintain, references, trigger, truncate on table public.competicao to authenticated;
revoke all on table public.competicao from service_role;
grant maintain, references, trigger, truncate on table public.competicao to service_role;
revoke all on table public.comprovante from anon;
grant maintain, references, trigger, truncate on table public.comprovante to anon;
revoke all on table public.comprovante from authenticated;
grant maintain, references, trigger, truncate on table public.comprovante to authenticated;
revoke all on table public.comprovante from service_role;
grant maintain, references, trigger, truncate on table public.comprovante to service_role;
revoke all on table public.dados_bancarios from anon;
grant maintain, references, trigger, truncate on table public.dados_bancarios to anon;
revoke all on table public.dados_bancarios from authenticated;
grant maintain, references, trigger, truncate on table public.dados_bancarios to authenticated;
revoke all on table public.dados_bancarios from service_role;
grant maintain, references, trigger, truncate on table public.dados_bancarios to service_role;
revoke all on table public.dependente from anon;
grant maintain, references, trigger, truncate on table public.dependente to anon;
revoke all on table public.dependente from authenticated;
grant maintain, references, trigger, truncate on table public.dependente to authenticated;
revoke all on table public.dependente from service_role;
grant maintain, references, trigger, truncate on table public.dependente to service_role;
revoke all on table public.endereco from anon;
grant maintain, references, trigger, truncate on table public.endereco to anon;
revoke all on table public.endereco from authenticated;
grant maintain, references, trigger, truncate on table public.endereco to authenticated;
revoke all on table public.endereco from service_role;
grant maintain, references, trigger, truncate on table public.endereco to service_role;
revoke all on table public.entidade_desportiva from anon;
grant maintain, references, trigger, truncate on table public.entidade_desportiva to anon;
revoke all on table public.entidade_desportiva from authenticated;
grant maintain, references, trigger, truncate on table public.entidade_desportiva to authenticated;
revoke all on table public.entidade_desportiva from service_role;
grant maintain, references, trigger, truncate on table public.entidade_desportiva to service_role;
revoke all on table public.equipe from anon;
grant maintain, references, trigger, truncate on table public.equipe to anon;
revoke all on table public.equipe from authenticated;
grant maintain, references, trigger, truncate on table public.equipe to authenticated;
revoke all on table public.equipe from service_role;
grant maintain, references, trigger, truncate on table public.equipe to service_role;
revoke all on table public.equipe_pessoa from anon;
grant maintain, references, trigger, truncate on table public.equipe_pessoa to anon;
revoke all on table public.equipe_pessoa from authenticated;
grant maintain, references, trigger, truncate on table public.equipe_pessoa to authenticated;
revoke all on table public.equipe_pessoa from service_role;
grant maintain, references, trigger, truncate on table public.equipe_pessoa to service_role;
revoke all on table public.escolaridade from anon;
grant maintain, references, trigger, truncate on table public.escolaridade to anon;
revoke all on table public.escolaridade from authenticated;
grant maintain, references, trigger, truncate on table public.escolaridade to authenticated;
revoke all on table public.escolaridade from service_role;
grant maintain, references, trigger, truncate on table public.escolaridade to service_role;
revoke all on table public.nacionalidade from anon;
grant maintain, references, trigger, truncate on table public.nacionalidade to anon;
revoke all on table public.nacionalidade from authenticated;
grant maintain, references, trigger, truncate on table public.nacionalidade to authenticated;
revoke all on table public.nacionalidade from service_role;
grant maintain, references, trigger, truncate on table public.nacionalidade to service_role;
revoke all on table public.pessoa from anon;
grant maintain, references, trigger, truncate on table public.pessoa to anon;
revoke all on table public.pessoa from authenticated;
grant maintain, references, trigger, truncate on table public.pessoa to authenticated;
revoke all on table public.pessoa from service_role;
grant maintain, references, trigger, truncate on table public.pessoa to service_role;
revoke all on table public.prestacao_contas from anon;
grant maintain, references, trigger, truncate on table public.prestacao_contas to anon;
revoke all on table public.prestacao_contas from authenticated;
grant maintain, references, trigger, truncate on table public.prestacao_contas to authenticated;
revoke all on table public.prestacao_contas from service_role;
grant maintain, references, trigger, truncate on table public.prestacao_contas to service_role;
revoke all on table public.telefones from anon;
grant maintain, references, trigger, truncate on table public.telefones to anon;
revoke all on table public.telefones from authenticated;
grant maintain, references, trigger, truncate on table public.telefones to authenticated;
revoke all on table public.telefones from service_role;
grant maintain, references, trigger, truncate on table public.telefones to service_role;
revoke execute on function private.forca_status_pendente() from anon;
revoke execute on function private.forca_status_pendente() from authenticated;
revoke execute on function private.forca_status_pendente() from service_role;
revoke execute on function private.is_admin() from public;
revoke execute on function private.is_admin() from anon;
revoke execute on function private.is_admin() from service_role;
revoke execute on function public.rls_auto_enable() from anon;
revoke execute on function public.rls_auto_enable() from authenticated;
revoke execute on function public.rls_auto_enable() from service_role;
