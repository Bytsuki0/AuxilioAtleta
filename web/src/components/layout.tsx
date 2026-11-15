/**
 * Page shells. Every screen sits inside one of them, so the prototype
 * banner is always there.
 *
 *   <PageShell width="narrow">…</PageShell>            athlete's pages
 *   <AdminShell title="Fila de pedidos">…</AdminShell>  servidora's pages
 */
import type { ReactNode } from 'react'
import { Link, NavLink, useNavigate } from 'react-router'
import { api } from '@/lib/api'
import { Icon, Logo, PixelCluster } from './ui/core'

/** On every screen, always visible. The exact sentence is part of the build's definition of done. */
export function PrototypeBanner() {
  return (
    <div className="no-print sticky top-0 z-50 bg-navy-950 text-white">
      <p className="mx-auto flex max-w-[72rem] items-center justify-center gap-2.5 px-4 py-2 text-center text-[0.84rem] font-semibold leading-tight">
        <span className="h-2 w-2 shrink-0 bg-lime" aria-hidden="true" />
        <span>
          <span className="text-lime">Protótipo:</span> não envie documentos reais.
        </span>
      </p>
    </div>
  )
}

const WIDTH = { narrow: 'max-w-[42rem]', wide: 'max-w-[72rem]' }

export function SiteHeader() {
  const nav = ({ isActive }: { isActive: boolean }) =>
    `flex min-h-[3.25rem] items-center px-2 text-[0.94rem] font-semibold underline-offset-[6px] decoration-2 hover:underline sm:px-3 ${
      isActive ? 'underline decoration-blue' : ''
    }`
  return (
    <header className="no-print border-b border-line bg-white">
      <div className="mx-auto flex max-w-[72rem] items-center justify-between gap-2 px-4 sm:px-6">
        <Link to="/" className="flex min-h-[3.75rem] items-center" aria-label="Sporttech · Auxílio Atleta: início">
          <Logo variant="light" height={27} className="sm:hidden" />
          <Logo variant="light" height={34} className="hidden sm:block" />
        </Link>
        <nav className="flex items-center gap-0.5 sm:gap-2" aria-label="Principal">
          <NavLink to="/acompanhar" className={nav}>
            Acompanhar
          </NavLink>
          <NavLink to="/admin/login" className={(s) => `${nav(s)} hidden md:flex`}>
            Sou da Secretaria
          </NavLink>
          <Link to="/pedido" className="btn btn-primary btn-sm ml-1 whitespace-nowrap">
            Fazer pedido
          </Link>
        </nav>
      </div>
    </header>
  )
}

export function SiteFooter() {
  return (
    <footer className="on-dark no-print mt-auto bg-navy-950 text-white">
      <div className="lane" />
      <div className="mx-auto grid max-w-[72rem] gap-8 px-4 py-10 sm:px-6 md:grid-cols-[1.2fr_1fr_1fr]">
        <div>
          <Logo variant="dark" height={34} />
          <p className="mt-4 max-w-[24rem] text-[0.93rem] text-white/75">
            Protótipo do time FiveTech · Inova Paraíso 2026. Não é um canal oficial da Prefeitura.
          </p>
        </div>
        <div>
          <p className="eyebrow mb-3 text-white/60">Auxílio Atleta</p>
          <ul className="space-y-1 text-[0.96rem]">
            <li>
              <Link to="/pedido" className="link inline-flex min-h-[2.75rem] items-center">
                Fazer pedido
              </Link>
            </li>
            <li>
              <Link to="/acompanhar" className="link inline-flex min-h-[2.75rem] items-center">
                Acompanhar pedido
              </Link>
            </li>
            <li>
              <Link to="/admin/login" className="link inline-flex min-h-[2.75rem] items-center">
                Sou da Secretaria
              </Link>
            </li>
          </ul>
        </div>
        <div>
          <p className="eyebrow mb-3 text-white/60">Base legal</p>
          <p className="text-[0.96rem] text-white/85">Lei Municipal nº 4.817/2021.</p>
          <p className="mt-2 text-[0.93rem] text-white/75">Secretaria Municipal de Esporte e Lazer · São Sebastião do Paraíso, MG.</p>
          <PixelCluster className="mt-6" size={8} />
        </div>
      </div>
    </footer>
  )
}

