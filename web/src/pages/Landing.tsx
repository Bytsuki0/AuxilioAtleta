import { useState } from 'react'
import { PageShell } from '@/components/layout'
import { ButtonLink, Callout, Field, Input, PixelCluster, SectionHeading } from '@/components/ui'
import { daysUntilLabel, diffDays, formatDate, isISODate, submissionWindow, todayISO, windowState } from '@/lib/dates'

/** "Quando posso pedir?": the 45–90 day rule, answered for one competition date. */
function WindowCalculator() {
  const [start, setStart] = useState('')
  const today = todayISO()
  const valid = isISODate(start)
  const past = valid && start < today
  const win = valid ? submissionWindow(start) : null
  const state = valid && !past ? windowState(start, today) : null

  return (
    <div className="panel panel-strong">
      <div className="lane" />
      <div className="p-5 sm:p-7">
        <Field label="Qual é a data de início da sua competição?">
          {(p) => <Input {...p} type="date" value={start} min={today} onChange={(e) => setStart(e.target.value)} />}
        </Field>

        <div className="mt-6" aria-live="polite">
          {!valid ? (
            <p className="text-muted">Informe a data e veja na hora de quando até quando o pedido pode ser feito.</p>
          ) : past ? (
            <Callout tone="warning" title="Esta data já passou.">
              Informe a data em que a competição vai começar.
            </Callout>
          ) : win ? (
            <>
              <p className="text-[1.05rem] leading-snug">
                Para esta competição, o pedido pode ser feito de <strong>{formatDate(win.open, 'short')}</strong> até{' '}
                <strong>{formatDate(win.close, 'short')}</strong>.
              </p>
              <div className="mt-4 grid grid-cols-[1fr_auto_1fr] items-end border-y border-line py-4">
                <div>
                  <p className="eyebrow text-muted">Abre em</p>
                  <p className="numeral mt-1 text-[2.3rem] sm:text-[2.8rem]">{formatDate(win.open, 'short')}</p>
                </div>
                <span className="numeral px-3 pb-1 text-[1.8rem] text-blue" aria-hidden="true">
                  /
                </span>
                <div className="text-right">
                  <p className="eyebrow text-muted">Fecha em</p>
                  <p className="numeral mt-1 text-[2.3rem] sm:text-[2.8rem]">{formatDate(win.close, 'short')}</p>
                </div>
              </div>
              <div className="mt-4">
                {state === 'aberta' ? (
                  <>
                    <Callout tone="success" title="Hoje está dentro do prazo.">
                      Você já pode fazer o pedido.
                    </Callout>
                    <ButtonLink
                      to={`/pedido?inicio=${start}`}
                      variant="primary"
                      fullWidth
                      iconRight="arrow-right"
                      className="mt-4"
                    >
                      Fazer pedido para esta data
                    </ButtonLink>
                  </>
                ) : state === 'cedo' ? (
                  <Callout tone="info" title={`Ainda é cedo: o pedido abre em ${formatDate(win.open)}.`}>
                    Volte a partir desse dia ({daysUntilLabel(diffDays(today, win.open))}).
                  </Callout>
                ) : (
                  <Callout tone="danger" title={`O prazo terminou em ${formatDate(win.close)}.`}>
                    Em caso de dúvida, fale com a Secretaria de Esporte e Lazer.
                  </Callout>
                )}
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  )
}

const STEPS = [
  ['Informe a competição', 'A data da competição mostra na hora se o pedido está no prazo.'],
  ['Preencha seus dados', 'Use qualquer e-mail. Não precisa ser Gmail.'],
  ['Envie um documento por vez', 'Cada documento tem o seu campo. Se um tiver problema, você corrige só ele.'],
  ['Acompanhe pelo seu link', 'Você recebe um protocolo e um link só seu para ver o andamento.'],
]

export default function Landing() {
  return (
    <PageShell bare>
      {/* ------------------------------------------------------------ hero */}
      <section className="on-dark relative overflow-hidden bg-navy-950 text-white">
        <div className="lanes-bg absolute inset-0" aria-hidden="true" />
        {/* two slanted bars, the strokes of the "S" */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-28 top-[24%] hidden h-[5.2rem] w-[34rem] -skew-x-[18deg] lg:block"
          style={{ background: 'linear-gradient(90deg, var(--color-blue), var(--color-cyan))' }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-48 top-[44%] hidden h-[5.2rem] w-[34rem] -skew-x-[18deg] lg:block"
          style={{ background: 'linear-gradient(90deg, var(--color-cyan), var(--color-lime))' }}
        />

        <div className="relative mx-auto max-w-[72rem] px-4 pb-12 pt-10 sm:px-6 sm:pb-20 sm:pt-16">
          <PixelCluster className="absolute right-4 top-9 sm:right-6 sm:top-14" size={11} />
          <p className="eyebrow pr-24 text-white/70">
            Auxílio Atleta<span className="slash">/</span>São Sebastião do Paraíso
          </p>
          <h1 className="mt-6 text-[clamp(3.6rem,18vw,8.6rem)] leading-[0.88] tracking-[-0.055em]">
            Auxílio
            <br />
            <span className="text-lime">Atleta</span>
          </h1>
          <p className="mt-7 max-w-[33rem] text-[1.16rem] leading-snug text-white/90">
            Peça pelo celular. <strong className="text-white">Sem precisar de Gmail.</strong> Um campo para cada documento. Você
            acompanha tudo por um link só seu.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <ButtonLink to="/pedido" variant="primary" size="lg" iconRight="arrow-right">
              Fazer pedido
            </ButtonLink>
            <ButtonLink to="/acompanhar" variant="secondary" size="lg">
              Acompanhar pedido
            </ButtonLink>
          </div>
        </div>

        <div className="relative border-t border-white/15">
          <dl className="mx-auto grid max-w-[72rem] grid-cols-3 px-4 sm:px-6">
            {[
              ['45–90', 'dias antes da competição'],
              ['1', 'campo para cada documento'],
              ['3', 'dias úteis para prestar contas'],
            ].map(([n, label], i) => (
              <div key={label} className={`py-5 sm:py-6 ${i > 0 ? 'border-l border-white/15 pl-3 sm:pl-6' : 'pr-3'}`}>
                <dd className="numeral text-[1.75rem] text-lime sm:text-[2.4rem]">{n}</dd>
                <dt className="mt-1.5 text-[0.82rem] leading-snug text-white/80 sm:text-[0.95rem]">{label}</dt>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* ------------------------------------------------- the rule + calc */}
      <section className="mx-auto grid max-w-[72rem] gap-9 px-4 py-14 sm:px-6 sm:py-20 lg:grid-cols-2 lg:gap-16">
        <SectionHeading eyebrow={['O prazo', 'Quando pedir']} title="O pedido deve ser feito de 45 a 90 dias antes da competição.">
          <p>Os pedidos ficam abertos o ano todo. O que vale é a data de início da sua competição.</p>
        </SectionHeading>
        <WindowCalculator />
      </section>

      {/* ---------------------------------------------------- who can ask */}
      <section className="border-y border-line bg-mist">
        <div className="mx-auto grid max-w-[72rem] gap-9 px-4 py-14 sm:px-6 sm:py-20 lg:grid-cols-[1fr_1.25fr] lg:gap-16">
          <SectionHeading eyebrow={['Quem pode pedir']} title="Atletas amadores que representam Paraíso." />
          <div className="border-t-[1.5px] border-navy-900">
            <p className="border-b border-line py-5 text-[1.08rem] leading-snug">
              Atletas amadores de Paraíso que representam a cidade em competições municipais, estaduais, nacionais ou
              internacionais.
            </p>
            <p className="border-b border-line py-5 text-[1.08rem] leading-snug">
              <strong>Atleta com menos de 18 anos?</strong> O pedido é feito pelo responsável.
            </p>
            <p className="pt-4 text-[0.92rem] text-muted">Pedidos de equipes ainda não estão neste protótipo.</p>
          </div>
        </div>
      </section>

      {/* ---------------------------------------------------- how it works */}
      <section className="mx-auto max-w-[72rem] px-4 py-14 sm:px-6 sm:py-20">
        <SectionHeading eyebrow={['Como funciona', '4 passos']} title="Do pedido ao acompanhamento, sem sair de casa." />
        <ol className="mt-9 grid border-l border-t border-line sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map(([title, text], i) => (
            <li key={title} className="border-b border-r border-line p-5 sm:p-6">
              <span className="numeral text-[2.6rem] text-line">{String(i + 1).padStart(2, '0')}</span>
              <h3 className="mt-4 text-[1.2rem]">{title}</h3>
              <p className="mt-2 text-muted">{text}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* --------------------------------------------- after the competition */}
      <section className="on-dark bg-navy-900 text-white">
        <div className="mx-auto grid max-w-[72rem] gap-6 px-4 py-14 sm:px-6 sm:py-20 lg:grid-cols-[1fr_1.25fr] lg:gap-16">
          <p className="eyebrow text-white/70">
            Depois da competição<span className="slash">/</span>Prestação de contas
          </p>
          <div>
            <h2 className="text-[1.75rem] sm:text-[2.3rem]">
              Entregue a prestação de contas na Secretaria em até <span className="text-lime">3 dias úteis</span>.
            </h2>
            <p className="mt-4 max-w-[34rem] text-white/80">
              Preencha, imprima e assine os formulários, e entregue na Secretaria Municipal de Esporte e Lazer depois que a
              competição terminar.
            </p>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------- cta */}
      <section className="mx-auto max-w-[72rem] px-4 py-14 sm:px-6 sm:py-20">
        <div className="flex flex-col items-start justify-between gap-6 border-t-[1.5px] border-navy-900 pt-8 lg:flex-row lg:items-center">
          <h2 className="max-w-[32rem] text-[1.75rem] sm:text-[2.1rem]">Sua competição já tem data? Faça o pedido agora.</h2>
          <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
            <ButtonLink to="/pedido" variant="primary" size="lg" iconRight="arrow-right">
              Fazer pedido
            </ButtonLink>
            <ButtonLink to="/acompanhar" variant="secondary" size="lg">
              Acompanhar pedido
            </ButtonLink>
          </div>
        </div>
      </section>
    </PageShell>
  )
}
