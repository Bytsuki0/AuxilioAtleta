import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { AdminShell } from '@/components/layout'
import { Button, Callout, Field, Input } from '@/components/ui'
import { api, ApiError } from '@/lib/api'

const DEMO_EMAIL = import.meta.env.VITE_DEMO_STAFF_EMAIL
const DEMO_PASSWORD = import.meta.env.VITE_DEMO_STAFF_PASSWORD

export default function AdminLogin() {
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<'form' | 'demo' | null>(null)

  useEffect(() => {
    api.admin.hasSession().then(async (has) => {
      if (has && (await api.admin.isStaff().catch(() => false))) navigate('/admin', { replace: true })
    })
  }, [navigate])

  async function signIn(e: string, p: string, which: 'form' | 'demo') {
    setBusy(which)
    setError(null)
    try {
      await api.admin.signIn(e, p)
      navigate('/admin', { replace: true })
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Algo deu errado. Tente de novo.')
    } finally {
      setBusy(null)
    }
  }

  return (
    <AdminShell signedIn={false}>
      <div className="mx-auto max-w-[28rem]">
        <p className="eyebrow text-muted">
          Secretaria de Esporte e Lazer<span className="slash">/</span>Acesso
        </p>
        <h1 className="mt-3 text-[2.1rem]">Entrar no painel</h1>
        <p className="mt-2 text-muted">Só a servidora do Auxílio Atleta acessa os pedidos.</p>

        {error ? (
          <Callout tone="danger" role="alert" className="mt-6">
            {error}
          </Callout>
        ) : null}

        {DEMO_EMAIL && DEMO_PASSWORD ? (
          <div className="mt-6 border border-dashed border-navy-900 bg-white p-4">
            <p className="eyebrow text-muted">Atalho do protótipo</p>
            <Button
              variant="primary"
              size="lg"
              fullWidth
              iconRight="arrow-right"
              className="mt-3"
              loading={busy === 'demo'}
              disabled={busy === 'form'}
              onClick={() => signIn(DEMO_EMAIL, DEMO_PASSWORD, 'demo')}
            >
              Entrar com a conta de demonstração
            </Button>
          </div>
        ) : null}

        <form
          className="panel mt-6 space-y-5 p-5"
          onSubmit={(e) => {
            e.preventDefault()
            signIn(email, password, 'form')
          }}
        >
          <Field label="E-mail">
            {(p) => <Input {...p} type="email" inputMode="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />}
          </Field>
          <Field label="Senha">
            {(p) => <Input {...p} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />}
          </Field>
          <Button type="submit" size="lg" fullWidth loading={busy === 'form'} disabled={busy === 'demo'}>
            Entrar
          </Button>
        </form>
      </div>
    </AdminShell>
  )
}
