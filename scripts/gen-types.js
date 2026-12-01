import fs from "node:fs";
import path from "node:path";
import { conectarManagementApi } from "./lib/contexto.js";
import { RAIZ } from "./lib/env.js";

const ARQUIVO = path.join(RAIZ, "backend", "db", "database.types.ts");

async function main() {
  const api = conectarManagementApi();
  const tipos = await api.tiposTypescript(["public"]);
  if (!tipos?.includes("Database")) throw new Error("a API não devolveu os tipos.");

  fs.writeFileSync(
    ARQUIVO,
    "// Gerado por `npm run gen:types` a partir do banco. NÃO editar à mão.\n\n" + tipos,
    "utf8"
  );
  console.log(`✓ ${path.relative(process.cwd(), ARQUIVO)}`);
}

main().catch((erro) => {
  console.error(`\nFalhou: ${erro.message}`);
  process.exit(1);
});
