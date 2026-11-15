#!/usr/bin/env node
// Database tasks for the Auxílio Atleta prototype. No dependencies: Node 20+.
//
//   npm run db:apply   rebuild schema + functions (ALL DATA LOST), make sure the servidora's login exists
//   npm run db:seed    upload the fictitious example files and insert the 9 fictional requests
//   npm run db:reset   empty every table and the bucket, then seed again (run before and after the pitch)
//
// Uses SUPABASE_ACCESS_TOKEN from .env.local (Management API). That token and the
// service key fetched with it stay on this machine: they are never in the browser bundle.
import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const env = Object.fromEntries(
  readFileSync(join(root, '.env.local'), 'utf8')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#') && l.includes('='))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
)
const need = (k) => {
  if (!env[k]) throw new Error(`Falta ${k} em web/.env.local`)
  return env[k]
}
const REF = need('SUPABASE_PROJECT_REF')
const TOKEN = need('SUPABASE_ACCESS_TOKEN')
const API = need('VITE_SUPABASE_URL')
const BUCKET = 'documentos'
const MGMT = `https://api.supabase.com/v1/projects/${REF}`

const log = (m) => console.log(`· ${m}`)

/** fetch with two retries on network hiccups (seen on this connection). */
async function fetchRetry(url, init, tries = 3) {
  for (let i = 1; ; i++) {
    try {
      return await fetch(url, init)
    } catch (e) {
      if (i >= tries) throw new Error(`sem conexão com ${new URL(url).host}: ${e.cause?.code || e.message}`)
      await new Promise((r) => setTimeout(r, 1500 * i))
    }
  }
}
const file = (name) => readFileSync(join(root, 'supabase', name), 'utf8')
const q = (v) => `'${String(v).replace(/'/g, "''")}'`

/** Runs SQL as postgres. Several statements run as one transaction. */
export async function sql(query, label = 'sql') {
  const res = await fetchRetry(`${MGMT}/database/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query }),
  })
  const text = await res.text()
  if (!res.ok) throw new Error(`${label} falhou (${res.status}): ${text}`)
  return text ? JSON.parse(text) : []
}

let cachedKey
/** The service_role key, fetched on demand and kept only in memory. */
export async function serviceHeaders(extra = {}) {
  if (!cachedKey) {
    const res = await fetchRetry(`${MGMT}/api-keys?reveal=true`, { headers: { Authorization: `Bearer ${TOKEN}` } })
    if (!res.ok) throw new Error(`api-keys falhou (${res.status}): ${await res.text()}`)
    const keys = await res.json()
    cachedKey = keys.find((k) => k.id === 'service_role' || k.name === 'service_role')?.api_key
    if (!cachedKey) throw new Error('Não encontrei a chave service_role do projeto.')
  }
  return { apikey: cachedKey, Authorization: `Bearer ${cachedKey}`, ...extra }
}

async function ensureStaff() {
  const email = need('VITE_DEMO_STAFF_EMAIL')
  const password = need('VITE_DEMO_STAFF_PASSWORD')
  const headers = await serviceHeaders({ 'Content-Type': 'application/json' })
  let id = (await sql(`select id from auth.users where email = ${q(email)}`, 'buscar servidora'))[0]?.id
  if (!id) {
    const res = await fetch(`${API}/auth/v1/admin/users`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ email, password, email_confirm: true }),
    })
    const body = await res.json()
    if (!res.ok) throw new Error(`criar login da servidora falhou (${res.status}): ${JSON.stringify(body)}`)
    id = body.id
    log(`login da servidora criado: ${email}`)
  } else {
    const res = await fetch(`${API}/auth/v1/admin/users/${id}`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ password, email_confirm: true }),
    })
    if (!res.ok) throw new Error(`atualizar login da servidora falhou (${res.status}): ${await res.text()}`)
    log(`login da servidora já existia, senha conferida: ${email}`)
  }
  await sql(`insert into public.staff (user_id) values (${q(id)}) on conflict do nothing`, 'tabela staff')
}

async function uploadSeedFiles() {
  const dir = join(root, 'public', 'exemplos')
  const names = readdirSync(dir).filter((n) => n.endsWith('.jpg'))
  for (const name of names) {
    const res = await fetchRetry(`${API}/storage/v1/object/${BUCKET}/seed/${name}`, {
      method: 'POST',
      headers: await serviceHeaders({ 'Content-Type': 'image/jpeg', 'x-upsert': 'true' }),
      body: readFileSync(join(dir, name)),
    })
    if (!res.ok) throw new Error(`enviar seed/${name} falhou (${res.status}): ${await res.text()}`)
  }
  log(`${names.length} arquivos fictícios enviados para ${BUCKET}/seed/`)
}

/** Direct SQL deletes on storage.objects are blocked by Supabase: remove through the Storage API. */
async function emptyBucket() {
  const rows = await sql(`select name from storage.objects where bucket_id = ${q(BUCKET)}`, 'listar arquivos')
  const names = rows.map((r) => r.name)
  for (let i = 0; i < names.length; i += 200) {
    const res = await fetch(`${API}/storage/v1/object/${BUCKET}`, {
      method: 'DELETE',
      headers: await serviceHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ prefixes: names.slice(i, i + 200) }),
    })
    if (!res.ok) throw new Error(`esvaziar o bucket falhou (${res.status}): ${await res.text()}`)
  }
  log(`bucket ${BUCKET} esvaziado (${names.length} arquivos removidos)`)
}

async function apply() {
  await sql(file('schema.sql'), 'schema.sql')
  log('schema.sql aplicado (tabelas, RLS, bucket)')
  await sql(file('functions.sql'), 'functions.sql')
  log('functions.sql aplicado (regras no servidor)')
  await ensureStaff()
  await sql(`notify pgrst, 'reload schema'`, 'recarregar API')
  log('API recarregada')
}

async function seed() {
  await uploadSeedFiles()
  const rows = await sql(file('seed.sql'), 'seed.sql')
  log(`${rows.length} pedidos fictícios inseridos:`)
  for (const r of rows) console.log(`    ${r.protocol}  ${r.status.padEnd(22)} competição em ${r.competition_start_date}`)
}

async function reset() {
  await sql(file('reset.sql'), 'reset.sql')
  log('tabelas esvaziadas')
  await emptyBucket()
  await seed()
}

const tasks = { apply, seed, reset }
const task = process.argv[2]
if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('db.mjs')) {
  if (!tasks[task]) {
    console.error('uso: node scripts/db.mjs apply | seed | reset')
    process.exit(1)
  }
  try {
    await tasks[task]()
    console.log(`✓ ${task} concluído`)
  } catch (e) {
    console.error(`✗ ${task}: ${e.message}`)
    process.exit(1)
  }
}
