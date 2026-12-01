-- Teste das regras de usuario, pessoa e dependente (RLS, triggers e RPC).
--
-- Rode no SQL Editor do Supabase depois das migrations
-- 20261125212538_usuario_e_responsavel_do_dependente e
-- 20261126001142_seguranca_regras_do_banco. O script cria logins de teste,
-- finge ser cada um chamando pela API e DESFAZ TUDO no final (rollback): não
-- altera o banco. Se alguma regra estiver errada, ele para com "FALHOU: ..."
-- ou com uma falha de assert. Se chegar ao fim, a última consulta mostra
-- "todos os testes passaram". O `npm test` roda este mesmo arquivo
-- (tests/db/rls.test.js).
--
-- Substitui o teste da seção 6 de docs/auditoria-seguranca-banco.md (aquele
-- grava pessoa.email, que não existe mais) e repete as verificações dele.
--
-- Personagens:
--   A = responsável (adulto com login)      C = dependente de A (sem login)
--   B = outro adulto, sem relação com A     D = login que ainda não fez o cadastro
--   E = menor de 18 anos tentando criar conta
--   F = admin da Secretaria (com MFA: aal2)

begin;

-- Logins de teste (tudo some no rollback do final)
insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'teste.a@exemplo.com'),
  ('bbbbbbbb-0000-0000-0000-00000000000b', 'teste.b@exemplo.com'),
  ('dddddddd-0000-0000-0000-00000000000d', 'teste.d@exemplo.com'),
  ('eeeeeeee-0000-0000-0000-00000000000e', 'teste.e@exemplo.com'),
  ('ffffffff-0000-0000-0000-00000000000f', 'teste.admin@exemplo.com');
insert into public.admins (user_id) values ('ffffffff-0000-0000-0000-00000000000f');

-- Daqui pra baixo o banco age como a API (papel authenticated). Quem está
-- logado muda com o request.jwt.claims.
set local role authenticated;

-- ------------------------------------------------------------------ D
select set_config('request.jwt.claims',
  '{"sub":"dddddddd-0000-0000-0000-00000000000d","role":"authenticated","aal":"aal1"}', true);
do $$
begin
  begin
    perform public.cadastrar_dependente('Sem Responsável', '00000000515',
              (current_date - interval '10 years')::date, 'Feminino', 'Mãe');
    raise exception 'FALHOU: login sem cadastro criou dependente';
  exception when insufficient_privilege then null;  -- 42501: esperado
  end;
  raise notice 'D (login sem cadastro): OK';
end $$;

-- o mesmo login como usuário anônimo não pode cadastrar a própria pessoa
select set_config('request.jwt.claims',
  '{"sub":"dddddddd-0000-0000-0000-00000000000d","role":"authenticated","aal":"aal1","is_anonymous":true}', true);
do $$
begin
  begin
    insert into public.pessoa (id_pessoa, nome, cpf, data_nascimento)
    values ('dddddddd-0000-0000-0000-00000000000d', 'Anônimo', '00000000515', '1990-01-01');
    raise exception 'FALHOU: usuário anônimo cadastrou pessoa';
  exception when insufficient_privilege then null;
  end;
  raise notice 'D (anônimo): OK';
end $$;

-- ------------------------------------------------------------------ B
select set_config('request.jwt.claims',
  '{"sub":"bbbbbbbb-0000-0000-0000-00000000000b","role":"authenticated","aal":"aal1"}', true);
do $$
begin
  insert into public.pessoa (id_pessoa, nome, cpf, data_nascimento)
  values ('bbbbbbbb-0000-0000-0000-00000000000b', 'Teste B', '00000000272', '1985-05-05');
  assert (select email from public.usuario) = 'teste.b@exemplo.com',
    'o cadastro de B deveria criar o usuario com o e-mail do login';
  raise notice 'B (cadastro): OK';
end $$;

-- ------------------------------------------------------------------ A
select set_config('request.jwt.claims',
  '{"sub":"aaaaaaaa-0000-0000-0000-00000000000a","role":"authenticated","aal":"aal1"}', true);
do $$
declare
  v_c uuid;
  v_atleta bigint;
  v_entidade bigint;
  v_conta bigint;
