-- seguranca adm mfa
--
-- Este arquivo roda numa transação só: se algo falhar, nada é aplicado.
-- Não use BEGIN/COMMIT. Depois de aplicada (npm run migrate), NÃO edite
-- esta migration: crie outra.

create or replace function private.is_admin()
 returns boolean
 language sql
 stable security definer
 set search_path = ''
as $$
  select exists (
           select 1 from public.admins where user_id = (select auth.uid())
         )
     and coalesce((select auth.jwt() ->> 'aal'), 'aal1') = 'aal2';
$$;

revoke execute on function private.is_admin() from public, anon, service_role;
grant execute on function private.is_admin() to authenticated;


insert into public.admins (user_id)
select id from auth.users where email = 'servidor@prefeitura.gov.br';

delete from public.admins
where user_id = (select id from auth.users where email = 'servidor@prefeitura.gov.br');



