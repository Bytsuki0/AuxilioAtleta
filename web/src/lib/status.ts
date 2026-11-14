import type { DocStatus, RequestStatus } from './types'

/** Visual tone shared by badges, callouts and timeline markers. */
export type Tone = 'neutral' | 'info' | 'progress' | 'warning' | 'success' | 'danger' | 'dark'

export interface StatusMeta {
  label: string
  tone: Tone
  /** One plain sentence for the athlete's page. */
  athlete: string
  /** One short sentence for the servidora's panel. */
  staff: string
}

export const STATUS_META: Record<RequestStatus, StatusMeta> = {
  enviado: {
    label: 'Enviado',
    tone: 'info',
    athlete: 'Recebemos o seu pedido. A Secretaria ainda vai conferir os documentos.',
    staff: 'Pedido novo. Abra para começar a conferir.',
  },
  em_analise: {
    label: 'Em análise',
    tone: 'progress',
    athlete: 'A Secretaria está conferindo os seus documentos.',
    staff: 'Confira cada documento: aceite ou recuse com o motivo.',
  },
  pendente_correcao: {
    label: 'Pendente de correção',
    tone: 'warning',
    athlete: 'Falta corrigir um documento. Envie de novo só o que foi recusado.',
    staff: 'Aguardando o atleta reenviar o documento recusado.',
  },
  apto: {
    label: 'Apto',
    tone: 'success',
    // "Apto" is about documents only: the system never decides merit.
    athlete: 'Seus documentos estão completos e válidos. A decisão sobre o auxílio é da Secretaria.',
    staff: 'Documentos completos e válidos. Falta a decisão da Secretaria.',
  },
  deferido: {
    label: 'Deferido',
    tone: 'success',
    athlete: 'A Secretaria aprovou o seu pedido.',
    staff: 'Pedido aprovado. Depois da competição vem a prestação de contas.',
  },
  indeferido: {
    label: 'Indeferido',
    tone: 'danger',
    athlete: 'A Secretaria não aprovou o seu pedido. Veja o motivo abaixo.',
    staff: 'Pedido não aprovado.',
  },
  aguardando_prestacao: {
    label: 'Aguardando prestação de contas',
    tone: 'dark',
    athlete: 'A competição terminou. Entregue a prestação de contas na Secretaria dentro do prazo.',
    staff: 'Aguardando os formulários de prestação de contas em papel.',
  },
  prestacao_entregue: {
    label: 'Prestação entregue',
    tone: 'neutral',
    athlete: 'Tudo certo. A prestação de contas foi entregue.',
    staff: 'Pedido encerrado.',
  },
}

/** Shown instead of the status when the prestação de contas deadline has passed. */
export const LATE_LABEL = 'Atrasada'
export const LATE_TONE: Tone = 'danger'

/** Hidden from the queue by default. */
export const CLOSED_STATUSES: RequestStatus[] = ['indeferido', 'prestacao_entregue']

/** Order used by filters and by the athlete's progress line. */
export const STATUS_ORDER: RequestStatus[] = [
  'enviado',
  'em_analise',
  'pendente_correcao',
  'apto',
  'deferido',
  'indeferido',
  'aguardando_prestacao',
  'prestacao_entregue',
]

/** The straight path a request follows when nothing goes wrong. */
export const HAPPY_PATH: RequestStatus[] = [
  'enviado',
  'em_analise',
  'apto',
  'deferido',
  'aguardando_prestacao',
  'prestacao_entregue',
]

export const DOC_STATUS_META: Record<DocStatus, { label: string; tone: Tone; athlete: string }> = {
  pendente: { label: 'Em conferência', tone: 'info', athlete: 'A Secretaria ainda vai conferir.' },
  aceito: { label: 'Aceito', tone: 'success', athlete: 'Documento aceito.' },
  recusado: { label: 'Recusado', tone: 'danger', athlete: 'Precisa ser enviado de novo.' },
}

export const ACTOR_LABEL = { atleta: 'Atleta', servidora: 'Secretaria', sistema: 'Sistema' } as const
