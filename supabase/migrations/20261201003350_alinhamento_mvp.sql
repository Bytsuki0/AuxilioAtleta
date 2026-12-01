-- alinhamento mvp
--
-- Este arquivo roda numa transação só: se algo falhar, nada é aplicado.
-- Não use BEGIN/COMMIT. Depois de aplicada (npm run migrate), NÃO edite
-- esta migration: crie outra.
--
-- Fase 2 do plano do MVP (Claude-Context/plano-mvp.md, seção 2 e Fase 2):
-- alinha o banco às decisões Q1-Q58 do grilling.
--   1. CNPJ com dígitos verificadores
--   2. pessoa: RG com UF (Q31) e sem raça/cor (Q19)
--   3. atleta e dependente: documentos saem das colunas e vão para a tabela documento (Q10, Q26)
--   4. competição com data de término (Q11)
--   5. auxílio: as 10 situações do ciclo de vida, valor único, envio, deferimento,
--      motivo, liberação e devolução (Q1-Q7, Q21, Q34, Q35, Q39, Q41, Q50)
--   6. quem muda a situação e quais campos são só da Secretaria (RN12)
--   7. conta bancária: titular é o atleta ou o responsável, escolhido, não digitado (Q9, Q33)
--   8. comprovante: em nome de quem, tipo e "Outra" com descrição (Q8, Q24, Q44, Q55)
--   9. tabelas novas: documento, pendencia, evento, ciclo_verba, configuracao, feriado
--  10. Storage: a Secretaria também grava e apaga no bucket documentos
--  11. completar_cadastro sem raça e com a UF do RG


-- =================================================================== 1. CNPJ

