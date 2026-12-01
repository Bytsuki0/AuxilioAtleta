-- seguranca funcoes helper
--
-- Este arquivo roda numa transação só: se algo falhar, nada é aplicado.
-- Não use BEGIN/COMMIT. Depois de aplicada (npm run migrate), NÃO edite
-- esta migration: crie outra.

create or replace function private.eh_dono_atleta(p_id_atleta bigint)
 returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.atleta
    where id_atleta = p_id_atleta
      and fk_pessoa_id_pessoa = (select auth.uid())
  );
$$;

create or replace function private.eh_dono_auxilio(p_id_auxilio bigint)
 returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.auxilio
    where id_auxilio = p_id_auxilio
      and fk_pessoa_id_pessoa = (select auth.uid())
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
      and a.fk_pessoa_id_pessoa = (select auth.uid())
  );
$$;

create or replace function private.eh_membro_equipe(p_id_equipe bigint)
 returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.equipe_pessoa
    where fk_equipe_id_equipe = p_id_equipe
      and fk_pessoa_id_pessoa = (select auth.uid())
  );
$$;

create or replace function private.eh_lider_equipe(p_id_equipe bigint)
 returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.equipe_pessoa
    where fk_equipe_id_equipe = p_id_equipe
      and fk_pessoa_id_pessoa = (select auth.uid())
      and lider is true
  );
$$;

revoke execute on function
  private.eh_dono_atleta(bigint), private.eh_dono_auxilio(bigint), private.eh_dono_entidade(bigint),
  private.eh_membro_equipe(bigint), private.eh_lider_equipe(bigint)
from public, anon;
grant execute on function
  private.eh_dono_atleta(bigint), private.eh_dono_auxilio(bigint), private.eh_dono_entidade(bigint),
  private.eh_membro_equipe(bigint), private.eh_lider_equipe(bigint)
to authenticated;

create or replace function private.equipe_adiciona_lider()
 returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.criado_por is not null then
    insert into public.equipe_pessoa (lider, fk_pessoa_id_pessoa, fk_equipe_id_equipe)
    values (true, new.criado_por, new.id_equipe);
  end if;
  return null;
end;
$$;
revoke execute on function private.equipe_adiciona_lider() from public, anon, authenticated, service_role;

create trigger equipe_adiciona_lider
  after insert on public.equipe
  for each row execute function private.equipe_adiciona_lider();


create policy comprovante_select on public.comprovante
  for select to authenticated
  using (private.eh_dono_auxilio(fk_auxilio_id_auxilio) or (select private.is_admin()));
create policy comprovante_insert on public.comprovante
  for insert to authenticated
  with check (private.eh_dono_auxilio(fk_auxilio_id_auxilio));
create policy comprovante_update on public.comprovante
  for update to authenticated
  using (
    (private.eh_dono_auxilio(fk_auxilio_id_auxilio) and status_comprovante = 'Pendente')
    or (select private.is_admin())
  )
  with check (private.eh_dono_auxilio(fk_auxilio_id_auxilio) or (select private.is_admin()));
create policy comprovante_delete on public.comprovante
  for delete to authenticated
  using (private.eh_dono_auxilio(fk_auxilio_id_auxilio) and status_comprovante = 'Pendente');


create policy prestacao_contas_select on public.prestacao_contas
  for select to authenticated
  using (private.eh_dono_auxilio(fk_auxilio_id_auxilio) or (select private.is_admin()));
create policy prestacao_contas_insert on public.prestacao_contas
  for insert to authenticated
  with check (private.eh_dono_auxilio(fk_auxilio_id_auxilio));
create policy prestacao_contas_update on public.prestacao_contas
  for update to authenticated
  using (
    (private.eh_dono_auxilio(fk_auxilio_id_auxilio) and status_prestacao_contas = 'Pendente')
    or (select private.is_admin())
  )
  with check (private.eh_dono_auxilio(fk_auxilio_id_auxilio) or (select private.is_admin()));

create policy competicao_select on public.competicao
  for select to authenticated
  using (
    private.eh_dono_atleta(fk_atleta_id_atleta)
    or private.eh_membro_equipe(fk_equipe_id_equipe)
    or (select private.is_admin())
  );
