-- Bucket PÚBLICO para os PDFs das leis (20 MB, só PDF). Leis não têm dado pessoal.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('leis', 'leis', true, 20971520, array['application/pdf'])
on conflict (id) do nothing;

-- Tabela com os dados de cada lei (o PDF fica no bucket)
create table public.lei (
  id_lei bigint generated always as identity not null,
  titulo character varying(200) not null,
  numero character varying(50),
  descricao text,
  arquivo_caminho text not null,
  criado_em timestamptz not null default now(),
  constraint lei_pkey primary key (id_lei),
  constraint lei_arquivo_caminho_key unique (arquivo_caminho)
);

alter table public.lei enable row level security;

-- lint:permitir-using-true  (leis são públicas, lidas por quem vai se cadastrar, sem dado pessoal)
create policy lei_select on public.lei
  for select to anon, authenticated
  using (true);

create policy lei_insert on public.lei
  for insert to authenticated
  with check ((select private.is_admin()));

create policy lei_update on public.lei
  for update to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

create policy lei_delete on public.lei
  for delete to authenticated
  using ((select private.is_admin()));

-- GRANTs mínimos (sem truncate, trigger, references, maintain)
grant select on public.lei to anon;
grant select, insert, update, delete on public.lei to authenticated;

-- Storage: só admin envia, troca e apaga os PDFs (a leitura é pela URL pública do bucket)
create policy leis_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'leis' and (select private.is_admin()));

create policy leis_update on storage.objects
  for update to authenticated
  using (bucket_id = 'leis' and (select private.is_admin()))
  with check (bucket_id = 'leis' and (select private.is_admin()));

create policy leis_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'leis' and (select private.is_admin()));

-- Cadastro das 3 leis (os PDFs são enviados ao bucket 'leis' com estes mesmos nomes)
insert into public.lei (titulo, numero, descricao, arquivo_caminho) values
  ('Programa de Auxílio Financeiro aos Atletas e Equipes Esportivas Amadoras Paraisenses',
   'Lei Municipal 4817/2021',
   'Cria o programa de auxílio financeiro a atletas e equipes amadoras que representem São Sebastião do Paraíso em competições.',
   'lei-municipal-4817-2021.pdf'),
  ('Lei Geral de Proteção de Dados Pessoais (LGPD)',
   'Lei 13.709/2018',
   'Trechos da LGPD: conceitos, princípios, tratamento de dados pessoais e sensíveis, dados de crianças e adolescentes, direitos do titular e segurança.',
   'lgpd-lei-13709-2018.pdf'),
  ('ECA Digital',
   'Lei 15.211/2025',
   'Trechos da lei de proteção de crianças e adolescentes em ambientes digitais.',
   'eca-digital-lei-15211-2025.pdf');