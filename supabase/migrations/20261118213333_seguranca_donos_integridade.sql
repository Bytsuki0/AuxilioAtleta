-- seguranca donos integridade
--
-- Este arquivo roda numa transação só: se algo falhar, nada é aplicado.
-- Não use BEGIN/COMMIT. Depois de aplicada (npm run migrate), NÃO edite
-- esta migration: crie outra.

alter table public.dados_bancarios add column if not exists fk_pessoa_id_pessoa uuid;

update public.dados_bancarios d
   set fk_pessoa_id_pessoa = a.fk_pessoa_id_pessoa
  from public.auxilio a
 where a.fk_dados_bancarios_id_dadobancario = d.id_dadobancario
   and d.fk_pessoa_id_pessoa is null;
alter table public.dados_bancarios alter column fk_pessoa_id_pessoa set not null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'fk_dados_bancarios_pessoa'
      and conrelid = 'public.dados_bancarios'::regclass
  ) then
    alter table public.dados_bancarios
      add constraint fk_dados_bancarios_pessoa
      foreign key (fk_pessoa_id_pessoa) references public.pessoa (id_pessoa) on delete cascade;
  end if;
end $$;

alter table public.auxilio alter column fk_pessoa_id_pessoa set not null;


alter table public.dados_bancarios
  add constraint dados_bancarios_id_pessoa_key unique (id_dadobancario, fk_pessoa_id_pessoa);
alter table public.auxilio drop constraint fk_auxilio_dados_bancarios;
alter table public.auxilio
  add constraint fk_auxilio_dados_bancarios
  foreign key (fk_dados_bancarios_id_dadobancario, fk_pessoa_id_pessoa)
  references public.dados_bancarios (id_dadobancario, fk_pessoa_id_pessoa);


alter table public.prestacao_contas add column if not exists fk_auxilio_id_auxilio bigint;

update public.prestacao_contas p
   set fk_auxilio_id_auxilio = c.fk_auxilio_id_auxilio
  from public.comprovante c
 where c.fk_prestacao_de_contas_id_prestdecontas = p.id_prestacao_conta
   and p.fk_auxilio_id_auxilio is null;
alter table public.prestacao_contas alter column fk_auxilio_id_auxilio set not null;

alter table public.prestacao_contas
  add constraint fk_prestacao_auxilio
    foreign key (fk_auxilio_id_auxilio) references public.auxilio (id_auxilio),
  add constraint prestacao_contas_auxilio_key unique (fk_auxilio_id_auxilio),
  add constraint prestacao_contas_id_auxilio_key unique (id_prestacao_conta, fk_auxilio_id_auxilio);

alter table public.comprovante drop constraint fk_comprovante_prestacao;
alter table public.comprovante
  add constraint fk_comprovante_prestacao
  foreign key (fk_prestacao_de_contas_id_prestdecontas, fk_auxilio_id_auxilio)
  references public.prestacao_contas (id_prestacao_conta, fk_auxilio_id_auxilio);

alter table public.endereco
  add constraint endereco_um_dono check (
    num_nonnulls(fk_pessoa_id_pessoa, fk_entidade_desportiva_id_entidade_desportiva, fk_equipe_id_equipe) = 1
  );
alter table public.competicao
  add constraint competicao_um_dono check (
    num_nonnulls(fk_atleta_id_atleta, fk_equipe_id_equipe) = 1
  );

alter table public.equipe
  add column if not exists criado_por uuid default auth.uid()
  references public.pessoa (id_pessoa) on delete set null;



