-- hook le admins
--
-- Este arquivo roda numa transação só: se algo falhar, nada é aplicado.
-- Não use BEGIN/COMMIT. Depois de aplicada (npm run migrate), NÃO edite
-- esta migration: crie outra.

-- O hook de token (custom_access_token_hook) roda como supabase_auth_admin e
-- lê public.admins para pôr o app_role. No banco publicado esse grant tinha
-- sumido, e todo login falhava com "Error running hook URI". Aqui ele volta,
-- junto com a execução da função (idempotentes).

grant select on table public.admins to supabase_auth_admin;
grant execute on function public.custom_access_token_hook(jsonb) to supabase_auth_admin;
