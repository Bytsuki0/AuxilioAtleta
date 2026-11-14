import type { DocType } from './types'

export interface DocMeta {
  type: DocType
  label: string
  /** What to send, in plain words. Shown under the field label. */
  hint: string
  /** "Onde conseguir" or "ver modelo" link, when one applies. */
  help?: { label: string; href: string; external?: boolean }
  /** Fictitious example file used by the prototype's "usar exemplo" shortcut. */
  example: string
}

export const DOC_META: Record<DocType, DocMeta> = {
  rg_atleta: {
    type: 'rg_atleta',
    label: 'RG do atleta',
    hint: 'Foto nítida do RG, com todos os dados aparecendo.',
    example: '/exemplos/rg_atleta.jpg',
  },
  cpf_atleta: {
    type: 'cpf_atleta',
    label: 'CPF do atleta',
    hint: 'Foto do cartão do CPF ou do comprovante com o número.',
    help: {
      label: 'Onde conseguir: comprovante de CPF na Receita Federal',
      href: 'https://servicos.receita.fazenda.gov.br/servicos/cpf/consultasituacao/consultapublica.asp',
      external: true,
    },
    example: '/exemplos/cpf_atleta.jpg',
  },
  comprovante_residencia: {
    type: 'comprovante_residencia',
    label: 'Comprovante de residência',
    hint: 'Conta de luz, água ou telefone recente.',
    example: '/exemplos/comprovante_residencia.jpg',
  },
  rg_responsavel: {
    type: 'rg_responsavel',
    label: 'RG do responsável',
    hint: 'Foto nítida do RG de quem responde pelo atleta.',
    example: '/exemplos/rg_responsavel.jpg',
  },
  cpf_responsavel: {
    type: 'cpf_responsavel',
    label: 'CPF do responsável',
    hint: 'Foto do cartão do CPF ou do comprovante com o número.',
    help: {
      label: 'Onde conseguir: comprovante de CPF na Receita Federal',
      href: 'https://servicos.receita.fazenda.gov.br/servicos/cpf/consultasituacao/consultapublica.asp',
      external: true,
    },
    example: '/exemplos/cpf_responsavel.jpg',
  },
  termo_consentimento: {
    type: 'termo_consentimento',
    label: 'Termo de consentimento assinado',
    hint: 'Imprima o modelo, assine e tire uma foto da folha.',
    help: { label: 'Ver modelo do termo', href: '/modelos/termo-de-consentimento' },
    example: '/exemplos/termo_consentimento.jpg',
  },
}

/** Fictitious "wrong" file for the demo: a proof of address that is too old. */
export const EXAMPLE_OLD_ADDRESS_PROOF = '/exemplos/comprovante_residencia_antigo.jpg'

export const ADULT_DOCS: DocType[] = ['rg_atleta', 'cpf_atleta', 'comprovante_residencia']
export const MINOR_EXTRA_DOCS: DocType[] = ['rg_responsavel', 'cpf_responsavel', 'termo_consentimento']

/** Documents the server requires. Minors add the responsible person's documents and the signed consent. */
export function requiredDocs(isMinor: boolean): DocType[] {
  return isMinor ? [...ADULT_DOCS, ...MINOR_EXTRA_DOCS] : ADULT_DOCS
}

export const docLabel = (type: DocType) => DOC_META[type].label
