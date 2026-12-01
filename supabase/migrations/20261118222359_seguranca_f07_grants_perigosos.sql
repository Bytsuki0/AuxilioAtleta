-- seguranca f07 grants perigosos
--
-- Este arquivo roda numa transação só: se algo falhar, nada é aplicado.
-- Não use BEGIN/COMMIT. Depois de aplicada (npm run migrate), NÃO edite
-- esta migration: crie outra.

revoke all on table
  public.admins, public.atleta, public.auxilio, public.competicao, public.comprovante,
  public.dados_bancarios, public.dependente, public.endereco, public.entidade_desportiva,
  public.equipe, public.equipe_pessoa, public.escolaridade, public.nacionalidade,
  public.pessoa, public.prestacao_contas, public.telefones
from anon, authenticated;


revoke all on table
  public.admins, public.atleta, public.auxilio, public.competicao, public.comprovante,
  public.dados_bancarios, public.dependente, public.endereco, public.entidade_desportiva,
  public.equipe, public.equipe_pessoa, public.escolaridade, public.nacionalidade,
  public.pessoa, public.prestacao_contas, public.telefones
from service_role;
grant select, insert, update, delete on table
  public.admins, public.atleta, public.auxilio, public.competicao, public.comprovante,
  public.dados_bancarios, public.dependente, public.endereco, public.entidade_desportiva,
  public.equipe, public.equipe_pessoa, public.escolaridade, public.nacionalidade,
  public.pessoa, public.prestacao_contas, public.telefones
to service_role;



grant select, insert, update, delete on table
  public.telefones, public.dependente, public.dados_bancarios, public.endereco,
  public.comprovante, public.competicao, public.entidade_desportiva
to authenticated;
grant select, insert, update on table
  public.atleta, public.auxilio, public.prestacao_contas
to authenticated;
grant select, insert on table public.pessoa, public.equipe to authenticated;  -- UPDATE por coluna: ver F12
grant update (nome_equipe, razao_social, telefone, email, termo_compromisso) on table public.equipe to authenticated;
grant select, insert, delete on table public.equipe_pessoa to authenticated;
grant update (lider) on table public.equipe_pessoa to authenticated;


grant select on table public.escolaridade, public.nacionalidade to anon, authenticated;
grant insert, update, delete on table public.escolaridade, public.nacionalidade to authenticated;
