#!/usr/bin/env node
/**
 * `npm run dev`: sobe o `wrangler pages dev` e repassa as chaves sensíveis
 * definidas no terminal ($env:...) como bindings — assim elas nunca
 * precisam ficar gravadas no .dev.vars.
 *
 *   $env:SUPABASE_SECRET_KEY = "sb_secret_..."   # opcional
 *   npm run dev
 */

import { spawn } from "node:child_process";
import { carregarDevVars } from "./lib/env.js";

const REPASSAR = ["SUPABASE_SECRET_KEY", "TURNSTILE_SECRET_KEY", "BREVO_API_KEY", "AVISOS_REMETENTE", "PRAZOS_SEGREDO"];

// Só para avisar se alguém gravou uma chave sensível no .dev.vars.
carregarDevVars({ env: {} });

const args = ["wrangler", "pages", "dev", ...process.argv.slice(2)];
for (const nome of REPASSAR) {
  const valor = process.env[nome];
  if (valor) {
    args.push("--binding", `${nome}=${valor}`);
    console.log(`→ ${nome} repassada do terminal`);
  }
}

const filho = spawn("npx", args, { stdio: "inherit", shell: process.platform === "win32" });
filho.on("exit", (codigo) => process.exit(codigo ?? 0));
