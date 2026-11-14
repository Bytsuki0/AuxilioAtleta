import type { EmailKind } from './types'

/** The server writes this literal where the athlete's private link goes. */
export const LINK_TOKEN = '{{link}}'

export const EMAIL_KIND_LABEL: Record<EmailKind, string> = {
  confirmacao: 'Confirmação',
  pendencia: 'Pendência',
  resultado: 'Resultado',
  lembrete_prestacao: 'Lembrete de prestação de contas',
}

/** Path of the athlete's private page. */
export const privatePath = (token: string) => `/p/${token}`

/** Full private link, as it would appear in the e-mail. */
export function privateLink(token: string): string {
  const origin = typeof window === 'undefined' ? '' : window.location.origin
  return `${origin}${privatePath(token)}`
}

export type EmailPart = { type: 'text'; text: string } | { type: 'link'; href: string; text: string }

/** Splits a simulated e-mail body into text and clickable links.
 *  `link` replaces `{{link}}`; other http(s) URLs become links too. */
export function emailBodyParts(body: string, link?: string): EmailPart[] {
  const source = link ? body.split(LINK_TOKEN).join(link) : body
  const parts: EmailPart[] = []
  const re = /(https?:\/\/[^\s]+|\{\{link\}\})/g
  let last = 0
  for (const m of source.matchAll(re)) {
    const i = m.index ?? 0
    if (i > last) parts.push({ type: 'text', text: source.slice(last, i) })
    if (m[0] === LINK_TOKEN) parts.push({ type: 'text', text: '(seu link privado)' })
    else parts.push({ type: 'link', href: m[0], text: m[0] })
    last = i + m[0].length
  }
  if (last < source.length) parts.push({ type: 'text', text: source.slice(last) })
  return parts
}
