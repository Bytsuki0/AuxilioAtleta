import { onlyDigits } from './cpf'

/** (35) 99999-0000 while typing. */
export function formatPhone(input: string): string {
  const d = onlyDigits(input).slice(0, 11)
  if (d.length <= 2) return d.length ? `(${d}` : ''
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`
}

export const isValidEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim())

export const firstName = (fullName: string) => fullName.trim().split(/\s+/)[0] ?? ''

/** "1 documento" / "2 documentos" */
export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
