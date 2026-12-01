-- seguranca indice politica
--
-- Este arquivo roda numa transação só: se algo falhar, nada é aplicado.
-- Não use BEGIN/COMMIT. Depois de aplicada (npm run migrate), NÃO edite
-- esta migration: crie outra.


create index if not exists atleta_fk_pessoa_idx on public.atleta (fk_pessoa_id_pessoa);
create index if not exists auxilio_fk_pessoa_idx on public.auxilio (fk_pessoa_id_pessoa);
create index if not exists auxilio_fk_dados_bancarios_idx on public.auxilio (fk_dados_bancarios_id_dadobancario);
create index if not exists auxilio_fk_competicao_idx on public.auxilio (fk_competicao_id_competicao);
create index if not exists competicao_fk_atleta_idx on public.competicao (fk_atleta_id_atleta);
create index if not exists competicao_fk_equipe_idx on public.competicao (fk_equipe_id_equipe);
create index if not exists comprovante_fk_auxilio_idx on public.comprovante (fk_auxilio_id_auxilio);
create index if not exists comprovante_fk_prestacao_idx on public.comprovante (fk_prestacao_de_contas_id_prestdecontas);
create index if not exists dados_bancarios_fk_pessoa_idx on public.dados_bancarios (fk_pessoa_id_pessoa);
create index if not exists dependente_fk_pessoa_idx on public.dependente (fk_pessoa_id_pessoa);
create index if not exists endereco_fk_pessoa_idx on public.endereco (fk_pessoa_id_pessoa);
create index if not exists endereco_fk_entidade_idx on public.endereco (fk_entidade_desportiva_id_entidade_desportiva);
create index if not exists endereco_fk_equipe_idx on public.endereco (fk_equipe_id_equipe);
create index if not exists entidade_desportiva_fk_atleta_idx on public.entidade_desportiva (fk_atleta_id_atleta);
create index if not exists equipe_criado_por_idx on public.equipe (criado_por);
create index if not exists equipe_pessoa_fk_pessoa_idx on public.equipe_pessoa (fk_pessoa_id_pessoa);
create index if not exists pessoa_fk_escolaridade_idx on public.pessoa (fk_escolaridade_id_escolaridade);
create index if not exists pessoa_fk_nacionalidade_idx on public.pessoa (fk_nacionalidade_id_nacionalidade);
create index if not exists telefones_fk_pessoa_idx on public.telefones (fk_pessoa_id_pessoa);



alter table public.equipe_pessoa
  add constraint equipe_pessoa_equipe_pessoa_key unique (fk_equipe_id_equipe, fk_pessoa_id_pessoa);

select conrelid::regclass as tabela, a.attname as coluna_fk
from pg_constraint c
join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any(c.conkey)
where c.contype = 'f'
  and c.connamespace = 'public'::regnamespace
  and not exists (
    select 1 from pg_index i
    where i.indrelid = c.conrelid and a.attnum = any(i.indkey)
  )
order by 1, 2;