create or replace function private.cnpj_valido(p_cnpj text)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_pesos integer[] := array[6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  v_soma integer;
  v_resto integer;
begin
  if p_cnpj is null or p_cnpj !~ '^[0-9]{14}$' or p_cnpj ~ '^(.)\1{13}$' then
    return false;
  end if;
  -- dígito 13: pesos 5..2,9..2 nos 12 primeiros; dígito 14: pesos 6..2,9..2 nos 13 primeiros
  for v_posicao in 13..14 loop
    v_soma := 0;
    for i in 1..(v_posicao - 1) loop
      v_soma := v_soma + substr(p_cnpj, i, 1)::integer * v_pesos[i + 14 - v_posicao];
    end loop;
    v_resto := v_soma % 11;
    if (case when v_resto < 2 then 0 else 11 - v_resto end) <> substr(p_cnpj, v_posicao, 1)::integer then
      return false;
    end if;
  end loop;
  return true;
end;
$$;

-- a CHECK roda com o papel de quem grava (o backend e a própria pessoa)
grant execute on function private.cnpj_valido(text) to authenticated, service_role;

alter table public.entidade_desportiva
  add constraint entidade_desportiva_cnpj_valido check (cnpj is null or private.cnpj_valido(cnpj));
alter table public.comprovante
  add constraint comprovante_cnpj_valido check (cnpj_emissor is null or private.cnpj_valido(cnpj_emissor));


-- =================================================================== 2. pessoa

-- RG: o número não tem formato nacional (Q31). Guarda só dígitos (e X final) e a UF à parte.
alter table public.pessoa add column rg_uf character(2);
alter table public.pessoa add constraint pessoa_rg_uf_valida check (
  rg_uf is null or rg_uf in ('AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA',
                             'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO')
);

-- os RGs já gravados como foram digitados ("MG-12.345.678") passam para a forma limpa
update public.pessoa set rg = upper(regexp_replace(rg, '[-./[:space:]]', '', 'g')) where rg is not null;
update public.pessoa
set rg_uf = left(rg, 2), rg = substr(rg, 3)
where rg ~ '^(AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)[0-9]';
update public.pessoa set rg = null where rg = '';

-- formato para os novos; os antigos que não baterem continuam até alguém corrigir
alter table public.pessoa add constraint pessoa_rg_formato
  check (rg is null or (rg ~ '^[0-9]{4,13}[0-9X]$' and rg !~ '^(.)\1+X?$')) not valid;

-- o mesmo número pode existir em dois estados: a unicidade é RG + UF
alter table public.pessoa drop constraint pessoa_rg_key;
create unique index pessoa_rg_uf_key on public.pessoa (rg, coalesce(rg_uf, '')) where rg is not null;

-- raça/cor é dado sensível (LGPD art. 11) e nenhuma regra usa: sai (Q19)
alter table public.pessoa drop column raca;

grant update (rg_uf) on table public.pessoa to authenticated;


-- =================================================================== 3. atleta e dependente

-- Documentos não ficam mais em colunas: identidade fica na conta e o resto é
-- do pedido, na tabela documento (seção 9). Ninguém usava estas colunas.
alter table public.atleta drop constraint atleta_documentos_na_pasta_do_dono;
alter table public.atleta
  drop column hist_criminal,
  drop column comprovante_residencial_novo,
  drop column comprovante_residencial_velho,
  drop column termo_imagem,
  drop column termo_compromisso,
  drop column documento_digitalizado;

-- "Possui contrato formal de trabalho com a entidade desportiva?" (Anexo I, Q50)
alter table public.atleta add column contrato_formal_entidade boolean;

alter table public.dependente drop constraint dependente_documentos_na_pasta_do_dependente;
alter table public.dependente
  drop column boletim_ano_letivo_atual,
  drop column termo_consentimento;


-- =================================================================== 4. competição

-- O prazo da prestação conta do término (Q11). Fica opcional na tabela porque
-- ela também guarda o currículo; o pedido exige o término na API.
alter table public.competicao add column data_termino date;
alter table public.competicao add constraint competicao_datas
  check (data is null or data_termino is null or data_termino >= data);


-- =================================================================== 5. auxílio

-- As 10 situações do ciclo de vida (Context §3.5). Não existe "Aguardando
-- verba": sem verba, a Secretaria indefere (Q21).
alter table public.auxilio drop constraint auxilio_status_valido;
update public.auxilio set status_auxilio = case status_auxilio
  when 'Pendente' then 'Rascunho'
  when 'Aprovado' then 'Deferido'
  when 'Reprovado' then 'Indeferido'
  else status_auxilio
end;
alter table public.auxilio alter column status_auxilio set default 'Rascunho';
alter table public.auxilio add constraint auxilio_status_valido check (status_auxilio in (
  'Rascunho', 'Em análise', 'Pendências', 'Indeferido', 'Deferido', 'Verba liberada',
  'Prestação em análise', 'Correção da prestação', 'Devolução', 'Encerrado'
));

-- Valor único pela faixa de km de ida e volta (Q7, Q39, Q41): o atleta só marca
-- de que despesas precisa (transporte, hospedagem com diárias, alimentação, inscrição)
alter table public.auxilio drop constraint auxilio_valores_nao_negativos;
alter table public.auxilio
  drop column valor_transporte,
  drop column valor_hospedagem,
  drop column valor_alimentacao,
  drop column valor_taxa_inscricao;
comment on column public.auxilio.km_distancia is 'Distância de ida e volta, em km, informada pela Secretaria (Q40)';
comment on column public.auxilio.valor_auxilio is 'Valor concedido: o da faixa de km (Q39)';

alter table public.auxilio
  add column enviado_em timestamptz,          -- primeiro envio: ordem da fila (RN03, ADR-15)
  add column idade_no_envio smallint,         -- idade do atleta no primeiro envio (Q13)
  add column deferido_em timestamptz,         -- o ano do deferimento é o ano da verba (Q3)
  add column relevancia text,                 -- "relevância para o município" (Anexo I, opcional)
  add column motivo character varying(60),    -- assunto do indeferimento ou do encerramento (Q34)
  add column motivo_descricao text,           -- texto da Secretaria (ou do sistema), sempre junto do motivo
  add column liberado_em date,                -- data do depósito (Q35)
  add column devolucao_valor numeric(10,2),   -- concedido - aprovados (RN10)
  add column devolucao_confirmada_em timestamptz;

alter table public.auxilio add constraint auxilio_valores_nao_negativos check (
  valor_auxilio >= 0 and quant_diaria >= 0 and km_distancia >= 0 and devolucao_valor >= 0
);
alter table public.auxilio add constraint auxilio_motivo_valido check (motivo is null or motivo in (
  'Sem verba no ciclo',
  'Fora da janela de 90 a 45 dias',
  'Documentação incompleta ou inválida',
  'Não atende aos requisitos da Lei 4.817/2021',
  'Prazo de correção vencido',
  'Competição realizada sem decisão',
  'Outro'
));
alter table public.auxilio add constraint auxilio_motivo_com_descricao check (
  motivo is null or nullif(btrim(motivo_descricao), '') is not null
);
alter table public.auxilio add constraint auxilio_indeferido_tem_motivo check (
  status_auxilio <> 'Indeferido' or motivo is not null
);

create index auxilio_enviado_em_idx on public.auxilio (enviado_em) where enviado_em is not null;


-- =================================================================== 6. quem muda o quê no auxílio

-- RN12: só a Secretaria decide. O solicitante cria (sempre Rascunho), envia,
-- reenvia a correção e envia a prestação de contas. Backend com a secret key
-- e o job diário (service_role) e as migrations (postgres) podem tudo (Q1).
create or replace function private.forca_status_pendente()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('postgres', 'service_role') or (select private.is_admin()) then
    return new;
  end if;

  if tg_table_name = 'auxilio' then
    if tg_op = 'INSERT' then
      new.status_auxilio := 'Rascunho';
    elsif new.status_auxilio is distinct from old.status_auxilio
      and (old.status_auxilio, new.status_auxilio) not in (
        ('Rascunho', 'Em análise'),                       -- enviar
        ('Pendências', 'Em análise'),                     -- reenviar corrigido
        ('Verba liberada', 'Prestação em análise'),       -- prestar contas
        ('Correção da prestação', 'Prestação em análise') -- reenviar a prestação
      ) then
      new.status_auxilio := old.status_auxilio;
    end if;
  elsif tg_table_name = 'comprovante' then
    if tg_op = 'INSERT' then new.status_comprovante := 'Pendente';
    else new.status_comprovante := old.status_comprovante;
    end if;
  elsif tg_table_name = 'prestacao_contas' then
    if tg_op = 'INSERT' then new.status_prestacao_contas := 'Pendente';
    else new.status_prestacao_contas := old.status_prestacao_contas;
    end if;
  end if;
  return new;
end;
$$;

-- Campos que só a Secretaria (ou o backend) grava. Fora de Rascunho e
-- Pendências o pedido fica travado para o solicitante: só a situação anda.
create or replace function private.protege_campos_do_auxilio()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_status text;
begin
  if current_user in ('postgres', 'service_role') or (select private.is_admin()) then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.valor_auxilio := null;
    new.km_distancia := null;
    new.motivo := null;
    new.motivo_descricao := null;
    new.liberado_em := null;
    new.devolucao_valor := null;
    new.devolucao_confirmada_em := null;
    return new;
  end if;

  if old.status_auxilio not in ('Rascunho', 'Pendências') then
    v_status := new.status_auxilio;
    new := old;
    new.status_auxilio := v_status;
    return new;
  end if;

  new.valor_auxilio := old.valor_auxilio;
  new.km_distancia := old.km_distancia;
  new.motivo := old.motivo;
  new.motivo_descricao := old.motivo_descricao;
  new.liberado_em := old.liberado_em;
  new.devolucao_valor := old.devolucao_valor;
  new.devolucao_confirmada_em := old.devolucao_confirmada_em;
  new.fk_pessoa_id_pessoa := old.fk_pessoa_id_pessoa;
  return new;
end;
$$;

create trigger auxilio_protege_campos
  before insert or update on public.auxilio
  for each row execute function private.protege_campos_do_auxilio();

-- Datas que o próprio banco grava e ninguém muda depois (vale até para a Secretaria):
-- primeiro envio, idade no envio e deferimento
create or replace function private.registra_marcos_do_auxilio()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_nascimento date;
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if tg_op = 'INSERT' then
    new.enviado_em := null;
    new.idade_no_envio := null;
    new.deferido_em := null;
    return new;
  end if;

  new.enviado_em := old.enviado_em;
  new.idade_no_envio := old.idade_no_envio;
  new.deferido_em := old.deferido_em;

  if old.enviado_em is null and new.status_auxilio = 'Em análise' then
    select data_nascimento into v_nascimento from public.pessoa where id_pessoa = new.fk_pessoa_id_pessoa;
    new.enviado_em := now();
    new.idade_no_envio := extract(year from age(v_hoje, v_nascimento))::smallint;
  end if;
  if old.deferido_em is null and new.status_auxilio = 'Deferido' then
    new.deferido_em := now();
  end if;
  return new;
end;
$$;

create trigger auxilio_registra_marcos
  before insert or update on public.auxilio
  for each row execute function private.registra_marcos_do_auxilio();

-- O solicitante edita o pedido em Rascunho e Pendências, e envia a prestação
-- de contas em Verba liberada e Correção da prestação (o resto fica travado acima)
alter policy auxilio_update on public.auxilio
  using (
    (fk_pessoa_id_pessoa in (select private.pessoas_geridas())
      and status_auxilio in ('Rascunho', 'Pendências', 'Verba liberada', 'Correção da prestação'))
    or (select private.is_admin())
  )
  with check (
    fk_pessoa_id_pessoa in (select private.pessoas_geridas())
    or (select private.is_admin())
  );


-- =================================================================== 7. conta bancária

-- O titular é escolhido entre o atleta e o responsável por ele (Q9, Q33).
-- Nome, CPF e RG saem da pessoa titular: nada é digitado de novo.
alter table public.dados_bancarios
  drop column nome_titular,
  drop column cpf,
  drop column rg;
alter table public.dados_bancarios
  add column fk_titular_id_pessoa uuid not null,
  add column tipo_conta character varying(10);
alter table public.dados_bancarios
  add constraint fk_dados_bancarios_titular foreign key (fk_titular_id_pessoa)
    references public.pessoa (id_pessoa) on delete cascade,
  add constraint dados_bancarios_tipo_conta_valido check (tipo_conta is null or tipo_conta in ('Corrente', 'Poupança'));
create index dados_bancarios_fk_titular_idx on public.dados_bancarios (fk_titular_id_pessoa);

create or replace function private.confere_titular_da_conta()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.fk_titular_id_pessoa = new.fk_pessoa_id_pessoa then
    return new;
  end if;
  if exists (
    select 1 from public.dependente d
    where d.fk_pessoa_id_pessoa = new.fk_pessoa_id_pessoa
      and d.fk_responsavel_id_usuario = new.fk_titular_id_pessoa
  ) then
    return new;
  end if;
  raise exception 'O titular da conta precisa ser o atleta ou o responsável por ele.'
    using errcode = '23514';
end;
$$;

create trigger dados_bancarios_confere_titular
  before insert or update of fk_titular_id_pessoa, fk_pessoa_id_pessoa on public.dados_bancarios
  for each row execute function private.confere_titular_da_conta();


-- =================================================================== 8. comprovante

-- A regra pede nota no CNPJ da Prefeitura; no nome do atleta ou do
-- responsável não bloqueia, só avisa a Secretaria (Q44, Q55)
alter table public.comprovante
  add column emitida_em_nome_de character varying(20);
alter table public.comprovante
  add constraint comprovante_em_nome_de_valido check (
    emitida_em_nome_de is null or emitida_em_nome_de in ('Prefeitura', 'Atleta', 'Responsável', 'Outro')
  ),
  add constraint comprovante_tipo_valido check (
    tipo_despesa is null or tipo_despesa in ('Transporte', 'Hospedagem', 'Alimentação', 'Inscrição', 'Outra')
  ),
  -- "Outra" (material esportivo e o que não dá para prever) exige descrição (Q8, Q24)
  add constraint comprovante_outra_com_descricao check (
    tipo_despesa is distinct from 'Outra' or nullif(btrim(descricao), '') is not null
  );

alter table public.prestacao_contas add column colocacao character varying(100);


-- =================================================================== 9. tabelas novas

-- ------------------------------------------------------------- documento
-- Identidade (RG, CNH, certidão de nascimento) fica na conta: fk_auxilio nulo.
-- O resto é do pedido e sai quando ele é encerrado (Q10, Q26, Doc. §7.1).
create table public.documento (
  id_documento bigint generated always as identity not null,
  fk_pessoa_id_pessoa uuid not null,
  fk_auxilio_id_auxilio bigint,
  categoria character varying(40) not null,
  caminho text not null,
  enviado_em timestamptz not null default now(),
  constraint documento_pkey primary key (id_documento),
  constraint documento_caminho_key unique (caminho),
  constraint fk_documento_pessoa foreign key (fk_pessoa_id_pessoa)
    references public.pessoa (id_pessoa) on delete cascade,
  constraint fk_documento_auxilio foreign key (fk_auxilio_id_auxilio)
    references public.auxilio (id_auxilio) on delete cascade,
  constraint documento_na_pasta_do_dono check (caminho like fk_pessoa_id_pessoa::text || '/%'),
  constraint documento_categoria_valida check (categoria in (
    'rg', 'cnh', 'certidao-nascimento',
    'requerimento', 'termo-compromisso', 'termo-pais', 'competicao', 'curriculo',
    'residencia-atual', 'residencia-antiga', 'certidao-criminal', 'boletim-ou-declaracao',
    'certificado', 'post-redes', 'comprovante-devolucao', 'comprovante-deposito'
  )),
  constraint documento_escopo check (
    (categoria in ('rg', 'cnh', 'certidao-nascimento')) = (fk_auxilio_id_auxilio is null)
  )
);
create index documento_fk_pessoa_idx on public.documento (fk_pessoa_id_pessoa);
create index documento_fk_auxilio_idx on public.documento (fk_auxilio_id_auxilio);
alter table public.documento enable row level security;

create policy documento_bloqueia_anonimo on public.documento
  as restrictive for all to authenticated
  using ((select (auth.jwt() ->> 'is_anonymous')::boolean) is not true)
  with check ((select (auth.jwt() ->> 'is_anonymous')::boolean) is not true);
create policy documento_select on public.documento
  for select to authenticated
  using (fk_pessoa_id_pessoa in (select private.pessoas_geridas()) or (select private.is_admin()));
-- o comprovante do depósito é da Secretaria
create policy documento_insert on public.documento
  for insert to authenticated
  with check (
    (fk_pessoa_id_pessoa in (select private.pessoas_geridas()) and categoria <> 'comprovante-deposito')
    or (select private.is_admin())
  );
create policy documento_delete on public.documento
  for delete to authenticated
  using (fk_pessoa_id_pessoa in (select private.pessoas_geridas()) or (select private.is_admin()));

create trigger auditoria_documento
  after insert or delete or update on public.documento
  for each row execute function private.registra_auditoria();

-- ------------------------------------------------------------- pendencia
-- Itens que a Secretaria pede para corrigir, com prazo (Q28)
create table public.pendencia (
  id_pendencia bigint generated always as identity not null,
  fk_auxilio_id_auxilio bigint not null,
  item character varying(100) not null,
  comentario text not null,
  prazo date,
  criada_em timestamptz not null default now(),
  resolvida_em timestamptz,
  constraint pendencia_pkey primary key (id_pendencia),
  constraint fk_pendencia_auxilio foreign key (fk_auxilio_id_auxilio)
    references public.auxilio (id_auxilio) on delete cascade
);
create index pendencia_fk_auxilio_idx on public.pendencia (fk_auxilio_id_auxilio);
alter table public.pendencia enable row level security;

create policy pendencia_bloqueia_anonimo on public.pendencia
  as restrictive for all to authenticated
  using ((select (auth.jwt() ->> 'is_anonymous')::boolean) is not true)
  with check ((select (auth.jwt() ->> 'is_anonymous')::boolean) is not true);
create policy pendencia_select on public.pendencia
  for select to authenticated
  using (private.eh_dono_auxilio(fk_auxilio_id_auxilio) or (select private.is_admin()));
create policy pendencia_insert on public.pendencia
  for insert to authenticated
  with check ((select private.is_admin()));
-- o solicitante só marca como resolvida (grant por coluna, abaixo)
create policy pendencia_update on public.pendencia
  for update to authenticated
  using (private.eh_dono_auxilio(fk_auxilio_id_auxilio) or (select private.is_admin()))
  with check (private.eh_dono_auxilio(fk_auxilio_id_auxilio) or (select private.is_admin()));
create policy pendencia_delete on public.pendencia
  for delete to authenticated
  using ((select private.is_admin()));

-- O grant por coluna vale para todo authenticated (a Secretaria também é): quem
-- não é admin só consegue mudar resolvida_em
create or replace function private.protege_campos_da_pendencia()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('postgres', 'service_role') or (select private.is_admin()) then
    return new;
  end if;
  new.item := old.item;
  new.comentario := old.comentario;
  new.prazo := old.prazo;
  new.fk_auxilio_id_auxilio := old.fk_auxilio_id_auxilio;
  return new;
end;
$$;

create trigger pendencia_protege_campos
  before update on public.pendencia
  for each row execute function private.protege_campos_da_pendencia();

-- ------------------------------------------------------------- evento
-- Linha do tempo do pedido. Só o banco escreve (trigger abaixo): ninguém
-- insere, edita ou apaga pela API.
create table public.evento (
  id_evento bigint generated always as identity not null,
  fk_auxilio_id_auxilio bigint not null,
  situacao character varying(50) not null,
  ocorrido_em timestamptz not null default now(),
  autor uuid,
  origem character varying(15) not null,
  constraint evento_pkey primary key (id_evento),
  constraint fk_evento_auxilio foreign key (fk_auxilio_id_auxilio)
    references public.auxilio (id_auxilio) on delete cascade,
  constraint evento_origem_valida check (origem in ('Solicitante', 'Secretaria', 'Sistema'))
);
create index evento_fk_auxilio_idx on public.evento (fk_auxilio_id_auxilio, ocorrido_em);
alter table public.evento enable row level security;

create policy evento_bloqueia_anonimo on public.evento
  as restrictive for all to authenticated
  using ((select (auth.jwt() ->> 'is_anonymous')::boolean) is not true)
  with check ((select (auth.jwt() ->> 'is_anonymous')::boolean) is not true);
create policy evento_select on public.evento
  for select to authenticated
  using (private.eh_dono_auxilio(fk_auxilio_id_auxilio) or (select private.is_admin()));

-- Cada mudança de situação vira um evento. Mudança pelo backend com a secret
-- key ou pelo job diário aparece como "Sistema" (Q1).
create or replace function private.registra_evento_do_auxilio()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.status_auxilio is not distinct from old.status_auxilio then
    return null;
  end if;
  insert into public.evento (fk_auxilio_id_auxilio, situacao, autor, origem)
  values (
    new.id_auxilio,
    new.status_auxilio,
    (select auth.uid()),
    -- security definer: aqui current_user é o dono da função, então o papel vem do token.
    -- Secret key (service_role), job diário e SQL direto (sem token) contam como Sistema.
    case
      when coalesce((select auth.jwt() ->> 'role'), '') <> 'authenticated' then 'Sistema'
      when (select private.is_admin()) then 'Secretaria'
      else 'Solicitante'
    end
  );
  return null;
end;
$$;

create trigger auxilio_registra_evento
  after insert or update of status_auxilio on public.auxilio
  for each row execute function private.registra_evento_do_auxilio();

-- ------------------------------------------------------------- ciclo_verba
-- Verba anual da Secretaria; o teto do programa é 1% (RN02). O saldo é
-- calculado: teto - (concedido - devolvido) dos pedidos deferidos no ano (Q3, Q4).
create table public.ciclo_verba (
  ano smallint not null,
  verba_total numeric(14,2) not null,
  teto numeric(14,2) generated always as (round(verba_total * 0.01, 2)) stored,
  atualizado_em timestamptz not null default now(),
  constraint ciclo_verba_pkey primary key (ano),
  constraint ciclo_verba_valores check (verba_total >= 0 and ano between 2020 and 2100)
);
alter table public.ciclo_verba enable row level security;

create policy ciclo_verba_select on public.ciclo_verba
  for select to authenticated using ((select private.is_admin()));
create policy ciclo_verba_insert on public.ciclo_verba
  for insert to authenticated with check ((select private.is_admin()));
create policy ciclo_verba_update on public.ciclo_verba
  for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy ciclo_verba_delete on public.ciclo_verba
  for delete to authenticated using ((select private.is_admin()));

-- ------------------------------------------------------------- configuracao
-- Uma linha só. Chaves da Secretaria (Q22, Q43), tabela de km (Q39) e o
-- valor máximo por atleta, desligado (Q37).
create table public.configuracao (
  id boolean not null default true,
  solicitacoes_fechadas boolean not null default false,
  mensagem_fechado text,
  bloqueio_por_prestacao boolean not null default true,
  faixas_km jsonb not null default '[{"ateKm": 100, "valor": 200}, {"ateKm": 200, "valor": 300}, {"ateKm": null, "valor": 400}]',
  valor_maximo_atleta numeric(10,2),
  atualizado_em timestamptz not null default now(),
  constraint configuracao_pkey primary key (id),
  constraint configuracao_uma_linha check (id),
  constraint configuracao_faixas_lista check (jsonb_typeof(faixas_km) = 'array' and jsonb_array_length(faixas_km) > 0)
);
insert into public.configuracao (id) values (true);
alter table public.configuracao enable row level security;

-- lint:permitir-using-true  (configuracao e feriado são públicos: o portal mostra se as solicitações estão fechadas e conta os dias úteis; nenhum dado pessoal)
create policy configuracao_select on public.configuracao
  for select to anon, authenticated using (true);
create policy configuracao_update on public.configuracao
  for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));

