import fs from "node:fs";
import path from "node:path";
import { PASTA_MIGRATIONS, slug, versaoAgora } from "./lib/migrations.js";

const nome = slug(process.argv.slice(2).join(" "));
if (!nome) {
  console.error("Uso: npm run migrate:new -- descricao_da_mudanca");
  process.exit(1);
}

fs.mkdirSync(PASTA_MIGRATIONS, { recursive: true });
const arquivo = path.join(PASTA_MIGRATIONS, `${versaoAgora()}_${nome}.sql`);

fs.writeFileSync(
  arquivo,
  `-- ${nome.replace(/_/g, " ")}
--
-- Este arquivo roda numa transação só: se algo falhar, nada é aplicado.
-- Não use BEGIN/COMMIT. Depois de aplicada (npm run migrate), NÃO edite
-- esta migration: crie outra.

`,
  "utf8"
);

console.log(`Criada: ${path.relative(process.cwd(), arquivo)}`);
