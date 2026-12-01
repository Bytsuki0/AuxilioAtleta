-- completar cadastro
--
-- Este arquivo roda numa transação só: se algo falhar, nada é aplicado.
-- Não use BEGIN/COMMIT. Depois de aplicada (npm run migrate), NÃO edite
-- esta migration: crie outra.

-- Colunas que a tela de cadastro pede
alter table public.endereco add column complemento character varying(100);
alter table public.pessoa add column termos_aceitos_em timestamp with time zone;

-- Grava pessoa, endereço e telefones numa transação só, a partir dos
-- dados que o back guardou no user_metadata durante o cadastro.
-- Uso (backend): clienteDoUsuario(env, token).rpc('completar_cadastro')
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
      id_pessoa, nome, cpf, data_nascimento, rg, orgao_expedidor, genero, raca,
      estado_civil, vinculo_empregaticio, filiacao_mae, filiacao_pai, tempo_residencia,
      fk_escolaridade_id_escolaridade, fk_nacionalidade_id_nacionalidade, termos_aceitos_em
    ) values (
      v_id,
      v_dados ->> 'nome',
      v_dados ->> 'cpf',
      (v_dados ->> 'data_nascimento')::date,
      v_dados ->> 'rg',
      v_dados ->> 'orgao_expedidor',
      v_dados ->> 'genero',
      v_dados ->> 'raca',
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
revoke execute on function public.completar_cadastro() from public, anon;
grant execute on function public.completar_cadastro() to authenticated;