begin
  -- cadastro do próprio A
  insert into public.pessoa (id_pessoa, nome, cpf, data_nascimento)
  values ('aaaaaaaa-0000-0000-0000-00000000000a', 'Teste A', '00000000191', '1980-01-01');
  assert (select count(*) from public.usuario) = 1, 'A deveria ver só o próprio usuario';

  begin
    insert into public.pessoa (id_pessoa, nome, cpf, data_nascimento)
    values (gen_random_uuid(), 'Pessoa Avulsa', '00000000604', '2015-01-01');
    raise exception 'FALHOU: A cadastrou uma pessoa com id diferente do login';
  exception when insufficient_privilege then null;
  end;

  -- dependente: só pelo RPC
  v_c := public.cadastrar_dependente('Criança C', '00000000353',
           (current_date - interval '10 years')::date, 'Masculino', 'Pai');
  perform set_config('teste.dependente', v_c::text, true);
  assert (select count(*) from public.pessoa) = 2,
    'A deveria ver a própria pessoa e a do dependente';
  assert (select fk_responsavel_id_usuario from public.dependente where fk_pessoa_id_pessoa = v_c)
         = 'aaaaaaaa-0000-0000-0000-00000000000a',
    'o responsável deveria ser quem chamou o RPC';

  begin
    perform public.cadastrar_dependente('Adulto', '00000000434', '2000-01-01', 'Feminino', 'Mãe');
    raise exception 'FALHOU: o RPC aceitou dependente com 18 anos ou mais';
  exception when invalid_parameter_value then null;  -- 22023
  end;

  begin
    perform public.cadastrar_dependente('Repetida', '00000000353',
              (current_date - interval '5 years')::date, 'Feminino', 'Mãe');
    raise exception 'FALHOU: o RPC aceitou um CPF repetido';
  exception when unique_violation then null;
  end;

  begin
    insert into public.dependente (fk_pessoa_id_pessoa, fk_responsavel_id_usuario, vinculo)
    values ('bbbbbbbb-0000-0000-0000-00000000000b', 'aaaaaaaa-0000-0000-0000-00000000000a', 'Pai');
    raise exception 'FALHOU: A ligou a pessoa de B como dependente dele';
  exception when insufficient_privilege then null;
  end;

  begin
    delete from public.dependente where fk_pessoa_id_pessoa = v_c;
    raise exception 'FALHOU: A apagou só o vínculo do dependente';
  exception when insufficient_privilege then null;
  end;

  begin
    update public.dependente set fk_responsavel_id_usuario = 'bbbbbbbb-0000-0000-0000-00000000000b'
    where fk_pessoa_id_pessoa = v_c;
    raise exception 'FALHOU: A passou o dependente para B';
  exception when insufficient_privilege then null;
  end;

  -- A age pelo dependente
  update public.pessoa set nome = 'Criança C Lima' where id_pessoa = v_c;
  assert found, 'A deveria editar a pessoa do dependente';
  update public.dependente set vinculo = 'Responsável legal' where fk_pessoa_id_pessoa = v_c;
  assert found, 'A deveria editar o vínculo';

  insert into public.atleta (fk_pessoa_id_pessoa, paratleta, recebe_bolsa_atleta)
  values (v_c, false, false)
  returning id_atleta into v_atleta;
  -- só um cadastro de atleta por pessoa
  begin
    insert into public.atleta (fk_pessoa_id_pessoa) values (v_c);
    raise exception 'FALHOU: segundo atleta para a mesma pessoa';
  exception when unique_violation then null;  -- 23505
  end;
  insert into public.competicao (nome_evento, fk_atleta_id_atleta)
  values ('Torneio do currículo', v_atleta);
  insert into public.entidade_desportiva (nome, fk_atleta_id_atleta)
  values ('Clube Paraisense', v_atleta)
  returning id_entdesportiva into v_entidade;
  insert into public.endereco (rua, numero, bairro, cep, cidade, estado_uf,
                               fk_entidade_desportiva_id_entidade_desportiva)
  values ('Rua do Clube', '10', 'Centro', '37950000', 'São Sebastião do Paraíso', 'MG', v_entidade);
  -- a conta fica na pessoa do dependente, com o responsável (A) como titular
  insert into public.dados_bancarios (banco, agencia, conta, fk_pessoa_id_pessoa, fk_titular_id_pessoa)
  values ('Caixa', '0456', '000987654', v_c, 'aaaaaaaa-0000-0000-0000-00000000000a')
  returning id_dadobancario into v_conta;
  -- o pedido nasce Rascunho, sem valor: decidir é da Secretaria (RN12)
  insert into public.auxilio (fk_pessoa_id_pessoa, fk_dados_bancarios_id_dadobancario, status_auxilio, valor_auxilio)
  values (v_c, v_conta, 'Deferido', 999);
  assert (select status_auxilio from public.auxilio where fk_pessoa_id_pessoa = v_c) = 'Rascunho',
    'A conseguiu deferir o pedido do dependente';
  assert (select valor_auxilio from public.auxilio where fk_pessoa_id_pessoa = v_c) is null,
    'A mudou o valor concedido';
  update public.auxilio set valor_auxilio = 500, km_distancia = 10 where fk_pessoa_id_pessoa = v_c;
  assert (select valor_auxilio from public.auxilio where fk_pessoa_id_pessoa = v_c) is null,
    'A mudou o valor concedido';

  begin
    truncate public.pessoa;
    raise exception 'FALHOU: A conseguiu dar TRUNCATE';
  exception when insufficient_privilege then null;
  end;

  raise notice 'A (responsável): OK';
