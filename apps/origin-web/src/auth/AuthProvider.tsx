// Auth provider for Origin accounts (InsForge). Provides the current user + the
// sign-up / verify / sign-in / Google-OAuth / sign-out actions. When auth is not
// configured (no env), `enabled` is false and the app runs anonymously.
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { insforge, AUTH_ENABLED } from '../insforge'
import { getMyRole, sessionVerdict } from '../roleStore'
import { AuthContext, OAUTH_RETURN, SESSION_HINT, hasSessionHint, type AuthState, type AuthUser } from './authContext'

// Access is restricted to the Origin owner while features are still being built. The server
// decides who that is: ensure_my_role() answers super_admin for the owner, and refresh() signs
// any account it answers otherwise for straight back out. That sign-out is presentation only.
// What protects data is in the database: every admin_* function re-derives the caller's role
// (require_staff / require_super_admin), EXECUTE is revoked from PUBLIC, and sign-up is closed.
export type { AuthUser } from './authContext'
// eslint-disable-next-line react-refresh/only-export-components
export { useAuth } from './authContext'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function normalizeUser(raw: any): AuthUser | null {
  const u = raw?.user ?? raw
  if (!u || !u.id) return null
  return { id: u.id, email: u.email ?? '', name: u.name ?? u.nickname ?? u.profile?.name }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function msg(error: any): string {
  return error?.message || error?.error || 'Something went wrong. Please try again.'
}

// OAuth MUST return to a page that actually mounts this provider, because the
// authorization code is exchanged by the retry loop below. /app does NOT mount any
// JS module (app.html has no `type="module"` script), so returning there left the
// code unexchanged and the visitor silently signed out with no error — the reported
// "Google sign-in does nothing". /auth mounts authMain.tsx, exchanges the code, and
// then forwards to `next` (AuthPage), so the destination UX is unchanged.
const REDIRECT = typeof window !== 'undefined' ? `${window.location.origin}/auth` : 'https://originphysicalai.com/auth'

// A rejected non-owner sign-in, carried across the /auth → /admin document navigation.
const DENIED_KEY = 'origin.auth.denied'

function readDenied(): string | null {
  if (typeof window === 'undefined') return null
  try { return sessionStorage.getItem(DENIED_KEY) } catch { return null }
}

function markSession(live: boolean): void {
  try {
    if (live) window.localStorage.setItem(SESSION_HINT, '1')
    else window.localStorage.removeItem(SESSION_HINT)
  } catch { /* storage blocked — the cookie signal still covers this load */ }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [deniedEmail, setDeniedEmail] = useState<string | null>(readDenied)
  // Ready immediately unless there's a session to restore — so signed-out visitors never
  // block on (or trigger) an auth call.
  const [ready, setReady] = useState(() => !AUTH_ENABLED || !hasSessionHint())

  const [roleUnavailable, setRoleUnavailable] = useState(false)

  // 'none' means "no session yet" — the only answer worth retrying. 'denied' is
  // authoritative: the server's role answer refused this account and we signed it straight
  // back out, so asking again can only produce the same refusal. 'unconfirmed' means the
  // session is live but the role lookup failed: not admitted, not signed out.
  const refresh = useCallback(async (): Promise<'live' | 'denied' | 'none' | 'unconfirmed'> => {
    if (!insforge) return 'none'
    try {
      const { data } = await insforge.auth.getCurrentUser()
      const u = normalizeUser(data)
      const verdict = u ? sessionVerdict(await getMyRole()) : 'none'
      setRoleUnavailable(verdict === 'unconfirmed')
      // Owner-only: an account the server does not answer super_admin for is rejected and
      // signed back out, so it never reaches the app as a live user.
      if (u && verdict === 'denied') {
        // Persist the denial: /auth redirects to a DIFFERENT document, so React state
        // cannot carry it across. Without this, a rejected visitor lands on /admin and
        // sees neutral "sign in" copy that gives no hint their account was refused —
        // and clicking it just repeats the rejection.
        try { sessionStorage.setItem(DENIED_KEY, u.email || 'unknown') } catch { /* ignore */ }
        setDeniedEmail(u.email)
        setUser(null)
        markSession(false)
        try { await insforge.auth.signOut() } catch { /* ignore */ }
        return 'denied'
      }
      // Unconfirmed is not admitted, and the hint stays: a failed lookup is not proof of anything.
      // The session itself is live, so the hint is set: the page /auth forwards to restores it.
      if (verdict === 'unconfirmed') {
        setUser(null)
        markSession(true)
        return 'unconfirmed'
      }
      if (u) {
        setDeniedEmail(null)
        try { sessionStorage.removeItem(DENIED_KEY) } catch { /* ignore */ }
      }
      setUser(u)
      markSession(Boolean(u))
      return u ? 'live' : 'none'
    } catch {
      setUser(null)
      // Deliberately NOT clearing the hint: a network blip or a transient 5xx is not
      // proof the session is gone, and clearing here would lock the operator out until
      // they signed in again. Only an authoritative answer — a denial or an explicit
      // sign-out — retracts the marker.
      return 'none'
    }
  }, [])

  // `ready` stays true: the caller's card shows the lookup in progress, so nothing unmounts.
  const retry = useCallback(async () => { await refresh() }, [refresh])

  // Initial session load. The SDK exchanges an OAuth `insforge_code` on init (async), so on
  // a Google round-trip the token may not be stored yet when we first ask — retry briefly.
  // Skipped entirely for signed-out visitors so the public site makes no auth calls.
  //
  // The retry stays, but only for 'none'. A REFUSED account used to fall into it as well,
  // and the cost landed on the visitor least equipped to interpret it: eight more doomed
  // round trips, and `ready` pinned false for the whole 3.2s, so the notice that finally
  // explains the refusal took ~3.7s to paint. Nothing could come of those retries — the
  // account was identified and signed back out on the very first answer.
  useEffect(() => {
    if (!insforge || !hasSessionHint()) return
    let alive = true
    ;(async () => {
      let outcome = await refresh()
      if (outcome === 'none' && OAUTH_RETURN) {
        for (let i = 0; i < 8 && alive && outcome === 'none'; i++) {
          await new Promise((r) => setTimeout(r, 400))
          outcome = await refresh()
        }
        // Tidy the URL after a successful OAuth login (drop any leftover query/echo) while
        // PRESERVING the page we landed on — OAuth may return to /passport, not just /app.
        if (outcome === 'live' && alive) window.history.replaceState({}, '', window.location.pathname)
      }
      if (alive) setReady(true)
    })()
    return () => { alive = false }
  }, [refresh])

  const signUp = useCallback<AuthState['signUp']>(async (email, password, name) => {
    if (!insforge) return { needsVerify: false, error: 'Auth is not configured.' }
    const { data, error } = await insforge.auth.signUp({ email, password, name, redirectTo: REDIRECT })
    if (error) return { needsVerify: false, error: msg(error) }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const d = data as any
    if (d?.requireEmailVerification) return { needsVerify: true }
    await refresh()
    return { needsVerify: false }
  }, [refresh])

  const verifyEmail = useCallback<AuthState['verifyEmail']>(async (email, otp) => {
    if (!insforge) return { error: 'Auth is not configured.' }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (insforge.auth as any).verifyEmail({ email, otp })
    if (error) return { error: msg(error) }
    await refresh()
    return {}
  }, [refresh])

  const resendVerification = useCallback<AuthState['resendVerification']>(async (email) => {
    if (!insforge) return { error: 'Auth is not configured.' }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (insforge.auth as any).resendVerificationEmail({ email, redirectTo: REDIRECT })
    return error ? { error: msg(error) } : {}
  }, [])

  const signIn = useCallback<AuthState['signIn']>(async (email, password) => {
    if (!insforge) return { error: 'Auth is not configured.' }
    const { error } = await insforge.auth.signInWithPassword({ email, password })
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    if (error) return (error as any).statusCode === 403 ? { needsVerify: true, error: 'Please verify your email first.' } : { error: msg(error) }
    await refresh()
    return {}
  }, [refresh])

  const signInWithGoogle = useCallback<AuthState['signInWithGoogle']>(async (opts) => {
    if (!insforge) return { error: 'Auth is not configured.' }
    try {
      await insforge.auth.signInWithOAuth('google', { redirectTo: opts?.redirectTo ?? REDIRECT, additionalParams: { prompt: 'select_account' } })
      return {}
    } catch (e) {
      return { error: msg(e) }
    }
  }, [])

  const signOut = useCallback<AuthState['signOut']>(async () => {
    if (insforge) { try { await insforge.auth.signOut() } catch { /* ignore */ } }
    setUser(null)
    setRoleUnavailable(false)
    // Authoritative: retract the hint so later loads don't chase a session that is gone.
    markSession(false)
    try { sessionStorage.removeItem(DENIED_KEY) } catch { /* ignore */ }
  }, [])

  const value = useMemo<AuthState>(
    () => ({ enabled: AUTH_ENABLED, ready, user, deniedEmail, roleUnavailable, retry, signUp, verifyEmail, resendVerification, signIn, signInWithGoogle, signOut }),
    [ready, user, deniedEmail, roleUnavailable, retry, signUp, verifyEmail, resendVerification, signIn, signInWithGoogle, signOut],
  )
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
