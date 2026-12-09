import { SignIn, SignUp } from '@clerk/clerk-react'
import { ArrowRight, Droplets, ShieldCheck, Truck, UserCheck, Users } from 'lucide-react'
import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import {
  consumePendingRedirect,
  getHomePathForRole,
  useAppAuth,
} from '../context/authState'
import type { UserRole } from '../types'

export function LoginPage() {
  const { isLoaded, isSignedIn, isClerkEnabled, user, signInDemo } = useAppAuth()
  const [tab, setTab] = useState<'signin' | 'signup'>('signin')
  const navigate = useNavigate()

  if (isLoaded && isSignedIn) {
    if (user) {
      const target = consumePendingRedirect() ?? getHomePathForRole(user.role)
      return <Navigate to={target} replace />
    }
    return <Navigate to="/onboarding" replace />
  }

  function handleDemo(role?: UserRole) {
    signInDemo(role)
    if (role) {
      const target = consumePendingRedirect() ?? getHomePathForRole(role)
      navigate(target)
    } else {
      navigate('/onboarding')
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-950 via-sky-950 to-slate-900 px-4 py-10 text-white">
      <div className="grid w-full max-w-4xl grid-cols-1 items-center gap-8 md:grid-cols-2">
        <div className="space-y-5">
          <div className="inline-flex items-center gap-2 rounded-full bg-sky-500/20 px-3.5 py-1.5 text-xs font-semibold text-sky-200 ring-1 ring-sky-400/30">
            <Droplets className="h-4 w-4 text-sky-300" />
            AguaFlow · Demo Final Hackathon
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">
            Vecinos que cooperan, un agente que negocia.
          </h1>
          <p className="text-sm leading-relaxed text-slate-300">
            Organiza una pipa compartida sin perseguir cotizaciones ni juntar efectivo. El agente
            negocia litros, horario y tope máximo; cada hogar acepta y fondea únicamente su parte.
          </p>

          <div className="rounded-2xl border border-white/10 bg-white/5 p-4 text-xs text-slate-200">
            <div className="flex items-center gap-2 font-bold text-emerald-300">
              <ShieldCheck className="h-4 w-4" />
              Flujo completo verificable
            </div>
            <p className="mt-1 text-slate-300">
              Lupita crea el pedido → Ariana se une por link → Agente negocia → Misma versión
              aceptada → Fondeo idempotente → Entrega con foto y liquidación por hogar.
            </p>
          </div>
        </div>

        <div className="rounded-3xl bg-white p-6 text-slate-900 shadow-2xl">
          {isClerkEnabled ? (
            <div className="space-y-4">
              <div className="flex rounded-xl bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => setTab('signin')}
                  className={`flex-1 rounded-lg py-2 text-xs font-bold transition ${
                    tab === 'signin' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                  }`}
                >
                  Iniciar sesión
                </button>
                <button
                  type="button"
                  onClick={() => setTab('signup')}
                  className={`flex-1 rounded-lg py-2 text-xs font-bold transition ${
                    tab === 'signup' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                  }`}
                >
                  Crear cuenta
                </button>
              </div>
              <div className="flex justify-center">
                {tab === 'signin' ? (
                  <SignIn
                    routing="hash"
                    forceRedirectUrl="/onboarding"
                    signUpForceRedirectUrl="/onboarding"
                  />
                ) : (
                  <SignUp
                    routing="hash"
                    forceRedirectUrl="/onboarding"
                    signInForceRedirectUrl="/onboarding"
                  />
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div>
                <span className="inline-block rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                  Modo Demo (Clerk listo al agregar VITE_CLERK_PUBLISHABLE_KEY)
                </span>
                <h2 className="mt-2 text-lg font-extrabold">Entrar con una persona</h2>
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => handleDemo('solicitante')}
                  className="flex w-full items-center justify-between rounded-xl border border-slate-200 p-3.5 text-left transition hover:border-sky-400 hover:bg-sky-50"
                >
                  <div className="flex items-center gap-3">
                    <UserCheck className="h-5 w-5 text-sky-600" />
                    <div>
                      <p className="text-sm font-bold">Lupita · Solicitante</p>
                      <p className="text-xs text-slate-500">Crea pedido, invita y busca pipa</p>
                    </div>
                  </div>
                  <ArrowRight className="h-4 w-4 text-slate-400" />
                </button>

                <button
                  type="button"
                  onClick={() => handleDemo('vecino')}
                  className="flex w-full items-center justify-between rounded-xl border border-slate-200 p-3.5 text-left transition hover:border-teal-400 hover:bg-teal-50"
                >
                  <div className="flex items-center gap-3">
                    <Users className="h-5 w-5 text-teal-600" />
                    <div>
                      <p className="text-sm font-bold">Ariana · Vecina</p>
                      <p className="text-xs text-slate-500">Se une por link, acepta y paga su parte</p>
                    </div>
                  </div>
                  <ArrowRight className="h-4 w-4 text-slate-400" />
                </button>

                <button
                  type="button"
                  onClick={() => handleDemo('proveedor')}
                  className="flex w-full items-center justify-between rounded-xl border border-slate-200 p-3.5 text-left transition hover:border-indigo-400 hover:bg-indigo-50"
                >
                  <div className="flex items-center gap-3">
                    <Truck className="h-5 w-5 text-indigo-600" />
                    <div>
                      <p className="text-sm font-bold">Don Carlos · Proveedor</p>
                      <p className="text-xs text-slate-500">Acepta pedidos y registra entrega con foto</p>
                    </div>
                  </div>
                  <ArrowRight className="h-4 w-4 text-slate-400" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => handleDemo(undefined)}
                className="w-full rounded-xl bg-slate-900 py-2.5 text-xs font-bold text-white hover:bg-slate-800"
              >
                Elegir rol en Onboarding
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
