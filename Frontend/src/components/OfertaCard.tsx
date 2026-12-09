import { CheckCircle2, Clock, Truck } from 'lucide-react'
import type { Offer } from '../types'
import { StatusBadge } from './StatusBadge'

interface OfertaCardProps {
  offer: Offer
  myShareMxn: number | null
  myLiters: number | null
}

export function OfertaCard({ offer, myShareMxn, myLiters }: OfertaCardProps) {
  return (
    <div className="rounded-2xl border border-sky-200 bg-white p-4 shadow-2xs">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-100 text-sky-700">
            <Truck className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-extrabold text-slate-900">
                {offer.provider.name}
              </h2>
              <StatusBadge tone="sky">v{offer.version}</StatusBadge>
            </div>
            <p className="text-xs text-slate-500">
              Dueño: {offer.provider.owner_name} · {offer.schedule}
            </p>
          </div>
        </div>

        <StatusBadge tone={offer.provider_accepted ? 'emerald' : 'amber'}>
          {offer.provider_accepted ? (
            <>
              <CheckCircle2 className="h-3.5 w-3.5" /> Proveedor aceptó v{offer.version}
            </>
          ) : (
            <>
              <Clock className="h-3.5 w-3.5" /> Esperando firma del proveedor
            </>
          )}
        </StatusBadge>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="rounded-xl bg-slate-50 p-3">
          <p className="text-[11px] font-medium text-slate-500">Total del pedido</p>
          <p className="mt-0.5 text-lg font-extrabold text-slate-900">
            ${offer.total_mxn.toLocaleString('es-MX')} MXN
          </p>
          <p className="text-[11px] text-slate-500">
            {offer.liters_total.toLocaleString('es-MX')} L totales
          </p>
        </div>

        <div className="rounded-xl bg-sky-50 p-3">
          <p className="text-[11px] font-semibold text-sky-700">Tu parte</p>
          <p className="mt-0.5 text-lg font-extrabold text-sky-950">
            {myShareMxn !== null ? `$${myShareMxn.toLocaleString('es-MX')} MXN` : '—'}
          </p>
          <p className="text-[11px] text-sky-700">
            {myLiters !== null ? `${myLiters.toLocaleString('es-MX')} L` : 'No inscrito'}
          </p>
        </div>

        <div className="col-span-2 rounded-xl bg-slate-50 p-3 sm:col-span-1">
          <p className="text-[11px] font-medium text-slate-500">Desglose</p>
          <p className="mt-0.5 text-xs font-semibold text-slate-800">
            Agua: ${offer.water_mxn.toLocaleString('es-MX')}
          </p>
          <p className="text-xs text-slate-600">
            Traslado/paradas: ${offer.delivery_fee_mxn.toLocaleString('es-MX')}
          </p>
        </div>
      </div>
    </div>
  )
}
