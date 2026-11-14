/**
 * Shared contract between the Postgres functions (supabase/functions.sql)
 * and the UI. Every shape here is exactly what the matching RPC returns.
 * Dates are ISO strings: 'YYYY-MM-DD' for dates, full ISO for timestamps.
 */

export type RequestStatus =
  | 'enviado'
  | 'em_analise'
  | 'pendente_correcao'
  | 'apto'
  | 'deferido'
  | 'indeferido'
  | 'aguardando_prestacao'
  | 'prestacao_entregue'

export type DocStatus = 'pendente' | 'aceito' | 'recusado'

export type DocType =
  | 'rg_atleta'
  | 'cpf_atleta'
  | 'comprovante_residencia'
  | 'rg_responsavel'
  | 'cpf_responsavel'
  | 'termo_consentimento'

export type Actor = 'atleta' | 'servidora' | 'sistema'
export type EmailKind = 'confirmacao' | 'pendencia' | 'resultado' | 'lembrete_prestacao'

/** A SIMULATED e-mail: logged and shown on screen, never actually sent.
 *  `body` is plain text; the literal `{{link}}` stands for the athlete's
 *  private link and is replaced in the UI (see lib/email.ts). */
export interface SimulatedEmail {
  kind: EmailKind
  to_address: string
  subject: string
  body: string
  created_at: string
}

export interface RequestEvent {
  from_status: RequestStatus | null
  to_status: RequestStatus | null
  actor: Actor
  note: string | null
  created_at: string
}

/* ---------------------------------------------------------------- athlete */

export interface SubmitPayload {
  athlete: {
    name: string
    cpf: string // any formatting; the server keeps digits only
    birth_date: string // YYYY-MM-DD
    sex?: string | null
    education?: string | null
    nationality?: string | null
    race?: string | null
    address: string
    city: string
    phone: string
    email: string
    sport: string
  }
  /** Required by the server when the athlete is under 18 on the competition start date. */
  guardian?: { name: string; cpf: string; email: string; phone: string } | null
  competition: { name: string; city: string; start_date: string; end_date: string }
  documents: { type: DocType; storage_path: string }[]
  /** "Liberação" code created by the servidora to accept a request outside the window. */
  override_code?: string | null
}

export interface SubmitResult {
  protocol: string // e.g. AA-2026-0042
  access_token: string // uuid: the private link is /p/<access_token>
  status: RequestStatus
  is_minor: boolean
  window_open: string
  window_close: string
  email: SimulatedEmail // the simulated confirmation e-mail
}

export interface PublicDocument {
  type: DocType
  status: DocStatus
  rejection_reason: string | null
  version: number
  uploaded_at: string
  reviewed_at: string | null
}

/** What the athlete's private page gets. No CPF, no address, no file paths. */
export interface PublicRequest {
  protocol: string
  status: RequestStatus
  is_minor: boolean
  athlete_name: string
  contact_email: string
  sport: string | null
  competition_name: string
  competition_city: string | null
  competition_start_date: string
  competition_end_date: string
  window_override: boolean
  decision_reason: string | null
  accountability_due_date: string | null
  accountability_delivered_at: string | null
  /** Derived: waiting for the prestação de contas and the due date has passed. */
  is_late: boolean
  created_at: string
  updated_at: string
  documents: PublicDocument[]
  events: RequestEvent[] // oldest first
  emails: SimulatedEmail[] // oldest first
}

export interface WindowInfo {
  today: string // server date in America/Sao_Paulo
  window_open: string
  window_close: string
  allowed: boolean
  days_until_competition: number
}

export interface OverrideCheck {
  valid: boolean
  reason: string | null
}

/* ------------------------------------------------------------------ staff */

export interface AdminRequestSummary {
  id: string
  protocol: string
  status: RequestStatus
  athlete_name: string
  sport: string | null
  is_minor: boolean
  competition_name: string
  competition_city: string | null
  competition_start_date: string
  competition_end_date: string
  days_until_competition: number // negative once the competition has started
  window_override: boolean
  accountability_due_date: string | null
  is_late: boolean
  docs_total: number
  docs_accepted: number
  docs_rejected: number
  docs_pending: number
  created_at: string
  updated_at: string
}

export interface AdminDocument extends PublicDocument {
  id: string
  storage_path: string
}

export interface AdminRequestDetail {
  id: string
  protocol: string
  access_token: string
  status: RequestStatus

  athlete_name: string
  athlete_cpf: string // digits only
  athlete_birth_date: string
  athlete_sex: string | null
  athlete_education: string | null
  athlete_nationality: string | null
  athlete_race: string | null
  athlete_address: string | null
  athlete_city: string | null
  athlete_phone: string | null
  athlete_email: string
  sport: string | null

  is_minor: boolean
  guardian_name: string | null
  guardian_cpf: string | null
  guardian_email: string | null
  guardian_phone: string | null

  competition_name: string
  competition_city: string | null
  competition_start_date: string
  competition_end_date: string
  window_open: string
  window_close: string
  days_until_competition: number

  window_override: boolean
  override_reason: string | null

  decision_reason: string | null
  accountability_due_date: string | null
  accountability_delivered_at: string | null
  is_late: boolean

  created_at: string
  updated_at: string

  documents: AdminDocument[]
  events: RequestEvent[] // oldest first
  emails: SimulatedEmail[] // oldest first
}

export interface OverrideCode {
  code: string
  reason: string
  created_at: string
  used_at: string | null
  used_by_protocol: string | null
}

/** Stable machine codes the server sends in the error `hint`. */
export type ApiErrorCode =
  | 'campo_obrigatorio'
  | 'cpf_invalido'
  | 'cpf_responsavel_invalido'
  | 'datas_invalidas'
  | 'fora_da_janela'
  | 'liberacao_invalida'
  | 'responsavel_obrigatorio'
  | 'documento_faltando'
  | 'pedido_nao_encontrado'
  | 'documento_nao_recusado'
  | 'nao_autorizado'
  | 'transicao_invalida'
  | 'motivo_obrigatorio'
  | 'login_invalido'
  | 'sem_conexao'
  | 'erro'
