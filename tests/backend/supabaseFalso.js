// Supabase falso em memória para testar serviços pela interface deles, sem rede.
// Cobre o que os serviços usam: from().select/insert/update/delete com eq, neq,
// is, in, not, order, limit, maybeSingle, single e { count, head }; e o Storage.
// Não roda triggers nem RLS: isso é testado no PGlite (tests/db/rls.test.js).

const CHAVES = {
  auxilio: "id_auxilio", atleta: "id_atleta", competicao: "id_competicao", documento: "id_documento",
  entidade_desportiva: "id_entdesportiva", dados_bancarios: "id_dadobancario", dependente: "id_dependente",
  pendencia: "id_pendencia", comprovante: "id_comprovante", prestacao_contas: "id_prestacao_conta",
};

// valores padrão das colunas, como o banco
const PADROES = { auxilio: { status_auxilio: "Rascunho" }, comprovante: { status_comprovante: "Pendente" }, prestacao_contas: { status_prestacao_contas: "Pendente" } };

export function supabaseFalso(tabelas, { falhaInsert = false } = {}) {
  const arquivos = new Map();
  let proximo = 1000;

  const consulta = (nome) => {
    let op = "select", dados = null, unica = null, contar = false, limite = null;
    const filtros = [];
    const q = {
      select(_c, opcoes) { if (opcoes?.count) contar = true; return q; },
      eq(c, v) { filtros.push((l) => l[c] === v); return q; },
      neq(c, v) { filtros.push((l) => l[c] !== v); return q; },
      is(c, v) { filtros.push((l) => (l[c] ?? null) === v); return q; },
      in(c, vs) { filtros.push((l) => vs.includes(l[c])); return q; },
      not(c, _op, v) { filtros.push((l) => (l[c] ?? null) !== v); return q; },
      order() { return q; },
      limit(n) { limite = n; return q; },
      insert(d) { op = "insert"; dados = d; return q; },
      update(d) { op = "update"; dados = d; return q; },
      delete() { op = "delete"; return q; },
      single() { unica = "single"; return q; },
      maybeSingle() { unica = "maybe"; return q; },
      then(ok, nok) { return Promise.resolve(executar()).then(ok, nok); },
    };
    function executar() {
      tabelas[nome] ??= [];
      if (op === "insert") {
        if (falhaInsert) return { data: null, error: { code: "42501", message: "new row violates row-level security policy" } };
        const chave = CHAVES[nome];
        const nova = (d) => ({ ...(chave ? { [chave]: proximo++ } : {}), ...(PADROES[nome] ?? {}), enviado_em: "2026-12-01T00:00:00Z", ...d });
        const linhas = (Array.isArray(dados) ? dados : [dados]).map(nova);
        tabelas[nome].push(...linhas);
        return { data: Array.isArray(dados) ? linhas : linhas[0], error: null };
      }
      let achadas = tabelas[nome].filter((l) => filtros.every((f) => f(l)));
      if (op === "update") { achadas.forEach((l) => Object.assign(l, dados)); return { data: null, error: null }; }
      if (op === "delete") { tabelas[nome] = tabelas[nome].filter((l) => !achadas.includes(l)); return { data: null, error: null }; }
      if (contar) return { data: null, count: achadas.length, error: null };
      if (limite) achadas = achadas.slice(0, limite);
      if (unica) return { data: achadas[0] ?? null, error: null };
      return { data: achadas, error: null };
    }
    return q;
  };

  return {
    arquivos,
    from: (nome) => consulta(nome),
    storage: {
      from: () => ({
        async upload(caminho, bytes) { arquivos.set(caminho, bytes); return { error: null }; },
        async download(caminho) {
          if (!arquivos.has(caminho)) return { data: null, error: { status: 404 } };
          const b = arquivos.get(caminho);
          return { data: { arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) }, error: null };
        },
        async remove(caminhos) { caminhos.forEach((c) => arquivos.delete(c)); return { error: null }; },
      }),
    },
  };
}
