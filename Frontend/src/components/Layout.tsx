import { UserButton } from '@clerk/clerk-react'
import {
  Droplets,
  LogOut,
  PlusCircle,
  RotateCcw,
  Truck,
  UserCog,
  Users,
} from 'lucide-react'
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom'
import { API_URL, getLastOrderId, resetMockDb, USE_MOCKS } from '../api'
import { getHomePathForRole, useAppAuth } from '../context/authState'
import type { UserRole } from '../types'
import { StatusBadge } from './StatusBadge'

const ROLE_LABELS: Record<UserRole, string> = {
  solicitante: 'Solicitante',
  vecino: 'Vecino',
  proveedor: 'Proveedor',
}

export function Layout() {
  const { user, isClerkEnabled, selectRole, signOut } = useAppAuth()
  const navigate = useNavigate()

  if (!user) return null

  const activeOrderId = getLastOrderId() ?? (USE_MOCKS ? 'ord-demo-1' : null)

  const navItems: Array<{ to: string; label: string; icon: typeof Users }> = []
  if (user.role === 'solicitante') {
    navItems.push({ to: '/pedido/nuevo', label: 'Nuevo pedido', icon: PlusCircle })
    if (activeOrderId) {
      navItems.push({ to: `/pedido/${activeOrderId}`, label: 'Pedido activo', icon: Users })
    }
  } else if (user.role === 'vecino') {
    navItems.push({ to: '/unirse', label: 'Unirme con código', icon: Droplets })
    if (activeOrderId) {
      navItems.push({ to: `/pedido/${activeOrderId}`, label: 'Mi pedido', icon: Users })
    }
  } else {
    navItems.push({ to: '/proveedor', label: 'Pedidos proveedor', icon: Truck })
  }

  async function handleSwitchRole(role: UserRole) {
    await selectRole(role)
    navigate(getHomePathForRole(role))
  }

  async function handleSignOut() {
    await signOut()
    navigate('/login')
  }

  function handleResetDemo() {
    resetMockDb()
    window.location.assign('/')
  }

  return (
    <div className="min-h-screen bg-slate-50 pb-12">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-4 py-3">
          <Link to="/" className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-sky-600 text-white shadow-2xs">
              <Droplets className="h-4 w-4" />
            </div>
            <span className="text-base font-extrabold tracking-tight text-slate-900">
              AguaFlow
            </span>
            <span title={USE_MOCKS ? 'VITE_USE_MOCKS=true' : `Conectado a ${API_URL}`}>
              <StatusBadge tone={USE_MOCKS ? 'amber' : 'emerald'}>
                {USE_MOCKS ? 'Mocks' : 'API conectada'}
              </StatusBadge>
            </span>
          </Link>

          <div className="flex items-center gap-2">
            {!isClerkEnabled ? (
              <div className="hidden items-center gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1 md:flex">
                {(['solicitante', 'vecino', 'proveedor'] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => void handleSwitchRole(r)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                      user.role === r
                        ? 'bg-white text-sky-700 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {r === 'solicitante'
                      ? 'Lupita'
                      : r === 'vecino'
                        ? 'Ariana'
                        : 'Proveedor'}
                  </button>
                ))}
              </div>
            ) : (
              <div className="hidden items-center gap-2 sm:flex">
                <span className="text-xs font-semibold text-slate-700">{user.name}</span>
                <StatusBadge tone="sky">{ROLE_LABELS[user.role]}</StatusBadge>
                <Link
                  to="/onboarding"
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  <UserCog className="h-3.5 w-3.5" />
                  Rol
                </Link>
              </div>
            )}

            {USE_MOCKS && (
              <button
                type="button"
                onClick={handleResetDemo}
                title="Reiniciar datos mock"
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Reiniciar</span>
              </button>
            )}

            {isClerkEnabled ? (
              <UserButton />
            ) : (
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Salir</span>
              </button>
            )}
          </div>
        </div>

        {/* Barra de navegación contextual */}
        <div className="border-t border-slate-100 bg-slate-50/90 px-4 py-2">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2">
            <nav className="flex flex-wrap items-center gap-1.5">
              {navItems.map((item) => {
                const Icon = item.icon
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    className={({ isActive }) =>
                      `inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                        isActive
                          ? 'bg-sky-600 text-white shadow-2xs'
                          : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100'
                      }`
                    }
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {item.label}
                  </NavLink>
                )
              })}
            </nav>

            {!isClerkEnabled ? (
              <div className="flex items-center gap-1 md:hidden">
                {(['solicitante', 'vecino', 'proveedor'] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => void handleSwitchRole(r)}
                    className={`rounded-md px-2 py-1 text-[11px] font-semibold ${
                      user.role === r
                        ? 'bg-sky-600 text-white'
                        : 'bg-white text-slate-600 ring-1 ring-slate-200'
                    }`}
                  >
                    {r === 'solicitante' ? 'Lupita' : r === 'vecino' ? 'Ariana' : 'Prov.'}
                  </button>
                ))}
              </div>
            ) : (
              <Link
                to="/onboarding"
                className="text-xs font-semibold text-sky-700 sm:hidden"
              >
                {ROLE_LABELS[user.role]} · Cambiar rol
              </Link>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 pt-5">
        <Outlet />
      </main>
    </div>
  )
}
