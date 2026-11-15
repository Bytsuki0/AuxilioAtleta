/**
 * Stepper, Timeline and the simulated e-mail preview.
 */
import type { ReactNode } from 'react'
import { emailBodyParts, EMAIL_KIND_LABEL } from '@/lib/email'
import { formatDateTime } from '@/lib/dates'
import type { Tone } from '@/lib/status'
import type { SimulatedEmail } from '@/lib/types'
import { Icon } from './core'

/** <Stepper steps={['Competição', 'Atleta', 'Documentos']} current={1} /> (0-based) */
export function Stepper({ steps, current }: { steps: string[]; current: number }) {
  return (
    <ol className="grid border border-line" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
      {steps.map((label, i) => {
        const state = i < current ? 'done' : i === current ? 'current' : 'todo'
        return (
          <li
            key={label}
            aria-current={state === 'current' ? 'step' : undefined}
            className={`relative min-w-0 px-2.5 pb-3 pt-3.5 sm:px-4 ${i > 0 ? 'border-l border-line' : ''} ${state === 'current' ? 'bg-white' : 'bg-mist'}`}
          >
            {state === 'current' ? <div className="lane absolute inset-x-0 top-0" /> : null}
            <div className="flex items-center gap-2">
              <span className={`numeral text-[1.35rem] ${state === 'todo' ? 'text-[#9aa8bd]' : 'text-navy-900'}`}>
                {String(i + 1).padStart(2, '0')}
              </span>
              {state === 'done' ? <Icon name="check" size={18} className="text-ok" /> : null}
            </div>
            <p className={`mt-1 text-[0.8rem] font-bold leading-tight sm:text-[0.9rem] ${state === 'todo' ? 'text-muted' : 'text-navy-900'}`}>
              {label}
              {state === 'done' ? <span className="sr-only"> (concluído)</span> : null}
            </p>
          </li>
        )
      })}
    </ol>
  )
}

export interface TimelineItem {
  title: string
  note?: string | null
  time?: string | null
  /** Small label on the right: who did it. */
  actor?: string
  tone?: Tone
  current?: boolean
}

const MARK: Record<Tone, string> = {
  neutral: 'var(--color-muted)',
  info: 'var(--color-info)',
  progress: 'var(--color-cyan)',
  warning: 'var(--color-warn-mark)',
  success: 'var(--color-ok)',
  danger: 'var(--color-bad)',
  dark: 'var(--color-navy-900)',
}

/** Status history. Items in the order they should be read. */
export function Timeline({ items }: { items: TimelineItem[] }) {
  return (
    <ol className="relative">
      {items.map((item, i) => (
        <li key={i} className="relative flex gap-4 pb-5 last:pb-0">
          {i < items.length - 1 ? <span className="absolute left-[0.4rem] top-4 h-full w-px bg-line" aria-hidden="true" /> : null}
          <span
            className="relative mt-1.5 h-[0.85rem] w-[0.85rem] shrink-0"
            style={{
              background: item.current ? MARK[item.tone ?? 'dark'] : '#fff',
              border: `2px solid ${MARK[item.tone ?? 'dark']}`,
            }}
            aria-hidden="true"
          />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <p className={`leading-snug ${item.current ? 'font-bold' : 'font-semibold'}`}>{item.title}</p>
              {item.time ? <time className="text-[0.84rem] text-muted">{item.time}</time> : null}
            </div>
            {item.note ? <p className="mt-0.5 text-[0.93rem] text-muted">{item.note}</p> : null}
            {item.actor ? <p className="mt-0.5 text-[0.8rem] font-semibold uppercase tracking-wider text-muted">{item.actor}</p> : null}
          </div>
        </li>
      ))}
    </ol>
  )
}

/**
 * A SIMULATED e-mail, drawn like a message. Nothing is ever sent.
 * `link` is the athlete's private link (replaces {{link}} in the body).
 * `collapsible` renders it closed, showing only the subject.
 */
export function EmailPreview({
  email,
  link,
  collapsible = false,
  defaultOpen = false,
}: {
  email: SimulatedEmail
  link?: string
  collapsible?: boolean
  defaultOpen?: boolean
}) {
  const head = (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span className="flex items-center gap-2 text-[0.8rem] font-bold uppercase tracking-wider text-muted">
        <Icon name="mail" size={16} />
        {EMAIL_KIND_LABEL[email.kind]}
      </span>
      <span className="text-[0.82rem] text-muted">{formatDateTime(email.created_at)}</span>
    </div>
  )
  const body: ReactNode = (
    <>
      <dl className="mt-3 space-y-1 border-t border-line pt-3 text-[0.93rem]">
        <div className="flex gap-2">
          <dt className="w-[4.4rem] shrink-0 text-muted">Para</dt>
          <dd className="min-w-0 break-all font-semibold">{email.to_address}</dd>
        </div>
        <div className="flex gap-2">
          <dt className="w-[4.4rem] shrink-0 text-muted">Assunto</dt>
          <dd className="min-w-0 font-semibold">{email.subject}</dd>
        </div>
      </dl>
      <p className="mt-3 whitespace-pre-wrap break-words border-t border-line pt-3 text-[0.96rem] leading-relaxed">
        {emailBodyParts(email.body, link).map((part, i) =>
          part.type === 'link' ? (
            <a key={i} href={part.href} className="link break-all">
              {part.text}
            </a>
          ) : (
            <span key={i}>{part.text}</span>
          ),
        )}
      </p>
      <p className="mt-3 border-t border-line pt-2.5 text-[0.82rem] font-semibold text-muted">
        Simulação: nenhum e-mail foi enviado de verdade.
      </p>
    </>
  )

  if (collapsible) {
    return (
      <details className="panel group" open={defaultOpen}>
        <summary className="flex min-h-[3.25rem] cursor-pointer list-none items-center gap-3 p-4 [&::-webkit-details-marker]:hidden">
          <div className="min-w-0 flex-1">
            {head}
            <p className="mt-1 truncate font-semibold">{email.subject}</p>
          </div>
          <Icon name="chevron-down" size={20} className="transition-transform group-open:rotate-180" />
        </summary>
        <div className="px-4 pb-4">{body}</div>
      </details>
    )
  }
  return (
    <div className="panel p-4">
      {head}
      {body}
    </div>
  )
}
