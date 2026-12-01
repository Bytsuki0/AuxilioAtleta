class UsuarioDb {
  // Busca um usuário pelo e-mail
  static buscarPorEmail(db, email) {
    return db
      .from('usuario')
      .select('id_usuario')
      .eq('email', email)
      .maybeSingle();
  }
}

export default UsuarioDb;