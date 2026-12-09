import { CheckCircle2, Droplets, Truck, UserCheck, Users } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  consumePendingRedirect,
  getHomePathForRole,
  useAppAuth,
} from '../context/authState'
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
  const [selected, setSelected] = useState<UserRole>(user?.role ?? 'solicitante')
  const [saving, setSaving] = useState(false)
  const navigate = useNavigate()

  async function handleSave() {
    setSaving(true)
    try {
      await selectRole(selected)
      const pending = consumePendingRedirect()
      navigate(pending ?? getHomePathForRole(selected))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10">
      <div className="w-full max-w-3xl space-y-6">
        <div className="text-center">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-sky-600 text-white">
            <Droplets className="h-5 w-5" />
          </div>
          <h1 className="mt-3 text-2xl font-extrabold text-slate-900">
            Elige tu rol en AguaFlow
          </h1>
          <p className="mt-1 text-sm text-slate-600">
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
                    ? 'border-sky-600 bg-white ring-2 ring-sky-500/20 shadow-sm'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between">
                  <Icon className={`h-5 w-5 ${active ? 'text-sky-600' : 'text-slate-500'}`} />
                  {active && <CheckCircle2 className="h-5 w-5 text-sky-600" />}
                </div>
                <h2 className="mt-3 text-sm font-bold text-slate-900">{item.title}</h2>
                <p className="mt-1 text-xs text-slate-600">{item.subtitle}</p>
              </button>
            )
          })}
        </div>

        <div className="flex justify-center">
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="rounded-xl bg-sky-600 px-8 py-3 text-sm font-bold text-white shadow-sm hover:bg-sky-700 disabled:opacity-50"
          >
            {saving ? 'Guardando...' : 'Continuar'}
          </button>
        </div>
      </div>
    </div>
  )
}
