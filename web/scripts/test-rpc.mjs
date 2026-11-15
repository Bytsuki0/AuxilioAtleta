#!/usr/bin/env node
// Acceptance test of the server rules, over the real HTTP API:
// the publishable key as the athlete (no login) and the demo login as the servidora.
//   npm run test:rpc
// It creates fictitious requests marked "(teste rpc)" and removes them at the end; the seed stays untouched.
import { createClient } from '@supabase/supabase-js'
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { serviceHeaders, sql } from './db.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const env = Object.fromEntries(
  readFileSync(join(root, '.env.local'), 'utf8').split(/\r?\n/).map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#') && l.includes('='))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
)
const API = env.VITE_SUPABASE_URL
const opts = { auth: { persistSession: false, autoRefreshToken: false } }
const anon = createClient(API, env.VITE_SUPABASE_PUBLISHABLE_KEY, opts)
const staff = createClient(API, env.VITE_SUPABASE_PUBLISHABLE_KEY, opts)

let passed = 0
const failures = []
const uploaded = []
function ok(name, cond, detail = '') {
  if (cond) { passed++; console.log(`  ✓ ${name}`) }
  else { failures.push(name); console.log(`  ✗ ${name}${detail ? '  → ' + detail : ''}`) }
}
const section = (t) => console.log(`\n${t}`)

/** Calls an RPC and returns { data, code, message } without throwing. */
async function call(client, fn, args) {
  const { data, error } = await client.rpc(fn, args)
  return { data, code: error ? error.hint || error.code : null, message: error?.message ?? '' }
}
async function expectError(name, client, fn, args, code) {
  const r = await call(client, fn, args)
  ok(`${name} → ${code}`, r.code === code, `got ${r.code ?? 'success'}: ${r.message}`)
  return r
}

