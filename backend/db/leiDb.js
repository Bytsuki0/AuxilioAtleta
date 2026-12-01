class LeiDb {
  // Lista as leis (sem o caminho do arquivo no bucket)
  static listar(db) {
    return db
      .from('lei')
      .select('id_lei, titulo, numero, descricao')
      .order('id_lei');
  }

  // Busca o caminho do PDF de uma lei
  static buscarArquivo(db, id) {
    return db
      .from('lei')
      .select('arquivo_caminho')
      .eq('id_lei', id)
      .maybeSingle();
  }
}

export default LeiDb;
