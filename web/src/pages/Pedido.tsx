import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { PageShell } from '@/components/layout'
import {
  Button,
  ButtonLink,
  Callout,
  CopyField,
  EmailPreview,
  Field,
  FileField,
  Input,
  Select,
  Stepper,
  emailToast,
  useToast,
  type FileFieldStatus,
} from '@/components/ui'
import { api, ApiError } from '@/lib/api'
import { formatCpf, isValidCpf, onlyDigits } from '@/lib/cpf'
import { formatDate, isISODate, isMinorOn, submissionWindow, todayISO, windowState } from '@/lib/dates'
import { DOC_META, requiredDocs } from '@/lib/documents'
import { demoAdult, demoMinor, exampleFile, EDUCATION_OPTIONS, RACE_OPTIONS, SEX_OPTIONS, SPORT_OPTIONS, type DemoData } from '@/lib/demo'
import { privateLink } from '@/lib/email'
import { formatPhone, isValidEmail } from '@/lib/format'
import type { DocType, SubmitResult } from '@/lib/types'
import { newUploadFolder, uploadDocument, UploadError } from '@/lib/upload'

/* ------------------------------------------------------------------ state */

interface Form {
  compName: string
  compCity: string
  start: string
  end: string
  name: string
  cpf: string
  birth: string
  email: string
  phone: string
  address: string
  city: string
  sport: string
  sportOther: string
  sex: string
  education: string
  nationality: string
  race: string
  gName: string
  gCpf: string
  gEmail: string
  gPhone: string
}

const EMPTY: Form = {
  compName: '', compCity: '', start: '', end: '',
  name: '', cpf: '', birth: '', email: '', phone: '', address: '', city: 'São Sebastião do Paraíso',
  sport: '', sportOther: '', sex: '', education: '', nationality: 'Brasileira', race: '',
  gName: '', gCpf: '', gEmail: '', gPhone: '',
}

interface DocState {
  status: FileFieldStatus
  name?: string
  preview?: string | null
  path?: string
  error?: string | null
}

const FORM_KEY = 'aa-pedido-form'
const DONE_KEY = 'aa-pedido-enviado'
const STEPS = ['Competição', 'Atleta', 'Documentos']

function load<T>(key: string): T | null {
  try {
    const raw = sessionStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : null
  } catch {
    return null
  }
}

type Errors = Partial<Record<keyof Form, string>>

/* ------------------------------------------------------------------- page */

