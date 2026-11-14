/**
 * Fictitious data for the prototype's "preencher com exemplo" shortcut,
 * so the 60-second demo does not depend on typing. Nothing here is a real person.
 */
import { generateCpf } from './cpf'
import { addDays, todayISO } from './dates'
import { DOC_META, EXAMPLE_OLD_ADDRESS_PROOF } from './documents'
import type { DocType, SubmitPayload } from './types'

export type DemoData = Pick<SubmitPayload, 'athlete' | 'guardian' | 'competition'>

/** Adult athlete, competition 60 days from today (inside the 45–90 day window). */
export function demoAdult(): DemoData {
  const start = addDays(todayISO(), 60)
  return {
    competition: {
      name: 'Campeonato Mineiro de Atletismo Sub-23',
      city: 'Belo Horizonte',
      start_date: start,
      end_date: addDays(start, 2),
    },
    athlete: {
      name: 'Pedro Henrique Alves',
      cpf: generateCpf(),
      birth_date: '2005-03-14',
      sex: 'Masculino',
      education: 'Ensino médio completo',
      nationality: 'Brasileira',
      race: 'Parda',
      address: 'Rua das Acácias, 120 · Vila Esperança',
      city: 'São Sebastião do Paraíso',
      phone: '(35) 99999-0142',
      email: 'pedro.alves@exemplo.com',
      sport: 'Atletismo',
    },
    guardian: null,
  }
}

/** Athlete under 18: the responsible person fills in the request. */
export function demoMinor(): DemoData {
  const start = addDays(todayISO(), 55)
  return {
    competition: {
      name: 'Copa Minas de Natação Infantojuvenil',
      city: 'Uberlândia',
      start_date: start,
      end_date: addDays(start, 1),
    },
    athlete: {
      name: 'Lívia Souza Ferreira',
      cpf: generateCpf(),
      birth_date: '2011-08-22',
      sex: 'Feminino',
      education: 'Ensino fundamental incompleto',
      nationality: 'Brasileira',
      race: 'Branca',
      address: 'Rua dos Ipês, 48 · Jardim das Palmeiras',
      city: 'São Sebastião do Paraíso',
      phone: '(35) 99999-0177',
      email: 'marta.ferreira@exemplo.com',
      sport: 'Natação',
    },
    guardian: {
      name: 'Marta Souza Ferreira',
      cpf: generateCpf(),
      email: 'marta.ferreira@exemplo.com',
      phone: '(35) 99999-0177',
    },
  }
}

/** Loads one fictitious example document as a File, as if the person had picked it.
 *  `oldAddressProof` gives the "wrong" proof of address used in the demo. */
export async function exampleFile(type: DocType, options: { oldAddressProof?: boolean } = {}): Promise<File> {
  const url =
    type === 'comprovante_residencia' && options.oldAddressProof ? EXAMPLE_OLD_ADDRESS_PROOF : DOC_META[type].example
  const res = await fetch(url)
  if (!res.ok) throw new Error('Exemplo indisponível')
  const blob = await res.blob()
  return new File([blob], url.split('/').pop() ?? `${type}.jpg`, { type: 'image/jpeg' })
}

/** Options for the optional selects of the form. */
export const SEX_OPTIONS = ['Feminino', 'Masculino', 'Outro', 'Prefiro não informar']
export const EDUCATION_OPTIONS = [
  'Ensino fundamental incompleto',
  'Ensino fundamental completo',
  'Ensino médio incompleto',
  'Ensino médio completo',
  'Ensino superior incompleto',
  'Ensino superior completo',
]
export const RACE_OPTIONS = ['Amarela', 'Branca', 'Indígena', 'Parda', 'Preta', 'Prefiro não informar']
export const SPORT_OPTIONS = [
  'Atletismo',
  'Ciclismo',
  'Ginástica',
  'Judô',
  'Karatê',
  'Natação',
  'Skate',
  'Taekwondo',
  'Tênis de mesa',
  'Xadrez',
  'Outra',
]
