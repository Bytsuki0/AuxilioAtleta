-- prestacao de contas
--
-- Este arquivo roda numa transação só: se algo falhar, nada é aplicado.
-- Não use BEGIN/COMMIT. Depois de aplicada (npm run migrate), NÃO edite
-- esta migration: crie outra.
--
-- Fase 8 do plano do MVP: prestação de contas (telas C06-C10 e S10-S14).
--   1. a imagem de cada nota fica na tabela documento (categoria nota-fiscal):
--      sai junto com os outros documentos quando o pedido é encerrado
--   2. a nota aponta para o arquivo dela e guarda o motivo da recusa da Secretaria
--   3. só a Secretaria (ou o backend) grava o motivo da recusa


-- =================================================================== 1. categoria da nota

alter table public.documento drop constraint documento_categoria_valida;
alter table public.documento add constraint documento_categoria_valida check (categoria in (
  'rg', 'cnh', 'certidao-nascimento',
  'requerimento', 'termo-compromisso', 'termo-pais', 'competicao', 'curriculo',
  'residencia-atual', 'residencia-antiga', 'certidao-criminal', 'boletim-ou-declaracao',
  'certificado', 'post-redes', 'comprovante-devolucao', 'comprovante-deposito', 'nota-fiscal'
));


-- =================================================================== 2. nota da prestação

alter table public.comprovante
  add column fk_documento_id_documento bigint,
  add column motivo_recusa text,
  add constraint fk_comprovante_documento foreign key (fk_documento_id_documento)
    references public.documento (id_documento) on delete set null;
create index comprovante_fk_documento_idx on public.comprovante (fk_documento_id_documento);


-- =================================================================== 3. motivo da recusa

-- Como a situação da nota (forca_status_pendente), o valor enviado por quem
-- não é a Secretaria é ignorado, sem erro.
create or replace function private.protege_campos_do_comprovante()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('postgres', 'service_role') or (select private.is_admin()) then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.motivo_recusa := null;
  else
    new.motivo_recusa := old.motivo_recusa;
    new.fk_auxilio_id_auxilio := old.fk_auxilio_id_auxilio;
  end if;
  return new;
end;
$$;
revoke execute on function private.protege_campos_do_comprovante() from public, anon, authenticated, service_role;

create trigger comprovante_protege_campos
  before insert or update on public.comprovante
  for each row execute function private.protege_campos_do_comprovante();
