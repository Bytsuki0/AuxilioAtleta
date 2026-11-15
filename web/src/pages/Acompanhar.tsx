import { useState } from 'react'
import { useNavigate } from 'react-router'
import { PageShell } from '@/components/layout'
import { Button, ButtonLink, Field, Input } from '@/components/ui'

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i

export default function Acompanhar() {
  const navigate = useNavigate()
  const [value, setValue] = useState('')
  const [error, setError] = useState<string | null>(null)

  function open() {
    const match = value.match(UUID)
    if (!match) {
      setError('Cole aqui o link completo que você recebeu por e-mail quando fez o pedido.')
      return
    }
    navigate(`/p/${match[0].toLowerCase()}`)
  }

  return (
    <PageShell>
      <p className="eyebrow text-muted">
        Auxílio Atleta<span className="slash">/</span>Acompanhar
      </p>
      <h1 className="mt-3 text-[2.2rem] sm:text-[2.7rem]">Acompanhar pedido</h1>
      <p className="mt-3 text-[1.05rem] text-muted">
        O pedido abre pelo link privado que você recebeu por e-mail quando fez o pedido. Só o número do protocolo não abre o
        pedido.
      </p>

      <form
        className="panel panel-strong mt-7"
        onSubmit={(e) => {
          e.preventDefault()
          open()
        }}
      >
        <div className="lane" />
        <div className="space-y-5 p-5 sm:p-6">
          <Field label="Cole aqui o seu link" error={error}>
            {(p) => (
              <Input
                {...p}
                value={value}
                onChange={(e) => {
                  setValue(e.target.value)
                  setError(null)
                }}
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
              />
            )}
          </Field>
          <Button type="submit" variant="primary" size="lg" fullWidth iconRight="arrow-right">
            Abrir meu pedido
          </Button>
        </div>
      </form>

      <p className="mt-8 text-muted">Ainda não fez o pedido?</p>
      <ButtonLink to="/pedido" className="mt-3">
        Fazer pedido
      </ButtonLink>
    </PageShell>
  )
}
