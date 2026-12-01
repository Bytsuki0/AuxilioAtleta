-- seguranca campos nao editaveis
--
-- Este arquivo roda numa transação só: se algo falhar, nada é aplicado.
-- Não use BEGIN/COMMIT. Depois de aplicada (npm run migrate), NÃO edite
-- esta migration: crie outra.


revoke update on table public.pessoa from authenticated;
grant update (
  nome, raca, data_nascimento, tempo_residencia, vinculo_empregaticio, rg,
  orgao_expedidor, genero, estado_civil, filiacao_pai, filiacao_mae,
  fk_escolaridade_id_escolaridade, fk_nacionalidade_id_nacionalidade
) on table public.pessoa to authenticated;


create or replace function private.sincroniza_email_pessoa()
 returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  update public.pessoa set email = new.email where id_pessoa = new.id;
  return null;
end;
$$;
revoke execute on function private.sincroniza_email_pessoa() from public, anon, authenticated, service_role;

create trigger sincroniza_email_pessoa
  after update of email on auth.users
  for each row
  when (old.email is distinct from new.email)
  execute function private.sincroniza_email_pessoa();



