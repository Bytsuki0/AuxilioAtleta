import { useCallback, useEffect, useRef, useState } from 'react'
import { useParams } from 'react-router'
import { AdminShell } from '@/components/layout'
import {
  Button,
  ButtonLink,
  Callout,
  DefinitionList,
  DocStatusBadge,
  EmailPreview,
  EmptyState,
  Field,
  Icon,
  Modal,
  Panel,
  Skeleton,
  StatusBadge,
  Textarea,
  Timeline,
  emailToast,
  useToast,
} from '@/components/ui'
import { api, ApiError } from '@/lib/api'
import { formatCpf } from '@/lib/cpf'
import { daysUntilLabel, formatDate, formatDateTime } from '@/lib/dates'
import { DOC_META } from '@/lib/documents'
import { privateLink } from '@/lib/email'
import { ACTOR_LABEL, STATUS_META } from '@/lib/status'
import type { AdminDocument, AdminRequestDetail } from '@/lib/types'
import { useStaff } from './useStaff'

const REJECT_SUGGESTIONS = [
  'A foto está ilegível. Tire outra, mais nítida.',
  'O comprovante de residência é antigo. Envie um mais recente.',
  'O documento está cortado. Envie a folha inteira.',
  'Falta a assinatura do responsável.',
]

type Ask =
  | { kind: 'recusar'; doc: AdminDocument }
  | { kind: 'indeferir' }
  | null

function DocPreview({ doc }: { doc: AdminDocument }) {
  const [url, setUrl] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  const isPdf = doc.storage_path.toLowerCase().endsWith('.pdf')
  useEffect(() => {
    let alive = true
    setUrl(null)
    setFailed(false)
    api.admin
      .signedUrl(doc.storage_path)
      .then((u) => alive && setUrl(u))
      .catch(() => alive && setFailed(true))
    return () => {
      alive = false
    }
  }, [doc.storage_path])

  if (failed) return <p className="text-[0.92rem] text-bad">Não foi possível abrir o arquivo. Atualize a página.</p>
  if (!url) return <Skeleton className="h-44 w-full" />
  if (isPdf) {
    return (
      <ButtonLink href={url} target="_blank" rel="noreferrer" icon="file" iconRight="external" size="sm">
        Abrir PDF
      </ButtonLink>
    )
  }
  return (
    <a href={url} target="_blank" rel="noreferrer" className="block border border-line bg-mist" aria-label="Abrir o documento em tamanho grande">
      <img src={url} alt={`Documento: ${DOC_META[doc.type].label}`} className="max-h-72 w-full object-contain" />
    </a>
  )
}

