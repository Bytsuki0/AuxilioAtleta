-- trigger status
--
-- Este arquivo roda numa transação só: se algo falhar, nada é aplicado.
-- Não use BEGIN/COMMIT. Depois de aplicada (npm run migrate), NÃO edite
-- esta migration: crie outra.

alter table public.auxilio alter column status_auxilio set default 'Pendente';
alter table public.comprovante alter column status_comprovante set default 'Pendente';
alter table public.prestacao_contas alter column status_prestacao_contas set default 'Pendente';

update public.auxilio set status_auxilio = 'Pendente' where status_auxilio is null;
update public.comprovante set status_comprovante = 'Pendente' where status_comprovante is null;
update public.prestacao_contas set status_prestacao_contas = 'Pendente' where status_prestacao_contas is null;

alter table public.auxilio alter column status_auxilio set not null;
alter table public.comprovante alter column status_comprovante set not null;
alter table public.prestacao_contas alter column status_prestacao_contas set not null;


create or replace function private.forca_status_pendente()
 returns trigger
 language plpgsql
 set search_path = ''
as $$
begin
  -- backend com secret key (service_role), migrations/painel (postgres) e admins podem mudar status
  if current_user in ('postgres', 'service_role') or (select private.is_admin()) then
    return new;
  end if;

  if tg_op = 'INSERT' then
    case tg_table_name
      when 'auxilio' then new.status_auxilio := 'Pendente';
      when 'comprovante' then new.status_comprovante := 'Pendente';
      when 'prestacao_contas' then new.status_prestacao_contas := 'Pendente';
      else null;
    end case;
  else  -- UPDATE: quem não é admin não muda o status
    case tg_table_name
      when 'auxilio' then new.status_auxilio := old.status_auxilio;
      when 'comprovante' then new.status_comprovante := old.status_comprovante;
      when 'prestacao_contas' then new.status_prestacao_contas := old.status_prestacao_contas;
      else null;
    end case;
  end if;
  return new;
end;
$$;

revoke execute on function private.forca_status_pendente() from public, anon, authenticated, service_role;


create trigger auxilio_forca_status_pendente
  before insert or update on public.auxilio
  for each row execute function private.forca_status_pendente();
create trigger comprovante_forca_status_pendente
  before insert or update on public.comprovante
  for each row execute function private.forca_status_pendente();
create trigger prestacao_contas_forca_status_pendente
  before insert or update on public.prestacao_contas
  for each row execute function private.forca_status_pendente();


