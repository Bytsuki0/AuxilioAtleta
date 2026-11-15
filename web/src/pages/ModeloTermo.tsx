import { PrototypeBanner } from '@/components/layout'
import { Button, ButtonLink } from '@/components/ui'

const Blank = ({ w = '14rem' }: { w?: string }) => (
  <span className="inline-block border-b border-navy-900 align-baseline" style={{ width: w }}>
    &nbsp;
  </span>
)

/** Printable model of the consent form for athletes under 18. */
export default function ModeloTermo() {
  return (
    <div className="min-h-dvh bg-mist print:bg-white">
      <PrototypeBanner />
      <div className="no-print mx-auto flex max-w-[48rem] flex-wrap items-center justify-between gap-3 px-4 py-5">
        <ButtonLink to="/pedido" icon="arrow-left" size="sm">
          Voltar ao pedido
        </ButtonLink>
        <Button variant="primary" icon="printer" onClick={() => window.print()}>
          Imprimir
        </Button>
      </div>
      <article className="mx-auto mb-12 max-w-[48rem] border border-line bg-white px-6 py-9 sm:px-12 sm:py-12 print:mb-0 print:border-0 print:p-0">
        <p className="eyebrow text-muted">
          Auxílio Atleta<span className="slash">/</span>Modelo
        </p>
        <h1 className="mt-3 text-[1.9rem]">Termo de consentimento do responsável</h1>
        <p className="mt-2 text-[0.9rem] text-muted">Modelo do protótipo. Use o termo oficial da Secretaria quando houver.</p>

        <div className="mt-8 space-y-6 text-[1.02rem] leading-[2.3]">
          <p>
            Eu, <Blank w="19rem" />, CPF <Blank w="11rem" />, responsável por <Blank w="19rem" />, autorizo o pedido de Auxílio
            Atleta para a competição <Blank w="19rem" />, que acontece em <Blank w="12rem" />, de <Blank w="6rem" /> a{' '}
            <Blank w="6rem" />.
          </p>
          <p>Declaro que as informações e os documentos enviados neste pedido são verdadeiros.</p>
          <p>
            <Blank w="14rem" />, <Blank w="3rem" /> de <Blank w="9rem" /> de <Blank w="5rem" />.
          </p>
        </div>

        <div className="mt-16 max-w-[24rem] border-t border-navy-900 pt-2 text-[0.92rem]">Assinatura do responsável</div>
        <p className="no-print mt-10 text-[0.92rem] text-muted">
          Depois de assinar, tire uma foto da folha e envie no campo “Termo de consentimento assinado”.
        </p>
      </article>
    </div>
  )
}
