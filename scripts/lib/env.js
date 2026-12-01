import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

/**
 * Variáveis SENSÍVEIS: nunca são lidas de arquivo. Só valem se vierem do
 * terminal, por exemplo no PowerShell:
 *
 *   $env:SUPABASE_ACCESS_TOKEN = "sbp_..."
 *   $env:SUPABASE_SECRET_KEY   = "sb_secret_..."
 *
 * Se alguém colocar uma delas no .dev.vars, o carregador ignora e avisa.
 */
export const VARIAVEIS_SENSIVEIS = [
  "SUPABASE_ACCESS_TOKEN",
  "SUPABASE_SECRET_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "SUPABASE_DB_PASSWORD",
  "TURNSTILE_SECRET_KEY",
  "BREVO_API_KEY",
  "PRAZOS_SEGREDO",
];


export function parseArquivoEnv(conteudo) {
  const valores = {};
  for (const bruta of conteudo.split(/\r?\n/)) {
    const linha = bruta.trim();
    if (!linha || linha.startsWith("#")) continue;
    const igual = linha.indexOf("=");
    if (igual === -1) continue;
    const chave = linha.slice(0, igual).trim();
    let valor = linha.slice(igual + 1).trim();
    if (
      valor.length >= 2 &&
      ((valor.startsWith('"') && valor.endsWith('"')) ||
        (valor.startsWith("'") && valor.endsWith("'")))
    ) {
      valor = valor.slice(1, -1);
    }
    valores[chave] = valor;
  }
  return valores;
}


export function carregarDevVars({ arquivo = path.join(RAIZ, ".dev.vars"), env = process.env, avisar = console.warn } = {}) {
  if (!fs.existsSync(arquivo)) return;
  const valores = parseArquivoEnv(fs.readFileSync(arquivo, "utf8"));
  for (const [chave, valor] of Object.entries(valores)) {
    if (VARIAVEIS_SENSIVEIS.includes(chave)) {
      avisar(
        `AVISO: ${chave} está no ${path.basename(arquivo)} e foi IGNORADA. ` +
          `Apague a linha do arquivo e defina no terminal: $env:${chave} = "..."`
      );
      continue;
    }
    if (!(chave in env)) env[chave] = valor;
  }
}

export function exigirEnv(nome, { comoObter } = {}) {
  const valor = (process.env[nome] || "").trim();
  if (valor) return valor;
  console.error(`ERRO: a variável ${nome} não está definida.`);
  if (VARIAVEIS_SENSIVEIS.includes(nome)) {
    console.error(`Defina no terminal (PowerShell), na mesma janela em que vai rodar o comando:`);
    console.error(`  $env:${nome} = "..."`);
  } else {
    console.error(`Coloque no arquivo .dev.vars (veja .dev.vars.example).`);
  }
  if (comoObter) console.error(comoObter);
  process.exit(1);
}

export const COMO_OBTER_TOKEN =
  "Gere o token em https://supabase.com/dashboard/account/tokens (sua conta precisa ser membro da organização dona do projeto).";