/** Banner + header + main + footer, for the athlete's pages. */
export function PageShell({
  children,
  width = 'narrow',
  bare = false,
}: {
  children: ReactNode
  width?: 'narrow' | 'wide'
  /** `bare` gives full-bleed sections (the landing page): no padding or max width on <main>. */
  bare?: boolean
}) {
  return (
    <div className="flex min-h-dvh flex-col">
      <PrototypeBanner />
      <SiteHeader />
      <main className={bare ? 'flex-1' : `mx-auto w-full flex-1 px-4 pb-16 pt-8 sm:px-6 sm:pt-12 ${WIDTH[width]}`}>{children}</main>
      <SiteFooter />
    </div>
  )
}

/** Banner + compact dark header for the servidora. Works on a phone: the demo is recorded on one. */
export function AdminShell({
  title,
  eyebrow = 'Painel da Secretaria',
  actions,
  back,
  children,
  signedIn = true,
}: {
  title?: ReactNode
  eyebrow?: string
  actions?: ReactNode
  /** Back link shown above the title: { to: '/admin', label: 'Fila' } */
  back?: { to: string; label: string }
  children: ReactNode
  signedIn?: boolean
}) {
  const navigate = useNavigate()
  return (
    <div className="flex min-h-dvh flex-col bg-mist">
      <PrototypeBanner />
      <header className="on-dark no-print bg-navy-900 text-white">
        <div className="mx-auto flex max-w-[72rem] items-center justify-between gap-3 px-4 sm:px-6">
          <Link to={signedIn ? '/admin' : '/'} className="flex min-h-[3.5rem] items-center gap-3" aria-label="Painel da Secretaria: fila">
            <Logo variant="mark" height={26} />
            <span className="text-[0.95rem] font-bold leading-tight">
              Auxílio Atleta
              <span className="block text-[0.74rem] font-semibold uppercase tracking-[0.12em] text-white/65">Secretaria</span>
            </span>
          </Link>
          {signedIn ? (
            <button
              type="button"
              className="flex min-h-[3.25rem] items-center gap-2 px-2 text-[0.94rem] font-semibold underline-offset-[6px] hover:underline"
              onClick={async () => {
                await api.admin.signOut()
                navigate('/admin/login', { replace: true })
              }}
            >
              <Icon name="logout" size={18} />
              Sair
            </button>
          ) : (
            <Link to="/" className="flex min-h-[3.25rem] items-center px-2 text-[0.94rem] font-semibold underline-offset-[6px] hover:underline">
              Voltar ao site
            </Link>
          )}
        </div>
        <div className="lane" />
      </header>
      <main className="mx-auto w-full max-w-[72rem] flex-1 px-4 pb-16 pt-6 sm:px-6 sm:pt-9">
        {back ? (
          <Link to={back.to} className="no-print -ml-1 mb-2 inline-flex min-h-[2.75rem] items-center gap-1.5 px-1 text-[0.94rem] font-semibold hover:underline">
            <Icon name="arrow-left" size={18} />
            {back.label}
          </Link>
        ) : null}
        {title || actions ? (
          <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
            <div className="min-w-0">
              <p className="eyebrow mb-2 text-muted">{eyebrow}</p>
              {title ? <h1 className="text-[1.9rem] sm:text-[2.3rem]">{title}</h1> : null}
            </div>
            {actions ? <div className="flex flex-wrap gap-2.5">{actions}</div> : null}
          </div>
        ) : null}
        {children}
      </main>
    </div>
  )
}
