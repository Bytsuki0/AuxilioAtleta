import { useCallback, useEffect, useRef, useState } from 'react'
import { useParams } from 'react-router'
import { PageShell } from '@/components/layout'
import {
  Button,
  ButtonLink,
  Callout,
  DocStatusBadge,
  EmailPreview,
  EmptyState,
  FileField,
  Icon,
  Skeleton,
  StatusBadge,
  Timeline,
  emailToast,
  useToast,
  type FileFieldStatus,
} from '@/components/ui'
import { api, ApiError } from '@/lib/api'
import { formatDate, formatDateTime } from '@/lib/dates'
import { DOC_META } from '@/lib/documents'
import { exampleFile } from '@/lib/demo'
import { privateLink } from '@/lib/email'
import { ACTOR_LABEL, STATUS_META } from '@/lib/status'
import type { DocType, PublicRequest } from '@/lib/types'
import { newUploadFolder, uploadDocument, UploadError } from '@/lib/upload'

interface Resend {
  status: FileFieldStatus
  name?: string
  preview?: string | null
  error?: string | null
}

export default function PedidoStatus() {
  const { token = '' } = useParams()
  const toast = useToast()
  const [req, setReq] = useState<PublicRequest | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [resend, setResend] = useState<Partial<Record<DocType, Resend>>>({})
  const [justFixed, setJustFixed] = useState(false)
  const emailCount = useRef<number | null>(null)

  const apply = useCallback(
    (next: PublicRequest) => {
      if (emailCount.current !== null && next.emails.length > emailCount.current) {
        for (const e of next.emails.slice(emailCount.current)) emailToast(toast, e.to_address)
      }
      emailCount.current = next.emails.length
      setReq((prev) => (prev && prev.updated_at === next.updated_at && prev.emails.length === next.emails.length && JSON.stringify(prev.documents) === JSON.stringify(next.documents) ? prev : next))
    },
    [toast],
  )

  const fetchNow = useCallback(
    async (quiet = false) => {
      if (!quiet) setRefreshing(true)
      try {
        apply(await api.getRequestByToken(token))
        setError(null)
      } catch (err) {
        if (!quiet || !emailCount.current) setError(err instanceof ApiError ? err.message : 'Algo deu errado. Tente de novo.')
      } finally {
        if (!quiet) setRefreshing(false)
      }
    },
    [apply, token],
  )

  useEffect(() => {
    emailCount.current = null
    setReq(null)
    fetchNow()
    // the demo switches between this page and the servidora's panel: keep it fresh
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') fetchNow(true)
    }, 5000)
    const onVisible = () => document.visibilityState === 'visible' && fetchNow(true)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [fetchNow])

  async function sendFix(type: DocType, file: File) {
    const preview = file.type.startsWith('image/') ? URL.createObjectURL(file) : null
    setResend((r) => ({ ...r, [type]: { status: 'uploading', name: file.name, preview } }))
    try {
      const path = await uploadDocument(newUploadFolder(), type, file)
      const next = await api.replaceDocument(token, type, path)
      apply(next)
      setResend((r) => ({ ...r, [type]: undefined }))
      setJustFixed(true)
    } catch (err) {
      const message = err instanceof UploadError || err instanceof ApiError ? err.message : 'Não foi possível enviar. Tente de novo.'
      setResend((r) => ({ ...r, [type]: { status: 'error', error: message } }))
    }
  }

  if (error && !req) {
    return (
      <PageShell>
        <EmptyState
          title="Não encontramos este pedido."
          action={
            <>
              <ButtonLink to="/acompanhar" variant="primary">
                Colar meu link
              </ButtonLink>
              <ButtonLink to="/pedido">Fazer pedido</ButtonLink>
            </>
          }
        >
          {error}
        </EmptyState>
      </PageShell>
    )
  }

  if (!req) {
    return (
      <PageShell>
        <div className="space-y-4" role="status" aria-label="Carregando o pedido">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-12 w-64" />
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      </PageShell>
    )
  }

  const meta = STATUS_META[req.status]
  const rejected = req.documents.filter((d) => d.status === 'recusado')
  const due = req.accountability_due_date
  const link = privateLink(token)
  const emails = [...req.emails].reverse()
  const events = [...req.events].reverse()

  return (
    <PageShell>
      <p className="eyebrow text-muted">
        Meu pedido<span className="slash">/</span>
        {req.protocol}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <StatusBadge status={req.status} late={req.is_late} />
        {req.window_override ? <span className="tag">Prazo liberado pela Secretaria</span> : null}
      </div>
      <h1 className="mt-3 text-[2rem] sm:text-[2.5rem]">{req.is_late ? 'Prestação de contas atrasada' : meta.label}</h1>
      <p className="mt-2 text-[1.08rem]">{meta.athlete}</p>
      <p className="mt-3 text-muted">
        {req.athlete_name} · {req.competition_name}
        {req.competition_city ? `, ${req.competition_city}` : ''} · {formatDate(req.competition_start_date)}
        {req.competition_end_date !== req.competition_start_date ? ` a ${formatDate(req.competition_end_date)}` : ''}
      </p>

      {/* ------------------------------------------------ what to do now */}
      <div className="mt-7 space-y-4">
        {req.status === 'pendente_correcao' ? (
          <div className="panel panel-strong">
            <div className="lane" />
            <div className="space-y-4 p-4 sm:p-6">
              <div>
                <h2 className="text-[1.4rem]">Corrija só {rejected.length === 1 ? 'o documento recusado' : 'os documentos recusados'}</h2>
                <p className="mt-1.5 text-muted">O resto do pedido está guardado. Você não precisa preencher nada de novo.</p>
              </div>
              {rejected.map((d) => {
                const r = resend[d.type]
                return (
                  <div key={d.type} className="space-y-3">
                    <Callout tone="danger" title={`${DOC_META[d.type].label}: recusado`}>
                      <span className="font-semibold">Motivo:</span> {d.rejection_reason}
                    </Callout>
                    <FileField
                      label={`Enviar de novo: ${DOC_META[d.type].label}`}
                      hint={DOC_META[d.type].hint}
                      help={DOC_META[d.type].help}
                      status={r?.status ?? 'empty'}
                      fileName={r?.name}
                      previewUrl={r?.preview}
                      error={r?.error}
                      onSelect={(file) => sendFix(d.type, file)}
                      extra={
                        <>
                          <span className="text-muted">Protótipo:</span>
                          <button type="button" className="link min-h-[2.5rem]" onClick={async () => sendFix(d.type, await exampleFile(d.type))}>
                            usar exemplo
                          </button>
                        </>
                      }
                    />
                  </div>
                )
              })}
            </div>
          </div>
        ) : null}

        {justFixed && req.status === 'em_analise' ? (
          <Callout tone="success" role="status" title="Documento enviado.">
            A Secretaria vai conferir de novo. Você não precisa fazer mais nada agora.
          </Callout>
        ) : null}

        {req.status === 'indeferido' ? (
          <Callout tone="danger" title="Motivo do indeferimento">
            {req.decision_reason}
            <span className="mt-1 block">Em caso de dúvida, fale com a Secretaria de Esporte e Lazer.</span>
          </Callout>
        ) : null}

        {req.status === 'deferido' && due ? (
          <Callout tone="info" title="Depois da competição: prestação de contas">
            Entregue a prestação de contas na Secretaria em até 3 dias úteis depois do fim da competição: até{' '}
            <strong>{formatDate(due, 'text')}</strong>.
          </Callout>
        ) : null}

        {req.status === 'aguardando_prestacao' && due ? (
          <Callout
            tone={req.is_late ? 'danger' : 'dark'}
            title={req.is_late ? `O prazo terminou em ${formatDate(due, 'text')}.` : `Entregue até ${formatDate(due, 'text')}.`}
          >
            <ul className="mt-1 space-y-1">
              <li>
                <strong>O que entregar:</strong> os formulários de prestação de contas preenchidos, impressos e assinados.
              </li>
              <li>
                <strong>Onde:</strong> na Secretaria Municipal de Esporte e Lazer.
              </li>
              {req.is_late ? (
                <li>
                  <strong>O que fazer agora:</strong> procure a Secretaria o quanto antes.
                </li>
              ) : null}
            </ul>
          </Callout>
        ) : null}

        {req.status === 'prestacao_entregue' ? (
          <Callout tone="success" title="Pedido concluído.">
            A prestação de contas foi entregue{req.accountability_delivered_at ? ` em ${formatDateTime(req.accountability_delivered_at)}` : ''}.
          </Callout>
        ) : null}
      </div>

      {/* ------------------------------------------------------ documents */}
      <section className="mt-10">
        <h2 className="text-[1.4rem]">Documentos</h2>
        <ul className="mt-4 border-t-[1.5px] border-navy-900">
          {req.documents.map((d) => (
            <li key={d.type} className="border-b border-line py-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-2 font-semibold">
                  <Icon
                    name={d.status === 'aceito' ? 'check' : d.status === 'recusado' ? 'x' : 'clock'}
                    size={18}
                    className={d.status === 'aceito' ? 'text-ok' : d.status === 'recusado' ? 'text-bad' : 'text-muted'}
                  />
                  {DOC_META[d.type].label}
                </span>
                <DocStatusBadge status={d.status} />
              </div>
              {d.status === 'recusado' && d.rejection_reason ? (
                <p className="mt-1.5 pl-[1.65rem] text-[0.95rem] text-bad">Motivo: {d.rejection_reason}</p>
              ) : null}
              {d.version > 1 && d.status !== 'recusado' ? (
                <p className="mt-1 pl-[1.65rem] text-[0.9rem] text-muted">Enviado de novo em {formatDateTime(d.uploaded_at)}</p>
              ) : null}
            </li>
          ))}
        </ul>
      </section>

      {/* -------------------------------------------------------- history */}
      <section className="mt-10">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-[1.4rem]">Andamento</h2>
          <Button size="sm" icon="refresh" loading={refreshing} onClick={() => fetchNow()}>
            Atualizar
          </Button>
        </div>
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
      </section>

      {/* --------------------------------------------------------- e-mails */}
      {emails.length ? (
        <section className="mt-10">
          <h2 className="text-[1.4rem]">E-mails (simulação)</h2>
          <p className="mb-4 mt-1 text-muted">No protótipo, os e-mails aparecem aqui em vez de serem enviados.</p>
          <div className="space-y-3">
            {emails.map((e, i) => (
              <EmailPreview key={`${e.kind}-${e.created_at}`} email={e} link={link} collapsible defaultOpen={i === 0} />
            ))}
          </div>
        </section>
      ) : null}
    </PageShell>
  )
}