export default function AdminDetalhe() {
  const ready = useStaff()
  const { id = '' } = useParams()
  const toast = useToast()
  const [req, setReq] = useState<AdminRequestDetail | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [ask, setAsk] = useState<Ask>(null)
  const [reason, setReason] = useState('')
  const [reasonError, setReasonError] = useState<string | null>(null)
  const emailCount = useRef<number | null>(null)

  const apply = useCallback(
    (next: AdminRequestDetail) => {
      if (emailCount.current !== null && next.emails.length > emailCount.current) {
        for (const e of next.emails.slice(emailCount.current)) emailToast(toast, e.to_address)
      }
      emailCount.current = next.emails.length
      setReq((prev) => (prev && JSON.stringify(prev) === JSON.stringify(next) ? prev : next))
    },
    [toast],
  )

  useEffect(() => {
    if (!ready) return
    emailCount.current = null
    api.admin
      .openRequest(id)
      .then(apply)
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Algo deu errado. Tente de novo.'))
    // catches the athlete's re-upload while the servidora has the page open
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') api.admin.getRequest(id).then(apply).catch(() => {})
    }, 5000)
    return () => window.clearInterval(timer)
  }, [ready, id, apply])

  /** Runs one action; returns true when it worked. */
  async function run(key: string, action: () => Promise<AdminRequestDetail>): Promise<boolean> {
    setBusy(key)
    setActionError(null)
    try {
      apply(await action())
      return true
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Algo deu errado. Tente de novo.'
      if (ask) setReasonError(message)
      else setActionError(message)
      return false
    } finally {
      setBusy(null)
    }
  }

  function openAsk(next: Ask) {
    setReason('')
    setReasonError(null)
    setAsk(next)
  }

  async function confirmAsk() {
    if (!ask || !req) return
    if (!reason.trim()) {
      setReasonError(ask.kind === 'recusar' ? 'Escreva o motivo da recusa para o atleta saber o que corrigir.' : 'Escreva o motivo do indeferimento.')
      return
    }
    const ok =
      ask.kind === 'recusar'
        ? await run('modal', () => api.admin.reviewDocument(ask.doc.id, false, reason))
        : await run('modal', () => api.admin.decide(req.id, 'indeferido', reason))
    if (ok) setAsk(null)
  }

  if (error) {
    return (
      <AdminShell back={{ to: '/admin', label: 'Fila de pedidos' }}>
        <EmptyState title="Não foi possível abrir este pedido." action={<ButtonLink to="/admin" variant="primary">Voltar para a fila</ButtonLink>}>
          {error}
        </EmptyState>
      </AdminShell>
    )
  }
  if (!ready || !req) {
    return (
      <AdminShell back={{ to: '/admin', label: 'Fila de pedidos' }}>
        <div className="space-y-4" role="status" aria-label="Carregando o pedido">
          <Skeleton className="h-10 w-72" />
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      </AdminShell>
    )
  }

  const meta = STATUS_META[req.status]
  const reviewing = req.status === 'enviado' || req.status === 'em_analise'
  const link = privateLink(req.access_token)
  const emails = [...req.emails].reverse()
  const events = [...req.events].reverse()

  return (
    <AdminShell back={{ to: '/admin', label: 'Fila de pedidos' }} eyebrow={`Pedido ${req.protocol}`} title={req.athlete_name}>
      <div className="-mt-2 mb-6 flex flex-wrap items-center gap-2.5">
        <StatusBadge status={req.status} late={req.is_late} />
        {req.is_minor ? <span className="tag">Menor de 18</span> : null}
        {req.window_override ? <span className="tag">Prazo liberado</span> : null}
        <span className="text-[0.95rem] text-muted">
          {req.competition_name} · {formatDate(req.competition_start_date)} · {daysUntilLabel(req.days_until_competition)}
        </span>
      </div>

      {actionError ? (
        <Callout tone="danger" role="alert" className="mb-5">
          {actionError}
        </Callout>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[1.35fr_1fr] lg:items-start">
        <div className="min-w-0 space-y-6">
          {/* ------------------------------------------------ next action */}
          <Panel lane strong eyebrow="Agora" title={req.is_late ? 'Prestação de contas atrasada' : meta.label}>
            <p>{meta.staff}</p>

            {reviewing ? (
              <p className="mt-2 text-[0.93rem] text-muted">
                Quando não sobrar documento a conferir, o sistema conclui sozinho: com alguma recusa, o pedido vai para “Pendente de
                correção” e o atleta recebe o e-mail; com tudo aceito, vai para “Apto”.
              </p>
            ) : null}

            {req.status === 'apto' ? (
              <>
                <p className="mt-2 text-[0.93rem] text-muted">“Apto” quer dizer só que os documentos estão completos e válidos. A decisão é da Secretaria.</p>
                <div className="mt-4 flex flex-col gap-2.5 sm:flex-row">
                  <Button variant="primary" icon="check" loading={busy === 'deferir'} disabled={Boolean(busy)} onClick={() => run('deferir', () => api.admin.decide(req.id, 'deferido'))} className="sm:flex-1">
                    Deferir
                  </Button>
                  <Button variant="danger" icon="x" disabled={Boolean(busy)} onClick={() => openAsk({ kind: 'indeferir' })} className="sm:flex-1">
                    Indeferir
                  </Button>
                </div>
              </>
            ) : null}

            {req.status === 'deferido' ? (
              <div className="mt-4 border border-dashed border-navy-900 bg-mist p-3.5">
                <p className="eyebrow text-muted">Simulação do protótipo</p>
                <p className="mt-1 text-[0.92rem]">No sistema real, isto acontece sozinho quando a competição termina.</p>
                <Button variant="primary" fullWidth className="mt-3" loading={busy === 'fim'} onClick={() => run('fim', () => api.admin.simulateCompetitionEnd(req.id))}>
                  Simular fim da competição
                </Button>
              </div>
            ) : null}

            {req.status === 'aguardando_prestacao' ? (
              <>
                <Callout tone={req.is_late ? 'danger' : 'dark'} className="mt-4" title={req.is_late ? `O prazo terminou em ${formatDate(req.accountability_due_date)}.` : `Prazo: até ${formatDate(req.accountability_due_date)}.`}>
                  3 dias úteis depois do fim da competição. Os formulários chegam em papel.
                </Callout>
                <Button variant="primary" fullWidth icon="check" className="mt-4" loading={busy === 'entregue'} onClick={() => run('entregue', () => api.admin.markAccountabilityDelivered(req.id))}>
                  Marcar prestação como entregue
                </Button>
              </>
            ) : null}

            {req.status === 'indeferido' && req.decision_reason ? (
              <Callout tone="danger" className="mt-4" title="Motivo do indeferimento">
                {req.decision_reason}
              </Callout>
            ) : null}
            {req.status === 'prestacao_entregue' && req.accountability_delivered_at ? (
              <p className="mt-2 text-muted">Entregue em {formatDateTime(req.accountability_delivered_at)}.</p>
            ) : null}
          </Panel>

          {/* -------------------------------------------------- documents */}
          <section>
            <h2 className="mb-3 text-[1.4rem]">Documentos</h2>
            <div className="space-y-4">
              {req.documents.map((doc) => (
                <div key={doc.id} className={`panel ${doc.status === 'pendente' && reviewing ? 'panel-strong' : ''}`}>
                  <div className="p-4 sm:p-5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <h3 className="text-[1.12rem]">{DOC_META[doc.type].label}</h3>
                      <DocStatusBadge status={doc.status} />
                    </div>
                    <p className="mt-1 text-[0.88rem] text-muted">
                      {doc.version > 1 ? `Reenviado pelo atleta (${doc.version}ª versão) em ` : 'Enviado em '}
                      {formatDateTime(doc.uploaded_at)}
                    </p>
                    <div className="mt-3">
                      <DocPreview doc={doc} />
                    </div>
                    {doc.status === 'recusado' && doc.rejection_reason ? (
                      <p className="mt-3 text-[0.95rem] text-bad">
                        <strong>Motivo da recusa:</strong> {doc.rejection_reason}
                      </p>
                    ) : null}
                    {reviewing ? (
                      <div className="mt-4 grid grid-cols-2 gap-2.5">
                        <Button
                          variant={doc.status === 'aceito' ? 'secondary' : 'primary'}
                          icon="check"
                          loading={busy === `ok-${doc.id}`}
                          disabled={Boolean(busy) || doc.status === 'aceito'}
                          onClick={() => run(`ok-${doc.id}`, () => api.admin.reviewDocument(doc.id, true))}
                        >
                          {doc.status === 'aceito' ? 'Aceito' : 'Aceitar'}
                        </Button>
                        <Button variant="danger" icon="x" disabled={Boolean(busy)} onClick={() => openAsk({ kind: 'recusar', doc })}>
                          Recusar
                        </Button>
                      </div>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>

        <div className="min-w-0 space-y-6">
          <Panel eyebrow="Dados" title="Atleta">
            <DefinitionList
              columns={1}
              items={[
                { label: 'CPF', value: formatCpf(req.athlete_cpf) },
                { label: 'Nascimento', value: formatDate(req.athlete_birth_date) },
                { label: 'Modalidade', value: req.sport },
                { label: 'E-mail', value: req.athlete_email },
                { label: 'Telefone', value: req.athlete_phone },
                { label: 'Endereço', value: [req.athlete_address, req.athlete_city].filter(Boolean).join(' · ') },
                req.athlete_sex ? { label: 'Sexo', value: req.athlete_sex } : null,
                req.athlete_education ? { label: 'Escolaridade', value: req.athlete_education } : null,
                req.athlete_nationality ? { label: 'Nacionalidade', value: req.athlete_nationality } : null,
                req.athlete_race ? { label: 'Raça/cor', value: req.athlete_race } : null,
              ]}
            />
            {req.is_minor ? (
              <>
                <h4 className="mb-1 mt-5 text-[1.05rem]">Responsável</h4>
                <DefinitionList
                  columns={1}
                  items={[
                    { label: 'Nome', value: req.guardian_name },
                    { label: 'CPF', value: req.guardian_cpf ? formatCpf(req.guardian_cpf) : '' },
                    { label: 'E-mail', value: req.guardian_email },
                    { label: 'Telefone', value: req.guardian_phone },
                  ]}
                />
              </>
            ) : null}
          </Panel>

          <Panel eyebrow="Dados" title="Competição e prazo">
            <DefinitionList
              columns={1}
              items={[
                { label: 'Competição', value: `${req.competition_name}${req.competition_city ? ` · ${req.competition_city}` : ''}` },
                { label: 'Datas', value: `${formatDate(req.competition_start_date)} a ${formatDate(req.competition_end_date)}` },
                { label: 'Prazo do pedido (45 a 90 dias antes)', value: `${formatDate(req.window_open)} a ${formatDate(req.window_close)}` },
                { label: 'Pedido feito em', value: formatDateTime(req.created_at) },
                { label: 'Prestação de contas até', value: formatDate(req.accountability_due_date) },
              ]}
            />
            {req.window_override ? (
              <Callout tone="warning" className="mt-4" title="Prazo liberado pela Secretaria">
                {req.override_reason}
              </Callout>
            ) : null}
          </Panel>

          <ButtonLink to={`/p/${req.access_token}`} icon="eye" fullWidth>
            Abrir a página do atleta
          </ButtonLink>

          <Panel eyebrow="Histórico" title="Andamento">
            <Timeline
              items={events.map((e, i) => ({
                title: e.to_status ? STATUS_META[e.to_status].label : 'Atualização',
                note: e.note,
                time: formatDateTime(e.created_at),
                actor: ACTOR_LABEL[e.actor],
                tone: e.to_status ? STATUS_META[e.to_status].tone : 'neutral',
                current: i === 0,
              }))}
            />
          </Panel>

          <section>
            <h2 className="mb-1 text-[1.25rem]">E-mails (simulação)</h2>
            <p className="mb-3 text-[0.93rem] text-muted">Aparecem na tela e ficam registrados. Nada é enviado de verdade.</p>
            <div className="space-y-3">
              {emails.map((e, i) => (
                <EmailPreview key={`${e.kind}-${e.created_at}`} email={e} link={link} collapsible defaultOpen={i === 0} />
              ))}
            </div>
          </section>
        </div>
      </div>

      <Modal
        open={ask !== null}
        onClose={() => setAsk(null)}
        title={ask?.kind === 'recusar' ? `Recusar: ${DOC_META[ask.doc.type].label}` : 'Indeferir pedido'}
        footer={
          <>
            <Button variant="danger" loading={busy === 'modal'} onClick={confirmAsk}>
              {ask?.kind === 'recusar' ? 'Recusar documento' : 'Indeferir pedido'}
            </Button>
            <Button onClick={() => setAsk(null)} disabled={busy === 'modal'}>
              Cancelar
            </Button>
          </>
        }
      >
        <Field
          label={ask?.kind === 'recusar' ? 'Motivo da recusa' : 'Motivo do indeferimento'}
          hint={ask?.kind === 'recusar' ? 'O atleta lê este texto na página dele e no e-mail. Diga o que corrigir.' : 'O atleta lê este texto na página dele e no e-mail.'}
          error={reasonError}
        >
          {(p) => (
            <Textarea
              {...p}
              value={reason}
              onChange={(e) => {
                setReason(e.target.value)
                setReasonError(null)
              }}
            />
          )}
        </Field>
        {ask?.kind === 'recusar' ? (
          <div className="mt-4">
            <p className="mb-2 text-[0.88rem] font-semibold text-muted">Toque para usar:</p>
            <div className="flex flex-col gap-2">
              {REJECT_SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  className="flex min-h-[3rem] items-center gap-2 border border-line px-3 py-2 text-left text-[0.94rem] hover:border-navy-900 hover:bg-mist"
                  onClick={() => {
                    setReason(s)
                    setReasonError(null)
                  }}
                >
                  <Icon name="plus" size={16} />
                  {s}
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </Modal>
    </AdminShell>
  )
}
