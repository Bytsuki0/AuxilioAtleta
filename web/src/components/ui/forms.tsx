/**
 * Form primitives. Labels are always visible; errors say what to do next.
 *
 *   <Field label="CPF" hint="Só números" error={errors.cpf}>
 *     {(p) => <Input {...p} inputMode="numeric" value={cpf} onChange={…} />}
 *   </Field>
 */
import {
  useId,
  useRef,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react'
import { ACCEPT_ATTR } from '@/lib/upload'
import { Icon, Spinner } from './core'

export interface FieldControlProps {
  id: string
  'aria-describedby'?: string
  'aria-invalid'?: boolean
}

export function Field({
  label,
  hint,
  error,
  ok,
  optional = false,
  children,
  className = '',
}: {
  label: string
  hint?: ReactNode
  /** Plain message that says what to do next. */
  error?: string | null
  /** Positive confirmation under the field, e.g. "CPF válido". */
  ok?: string | null
  optional?: boolean
  children: (props: FieldControlProps) => ReactNode
  className?: string
}) {
  const id = useId()
  const describedBy = [hint ? `${id}-hint` : '', error ? `${id}-error` : '', ok ? `${id}-ok` : ''].filter(Boolean).join(' ')
  return (
    <div className={className}>
      <label htmlFor={id} className="label">
        {label}
        {optional ? <span className="optional">(opcional)</span> : null}
      </label>
      {children({ id, 'aria-describedby': describedBy || undefined, 'aria-invalid': error ? true : undefined })}
      {error ? (
        <p id={`${id}-error`} className="field-error" role="alert">
          <Icon name="alert" size={18} className="mt-0.5" />
          <span>{error}</span>
        </p>
      ) : ok ? (
        <p id={`${id}-ok`} className="field-ok">
          <Icon name="check" size={18} />
          <span>{ok}</span>
        </p>
      ) : null}
      {hint ? (
        <p id={`${id}-hint`} className="hint">
          {hint}
        </p>
      ) : null}
    </div>
  )
}

export function Input({ className = '', ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={`input ${className}`} {...rest} />
}

export function Select({ className = '', children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={`input ${className}`} {...rest}>
      {children}
    </select>
  )
}

export function Textarea({ className = '', ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={`input ${className}`} {...rest} />
}

/* --------------------------------------------------------------- FileField */

export type FileFieldStatus = 'empty' | 'uploading' | 'done' | 'error'

/**
 * ONE upload field per document: the product's key idea.
 * The parent owns the state; this component only shows it.
 *
 *   <FileField label="RG do atleta" hint="Foto nítida…" status={s.status} fileName={s.name}
 *     previewUrl={s.preview} error={s.error} onSelect={(file) => send(file)} extra={<…usar exemplo…>} />
 */
export function FileField({
  label,
  hint,
  help,
  status,
  fileName,
  previewUrl,
  error,
  onSelect,
  accept = ACCEPT_ATTR,
  disabled = false,
  extra,
  number,
}: {
  label: string
  hint?: ReactNode
  help?: { label: string; href: string; external?: boolean }
  status: FileFieldStatus
  fileName?: string
  previewUrl?: string | null
  error?: string | null
  onSelect: (file: File) => void
  accept?: string
  disabled?: boolean
  /** Extra action under the field (the prototype's "usar exemplo" shortcut). */
  extra?: ReactNode
  /** Editorial numeral shown beside the label: "01". */
  number?: string
}) {
  const id = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const pick = () => inputRef.current?.click()
  const done = status === 'done'
  const busy = status === 'uploading'

  return (
    <div className={`panel ${done ? 'panel-strong' : ''}`} data-status={status}>
      {done ? <div className="lane" /> : null}
      <div className="p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-baseline gap-3">
            {number ? <span className="numeral text-[1.5rem] text-line">{number}</span> : null}
            <h3 id={`${id}-label`} className="text-[1.12rem] leading-snug">
              {label}
            </h3>
          </div>
          {done ? (
            <span className="badge tone-success shrink-0">Enviado</span>
          ) : busy ? (
            <span className="badge tone-progress shrink-0">Enviando</span>
          ) : (
            <span className="badge tone-neutral shrink-0">Falta enviar</span>
          )}
        </div>
        {hint ? <p className="hint">{hint}</p> : null}
        {help ? (
          <p className="mt-1.5">
            <a
              className="link text-[0.92rem]"
              href={help.href}
              target="_blank"
              rel="noreferrer"
            >
              {help.label}
              <Icon name="external" size={14} className="ml-1 inline align-[-2px]" />
            </a>
          </p>
        ) : null}

        <input
          ref={inputRef}
          id={id}
          type="file"
          accept={accept}
          className="sr-only"
          aria-labelledby={`${id}-label`}
          disabled={disabled || busy}
          onChange={(e) => {
            const file = e.target.files?.[0]
            e.target.value = '' // lets the person pick the same file again
            if (file) onSelect(file)
          }}
        />

        {status === 'empty' || status === 'error' ? (
          <button
            type="button"
            onClick={pick}
            disabled={disabled}
            className="mt-4 flex min-h-[5.25rem] w-full items-center gap-4 border-2 border-dashed border-navy-900 bg-mist px-4 py-3 text-left hover:bg-white disabled:opacity-50"
          >
            <span className="flex h-12 w-12 shrink-0 items-center justify-center bg-navy-900 text-white">
              <Icon name="camera" size={22} />
            </span>
            <span className="min-w-0">
              <span className="block font-bold leading-snug">Tirar foto ou escolher arquivo</span>
              <span className="mt-0.5 block text-[0.88rem] text-muted">Foto (JPG ou PNG) ou PDF, até 2 MB</span>
            </span>
          </button>
        ) : (
          <div className="mt-4 flex items-center gap-3 border border-line bg-mist p-2.5">
            {previewUrl ? (
              <img src={previewUrl} alt="" className="h-14 w-14 shrink-0 border border-line object-cover" />
            ) : (
              <span className="flex h-14 w-14 shrink-0 items-center justify-center border border-line bg-white">
                <Icon name="file" size={22} />
              </span>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-[0.95rem] font-semibold">{fileName ?? 'Arquivo'}</p>
              <p className="text-[0.88rem] text-muted">
                {busy ? <Spinner size={14} label="Enviando…" /> : 'Arquivo enviado'}
              </p>
            </div>
            {done ? (
              <button type="button" onClick={pick} disabled={disabled} className="btn btn-secondary btn-sm shrink-0">
                Trocar
              </button>
            ) : null}
          </div>
        )}

        {error ? (
          <p className="field-error" role="alert">
            <Icon name="alert" size={18} className="mt-0.5" />
            <span>{error}</span>
          </p>
        ) : null}
        {extra ? <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.88rem]">{extra}</div> : null}
      </div>
    </div>
  )
}
