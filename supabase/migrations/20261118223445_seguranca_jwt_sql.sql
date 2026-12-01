-- seguranca jwt sql
--
-- Este arquivo roda numa transação só: se algo falhar, nada é aplicado.
-- Não use BEGIN/COMMIT. Depois de aplicada (npm run migrate), NÃO edite
-- esta migration: crie outra.



do $$
declare
  t text;
begin
  foreach t in array array[
    'atleta', 'auxilio', 'competicao', 'comprovante', 'dados_bancarios', 'dependente',
    'endereco', 'entidade_desportiva', 'equipe', 'equipe_pessoa', 'pessoa',
    'prestacao_contas', 'telefones'
  ] loop
    execute format(
      'create policy %I on public.%I as restrictive for all to authenticated
         using ((select (auth.jwt() ->> ''is_anonymous'')::boolean) is not true)
         with check ((select (auth.jwt() ->> ''is_anonymous'')::boolean) is not true)',
      t || '_bloqueia_anonimo', t
    );
  end loop;
end $$;

create or replace function public.custom_access_token_hook(event jsonb)
 returns jsonb
 language plpgsql
 stable
 set search_path = ''
as $$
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
$$;

grant execute on function public.custom_access_token_hook(jsonb) to supabase_auth_admin;
revoke execute on function public.custom_access_token_hook(jsonb) from public, anon, authenticated, service_role;
grant select on table public.admins to supabase_auth_admin;
create policy admins_leitura_hook on public.admins
  for select to supabase_auth_admin
  using (true);