create policy competicao_insert on public.competicao
  for insert to authenticated
  with check (private.eh_dono_atleta(fk_atleta_id_atleta) or private.eh_lider_equipe(fk_equipe_id_equipe));
create policy competicao_update on public.competicao
  for update to authenticated
  using (private.eh_dono_atleta(fk_atleta_id_atleta) or private.eh_lider_equipe(fk_equipe_id_equipe))
  with check (private.eh_dono_atleta(fk_atleta_id_atleta) or private.eh_lider_equipe(fk_equipe_id_equipe));
create policy competicao_delete on public.competicao
  for delete to authenticated
  using (private.eh_dono_atleta(fk_atleta_id_atleta) or private.eh_lider_equipe(fk_equipe_id_equipe));


create policy entidade_desportiva_select on public.entidade_desportiva
  for select to authenticated
  using (private.eh_dono_atleta(fk_atleta_id_atleta) or (select private.is_admin()));
create policy entidade_desportiva_insert on public.entidade_desportiva
  for insert to authenticated
  with check (private.eh_dono_atleta(fk_atleta_id_atleta));
create policy entidade_desportiva_update on public.entidade_desportiva
  for update to authenticated
  using (private.eh_dono_atleta(fk_atleta_id_atleta))
  with check (private.eh_dono_atleta(fk_atleta_id_atleta));
create policy entidade_desportiva_delete on public.entidade_desportiva
  for delete to authenticated
  using (private.eh_dono_atleta(fk_atleta_id_atleta));

create policy equipe_select on public.equipe
  for select to authenticated
  using (
    criado_por = (select auth.uid())
    or private.eh_membro_equipe(id_equipe)
    or (select private.is_admin())
  );
create policy equipe_insert on public.equipe
  for insert to authenticated
  with check (criado_por = (select auth.uid()));
create policy equipe_update on public.equipe
  for update to authenticated
  using (private.eh_lider_equipe(id_equipe))
  with check (private.eh_lider_equipe(id_equipe));


create policy equipe_pessoa_select on public.equipe_pessoa
  for select to authenticated
  using (
    fk_pessoa_id_pessoa = (select auth.uid())
    or private.eh_membro_equipe(fk_equipe_id_equipe)
    or (select private.is_admin())
  );
create policy equipe_pessoa_insert on public.equipe_pessoa
  for insert to authenticated
  with check (private.eh_lider_equipe(fk_equipe_id_equipe));
create policy equipe_pessoa_update on public.equipe_pessoa
  for update to authenticated
  using (private.eh_lider_equipe(fk_equipe_id_equipe))
  with check (private.eh_lider_equipe(fk_equipe_id_equipe));
create policy equipe_pessoa_delete on public.equipe_pessoa
  for delete to authenticated
  using (private.eh_lider_equipe(fk_equipe_id_equipe) or fk_pessoa_id_pessoa = (select auth.uid()));


create policy endereco_select on public.endereco
  for select to authenticated
  using (
    fk_pessoa_id_pessoa = (select auth.uid())
    or private.eh_membro_equipe(fk_equipe_id_equipe)
    or private.eh_dono_entidade(fk_entidade_desportiva_id_entidade_desportiva)
    or (select private.is_admin())
  );
create policy endereco_insert on public.endereco
  for insert to authenticated
  with check (
    fk_pessoa_id_pessoa = (select auth.uid())
    or private.eh_lider_equipe(fk_equipe_id_equipe)
    or private.eh_dono_entidade(fk_entidade_desportiva_id_entidade_desportiva)
  );
create policy endereco_update on public.endereco
  for update to authenticated
  using (
    fk_pessoa_id_pessoa = (select auth.uid())
    or private.eh_lider_equipe(fk_equipe_id_equipe)
    or private.eh_dono_entidade(fk_entidade_desportiva_id_entidade_desportiva)
  )
  with check (
    fk_pessoa_id_pessoa = (select auth.uid())
    or private.eh_lider_equipe(fk_equipe_id_equipe)
    or private.eh_dono_entidade(fk_entidade_desportiva_id_entidade_desportiva)
  );
create policy endereco_delete on public.endereco
  for delete to authenticated
  using (
    fk_pessoa_id_pessoa = (select auth.uid())
    or private.eh_lider_equipe(fk_equipe_id_equipe)
    or private.eh_dono_entidade(fk_entidade_desportiva_id_entidade_desportiva)
  );




