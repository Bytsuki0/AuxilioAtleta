#!/usr/bin/env node
// Test helper: drives fictitious requests through the SAME public API the app uses
// (publishable key as the athlete, the demo staff login as the servidora).
//
//   node scripts/make-request.mjs create --state <state> [--minor] [--days 60]
//        state: enviado | em_analise | pendente_correcao | apto | deferido | indeferido | aguardando_prestacao | prestacao_entregue
//   node scripts/make-request.mjs override "motivo da liberação"        -> code + /pedido?liberacao=CODE
//   node scripts/make-request.mjs resend <token> <doc_type>             -> athlete re-sends a rejected document (good example file)
//   node scripts/make-request.mjs review <request_id> <doc_type> accept|reject ["motivo"]
//   node scripts/make-request.mjs advance <request_id> deferir|indeferir|fim|entregue ["motivo"]
//
// `--state X` without a subcommand also works (same as `create`). Everything it makes is fictitious; `npm run db:reset` wipes it.
import { createClient } from '@supabase/supabase-js'
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const env = Object.fromEntries(
  readFileSync(join(root, '.env.local'), 'utf8')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#') && l.includes('='))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
)
const URL_ = env.VITE_SUPABASE_URL
const KEY = env.VITE_SUPABASE_PUBLISHABLE_KEY
const opts = { auth: { persistSession: false, autoRefreshToken: false } }
const athlete = createClient(URL_, KEY, opts)

let staffClient
async function staff() {
  if (staffClient) return staffClient
  staffClient = createClient(URL_, KEY, opts)
  const { error } = await staffClient.auth.signInWithPassword({
    email: env.VITE_DEMO_STAFF_EMAIL,
    password: env.VITE_DEMO_STAFF_PASSWORD,
  })
  if (error) throw new Error('staff login failed: ' + error.message)
  return staffClient
}

async function rpc(client, fn, args) {
  const { data, error } = await client.rpc(fn, args)
  if (error) throw new Error(`${fn}: ${error.message}${error.hint ? ` [${error.hint}]` : ''}`)
  return data
}

const todaySP = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
const addDays = (iso, n) => {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10)
}
function cpf() {
  const n = Array.from({ length: 9 }, () => Math.floor(Math.random() * 10))
  const dig = (a) => {
    const r = (a.reduce((s, v, i) => s + v * (a.length + 1 - i), 0) * 10) % 11
    return r === 10 ? 0 : r
  }
  const d1 = dig(n)
  return [...n, d1, dig([...n, d1])].join('')
}

const ADULT = ['rg_atleta', 'cpf_atleta', 'comprovante_residencia']
const MINOR = [...ADULT, 'rg_responsavel', 'cpf_responsavel', 'termo_consentimento']

async function upload(folder, type, file = `${type}.jpg`) {
  const path = `${folder}/${type}-${Date.now()}.jpg`
  const blob = new Blob([readFileSync(join(root, 'public', 'exemplos', file))], { type: 'image/jpeg' })
  const { error } = await athlete.storage.from('documentos').upload(path, blob, { contentType: 'image/jpeg', upsert: false })
  if (error) throw new Error(`upload ${type}: ${error.message}`)
  return path
}

async function findId(protocol) {
  const list = await rpc(await staff(), 'admin_list_requests')
  const row = list.find((r) => r.protocol === protocol)
  if (!row) throw new Error('request not found in the queue: ' + protocol)
  return row.id
}

