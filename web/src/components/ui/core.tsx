/**
 * Core primitives of the Sporttech · Auxílio Atleta design system.
 * Sharp corners, hairlines, one lane line. Import from '@/components/ui'.
 */
import { useState, type AnchorHTMLAttributes, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { Link } from 'react-router'
import { DOC_STATUS_META, LATE_LABEL, LATE_TONE, STATUS_META, type Tone } from '@/lib/status'
import type { DocStatus, RequestStatus } from '@/lib/types'

/* ------------------------------------------------------------------ icons */

const ICONS = {
  'arrow-right': 'M4 12h15M13 6l6 6-6 6',
  'arrow-left': 'M20 12H5M11 6l-6 6 6 6',
  check: 'M4 12.5l5 5L20 6.5',
  x: 'M5 5l14 14M19 5L5 19',
  alert: 'M12 3l10 18H2L12 3zM12 10v5M12 17.6v.4',
  info: 'M3 3h18v18H3zM12 11v6M12 7v.4',
  upload: 'M12 16V4M6 10l6-6 6 6M4 20h16',
  camera: 'M3 7h4l2-3h6l2 3h4v13H3zM9 11h6v5H9z',
  file: 'M6 3h8l4 4v14H6zM14 3v4h4',
  calendar: 'M3 5h18v16H3zM3 10h18M8 3v4M16 3v4',
  clock: 'M3 3h18v18H3zM12 7v5l4 2',
  mail: 'M3 5h18v14H3zM3 6l9 7 9-7',
  copy: 'M8 8h12v12H8zM4 16V4h12',
  lock: 'M5 10h14v11H5zM8 10V4h8v6',
  user: 'M8 4h8v7H8zM4 21v-5h16v5',
  search: 'M4 4h11v11H4zM15 15l5 5',
  'chevron-right': 'M9 5l7 7-7 7',
  'chevron-down': 'M5 9l7 7 7-7',
  external: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6',
  download: 'M12 4v12M6 10l6 6 6-6M4 20h16',
  printer: 'M7 9V3h10v6M5 9h14v9H5zM8 15h8v6H8z',
  refresh: 'M4 12V5h13M14 2l3 3-3 3M20 12v7H7M10 22l-3-3 3-3',
  eye: 'M2 12l5-6h10l5 6-5 6H7zM10 10h4v4h-4z',
  filter: 'M3 5h18l-7 8v6l-4 2v-8z',
  logout: 'M10 4H4v16h6M15 8l4 4-4 4M19 12H9',
  flag: 'M5 21V4h13l-3 4 3 4H5',
  plus: 'M12 4v16M4 12h16',
} as const

export type IconName = keyof typeof ICONS

/** One stroke icon set with square caps, to match the sharp look. */
export function Icon({ name, size = 20, className = '' }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="square"
      strokeLinejoin="miter"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <path d={ICONS[name]} />
    </svg>
  )
}

/* ---------------------------------------------------------------- buttons */

type ButtonLook = {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger'
  size?: 'sm' | 'md' | 'lg'
  fullWidth?: boolean
  icon?: IconName
  iconRight?: IconName
}

const buttonClass = ({ variant = 'secondary', size = 'md', fullWidth }: ButtonLook, extra = '') =>
  ['btn', `btn-${variant}`, size === 'lg' ? 'btn-lg' : size === 'sm' ? 'btn-sm' : '', fullWidth ? 'btn-full' : '', extra]
    .filter(Boolean)
    .join(' ')

