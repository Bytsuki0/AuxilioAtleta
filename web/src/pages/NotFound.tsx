import { PageShell } from '@/components/layout'
import { ButtonLink, EmptyState } from '@/components/ui'

export default function NotFound() {
  return (
    <PageShell>
      <EmptyState
        title="Não encontramos esta página."
        action={
          <>
            <ButtonLink to="/" variant="primary">
              Ir para o início
            </ButtonLink>
            <ButtonLink to="/acompanhar">Acompanhar pedido</ButtonLink>
          </>
        }
      >
        Confira se o endereço está completo. Para abrir um pedido já feito, use o link que você recebeu.
      </EmptyState>
    </PageShell>
  )
}
