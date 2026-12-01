-- seguranca grants e privilegios padrao
--
-- Este arquivo roda numa transação só: se algo falhar, nada é aplicado.
-- Não use BEGIN/COMMIT. Depois de aplicada (npm run migrate), NÃO edite
-- esta migration: crie outra.

create policy pessoa_select on public.pessoa
  for select to authenticated
  using (id_pessoa = (select auth.uid()) or (select private.is_admin()));

create policy pessoa_insert on public.pessoa
  for insert to authenticated
  with check (
    id_pessoa = (select auth.uid())
    and lower(email) = lower((select auth.jwt() ->> 'email'))
  );

create policy pessoa_update on public.pessoa
  for update to authenticated
  using (id_pessoa = (select auth.uid()))
  with check (id_pessoa = (select auth.uid()));

create policy telefones_select on public.telefones
  for select to authenticated
  using (fk_pessoa_id_pessoa = (select auth.uid()) or (select private.is_admin()));
create policy telefones_insert on public.telefones
  for insert to authenticated
  with check (fk_pessoa_id_pessoa = (select auth.uid()));
create policy telefones_update on public.telefones
  for update to authenticated
  using (fk_pessoa_id_pessoa = (select auth.uid()))
  with check (fk_pessoa_id_pessoa = (select auth.uid()));
create policy telefones_delete on public.telefones
  for delete to authenticated
  using (fk_pessoa_id_pessoa = (select auth.uid()));

  create policy dependente_select on public.dependente
  for select to authenticated
  using (fk_pessoa_id_pessoa = (select auth.uid()) or (select private.is_admin()));
create policy dependente_insert on public.dependente
  for insert to authenticated
  with check (fk_pessoa_id_pessoa = (select auth.uid()));
create policy dependente_update on public.dependente
  for update to authenticated
  using (fk_pessoa_id_pessoa = (select auth.uid()))
  with check (fk_pessoa_id_pessoa = (select auth.uid()));
create policy dependente_delete on public.dependente
  for delete to authenticated
  using (fk_pessoa_id_pessoa = (select auth.uid()));

create policy dados_bancarios_select on public.dados_bancarios
  for select to authenticated
  using (fk_pessoa_id_pessoa = (select auth.uid()) or (select private.is_admin()));
create policy dados_bancarios_insert on public.dados_bancarios
  for insert to authenticated
  with check (fk_pessoa_id_pessoa = (select auth.uid()));
create policy dados_bancarios_update on public.dados_bancarios
  for update to authenticated
  using (fk_pessoa_id_pessoa = (select auth.uid()))
  with check (fk_pessoa_id_pessoa = (select auth.uid()));
create policy dados_bancarios_delete on public.dados_bancarios
  for delete to authenticated
  using (fk_pessoa_id_pessoa = (select auth.uid()));

create policy atleta_select on public.atleta
  for select to authenticated
  using (fk_pessoa_id_pessoa = (select auth.uid()) or (select private.is_admin()));
create policy atleta_insert on public.atleta
  for insert to authenticated
  with check (fk_pessoa_id_pessoa = (select auth.uid()));
create policy atleta_update on public.atleta
  for update to authenticated
  using (fk_pessoa_id_pessoa = (select auth.uid()))
  with check (fk_pessoa_id_pessoa = (select auth.uid()));

create policy auxilio_select on public.auxilio
  for select to authenticated
  using (fk_pessoa_id_pessoa = (select auth.uid()) or (select private.is_admin()));

create policy auxilio_insert on public.auxilio
  for insert to authenticated
  with check (
    fk_pessoa_id_pessoa = (select auth.uid())
    and (
      auxilio.fk_competicao_id_competicao is null
      or exists (select 1 from public.competicao c
                 where c.id_competicao = auxilio.fk_competicao_id_competicao)
    )
  );

create policy auxilio_update on public.auxilio
  for update to authenticated
  using (
    (fk_pessoa_id_pessoa = (select auth.uid()) and status_auxilio = 'Pendente')
    or (select private.is_admin())
  )
  with check (
    (
      fk_pessoa_id_pessoa = (select auth.uid())
      and (
        auxilio.fk_competicao_id_competicao is null
        or exists (select 1 from public.competicao c
                   where c.id_competicao = auxilio.fk_competicao_id_competicao)
      )
    )
    or (select private.is_admin())
  );

  




