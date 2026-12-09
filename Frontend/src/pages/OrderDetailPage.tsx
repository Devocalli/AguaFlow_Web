import {
  AlertTriangle,
  Bot,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Download,
  Link2,
  MessageCircle,
  Receipt,
  Search,
  ShieldAlert,
  Wallet,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import { ApiError, isOrderLike, setLastOrderId, useApi } from '../api'
import { OfertaCard } from '../components/OfertaCard'
import { OrderStepper } from '../components/OrderStepper'
import { StatusBadge } from '../components/StatusBadge'
import { TablaReparto } from '../components/TablaReparto'
import { useAppAuth } from '../context/authState'
import { useOrder } from '../hooks/useOrder'
import type { Order, Settlement } from '../types'

const STATUS_LABEL: Record<Order['status'], string> = {
  draft: 'Borrador',
  confirmed: 'Esperando búsqueda',
  negotiating: 'Negociando',
  no_offer: 'Sin oferta válida',
  offer_ready: 'Oferta lista',
  funding: 'Fondeando',
  funded: 'Fondeado',
  delivering: 'En entrega',
  completed: 'Completado',
  disputed: 'Con reporte',
}

export function OrderDetailPage() {
  const { id } = useParams<{ id: string }>()
  const { user } = useAppAuth()
  const { request } = useApi()
  const { order, setOrder, loading, error, refresh } = useOrder(id)

  const [toast, setToast] = useState<{ tone: 'info' | 'warn' | 'ok'; text: string } | null>(null)
  const [copied, setCopied] = useState(false)
  const [negotiating, setNegotiating] = useState(false)
  const [accepting, setAccepting] = useState(false)
  const [budgetRetry, setBudgetRetry] = useState<number | null>(null)

  // Pago idempotente: se genera crypto.randomUUID() UNA sola vez por (pedido, versión, miembro)
  const idempotencyRef = useRef<{ keyFor: string; uuid: string } | null>(null)
  const [payingPhase, setPayingPhase] = useState<'idle' | 'requested' | 'confirmed'>('idle')

  // Entrega / Reporte de problema
  const [showIssueForm, setShowIssueForm] = useState(false)
  const [receivedLitersInput, setReceivedLitersInput] = useState<number | null>(null)
  const [issueNote, setIssueNote] = useState('')
  const [confirmingDelivery, setConfirmingDelivery] = useState(false)

  // Liquidación
  const [settlement, setSettlement] = useState<Settlement | null>(null)

  useEffect(() => {
    if (order?.id) {
      setLastOrderId(order.id)
    }
  }, [order?.id])

  const myMember = order?.members.find(
    (m) => m.user_id === user?.id || (user?.role !== 'proveedor' && m.role === user?.role),
  )

  const receivedLiters = receivedLitersInput ?? myMember?.liters ?? 0

  const isOrganizer =
    user?.role === 'solicitante' || (order && user && order.organizer_id === user.id)

  useEffect(() => {
    let cancelled = false
    async function loadSettlement() {
      if (!order?.id) return
      try {
        const s = await request<Settlement>(`/api/orders/${order.id}/settlement`)
        if (!cancelled) {
          setSettlement(s)
        }
      } catch {
        // ignore if settlement endpoint isn't ready for draft orders
      }
    }
    void loadSettlement()
    return () => {
      cancelled = true
    }
  }, [order?.id, order?.status, myMember?.payment_status, myMember?.buyer_confirmed, request])

  function showToast(tone: 'info' | 'warn' | 'ok', text: string) {
    setToast({ tone, text })
    window.setTimeout(() => setToast(null), 4500)
  }

  async function applyOrderResponse(data: unknown) {
    if (isOrderLike(data)) {
      setOrder(data as Order)
    } else {
      await refresh()
    }
  }

  async function handleCopyInvite() {
    if (!order) return
    const url = `${window.location.origin}/unirse/${order.invite_code}`
    try {
      await navigator.clipboard.writeText(url)
    } catch {
      // fallback
    }
    setCopied(true)
    window.setTimeout(() => setCopied(false), 2000)
  }

  async function handleNegotiate() {
    if (!order) return
    setNegotiating(true)
    try {
      const updated = await request<Order>(`/api/orders/${order.id}/negotiate`, {
        method: 'POST',
      })
      await applyOrderResponse(updated)
      if (updated?.status === 'no_offer') {
        showToast('warn', 'Nadie aceptó tus condiciones, no se cobró nada.')
      } else {
        showToast('ok', `Oferta v${updated?.offer?.version ?? 1} lista para revisión.`)
      }
    } catch (err) {
      showToast('warn', err instanceof Error ? err.message : 'Error al negociar.')
    } finally {
      setNegotiating(false)
    }
  }

  async function handleRetryWithBudget() {
    if (!order) return
    const nextBudget = budgetRetry ?? 1000
    setNegotiating(true)
    try {
      await request<Order>(`/api/orders/${order.id}`, {
        method: 'PATCH',
        body: { max_budget: nextBudget },
      })
      const updated = await request<Order>(`/api/orders/${order.id}/negotiate`, {
        method: 'POST',
      })
      await applyOrderResponse(updated)
      if (updated?.status === 'no_offer') {
        showToast('warn', 'Nadie aceptó ese presupuesto tampoco; no se cobró nada.')
      } else {
        showToast('ok', `¡Listo! Oferta encontrada dentro de $${nextBudget.toLocaleString('es-MX')} MXN.`)
      }
    } catch (err) {
      showToast('warn', err instanceof Error ? err.message : 'No se pudo reintentar.')
    } finally {
      setNegotiating(false)
    }
  }

  async function handleAcceptMyShare() {
    if (!order?.offer) return
    setAccepting(true)
    try {
      const updated = await request<Order>(`/api/orders/${order.id}/accept`, {
        method: 'POST',
        body: { version: order.offer.version },
      })
      await applyOrderResponse(updated)
      showToast('ok', `Aceptaste tu parte en la versión v${order.offer.version}.`)
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        showToast('warn', 'La oferta cambió. Recargando la versión vigente...')
        await refresh()
      } else {
        showToast('warn', err instanceof Error ? err.message : 'No se pudo aceptar.')
      }
    } finally {
      setAccepting(false)
    }
  }

  async function handlePayMyShare() {
    if (!order?.offer || !myMember || payingPhase !== 'idle') return
    if (myMember.payment_status === 'confirmed') return

    const scopeKey = `${order.id}:v${order.offer.version}:${myMember.id}`
    if (!idempotencyRef.current || idempotencyRef.current.keyFor !== scopeKey) {
      idempotencyRef.current = {
        keyFor: scopeKey,
        uuid: crypto.randomUUID(),
      }
    }

    setPayingPhase('requested')
    try {
      const updated = await request<Order>(`/api/orders/${order.id}/pay`, {
        method: 'POST',
        body: {
          idempotency_key: idempotencyRef.current.uuid,
        },
      })
      await applyOrderResponse(updated)
      setPayingPhase('confirmed')
      showToast('ok', 'Aporte confirmado con llave idempotente.')
    } catch (err) {
      setPayingPhase('idle')
      showToast('warn', err instanceof Error ? err.message : 'Error al procesar el pago.')
    }
  }

  async function handleConfirmDelivery(ok: boolean) {
    if (!order || !myMember) return
    setConfirmingDelivery(true)
    try {
      const updated = await request<Order>(`/api/orders/${order.id}/confirm`, {
        method: 'POST',
        body: {
          ok,
          liters_received: ok ? myMember.liters : receivedLiters,
          note: ok ? undefined : issueNote || 'Faltante reportado en entrega.',
        },
      })
      await applyOrderResponse(updated)
      setShowIssueForm(false)
      showToast(
        ok ? 'ok' : 'warn',
        ok
          ? 'Entrega confirmada para tu hogar.'
          : 'Problema reportado: lo controvertido queda retenido bajo revisión.',
      )
    } catch (err) {
      showToast('warn', err instanceof Error ? err.message : 'Error al registrar confirmación.')
    } finally {
      setConfirmingDelivery(false)
    }
  }

  function handleDownloadReceipt() {
    if (!order || !settlement) return
    const payload = {
      app: 'AguaFlow',
      exported_at: new Date().toISOString(),
      order_id: order.id,
      zone: order.zone,
      offer_version: order.offer?.version ?? null,
      provider: order.offer?.provider.name ?? null,
      settlement,
      my_member: myMember ?? null,
    }
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `aguaflow-expediente-${order.id}.json`
    link.click()
    URL.revokeObjectURL(url)
  }

  if (loading && !order) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
        Cargando pedido...
      </div>
    )
  }

  if (error || !order) {
    return (
      <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-900">
        {error ?? 'Pedido no encontrado.'}
      </div>
    )
  }

  const inviteUrl = `${window.location.origin}/unirse/${order.invite_code}`
  const whatsappText = encodeURIComponent(
    `Hola, estoy organizando una pipa de agua en ${order.zone} (${order.schedule}). Si quieres sumarte y reservar tus litros sin compromiso, entra aquí: ${inviteUrl}`,
  )
  const fundingPercent =
    order.funding.total > 0
      ? Math.min(100, Math.round((order.funding.confirmed / order.funding.total) * 100))
      : 0
  const allMembersAccepted =
    order.offer !== null &&
    order.members.length > 0 &&
    order.members.every((m) => m.accepted && m.accepted_version === order.offer?.version)
  const canPayNow =
    Boolean(order.offer?.provider_accepted) &&
    allMembersAccepted &&
    Boolean(myMember) &&
    myMember!.payment_status !== 'confirmed'

  const effectivePayStatus =
    myMember?.payment_status === 'confirmed'
      ? 'confirmed'
      : payingPhase === 'requested'
        ? 'requested'
        : myMember?.payment_status ?? 'pending'

  const shortWallet = order.offer?.provider.wallet_address
    ? `${order.offer.provider.wallet_address.slice(0, 6)}...${order.offer.provider.wallet_address.slice(-4)}`
    : null

  return (
    <div className="space-y-5">
      {toast && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs font-bold shadow-2xs ${
            toast.tone === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : toast.tone === 'warn'
                ? 'border-amber-300 bg-amber-50 text-amber-950'
                : 'border-sky-200 bg-sky-50 text-sky-900'
          }`}
        >
          {toast.text}
        </div>
      )}

      {/* Barra de progreso visual de 5 etapas */}
      <OrderStepper order={order} />

      {/* Cabecera del pedido */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-extrabold text-slate-900">{order.zone}</h1>
            <StatusBadge
              tone={
                order.status === 'funded' || order.status === 'completed'
                  ? 'emerald'
                  : order.status === 'no_offer' || order.status === 'disputed'
                    ? 'rose'
                    : 'sky'
              }
            >
              {STATUS_LABEL[order.status]}
            </StatusBadge>
          </div>
          <p className="mt-1 text-xs text-slate-600">
            Organiza: <strong>{order.organizer_name}</strong> · {order.schedule} · Máximo total:{' '}
            <strong>${order.max_budget.toLocaleString('es-MX')} MXN</strong> · Actualización cada 3
            s
          </p>
        </div>

        {isOrganizer && (
          <button
            type="button"
            disabled={negotiating}
            onClick={() => void handleNegotiate()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2.5 text-xs font-bold text-white shadow-2xs hover:bg-sky-700 disabled:opacity-50"
          >
            <Search className="h-4 w-4" />
            {negotiating
              ? 'Agente negociando...'
              : order.offer
                ? 'Volver a buscar pipa'
                : 'Buscar pipa'}
          </button>
        )}
      </div>

      {/* Tarjeta Invita a tus vecinos */}
      <section className="rounded-2xl border border-sky-200 bg-sky-50/70 p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <Link2 className="mt-0.5 h-5 w-5 shrink-0 text-sky-700" />
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-slate-900">Invita a tus vecinos</h2>
                <span className="rounded bg-white px-2 py-0.5 font-mono text-[11px] font-bold text-sky-800 ring-1 ring-sky-200">
                  {order.invite_code}
                </span>
              </div>
              <p className="text-xs text-slate-600">
                Comparte el link para que reserven sus litros sin compromiso previo:
              </p>
              <p className="mt-1 break-all rounded-lg bg-white px-2.5 py-1 font-mono text-xs text-sky-800 ring-1 ring-sky-200">
                {inviteUrl}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 gap-2">
            <button
              type="button"
              onClick={() => void handleCopyInvite()}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-sky-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-sky-700"
            >
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {copied ? 'Copiado' : 'Copiar link'}
            </button>
            <a
              href={`https://wa.me/?text=${whatsappText}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700"
            >
              <MessageCircle className="h-4 w-4" />
              WhatsApp
            </a>
          </div>
        </div>
      </section>

      {/* Tabla de reparto */}
      <TablaReparto
        members={order.members}
        currentUserId={user?.id}
        currentUserRole={user?.role}
        totalMxn={order.offer?.total_mxn ?? 0}
        totalLiters={order.liters}
      />

      {/* Log de negociación del agente + Estado no_offer */}
      {order.negotiation_log.length > 0 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="mb-3 flex items-center gap-2">
            <Bot className="h-4 w-4 text-sky-600" />
            <h2 className="text-sm font-bold text-slate-900">Negociación del agente</h2>
          </div>
          <div className="space-y-2">
            {order.negotiation_log.map((entry) => (
              <div
                key={entry.id}
                className={`rounded-xl border px-3.5 py-2.5 text-xs ${
                  entry.status === 'accepted'
                    ? 'border-emerald-200 bg-emerald-50/70 text-emerald-950'
                    : entry.status === 'rejected'
                      ? 'border-rose-200 bg-rose-50/60 text-rose-900'
                      : 'border-slate-100 bg-slate-50 text-slate-800'
                }`}
              >
                <p className="font-medium">{entry.message}</p>
                {entry.timestamp && (
                  <span className="mt-1 block text-[10px] opacity-60">{entry.timestamp}</span>
                )}
              </div>
            ))}
          </div>

          {order.status === 'no_offer' && (
            <div className="mt-3 space-y-3 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-900">
              <div className="flex items-start gap-2 font-bold">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <span>Nadie aceptó tus condiciones, no se cobró nada.</span>
              </div>
              {isOrganizer && (
                <div className="flex flex-wrap items-center gap-2">
                  <label className="font-semibold text-rose-900">Ajustar tope (MXN):</label>
                  <input
                    type="number"
                    step={50}
                    value={budgetRetry ?? 1000}
                    onChange={(e) => setBudgetRetry(Number(e.target.value) || 0)}
                    className="w-28 rounded-lg border border-rose-300 bg-white px-2.5 py-1.5 font-bold text-slate-900"
                  />
                  <button
                    type="button"
                    disabled={negotiating}
                    onClick={() => void handleRetryWithBudget()}
                    className="rounded-lg bg-rose-600 px-3.5 py-1.5 font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                  >
                    Reintentar búsqueda
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* OfertaCard + Aceptar mi parte + Pagar mi parte + Barra de fondeo */}
      {order.offer && (
        <section className="space-y-4">
          <OfertaCard
            offer={order.offer}
            myShareMxn={myMember?.amount_mxn ?? null}
            myLiters={myMember?.liters ?? null}
          />

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900">Aceptación y fondeo del grupo</h2>
              <span className="text-xs font-bold text-slate-700">
                ${order.funding.confirmed.toLocaleString('es-MX')} / $
                {order.funding.total.toLocaleString('es-MX')} MXN ({fundingPercent}%)
              </span>
            </div>

            <div className="mt-2 h-3 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  fundingPercent >= 100 ? 'bg-emerald-500' : 'bg-sky-600'
                }`}
                style={{ width: `${fundingPercent}%` }}
              />
            </div>
            <p className="mt-1.5 text-xs text-slate-500">
              {fundingPercent >= 100
                ? 'Fondeado al 100%: el proveedor ya puede salir a entregar.'
                : 'La pipa sale cuando el grupo complete el fondeo.'}
            </p>

            {myMember && (
              <div className="mt-4 space-y-3 border-t border-slate-100 pt-4">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={
                      accepting ||
                      (myMember.accepted && myMember.accepted_version === order.offer.version)
                    }
                    onClick={() => void handleAcceptMyShare()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    {myMember.accepted && myMember.accepted_version === order.offer.version
                      ? `Aceptaste versión v${order.offer.version}`
                      : 'Aceptar mi parte'}
                  </button>

                  <button
                    type="button"
                    disabled={!canPayNow || payingPhase !== 'idle'}
                    onClick={() => void handlePayMyShare()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <CreditCard className="h-4 w-4" />
                    {effectivePayStatus === 'confirmed'
                      ? `Confirmado ($${myMember.amount_mxn.toLocaleString('es-MX')})`
                      : effectivePayStatus === 'requested'
                        ? 'Solicitado...'
                        : `Pagar mi parte ($${myMember.amount_mxn.toLocaleString('es-MX')})`}
                  </button>

                  <span
                    title="Red EVM WalletConnect lista para conectar testnet"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] font-semibold text-slate-600"
                  >
                    <Wallet className="h-3.5 w-3.5 text-sky-600" />
                    Tangem EVM {shortWallet ? `→ ${shortWallet}` : ''}
                  </span>
                </div>

                {myMember.tx_hash && (
                  <p className="font-mono text-[11px] text-emerald-700">
                    Comprobante idempotente: {myMember.tx_hash}
                  </p>
                )}

                {!order.offer.provider_accepted && (
                  <p className="text-xs font-medium text-amber-700">
                    Falta que el proveedor acepte en /proveedor para habilitar el pago.
                  </p>
                )}
                {order.offer.provider_accepted && !allMembersAccepted && (
                  <p className="text-xs font-medium text-amber-700">
                    Todos los hogares deben aceptar la versión v{order.offer.version} antes de
                    pagar.
                  </p>
                )}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Paso 4: Confirmar entrega o reportar problema para mi hogar */}
      {myMember &&
        (order.status === 'funded' ||
          order.status === 'delivering' ||
          order.status === 'completed' ||
          order.status === 'disputed') && (
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Entrega en mi hogar · {myMember.name}
                </h2>
                <p className="text-xs text-slate-500">
                  Acordados: {myMember.liters.toLocaleString('es-MX')} L
                  {myMember.driver_delivered_liters !== null &&
                    ` · Repartidor registró: ${myMember.driver_delivered_liters.toLocaleString('es-MX')} L`}
                </p>
              </div>
              {myMember.buyer_confirmed === true && (
                <StatusBadge tone="emerald">Recibí bien</StatusBadge>
              )}
              {myMember.buyer_confirmed === false && (
                <StatusBadge tone="rose">Problema reportado</StatusBadge>
              )}
            </div>

            {myMember.driver_photo_url && (
              <div className="mt-3">
                <p className="text-[11px] font-semibold text-slate-500">
                  Evidencia subida por repartidor:
                </p>
                <img
                  src={myMember.driver_photo_url}
                  alt="Evidencia de entrega"
                  className="mt-1.5 max-h-48 rounded-xl border border-slate-200 object-cover"
                />
              </div>
            )}

            {myMember.buyer_confirmed === null && (
              <div className="mt-4 space-y-3">
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={confirmingDelivery}
                    onClick={() => void handleConfirmDelivery(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Recibí bien ({myMember.liters.toLocaleString('es-MX')} L)
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowIssueForm((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-white px-4 py-2.5 text-xs font-bold text-rose-700 hover:bg-rose-50"
                  >
                    <AlertTriangle className="h-4 w-4" />
                    Reportar problema
                  </button>
                </div>

                {showIssueForm && (
                  <div className="space-y-2.5 rounded-xl border border-rose-200 bg-rose-50/60 p-3.5 text-xs">
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <div>
                        <label className="block font-semibold text-slate-700">
                          Litros realmente recibidos
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={myMember.liters}
                          value={receivedLiters}
                          onChange={(e) => setReceivedLitersInput(Number(e.target.value) || 0)}
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-bold"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700">
                          Nota del problema
                        </label>
                        <input
                          type="text"
                          value={issueNote}
                          onChange={(e) => setIssueNote(e.target.value)}
                          placeholder="Ej. Faltaron 500 L en mi cisterna..."
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
                        />
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={confirmingDelivery}
                      onClick={() => void handleConfirmDelivery(false)}
                      className="rounded-lg bg-rose-600 px-4 py-2 font-bold text-white hover:bg-rose-700"
                    >
                      Enviar reporte de problema
                    </button>
                  </div>
                )}
              </div>
            )}

            {myMember.buyer_issue_note && (
              <p className="mt-3 rounded-xl bg-rose-50 p-3 text-xs text-rose-900">
                <strong>Tu reporte:</strong>{' '}
                {myMember.buyer_received_liters?.toLocaleString('es-MX')} L recibidos — “
                {myMember.buyer_issue_note}”
              </p>
            )}
          </section>
        )}

      {/* Paso 4: Liquidación de mi parte */}
      {settlement && (
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Receipt className="h-4 w-4 text-sky-600" />
              <h2 className="text-sm font-bold text-slate-900">
                Liquidación de mi parte ({settlement.member_name})
              </h2>
            </div>
            <div className="flex items-center gap-2">
              <StatusBadge tone="sky">{settlement.status_label}</StatusBadge>
              <button
                type="button"
                onClick={handleDownloadReceipt}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" />
                Expediente
              </button>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-[11px] text-slate-500">Pagado</p>
              <p className="mt-0.5 text-lg font-extrabold text-slate-900">
                ${settlement.paid.toLocaleString('es-MX')}
              </p>
            </div>
            <div className="rounded-xl bg-emerald-50 p-3">
              <p className="text-[11px] text-emerald-700">Liberado</p>
              <p className="mt-0.5 text-lg font-extrabold text-emerald-900">
                ${settlement.released.toLocaleString('es-MX')}
              </p>
            </div>
            <div className="rounded-xl bg-amber-50 p-3">
              <p className="text-[11px] text-amber-800">Retenido</p>
              <p className="mt-0.5 text-lg font-extrabold text-amber-950">
                ${settlement.held.toLocaleString('es-MX')}
              </p>
            </div>
            <div className="rounded-xl bg-indigo-50 p-3">
              <p className="text-[11px] text-indigo-700">Devuelto</p>
              <p className="mt-0.5 text-lg font-extrabold text-indigo-950">
                ${settlement.refunded.toLocaleString('es-MX')}
              </p>
            </div>
          </div>
        </section>
      )}
    </div>
  )
}
