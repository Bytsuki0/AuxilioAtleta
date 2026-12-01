class NacionalidadeDb {
  // Lista todas as nacionalidades
  static listar(db) {
    return db
      .from('nacionalidade')
      .select('id_nacionalidade, nacionalidade')
      .order('id_nacionalidade');
  }
}

export default NacionalidadeDb;
