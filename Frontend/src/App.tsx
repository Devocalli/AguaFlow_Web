import type { ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { ErrorBoundary } from './components/ErrorBoundary'
import { Layout } from './components/Layout'
import { AppAuthProvider } from './context/AuthContext'
import {
  getHomePathForRole,
  savePendingRedirect,
  useAppAuth,
} from './context/authState'
import { JoinOrderPage } from './pages/JoinOrderPage'
import { LoginPage } from './pages/LoginPage'
import { NeighborHomePage } from './pages/NeighborHomePage'
import { NewOrderPage } from './pages/NewOrderPage'
import { OnboardingPage } from './pages/OnboardingPage'
import { OrderDetailPage } from './pages/OrderDetailPage'
import { ProviderDeliveryPage } from './pages/ProviderDeliveryPage'
import { ProviderOrdersPage } from './pages/ProviderOrdersPage'

function RequireAuth({ children }: { children: ReactNode }) {
  const { isLoaded, isSignedIn, hasCompletedOnboarding } = useAppAuth()
  const location = useLocation()

  if (!isLoaded) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
        Cargando sesión...
      </div>
    )
  }

  if (!isSignedIn) {
    savePendingRedirect(`${location.pathname}${location.search}`)
    return <Navigate to="/login" replace />
  }

  if (!hasCompletedOnboarding) {
    savePendingRedirect(`${location.pathname}${location.search}`)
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
    <ErrorBoundary>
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
              <Route path="/pedido/nuevo" element={<NewOrderPage />} />
              <Route path="/pedido/:id" element={<OrderDetailPage />} />
              <Route path="/unirse" element={<NeighborHomePage />} />
              <Route path="/unirse/:code" element={<JoinOrderPage />} />
              <Route path="/proveedor" element={<ProviderOrdersPage />} />
              <Route path="/proveedor/pedido/:id" element={<ProviderDeliveryPage />} />
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AppAuthProvider>
    </ErrorBoundary>
  )
}
