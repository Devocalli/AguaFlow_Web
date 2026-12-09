import { Bot, CheckCircle2, Send, Sparkles } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { setLastOrderId, useApi } from '../api'
import type { Order } from '../types'

export function NewOrderPage() {
  const { request } = useApi()
  const navigate = useNavigate()

  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [draftOrder, setDraftOrder] = useState<Order | null>(null)
  const [liters, setLiters] = useState(5000)
  const [myLiters, setMyLiters] = useState(2500)
  const [zone, setZone] = useState('')
  const [schedule, setSchedule] = useState('')
  const [maxBudget, setMaxBudget] = useState(1000)

  async function handleSendPrompt(promptText: string) {
    const clean = promptText.trim()
    if (!clean) return
    setSending(true)
    setError(null)
    try {
      const created = await request<Order>('/api/orders', {
        method: 'POST',
        body: { text: clean },
      })
      setDraftOrder(created)
      setLiters(created.liters)
      setMyLiters(created.members[0]?.liters ?? Math.round(created.liters / 2))
      setZone(created.zone)
      setSchedule(created.schedule)
      setMaxBudget(created.max_budget)
      setLastOrderId(created.id)
      setText('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo interpretar tu solicitud.')
    } finally {
      setSending(false)
    }
  }

  async function handleConfirm(e: React.FormEvent) {
    e.preventDefault()
    if (!draftOrder) return
    setConfirming(true)
    setError(null)
    try {
      const updated = await request<Order>(`/api/orders/${draftOrder.id}`, {
        method: 'PATCH',
        body: {
          liters,
          my_liters: myLiters,
          zone,
          schedule,
          max_budget: maxBudget,
        },
      })
      const targetId = updated?.id ?? draftOrder.id
      setLastOrderId(targetId)
      navigate(`/pedido/${targetId}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al confirmar la ficha.')
    } finally {
      setConfirming(false)
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <h1 className="text-xl font-extrabold text-slate-900">
          Pedir agua con el agente (S01, S08)
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Escríbele lo que necesitas. El agente interpreta litros, zona, horario y tope máximo para
          que lo confirmes o corrijas antes de buscar proveedores.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800">
          {error}
        </div>
      )}

      {/* Caja de chat */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
        <div className="mb-3 flex items-center gap-1.5 text-xs font-semibold text-slate-500">
          <Sparkles className="h-3.5 w-3.5 text-sky-600" />
          Ejemplos rápidos para demo:
        </div>
        <div className="mb-4 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={sending}
            onClick={() =>
              void handleSendPrompt(
                'Necesitamos 5,000 litros para hoy en dos casas contiguas en Col. Del Valle, máximo $1,000 entre ambas.',
              )
            }
            className="rounded-xl bg-sky-50 px-3 py-1.5 text-xs font-bold text-sky-700 ring-1 ring-sky-200 transition hover:bg-sky-100"
          >
            Lupita + Ariana (5,000 L · máx $1,000)
          </button>
          <button
            type="button"
            disabled={sending}
            onClick={() =>
              void handleSendPrompt(
                'Necesito 5,000 litros para hoy en Col. Del Valle con presupuesto máximo de $450.',
              )
            }
            className="rounded-xl bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-800 ring-1 ring-amber-200 transition hover:bg-amber-100"
          >
            Probar sin oferta ($450)
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault()
            void handleSendPrompt(text)
          }}
          className="flex gap-2"
        >
          <input
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Ej. Necesito 5,000 litros para hoy en Col. Del Valle, máximo $1,000..."
            className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm outline-none focus:border-sky-500 focus:bg-white"
          />
          <button
            type="submit"
            disabled={sending || !text.trim()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-sky-700 disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
            {sending ? 'Leyendo...' : 'Enviar'}
          </button>
        </form>
      </section>

      {/* Conversación + Ficha editable */}
      {draftOrder && (
        <section className="space-y-3">
          <div className="flex justify-end">
            <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-sky-600 px-4 py-2.5 text-sm text-white shadow-2xs">
              {draftOrder.raw_text}
            </div>
          </div>

          <div className="rounded-2xl border border-sky-200 bg-white p-5 shadow-2xs">
            <div className="flex items-start gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-100 text-sky-700">
                <Bot className="h-5 w-5" />
              </div>
              <div className="flex-1">
                <p className="text-sm font-bold text-slate-900">
                  Ficha interpretada por el agente
                </p>
                <p className="mt-0.5 text-xs text-slate-500">
                  Revisa y corrige cualquier dato antes de continuar; el agente no asumirá
                  capacidad ni excederá tu presupuesto máximo (S08).
                </p>
              </div>
            </div>

            <form onSubmit={(e) => void handleConfirm(e)} className="mt-4 space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Litros totales del pedido
                  </label>
                  <input
                    type="number"
                    min={500}
                    step={500}
                    value={liters}
                    onChange={(e) => setLiters(Number(e.target.value) || 0)}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Litros para mi casa
                  </label>
                  <input
                    type="number"
                    min={500}
                    step={250}
                    value={myLiters}
                    onChange={(e) => setMyLiters(Number(e.target.value) || 0)}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold text-sky-700"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Presupuesto máximo total (MXN)
                  </label>
                  <input
                    type="number"
                    min={100}
                    step={50}
                    value={maxBudget}
                    onChange={(e) => setMaxBudget(Number(e.target.value) || 0)}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold text-emerald-700"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">Horario</label>
                  <input
                    type="text"
                    value={schedule}
                    onChange={(e) => setSchedule(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700">
                    Zona / Colonia
                  </label>
                  <input
                    type="text"
                    value={zone}
                    onChange={(e) => setZone(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={confirming}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-sky-600 py-3 text-sm font-bold text-white shadow-2xs hover:bg-sky-700 disabled:opacity-50"
              >
                <CheckCircle2 className="h-4 w-4" />
                {confirming ? 'Confirmando...' : 'Confirmar ficha e ir al grupo'}
              </button>
            </form>
          </div>
        </section>
      )}
    </div>
  )
}