end $$;

-- ------------------------------------------------------------------ B
select set_config('request.jwt.claims',
  '{"sub":"bbbbbbbb-0000-0000-0000-00000000000b","role":"authenticated","aal":"aal1"}', true);
do $$
declare
  v_c uuid := current_setting('teste.dependente')::uuid;
begin
  assert (select count(*) from public.pessoa) = 1, 'B deveria ver só a própria pessoa';
  assert (select count(*) from public.usuario) = 1, 'B deveria ver só o próprio usuario';
  assert (select count(*) from public.dependente) = 0, 'B não deveria ver o dependente de A';
  assert (select count(*) from public.atleta) = 0, 'B não deveria ver o atleta de C';
  assert (select count(*) from public.competicao) = 0, 'B não deveria ver o currículo de C';
  assert (select count(*) from public.dados_bancarios) = 0, 'B não deveria ver a conta de C';
  assert (select count(*) from public.auxilio) = 0, 'B não deveria ver o auxílio de C';

  update public.pessoa set nome = 'Alterado por B' where id_pessoa = v_c;
  assert not found, 'B editou a pessoa de C';
  delete from public.pessoa where id_pessoa = v_c;
  assert not found, 'B apagou a pessoa de C';
  update public.dependente set fk_responsavel_id_usuario = 'bbbbbbbb-0000-0000-0000-00000000000b'
  where fk_pessoa_id_pessoa = v_c;
  assert not found, 'B tomou o dependente de A';

  begin
    insert into public.atleta (fk_pessoa_id_pessoa) values (v_c);
    raise exception 'FALHOU: B criou atleta para C';
  exception when insufficient_privilege then null;
  end;

  raise notice 'B (sem relação): OK';
end $$;

-- ------------------------------------------------------------------ E (menor de idade)
select set_config('request.jwt.claims',
  '{"sub":"eeeeeeee-0000-0000-0000-00000000000e","role":"authenticated","aal":"aal1"}', true);
do $$
begin
  begin
    insert into public.pessoa (id_pessoa, nome, cpf, data_nascimento)
    values ('eeeeeeee-0000-0000-0000-00000000000e', 'Menor E', '00000000868',
            (current_date - interval '15 years')::date);
    raise exception 'FALHOU: menor de 18 anos criou a própria conta';
  exception when invalid_parameter_value then null;  -- 22023
  end;
  assert (select count(*) from public.usuario) = 0, 'o menor ganhou usuario';
  raise notice 'E (menor não cria conta): OK';
end $$;

-- ------------------------------------------------------------------ A: idade, datas, CPF e limite diário
select set_config('request.jwt.claims',
  '{"sub":"aaaaaaaa-0000-0000-0000-00000000000a","role":"authenticated","aal":"aal1"}', true);
do $$
declare
  v_c uuid := current_setting('teste.dependente')::uuid;
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_aux bigint;
  v_prest bigint;
  v_d2 uuid;
  v_d3 uuid;
