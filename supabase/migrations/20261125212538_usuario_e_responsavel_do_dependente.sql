-- usuario e responsavel do dependente
--
-- Este arquivo roda numa transação só: se algo falhar, nada é aplicado.
-- Não use BEGIN/COMMIT. Depois de aplicada (npm run migrate), NÃO edite
-- esta migration: crie outra.
--
-- Separa o login (usuario) da pessoa (pessoa). Todo usuario é uma pessoa,
-- mas nem toda pessoa é um usuario: o dependente (menor de idade) é uma
-- pessoa sem login, cadastrada e gerida por um responsável.
--
--   quem tem login:  auth.users.id = usuario.id_usuario = pessoa.id_pessoa
--   dependente:      pessoa com id aleatório, sem usuario, ligada ao responsável
--
-- Por isso auth.uid() continua sendo "a minha pessoa".
-- Modelo completo: docs/modelo-pessoa-usuario.md
-- Teste: supabase/tests/rls_usuario_dependente.sql

-- ==================================================================
-- 0. Trava: dependentes antigos não têm como ser ligados ao responsável
-- ==================================================================
-- As políticas antigas só deixavam gravar dependente com
-- fk_pessoa_id_pessoa = o próprio usuário, então qualquer linha que exista
-- está errada. Resolva à mão antes de aplicar.
do $$
begin
  if exists (select 1 from public.dependente) then
    raise exception 'public.dependente tem linhas: ligue cada uma ao responsável (ou apague) antes desta migration';
  end if;
end $$;

-- ==================================================================
-- 1. usuario: o login. Mesmo id do auth.users e da pessoa.
-- ==================================================================
create table public.usuario (
  id_usuario uuid primary key,
  email varchar(150) not null,
  created_at timestamptz not null default now(),
  constraint usuario_auth_fkey foreign key (id_usuario)
    references auth.users (id) on delete cascade,
  constraint usuario_pessoa_fkey foreign key (id_usuario)
    references public.pessoa (id_pessoa) on delete cascade,
  constraint usuario_email_formato
    check (email ~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$')
);
alter table public.usuario enable row level security;

-- Até aqui toda pessoa era um login (a FK garantia): cada uma vira um usuario.
insert into public.usuario (id_usuario, email)
select p.id_pessoa, coalesce(u.email, p.email)
from public.pessoa p
join auth.users u on u.id = p.id_pessoa;

-- ==================================================================
-- 2. pessoa deixa de depender do login
-- ==================================================================
-- O e-mail de login passa a morar em usuario. A política pessoa_insert lê a
-- coluna email, então sai antes (é recriada na seção 8).
drop policy pessoa_insert on public.pessoa;

-- O trigger sincroniza_email_pessoa (em auth.users) continua o mesmo; só a
-- função troca de alvo. Assim esta migration não altera nada no schema auth.
create or replace function private.sincroniza_email_pessoa()
 returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  -- o nome é de quando o e-mail morava em pessoa; agora ele mora em usuario
  update public.usuario set email = new.email where id_usuario = new.id;
  return null;
end;
$$;
revoke execute on function private.sincroniza_email_pessoa() from public, anon, authenticated, service_role;

alter table public.pessoa
  drop constraint pessoa_id_pessoa_fkey,
  alter column id_pessoa set default gen_random_uuid(),
  drop column email;

-- ==================================================================
-- 3. dependente ganha o responsável
-- ==================================================================
alter table public.dependente
  add column fk_responsavel_id_usuario uuid not null,
  add column vinculo varchar(20) not null,
  -- sem cascade: quem tem dependentes não exclui a conta antes de remover
  -- (ou transferir) os dependentes
  add constraint fk_dependente_responsavel foreign key (fk_responsavel_id_usuario)
    references public.usuario (id_usuario),
  add constraint dependente_vinculo_valido
    check (vinculo in ('Pai', 'Mãe', 'Responsável legal')),
  -- um responsável por dependente, e a mesma criança não entra duas vezes
  add constraint dependente_pessoa_key unique (fk_pessoa_id_pessoa),
  add constraint dependente_documentos_na_pasta_do_dependente check (
        (boletim_ano_letivo_atual is null or boletim_ano_letivo_atual like fk_pessoa_id_pessoa::text || '/%')
    and (termo_consentimento      is null or termo_consentimento      like fk_pessoa_id_pessoa::text || '/%')
  );

create index if not exists dependente_fk_responsavel_idx on public.dependente (fk_responsavel_id_usuario);
-- o índice da constraint dependente_pessoa_key já cobre fk_pessoa_id_pessoa
drop index if exists public.dependente_fk_pessoa_idx;

-- ==================================================================
-- 4. Apagar um atleta leva junto o currículo e a entidade desportiva
-- ==================================================================
-- Sem isso, qualquer competição do currículo ou entidade impedia apagar a
-- pessoa (dependente removido ou conta excluída). Competição ligada a um
-- auxílio continua bloqueando: fk_auxilio_competicao não muda.
alter table public.competicao
  drop constraint fk_competicao_atleta,
  add constraint fk_competicao_atleta foreign key (fk_atleta_id_atleta)
    references public.atleta (id_atleta) on delete cascade;
alter table public.entidade_desportiva
  drop constraint fk_entidade_atleta,
  add constraint fk_entidade_atleta foreign key (fk_atleta_id_atleta)
    references public.atleta (id_atleta) on delete cascade;
alter table public.endereco
  drop constraint fk_endereco_entidade,
  add constraint fk_endereco_entidade foreign key (fk_entidade_desportiva_id_entidade_desportiva)
    references public.entidade_desportiva (id_entdesportiva) on delete cascade;

-- ==================================================================
-- 5. Helper "eu + meus dependentes"
-- ==================================================================
-- Use sempre como  coluna in (select private.pessoas_geridas())
-- (com o select, o Postgres calcula uma vez por consulta, não por linha).
create or replace function private.pessoas_geridas()
 returns setof uuid language sql stable security definer set search_path = ''
as $$
  select (select auth.uid())
  union all
  select d.fk_pessoa_id_pessoa
  from public.dependente d
  where d.fk_responsavel_id_usuario = (select auth.uid());
$$;
revoke execute on function private.pessoas_geridas() from public, anon;
grant execute on function private.pessoas_geridas() to authenticated;

-- Os helpers de dono passam a aceitar os dependentes. Com isso comprovante,
-- prestacao_contas, competicao, entidade_desportiva e o endereço da entidade
-- valem para o responsável sem mudar as políticas deles.
create or replace function private.eh_dono_atleta(p_id_atleta bigint)
 returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.atleta
    where id_atleta = p_id_atleta
      and fk_pessoa_id_pessoa in (select private.pessoas_geridas())
  );
