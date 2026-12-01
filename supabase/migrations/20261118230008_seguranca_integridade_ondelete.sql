-- seguranca integridade ondelete
--
-- Este arquivo roda numa transação só: se algo falhar, nada é aplicado.
-- Não use BEGIN/COMMIT. Depois de aplicada (npm run migrate), NÃO edite
-- esta migration: crie outra.


alter table public.pessoa
  add constraint pessoa_cpf_formato check (cpf ~ '^[0-9]{11}$'),
  add constraint pessoa_email_formato check (email ~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$');
alter table public.dados_bancarios
  add constraint dados_bancarios_cpf_formato check (cpf ~ '^[0-9]{11}$');
alter table public.endereco
  add constraint endereco_cep_formato check (cep ~ '^[0-9]{8}$'),
  add constraint endereco_uf_formato check (estado_uf ~ '^[A-Z]{2}$');
alter table public.entidade_desportiva
  add constraint entidade_desportiva_cnpj_formato check (cnpj ~ '^[0-9]{14}$');
alter table public.comprovante
  add constraint comprovante_cnpj_formato check (cnpj_emissor ~ '^[0-9]{14}$');

alter table public.auxilio
  add constraint auxilio_valores_nao_negativos check (
    valor_auxilio >= 0 and valor_transporte >= 0 and valor_hospedagem >= 0
    and valor_alimentacao >= 0 and valor_taxa_inscricao >= 0
    and quant_diaria >= 0 and km_distancia >= 0
  );
alter table public.comprovante
  add constraint comprovante_valor_nao_negativo check (valor >= 0);
alter table public.prestacao_contas
  add constraint prestacao_contas_valor_nao_negativo check (valor_total_gasto >= 0);

alter table public.auxilio
  add constraint auxilio_status_valido
  check (status_auxilio in ('Pendente', 'Em análise', 'Aprovado', 'Reprovado'));
alter table public.comprovante
  add constraint comprovante_status_valido
  check (status_comprovante in ('Pendente', 'Aprovado', 'Reprovado'));
alter table public.prestacao_contas
  add constraint prestacao_contas_status_valido
  check (status_prestacao_contas in ('Pendente', 'Aprovado', 'Reprovado'));

alter table public.telefones
  drop constraint fk_telefones_pessoa,
  add constraint fk_telefones_pessoa
    foreign key (fk_pessoa_id_pessoa) references public.pessoa (id_pessoa) on delete cascade;
alter table public.dependente
  drop constraint fk_dependente_pessoa,
  add constraint fk_dependente_pessoa
    foreign key (fk_pessoa_id_pessoa) references public.pessoa (id_pessoa) on delete cascade;
alter table public.endereco
  drop constraint fk_endereco_pessoa,
  add constraint fk_endereco_pessoa
    foreign key (fk_pessoa_id_pessoa) references public.pessoa (id_pessoa) on delete cascade;
alter table public.equipe_pessoa
  drop constraint fk_equipe_pessoa_pessoa,
  add constraint fk_equipe_pessoa_pessoa
    foreign key (fk_pessoa_id_pessoa) references public.pessoa (id_pessoa) on delete cascade;



