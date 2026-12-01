-- remover nome dados bancarios
--
-- Este arquivo roda numa transação só: se algo falhar, nada é aplicado.
-- Não use BEGIN/COMMIT. Depois de aplicada (npm run migrate), NÃO edite
-- esta migration: crie outra.


-- A conta já tem nome_titular; "nome" (apelido da conta) não é usado.
alter table public.dados_bancarios drop column nome;