$$;

create or replace function private.eh_dono_auxilio(p_id_auxilio bigint)
 returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.auxilio
    where id_auxilio = p_id_auxilio
      and fk_pessoa_id_pessoa in (select private.pessoas_geridas())
  );
$$;

create or replace function private.eh_dono_entidade(p_id_entidade bigint)
 returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.entidade_desportiva e
    join public.atleta a on a.id_atleta = e.fk_atleta_id_atleta
    where e.id_entdesportiva = p_id_entidade
      and a.fk_pessoa_id_pessoa in (select private.pessoas_geridas())
  );
$$;

revoke execute on function
  private.eh_dono_atleta(bigint), private.eh_dono_auxilio(bigint), private.eh_dono_entidade(bigint)
from public, anon;
grant execute on function
  private.eh_dono_atleta(bigint), private.eh_dono_auxilio(bigint), private.eh_dono_entidade(bigint)
to authenticated;

-- ==================================================================
-- 6. Triggers
-- ==================================================================
-- Cadastro: quem insere a própria pessoa (id = auth.uid()) ganha o usuario,
-- com o e-mail do login. A pessoa de um dependente tem id aleatório, então
-- nunca ganha login por aqui.
create or replace function private.pessoa_cria_usuario()
 returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_email text;
begin
  if new.id_pessoa is distinct from (select auth.uid()) then
    return null;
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

create trigger pessoa_cria_usuario
  after insert on public.pessoa
  for each row execute function private.pessoa_cria_usuario();

-- Excluir o login exclui a pessoa (e, em cascata, os dados dela), como era
-- antes da separação. Continua bloqueado por auxílio e por dependentes.
create or replace function private.usuario_remove_pessoa()
 returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.pessoa where id_pessoa = old.id_usuario;
  return null;
end;
$$;
revoke execute on function private.usuario_remove_pessoa() from public, anon, authenticated, service_role;

create trigger usuario_remove_pessoa
  after delete on public.usuario
  for each row execute function private.usuario_remove_pessoa();

-- dependente guarda dados de criança e adolescente (LGPD, art. 14)
create trigger auditoria_usuario
  after insert or update or delete on public.usuario
  for each row execute function private.registra_auditoria();
create trigger auditoria_dependente
  after insert or update or delete on public.dependente
  for each row execute function private.registra_auditoria();

