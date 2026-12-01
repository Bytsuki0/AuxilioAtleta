-- pedido de auxilio
--
-- Este arquivo roda numa transação só: se algo falhar, nada é aplicado.
-- Não use BEGIN/COMMIT. Depois de aplicada (npm run migrate), NÃO edite
-- esta migration: crie outra.
--
-- Fase 5 do plano do MVP: o que o pedido (telas A01-A09 e D03-D10) precisa
-- guardar e ainda não tinha lugar.
--   1. currículo do pedido: as competições dos últimos 12 meses ficam ligadas ao pedido (Q10)
--   2. cidade/UF da competição e nome do evento com até 150 caracteres
--   3. modalidade principal do atleta (A01)
--   4. aceite dos compromissos (A07/D08) e da declaração (A08/D09)
--   5. documento ligado à competição (comprovante de cada item do currículo)


-- =================================================================== 1. currículo do pedido

-- Competição sem pedido é a do próprio atleta (a pedida fica em auxilio.fk_competicao).
-- Com pedido, é um item do currículo daquele pedido e sai junto com ele.
alter table public.competicao
  add column fk_auxilio_id_auxilio bigint,
  add constraint fk_competicao_auxilio foreign key (fk_auxilio_id_auxilio)
    references public.auxilio (id_auxilio) on delete cascade;
create index competicao_fk_auxilio_idx on public.competicao (fk_auxilio_id_auxilio);

-- o item do currículo só pode apontar para um pedido da mesma pessoa
alter policy competicao_insert on public.competicao
  with check (
    (private.eh_dono_atleta(fk_atleta_id_atleta) or private.eh_lider_equipe(fk_equipe_id_equipe))
    and (fk_auxilio_id_auxilio is null or private.eh_dono_auxilio(fk_auxilio_id_auxilio))
  );
alter policy competicao_update on public.competicao
  using (private.eh_dono_atleta(fk_atleta_id_atleta) or private.eh_lider_equipe(fk_equipe_id_equipe))
  with check (
    (private.eh_dono_atleta(fk_atleta_id_atleta) or private.eh_lider_equipe(fk_equipe_id_equipe))
    and (fk_auxilio_id_auxilio is null or private.eh_dono_auxilio(fk_auxilio_id_auxilio))
  );


-- =================================================================== 2. competição

alter table public.competicao alter column nome_evento type character varying(150);
alter table public.competicao add column cidade_uf character varying(60);


-- =================================================================== 3. atleta

alter table public.atleta add column modalidade_principal character varying(50);


-- =================================================================== 4. aceites do pedido

alter table public.auxilio
  add column termos_aceitos_em timestamptz,     -- "Li e aceito os compromissos" (A07, D08)
  add column declaracao_em timestamptz;         -- "Declaro que as informações são verdadeiras" (A08, D09)


-- =================================================================== 5. documento da competição

-- comprovante de cada competição do currículo (e o da competição pedida)
alter table public.documento
  add column fk_competicao_id_competicao bigint,
  add constraint fk_documento_competicao foreign key (fk_competicao_id_competicao)
    references public.competicao (id_competicao) on delete cascade;
create index documento_fk_competicao_idx on public.documento (fk_competicao_id_competicao);