begin
  -- data de nascimento: as regras de idade continuam valendo depois do cadastro
  begin
    update public.pessoa set data_nascimento = '2000-01-01' where id_pessoa = v_c;
    raise exception 'FALHOU: o dependente ficou com 18 anos ou mais';
  exception when invalid_parameter_value then null;
  end;
  update public.pessoa set data_nascimento = (current_date - interval '9 years')::date
  where id_pessoa = v_c;
  assert found, 'A deveria corrigir a data do dependente (continuando menor)';
  begin
    update public.pessoa set data_nascimento = (current_date - interval '10 years')::date
    where id_pessoa = 'aaaaaaaa-0000-0000-0000-00000000000a';
    raise exception 'FALHOU: quem tem conta ficou menor de 18 anos';
  exception when invalid_parameter_value then null;
  end;

  -- datas que só a Secretaria define: o valor enviado é ignorado
  select id_auxilio into v_aux from public.auxilio where fk_pessoa_id_pessoa = v_c;
  assert (select data_requerimento from public.auxilio where id_auxilio = v_aux) = v_hoje,
    'a data do requerimento deveria ser a do cadastro do pedido';
  update public.auxilio set data_requerimento = '2000-01-01' where id_auxilio = v_aux;
  assert (select data_requerimento from public.auxilio where id_auxilio = v_aux) = v_hoje,
    'A antedatou o requerimento';
  insert into public.prestacao_contas (fk_auxilio_id_auxilio, data_limite)
  values (v_aux, '2099-12-31')
  returning id_prestacao_conta into v_prest;
  assert (select data_limite from public.prestacao_contas where id_prestacao_conta = v_prest) is null,
    'A definiu o próprio prazo da prestação de contas';
  perform set_config('teste.prestacao', v_prest::text, true);
  perform set_config('teste.auxilio', v_aux::text, true);

  -- titular da conta: só o atleta ou o responsável por ele (Q33)
  begin
    insert into public.dados_bancarios (banco, agencia, conta, fk_pessoa_id_pessoa, fk_titular_id_pessoa)
    values ('Caixa', '0456', '000111222', v_c, 'bbbbbbbb-0000-0000-0000-00000000000b');
    raise exception 'FALHOU: conta bancária com titular de fora';
  exception when check_violation then null;  -- 23514
  end;

  -- documentos do pedido ficam na pasta do atleta; identidade fica na conta, sem pedido
  insert into public.documento (fk_pessoa_id_pessoa, fk_auxilio_id_auxilio, categoria, caminho)
  values (v_c, v_aux, 'competicao', v_c || '/competicao/00000000-0000-0000-0000-000000000001.pdf');
  begin
    insert into public.documento (fk_pessoa_id_pessoa, fk_auxilio_id_auxilio, categoria, caminho)
    values (v_c, v_aux, 'competicao', 'bbbbbbbb-0000-0000-0000-00000000000b/competicao/x.pdf');
    raise exception 'FALHOU: documento na pasta de outra pessoa';
  exception when check_violation then null;
  end;
  begin
    insert into public.documento (fk_pessoa_id_pessoa, fk_auxilio_id_auxilio, categoria, caminho)
    values (v_c, v_aux, 'rg', v_c || '/rg/x.pdf');
    raise exception 'FALHOU: identidade presa a um pedido';
  exception when check_violation then null;
  end;
  begin
    insert into public.documento (fk_pessoa_id_pessoa, fk_auxilio_id_auxilio, categoria, caminho)
    values (v_c, v_aux, 'comprovante-deposito', v_c || '/deposito/x.pdf');
    raise exception 'FALHOU: atleta enviou o comprovante do depósito';
  exception when insufficient_privilege then null;  -- 42501 (política)
  end;

  -- enviar: Rascunho -> Em análise grava a hora do primeiro envio e a idade (RN03, Q13)
  update public.auxilio set status_auxilio = 'Em análise' where id_auxilio = v_aux;
  assert (select status_auxilio from public.auxilio where id_auxilio = v_aux) = 'Em análise',
    'A deveria conseguir enviar o pedido';
  -- idade em anos completos na data de Brasília (o servidor roda em UTC)
  assert (select a.enviado_em is not null
             and a.idade_no_envio = extract(year from age(v_hoje, p.data_nascimento))
          from public.auxilio a join public.pessoa p on p.id_pessoa = a.fk_pessoa_id_pessoa
          where a.id_auxilio = v_aux),
    'o envio deveria gravar a hora e a idade do atleta';
  assert (select count(*) from public.evento where fk_auxilio_id_auxilio = v_aux) = 2,
    'o envio deveria virar evento na linha do tempo';
  assert (select bool_and(origem = 'Solicitante') from public.evento where fk_auxilio_id_auxilio = v_aux),
    'os eventos de A deveriam vir como Solicitante';
  -- enviado, o pedido trava para o solicitante: nem decidir nem mexer
  update public.auxilio set status_auxilio = 'Deferido' where id_auxilio = v_aux;
  assert (select status_auxilio from public.auxilio where id_auxilio = v_aux) = 'Em análise',
    'A conseguiu deferir o pedido do dependente';
  begin
    perform public.cadastrar_dependente('CPF Errado', '12345678900',
              (current_date - interval '7 years')::date, 'Feminino', 'Pai');
    raise exception 'FALHOU: dependente com CPF inválido';
  exception when check_violation then null;
  end;

  -- no máximo 3 dependentes cadastrados a cada 24 h (C foi o primeiro)
  v_d2 := public.cadastrar_dependente('Dependente 2', '00000000949',
            (current_date - interval '8 years')::date, 'Feminino', 'Pai');
  v_d3 := public.cadastrar_dependente('Dependente 3', '00000001082',
            (current_date - interval '6 years')::date, 'Masculino', 'Pai');
  begin
    perform public.cadastrar_dependente('Dependente 4', '00000001163',
              (current_date - interval '4 years')::date, 'Feminino', 'Pai');
    raise exception 'FALHOU: 4º dependente em 24 h';
  exception when program_limit_exceeded then  -- 54000
    assert sqlerrm like 'Limite de 3 %', 'limite diário com a mensagem errada: ' || sqlerrm;
  end;
  -- apagar e cadastrar de novo continua contando
  delete from public.pessoa where id_pessoa in (v_d2, v_d3);
  assert (select count(*) from public.dependente) = 1, 'A deveria ter só o dependente C';
  begin
    perform public.cadastrar_dependente('Dependente 2 de novo', '00000001830',
              (current_date - interval '8 years')::date, 'Feminino', 'Pai');
    raise exception 'FALHOU: apagar e cadastrar de novo zerou o limite diário';
  exception when program_limit_exceeded then null;
  end;

  raise notice 'A (idade, datas da Secretaria, CPF e limite diário): OK';
