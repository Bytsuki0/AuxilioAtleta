import { lazy, Suspense } from 'react'
import { Route, Routes } from 'react-router'

// Each screen is its own chunk, so one broken screen never takes the others down.
const Landing = lazy(() => import('./pages/Landing'))
const Pedido = lazy(() => import('./pages/Pedido'))
const Acompanhar = lazy(() => import('./pages/Acompanhar'))
const PedidoStatus = lazy(() => import('./pages/PedidoStatus'))
const ModeloTermo = lazy(() => import('./pages/ModeloTermo'))
const AdminLogin = lazy(() => import('./pages/admin/Login'))
const AdminFila = lazy(() => import('./pages/admin/Fila'))
const AdminDetalhe = lazy(() => import('./pages/admin/Detalhe'))
const Estilo = lazy(() => import('./pages/Estilo'))
const NotFound = lazy(() => import('./pages/NotFound'))

export default function App() {
  return (
    <Suspense fallback={null}>
      <Routes>
        {/* Athlete: mobile first, no login */}
        <Route path="/" element={<Landing />} />
        <Route path="/pedido" element={<Pedido />} />
        <Route path="/acompanhar" element={<Acompanhar />} />
        <Route path="/p/:token" element={<PedidoStatus />} />
        <Route path="/modelos/termo-de-consentimento" element={<ModeloTermo />} />

        {/* Servidora */}
        <Route path="/admin/login" element={<AdminLogin />} />
        <Route path="/admin" element={<AdminFila />} />
        <Route path="/admin/pedido/:id" element={<AdminDetalhe />} />

        {/* Living style guide of the design system */}
        <Route path="/estilo" element={<Estilo />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  )
}
