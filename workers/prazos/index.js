// Job diário do Auxílio Atleta (D5): chama a API do site uma vez por dia.
// Segredos (wrangler secret put, nunca em arquivo): PRAZOS_SEGREDO (o mesmo do
// Pages) e SITE_URL vem do wrangler.toml.
export default {
  async scheduled(_evento, env, ctx) {
    ctx.waitUntil(rodar(env));
  },
  // GET manual não roda nada: só o cron chama
  async fetch() {
    return new Response('Job diário do Auxílio Atleta. Roda pelo Cron Trigger.', { status: 200 });
  },
};

async function rodar(env) {
  const r = await fetch(`${env.SITE_URL.replace(/\/$/, '')}/api/interno/prazos`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.PRAZOS_SEGREDO}` },
  });
  const corpo = await r.text();
  if (!r.ok) throw new Error(`prazos: ${r.status} ${corpo.slice(0, 200)}`);
  console.log('[prazos]', corpo.slice(0, 500));
}
