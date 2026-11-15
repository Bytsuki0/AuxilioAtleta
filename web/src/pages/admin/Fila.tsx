import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { AdminShell } from '@/components/layout'
import { Button, Callout, CopyField, EmptyState, Field, Modal, Skeleton, StatusBadge, Textarea } from '@/components/ui'
import { api, ApiError } from '@/lib/api'
import { daysUntilLabel, formatDate, formatDateTime } from '@/lib/dates'
import { CLOSED_STATUSES, STATUS_META, STATUS_ORDER } from '@/lib/status'
import type { AdminRequestSummary, OverrideCode, RequestStatus } from '@/lib/types'
import { useStaff } from './useStaff'

type Filter = 'abertos' | 'todos' | RequestStatus

function docsText(r: AdminRequestSummary): string {
  const parts = [`${r.docs_accepted} de ${r.docs_total} aceitos`]
  if (r.docs_rejected) parts.push(`${r.docs_rejected} recusado${r.docs_rejected > 1 ? 's' : ''}`)
  if (r.docs_pending) parts.push(`${r.docs_pending} a conferir`)
  return parts.join(' · ')
}

export default function AdminFila() {
  const ready = useStaff()
  const [rows, setRows] = useState<AdminRequestSummary[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState<Filter>('abertos')
  const [refreshing, setRefreshing] = useState(false)
  const [overrideOpen, setOverrideOpen] = useState(false)

  const fetchNow = useCallback(async (quiet = false) => {
    if (!quiet) setRefreshing(true)
    try {
      setRows(await api.admin.listRequests())
      setError(null)
    } catch (err) {
      if (!quiet) setError(err instanceof ApiError ? err.message : 'Algo deu errado. Tente de novo.')
    } finally {
      if (!quiet) setRefreshing(false)
    }
  }, [])

  useEffect(() => {
    if (!ready) return
    fetchNow()
    const timer = window.setInterval(() => document.visibilityState === 'visible' && fetchNow(true), 6000)
    return () => window.clearInterval(timer)
  }, [ready, fetchNow])

  const counts = useMemo(() => {
    const c: Partial<Record<RequestStatus, number>> = {}
    for (const r of rows ?? []) c[r.status] = (c[r.status] ?? 0) + 1
    return c
  }, [rows])
  const open = (rows ?? []).filter((r) => !CLOSED_STATUSES.includes(r.status))
  const shown = filter === 'abertos' ? open : filter === 'todos' ? (rows ?? []) : (rows ?? []).filter((r) => r.status === filter)

  const chip = (value: Filter, label: string, n: number) => (
    <button
      key={value}
      type="button"
      aria-pressed={filter === value}
      onClick={() => setFilter(value)}
      className={`flex min-h-[2.9rem] shrink-0 items-center gap-2 border-[1.5px] border-navy-900 px-3.5 text-[0.9rem] font-bold ${
        filter === value ? 'bg-navy-900 text-white' : 'bg-white hover:bg-mist'
      }`}
    >
      {label}
      <span className={`text-[0.82rem] font-semibold ${filter === value ? 'text-lime' : 'text-muted'}`}>{n}</span>
    </button>
  )

  return (
    <AdminShell
      title="Fila de pedidos"
      actions={
        <>
          <Button size="sm" icon="refresh" loading={refreshing} onClick={() => fetchNow()}>
            Atualizar
          </Button>
          <Button size="sm" icon="plus" onClick={() => setOverrideOpen(true)}>
            Liberar fora do prazo
          </Button>
        </>
      }
    >
      <p className="-mt-3 mb-5 text-muted">Em ordem de prazo: a competição mais próxima aparece primeiro.</p>

      <div className="-mx-4 mb-5 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0" role="group" aria-label="Filtrar por situação">
        {chip('abertos', 'Abertos', open.length)}
        {STATUS_ORDER.filter((s) => counts[s]).map((s) => chip(s, STATUS_META[s].label, counts[s] ?? 0))}
        {chip('todos', 'Todos', rows?.length ?? 0)}
      </div>

      {error ? (
        <Callout tone="danger" role="alert" className="mb-5">
          {error}
        </Callout>
      ) : null}

      {!ready || rows === null ? (
        <div className="space-y-3" role="status" aria-label="Carregando a fila">
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
        </div>
      ) : shown.length === 0 ? (
        <EmptyState title="Nenhum pedido nesta situação.">Escolha outro filtro para ver os demais pedidos.</EmptyState>
      ) : (
        <ul className="border-t-[1.5px] border-navy-900 bg-white">
          {shown.map((r) => (
            <li key={r.id} className="border-x border-b border-line">
              <Link
                to={`/admin/pedido/${r.id}`}
                className="grid gap-x-6 gap-y-2 p-4 hover:bg-mist sm:p-5 lg:grid-cols-[9.5rem_1fr_15rem] lg:items-center"
              >
                <div className="flex items-baseline justify-between gap-3 lg:block">
                  <p className="numeral text-[1.55rem] leading-none lg:text-[1.7rem]">
                    {r.days_until_competition >= 0 ? r.days_until_competition : '—'}
                    <span className="ml-1.5 font-sans text-[0.8rem] font-semibold tracking-normal text-muted">
                      {r.days_until_competition >= 0 ? (r.days_until_competition === 1 ? 'dia' : 'dias') : ''}
                    </span>
                  </p>
                  <p className="text-[0.86rem] text-muted lg:mt-1">
                    {daysUntilLabel(r.days_until_competition)} · {formatDate(r.competition_start_date, 'short')}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="truncate text-[1.1rem] font-bold leading-snug">{r.athlete_name}</p>
                  <p className="truncate text-[0.95rem] text-muted">
                    {r.sport} · {r.competition_name}
                  </p>
                  <p className="mt-1 text-[0.88rem] text-muted">
                    {r.protocol} · {docsText(r)}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 lg:justify-end">
                  {r.is_minor ? <span className="tag">Menor de 18</span> : null}
                  {r.window_override ? <span className="tag">Prazo liberado</span> : null}
                  <StatusBadge status={r.status} late={r.is_late} />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <OverrideModal open={overrideOpen} onClose={() => setOverrideOpen(false)} />
    </AdminShell>
  )
}

/** Window override: a link that lets ONE request in outside the 45–90 day window. */
function OverrideModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [created, setCreated] = useState<OverrideCode | null>(null)
  const [list, setList] = useState<OverrideCode[]>([])

  useEffect(() => {
    if (!open) return
    setCreated(null)
    setReason('')
    setError(null)
    api.admin.listOverrides().then(setList).catch(() => setList([]))
  }, [open])

  async function create() {
    setBusy(true)
    setError(null)
    try {
      const o = await api.admin.createOverride(reason)
      setCreated(o)
      setList((l) => [o, ...l])
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Algo deu errado. Tente de novo.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Liberar pedido fora do prazo"
      footer={
        created ? (
          <Button variant="primary" onClick={onClose}>
            Concluir
          </Button>
        ) : (
          <>
            <Button variant="primary" loading={busy} onClick={create}>
              Gerar link de liberação
            </Button>
            <Button onClick={onClose}>Cancelar</Button>
          </>
        )
      }
    >
      {created ? (
        <div className="space-y-4">
          <Callout tone="success" title="Link criado.">
            Envie este link ao atleta. Com ele, o formulário aceita um pedido fora do prazo de 45 a 90 dias. O link vale para um
            pedido só.
          </Callout>
          <CopyField label="Link para o atleta" value={`${window.location.origin}/pedido?liberacao=${created.code}`} />
        </div>
      ) : (
        <div className="space-y-4">
          <p className="text-muted">
            O sistema guarda quem liberou e por quê. O motivo aparece no pedido.
          </p>
          <Field label="Motivo da liberação" error={error}>
            {(p) => <Textarea {...p} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ex.: a convocação chegou depois do prazo." />}
          </Field>
        </div>
      )}

      {list.length ? (
        <details className="mt-6 border-t border-line pt-3">
          <summary className="flex min-h-[2.75rem] cursor-pointer items-center font-semibold">Liberações anteriores ({list.length})</summary>
          <ul className="mt-2 space-y-2.5">
            {list.map((o) => (
              <li key={o.code} className="border-l-2 border-line pl-3 text-[0.92rem]">
                <p className="font-semibold">{o.reason}</p>
                <p className="text-muted">
                  {o.code} · {formatDateTime(o.created_at)} · {o.used_by_protocol ? `usada no pedido ${o.used_by_protocol}` : o.used_at ? 'usada' : 'ainda não usada'}
                </p>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </Modal>
  )
}
