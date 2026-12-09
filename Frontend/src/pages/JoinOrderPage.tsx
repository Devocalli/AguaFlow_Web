import { CheckCircle2, Droplets, MapPin, ShieldCheck, XCircle } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useApi } from '../api'
import type { Order } from '../types'

export function JoinOrderPage() {
  const { code } = useParams<{ code: string }>()
  const { request } = useApi()
  const navigate = useNavigate()

  const [preview, setPreview] = useState<Order | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [liters, setLiters] = useState(2500)
  const [address, setAddress] = useState('Calle Sauces #44 (casa contigua), Col. Del Valle')
  const [joining, setJoining] = useState(false)
  const [declined, setDeclined] = useState(false)

  useEffect(() => {
    async function loadPreview() {
      if (!code) return
      setLoading(true)
      try {
        const data = await request<Order>(`/api/orders/invite/${encodeURIComponent(code)}`)
        setPreview(data)
        setError(null)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'No encontramos esa invitación.')
      } finally {
        setLoading(false)
      }
    }
    void loadPreview()
  }, [code, request])

  async function handleJoin(e: React.FormEvent) {
    e.preventDefault()
    if (!code) return
    setJoining(true)
    setError(null)
    try {
      const updated = await request<Order>('/api/orders/join', {
        method: 'POST',
        body: {
          invite_code: code,
          liters,
          address,
        },
      })
      navigate(`/pedido/${updated.id}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo unir al grupo.')
    } finally {
      setJoining(false)
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-600">
        Cargando invitación...
      </div>
    )
  }

  if (declined) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-2xs">
        <ShieldCheck className="mx-auto h-10 w-10 text-emerald-600" />
        <h1 className="mt-3 text-lg font-extrabold text-slate-900">Invitación rechazada</h1>
        <p className="mt-1 text-sm text-slate-600">
          No se creó ninguna reserva ni deuda. Tu dirección y datos siguen protegidos (V08).
        </p>
        <Link
          to="/"
          className="mt-4 inline-block rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-bold text-white"
        >
          Volver al inicio
        </Link>
      </div>
    )
  }

  if (error || !preview) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center text-sm text-rose-900">
        <p className="font-bold">{error ?? 'Invitación inválida'}</p>
        <Link to="/" className="mt-3 inline-block text-xs font-bold underline">
          Ir al inicio
        </Link>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-lg space-y-4">
      <div className="rounded-2xl border border-teal-200 bg-white p-5 shadow-2xs">
        <div className="flex items-center gap-2 text-xs font-bold text-teal-700">
          <Droplets className="h-4 w-4" />
          Invitación a compra colectiva (V01, V02, V08)
        </div>
        <h1 className="mt-2 text-xl font-extrabold text-slate-900">
          Te invitó {preview.organizer_name}
        </h1>
        <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-600">
          <MapPin className="h-4 w-4 text-slate-400" />
          Zona: <strong>{preview.zone}</strong> · {preview.schedule}
        </p>

        <div className="mt-3 rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
          Recibir este link <strong>no te inscribe ni te obliga a nada</strong>. Si te conviene,
          declara los litros que caben en tu cisterna.
        </div>

        <form onSubmit={(e) => void handleJoin(e)} className="mt-4 space-y-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Mis litros a reservar
            </label>
            <input
              type="number"
              min={500}
              step={250}
              value={liters}
              onChange={(e) => setLiters(Number(e.target.value) || 0)}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-base font-extrabold text-slate-900"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Dirección / referencia de descarga
            </label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
            />
          </div>

          <div className="flex flex-col gap-2 pt-2 sm:flex-row">
            <button
              type="submit"
              disabled={joining || liters < 500}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-teal-600 px-4 py-3 text-sm font-bold text-white hover:bg-teal-700 disabled:opacity-50"
            >
              <CheckCircle2 className="h-4 w-4" />
              {joining ? 'Uniéndome...' : 'Unirme con mis litros'}
            </button>

            <button
              type="button"
              onClick={() => setDeclined(true)}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-bold text-slate-700 hover:bg-rose-50 hover:text-rose-700"
            >
              <XCircle className="h-4 w-4" />
              No me interesa
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