-- ------------------------------------------------------------- feriado
-- Feriados que não contam como dia útil no prazo da prestação (Q42). A
-- Secretaria cadastra os nacionais e os de São Sebastião do Paraíso.
create table public.feriado (
  dia date not null,
  descricao character varying(100) not null,
  constraint feriado_pkey primary key (dia)
);
alter table public.feriado enable row level security;

create policy feriado_select on public.feriado
  for select to anon, authenticated using (true);
create policy feriado_insert on public.feriado
  for insert to authenticated with check ((select private.is_admin()));
create policy feriado_update on public.feriado
  for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy feriado_delete on public.feriado
  for delete to authenticated using ((select private.is_admin()));

-- ------------------------------------------------------------- permissões das tabelas novas
-- Sem truncate, trigger, references e maintain para ninguém da API (F07)
revoke all on table public.documento, public.pendencia, public.evento, public.ciclo_verba,
  public.configuracao, public.feriado from anon, authenticated, service_role;

grant select, insert, update, delete on table public.documento, public.pendencia, public.evento,
  public.ciclo_verba, public.configuracao, public.feriado to service_role;

grant select, insert, delete on table public.documento to authenticated;
grant select, insert, delete on table public.pendencia to authenticated;
grant update (item, comentario, prazo, resolvida_em) on table public.pendencia to authenticated;
grant select on table public.evento to authenticated;
grant select, insert, update, delete on table public.ciclo_verba to authenticated;
grant select, update on table public.configuracao to authenticated;
grant select, insert, update, delete on table public.feriado to authenticated;
grant select on table public.configuracao, public.feriado to anon;


