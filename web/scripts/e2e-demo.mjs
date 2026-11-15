#!/usr/bin/env node
// Walks the 60-second demo through the real UI on a phone viewport (dev server on :3000, live database).
//   node scripts/e2e-demo.mjs        screenshots land in shots/demo/
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'

const BASE = process.env.BASE_URL || 'http://localhost:3000'
mkdirSync('shots/demo', { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] })
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' })
const errors = []
let n = 0
const shot = async (page, name) => page.screenshot({ path: `shots/demo/${String(++n).padStart(2, '0')}-${name}.png`, fullPage: true })
const step = (t) => console.log('·', t)
const watch = (page) => {
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text()))
}

try {
  const athlete = await context.newPage()
  watch(athlete)
  step('1 athlete: form, without Gmail, window appears')
  await athlete.goto(`${BASE}/pedido`, { waitUntil: 'networkidle' })
  await athlete.evaluate(() => sessionStorage.clear())
  await athlete.reload({ waitUntil: 'networkidle' })
  await athlete.getByRole('button', { name: 'Atleta adulto' }).click()
  await athlete.getByText('Exemplo preenchido').waitFor({ timeout: 30000 })
  await athlete.getByText('Hoje está dentro do prazo.').waitFor()
  await shot(athlete, 'pedido-competicao')
  await athlete.getByRole('button', { name: 'Continuar' }).click()
  await athlete.getByText('CPF válido').waitFor()
  await shot(athlete, 'pedido-atleta')
  await athlete.getByRole('button', { name: 'Continuar' }).click()
  await athlete.getByText('3 de 3 documentos enviados').waitFor({ timeout: 30000 })
  await shot(athlete, 'pedido-documentos')
  step('2 athlete: submit, protocol and link')
  await athlete.getByRole('button', { name: 'Enviar pedido' }).click()
  await athlete.getByRole('heading', { name: 'Pedido enviado.' }).waitFor({ timeout: 30000 })
  await shot(athlete, 'confirmacao')
  const href = await athlete.getByRole('link', { name: 'Abrir meu pedido' }).getAttribute('href')
  const protocol = (await athlete.locator('.numeral').first().innerText()).trim()
  console.log('  protocol', protocol, 'link', href)

  const staff = await context.newPage()
  watch(staff)
  step('3 servidora: queue by deadline, reject one document with a reason')
  await staff.goto(`${BASE}/admin`, { waitUntil: 'networkidle' })
  await staff.getByRole('button', { name: 'Entrar com a conta de demonstração' }).click()
  await staff.getByRole('heading', { name: 'Fila de pedidos' }).waitFor()
  await staff.getByText(protocol).waitFor({ timeout: 15000 })
  await shot(staff, 'fila')
  await staff.locator('a', { hasText: protocol }).click()
  await staff.getByRole('heading', { name: 'Documentos' }).waitFor()
  await staff.getByText('Em análise').first().waitFor()
  await staff.locator('img[alt^="Documento"]').first().waitFor({ timeout: 20000 })
  await shot(staff, 'detalhe-em-analise')
  await staff.getByRole('button', { name: 'Aceitar', exact: true }).first().click()
  await staff.getByRole('button', { name: 'Aceito', exact: true }).first().waitFor()
  await staff.getByRole('button', { name: 'Aceitar', exact: true }).first().click()
  await staff.getByRole('button', { name: 'Aceito', exact: true }).nth(1).waitFor()
  await staff.getByRole('button', { name: 'Recusar', exact: true }).nth(2).click()
  await staff.getByRole('button', { name: /comprovante de residência é antigo/ }).click()
  await shot(staff, 'modal-recusar')
  await staff.getByRole('button', { name: 'Recusar documento' }).click()
  await staff.getByText('Pendente de correção').first().waitFor()
  await staff.getByText(/E-mail enviado para/).first().waitFor()
  await shot(staff, 'detalhe-pendente')

  step('4 athlete: private link, re-upload only that document')
  await athlete.goto(`${BASE}${href}`, { waitUntil: 'networkidle' })
  await athlete.getByRole('heading', { name: 'Corrija só o documento recusado' }).waitFor()
  await shot(athlete, 'atleta-pendente')
  const uploads = await athlete.locator('input[type=file]').count()
  if (uploads !== 1) throw new Error(`expected exactly 1 upload control on the athlete page, found ${uploads}`)
  await athlete.locator('input[type=file]').setInputFiles('public/exemplos/comprovante_residencia.jpg')
  await athlete.getByText('Documento enviado.').waitFor({ timeout: 30000 })
  if ((await athlete.locator('input[type=file]').count()) !== 0) throw new Error('upload control still offered after the fix')
  await shot(athlete, 'atleta-corrigido')

  step('5 servidora: accept it → Apto')
  await staff.bringToFront()
  await staff.getByText('Reenviado pelo atleta').waitFor({ timeout: 20000 })
  await staff.getByRole('button', { name: 'Aceitar', exact: true }).first().click()
  await staff.getByRole('button', { name: 'Deferir', exact: true }).waitFor()
  await shot(staff, 'detalhe-apto')
  step('6 deferir + simular fim → Aguardando prestação de contas')
  await staff.getByRole('button', { name: 'Deferir', exact: true }).click()
  await staff.getByRole('button', { name: 'Simular fim da competição' }).click()
  await staff.getByRole('button', { name: 'Marcar prestação como entregue' }).waitFor()
  await shot(staff, 'detalhe-aguardando')
  await athlete.bringToFront()
  await athlete.getByRole('heading', { name: 'Aguardando prestação de contas' }).waitFor({ timeout: 20000 })
  await shot(athlete, 'atleta-aguardando')
  console.log(errors.length ? `\nconsole errors:\n- ${[...new Set(errors)].join('\n- ')}` : '\nno console errors')
  console.log('✓ demo path passed')
} catch (e) {
  console.error('✗ demo failed:', e.message.split('\n').slice(0, 6).join('\n'))
  for (const p of context.pages()) await p.screenshot({ path: `shots/demo/FAIL-${context.pages().indexOf(p)}.png`, fullPage: true }).catch(() => {})
  if (errors.length) console.log('console errors:\n- ' + [...new Set(errors)].join('\n- '))
  process.exitCode = 1
} finally {
  await browser.close()
}
