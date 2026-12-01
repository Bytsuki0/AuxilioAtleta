import { carregarDevVars, exigirEnv, COMO_OBTER_TOKEN } from "./env.js";
import { criarManagementApi, projectRefDaUrl } from "./supabase-api.js";

/** Lê .dev.vars + $env: e devolve o cliente da Management API do projeto. */
export function conectarManagementApi() {
  carregarDevVars();
  const url = exigirEnv("SUPABASE_URL");
  const token = exigirEnv("SUPABASE_ACCESS_TOKEN", { comoObter: COMO_OBTER_TOKEN });
  return criarManagementApi({ projectRef: projectRefDaUrl(url), token });
}

export function temFlag(nome, argv = process.argv) {
  return argv.includes(nome);
}