-- =================================================================== 10. Storage

-- A Secretaria também grava (comprovante do depósito) e apaga (encerramento)
-- no bucket documentos, na pasta de qualquer pessoa
drop policy if exists documentos_insert on storage.objects;
create policy documentos_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'documentos'
    and (
      (storage.foldername(name))[1] in (select (g.g)::text from private.pessoas_geridas() g(g))
      or (select private.is_admin())
    )
  );

drop policy if exists documentos_delete on storage.objects;
create policy documentos_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'documentos'
    and (
      (storage.foldername(name))[1] in (select (g.g)::text from private.pessoas_geridas() g(g))
      or (select private.is_admin())
    )
  );


-- =================================================================== 11. completar_cadastro

-- Igual à anterior, sem raça/cor e com a UF do RG
create or replace function public.completar_cadastro()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := (select auth.uid());
  v_dados jsonb := (select auth.jwt() -> 'user_metadata');
begin
  if v_id is null or v_dados ->> 'cpf' is null then
    raise exception 'Não há cadastro pendente para esta conta.'
      using errcode = '42501';
  end if;

  begin
    insert into public.pessoa (
      id_pessoa, nome, cpf, data_nascimento, rg, rg_uf, orgao_expedidor, genero,
      estado_civil, vinculo_empregaticio, filiacao_mae, filiacao_pai, tempo_residencia,
      fk_escolaridade_id_escolaridade, fk_nacionalidade_id_nacionalidade, termos_aceitos_em
    ) values (
      v_id,
      v_dados ->> 'nome',
      v_dados ->> 'cpf',
      (v_dados ->> 'data_nascimento')::date,
      v_dados ->> 'rg',
      v_dados ->> 'rg_uf',
      v_dados ->> 'orgao_expedidor',
      v_dados ->> 'genero',
      v_dados ->> 'estado_civil',
      (v_dados ->> 'vinculo_empregaticio')::boolean,
      v_dados ->> 'nome_mae',
      v_dados ->> 'nome_pai',
      (v_dados ->> 'tempo_residencia')::date,
      (v_dados ->> 'id_escolaridade')::bigint,
      (v_dados ->> 'id_nacionalidade')::bigint,
      (v_dados ->> 'aceite_termos_em')::timestamptz
    );
  exception when unique_violation then
    -- mensagem genérica: não repete o documento nem diz de quem ele é
    raise exception 'CPF ou RG já cadastrado. Procure a Secretaria.'
      using errcode = '23505';
  end;

  insert into public.endereco (rua, numero, complemento, bairro, cep, cidade, estado_uf, fk_pessoa_id_pessoa)
  values (
    v_dados ->> 'rua',
    v_dados ->> 'numero',
    v_dados ->> 'complemento',
    v_dados ->> 'bairro',
    v_dados ->> 'cep',
    v_dados ->> 'cidade',
    v_dados ->> 'estado_uf',
    v_id
  );

  insert into public.telefones (telefone_celular, telefone_fixo, fk_pessoa_id_pessoa)
  values (v_dados ->> 'celular', v_dados ->> 'telefone_fixo', v_id);

  return v_id;
end;
$$;
