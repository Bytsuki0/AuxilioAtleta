// Consultas do perfil e dos dependentes. Sempre com o cliente da própria pessoa:
// o RLS só deixa ver e mudar o que é dela e dos dependentes dela.

const CAMPOS_PESSOA =
  'id_pessoa, nome, cpf, data_nascimento, rg, rg_uf, orgao_expedidor, genero, estado_civil, ' +
  'filiacao_mae, filiacao_pai, tempo_residencia, vinculo_empregaticio, ' +
  'fk_escolaridade_id_escolaridade, fk_nacionalidade_id_nacionalidade, termos_aceitos_em';

class PerfilDb {
  static pessoa(db, id) {
    return db.from('pessoa').select(CAMPOS_PESSOA).eq('id_pessoa', id).maybeSingle();
  }

  static email(db, id) {
    return db.from('usuario').select('email').eq('id_usuario', id).maybeSingle();
  }

  static endereco(db, idPessoa) {
    return db
      .from('endereco')
      .select('id_endereco, cep, rua, numero, complemento, bairro, cidade, estado_uf')
      .eq('fk_pessoa_id_pessoa', idPessoa)
      .eq('ativo', true)
      .order('id_endereco', { ascending: false })
      .limit(1)
      .maybeSingle();
  }

  static telefones(db, idPessoa) {
    return db
      .from('telefones')
      .select('id_telefone, telefone_celular, telefone_fixo')
      .eq('fk_pessoa_id_pessoa', idPessoa)
      .order('id_telefone', { ascending: false })
      .limit(1)
      .maybeSingle();
  }

  static atualizarPessoa(db, id, campos) {
    return db.from('pessoa').update(campos).eq('id_pessoa', id).select('id_pessoa').maybeSingle();
  }

  static atualizarEndereco(db, idEndereco, campos) {
    return db.from('endereco').update(campos).eq('id_endereco', idEndereco);
  }

  static inserirEndereco(db, campos) {
    return db.from('endereco').insert(campos);
  }

  static atualizarTelefones(db, idTelefone, campos) {
    return db.from('telefones').update(campos).eq('id_telefone', idTelefone);
  }

  static inserirTelefones(db, campos) {
    return db.from('telefones').insert(campos);
  }

  // ------------------------------------------------------------ dependentes

  static dependentes(db, idResponsavel) {
    return db
      .from('dependente')
      .select('vinculo, pessoa:pessoa!fk_dependente_pessoa(id_pessoa, nome, cpf, data_nascimento, genero, rg, rg_uf)')
      .eq('fk_responsavel_id_usuario', idResponsavel)
      .order('id_dependente');
  }

  static dependente(db, idResponsavel, idPessoa) {
    return db
      .from('dependente')
      .select('id_dependente')
      .eq('fk_responsavel_id_usuario', idResponsavel)
      .eq('fk_pessoa_id_pessoa', idPessoa)
      .maybeSingle();
  }

  static cadastrarDependente(db, p) {
    return db.rpc('cadastrar_dependente', p);
  }

  static atualizarVinculo(db, idPessoa, vinculo) {
    return db.from('dependente').update({ vinculo }).eq('fk_pessoa_id_pessoa', idPessoa);
  }

  static excluirPessoa(db, idPessoa) {
    return db.from('pessoa').delete().eq('id_pessoa', idPessoa).select('id_pessoa').maybeSingle();
  }

  // ------------------------------------------------------------ conta (LGPD)

  /** Tudo o que o RLS deixa a pessoa ver de uma tabela (dela e dos dependentes). */
  static tudo(db, tabela) {
    return db.from(tabela).select('*');
  }

  static contarAuxilios(db) {
    return db.from('auxilio').select('id_auxilio', { count: 'exact', head: true });
  }
}

export default PerfilDb;
