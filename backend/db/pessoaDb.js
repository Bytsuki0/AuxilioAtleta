class PessoaDb {
  // Busca uma pessoa pelo cpf
  static buscarPorCpf(db, cpf) {
    return db
      .from('pessoa')
      .select('id_pessoa')
      .eq('cpf', cpf)
      .maybeSingle();
  }

  // Busca o nome de uma pessoa (com o cliente do usuário, o RLS só deixa ver a própria)
  static buscarNome(db, id) {
    return db
      .from('pessoa')
      .select('nome')
      .eq('id_pessoa', id)
      .maybeSingle();
  }
}

export default PessoaDb;