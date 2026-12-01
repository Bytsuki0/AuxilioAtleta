class EscolaridadeDb {
  // Lista todas as escolaridades
  static listar(db) {
    return db
      .from('escolaridade')
      .select('*')
      .order('id_escolaridade');
  }

  // Busca uma escolaridade por id
  static buscar(db, id) {
    return db
      .from('escolaridade')
      .select('*')
      .eq('id_escolaridade', id)
      .maybeSingle();
  }

  // Insere uma nova escolaridade
  static inserir(db, { descricao }) {
    return db
      .from('escolaridade')
      .insert({ descricao })
      .select()
      .single();
  }

  // Atualiza uma escolaridade existente 
  static atualizar(db, id, { descricao }) {
    return db
      .from('escolaridade')
      .update({ descricao })
      .eq('id_escolaridade', id)
      .select()
      .maybeSingle();
  }

  // Remove uma escolaridade por id
  static excluir(db, id) {
    return db
      .from('escolaridade')
      .delete()
      .eq('id_escolaridade', id)
      .select()
      .maybeSingle();
  }
}

export default EscolaridadeDb;