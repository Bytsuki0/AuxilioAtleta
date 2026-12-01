import { lerMigrationsLocais, lintMigrations } from "./lib/migrations.js";

const migrations = lerMigrationsLocais();
const problemas = lintMigrations(migrations);

if (problemas.length) {
  for (const p of problemas) console.error(`✗ ${p}`);
  process.exit(1);
}
console.log(`✓ ${migrations.length} migration(s) ok.`);