end $$;

-- ------------------------------------------------------------------ F (admin) define o prazo
select set_config('request.jwt.claims',
  '{"sub":"ffffffff-0000-0000-0000-00000000000f","role":"authenticated","aal":"aal2"}', true);
do $$
declare
  v_prest bigint := current_setting('teste.prestacao')::bigint;
begin
  update public.prestacao_contas set data_limite = '2099-12-31' where id_prestacao_conta = v_prest;
  assert found, 'o admin deveria encontrar a prestação de contas';
  assert (select data_limite from public.prestacao_contas where id_prestacao_conta = v_prest) = '2099-12-31',
    'o prazo definido pelo admin não ficou gravado';

  -- pedir correções: itens com prazo (Q28) e a situação vai para Pendências
  insert into public.pendencia (fk_auxilio_id_auxilio, item, comentario, prazo)
  values (current_setting('teste.auxilio')::bigint, 'Comprovante da competição', 'Arquivo ilegível', current_date + 5);
  update public.auxilio set status_auxilio = 'Pendências' where id_auxilio = current_setting('teste.auxilio')::bigint;
  assert (select origem from public.evento where fk_auxilio_id_auxilio = current_setting('teste.auxilio')::bigint
          order by id_evento desc limit 1) = 'Secretaria',
    'a correção pedida pela Secretaria deveria aparecer como Secretaria na linha do tempo';
  raise notice 'F (admin define o prazo e pede correção): OK';
end $$;

select set_config('request.jwt.claims',
  '{"sub":"aaaaaaaa-0000-0000-0000-00000000000a","role":"authenticated","aal":"aal1"}', true);
do $$
declare
  v_prest bigint := current_setting('teste.prestacao')::bigint;
