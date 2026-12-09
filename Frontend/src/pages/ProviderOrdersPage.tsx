import { ArrowRight, CheckCircle2, MapPin, Truck } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ApiError, useApi } from '../api'
import { StatusBadge } from '../components/StatusBadge'
import type { ProviderOrderItem } from '../types'

export function ProviderOrdersPage() {
  const { request } = useApi()
  const [orders, setOrders] = useState<ProviderOrderItem[]>([])
  const [loading, setLoading] = useState(true)
  const [message, setMessage] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  const loadOrders = useCallback(async () => {
    try {
      const list = await request<ProviderOrderItem[]>('/api/provider/orders')
      setOrders(list)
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
        const list = await request<ProviderOrderItem[]>('/api/provider/orders')
        if (!cancelled) {
          setOrders(list)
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
        <h1 className="titulo-xl text-ink">
          Pedidos para tu pipa
        </h1>
        <p className="mt-1 text-sm text-ink-muted">
          Acepta la misma versión que los compradores y verifica que el fondeo esté al 100% antes de
          salir a entregar.
        </p>
      </div>

      {message && (
        <div className="rounded-xl border border-turquesa-400/40 bg-turquesa-100 px-4 py-3 text-xs font-bold text-ink">
          {message}
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-line bg-surface-raised p-6 text-center text-sm text-ink-subtle">
          Cargando pedidos...
        </div>
      ) : orders.length === 0 ? (
        <div className="rounded-2xl border border-line bg-surface-raised p-8 text-center text-sm text-ink-muted">
          Todavía no hay ofertas negociadas. Cambia a <strong>Lupita</strong> y presiona{' '}
          <strong>Buscar pipa</strong> para generar una solicitud aquí.
        </div>
      ) : (
        <div className="space-y-3">
          {orders.map((item) => {
            const pct =
              item.funding.total > 0
                ? Math.min(100, Math.round((item.funding.confirmed / item.funding.total) * 100))
                : 0
            return (
              <div
                key={item.id}
                className="rounded-2xl border border-line bg-surface-raised p-4 shadow-2xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-base font-extrabold text-ink">{item.zone}</h2>
                      <StatusBadge tone="sky">v{item.version}</StatusBadge>
                      <StatusBadge tone={pct >= 100 ? 'emerald' : 'amber'}>
                        {pct >= 100 ? 'Fondeado 100%' : `Fondeo ${pct}%`}
                      </StatusBadge>
                    </div>
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-ink-muted">
                      <MapPin className="h-3.5 w-3.5 text-ink-subtle" />
                      {item.liters.toLocaleString('es-MX')} L · {item.members_count} casa(s) ·{' '}
                      {item.schedule} · Organiza: {item.organizer_name}
                    </p>
                  </div>

                  <div className="text-right">
                    <p className="cifra-lg text-ink">
                      ${item.total_mxn.toLocaleString('es-MX')} MXN
                    </p>
                    <p className="nota text-ink-subtle">
                      Confirmado: ${item.funding.confirmed.toLocaleString('es-MX')}
                    </p>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3">
                  <button
                    type="button"
                    disabled={item.provider_accepted || busyId === item.id}
                    onClick={() => void handleAccept(item)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-aceptado px-4 py-2 text-xs font-bold text-white hover:bg-aceptado/90 disabled:opacity-50"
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
                    className="inline-flex items-center gap-1.5 rounded-xl bg-turquesa-600 px-4 py-2 text-xs font-bold text-white hover:bg-turquesa-700 active:bg-turquesa-800"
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
