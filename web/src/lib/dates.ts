/**
 * Date rules of the Auxílio Atleta, mirrored from the server for instant feedback.
 * The server (supabase/functions.sql) is the one that decides.
 * All dates are 'YYYY-MM-DD' strings in the America/Sao_Paulo calendar.
 */

export const TZ = 'America/Sao_Paulo'
export const WINDOW_OPENS_DAYS_BEFORE = 90
export const WINDOW_CLOSES_DAYS_BEFORE = 45
export const ACCOUNTABILITY_BUSINESS_DAYS = 3

const DAY = 86_400_000

/** Today in São Paulo, whatever the device's time zone is. */
export function todayISO(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(
    new Date(),
  )
}

export const isISODate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(toUTC(v).getTime())

function toUTC(iso: string): Date {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d))
}
const fromUTC = (date: Date) => date.toISOString().slice(0, 10)

export const addDays = (iso: string, n: number) => fromUTC(new Date(toUTC(iso).getTime() + n * DAY))

/** Whole days from `from` to `to` (positive when `to` is later). */
export const diffDays = (from: string, to: string) => Math.round((toUTC(to).getTime() - toUTC(from).getTime()) / DAY)

/** The request is allowed from 90 to 45 days before the competition starts, both ends included. */
export function submissionWindow(competitionStart: string): { open: string; close: string } {
  return {
    open: addDays(competitionStart, -WINDOW_OPENS_DAYS_BEFORE),
    close: addDays(competitionStart, -WINDOW_CLOSES_DAYS_BEFORE),
  }
}

/** 'aberta' = can submit today · 'cedo' = not open yet · 'tarde' = window closed. */
export type WindowState = 'aberta' | 'cedo' | 'tarde'

export function windowState(competitionStart: string, today = todayISO()): WindowState {
  const { open, close } = submissionWindow(competitionStart)
  if (today < open) return 'cedo'
  if (today > close) return 'tarde'
  return 'aberta'
}

/** Skips Saturdays and Sundays. Holidays are ignored in the MVP. */
export function addBusinessDays(iso: string, n: number): string {
  let date = toUTC(iso)
  let left = n
  while (left > 0) {
    date = new Date(date.getTime() + DAY)
    const dow = date.getUTCDay()
    if (dow !== 0 && dow !== 6) left--
  }
  return fromUTC(date)
}

/** Prestação de contas: 3 business days after the competition ends. */
export const accountabilityDueDate = (competitionEnd: string) =>
  addBusinessDays(competitionEnd, ACCOUNTABILITY_BUSINESS_DAYS)

/** Full years of age on a given date. */
export function ageOn(birth: string, on: string): number {
  const b = toUTC(birth)
  const o = toUTC(on)
  let age = o.getUTCFullYear() - b.getUTCFullYear()
  const before =
    o.getUTCMonth() < b.getUTCMonth() || (o.getUTCMonth() === b.getUTCMonth() && o.getUTCDate() < b.getUTCDate())
  if (before) age--
  return age
}

/** Under 18 on the day the competition starts. */
export const isMinorOn = (birth: string, competitionStart: string) => ageOn(birth, competitionStart) < 18

/** 'short' 14/11 · 'long' 14/11/2026 · 'text' 14 de novembro de 2026 */
export function formatDate(iso: string | null | undefined, style: 'short' | 'long' | 'text' = 'long'): string {
  if (!iso) return ''
  const [y, m, d] = iso.slice(0, 10).split('-')
  if (style === 'short') return `${d}/${m}`
  if (style === 'long') return `${d}/${m}/${y}`
  return new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' }).format(
    toUTC(iso),
  )
}

/** A timestamp from the server, shown in São Paulo time: "14/11 às 16:20". */
export function formatDateTime(timestamp: string | null | undefined): string {
  if (!timestamp) return ''
  const date = new Date(timestamp)
  const day = new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, day: '2-digit', month: '2-digit' }).format(date)
  const time = new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }).format(date)
  return `${day} às ${time}`
}

/** "faltam 12 dias" · "falta 1 dia" · "é hoje" · "foi há 3 dias" */
export function daysUntilLabel(days: number): string {
  if (days === 0) return 'é hoje'
  if (days === 1) return 'falta 1 dia'
  if (days > 1) return `faltam ${days} dias`
  return days === -1 ? 'foi há 1 dia' : `foi há ${-days} dias`
}
