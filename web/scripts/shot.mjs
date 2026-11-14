#!/usr/bin/env node
// Screenshot helper (uses the Chrome already installed on this machine).
//   node scripts/shot.mjs <path-or-url> <out.png> [--desktop] [--full] [--wait=800]
// Default viewport is a phone (390x844 @2x). --desktop is 1280x800. --full captures the whole page.
// Reuse the launch options below in your own Playwright scripts for click-through checks.
import { chromium } from 'playwright-core'

const [target, out = 'shots/shot.png', ...flags] = process.argv.slice(2)
if (!target) {
  console.error('usage: node scripts/shot.mjs <path-or-url> <out.png> [--desktop] [--full] [--wait=ms]')
  process.exit(1)
}
const desktop = flags.includes('--desktop')
const full = flags.includes('--full')
const wait = Number((flags.find((f) => f.startsWith('--wait=')) || '--wait=700').split('=')[1])
const url = target.startsWith('http') ? target : `http://localhost:3000${target.startsWith('/') ? '' : '/'}${target}`

export const launchOptions = { channel: 'chrome', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] }

const browser = await chromium.launch(launchOptions)
try {
  const context = await browser.newContext(
    desktop
      ? { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' }
      : { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' },
  )
  const page = await context.newPage()
  const errors = []
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.goto(url, { waitUntil: 'networkidle', timeout: 45000 })
  await page.waitForTimeout(wait)
  await page.screenshot({ path: out, fullPage: full })
  console.log(`saved ${out} (${desktop ? 'desktop 1280' : 'mobile 390'}${full ? ', full page' : ''})`)
  if (errors.length) console.log('console errors:\n- ' + errors.slice(0, 10).join('\n- '))
} finally {
  await browser.close()
}