-- ==================================================================
-- 7. Cadastro de dependente: a única forma de criar um
-- ==================================================================
-- Cria uma pessoa NOVA e o vínculo numa transação só. O responsável é sempre
-- quem chama (auth.uid()), nunca um parâmetro, e a pessoa é sempre nova:
-- ninguém consegue "adotar" a pessoa de outro adulto para ler os dados dela.
-- Chamada pelo backend com o token do usuário:
--   clienteDoUsuario(env, token).rpc('cadastrar_dependente', { p_nome, ... })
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
revoke execute on function public.cadastrar_dependente(text, text, date, text, text, text) from public, anon;
grant execute on function public.cadastrar_dependente(text, text, date, text, text, text) to authenticated;

-- ==================================================================
-- 8. Políticas (uma por comando, sempre "to authenticated")
-- ==================================================================
-- Onde a regra era "a linha é minha" (= auth.uid()), passa a ser "a linha é
-- minha ou de um dependente meu" (in (select pessoas_geridas())). Equipes não
-- mudam: continuam ligadas ao adulto logado.

-- ---------- usuario (sem INSERT/UPDATE/DELETE: nasce e morre pelos triggers)
create policy usuario_select on public.usuario
  for select to authenticated
  using (id_usuario = (select auth.uid()) or (select private.is_admin()));
create policy usuario_bloqueia_anonimo on public.usuario
  as restrictive for all to authenticated
  using ((select (auth.jwt() ->> 'is_anonymous')::boolean) is not true)
  with check ((select (auth.jwt() ->> 'is_anonymous')::boolean) is not true);

-- ---------- pessoa
alter policy pessoa_select on public.pessoa
  using (id_pessoa in (select private.pessoas_geridas()) or (select private.is_admin()));
-- só a própria; a de um dependente nasce pela public.cadastrar_dependente
create policy pessoa_insert on public.pessoa
  for insert to authenticated
  with check (id_pessoa = (select auth.uid()));
alter policy pessoa_update on public.pessoa
  using (id_pessoa in (select private.pessoas_geridas()))
  with check (id_pessoa in (select private.pessoas_geridas()));
-- remover um dependente = apagar a pessoa dele (a própria sai junto com a conta)
create policy pessoa_delete on public.pessoa
  for delete to authenticated
  using (
    id_pessoa <> (select auth.uid())
    and id_pessoa in (select private.pessoas_geridas())
  );

-- ---------- dependente
-- Sem INSERT (só pela public.cadastrar_dependente) e sem DELETE (apagar só o
-- vínculo deixaria os dados da criança sem responsável).
drop policy dependente_insert on public.dependente;
drop policy dependente_delete on public.dependente;
alter policy dependente_select on public.dependente
  using (fk_responsavel_id_usuario = (select auth.uid()) or (select private.is_admin()));
-- o with check impede o responsável de passar o dependente para outra
-- pessoa: só o admin transfere
alter policy dependente_update on public.dependente
  using (fk_responsavel_id_usuario = (select auth.uid()) or (select private.is_admin()))
  with check (fk_responsavel_id_usuario = (select auth.uid()) or (select private.is_admin()));

-- ---------- telefones
alter policy telefones_select on public.telefones
  using (fk_pessoa_id_pessoa in (select private.pessoas_geridas()) or (select private.is_admin()));
alter policy telefones_insert on public.telefones
  with check (fk_pessoa_id_pessoa in (select private.pessoas_geridas()));
alter policy telefones_update on public.telefones
  using (fk_pessoa_id_pessoa in (select private.pessoas_geridas()))
  with check (fk_pessoa_id_pessoa in (select private.pessoas_geridas()));
alter policy telefones_delete on public.telefones
  using (fk_pessoa_id_pessoa in (select private.pessoas_geridas()));

-- ---------- dados_bancarios (a conta do pedido do dependente fica no nome
-- da pessoa dele, mesmo que o titular seja o responsável: nome_titular/cpf)
alter policy dados_bancarios_select on public.dados_bancarios
  using (fk_pessoa_id_pessoa in (select private.pessoas_geridas()) or (select private.is_admin()));
alter policy dados_bancarios_insert on public.dados_bancarios
  with check (fk_pessoa_id_pessoa in (select private.pessoas_geridas()));
alter policy dados_bancarios_update on public.dados_bancarios
  using (fk_pessoa_id_pessoa in (select private.pessoas_geridas()))
  with check (fk_pessoa_id_pessoa in (select private.pessoas_geridas()));
alter policy dados_bancarios_delete on public.dados_bancarios
  using (fk_pessoa_id_pessoa in (select private.pessoas_geridas()));

