import { ArrowRight, CheckCircle2, MapPin, Truck } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ApiError, useApi } from '../api'
import { StatusBadge } from '../components/StatusBadge'
import type { ProviderOrderItem } from '../types'

function extractOrderList(raw: unknown): ProviderOrderItem[] {
  if (Array.isArray(raw)) return raw as ProviderOrderItem[]
  if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>
    if (Array.isArray(obj.orders)) return obj.orders as ProviderOrderItem[]
    if (Array.isArray(obj.items)) return obj.items as ProviderOrderItem[]
  }
  return []
}

export function ProviderOrdersPage() {
  const { request } = useApi()
  const [orders, setOrders] = useState<ProviderOrderItem[]>([])
  const [loading, setLoading] = useState(true)
  const [message, setMessage] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  const loadOrders = useCallback(async () => {
    try {
      const raw = await request<unknown>('/api/provider/orders')
      setOrders(extractOrderList(raw))
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Error al cargar pedidos.')
    } finally {
      setLoading(false)
    }
  }, [request])

  useEffect(() => {
    let cancelled = false
    const poll = async () => {
      try {
        const raw = await request<unknown>('/api/provider/orders')
        if (!cancelled) {
          setOrders(extractOrderList(raw))
          setLoading(false)
        }
      } catch (err) {
        if (!cancelled) {
          setMessage(err instanceof Error ? err.message : 'Error al cargar pedidos.')
          setLoading(false)
        }
      }
    }
    void poll()
    const timer = window.setInterval(() => {
      void poll()
    }, 3000)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [request])

  async function handleAccept(item: ProviderOrderItem) {
    setBusyId(item.id)
    setMessage(null)
    try {
      await request(`/api/provider/orders/${item.id}/accept`, {
        method: 'POST',
        body: { version: item.version },
      })
      setMessage(`Pedido ${item.zone} (v${item.version}) aceptado.`)
      await loadOrders()
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setMessage('La oferta cambió. Recargando lista...')
        await loadOrders()
      } else {
        setMessage(err instanceof Error ? err.message : 'No se pudo aceptar el pedido.')
      }
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-extrabold text-slate-900">
          Pedidos para proveedor
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Acepta la misma versión que los compradores y verifica que el fondeo llegue al 100% antes
          de despachar la pipa. Actualización automática cada 3 s.
        </p>
      </div>

      {message && (
        <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-xs font-bold text-sky-900">
          {message}
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">
          Cargando pedidos...
        </div>
      ) : orders.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
          Todavía no hay ofertas negociadas pendientes. Cuando una solicitante presione{' '}
          <strong>Buscar pipa</strong>, aparecerá aquí automáticamente.
        </div>
      ) : (
        <div className="space-y-3">
          {orders.map((item) => {
            const confirmed = item.funding?.confirmed ?? 0
            const totalFunding = item.funding?.total ?? item.total_mxn
            const pct =
              totalFunding > 0 ? Math.min(100, Math.round((confirmed / totalFunding) * 100)) : 0
            return (
              <div
                key={item.id}
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-extrabold text-slate-900">{item.zone}</h2>
                      <StatusBadge tone="sky">v{item.version}</StatusBadge>
                      <StatusBadge tone={pct >= 100 ? 'emerald' : 'amber'}>
                        {pct >= 100 ? 'Fondeado 100%' : `Fondeo ${pct}%`}
                      </StatusBadge>
                    </div>
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-600">
                      <MapPin className="h-3.5 w-3.5 text-slate-400" />
                      {item.liters.toLocaleString('es-MX')} L · {item.members_count} casa(s) ·{' '}
                      {item.schedule} · Organiza: {item.organizer_name}
                    </p>
                  </div>

                  <div className="text-right">
                    <p className="text-lg font-extrabold text-slate-900">
                      ${item.total_mxn.toLocaleString('es-MX')} MXN
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Confirmado: ${confirmed.toLocaleString('es-MX')}
                    </p>
                  </div>
                </div>

                <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={`h-full rounded-full transition-all ${
                      pct >= 100 ? 'bg-emerald-500' : 'bg-sky-500'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                  <button
                    type="button"
                    disabled={item.provider_accepted || busyId === item.id}
                    onClick={() => void handleAccept(item)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    {item.provider_accepted
                      ? `Aceptado v${item.version}`
                      : busyId === item.id
                        ? 'Aceptando...'
                        : 'Aceptar pedido'}
                  </button>

                  <Link
                    to={`/proveedor/pedido/${item.id}`}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2 text-xs font-bold text-white hover:bg-sky-700"
                  >
                    <Truck className="h-4 w-4" />
                    Ir a entregas por casa
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
