-- seguranca lgpd
--
-- Este arquivo roda numa transação só: se algo falhar, nada é aplicado.
-- Não use BEGIN/COMMIT. Depois de aplicada (npm run migrate), NÃO edite
-- esta migration: crie outra.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documentos', 'documentos', false, 10485760,
        array['application/pdf', 'image/jpeg', 'image/png'])
on conflict (id) do nothing;

create policy documentos_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'documentos'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or (select private.is_admin())
    )
  );
create policy documentos_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'documentos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
create policy documentos_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'documentos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

alter table public.atleta
  add constraint atleta_documentos_na_pasta_do_dono check (
        (hist_criminal                 is null or hist_criminal                 like fk_pessoa_id_pessoa::text || '/%')
    and (comprovante_residencial_novo  is null or comprovante_residencial_novo  like fk_pessoa_id_pessoa::text || '/%')
    and (comprovante_residencial_velho is null or comprovante_residencial_velho like fk_pessoa_id_pessoa::text || '/%')
    and (termo_imagem                  is null or termo_imagem                  like fk_pessoa_id_pessoa::text || '/%')
    and (termo_compromisso             is null or termo_compromisso             like fk_pessoa_id_pessoa::text || '/%')
    and (documento_digitalizado        is null or documento_digitalizado        like fk_pessoa_id_pessoa::text || '/%')
  );

create table if not exists private.auditoria (
  id          bigint generated always as identity primary key,
  ocorrido_em timestamptz not null default now(),
  usuario     uuid,
  papel       text,
  tabela      text not null,
  operacao    text not null,
  antes       jsonb,
  depois      jsonb
);
revoke all on table private.auditoria from public, anon, authenticated;

create or replace function private.registra_auditoria()
 returns trigger language plpgsql security definer set search_path = ''
as $$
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
$$;
revoke execute on function private.registra_auditoria() from public, anon, authenticated, service_role;

create trigger auditoria_pessoa
  after insert or update or delete on public.pessoa
  for each row execute function private.registra_auditoria();
create trigger auditoria_dados_bancarios
  after insert or update or delete on public.dados_bancarios
  for each row execute function private.registra_auditoria();
create trigger auditoria_auxilio
  after insert or update or delete on public.auxilio
  for each row execute function private.registra_auditoria();
create trigger auditoria_atleta
  after insert or update or delete on public.atleta
  for each row execute function private.registra_auditoria();


