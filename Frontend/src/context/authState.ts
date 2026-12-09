import { createContext, useContext } from 'react'
import type { UserProfile, UserRole } from '../types'

export const CLERK_PUBLISHABLE_KEY =
  (import.meta.env.VITE_CLERK_PUBLISHABLE_KEY as string | undefined)?.trim() || ''

export const IS_CLERK_ENABLED = CLERK_PUBLISHABLE_KEY.length > 0

// Igual que USE_MOCKS de api.ts (se repite para no crear un import circular).
const USING_MOCKS =
  ((import.meta.env.VITE_USE_MOCKS as string | undefined) ?? 'true').toLowerCase() !== 'false' ||
  ((import.meta.env.VITE_API_URL as string | undefined) ?? '').trim().length === 0

export const DEMO_USERS: Record<UserRole, UserProfile> = {
  solicitante: {
    id: 'user-lupita',
    name: 'Lupita Morales',
    email: 'lupita@aguaflow.demo',
    role: 'solicitante',
  },
  vecino: {
    id: 'user-ariana',
    name: 'Ariana Gómez',
    email: 'ariana@aguaflow.demo',
    role: 'vecino',
  },
  proveedor: {
    id: 'user-proveedor',
    name: 'Pipas Don Beto',
    email: 'carlos@pipasdelvalle.demo',
    role: 'proveedor',
  },
}

export interface AuthContextValue {
  isLoaded: boolean
  isSignedIn: boolean
  isClerkEnabled: boolean
  user: UserProfile | null
  hasCompletedOnboarding: boolean
  getToken: () => Promise<string | null>
  selectRole: (role: UserRole) => Promise<void>
  signInDemo: (role?: UserRole) => void
  signOut: () => Promise<void>
}

export const AuthContext = createContext<AuthContextValue | null>(null)

export function useAppAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    throw new Error('useAppAuth debe usarse dentro de AppAuthProvider')
  }
  return ctx
}

export function getHomePathForRole(role: UserRole): string {
  switch (role) {
    case 'solicitante':
      return '/pedido/nuevo'
    case 'vecino':
      return USING_MOCKS ? '/pedido/ord-demo-1' : '/mis-pedidos'
    case 'proveedor':
      return '/proveedor'
  }
}
