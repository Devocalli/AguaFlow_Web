import { Check } from 'lucide-react'
import type { Order } from '../types'

const STEPS = [
  '1. Grupo',
  '2. Oferta IA',
  '3. Aceptación',
  '4. Fondeo',
  '5. Entrega y Cierre',
] as const

function getActiveStepIndex(order: Order): number {
  if (order.status === 'completed' || order.status === 'disputed' || order.status === 'delivering') {
    return 4
  }
  if (order.status === 'funded') {
    return 4
  }
  if (order.status === 'funding') {
    return 3
  }
  if (order.offer) {
    const allBuyersAccepted =
      order.members.length > 0 &&
      order.members.every((m) => m.accepted && m.accepted_version === order.offer?.version)
    if (allBuyersAccepted && order.offer.provider_accepted) {
      return 3
    }
    return 2
  }
  if (order.status === 'negotiating' || order.status === 'no_offer') {
    return 1
  }
  return 0
}

export function OrderStepper({ order }: { order: Order }) {
  const activeIdx = getActiveStepIndex(order)

  return (
    <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-2xs">
      <div className="grid grid-cols-5 gap-1.5">
        {STEPS.map((label, idx) => {
          const isCompleted =
            idx < activeIdx || (idx === 4 && order.status === 'completed')
          const isCurrent = idx === activeIdx && !isCompleted

          return (
            <div key={label} className="flex flex-col items-center text-center">
              <div
                className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-extrabold transition ${
                  isCompleted
                    ? 'bg-emerald-600 text-white'
                    : isCurrent
                      ? 'bg-sky-600 text-white ring-4 ring-sky-100'
                      : 'bg-slate-100 text-slate-400'
                }`}
              >
                {isCompleted ? <Check className="h-3.5 w-3.5" /> : idx + 1}
              </div>
              <span
                className={`mt-1 text-[10px] font-semibold leading-tight sm:text-[11px] ${
                  isCompleted
                    ? 'text-emerald-700'
                    : isCurrent
                      ? 'text-sky-700'
                      : 'text-slate-400'
                }`}
              >
                {label}
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
}
