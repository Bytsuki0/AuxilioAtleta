-- atleta unico por pessoa
--
-- Este arquivo roda numa transação só: se algo falhar, nada é aplicado.
-- Não use BEGIN/COMMIT. Depois de aplicada (npm run migrate), NÃO edite
-- esta migration: crie outra.


-- Cada pessoa tem no máximo um cadastro de atleta (os documentos e os
-- dados do atleta ficam nele). Se já houver duplicados, esta migration
-- falha e nada é aplicado: junte os registros antes de rodar de novo.
alter table public.atleta
  add constraint atleta_fk_pessoa_unico unique (fk_pessoa_id_pessoa);

-- O índice da constraint já cobre as buscas por pessoa.
drop index if exists public.atleta_fk_pessoa_idx;
