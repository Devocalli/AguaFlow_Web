import { CheckCircle2, Droplets, MapPin, ShieldCheck, XCircle } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { setLastOrderId, useApi } from '../api'
import type { Order } from '../types'

export function JoinOrderPage() {
  const { code } = useParams<{ code: string }>()
  const { request } = useApi()
  const navigate = useNavigate()

  const [preview, setPreview] = useState<Order | null>(null)
  const [loading, setLoading] = useState(true)
  const [previewError, setPreviewError] = useState<string | null>(null)
  const [submitError, setSubmitError] = useState<string | null>(null)

  const [liters, setLiters] = useState(2500)
  const [address, setAddress] = useState('Calle Sauces #44 (casa contigua), Col. Del Valle')
  const [joining, setJoining] = useState(false)
  const [declined, setDeclined] = useState(false)

  useEffect(() => {
    let cancelled = false
    async function loadPreview() {
      if (!code) return
      const encoded = encodeURIComponent(code)
      try {
        const data = await request<Order>(`/api/orders/invite/${encoded}`)
        if (!cancelled) {
          setPreview(data)
          setPreviewError(null)
          setLoading(false)
        }
        return
      } catch {
        // Fallback si el backend de José expone GET /api/orders/join/:code
      }

      try {
        const data = await request<Order>(`/api/orders/join/${encoded}`)
        if (!cancelled) {
          setPreview(data)
          setPreviewError(null)
          setLoading(false)
        }
      } catch (err) {
        if (!cancelled) {
          setPreview(null)
          setPreviewError(
            err instanceof Error ? err.message : 'No se pudo cargar vista previa.',
          )
          setLoading(false)
        }
      }
    }

    void loadPreview()
    return () => {
      cancelled = true
    }
  }, [code, request])

  async function handleJoin(e: React.FormEvent) {
    e.preventDefault()
    if (!code) return
    setJoining(true)
    setSubmitError(null)
    try {
      const updated = await request<Order>('/api/orders/join', {
        method: 'POST',
        body: {
          invite_code: code,
          code,
          liters,
          address,
        },
      })
      const targetId = updated?.id ?? preview?.id
      if (targetId) {
        setLastOrderId(targetId)
        navigate(`/pedido/${targetId}`)
      } else {
        navigate('/')
      }
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'No se pudo unir al grupo.')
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
          to="/unirse"
          className="mt-4 inline-block rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-bold text-white"
        >
          Volver
        </Link>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-lg space-y-4">
      <div className="rounded-2xl border border-teal-200 bg-white p-5 shadow-2xs">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-teal-700">
            <Droplets className="h-4 w-4" />
            Invitación a compra colectiva (V01, V02, V08)
          </span>
          <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-bold text-slate-700">
            {code}
          </span>
        </div>

        {preview ? (
          <>
            <h1 className="mt-2 text-xl font-extrabold text-slate-900">
              Te invitó {preview.organizer_name}
            </h1>
            <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-600">
              <MapPin className="h-4 w-4 text-slate-400" />
              Zona: <strong>{preview.zone}</strong> · {preview.schedule}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Reservados actualmente: {preview.liters.toLocaleString('es-MX')} L en{' '}
              {preview.members.length} hogar(es).
            </p>
          </>
        ) : (
          <div className="mt-2">
            <h1 className="text-xl font-extrabold text-slate-900">
              Unirme al grupo {code}
            </h1>
            {previewError && (
              <p className="mt-1 text-xs text-amber-800">
                Vista previa no disponible ({previewError}), pero puedes confirmar tus litros para
                unirte.
              </p>
            )}
          </div>
        )}

        <div className="mt-3 rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
          Recibir este link <strong>no te inscribe ni te obliga a nada</strong>. Si te conviene,
          declara únicamente los litros que caben en tu cisterna.
        </div>

        {submitError && (
          <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800">
            {submitError}
          </div>
        )}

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
