// Addressable account workspace. This presentation gate never replaces database
// authorization: each admin RPC still derives the caller's role server-side.
import { lazy, Suspense, useState } from 'react'
import { useAuth } from './AuthProvider'

// The workspace chunk names the admin RPCs and tables, so it is fetched only once the provider
// has admitted the user, which needs the server's role answer to be super_admin. A chunk that
// cannot load (offline, or an old tab after a deploy) says so instead of blanking the page.
// The try wraps the whole import: in a build, Vite preloads the chunk's stylesheet around the
// import() call, so a failed stylesheet throws outside a .then() attached to import() itself.
const AccountSettings = lazy(async () => {
  try {
    return { default: (await import('./AccountSettings')).AccountSettings }
  } catch {
    return { default: () => <SignInCard checking={false} loadFailed /> }
  }
})

export function AdminPortal() {
  const auth = useAuth()

  if (auth.ready && auth.user) return <Suspense fallback={<SignInCard checking />}><AccountSettings /></Suspense>
  return <SignInCard checking={!auth.ready} />
}

function SignInCard({ checking, loadFailed = false }: { checking: boolean; loadFailed?: boolean }) {
  const auth = useAuth()
  // Retry leaves the card as it is: the button keeps focus and only the reserved status line changes.
  const [retry, setRetry] = useState<'idle' | 'busy' | 'failed'>('idle')
  async function onRetry() {
    if (retry === 'busy') return
    setRetry('busy')
    await auth.retry()
    // Reached with the card still shown only when the role is still unconfirmed.
    setRetry('failed')
  }

  return (
    <div className="ap-shell">
      <main className="ap-form-col">
        <a className="ap-brand" href="/" aria-label="Origin home">
          <img className="ap-logo" src="/brand/origin-mark-2026-09-28.svg" width="48" height="48" alt="" />
          <span>origin</span>
        </a>
        <div className="ap-form-wrap">
          <div className="ap-form-card">
            <p className="ap-kicker">Origin Console</p>
            <h1 className="ap-title">Admin portal</h1>
            {checking ? (
              <div className="ap-session" role="status">
                <span className="ap-session-dot" aria-hidden="true" />Checking your sign-in and role…
              </div>
            ) : (
              <>
                <p className="ap-sub">A workspace for permissions, review requests, and the evidence behind each decision.</p>
                {loadFailed ? (
                  <div className="ap-denied" role="alert">The console could not be loaded; reload the page.</div>
                ) : auth.roleUnavailable ? (
                  <div className="ap-denied" role="alert">
                    <strong>Couldn’t confirm your role.</strong>
                    You are signed in, but the role check did not answer. <button type="button" className="ap-link" aria-disabled={retry === 'busy'} onClick={() => void onRetry()}>Retry</button>
                    <span className="ap-retry-status" role="status">{retry === 'busy' ? 'Checking…' : retry === 'failed' ? 'Still no answer.' : ''}</span>
                  </div>
                ) : auth.deniedEmail ? (
                  <div className="ap-denied" role="alert">
                    <strong>This account doesn’t have access.</strong>
                    You signed in as <b>{auth.deniedEmail}</b>, which isn’t an approved account. Use the Origin owner account to continue.
                  </div>
                ) : (
                  <div className="ap-owner-note" role="note">Owner console: review requests and audit log.</div>
                )}
                {/* Both notices are for a signed-in visitor, whom /auth forwards straight back here. */}
                {!loadFailed && !auth.roleUnavailable && (
                  <a className="ap-submit" href="/auth?next=/admin">{auth.deniedEmail ? 'Use a different account' : 'Sign in'}</a>
                )}
                <a className="ap-back" href="/">Return to Origin</a>
              </>
            )}
          </div>
        </div>
        <p className="ap-legal">Restricted prototype · Account access is restricted.</p>
      </main>
      <aside className="ap-art" aria-label="Illustration">
        <img className="ap-art-photo" src="/brand/review-2026-09-28.webp" width="1280" height="720" alt="" fetchPriority="high" />
        <p className="ap-art-caption">AI-generated illustration · fictional people and setting</p>
        <div className="ap-art-inner" aria-hidden="true">
          <p className="ap-art-label">Capability is not permission.</p>
          <p className="ap-art-line">Authority with accountability.</p>
          <p className="ap-art-sub">A clear view of who can act, what needs approval, and what the evidence says.</p>
          <span className="ap-art-rule" />
        </div>
      </aside>
    </div>
  )
}