/** <Button variant="primary" iconRight="arrow-right" loading={saving}>Continuar</Button> */
export function Button({
  variant,
  size,
  fullWidth,
  icon,
  iconRight,
  loading = false,
  className,
  children,
  disabled,
  type = 'button',
  ...rest
}: ButtonLook & { loading?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type={type}
      className={buttonClass({ variant, size, fullWidth }, className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? <Spinner size={18} /> : icon ? <Icon name={icon} size={18} /> : null}
      <span>{children}</span>
      {iconRight && !loading ? <Icon name={iconRight} size={18} /> : null}
    </button>
  )
}

/** Same look as Button, for navigation: `to` (in-app) or `href` (external / new tab). */
export function ButtonLink({
  variant,
  size,
  fullWidth,
  icon,
  iconRight,
  to,
  href,
  className,
  children,
  ...rest
}: ButtonLook & { to?: string; href?: string } & AnchorHTMLAttributes<HTMLAnchorElement>) {
  const cls = buttonClass({ variant, size, fullWidth }, className)
  const inner = (
    <>
      {icon ? <Icon name={icon} size={18} /> : null}
      <span>{children}</span>
      {iconRight ? <Icon name={iconRight} size={18} /> : null}
    </>
  )
  if (to) {
    return (
      <Link to={to} className={cls} {...rest}>
        {inner}
      </Link>
    )
  }
  return (
    <a href={href} className={cls} {...rest}>
      {inner}
    </a>
  )
}

/* ----------------------------------------------------------- small pieces */

export function Spinner({ size = 20, label }: { size?: number; label?: string }) {
  return (
    <span role={label ? 'status' : undefined} className="inline-flex items-center gap-2">
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className="spin shrink-0" aria-hidden="true">
        <path d="M12 3a9 9 0 1 0 9 9" stroke="currentColor" strokeWidth="2.5" strokeLinecap="square" />
      </svg>
      {label ? <span>{label}</span> : null}
    </span>
  )
}

export function Skeleton({ className = 'h-6 w-full' }: { className?: string }) {
  return <div className={`skeleton ${className}`} aria-hidden="true" />
}

/** The logo's pixel squares, as a small ornament. Decorative only. */
export function PixelCluster({ className = '', size = 10 }: { className?: string; size?: number }) {
  const cells: Array<[number, number, string, number]> = [
    [0, 1, 'var(--color-blue)', 1],
    [1, 0, 'var(--color-cyan)', 1],
    [2, 1, 'var(--color-cyan)', 0.9],
    [1, 2, 'var(--color-blue)', 0.75],
    [3, 0, 'var(--color-lime)', 1],
    [4, 1, 'var(--color-lime)', 0.7],
    [3, 2, 'var(--color-cyan)', 0.55],
    [5, 0, 'var(--color-lime)', 0.4],
  ]
  const gap = Math.round(size * 0.45)
  const step = size + gap
  return (
    <svg
      width={6 * step}
      height={3 * step}
      viewBox={`0 0 ${6 * step} ${3 * step}`}
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      {cells.map(([x, y, fill, opacity], i) => (
        <rect key={i} x={x * step} y={y * step} width={size} height={size} fill={fill} opacity={opacity} />
      ))}
    </svg>
  )
}

/** The Sporttech logo. `dark` is for navy surfaces, `light` for white, `mark` is the "S" alone. */
export function Logo({ variant = 'light', height = 32, className = '' }: { variant?: 'dark' | 'light' | 'mark'; height?: number; className?: string }) {
  const src = variant === 'mark' ? '/brand/mark.png' : variant === 'dark' ? '/brand/logo-on-dark.png' : '/brand/logo-on-light.png'
  const ratio = variant === 'mark' ? 320 / 247 : 720 / 162
  return (
    <img
      src={src}
      alt="Sporttech"
      height={height}
      width={Math.round(height * ratio)}
      style={{ height, width: 'auto' }}
      className={`block ${className}`}
    />
  )
}

/** Eyebrow with the logo's slash + title. `numeral` adds an editorial "01". */
export function SectionHeading({
  eyebrow,
  title,
  numeral,
  children,
  as: Tag = 'h2',
  className = '',
}: {
  eyebrow?: string | string[]
  title: ReactNode
  numeral?: string
  children?: ReactNode
  as?: 'h1' | 'h2' | 'h3'
  className?: string
}) {
  const parts = Array.isArray(eyebrow) ? eyebrow : eyebrow ? [eyebrow] : []
  return (
    <div className={className}>
      {numeral ? <div className="numeral mb-3 text-[2.6rem] text-line">{numeral}</div> : null}
      {parts.length ? (
        <p className="eyebrow mb-3 text-muted">
          {parts.map((p, i) => (
            <span key={p}>
              {i > 0 ? <span className="slash">/</span> : null}
              {p}
            </span>
          ))}
        </p>
      ) : null}
      <Tag className="text-[1.75rem] sm:text-[2.1rem]">{title}</Tag>
      {children ? <div className="mt-3 max-w-[38rem] text-muted">{children}</div> : null}
    </div>
  )
}

/* ----------------------------------------------------------------- badges */

export function Badge({ tone = 'neutral', children, wrap = false }: { tone?: Tone; children: ReactNode; wrap?: boolean }) {
  return <span className={`badge tone-${tone} ${wrap ? 'badge-wrap' : ''}`}>{children}</span>
}

/** Status of a request. `late` replaces the label with "Atrasada" (prestação de contas past its deadline). */
export function StatusBadge({ status, late = false }: { status: RequestStatus; late?: boolean }) {
  if (late) return <Badge tone={LATE_TONE}>{LATE_LABEL}</Badge>
  const meta = STATUS_META[status]
  return (
    <Badge tone={meta.tone} wrap>
      {meta.label}
    </Badge>
  )
}

export function DocStatusBadge({ status }: { status: DocStatus }) {
  const meta = DOC_STATUS_META[status]
  return <Badge tone={meta.tone}>{meta.label}</Badge>
}

/* --------------------------------------------------------------- callouts */

const CALLOUT_ICON: Record<Tone, IconName> = {
  neutral: 'info',
  info: 'info',
  progress: 'clock',
  warning: 'alert',
  success: 'check',
  danger: 'alert',
  dark: 'flag',
}

/** <Callout tone="warning" title="Corrija só o documento recusado">…</Callout> */
export function Callout({
  tone = 'neutral',
  title,
  icon,
  children,
  className = '',
  role,
}: {
  tone?: Tone
  title?: ReactNode
  icon?: IconName
  children?: ReactNode
  className?: string
  role?: 'alert' | 'status'
}) {
  return (
    <div className={`callout callout-${tone} ${className}`} role={role}>
      <Icon name={icon ?? CALLOUT_ICON[tone]} size={22} className="callout-icon" />
      <div className="min-w-0 flex-1">
        {title ? <p className="callout-title">{title}</p> : null}
        {children ? <div className={title ? 'mt-1' : ''}>{children}</div> : null}
      </div>
    </div>
  )
}

/* ----------------------------------------------------------------- panels */

/** Hairline container. `lane` adds the gradient rule on top; `strong` uses a navy border. */
export function Panel({
  eyebrow,
  title,
  actions,
  lane = false,
  strong = false,
  children,
  className = '',
  bodyClassName = 'p-5 sm:p-6',
}: {
  eyebrow?: string
  title?: ReactNode
  actions?: ReactNode
  lane?: boolean
  strong?: boolean
  children?: ReactNode
  className?: string
  bodyClassName?: string
}) {
  return (
    <section className={`panel ${strong ? 'panel-strong' : ''} ${className}`}>
      {lane ? <div className="lane" /> : null}
      <div className={bodyClassName}>
        {eyebrow || title || actions ? (
          <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              {eyebrow ? <p className="eyebrow mb-1.5 text-muted">{eyebrow}</p> : null}
              {title ? <h3 className="text-[1.2rem]">{title}</h3> : null}
            </div>
            {actions ? <div className="flex shrink-0 flex-wrap gap-2">{actions}</div> : null}
          </header>
        ) : null}
        {children}
      </div>
    </section>
  )
}

/** Label / value rows. <DefinitionList items={[{ label: 'CPF', value: '…' }]} /> */
export function DefinitionList({ items, columns = 2 }: { items: Array<{ label: string; value: ReactNode } | null | false>; columns?: 1 | 2 }) {
  const rows = items.filter(Boolean) as Array<{ label: string; value: ReactNode }>
  return (
    <dl className={`grid gap-x-8 ${columns === 2 ? 'sm:grid-cols-2' : ''}`}>
      {rows.map((row) => (
        <div key={row.label} className="border-t border-line py-2.5">
          <dt className="text-[0.82rem] font-semibold text-muted">{row.label}</dt>
          <dd className="mt-0.5 break-words font-medium">{row.value || '—'}</dd>
        </div>
      ))}
    </dl>
  )
}

export function EmptyState({ icon = 'search', title, children, action }: { icon?: IconName; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="panel px-5 py-10 text-center sm:px-8">
      <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center border-[1.5px] border-navy-900">
        <Icon name={icon} size={22} />
      </div>
      <h2 className="text-[1.35rem]">{title}</h2>
      {children ? <div className="mx-auto mt-2 max-w-[30rem] text-muted">{children}</div> : null}
      {action ? <div className="mt-6 flex flex-wrap justify-center gap-3">{action}</div> : null}
    </div>
  )
}

/* -------------------------------------------------------------- copy field */

async function copyText(value: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value)
    return true
  } catch {
    try {
      const el = document.createElement('textarea')
      el.value = value
      el.style.position = 'fixed'
      el.style.opacity = '0'
      document.body.appendChild(el)
      el.select()
      const ok = document.execCommand('copy')
      el.remove()
      return ok
    } catch {
      return false
    }
  }
}

/** Read-only value with a "Copiar" button. Used for the protocol and the private link. */
export function CopyField({ label, value, big = false }: { label: string; value: string; big?: boolean }) {
  const [copied, setCopied] = useState(false)
  return (
    <div>
      <p className="label">{label}</p>
      <div className="flex items-stretch border-[1.5px] border-navy-900 bg-white">
        <div
          className={`min-w-0 flex-1 self-center px-3.5 py-3 ${big ? 'numeral whitespace-nowrap text-[1.35rem] tracking-tight sm:text-[1.6rem]' : 'break-all text-[0.95rem] font-medium leading-snug'}`}
        >
          {value}
        </div>
        <button
          type="button"
          className="flex min-h-[3.25rem] shrink-0 items-center gap-2 border-l-[1.5px] border-navy-900 bg-mist px-4 text-[0.95rem] font-bold hover:bg-navy-900 hover:text-white"
          onClick={async () => {
            if (await copyText(value)) {
              setCopied(true)
              window.setTimeout(() => setCopied(false), 2200)
            }
          }}
        >
          <Icon name={copied ? 'check' : 'copy'} size={18} />
          <span aria-live="polite">{copied ? 'Copiado' : 'Copiar'}</span>
        </button>
      </div>
    </div>
  )
}
