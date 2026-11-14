/** "Validação do CPF": checksum only. It does not check the Receita Federal. */

export const onlyDigits = (value: string) => value.replace(/\D/g, '')

export function isValidCpf(input: string): boolean {
  const cpf = onlyDigits(input)
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false
  const digit = (len: number) => {
    let sum = 0
    for (let i = 0; i < len; i++) sum += Number(cpf[i]) * (len + 1 - i)
    const r = (sum * 10) % 11
    return r === 10 ? 0 : r
  }
  return digit(9) === Number(cpf[9]) && digit(10) === Number(cpf[10])
}

/** 000.000.000-00, formatting as the person types. */
export function formatCpf(input: string): string {
  const d = onlyDigits(input).slice(0, 11)
  return d
    .replace(/^(\d{3})(\d)/, '$1.$2')
    .replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d{1,2})$/, '.$1-$2')
}

/** A random CPF that passes the checksum. For fictitious demo data only. */
export function generateCpf(): string {
  const n = Array.from({ length: 9 }, () => Math.floor(Math.random() * 10))
  if (n.every((v) => v === n[0])) n[8] = (n[8] + 1) % 10
  const digit = (arr: number[]) => {
    const len = arr.length
    const sum = arr.reduce((acc, v, i) => acc + v * (len + 1 - i), 0)
    const r = (sum * 10) % 11
    return r === 10 ? 0 : r
  }
  const d1 = digit(n)
  const d2 = digit([...n, d1])
  return formatCpf([...n, d1, d2].join(''))
}