async function create({ state = 'enviado', minor = false, days = 60 }) {
  const folder = randomUUID()
  const types = minor ? MINOR : ADULT
  const documents = []
  for (const type of types) {
    // the adult's proof of address is the OLD one, like in the demo
    const file = type === 'comprovante_residencia' ? 'comprovante_residencia_antigo.jpg' : `${type}.jpg`
    documents.push({ type, storage_path: await upload(folder, type, file) })
  }
  const start = addDays(todaySP(), Number(days))
  const tag = Math.random().toString(36).slice(2, 6)
  const payload = {
    competition: {
      name: minor ? 'Copa Minas de Natação Infantojuvenil' : 'Campeonato Mineiro de Atletismo Sub-23',
      city: minor ? 'Uberlândia' : 'Belo Horizonte',
      start_date: start,
      end_date: addDays(start, 2),
    },
    athlete: {
      name: minor ? `Lívia Souza Ferreira (teste ${tag})` : `Pedro Henrique Alves (teste ${tag})`,
      cpf: cpf(),
      birth_date: minor ? '2011-08-22' : '2005-03-14',
      sex: minor ? 'Feminino' : 'Masculino',
      education: null,
      nationality: 'Brasileira',
      race: null,
      address: 'Rua das Acácias, 120 · Vila Esperança',
      city: 'São Sebastião do Paraíso',
      phone: '(35) 99999-0142',
      email: minor ? 'marta.ferreira@exemplo.com' : 'pedro.alves@exemplo.com',
      sport: minor ? 'Natação' : 'Atletismo',
    },
    guardian: minor
      ? { name: 'Marta Souza Ferreira', cpf: cpf(), email: 'marta.ferreira@exemplo.com', phone: '(35) 99999-0177' }
      : null,
    documents,
  }
  const res = await rpc(athlete, 'submit_request', { payload })
  const id = await findId(res.protocol)
  const s = await staff()
  const order = ['enviado', 'em_analise', 'pendente_correcao', 'apto', 'deferido', 'indeferido', 'aguardando_prestacao', 'prestacao_entregue']
  if (!order.includes(state)) throw new Error('unknown state: ' + state)

  if (state !== 'enviado') {
    let detail = await rpc(s, 'admin_open_request', { p_id: id })
    if (state !== 'em_analise') {
      for (const doc of detail.documents) {
        const reject = state === 'pendente_correcao' && doc.type === 'comprovante_residencia'
        detail = await rpc(s, 'admin_review_document', {
          p_document_id: doc.id,
          p_accept: !reject,
          p_reason: reject ? 'O comprovante de residência é antigo. Envie um mais recente.' : null,
        })
      }
      if (['deferido', 'aguardando_prestacao', 'prestacao_entregue'].includes(state))
        await rpc(s, 'admin_decide', { p_id: id, p_decision: 'deferido', p_reason: null })
      if (state === 'indeferido')
        await rpc(s, 'admin_decide', { p_id: id, p_decision: 'indeferido', p_reason: 'Competição fora do calendário oficial da modalidade.' })
      if (['aguardando_prestacao', 'prestacao_entregue'].includes(state)) await rpc(s, 'admin_simulate_competition_end', { p_id: id })
      if (state === 'prestacao_entregue') await rpc(s, 'admin_mark_accountability_delivered', { p_id: id })
    }
  }
  const final = await rpc(athlete, 'get_request_by_token', { p_token: res.access_token })
  return {
    protocol: res.protocol,
    id,
    token: res.access_token,
    status: final.status,
    athlete_page: `http://localhost:3000/p/${res.access_token}`,
    admin_page: `http://localhost:3000/admin/pedido/${id}`,
  }
}

const args = process.argv.slice(2)
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`)
  return i === -1 ? fallback : args[i + 1]
}
const cmd = args[0]?.startsWith('--') || !args[0] ? 'create' : args[0]

try {
  let out
  if (cmd === 'create') {
    out = await create({ state: flag('state', 'enviado'), minor: args.includes('--minor'), days: flag('days', 60) })
  } else if (cmd === 'override') {
    const o = await rpc(await staff(), 'admin_create_override', { p_reason: args[1] || 'Convocação chegou depois do prazo.' })
    out = { ...o, form_link: `http://localhost:3000/pedido?liberacao=${o.code}` }
  } else if (cmd === 'resend') {
    const [, token, type] = args
    const path = await upload(randomUUID(), type)
    const r = await rpc(athlete, 'replace_document', { p_token: token, p_type: type, p_storage_path: path })
    out = { protocol: r.protocol, status: r.status, documents: r.documents.map((d) => `${d.type}:${d.status}:v${d.version}`) }
  } else if (cmd === 'review') {
    const [, id, type, verdict, reason] = args
    const s = await staff()
    const detail = await rpc(s, 'admin_open_request', { p_id: id })
    const doc = detail.documents.find((d) => d.type === type)
    if (!doc) throw new Error('document type not in this request: ' + type)
    const r = await rpc(s, 'admin_review_document', {
      p_document_id: doc.id,
      p_accept: verdict === 'accept',
      p_reason: verdict === 'accept' ? null : reason || 'A foto está ilegível. Tire outra, mais nítida.',
    })
    out = { protocol: r.protocol, status: r.status, documents: r.documents.map((d) => `${d.type}:${d.status}`) }
  } else if (cmd === 'advance') {
    const [, id, action, reason] = args
    const s = await staff()
    const map = {
      deferir: ['admin_decide', { p_id: id, p_decision: 'deferido', p_reason: null }],
      indeferir: ['admin_decide', { p_id: id, p_decision: 'indeferido', p_reason: reason || 'Competição fora do calendário oficial da modalidade.' }],
      fim: ['admin_simulate_competition_end', { p_id: id }],
      entregue: ['admin_mark_accountability_delivered', { p_id: id }],
    }
    if (!map[action]) throw new Error('unknown action: ' + action)
    const r = await rpc(s, ...map[action])
    out = { protocol: r.protocol, status: r.status }
  } else {
    throw new Error('unknown command: ' + cmd)
  }
  console.log(JSON.stringify(out, null, 2))
} catch (e) {
  console.error('FAILED:', e.message)
  process.exit(1)
}
