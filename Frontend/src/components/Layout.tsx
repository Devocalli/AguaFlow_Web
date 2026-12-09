import { UserButton } from '@clerk/clerk-react'
import {
  Droplets,
  LogOut,
  PlusCircle,
  RotateCcw,
  Truck,
  Users,
} from 'lucide-react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { resetMockDb, USE_MOCKS } from '../api'
import { getHomePathForRole, useAppAuth } from '../context/authState'
import type { UserRole } from '../types'
import { StatusBadge } from './StatusBadge'

interface NavItem {
  to: string
  label: string
  icon: typeof Users
  roles: UserRole[]
}

const NAV_ITEMS: NavItem[] = [
  { to: '/pedido/nuevo', label: 'Nuevo pedido', icon: PlusCircle, roles: ['solicitante'] },
  {
    to: '/pedido/ord-demo-1',
    label: 'Pedido activo',
    icon: Users,
    roles: ['solicitante', 'vecino'],
  },
  {
    to: '/unirse/SAUCES5000',
    label: 'Unirme (link)',
    icon: Droplets,
    roles: ['vecino'],
  },
  { to: '/proveedor', label: 'Pedidos proveedor', icon: Truck, roles: ['proveedor'] },
]

export function Layout() {
  const { user, isClerkEnabled, selectRole, signOut } = useAppAuth()
  const navigate = useNavigate()

  if (!user) return null

  const visibleNav = NAV_ITEMS.filter((item) => item.roles.includes(user.role))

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
    window.location.reload()
  }

  return (
    <div className="min-h-screen bg-slate-50 pb-16 md:pb-8">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-4 py-3">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-sky-600 text-white">
              <Droplets className="h-4 w-4" />
            </div>
            <span className="text-base font-extrabold tracking-tight text-slate-900">
              AguaFlow
            </span>
            <StatusBadge tone={USE_MOCKS ? 'amber' : 'emerald'}>
              {USE_MOCKS ? 'Mocks locales' : 'API real'}
            </StatusBadge>
          </div>

          <div className="flex items-center gap-2">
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

        {/* Navegación principal */}
        <div className="border-t border-slate-100 bg-slate-50/80 px-4 py-2">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2">
            <nav className="flex flex-wrap items-center gap-1.5">
              {visibleNav.map((item) => {
                const Icon = item.icon
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    className={({ isActive }) =>
                      `inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                        isActive
                          ? 'bg-sky-600 text-white'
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
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 pt-5">
        <Outlet />
      </main>
    </div>
  )
}
