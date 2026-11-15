/**
 * Toasts and the modal.
 *
 *   const toast = useToast()
 *   toast({ title: 'E-mail enviado para ana@exemplo.com', description: 'Simulação: aparece só na tela.', icon: 'mail' })
 *
 *   <Modal open={open} onClose={close} title="Recusar documento" footer={<>…buttons…</>}>…</Modal>
 */
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Icon, type IconName } from './core'

/* ------------------------------------------------------------------ toast */

interface ToastInput {
  title: string
  description?: string
  icon?: IconName
  tone?: 'default' | 'success' | 'danger'
}
interface ToastItem extends ToastInput {
  id: number
}

const ToastContext = createContext<(t: ToastInput) => void>(() => {})

export const useToast = () => useContext(ToastContext)

/** Convenience for the simulated e-mails: one toast per new message. */
export function emailToast(toast: (t: ToastInput) => void, toAddress: string) {
  toast({
    title: `E-mail enviado para ${toAddress}`,
    description: 'Simulação: o e-mail aparece só aqui na tela.',
    icon: 'mail',
  })
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])
  const nextId = useRef(1)

  const push = useCallback((t: ToastInput) => {
    const id = nextId.current++
    setItems((list) => [...list.slice(-2), { ...t, id }])
    window.setTimeout(() => setItems((list) => list.filter((x) => x.id !== id)), 6000)
  }, [])

  return (
    <ToastContext.Provider value={push}>
      {children}
      <div
        className="no-print pointer-events-none fixed inset-x-0 bottom-0 z-[70] flex flex-col items-center gap-2 p-3 sm:items-end sm:p-5"
        aria-live="polite"
        role="status"
      >
        {items.map((t) => (
          <div
            key={t.id}
            className="rise pointer-events-auto flex w-full max-w-[26rem] items-start gap-3 border-l-4 bg-navy-950 p-4 text-white"
            style={{
              borderLeftColor:
                t.tone === 'danger' ? 'var(--color-bad)' : 'var(--color-lime)',
            }}
          >
            <Icon name={t.icon ?? (t.tone === 'danger' ? 'alert' : 'check')} size={22} className="mt-0.5 text-lime" />
            <div className="min-w-0 flex-1">
              <p className="break-words font-bold leading-snug">{t.title}</p>
              {t.description ? <p className="mt-0.5 text-[0.9rem] text-white/75">{t.description}</p> : null}
            </div>
            <button
              type="button"
              className="-m-2 flex h-11 w-11 shrink-0 items-center justify-center text-white/70 hover:text-white"
              aria-label="Fechar aviso"
              onClick={() => setItems((list) => list.filter((x) => x.id !== t.id))}
            >
              <Icon name="x" size={18} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

/* ------------------------------------------------------------------ modal */

export function Modal({
  open,
  onClose,
  title,
  children,
  footer,
}: {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
  /** Action buttons. On a phone they stack, the main one first. */
  footer?: ReactNode
}) {
  const titleId = useId()
  const panelRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose

  useEffect(() => {
    if (!open) return
    const previous = document.activeElement as HTMLElement | null
    const panel = panelRef.current
    const focusable = panel?.querySelector<HTMLElement>('textarea, input, select, button:not([data-close])')
    ;(focusable ?? panel)?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeRef.current()
      if (e.key === 'Tab' && panel) {
        const nodes = Array.from(
          panel.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])'),
        )
        if (!nodes.length) return
        const first = nodes[0]
        const last = nodes[nodes.length - 1]
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first.focus()
        }
      }
    }
    document.addEventListener('keydown', onKey)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
      previous?.focus?.()
    }
  }, [open])

  if (!open) return null
  return (
    <div className="no-print fixed inset-0 z-[60] flex items-end justify-center sm:items-center sm:p-6">
      <div className="absolute inset-0 bg-navy-950/70" onClick={onClose} aria-hidden="true" />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="rise relative flex max-h-[92dvh] w-full max-w-[34rem] flex-col border-[1.5px] border-navy-900 bg-white outline-none"
      >
        <div className="lane" />
        <header className="flex items-start justify-between gap-4 px-5 pt-5 sm:px-6">
          <h2 id={titleId} className="text-[1.4rem]">
            {title}
          </h2>
          <button
            type="button"
            data-close
            onClick={onClose}
            aria-label="Fechar"
            className="-mr-2 -mt-2 flex h-12 w-12 shrink-0 items-center justify-center hover:bg-mist"
          >
            <Icon name="x" size={22} />
          </button>
        </header>
        <div className="overflow-y-auto px-5 py-4 sm:px-6">{children}</div>
        {footer ? (
          <footer className="flex flex-col gap-2.5 border-t border-line px-5 py-4 sm:flex-row-reverse sm:px-6">{footer}</footer>
        ) : null}
      </div>
    </div>
  )
}
