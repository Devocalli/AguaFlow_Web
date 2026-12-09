import { ArrowRight, KeyRound, Users } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { getLastOrderId, USE_MOCKS } from '../api'

export function NeighborHomePage() {
  const [code, setCode] = useState(USE_MOCKS ? 'SAUCES5000' : '')
  const navigate = useNavigate()
  const lastOrderId = getLastOrderId()

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const clean = code.trim()
    if (!clean) return
    // Acepta tanto un código puro ("SAUCES5000") como una URL completa (".../unirse/SAUCES5000")
    const extracted = clean.includes('/unirse/')
      ? clean.split('/unirse/').pop()?.split(/[?#]/)[0] ?? clean
      : clean
    navigate(`/unirse/${encodeURIComponent(extracted)}`)
  }

  return (
    <div className="mx-auto max-w-lg space-y-4">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
        <div className="flex items-center gap-2 text-xs font-bold text-teal-700">
          <Users className="h-4 w-4" />
          Panel de vecino que coopera
        </div>
        <h1 className="mt-2 text-xl font-extrabold text-slate-900">
          Únete a una pipa compartida
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Pega el link o código de invitación que te compartió tu vecina para revisar zona, horario
          y reservar tus litros sin compromiso previo.
        </p>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Código o link de invitación
            </label>
            <div className="relative mt-1">
              <KeyRound className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="Ej. SAUCES5000 o https://.../unirse/SAUCES5000"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pr-3 pl-9 text-sm font-semibold outline-none focus:border-teal-500 focus:bg-white"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={!code.trim()}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-teal-600 py-3 text-sm font-bold text-white hover:bg-teal-700 disabled:opacity-50"
          >
            Revisar invitación
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>

        {lastOrderId && (
          <div className="mt-4 border-t border-slate-100 pt-4 text-center">
            <Link
              to={`/pedido/${lastOrderId}`}
              className="text-xs font-bold text-sky-700 hover:underline"
            >
              Volver a mi pedido activo ({lastOrderId}) →
            </Link>
          </div>
        )}
      </div>
    </div>
  )
}