const todaySP = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
const addDays = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10) }
const ddmm = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`
function cpf() {
  const n = Array.from({ length: 9 }, () => Math.floor(Math.random() * 10))
  const dig = (a) => { const r = (a.reduce((s, v, i) => s + v * (a.length + 1 - i), 0) * 10) % 11; return r === 10 ? 0 : r }
  const d1 = dig(n)
  return [...n, d1, dig([...n, d1])].join('')
}

const ADULT = ['rg_atleta', 'cpf_atleta', 'comprovante_residencia']
const MINOR = [...ADULT, 'rg_responsavel', 'cpf_responsavel', 'termo_consentimento']
const example = (name) => new Blob([readFileSync(join(root, 'public', 'exemplos', name))], { type: 'image/jpeg' })

async function upload(folder, type) {
  const path = `${folder}/${type}-${Date.now()}.jpg`
  const { error } = await anon.storage.from('documentos').upload(path, example(`${type}.jpg`), { contentType: 'image/jpeg', upsert: false })
  if (error) throw new Error(`upload ${type}: ${error.message}`)
  uploaded.push(path)
  return path
}
async function docsFor(types) {
  const folder = randomUUID()
  const out = []
  for (const type of types) out.push({ type, storage_path: await upload(folder, type) })
  return out
}
function payload({ days = 60, minor = false, documents, over = {} }) {
  const start = addDays(todaySP, days)
  const base = {
    competition: { name: 'Campeonato de Teste', city: 'Belo Horizonte', start_date: start, end_date: addDays(start, 2) },
    athlete: {
      name: `Atleta de Teste (teste rpc)`, cpf: cpf(), birth_date: minor ? addDays(todaySP, -15 * 365) : '2000-01-15',
      sex: null, education: null, nationality: 'Brasileira', race: null,
      address: 'Rua de Teste, 1 · Vila Esperança', city: 'São Sebastião do Paraíso',
      phone: '(35) 99999-0000', email: 'Teste.RPC@Exemplo.com', sport: 'Atletismo',
    },
    guardian: minor ? { name: 'Responsável de Teste', cpf: cpf(), email: 'resp.rpc@exemplo.com', phone: '(35) 99999-0001' } : null,
    documents,
  }
  return {
    ...base, ...over,
    athlete: { ...base.athlete, ...(over.athlete ?? {}) },
    competition: { ...base.competition, ...(over.competition ?? {}) },
  }
}
const submit = (p) => call(anon, 'submit_request', { payload: p })
const byToken = async (token) => (await call(anon, 'get_request_by_token', { p_token: token })).data
async function idOf(protocol) {
  const { data } = await call(staff, 'admin_list_requests')
  return data.find((r) => r.protocol === protocol)?.id
}

try {
  const login = await staff.auth.signInWithPassword({ email: env.VITE_DEMO_STAFF_EMAIL, password: env.VITE_DEMO_STAFF_PASSWORD })
  if (login.error) throw new Error('login da servidora falhou: ' + login.error.message)

  // ---------------------------------------------------------------- demo path
  section('1. Demo path, end to end')
  const adultDocs = await docsFor(ADULT)
  ok('athlete uploads 3 files without logging in', adultDocs.length === 3)
  const sub = await submit(payload({ documents: adultDocs }))
  ok('submit_request returns protocol and token', /^AA-\d{4}-\d{4}$/.test(sub.data?.protocol ?? '') && /^[0-9a-f-]{36}$/.test(sub.data?.access_token ?? ''), sub.message)
  ok('confirmation e-mail is logged with the link placeholder', sub.data?.email?.kind === 'confirmacao' && sub.data.email.body.includes('{{link}}') && sub.data.email.subject === `Pedido ${sub.data.protocol} recebido`)
  ok('e-mail address is normalised to lower case', sub.data?.email?.to_address === 'teste.rpc@exemplo.com')
  const token = sub.data.access_token
  let pub = await byToken(token)
  ok('athlete page shows "enviado"', pub.status === 'enviado' && pub.documents.length === 3 && pub.documents.every((d) => d.status === 'pendente'))
  ok('athlete page carries no CPF, address, phone or file path',
    !JSON.stringify(pub).includes('storage_path') && !('athlete_cpf' in pub) && !('athlete_address' in pub) && !('athlete_phone' in pub))

  const list = (await call(staff, 'admin_list_requests')).data
  const dates = list.map((r) => r.competition_start_date)
  ok('queue is sorted by competition date, nearest first', dates.every((d, i) => i === 0 || dates[i - 1] <= d))
  const mine = list.find((r) => r.protocol === sub.data.protocol)
  ok('queue row has "faltam N dias" and document counts', mine?.days_until_competition === 60 && mine.docs_total === 3 && mine.docs_pending === 3)
  const id = mine.id

  let det = (await call(staff, 'admin_open_request', { p_id: id })).data
  ok('opening it moves to "em_analise"', det.status === 'em_analise')
  const doc = (t) => det.documents.find((d) => d.type === t)
  det = (await call(staff, 'admin_review_document', { p_document_id: doc('rg_atleta').id, p_accept: true })).data
  det = (await call(staff, 'admin_review_document', { p_document_id: doc('cpf_atleta').id, p_accept: true })).data
  ok('still "em_analise" while a document is pending', det.status === 'em_analise')
  await expectError('rejecting without a reason', staff, 'admin_review_document', { p_document_id: doc('comprovante_residencia').id, p_accept: false, p_reason: '  ' }, 'motivo_obrigatorio')
  det = (await call(staff, 'admin_review_document', { p_document_id: doc('comprovante_residencia').id, p_accept: false, p_reason: 'O comprovante é antigo. Envie um mais recente.' })).data
  ok('one rejected → "pendente_correcao"', det.status === 'pendente_correcao')
  const pend = det.emails.at(-1)
  ok('pendência e-mail names the document and the reason',
    pend.kind === 'pendencia' && pend.subject.endsWith('corrija 1 documento') && pend.body.includes('Comprovante de residência: O comprovante é antigo. Envie um mais recente.') && pend.body.includes('Corrija só este documento; o resto do pedido está guardado.'))

  await expectError('athlete cannot replace an accepted document', anon, 'replace_document', { p_token: token, p_type: 'rg_atleta', p_storage_path: adultDocs[0].storage_path }, 'documento_nao_recusado')
  await expectError('replacement must be a real uploaded file', anon, 'replace_document', { p_token: token, p_type: 'comprovante_residencia', p_storage_path: 'nao/existe.jpg' }, 'documento_faltando')
  const newPath = await upload(randomUUID(), 'comprovante_residencia')
  pub = (await call(anon, 'replace_document', { p_token: token, p_type: 'comprovante_residencia', p_storage_path: newPath })).data
  const fixed = pub.documents.find((d) => d.type === 'comprovante_residencia')
  ok('re-upload: document back to "pendente" as version 2, request back to "em_analise"', pub.status === 'em_analise' && fixed.status === 'pendente' && fixed.version === 2 && fixed.rejection_reason === null)
  await expectError('a second replacement is refused', anon, 'replace_document', { p_token: token, p_type: 'comprovante_residencia', p_storage_path: newPath }, 'documento_nao_recusado')

  det = (await call(staff, 'admin_get_request', { p_id: id })).data
  det = (await call(staff, 'admin_review_document', { p_document_id: doc('comprovante_residencia').id, p_accept: true })).data
  ok('all accepted → "apto"', det.status === 'apto')
  await expectError('documents are locked once "apto"', staff, 'admin_review_document', { p_document_id: doc('rg_atleta').id, p_accept: true }, 'transicao_invalida')
  await expectError('indeferir without a reason', staff, 'admin_decide', { p_id: id, p_decision: 'indeferido', p_reason: null }, 'motivo_obrigatorio')
  det = (await call(staff, 'admin_decide', { p_id: id, p_decision: 'deferido' })).data
  ok('deferir → "deferido" + result e-mail', det.status === 'deferido' && det.emails.at(-1).kind === 'resultado' && det.emails.at(-1).subject.endsWith(': deferido'))
  await expectError('cannot decide twice', staff, 'admin_decide', { p_id: id, p_decision: 'deferido' }, 'transicao_invalida')
  det = (await call(staff, 'admin_simulate_competition_end', { p_id: id })).data
  ok('simulated end → "aguardando_prestacao" + reminder e-mail with the due date',
    det.status === 'aguardando_prestacao' && det.emails.at(-1).kind === 'lembrete_prestacao' && det.emails.at(-1).subject === `Prestação de contas até ${ddmm(det.accountability_due_date)}`)
  ok('due date is 3 business days after the competition ends', (() => {
    let d = det.competition_end_date, left = 3
    while (left > 0) { d = addDays(d, 1); const w = new Date(d + 'T12:00:00Z').getUTCDay(); if (w !== 0 && w !== 6) left-- }
    return d === det.accountability_due_date
  })(), `${det.competition_end_date} → ${det.accountability_due_date}`)
  ok('not late while the due date is in the future', det.is_late === false)
  det = (await call(staff, 'admin_mark_accountability_delivered', { p_id: id })).data
  ok('delivered → "prestacao_entregue"', det.status === 'prestacao_entregue' && Boolean(det.accountability_delivered_at))
  const path = det.events.map((e) => e.to_status).join(' > ')
  ok('timeline records every transition', path === 'enviado > em_analise > pendente_correcao > em_analise > apto > deferido > aguardando_prestacao > prestacao_entregue', path)
  ok('four kinds of simulated e-mail were logged', ['confirmacao', 'pendencia', 'resultado', 'lembrete_prestacao'].every((k) => det.emails.some((e) => e.kind === k)))

  // -------------------------------------------------------------------- rules
  section('2. Rules enforced on the server')
  await expectError('invalid CPF', anon, 'submit_request', { payload: payload({ documents: adultDocs, over: { athlete: { cpf: '111.111.111-11' } } }) }, 'cpf_invalido')
  await expectError('CPF with a wrong check digit', anon, 'submit_request', { payload: payload({ documents: adultDocs, over: { athlete: { cpf: '529.982.247-26' } } }) }, 'cpf_invalido')
  const late = await expectError('competition in 30 days (too late)', anon, 'submit_request', { payload: payload({ days: 30, documents: adultDocs }) }, 'fora_da_janela')
  ok('the message gives the allowed dates', late.message.includes(`de ${ddmm(addDays(todaySP, 30 - 90))} a ${ddmm(addDays(todaySP, 30 - 45))}`), late.message)
  await expectError('competition in 120 days (too early)', anon, 'submit_request', { payload: payload({ days: 120, documents: adultDocs }) }, 'fora_da_janela')
  await expectError('competition in 44 days (one day too late)', anon, 'submit_request', { payload: payload({ days: 44, documents: adultDocs }) }, 'fora_da_janela')
  await expectError('competition in 91 days (one day too early)', anon, 'submit_request', { payload: payload({ days: 91, documents: adultDocs }) }, 'fora_da_janela')
  const at45 = await submit(payload({ days: 45, documents: await docsFor(ADULT) }))
  ok('exactly 45 days before is allowed', Boolean(at45.data?.protocol), at45.message)
  const at90 = await submit(payload({ days: 90, documents: await docsFor(ADULT) }))
  ok('exactly 90 days before is allowed', Boolean(at90.data?.protocol), at90.message)
  await expectError('missing a document', anon, 'submit_request', { payload: payload({ documents: adultDocs.slice(0, 2) }) }, 'documento_faltando')
  await expectError('a document path that was never uploaded', anon, 'submit_request', { payload: payload({ documents: [...adultDocs.slice(0, 2), { type: 'comprovante_residencia', storage_path: 'x/y.jpg' }] }) }, 'documento_faltando')
  await expectError('a required field left empty', anon, 'submit_request', { payload: payload({ documents: adultDocs, over: { athlete: { name: '   ' } } }) }, 'campo_obrigatorio')
  await expectError('competition ends before it starts', anon, 'submit_request', { payload: payload({ documents: adultDocs, over: { competition: { end_date: addDays(todaySP, 50) } } }) }, 'datas_invalidas')
  await expectError('minor without a responsible person', anon, 'submit_request', { payload: { ...payload({ minor: true, documents: adultDocs }), guardian: null } }, 'responsavel_obrigatorio')
  await expectError('minor: invalid CPF of the responsible person', anon, 'submit_request', { payload: { ...payload({ minor: true, documents: adultDocs }), guardian: { name: 'R', cpf: '123', email: 'r@exemplo.com', phone: '1' } } }, 'cpf_responsavel_invalido')
  const minorDocs = await docsFor(MINOR)
  await expectError('minor without the consent form', anon, 'submit_request', { payload: payload({ minor: true, documents: minorDocs.slice(0, 5) }) }, 'documento_faltando')
  const minorSub = await submit(payload({ minor: true, documents: minorDocs }))
  const minorPub = minorSub.data ? await byToken(minorSub.data.access_token) : null
  ok('a complete minor request is accepted with 6 documents', minorSub.data?.is_minor === true && minorPub?.documents.length === 6, minorSub.message)
  ok('for a minor, the e-mails go to the responsible person', minorSub.data?.email?.to_address === 'resp.rpc@exemplo.com' && minorSub.data.email.body.startsWith('Olá, Responsável!'))
  const adultAsMinorFlag = await submit(payload({ documents: await docsFor(ADULT), over: { is_minor: true } }))
  ok('"is_minor" is computed by the server, never taken from the client', adultAsMinorFlag.data?.is_minor === false, adultAsMinorFlag.message)

  section('3. Window override (liberação)')
  const ov = await call(staff, 'admin_create_override', { p_reason: 'teste rpc: convocação atrasada' })
  ok('servidora creates a code', /^[A-HJ-NP-Z2-9]{8}$/.test(ov.data?.code ?? ''), ov.message || ov.data?.code)
  await expectError('creating a code needs a reason', staff, 'admin_create_override', { p_reason: '' }, 'motivo_obrigatorio')
  ok('the code checks as valid', (await call(anon, 'check_override_code', { p_code: ' ' + ov.data.code.toLowerCase() + ' ' })).data?.valid === true)
  await expectError('a made-up code is refused', anon, 'submit_request', { payload: { ...payload({ days: 30, documents: adultDocs }), override_code: 'ZZZZ9999' } }, 'liberacao_invalida')
  const ovSub = await submit({ ...payload({ days: 30, documents: await docsFor(ADULT) }), override_code: ov.data.code })
  ok('with the code, a request 30 days ahead is accepted', Boolean(ovSub.data?.protocol), ovSub.message)
  const ovDet = (await call(staff, 'admin_get_request', { p_id: await idOf(ovSub.data.protocol) })).data
  ok('the request records the override and its reason', ovDet.window_override === true && ovDet.override_reason === 'teste rpc: convocação atrasada')
  await expectError('the code cannot be used twice', anon, 'submit_request', { payload: { ...payload({ days: 30, documents: adultDocs }), override_code: ov.data.code } }, 'liberacao_invalida')
  ok('a used code checks as invalid', (await call(anon, 'check_override_code', { p_code: ov.data.code })).data?.valid === false)
  const ovList = (await call(staff, 'admin_list_overrides')).data
  ok('the list shows which request used the code', ovList.find((o) => o.code === ov.data.code)?.used_by_protocol === ovSub.data.protocol)
  await expectError('deciding a request that is not "apto"', staff, 'admin_decide', { p_id: await idOf(at45.data.protocol), p_decision: 'deferido' }, 'transicao_invalida')
  await expectError('simulating the end of a request that is not "deferido"', staff, 'admin_simulate_competition_end', { p_id: await idOf(at45.data.protocol) }, 'transicao_invalida')

  // ------------------------------------------------------------------- access
  section('4. Access: the athlete has only the token')
  for (const table of ['requests', 'request_documents', 'request_events', 'email_log', 'staff', 'window_overrides']) {
    const { data, error } = await anon.from(table).select('*').limit(1)
    ok(`anon cannot read table ${table}`, Boolean(error) || (data ?? []).length === 0, JSON.stringify(data))
  }
  for (const fn of ['admin_list_requests', 'admin_list_overrides']) {
    const r = await call(anon, fn)
    ok(`anon cannot call ${fn}`, r.code !== null, 'call succeeded')
  }
  ok('anon cannot open a request by id', (await call(anon, 'admin_get_request', { p_id: id })).code !== null)
  await expectError('an unknown token', anon, 'get_request_by_token', { p_token: randomUUID() }, 'pedido_nao_encontrado')
  const dl = await anon.storage.from('documentos').download(adultDocs[0].storage_path)
  ok('anon cannot download a stored file', Boolean(dl.error))
  const ls = await anon.storage.from('documentos').list(adultDocs[0].storage_path.split('/')[0])
  ok('anon cannot list stored files', Boolean(ls.error) || (ls.data ?? []).length === 0)
  const su = await anon.storage.from('documentos').createSignedUrl(adultDocs[0].storage_path, 60)
  ok('anon cannot create a signed link', Boolean(su.error))
  const big = await anon.storage.from('documentos').upload(`${randomUUID()}/big.jpg`, new Blob([new Uint8Array(2 * 1024 * 1024 + 10)], { type: 'image/jpeg' }), { contentType: 'image/jpeg' })
  ok('a file over 2 MB is refused', Boolean(big.error), 'upload succeeded')
  const txt = await anon.storage.from('documentos').upload(`${randomUUID()}/x.txt`, new Blob(['oi'], { type: 'text/plain' }), { contentType: 'text/plain' })
  ok('a file that is not an image or PDF is refused', Boolean(txt.error), 'upload succeeded')
  const signed = await staff.storage.from('documentos').createSignedUrl(adultDocs[0].storage_path, 60)
  const got = signed.data ? await fetch(signed.data.signedUrl) : null
  ok('the servidora opens a file through a short-lived signed link', got?.ok === true && Number(got.headers.get('content-length') ?? 1) > 0, signed.error?.message)
  const seed39 = await byToken('00000000-0000-4000-8000-000000000039')
  ok('the seed is intact (0039 is still "pendente_correcao")', seed39?.status === 'pendente_correcao')
  const seed34 = await byToken('00000000-0000-4000-8000-000000000034')
  ok('the seed shows a late prestação de contas (0034)', seed34?.status === 'aguardando_prestacao' && seed34.is_late === true)
} catch (e) {
  failures.push('script error: ' + e.message)
  console.error('\n✗ erro no teste:', e)
} finally {
  // remove everything this script created
  try {
    await sql(`delete from public.window_overrides where reason like 'teste rpc%';
               delete from public.requests where athlete_name like '%(teste rpc)%';`, 'limpeza')
    for (let i = 0; i < uploaded.length; i += 100) {
      await fetch(`${API}/storage/v1/object/documentos`, {
        method: 'DELETE',
        headers: await serviceHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ prefixes: uploaded.slice(i, i + 100) }),
      })
    }
    console.log(`\n· limpeza: pedidos de teste e ${uploaded.length} arquivos removidos`)
  } catch (e) {
    console.error('✗ limpeza falhou:', e.message)
  }
}

console.log(`\n${passed} passaram, ${failures.length} falharam`)
if (failures.length) {
  for (const f of failures) console.log('  ✗ ' + f)
  process.exit(1)
}
