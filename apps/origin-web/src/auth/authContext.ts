// The auth context without the sign-in SDK. Pages that only read the session (/proving-ground)
// import this module; the provider that talks to InsForge (AuthProvider.tsx) is loaded only
// when a session hint exists, so a signed-out visitor never downloads the SDK.
import { createContext, useContext } from 'react'

export interface AuthUser {
  id: string
  email: string
  name?: string
}

export interface AuthState {
  enabled: boolean
  ready: boolean
  user: AuthUser | null
  /** Set when an account authenticated and the server's role answer refused it — the email they used. */
  deniedEmail: string | null
  /** The session is live but the role lookup failed, so the account is neither admitted nor refused. */
  roleUnavailable: boolean
  /** Ask the server again (after roleUnavailable). */
  retry: () => Promise<void>
  signUp: (email: string, password: string, name: string) => Promise<{ needsVerify: boolean; error?: string }>
  verifyEmail: (email: string, otp: string) => Promise<{ error?: string }>
  resendVerification: (email: string) => Promise<{ error?: string }>
  signIn: (email: string, password: string) => Promise<{ error?: string; needsVerify?: boolean }>
  signInWithGoogle: (opts?: { redirectTo?: string }) => Promise<{ error?: string }>
  signOut: () => Promise<void>
}

const notConfigured = async () => ({ error: 'Auth is not configured.' })

/** What a page without the provider sees: nobody signed in, nothing to wait for. */
export const SIGNED_OUT: AuthState = {
  enabled: false, ready: true, user: null, deniedEmail: null, roleUnavailable: false,
  retry: async () => {},
  signUp: async () => ({ needsVerify: false, error: 'Auth is not configured.' }),
  verifyEmail: notConfigured, resendVerification: notConfigured, signIn: notConfigured, signInWithGoogle: notConfigured,
  signOut: async () => {},
}

export const AuthContext = createContext<AuthState | null>(null)

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within <AuthProvider>')
  return ctx
}

// Our own record that a session was established (written by AuthProvider).
export const SESSION_HINT = 'origin.auth.session'

// Captured when this module is first evaluated. insforge.ts re-exports it, so it is read
// before createClient() strips `insforge_code` from the URL. Only that param counts: the SDK
// consumes exactly one name, so `?code=SPRING` must not look like an OAuth return.
export const OAUTH_RETURN =
  typeof window !== 'undefined' && /[?&]insforge_code=/.test(window.location.search)

/**
 * Is a session worth restoring on this load? Our own marker, or the SDK's first-party CSRF
 * cookie (cleared storage, a session opened in another tab), or an OAuth return. The refresh
 * token is an httpOnly cookie no script can see, so these are hints; the server decides.
 */
export function hasSessionHint(): boolean {
  if (typeof window === 'undefined') return false
  if (OAUTH_RETURN) return true
  try {
    if (window.localStorage.getItem(SESSION_HINT) === '1') return true
  } catch { /* storage blocked — fall through to the cookie */ }
  return typeof document !== 'undefined' && document.cookie.split(';').some((c) => c.trim().startsWith('insforge_csrf_token='))
}