export default function Pedido() {
  const [params] = useSearchParams()
  const toast = useToast()
  const [form, setForm] = useState<Form>(() => {
    const saved = load<Form>(FORM_KEY)
    const inicio = params.get('inicio')
    const base = { ...EMPTY, ...(saved ?? {}) }
    return inicio && isISODate(inicio) && !saved?.start ? { ...base, start: inicio, end: inicio } : base
  })
  const [step, setStep] = useState(0)
  const [errors, setErrors] = useState<Errors>({})
  const [docs, setDocs] = useState<Partial<Record<DocType, DocState>>>({})
  const [topError, setTopError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [filling, setFilling] = useState(false)
  const [done, setDone] = useState<SubmitResult | null>(() => load<SubmitResult>(DONE_KEY))
  const [override, setOverride] = useState<{ code: string; valid: boolean; reason: string | null } | null>(null)
  const folder = useRef(newUploadFolder())
  const topRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    sessionStorage.setItem(FORM_KEY, JSON.stringify(form))
  }, [form])

  // window override ("liberação") from the link the servidora gives
  const code = params.get('liberacao')
  useEffect(() => {
    if (!code) return
    api
      .checkOverrideCode(code)
      .then((r) => setOverride({ code, valid: r.valid, reason: r.reason }))
      .catch(() => setOverride({ code, valid: false, reason: null }))
  }, [code])

  const set = (patch: Partial<Form>) => {
    setForm((f) => ({ ...f, ...patch }))
    setErrors((e) => {
      const next = { ...e }
      for (const k of Object.keys(patch)) delete next[k as keyof Form]
      return next
    })
  }

  const today = todayISO()
  const startOk = isISODate(form.start)
  const win = startOk ? submissionWindow(form.start) : null
  const wState = startOk && form.start >= today ? windowState(form.start, today) : null
  const overrideOk = Boolean(override?.valid)
  const blocked = startOk && wState !== 'aberta' && !overrideOk
  const minor = isISODate(form.birth) && startOk ? isMinorOn(form.birth, form.start) : false
  const required = useMemo(() => requiredDocs(minor), [minor])
  const allDocs = required.every((t) => docs[t]?.status === 'done')

  const goTo = (n: number) => {
    setStep(n)
    setTopError(null)
    requestAnimationFrame(() => topRef.current?.scrollIntoView({ block: 'start' }))
  }
  const focusFirst = (errs: Errors) => {
    const first = Object.keys(errs)[0]
    if (first) requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-field="${first}"]`)?.focus())
  }

  /* ----------------------------------------------------------- validation */

  function validateStep0(): Errors {
    const e: Errors = {}
    if (!form.compName.trim()) e.compName = 'Escreva o nome da competição.'
    if (!form.compCity.trim()) e.compCity = 'Escreva a cidade onde a competição acontece.'
    if (!startOk) e.start = 'Informe a data em que a competição começa.'
    else if (form.start < today) e.start = 'Esta data já passou. Informe a data em que a competição vai começar.'
    if (!isISODate(form.end)) e.end = 'Informe a data em que a competição termina.'
    else if (startOk && form.end < form.start) e.end = 'O fim não pode ser antes do início. Corrija a data.'
    return e
  }

  function validateStep1(): Errors {
    const e: Errors = {}
    if (form.name.trim().split(/\s+/).length < 2) e.name = 'Escreva o nome completo do atleta.'
    if (onlyDigits(form.cpf).length < 11) e.cpf = 'Digite os 11 números do CPF.'
    else if (!isValidCpf(form.cpf)) e.cpf = 'Este CPF não é válido. Confira os números.'
    if (!isISODate(form.birth)) e.birth = 'Informe a data de nascimento.'
    else if (form.birth > today) e.birth = 'A data de nascimento não pode ser no futuro.'
    if (!form.address.trim()) e.address = 'Escreva a rua, o número e o bairro.'
    if (!form.city.trim()) e.city = 'Escreva a cidade.'
    if (!form.sport) e.sport = 'Escolha a modalidade.'
    if (form.sport === 'Outra' && !form.sportOther.trim()) e.sportOther = 'Escreva qual é a modalidade.'
    if (minor) {
      if (form.gName.trim().split(/\s+/).length < 2) e.gName = 'Escreva o nome completo do responsável.'
      if (onlyDigits(form.gCpf).length < 11) e.gCpf = 'Digite os 11 números do CPF do responsável.'
      else if (!isValidCpf(form.gCpf)) e.gCpf = 'Este CPF não é válido. Confira os números.'
      if (!isValidEmail(form.gEmail)) e.gEmail = 'Escreva um e-mail válido, como nome@exemplo.com.'
      if (onlyDigits(form.gPhone).length < 10) e.gPhone = 'Digite o telefone com DDD.'
    } else {
      if (!isValidEmail(form.email)) e.email = 'Escreva um e-mail válido, como nome@exemplo.com.'
      if (onlyDigits(form.phone).length < 10) e.phone = 'Digite o telefone com DDD.'
    }
    return e
  }

  async function next() {
    if (step === 0) {
      const e = validateStep0()
      setErrors(e)
      if (Object.keys(e).length) return focusFirst(e)
      if (blocked) return
      setBusy(true)
      try {
        const w = await api.checkWindow(form.start) // the server's "today" is the truth
        if (!w.allowed && !overrideOk) {
          setTopError(
            `Pedidos devem ser feitos entre 45 e 90 dias antes da competição. Para esta data, o prazo é de ${formatDate(w.window_open, 'short')} a ${formatDate(w.window_close, 'short')}. Em caso de dúvida, fale com a Secretaria de Esporte e Lazer.`,
          )
          return
        }
      } catch (err) {
        setTopError(err instanceof ApiError ? err.message : 'Algo deu errado. Tente de novo.')
        return
      } finally {
        setBusy(false)
      }
      goTo(1)
    } else if (step === 1) {
      const e = validateStep1()
      setErrors(e)
      if (Object.keys(e).length) return focusFirst(e)
      goTo(2)
    }
  }

  /* -------------------------------------------------------------- uploads */

  async function send(type: DocType, file: File) {
    const preview = file.type.startsWith('image/') ? URL.createObjectURL(file) : null
    setDocs((d) => ({ ...d, [type]: { status: 'uploading', name: file.name, preview } }))
    try {
      const path = await uploadDocument(folder.current, type, file)
      setDocs((d) => ({ ...d, [type]: { status: 'done', name: file.name, preview, path } }))
    } catch (err) {
      const message = err instanceof UploadError ? err.message : 'Não foi possível enviar o arquivo. Tente de novo.'
      setDocs((d) => ({ ...d, [type]: { status: 'error', error: message } }))
    }
  }

  async function useExample(type: DocType, old = false) {
    try {
      await send(type, await exampleFile(type, { oldAddressProof: old }))
    } catch {
      setDocs((d) => ({ ...d, [type]: { status: 'error', error: 'Não foi possível carregar o exemplo. Escolha um arquivo.' } }))
    }
  }

  /** Prototype shortcut: fills everything with fictitious data so the demo fits in 60 seconds. */
  async function fillExample(data: DemoData, isMinor: boolean) {
    setFilling(true)
    const a = data.athlete
    const known = SPORT_OPTIONS.includes(a.sport)
    setErrors({})
    setForm({
      compName: data.competition.name, compCity: data.competition.city,
      start: data.competition.start_date, end: data.competition.end_date,
      name: a.name, cpf: formatCpf(a.cpf), birth: a.birth_date,
      email: isMinor ? '' : a.email, phone: isMinor ? '' : a.phone,
      address: a.address, city: a.city,
      sport: known ? a.sport : 'Outra', sportOther: known ? '' : a.sport,
      sex: a.sex ?? '', education: a.education ?? '', nationality: a.nationality ?? 'Brasileira', race: a.race ?? '',
      gName: data.guardian?.name ?? '', gCpf: data.guardian ? formatCpf(data.guardian.cpf) : '',
      gEmail: data.guardian?.email ?? '', gPhone: data.guardian?.phone ?? '',
    })
    // the adult example carries ONE wrong document: an old proof of address
    await Promise.all(requiredDocs(isMinor).map((t) => useExample(t, !isMinor && t === 'comprovante_residencia')))
    setFilling(false)
    toast({ title: 'Exemplo preenchido', description: 'Dados e documentos fictícios. Confira cada passo e envie.' })
  }

  /* --------------------------------------------------------------- submit */

  async function submit() {
    setBusy(true)
    setTopError(null)
    const contactEmail = minor ? form.gEmail : form.email
    const contactPhone = minor ? form.gPhone : form.phone
    try {
      const result = await api.submitRequest({
        competition: { name: form.compName, city: form.compCity, start_date: form.start, end_date: form.end },
        athlete: {
          name: form.name, cpf: form.cpf, birth_date: form.birth,
          sex: form.sex || null, education: form.education || null,
          nationality: form.nationality || null, race: form.race || null,
          address: form.address, city: form.city,
          phone: form.phone || contactPhone, email: form.email || contactEmail,
          sport: form.sport === 'Outra' ? form.sportOther : form.sport,
        },
        guardian: minor ? { name: form.gName, cpf: form.gCpf, email: form.gEmail, phone: form.gPhone } : null,
        documents: required.map((type) => ({ type, storage_path: docs[type]?.path ?? '' })),
        override_code: overrideOk ? override!.code : null,
      })
      sessionStorage.setItem(DONE_KEY, JSON.stringify(result))
      sessionStorage.removeItem(FORM_KEY)
      setDone(result)
      emailToast(toast, result.email.to_address)
      window.scrollTo({ top: 0 })
    } catch (err) {
      if (err instanceof ApiError) {
        setTopError(err.message)
        const stepFor: Record<string, number> = {
          fora_da_janela: 0, datas_invalidas: 0, liberacao_invalida: 0,
          cpf_invalido: 1, cpf_responsavel_invalido: 1, campo_obrigatorio: 1, responsavel_obrigatorio: 1,
          documento_faltando: 2,
        }
        const target = stepFor[err.code]
        if (target !== undefined && target !== step) setStep(target)
        requestAnimationFrame(() => topRef.current?.scrollIntoView({ block: 'start' }))
      } else {
        setTopError('Algo deu errado. Tente de novo em alguns instantes.')
      }
    } finally {
      setBusy(false)
    }
  }

  function startOver() {
    sessionStorage.removeItem(DONE_KEY)
    sessionStorage.removeItem(FORM_KEY)
    folder.current = newUploadFolder()
    setDone(null)
    setForm(EMPTY)
    setDocs({})
    setStep(0)
    setErrors({})
    setTopError(null)
  }

  /* --------------------------------------------------------- confirmation */

  if (done) {
    const link = privateLink(done.access_token)
    return (
      <PageShell>
        <p className="eyebrow text-muted">
          Pedido<span className="slash">/</span>Confirmação
        </p>
        <h1 className="mt-3 text-[2.3rem] sm:text-[2.8rem]">Pedido enviado.</h1>
        <p className="mt-3 text-[1.08rem] text-muted">A Secretaria vai conferir cada documento. Você acompanha tudo pelo seu link.</p>

        <div className="panel panel-strong mt-7">
          <div className="lane" />
          <div className="space-y-5 p-5 sm:p-6">
            <CopyField label="Número do protocolo" value={done.protocol} big />
            <CopyField label="Seu link privado" value={link} />
            <Callout tone="warning" title="Guarde este link.">
              É só por ele que você volta ao pedido. O número do protocolo sozinho não abre o pedido.
            </Callout>
            <ButtonLink to={`/p/${done.access_token}`} variant="primary" size="lg" fullWidth iconRight="arrow-right">
              Abrir meu pedido
            </ButtonLink>
          </div>
        </div>

        <h2 className="mt-10 text-[1.35rem]">E-mail de confirmação</h2>
        <p className="mb-4 mt-1 text-muted">Enviamos o protocolo e o link para {done.email.to_address}.</p>
        <EmailPreview email={done.email} link={link} />

        <div className="mt-8">
          <Button variant="ghost" onClick={startOver}>
            Fazer outro pedido
          </Button>
        </div>
      </PageShell>
    )
  }

  /* ----------------------------------------------------------------- form */

  const cpfOk = onlyDigits(form.cpf).length === 11 && isValidCpf(form.cpf)
  const cpfBad = onlyDigits(form.cpf).length === 11 && !isValidCpf(form.cpf)
  const gCpfOk = onlyDigits(form.gCpf).length === 11 && isValidCpf(form.gCpf)
  const gCpfBad = onlyDigits(form.gCpf).length === 11 && !isValidCpf(form.gCpf)

  return (
    <PageShell>
      <div ref={topRef} className="scroll-mt-16" />
      <p className="eyebrow text-muted">
        Auxílio Atleta<span className="slash">/</span>Novo pedido
      </p>
      <h1 className="mt-3 text-[2.2rem] sm:text-[2.7rem]">Fazer pedido</h1>
      <p className="mt-2 text-muted">São 3 passos. Não precisa de login nem de Gmail.</p>

      {/* prototype aid: fictitious data for the 60-second demo */}
      <div className="mt-6 border border-dashed border-navy-900 bg-mist p-3.5">
        <p className="eyebrow text-muted">Atalho do protótipo</p>
        <p className="mt-1 text-[0.92rem]">Preencher com dados e documentos fictícios:</p>
        <div className="mt-2.5 flex flex-wrap gap-2">
          <Button size="sm" loading={filling} onClick={() => fillExample(demoAdult(), false)}>
            Atleta adulto
          </Button>
          <Button size="sm" disabled={filling} onClick={() => fillExample(demoMinor(), true)}>
            Menor de 18
          </Button>
        </div>
      </div>

      <div className="mt-7">
        <Stepper steps={STEPS} current={step} />
      </div>

      {topError ? (
        <Callout tone="danger" role="alert" className="mt-6" title="Não foi possível continuar">
          {topError}
        </Callout>
      ) : null}

      {/* ------------------------------------------------- 1 · competição */}
      {step === 0 ? (
        <section className="mt-8 space-y-6">
          <h2 className="text-[1.5rem]">Qual é a competição?</h2>
          {override ? (
            override.valid ? (
              <Callout tone="success" title="Prazo liberado pela Secretaria">
                Este pedido pode ser feito fora do prazo de 45 a 90 dias.{override.reason ? ` Motivo: ${override.reason}` : ''}
              </Callout>
            ) : (
              <Callout tone="warning" title="Este código de liberação não vale mais.">
                Peça um novo à Secretaria de Esporte e Lazer. Sem ele, vale o prazo normal.
              </Callout>
            )
          ) : null}
          <Field label="Nome da competição" error={errors.compName}>
            {(p) => <Input {...p} data-field="compName" value={form.compName} onChange={(e) => set({ compName: e.target.value })} autoComplete="off" />}
          </Field>
          <Field label="Cidade da competição" error={errors.compCity}>
            {(p) => <Input {...p} data-field="compCity" value={form.compCity} onChange={(e) => set({ compCity: e.target.value })} autoComplete="off" />}
          </Field>
          <div className="grid gap-6 sm:grid-cols-2">
            <Field label="Data de início" error={errors.start}>
              {(p) => (
                <Input
                  {...p}
                  data-field="start"
                  type="date"
                  value={form.start}
                  onChange={(e) => set({ start: e.target.value, end: !form.end || form.end < e.target.value ? e.target.value : form.end })}
                />
              )}
            </Field>
            <Field label="Data de fim" error={errors.end}>
              {(p) => <Input {...p} data-field="end" type="date" min={form.start || undefined} value={form.end} onChange={(e) => set({ end: e.target.value })} />}
            </Field>
          </div>

          <div aria-live="polite">
            {win && wState ? (
              <div className="space-y-3">
                <p className="border-l-4 border-navy-900 bg-mist px-4 py-3.5 text-[1.05rem] leading-snug">
                  Para esta competição, o pedido pode ser feito de <strong>{formatDate(win.open, 'short')}</strong> até{' '}
                  <strong>{formatDate(win.close, 'short')}</strong>.
                </p>
                {wState === 'aberta' ? (
                  <Callout tone="success" title="Hoje está dentro do prazo.">
                    Pode continuar.
                  </Callout>
                ) : overrideOk ? null : (
                  <Callout tone="danger" role="alert" title={wState === 'cedo' ? `Ainda é cedo: o pedido abre em ${formatDate(win.open)}.` : `O prazo terminou em ${formatDate(win.close)}.`}>
                    Pedidos devem ser feitos entre 45 e 90 dias antes da competição. Para esta data, o prazo é de{' '}
                    {formatDate(win.open, 'short')} a {formatDate(win.close, 'short')}. Em caso de dúvida, fale com a Secretaria de
                    Esporte e Lazer.
                  </Callout>
                )}
              </div>
            ) : null}
          </div>

          <Button variant="primary" size="lg" fullWidth iconRight="arrow-right" onClick={next} disabled={blocked} loading={busy}>
            Continuar
          </Button>
        </section>
      ) : null}

      {/* ----------------------------------------------------- 2 · atleta */}
      {step === 1 ? (
        <section className="mt-8 space-y-6">
          <h2 className="text-[1.5rem]">Quem é o atleta?</h2>
          <Field label="Nome completo do atleta" error={errors.name}>
            {(p) => <Input {...p} data-field="name" value={form.name} onChange={(e) => set({ name: e.target.value })} autoComplete="name" />}
          </Field>
          <Field label="CPF do atleta" error={errors.cpf ?? (cpfBad ? 'Este CPF não é válido. Confira os números.' : null)} ok={cpfOk ? 'CPF válido' : null}>
            {(p) => <Input {...p} data-field="cpf" inputMode="numeric" placeholder="000.000.000-00" value={form.cpf} onChange={(e) => set({ cpf: formatCpf(e.target.value) })} autoComplete="off" />}
          </Field>
          <Field label="Data de nascimento" error={errors.birth}>
            {(p) => <Input {...p} data-field="birth" type="date" max={today} value={form.birth} onChange={(e) => set({ birth: e.target.value })} />}
          </Field>

          {minor ? (
            <div className="panel panel-strong">
              <div className="lane" />
              <div className="space-y-6 p-4 sm:p-6">
                <Callout tone="info" title="O atleta terá menos de 18 anos na data da competição.">
                  Por isso, o pedido é feito pelo responsável. É com ele que a Secretaria fala.
                </Callout>
                <h3 className="text-[1.25rem]">Responsável</h3>
                <Field label="Nome completo do responsável" error={errors.gName}>
                  {(p) => <Input {...p} data-field="gName" value={form.gName} onChange={(e) => set({ gName: e.target.value })} />}
                </Field>
                <Field label="CPF do responsável" error={errors.gCpf ?? (gCpfBad ? 'Este CPF não é válido. Confira os números.' : null)} ok={gCpfOk ? 'CPF válido' : null}>
                  {(p) => <Input {...p} data-field="gCpf" inputMode="numeric" placeholder="000.000.000-00" value={form.gCpf} onChange={(e) => set({ gCpf: formatCpf(e.target.value) })} />}
                </Field>
                <Field label="E-mail do responsável" hint="Pode ser qualquer e-mail. Não precisa ser Gmail." error={errors.gEmail}>
                  {(p) => <Input {...p} data-field="gEmail" type="email" inputMode="email" value={form.gEmail} onChange={(e) => set({ gEmail: e.target.value })} />}
                </Field>
                <Field label="Telefone do responsável" error={errors.gPhone}>
                  {(p) => <Input {...p} data-field="gPhone" inputMode="tel" placeholder="(35) 99999-0000" value={form.gPhone} onChange={(e) => set({ gPhone: formatPhone(e.target.value) })} />}
                </Field>
              </div>
            </div>
          ) : (
            <>
              <Field label="E-mail" hint="Pode ser qualquer e-mail. Não precisa ser Gmail." error={errors.email}>
                {(p) => <Input {...p} data-field="email" type="email" inputMode="email" value={form.email} onChange={(e) => set({ email: e.target.value })} autoComplete="email" />}
              </Field>
              <Field label="Telefone" error={errors.phone}>
                {(p) => <Input {...p} data-field="phone" inputMode="tel" placeholder="(35) 99999-0000" value={form.phone} onChange={(e) => set({ phone: formatPhone(e.target.value) })} autoComplete="tel" />}
              </Field>
            </>
          )}

          <Field label="Endereço" hint="Rua, número e bairro." error={errors.address}>
            {(p) => <Input {...p} data-field="address" value={form.address} onChange={(e) => set({ address: e.target.value })} autoComplete="street-address" />}
          </Field>
          <Field label="Cidade" error={errors.city}>
            {(p) => <Input {...p} data-field="city" value={form.city} onChange={(e) => set({ city: e.target.value })} />}
          </Field>
          <Field label="Modalidade" error={errors.sport}>
            {(p) => (
              <Select {...p} data-field="sport" value={form.sport} onChange={(e) => set({ sport: e.target.value })}>
                <option value="">Escolha a modalidade</option>
                {SPORT_OPTIONS.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </Select>
            )}
          </Field>
          {form.sport === 'Outra' ? (
            <Field label="Qual modalidade?" error={errors.sportOther}>
              {(p) => <Input {...p} data-field="sportOther" value={form.sportOther} onChange={(e) => set({ sportOther: e.target.value })} />}
            </Field>
          ) : null}

          <details className="panel group">
            <summary className="flex min-h-[3.5rem] cursor-pointer list-none items-center justify-between gap-3 px-4 font-semibold [&::-webkit-details-marker]:hidden">
              <span>
                Outros dados <span className="font-normal text-muted">(opcional)</span>
              </span>
              <span className="text-[1.4rem] leading-none group-open:hidden" aria-hidden="true">+</span>
              <span className="hidden text-[1.4rem] leading-none group-open:inline" aria-hidden="true">−</span>
            </summary>
            <div className="grid gap-6 border-t border-line p-4 sm:grid-cols-2">
              <Field label="Sexo" optional>
                {(p) => (
                  <Select {...p} value={form.sex} onChange={(e) => set({ sex: e.target.value })}>
                    <option value="">Escolha</option>
                    {SEX_OPTIONS.map((s) => <option key={s}>{s}</option>)}
                  </Select>
                )}
              </Field>
              <Field label="Escolaridade" optional>
                {(p) => (
                  <Select {...p} value={form.education} onChange={(e) => set({ education: e.target.value })}>
                    <option value="">Escolha</option>
                    {EDUCATION_OPTIONS.map((s) => <option key={s}>{s}</option>)}
                  </Select>
                )}
              </Field>
              <Field label="Nacionalidade" optional>
                {(p) => <Input {...p} value={form.nationality} onChange={(e) => set({ nationality: e.target.value })} />}
              </Field>
              <Field label="Raça/cor" optional>
                {(p) => (
                  <Select {...p} value={form.race} onChange={(e) => set({ race: e.target.value })}>
                    <option value="">Escolha</option>
                    {RACE_OPTIONS.map((s) => <option key={s}>{s}</option>)}
                  </Select>
                )}
              </Field>
            </div>
          </details>

          <div className="flex flex-col-reverse gap-3 sm:flex-row">
            <Button size="lg" icon="arrow-left" onClick={() => goTo(0)}>
              Voltar
            </Button>
            <Button variant="primary" size="lg" iconRight="arrow-right" onClick={next} className="sm:flex-1">
              Continuar
            </Button>
          </div>
        </section>
      ) : null}

      {/* ------------------------------------------------- 3 · documentos */}
      {step === 2 ? (
        <section className="mt-8 space-y-5">
          <div>
            <h2 className="text-[1.5rem]">Envie um documento por vez</h2>
            <p className="mt-2 text-muted">
              Cada documento tem o seu campo. Se a Secretaria recusar um, você corrige só ele.
            </p>
          </div>
          {required.map((type, i) => {
            const meta = DOC_META[type]
            const d = docs[type]
            return (
              <FileField
                key={type}
                number={String(i + 1).padStart(2, '0')}
                label={meta.label}
                hint={meta.hint}
                help={meta.help}
                status={d?.status ?? 'empty'}
                fileName={d?.name}
                previewUrl={d?.preview}
                error={d?.error}
                onSelect={(file) => send(type, file)}
                extra={
                  <>
                    <span className="text-muted">Protótipo:</span>
                    <button type="button" className="link min-h-[2.5rem]" onClick={() => useExample(type)}>
                      usar exemplo
                    </button>
                    {type === 'comprovante_residencia' ? (
                      <button type="button" className="link min-h-[2.5rem]" onClick={() => useExample(type, true)}>
                        usar exemplo antigo
                      </button>
                    ) : null}
                  </>
                }
              />
            )
          })}

          <div className="border-t-[1.5px] border-navy-900 pt-5">
            <p className="eyebrow text-muted">Resumo</p>
            <ul className="mt-2 space-y-1">
              <li>
                <strong>{form.compName}</strong>, {form.compCity} · {formatDate(form.start)}
              </li>
              <li>
                {form.name}
                {minor ? ` · responsável: ${form.gName}` : ''}
              </li>
              <li>
                {required.filter((t) => docs[t]?.status === 'done').length} de {required.length} documentos enviados
              </li>
            </ul>
          </div>

          {!allDocs ? <p className="text-muted">Envie todos os documentos para liberar o botão.</p> : null}
          <div className="flex flex-col-reverse gap-3 sm:flex-row">
            <Button size="lg" icon="arrow-left" onClick={() => goTo(1)} disabled={busy}>
              Voltar
            </Button>
            <Button variant="primary" size="lg" iconRight="arrow-right" onClick={submit} disabled={!allDocs} loading={busy} className="sm:flex-1">
              Enviar pedido
            </Button>
          </div>
        </section>
      ) : null}
    </PageShell>
  )
}