begin
  update public.prestacao_contas set data_limite = '2100-01-01' where id_prestacao_conta = v_prest;
  assert (select data_limite from public.prestacao_contas where id_prestacao_conta = v_prest) = '2099-12-31',
    'A mudou o prazo definido pela Secretaria';

  update public.pendencia set comentario = 'Está ótimo', prazo = '2100-01-01', resolvida_em = now()
  where fk_auxilio_id_auxilio = current_setting('teste.auxilio')::bigint;
  assert found, 'A deveria marcar a pendência como resolvida';
  assert (select comentario = 'Arquivo ilegível' and prazo < '2100-01-01' and resolvida_em is not null
          from public.pendencia where fk_auxilio_id_auxilio = current_setting('teste.auxilio')::bigint),
    'A mudou o comentário ou o prazo da Secretaria';

  -- reenviar corrigido mantém a ordem de entrada (RN03)
  perform set_config('teste.enviado', (select enviado_em::text from public.auxilio
                     where id_auxilio = current_setting('teste.auxilio')::bigint), true);
  update public.auxilio set status_auxilio = 'Em análise' where id_auxilio = current_setting('teste.auxilio')::bigint;
  assert (select status_auxilio = 'Em análise' and enviado_em::text = current_setting('teste.enviado')
          from public.auxilio where id_auxilio = current_setting('teste.auxilio')::bigint),
    'o reenvio mudou a ordem de entrada';
  raise notice 'A não muda o prazo, resolve a pendência e reenvia: OK';
end $$;

-- ------------------------------------------------------------------ B: limite de 5 dependentes
-- os 5 vínculos entram como postgres e sem login (não contam no limite diário de B)
reset role;
select set_config('request.jwt.claims', '', true);
insert into public.pessoa (nome, cpf, data_nascimento) values
  ('Filho 1 de B', '00000001244', (current_date - interval '3 years')::date),
  ('Filho 2 de B', '00000001325', (current_date - interval '4 years')::date),
  ('Filho 3 de B', '00000001406', (current_date - interval '5 years')::date),
  ('Filho 4 de B', '00000001597', (current_date - interval '6 years')::date),
  ('Filho 5 de B', '00000001678', (current_date - interval '7 years')::date);
insert into public.dependente (fk_pessoa_id_pessoa, fk_responsavel_id_usuario, vinculo)
select id_pessoa, 'bbbbbbbb-0000-0000-0000-00000000000b', 'Mãe'
from public.pessoa where nome like 'Filho _ de B';

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"bbbbbbbb-0000-0000-0000-00000000000b","role":"authenticated","aal":"aal1"}', true);
do $$
begin
  begin
    perform public.cadastrar_dependente('Filho 6 de B', '00000001759',
              (current_date - interval '2 years')::date, 'Masculino', 'Mãe');
    raise exception 'FALHOU: 6º dependente da mesma conta';
  exception when program_limit_exceeded then
    assert sqlerrm like 'Limite de 5 %', 'limite total com a mensagem errada: ' || sqlerrm;
  end;
  raise notice 'B (limite de 5 dependentes): OK';
end $$;

-- ------------------------------------------------------------------ Storage
-- Os arquivos entram como postgres (o Storage real também grava com outro
-- papel); o teste confere o que cada um enxerga.
reset role;
insert into storage.objects (bucket_id, name) values
  ('documentos', 'aaaaaaaa-0000-0000-0000-00000000000a/rg.pdf'),
  ('documentos', current_setting('teste.dependente') || '/certidao.pdf'),
  ('documentos', 'bbbbbbbb-0000-0000-0000-00000000000b/rg.pdf'),
  ('documentos', 'dddddddd-0000-0000-0000-00000000000d/rg.pdf');

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"aaaaaaaa-0000-0000-0000-00000000000a","role":"authenticated","aal":"aal1"}', true);
do $$
begin
  assert (select count(*) from storage.objects where bucket_id = 'documentos') = 2,
    'A deveria ver os próprios arquivos e os do dependente, e não os de B';
  raise notice 'Storage: OK';
end $$;

select set_config('request.jwt.claims',
  '{"sub":"dddddddd-0000-0000-0000-00000000000d","role":"authenticated","aal":"aal1"}', true);
do $$
begin
  assert (select count(*) from storage.objects where bucket_id = 'documentos') = 1,
    'D deveria ver o arquivo da própria pasta';
end $$;

select set_config('request.jwt.claims',
  '{"sub":"dddddddd-0000-0000-0000-00000000000d","role":"authenticated","aal":"aal1","is_anonymous":true}', true);
do $$
begin
  assert (select count(*) from storage.objects where bucket_id = 'documentos') = 0,
    'login anônimo viu arquivos do bucket documentos';
  begin
    insert into storage.objects (bucket_id, name)
    values ('documentos', 'dddddddd-0000-0000-0000-00000000000d/anonimo.pdf');
    raise exception 'FALHOU: login anônimo enviou arquivo';
  exception when insufficient_privilege then null;
  end;
  raise notice 'Storage (login anônimo): OK';
