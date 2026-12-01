-- seguranca dominio admin
--
-- Este arquivo roda numa transação só: se algo falhar, nada é aplicado.
-- Não use BEGIN/COMMIT. Depois de aplicada (npm run migrate), NÃO edite
-- esta migration: crie outra.


create policy escolaridade_select on public.escolaridade
  for select to anon, authenticated
  using (true);
create policy escolaridade_insert on public.escolaridade
  for insert to authenticated
  with check ((select private.is_admin()));
create policy escolaridade_update on public.escolaridade
  for update to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));
create policy escolaridade_delete on public.escolaridade
  for delete to authenticated
  using ((select private.is_admin()));

create policy nacionalidade_select on public.nacionalidade
  for select to anon, authenticated
  using (true);
create policy nacionalidade_insert on public.nacionalidade
  for insert to authenticated
  with check ((select private.is_admin()));
create policy nacionalidade_update on public.nacionalidade
  for update to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));
create policy nacionalidade_delete on public.nacionalidade
  for delete to authenticated
  using ((select private.is_admin()));

  