-- ---------- atleta
alter policy atleta_select on public.atleta
  using (fk_pessoa_id_pessoa in (select private.pessoas_geridas()) or (select private.is_admin()));
alter policy atleta_insert on public.atleta
  with check (fk_pessoa_id_pessoa in (select private.pessoas_geridas()));
alter policy atleta_update on public.atleta
  using (fk_pessoa_id_pessoa in (select private.pessoas_geridas()))
  with check (fk_pessoa_id_pessoa in (select private.pessoas_geridas()));

-- ---------- auxilio (mesmas regras de antes: só Pendente, competição visível)
alter policy auxilio_select on public.auxilio
  using (fk_pessoa_id_pessoa in (select private.pessoas_geridas()) or (select private.is_admin()));
alter policy auxilio_insert on public.auxilio
  with check (
    fk_pessoa_id_pessoa in (select private.pessoas_geridas())
    and (
      auxilio.fk_competicao_id_competicao is null
      or exists (select 1 from public.competicao c
                 where c.id_competicao = auxilio.fk_competicao_id_competicao)
    )
  );
alter policy auxilio_update on public.auxilio
  using (
    (fk_pessoa_id_pessoa in (select private.pessoas_geridas()) and status_auxilio = 'Pendente')
    or (select private.is_admin())
  )
  with check (
    (
      fk_pessoa_id_pessoa in (select private.pessoas_geridas())
      and (
        auxilio.fk_competicao_id_competicao is null
        or exists (select 1 from public.competicao c
                   where c.id_competicao = auxilio.fk_competicao_id_competicao)
      )
    )
    or (select private.is_admin())
  );

-- ---------- endereco (só o ramo da pessoa muda; equipe e entidade iguais)
alter policy endereco_select on public.endereco
  using (
    fk_pessoa_id_pessoa in (select private.pessoas_geridas())
    or private.eh_membro_equipe(fk_equipe_id_equipe)
    or private.eh_dono_entidade(fk_entidade_desportiva_id_entidade_desportiva)
    or (select private.is_admin())
  );
alter policy endereco_insert on public.endereco
  with check (
    fk_pessoa_id_pessoa in (select private.pessoas_geridas())
    or private.eh_lider_equipe(fk_equipe_id_equipe)
    or private.eh_dono_entidade(fk_entidade_desportiva_id_entidade_desportiva)
  );
alter policy endereco_update on public.endereco
  using (
    fk_pessoa_id_pessoa in (select private.pessoas_geridas())
    or private.eh_lider_equipe(fk_equipe_id_equipe)
    or private.eh_dono_entidade(fk_entidade_desportiva_id_entidade_desportiva)
  )
  with check (
    fk_pessoa_id_pessoa in (select private.pessoas_geridas())
    or private.eh_lider_equipe(fk_equipe_id_equipe)
    or private.eh_dono_entidade(fk_entidade_desportiva_id_entidade_desportiva)
  );
alter policy endereco_delete on public.endereco
  using (
    fk_pessoa_id_pessoa in (select private.pessoas_geridas())
    or private.eh_lider_equipe(fk_equipe_id_equipe)
    or private.eh_dono_entidade(fk_entidade_desportiva_id_entidade_desportiva)
  );

-- ---------- Storage: os arquivos do dependente ficam na pasta da pessoa dele
-- (<id_pessoa>/...), como a CHECK atleta_documentos_na_pasta_do_dono já exige
alter policy documentos_select on storage.objects
  using (
    bucket_id = 'documentos'
    and (
      (storage.foldername(name))[1] in (select g::text from private.pessoas_geridas() g)
      or (select private.is_admin())
    )
  );
alter policy documentos_insert on storage.objects
  with check (
    bucket_id = 'documentos'
    and (storage.foldername(name))[1] in (select g::text from private.pessoas_geridas() g)
  );
alter policy documentos_delete on storage.objects
  using (
    bucket_id = 'documentos'
    and (storage.foldername(name))[1] in (select g::text from private.pessoas_geridas() g)
  );

-- ==================================================================
-- 9. Permissões (o GRANT diz o comando; a política diz as linhas)
-- ==================================================================
revoke all on table public.usuario from anon, authenticated, service_role;
grant select on table public.usuario to authenticated;
grant select, insert, update, delete on table public.usuario to service_role;

revoke insert, update, delete on table public.dependente from authenticated;
grant update (boletim_ano_letivo_atual, termo_consentimento, vinculo, fk_responsavel_id_usuario)
  on table public.dependente to authenticated;

-- a política pessoa_delete limita aos dependentes
grant delete on table public.pessoa to authenticated;
