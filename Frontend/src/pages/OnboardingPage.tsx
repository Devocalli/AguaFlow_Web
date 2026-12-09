import { CheckCircle2, Truck, UserCheck, Users } from 'lucide-react'
import { Logo } from '../components/Logo'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { getHomePathForRole, peekNext, takeNext, useAppAuth } from '../context/authState'
import type { UserRole } from '../types'

const ROLES: Array<{
  role: UserRole
  title: string
  subtitle: string
  icon: typeof UserCheck
}> = [
  {
    role: 'solicitante',
    title: 'Solicitante / Organizadora',
    subtitle: 'Inicias el pedido con el agente, compartes link y aceptas tu parte.',
    icon: UserCheck,
  },
  {
    role: 'vecino',
    title: 'Vecino que coopera',
    subtitle: 'Te unes con link de invitación, reservas litros y pagas solo tu aporte.',
    icon: Users,
  },
  {
    role: 'proveedor',
    title: 'Proveedor (Dueño / Repartidor)',
    subtitle: 'Aceptas pedidos fondeados y registras entregas por casa con foto.',
    icon: Truck,
  },
]

export function OnboardingPage() {
  const { user, selectRole } = useAppAuth()
  const [selected, setSelected] = useState<UserRole>(
    user?.role ?? (peekNext()?.startsWith('/unirse') ? 'vecino' : 'solicitante'),
  )
  const [saving, setSaving] = useState(false)
  const navigate = useNavigate()

  async function handleSave() {
    setSaving(true)
    try {
      await selectRole(selected)
      navigate(takeNext() ?? getHomePathForRole(selected))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-surface px-4 py-10">
      <div className="w-full max-w-3xl space-y-6">
        <div className="text-center">
          <div className="mx-auto flex items-center justify-center gap-2">
            <Logo size={44} />
            <span className="titulo-lg text-ink">AguaFlow</span>
          </div>
          <h1 className="mt-3 titulo-xl text-ink">
            Elige tu rol en AguaFlow
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Cada hogar acepta, paga y confirma únicamente su propia parte.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {ROLES.map((item) => {
            const Icon = item.icon
            const active = selected === item.role
            return (
              <button
                key={item.role}
                type="button"
                onClick={() => setSelected(item.role)}
                className={`rounded-2xl border p-4 text-left transition ${
                  active
                    ? 'border-turquesa-600 bg-surface-raised ring-2 ring-turquesa-600/20'
                    : 'border-line bg-surface-raised hover:border-line-strong'
                }`}
              >
                <div className="flex items-center justify-between">
                  <Icon className={`h-5 w-5 ${active ? 'text-turquesa-600' : 'text-ink-subtle'}`} />
                  {active && <CheckCircle2 className="h-5 w-5 text-turquesa-600" />}
                </div>
                <h2 className="mt-3 titulo-md text-ink">{item.title}</h2>
                <p className="mt-1 text-xs text-ink-muted">{item.subtitle}</p>
              </button>
            )
          })}
        </div>

        <div className="flex justify-center">
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="rounded-xl bg-turquesa-600 px-8 py-3 text-sm font-bold text-white hover:bg-turquesa-700 active:bg-turquesa-800 disabled:opacity-50"
          >
            {saving ? 'Guardando...' : 'Continuar'}
          </button>
        </div>
      </div>
    </div>
  )
}
