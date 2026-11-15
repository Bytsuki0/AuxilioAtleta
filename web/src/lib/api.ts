import { DOCUMENTS_BUCKET, supabase } from './supabase'
import type {
  AdminRequestDetail,
  AdminRequestSummary,
  ApiErrorCode,
  DocType,
  OverrideCheck,
  OverrideCode,
  PublicRequest,
  SubmitPayload,
  SubmitResult,
  WindowInfo,
} from './types'

/** Every failure the UI sees. `message` is plain Portuguese, ready to show,
 *  and already says what to do next. `code` is a stable machine code. */
export class ApiError extends Error {
  code: ApiErrorCode
  constructor(message: string, code: ApiErrorCode = 'erro') {
    super(message)
    this.name = 'ApiError'
    this.code = code
  }
}

const OFFLINE = 'Não foi possível conectar. Confira sua internet e tente de novo.'
const GENERIC = 'Algo deu errado do nosso lado. Tente de novo em alguns instantes.'

type PgError = { message?: string; hint?: string | null; code?: string | null }

function toApiError(error: PgError): ApiError {
  const message = error.message ?? ''
  if (/failed to fetch|networkerror|load failed/i.test(message)) return new ApiError(OFFLINE, 'sem_conexao')
  // Raised on purpose by our functions: P0001 + pt-BR message + machine code in hint.
  if (error.code === 'P0001') return new ApiError(message, (error.hint as ApiErrorCode) || 'erro')
  // The database refused the call outright: an admin function without a staff session.
  if (error.code === '42501') return new ApiError('Entre com a conta da Secretaria para continuar.', 'nao_autorizado')
  // A token that is not a uuid never matches a request.
  if (error.code === '22P02') {
    return new ApiError('Não encontramos este pedido. Confira se o link está completo.', 'pedido_nao_encontrado')
  }
  console.error('[api]', error)
  return new ApiError(GENERIC, 'erro')
}

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  let res
  try {
    res = await supabase.rpc(fn, args)
  } catch {
    throw new ApiError(OFFLINE, 'sem_conexao')
  }
  if (res.error) throw toApiError(res.error)
  return res.data as T
}

export const api = {
  /* ------------------------------------------------- athlete (no login) */

  /** Server-side truth about the 45–90 day window for a competition start date. */
  checkWindow: (startDate: string) => rpc<WindowInfo>('check_window', { p_start: startDate }),

  /** Is this "liberação" code (window override) valid and unused? */
  checkOverrideCode: (code: string) => rpc<OverrideCheck>('check_override_code', { p_code: code }),

  /** Creates the request. Upload the files first (lib/upload.ts) and pass their paths. */
  submitRequest: (payload: SubmitPayload) => rpc<SubmitResult>('submit_request', { payload }),

  /** The athlete's private page. Throws `pedido_nao_encontrado` for an unknown token. */
  getRequestByToken: (token: string) => rpc<PublicRequest>('get_request_by_token', { p_token: token }),

  /** Swaps a REJECTED document for a new file. Returns the refreshed request. */
  replaceDocument: (token: string, type: DocType, storagePath: string) =>
    rpc<PublicRequest>('replace_document', { p_token: token, p_type: type, p_storage_path: storagePath }),

  /* ------------------------------------------------------ staff (login) */
  admin: {
    async signIn(email: string, password: string): Promise<void> {
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
      if (error) {
        if (/failed to fetch|network/i.test(error.message)) throw new ApiError(OFFLINE, 'sem_conexao')
        throw new ApiError('E-mail ou senha incorretos. Confira e tente de novo.', 'login_invalido')
      }
      if (!(await api.admin.isStaff())) {
        await supabase.auth.signOut()
        throw new ApiError('Esta conta não tem acesso ao painel da Secretaria.', 'nao_autorizado')
      }
    },
    signOut: async () => {
      await supabase.auth.signOut()
    },
    /** True when a staff session is active in this browser. */
    async hasSession(): Promise<boolean> {
      const { data } = await supabase.auth.getSession()
      return Boolean(data.session)
    },
    isStaff: () => rpc<boolean>('is_staff'),

    /** The queue, already sorted by competition start date (nearest first). */
    listRequests: () => rpc<AdminRequestSummary[]>('admin_list_requests'),
    /** Pure read. */
    getRequest: (id: string) => rpc<AdminRequestDetail>('admin_get_request', { p_id: id }),
    /** Read + moves `enviado` → `em_analise` (the servidora opened it). Call on page load. */
    openRequest: (id: string) => rpc<AdminRequestDetail>('admin_open_request', { p_id: id }),
    /** Accept or reject ONE document. `reason` is required to reject. When no document
     *  is left pending the server concludes the review on its own:
     *  any rejected → `pendente_correcao` (+ pendência e-mail); all accepted → `apto`. */
    reviewDocument: (documentId: string, accept: boolean, reason?: string) =>
      rpc<AdminRequestDetail>('admin_review_document', {
        p_document_id: documentId,
        p_accept: accept,
        p_reason: reason ?? null,
      }),
    /** Only from `apto`. `reason` is required for 'indeferido'. Logs the result e-mail. */
    decide: (id: string, decision: 'deferido' | 'indeferido', reason?: string) =>
      rpc<AdminRequestDetail>('admin_decide', { p_id: id, p_decision: decision, p_reason: reason ?? null }),
    /** Prototype button: `deferido` → `aguardando_prestacao` (+ reminder e-mail). */
    simulateCompetitionEnd: (id: string) =>
      rpc<AdminRequestDetail>('admin_simulate_competition_end', { p_id: id }),
    /** `aguardando_prestacao` → `prestacao_entregue`. */
    markAccountabilityDelivered: (id: string) =>
      rpc<AdminRequestDetail>('admin_mark_accountability_delivered', { p_id: id }),

    /** Window override: creates a code; the athlete opens /pedido?liberacao=<code>. */
    createOverride: (reason: string) => rpc<OverrideCode>('admin_create_override', { p_reason: reason }),
    listOverrides: () => rpc<OverrideCode[]>('admin_list_overrides'),

    /** Short-lived link to view a stored document (5 minutes). */
    async signedUrl(storagePath: string): Promise<string> {
      const { data, error } = await supabase.storage.from(DOCUMENTS_BUCKET).createSignedUrl(storagePath, 300)
      if (error || !data) throw new ApiError('Não foi possível abrir o documento. Tente de novo.', 'erro')
      return data.signedUrl
    },
  },
}