end $$;

-- ------------------------------------------------------------------ e-mail e exclusão da conta
reset role;
do $$
declare
  v_c uuid := current_setting('teste.dependente')::uuid;
begin
  assert not exists (select 1 from public.usuario where id_usuario = v_c), 'o dependente ganhou login';

  update auth.users set email = 'novo.b@exemplo.com' where id = 'bbbbbbbb-0000-0000-0000-00000000000b';
  assert (select email from public.usuario where id_usuario = 'bbbbbbbb-0000-0000-0000-00000000000b')
         = 'novo.b@exemplo.com',
    'o e-mail do usuario deveria acompanhar o login';

  begin
    delete from auth.users where id = 'aaaaaaaa-0000-0000-0000-00000000000a';
    raise exception 'FALHOU: a conta de A foi excluída com dependente cadastrado';
  exception when foreign_key_violation then null;
  end;

  raise notice 'E-mail e exclusão bloqueada: OK';
end $$;

-- ------------------------------------------------------------------ A remove o dependente
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"aaaaaaaa-0000-0000-0000-00000000000a","role":"authenticated","aal":"aal1"}', true);
do $$
declare
  v_c uuid := current_setting('teste.dependente')::uuid;
begin
  begin
    delete from public.pessoa where id_pessoa = v_c;
    raise exception 'FALHOU: dependente com auxílio foi removido';
  exception when foreign_key_violation then null;  -- auxílio é registro financeiro
  end;
  raise notice 'Remoção bloqueada por auxílio: OK';
end $$;

-- só a Secretaria (ou o backend) apaga auxílio e prestação de contas; aqui o
-- teste faz como postgres
reset role;
delete from public.prestacao_contas
where fk_auxilio_id_auxilio in (select id_auxilio from public.auxilio
                                where fk_pessoa_id_pessoa = current_setting('teste.dependente')::uuid);
delete from public.auxilio where fk_pessoa_id_pessoa = current_setting('teste.dependente')::uuid;

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"aaaaaaaa-0000-0000-0000-00000000000a","role":"authenticated","aal":"aal1"}', true);
do $$
declare
  v_c uuid := current_setting('teste.dependente')::uuid;
begin
  delete from public.pessoa where id_pessoa = v_c;
  assert found, 'A deveria conseguir remover o dependente';
  assert (select count(*) from public.dependente) = 0, 'o vínculo deveria sair junto';
  assert (select count(*) from public.atleta) = 0, 'o atleta deveria sair junto';
  assert (select count(*) from public.competicao) = 0, 'o currículo deveria sair junto';
  assert (select count(*) from public.entidade_desportiva) = 0, 'a entidade deveria sair junto';
  assert (select count(*) from public.dados_bancarios) = 0, 'a conta bancária deveria sair junto';

  delete from public.pessoa where id_pessoa = 'aaaaaaaa-0000-0000-0000-00000000000a';
  assert not found, 'A apagou a própria pessoa pela API (ela só sai junto com a conta)';

  raise notice 'Remoção do dependente: OK';
end $$;

-- ------------------------------------------------------------------ exclusão da conta de A
reset role;
do $$
begin
  delete from auth.users where id = 'aaaaaaaa-0000-0000-0000-00000000000a';
  assert not exists (select 1 from public.usuario where id_usuario = 'aaaaaaaa-0000-0000-0000-00000000000a'),
    'o usuario de A deveria sair com a conta';
  assert not exists (select 1 from public.pessoa where id_pessoa = 'aaaaaaaa-0000-0000-0000-00000000000a'),
    'a pessoa de A deveria sair com a conta';
  raise notice 'Exclusão da conta: OK';
end $$;

-- ------------------------------------------------------------------ visitante sem login
set local role anon;
do $$
begin
  begin
    perform 1 from public.usuario;
    raise exception 'FALHOU: anon leu a tabela usuario';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.pessoa;
    raise exception 'FALHOU: anon leu a tabela pessoa';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.cadastrar_dependente('Visitante', '00000000787', current_date, 'Outro', 'Pai');
    raise exception 'FALHOU: anon chamou o cadastro de dependente';
  exception when insufficient_privilege then null;
  end;
  raise notice 'anon: OK';
end $$;

reset role;
select 'todos os testes passaram' as resultado;

rollback;
