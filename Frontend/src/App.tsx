import type { ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { Layout } from './components/Layout'
import { AppAuthProvider } from './context/AuthContext'
import { getHomePathForRole, useAppAuth } from './context/authState'
import { JoinOrderPage } from './pages/JoinOrderPage'
import { MyOrdersPage } from './pages/MyOrdersPage'
import { LoginPage } from './pages/LoginPage'
import { NewOrderPage } from './pages/NewOrderPage'
import { OnboardingPage } from './pages/OnboardingPage'
import { PedirPipaPage } from './pages/PedirPipaPage'
import { OrderDetailPage } from './pages/OrderDetailPage'
import { ProviderDeliveryPage } from './pages/ProviderDeliveryPage'
import { ProviderInterviewPage } from './pages/ProviderInterviewPage'
import { ProviderOrdersPage } from './pages/ProviderOrdersPage'

function RequireAuth({ children }: { children: ReactNode }) {
  const { isLoaded, isSignedIn, hasCompletedOnboarding } = useAppAuth()

  if (!isLoaded) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-surface text-sm text-ink-subtle">
        Cargando sesión...
      </div>
    )
  }

  if (!isSignedIn) {
    return <Navigate to="/login" replace />
  }

  if (!hasCompletedOnboarding) {
    return <Navigate to="/onboarding" replace />
  }

  return <>{children}</>
}

function RoleHomeRedirect() {
  const { user } = useAppAuth()
  if (!user) return <Navigate to="/login" replace />
  return <Navigate to={getHomePathForRole(user.role)} replace />
}

export default function App() {
  return (
    <AppAuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/onboarding" element={<OnboardingPage />} />

          <Route
            element={
              <RequireAuth>
                <Layout />
              </RequireAuth>
            }
          >
            <Route path="/" element={<RoleHomeRedirect />} />
            <Route path="/pedir" element={<PedirPipaPage />} />
            <Route path="/pedido/nuevo" element={<NewOrderPage />} />
            <Route path="/mis-pedidos" element={<MyOrdersPage />} />
            <Route path="/pedido/:id" element={<OrderDetailPage />} />
            <Route path="/unirse/:code" element={<JoinOrderPage />} />
            <Route path="/proveedor" element={<ProviderOrdersPage />} />
            <Route path="/proveedor/entrevista" element={<ProviderInterviewPage />} />
            <Route path="/proveedor/pedido/:id" element={<ProviderDeliveryPage />} />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AppAuthProvider>
  )
}
