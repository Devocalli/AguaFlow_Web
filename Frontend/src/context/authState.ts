import { createContext, useContext } from 'react'
import type { UserProfile, UserRole } from '../types'

export const CLERK_PUBLISHABLE_KEY =
  (import.meta.env.VITE_CLERK_PUBLISHABLE_KEY as string | undefined)?.trim() || ''

export const IS_CLERK_ENABLED = CLERK_PUBLISHABLE_KEY.length > 0

const PENDING_REDIRECT_KEY = 'aguaflow_pending_redirect_v2'

export function savePendingRedirect(path: string): void {
  if (!path || path === '/login' || path === '/onboarding' || path === '/') return
  try {
    sessionStorage.setItem(PENDING_REDIRECT_KEY, path)
  } catch {
    // ignore storage errors
  }
}

export function consumePendingRedirect(): string | null {
  try {
    const target = sessionStorage.getItem(PENDING_REDIRECT_KEY)
    if (target) {
      sessionStorage.removeItem(PENDING_REDIRECT_KEY)
      return target
    }
  } catch {
    // ignore
  }
  return null
}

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
    name: 'Pipas del Valle (Don Carlos)',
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
      return '/unirse'
    case 'proveedor':
      return '/proveedor'
  }
}
