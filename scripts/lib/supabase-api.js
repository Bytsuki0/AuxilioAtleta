/**
 * Cliente mínimo da Management API do Supabase (api.supabase.com).
 *
 * Autentica só com o Personal Access Token (SUPABASE_ACCESS_TOKEN): não
 * precisa de senha do banco, de Docker nem da CLI do Supabase.
 */

const API_BASE = "https://api.supabase.com/v1";

export class ErroManagementApi extends Error {
  constructor(status, corpo) {
    let mensagem = corpo;
    try {
      const json = JSON.parse(corpo);
      mensagem = json.message || json.error || corpo;
    } catch {
      /* corpo não é JSON */
    }
    super(`HTTP ${status}: ${mensagem}`);
    this.status = status;
    this.corpo = corpo;
  }
}

/** "https://abcd.supabase.co" -> "abcd" */
export function projectRefDaUrl(url) {
  const match = /^https:\/\/([a-z0-9]+)\.supabase\.(co|in)\/?$/i.exec((url || "").trim());
  if (!match) {
    throw new Error(`SUPABASE_URL inválida: "${url}". Esperado algo como https://xxxx.supabase.co`);
  }
  return match[1].toLowerCase();
}

export function criarManagementApi({ projectRef, token, fetchImpl = globalThis.fetch }) {
  async function chamar(caminho, { method = "GET", body } = {}) {
    const res = await fetchImpl(`${API_BASE}${caminho}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const texto = await res.text();
    if (!res.ok) throw new ErroManagementApi(res.status, texto);
    return texto ? JSON.parse(texto) : null;
  }

  return {
    projectRef,

    /**
     * Roda SQL no banco como `postgres`. Vários comandos num mesmo texto
     * rodam numa única transação implícita: ou tudo é aplicado, ou nada.
     * Devolve as linhas do último comando.
     */
    async query(sql) {
      const linhas = await chamar(`/projects/${projectRef}/database/query`, {
        method: "POST",
        body: { query: sql },
      });
      return Array.isArray(linhas) ? linhas : [];
    },

    async recarregarSchemaPostgrest() {
      await chamar(`/projects/${projectRef}/postgrest/reload`, { method: "POST" }).catch(() => {
      });
    },

    async tiposTypescript(schemas = ["public"]) {
      const { types } = await chamar(
        `/projects/${projectRef}/types/typescript?included_schemas=${encodeURIComponent(schemas.join(","))}`
      );
      return types;
    },

    async listarSnippets() {
      const todos = [];
      let cursor;
      do {
        const params = new URLSearchParams({ project_ref: projectRef, limit: "100" });
        if (cursor) params.set("cursor", cursor);
        const pagina = await chamar(`/snippets?${params}`);
        todos.push(...(pagina?.data || []));
        cursor = pagina?.cursor;
      } while (cursor);
      return todos;
    },

    async lerSnippet(id) {
      return chamar(`/snippets/${encodeURIComponent(id)}`);
    },
  };
}
