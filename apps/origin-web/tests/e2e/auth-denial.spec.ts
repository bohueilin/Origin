// What a REFUSED account sees.
//
// Origin is owner-only while it is being built: AuthProvider.refresh() signs any account the
// server's role answer (ensure_my_role) does not call super_admin straight back out. That half worked. The other half — telling the person what
// just happened — did not exist. A rejected visitor was handed the exact pixels an
// anonymous visitor gets, down to a "Sign in →" link whose only possible outcome is the
// same silent rejection, and a /auth page that opened in sign-up mode telling them to
// "use the owner Google account" above a Google button that sign-ups being paused had
// disabled. Nothing was broken in a way a test could see, because no test had ever
// looked at the denied state at all.
//
// These specs run against the denied state directly. The denial is carried in
// sessionStorage ('origin.auth.denied') precisely so it survives the /auth → /admin
// document navigation, which also makes it seedable here — no Google round trip needed.

import { test, expect } from '@playwright/test'

const DENIED = 'not-the-owner@example.com'
// Since Release 8, M17.4 the role answer decides, not the address, so the owner fixture uses a
// neutral one.
const OWNER = 'owner@example.com'

// Keep auth tests local. Later stubSession routes take precedence over this guard.
const keepLocal = (page: import('@playwright/test').Page) => page.route('**/*', async (route) => {
  const url = new URL(route.request().url())
  if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
    || url.pathname === '/api' || url.pathname.startsWith('/api/')) {
    return route.abort('blockedbyclient')
  }
  await route.continue()
})

test.beforeEach(async ({ page }) => { await keepLocal(page) })

/** Seed the provider's record of a refused sign-in, as a real denial would leave it. */
async function seedDenial(page: import('@playwright/test').Page, email = DENIED) {
  await page.addInitScript((e) => { window.sessionStorage.setItem('origin.auth.denied', e) }, email)
}

/**
 * Answer the InsForge session-refresh call with `user`, and count every auth call.
 * The browser SDK keeps no token in storage, so a restore always goes through
 * POST /api/auth/refresh. The role lookup answers as the server would: super_admin for the
 * owner, 'user' for anyone else.
 */
async function stubSession(
  page: import('@playwright/test').Page,
  user: { id: string; email: string } | null,
  opts: { delayMs?: number } = {},
): Promise<string[]> {
  const calls: string[] = []
  await page.route('**/api/database/rpc/ensure_my_role', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(user?.email === OWNER ? 'super_admin' : 'user') }))
  await page.route('**/api/auth/**', async (route) => {
    const url = route.request().url()
    calls.push(url)
    if (opts.delayMs) await new Promise((r) => setTimeout(r, opts.delayMs))
    if (user && /\/api\/auth\/refresh/.test(url)) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ accessToken: 'stub-access-token', user }),
      })
    }
    await route.fulfill({ status: 401, contentType: 'application/json', body: '{"error":"unauthorized"}' })
  })
  return calls
}

// ---------------------------------------------------------------------------
// /passport — the read-only banner
// ---------------------------------------------------------------------------

test('the passport banner names the account that was refused', async ({ page }) => {
  await seedDenial(page)
  await page.goto('/passport')
  const banner = page.locator('.pp-readonly')
  await expect(banner).toBeVisible()
  // The whole point: the visitor learns WHICH account was turned away. Without this
  // the denied state and the anonymous state are pixel-identical.
  await expect(banner).toContainText(DENIED)
})

test('the passport banner stops offering the sign-in that just failed', async ({ page }) => {
  await seedDenial(page)
  await page.goto('/passport')
  const link = page.locator('.pp-readonly .pp-readonly-link')
  await expect(link).toBeVisible()
  // "Sign in →" after a refusal is a loop: it returns the visitor to the flow that
  // has already rejected them. The only move that can succeed is a different account.
  await expect(link).not.toHaveText(/^\s*sign in/i)
  await expect(link).toHaveText(/different account/i)
})

test('an anonymous visitor still gets the plain read-only banner', async ({ page }) => {
  // The denial copy must not leak into the ordinary signed-out case — no phantom
  // "different account" for someone who never had one.
  await page.goto('/passport')
  const banner = page.locator('.pp-readonly')
  await expect(banner).toBeVisible()
  await expect(banner).toContainText(/owner sign-in enables the local demo/i)
  await expect(page.locator('.pp-readonly .pp-readonly-link')).toHaveText(/^\s*sign in/i)
})

test('the read-only banner does not flash before the session resolves', async ({ page }) => {
  // With a restorable session the owner check cannot be answered until the server
  // answers. Painting "read-only, sign in" in the meantime tells the owner their own
  // session failed, then silently retracts it.
  const calls = await stubSession(page, { id: 'owner-1', email: OWNER }, { delayMs: 2000 })
  await page.addInitScript(() => { window.localStorage.setItem('origin.auth.session', '1') })
  await page.goto('/passport')
  // Establish the window first: the restore is in flight and the app has painted.
  await expect.poll(() => calls.length, { message: 'the session restore must be in flight' }).toBeGreaterThan(0)
  await expect(page.locator('.pp-top')).toBeVisible()
  // A ONE-SHOT count, deliberately: the retrying form of this assertion passes by
  // waiting out the very flash it is supposed to catch.
  expect(await page.locator('.pp-readonly').count(), 'the banner must not paint before the session resolves').toBe(0)
  // …and once the owner resolves, it must still be absent.
  await expect(page.locator('.pp-readonly')).toHaveCount(0, { timeout: 8000 })
})

// ---------------------------------------------------------------------------
// /passport?approve=<id> — a link selects a request, only a press approves it
// ---------------------------------------------------------------------------

// Open an approve link as the owner. Reduced motion makes playback instant, so a run stops
// at its first approval at once; every non-auth API call stays refused by the guard above.
async function openApproveLink(page: import('@playwright/test').Page, id: string, delayMs = 0) {
  const calls = await stubSession(page, { id: 'owner-1', email: OWNER }, { delayMs })
  await page.addInitScript(() => { window.localStorage.setItem('origin.auth.session', '1') })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(`/passport?approve=${id}`)
  return calls
}

/** Wait for the request to be selected, hold for 2s, and check it is STILL pending. */
async function expectSelectedNotApproved(page: import('@playwright/test').Page) {
  const card = page.locator('.pp-approval').first()
  await expect(card).toHaveClass(/pp-approval-pending/, { timeout: 15_000 })
  await expect(card).toHaveAttribute('data-approval-id', 'appr_001')
  await expect(card.locator('.pp-btn-approve')).toBeFocused()
  await expect(page).not.toHaveURL(/approve=/)
  await page.waitForTimeout(2_000)
  // ONE-SHOT, deliberately: a retrying assertion could pass on a pending state that came back.
  expect(await card.getAttribute('class'), 'a link must not approve on its own').toMatch(/pp-approval-pending/)
  return card
}

test('an approve link opened before its request exists selects it; only a press approves', async ({ page }) => {
  await openApproveLink(page, 'appr_001')
  await page.locator('.pp-example-card').first().click()
  const card = await expectSelectedNotApproved(page)
  await card.locator('.pp-btn-approve').click()
  await expect(card).not.toHaveClass(/pp-approval-pending/)
})

test('an approve link opened before the session is restored approves nothing', async ({ page }) => {
  const calls = await openApproveLink(page, 'appr_001', 2000)
  await expect.poll(() => calls.length, { message: 'the session restore must be in flight' }).toBeGreaterThan(0)
  await expect(page.locator('.pp-top')).toBeVisible()
  expect(await page.locator('.pp-approval').count(), 'nothing may exist to approve mid-restore').toBe(0)
  const start = page.locator('.pp-example-card').first()
  await expect(start).toBeEnabled({ timeout: 8000 })
  await start.click()
  const card = await expectSelectedNotApproved(page)
  await card.locator('.pp-btn-approve').click()
  await expect(card).not.toHaveClass(/pp-approval-pending/)
})

test('an approve link is used once: a replayed request is not selected again', async ({ page }) => {
  await openApproveLink(page, 'appr_001')
  await page.locator('.pp-example-card').first().click()
  const card = await expectSelectedNotApproved(page)
  const approved = async () => Number((await page.locator('.pp-count', { hasText: 'approved' }).textContent())?.split('/')[0])
  const before = await approved()
  const button = card.locator('.pp-btn-approve')
  await button.click()
  await expect(button).toBeDisabled()
  await expect.poll(approved).toBe(before + 1)
  // A replay restarts the ids, so the id the link named is pending again.
  await page.getByRole('button', { name: /Replay/ }).click()
  const again = page.locator('[data-approval-id="appr_001"]')
  await expect(again).toHaveClass(/pp-approval-pending/, { timeout: 15_000 })
  await page.waitForTimeout(2_000)
  expect(await again.getAttribute('class'), 'a used link must not approve').toMatch(/pp-approval-pending/)
  await expect(again.locator('.pp-btn-approve')).not.toBeFocused()
})

test('an approve link never selects or approves a purchase', async ({ page }) => {
  // Ids restart at appr_001 each run, and in Treat the Team the first and only approval is the
  // snaplii.purchase buy (no generic card is shown), so the link names it. Broker calls stay refused.
  await openApproveLink(page, 'appr_001')
  await page.locator('.pp-example-card', { hasText: 'Treat the Team' }).click()
  await expect(page.locator('.pp-sn-buy')).toBeVisible({ timeout: 15_000 })
  await expect(page.locator('.pp-top-status-awaiting_approval')).toBeVisible()
  await expect(page.locator('.pp-approval')).toHaveCount(0)
  await page.waitForTimeout(2_000)
  expect(await page.locator('.pp-top-status-awaiting_approval').count(), 'the buy must still be pending').toBe(1)
  await expect(page.locator('.pp-sn-buy')).not.toBeFocused()
  await expect(page).toHaveURL(/approve=appr_001/)
})

// A key held down across the moment the link moves focus to Approve must not approve: the
// keydowns that follow are auto-repeats (Playwright marks a repeated keyboard.down as one).
const pendingNow = async (page: import('@playwright/test').Page) =>
  /pp-approval-pending/.test((await page.locator('[data-approval-id="appr_001"]').getAttribute('class')) ?? '')

test('a key already held when the link moves focus does not approve; a fresh press does', async ({ page }) => {
  await openApproveLink(page, 'appr_001')
  const start = page.locator('.pp-example-card').first()
  await expect(start).toBeEnabled({ timeout: 8000 })
  await start.focus()
  await page.keyboard.down('Enter')
  const approve = page.locator('[data-approval-id="appr_001"] .pp-btn-approve')
  await expect(approve).toBeFocused({ timeout: 15_000 })
  for (let i = 0; i < 5; i++) await page.keyboard.down('Enter')
  await page.waitForTimeout(1_000)
  expect(await pendingNow(page), 'held Enter must not approve').toBe(true)
  await page.keyboard.up('Enter')
  expect(await pendingNow(page), 'releasing Enter must not approve').toBe(true)
  await page.keyboard.press('Enter')
  await expect(page.locator('[data-approval-id="appr_001"]')).not.toHaveClass(/pp-approval-pending/)
})

test('a Space held while scrolling does not approve when the link moves focus; a fresh press does', async ({ page }) => {
  await openApproveLink(page, 'appr_001')
  const start = page.locator('.pp-example-card').first()
  await expect(start).toBeEnabled({ timeout: 8000 })
  await page.locator('body').focus()
  await page.keyboard.down(' ')
  await start.click()
  const approve = page.locator('[data-approval-id="appr_001"] .pp-btn-approve')
  await expect(approve).toBeFocused({ timeout: 15_000 })
  for (let i = 0; i < 5; i++) await page.keyboard.down(' ')
  await page.keyboard.up(' ')
  await page.waitForTimeout(1_000)
  expect(await pendingNow(page), 'held Space must not approve').toBe(true)
  await page.keyboard.press(' ')
  await expect(page.locator('[data-approval-id="appr_001"]')).not.toHaveClass(/pp-approval-pending/)
})

// ---------------------------------------------------------------------------
// /auth — the page a refused visitor is sent to
// ---------------------------------------------------------------------------

test('/auth opens in sign-in mode after a denial, with Google actually usable', async ({ page }) => {
  await seedDenial(page)
  await page.goto('/auth')
  await expect(page.locator('.ap-denied')).toContainText(DENIED)
  // Sign-ups are paused, so the sign-up mode this page defaults to disables the very
  // button the denial notice tells the visitor to press.
  await expect(page.locator('.ap-title')).toHaveText(/welcome back/i)
  await expect(page.locator('.ap-google')).toBeEnabled()
})

test('/auth still opens in sign-up mode for an ordinary visitor', async ({ page }) => {
  await page.goto('/auth')
  await expect(page.locator('.ap-title')).toHaveText(/owner-only access/i)
  await expect(page.locator('.ap-paused')).toBeVisible()
})

test('every aria-describedby on /auth points at an element that exists', async ({ page }) => {
  // The paused-signups note is the described element, but it is not rendered when the
  // denial notice wins the ternary — leaving both the Google button and the submit
  // button describing an id that is not in the document.
  await seedDenial(page)
  await page.goto('/auth')
  await expect(page.locator('.ap-denied')).toBeVisible()
  const dangling = await page.evaluate(() =>
    [...document.querySelectorAll('[aria-describedby]')]
      .flatMap((el) => (el.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean))
      .filter((id) => !document.getElementById(id)),
  )
  expect(dangling, `dangling aria-describedby target(s): ${dangling.join(', ')}`).toEqual([])
})

// ---------------------------------------------------------------------------
// The OAuth destination key
// ---------------------------------------------------------------------------

test('a stranded origin.auth.next is consumed once, not kept', async ({ page }) => {
  // Google returns to /passport when that is the destination, and /passport never
  // mounts AuthPage — so the key AuthPage wrote before leaving is never cleaned up.
  // Months later an unrelated sign-in silently lands on /passport instead of /admin.
  await page.addInitScript(() => { window.sessionStorage.setItem('origin.auth.next', '/passport') })
  await page.goto('/auth')
  await expect.poll(() => page.evaluate(() => document.body.getAttribute('data-auth-default-next')))
    .toBe('/passport')
  const left = await page.evaluate(() => window.sessionStorage.getItem('origin.auth.next'))
  expect(left, 'the destination key must not outlive the round trip it was written for').toBeNull()
})

test('a passport-bound Google sign-in leaves no destination key behind', async ({ page }) => {
  // When the callback returns straight to /passport, that page IS the destination —
  // nothing ever reads the key, so writing it only creates the stale value above.
  await page.goto('/auth?next=/passport')
  await page.locator('.ap-alt .ap-link').click() // sign-ups are paused; switch to sign-in
  await page.locator('.ap-google').click()
  await expect.poll(() => page.evaluate(() => window.sessionStorage.getItem('origin.auth.next')))
    .toBeNull()
})

test('an admin-bound Google sign-in does persist its destination', async ({ page }) => {
  // The other direction: /auth is the callback landing page and genuinely needs the
  // key to know where to forward. The fix must not delete that.
  await page.goto('/auth?next=/admin')
  await page.locator('.ap-alt .ap-link').click() // sign-ups are paused; switch to sign-in
  await page.locator('.ap-google').click()
  await expect.poll(() => page.evaluate(() => window.sessionStorage.getItem('origin.auth.next')))
    .toBe('/admin')
})

// ---------------------------------------------------------------------------
// The OAuth retry loop
// ---------------------------------------------------------------------------

test('a refused OAuth return does not spin the retry loop', async ({ page }) => {
  // AuthProvider retries getCurrentUser 8x400ms on an OAuth return, to cover the code
  // exchange still being in flight. A denial is not that case: the server has already
  // said who this is and the app has already signed them back out. Re-asking eight more
  // times fires eight doomed round trips and holds `ready` false — and therefore the
  // denial UI — for 3.2 seconds.
  //
  // Count the calls rather than timing the wait. The banner is gated on `ready`, which
  // the loop holds false until it drains — so "wait for the denial, then watch for more
  // traffic" would sit through the entire storm and then report a quiet line. The call
  // count is the mechanism itself, and it decides the delay: measured before this fix,
  // 10 refreshes and 3.7s to first paint of the denial.
  const calls = await stubSession(page, { id: 'intruder-1', email: DENIED })
  await page.goto('/passport?insforge_code=stub')
  await expect(page.locator('.pp-readonly')).toContainText(DENIED)
  const refreshes = calls.filter((u) => /\/api\/auth\/refresh/.test(u)).length
  // One restore per mount (StrictMode mounts twice in dev), never one per retry.
  expect(refreshes, calls.join('\n')).toBeLessThan(5)
})

// ---------------------------------------------------------------------------
// The forward destination (`next`)
// ---------------------------------------------------------------------------

// /auth forwards in three ways: on load with a restorable session, after a password
// sign-in on the form, and after a Google return, which reads the destination stored
// before leaving. In each, a destination off this origin or outside http(s) is replaced
// by the default, and a path on this origin is still followed.
const MARKER = 'next-marker'
const FORWARDS: { name: string; offSite: string; arrive: (page: import('@playwright/test').Page, next: string) => Promise<void> }[] = [
  {
    name: 'on load with a restorable session',
    offSite: '//offsite.example',
    arrive: async (page, next) => {
      await stubSession(page, { id: 'owner-1', email: OWNER })
      await page.addInitScript(() => { window.localStorage.setItem('origin.auth.session', '1') })
      await page.goto('/auth?next=' + encodeURIComponent(next))
    },
  },
  {
    name: 'after a password sign-in',
    offSite: 'HtTpS://offsite.example',
    arrive: async (page, next) => {
      await stubSession(page, null)
      await page.route('**/api/auth/sessions', (route) => route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ accessToken: 'stub-access-token', user: { id: 'owner-1', email: OWNER } }),
      }))
      await page.goto('/auth?next=' + encodeURIComponent(next))
      await page.locator('.ap-alt .ap-link').click() // sign-ups are paused; switch to sign-in
      await page.locator('input[type=email]').fill('fixture@example.test')
      await page.locator('input[type=password]').fill('fixture-only-pass')
      await page.locator('.ap-submit').click()
    },
  },
  {
    name: 'after a Google return (stored destination)',
    offSite: '/\\offsite.example',
    arrive: async (page, next) => {
      await stubSession(page, { id: 'owner-1', email: OWNER })
      await page.addInitScript((v) => { window.sessionStorage.setItem('origin.auth.next', v) }, next)
      await page.goto('/auth?insforge_code=stub')
    },
  },
]

for (const f of FORWARDS) {
  const cases: [string, string][] = [
    ['an off-site value', f.offSite],
    ['a non-http(s) scheme', `javascript:void(document.title='${MARKER}')`],
  ]
  for (const [kind, next] of cases) {
    test(`forward ${f.name}: ${kind} is replaced by /admin`, async ({ page }) => {
      const offSite: string[] = []
      page.on('request', (r) => { if (new URL(r.url()).hostname === 'offsite.example') offSite.push(r.url()) })
      await f.arrive(page, next)
      await expect(page).toHaveURL(/\/admin$/)
      expect(await page.title()).not.toBe(MARKER)
      expect(offSite).toEqual([])
    })
  }

  test(`forward ${f.name}: a path on this origin is followed`, async ({ page }) => {
    await f.arrive(page, '/passport?x=1')
    await expect(page).toHaveURL(/\/passport\?x=1$/)
  })
}

test('other spellings the host serves as /auth are replaced by /admin', async ({ page }) => {
  // Forwarding to any of these would load the sign-in page again.
  for (const next of ['/%61uth', '/a%75th', '/auth%2ehtml', '/auth//']) {
    await page.goto('/auth?next=' + encodeURIComponent(next))
    await expect.poll(() => page.evaluate(() => document.body.getAttribute('data-auth-default-next')), { message: next })
      .toBe('/admin')
  }
})

test('a Google sign-in stores the default when the given destination is off this origin', async ({ page }) => {
  // The value written before leaving for Google is the checked one, not the raw query.
  await page.goto('/auth?next=' + encodeURIComponent('//offsite.example'))
  await page.locator('.ap-alt .ap-link').click() // sign-ups are paused; switch to sign-in
  await page.locator('.ap-google').click()
  await expect.poll(() => page.evaluate(() => window.sessionStorage.getItem('origin.auth.next')))
    .toBe('/admin')
})

test('a sign-in return whose role lookup fails forwards to /admin, which says so', async ({ page }) => {
  // Since Release 8, M17.4 the role lookup follows sign-in. When it fails, /auth used to keep
  // the visitor on the sign-in form with no word of what happened.
  await stubSession(page, { id: 'fixture-owner', email: OWNER })
  await page.route('**/api/database/rpc/ensure_my_role', (route) =>
    route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"unavailable"}' }))
  await page.goto('/auth?insforge_code=stub')
  await expect(page).toHaveURL(/\/admin$/)
  await expect(page.locator('.ap-denied')).toContainText(/couldn.t confirm your role/i)
})

// Release 8, T2A.2: the two password-form forwards the block above does not reach. Each runs
// the four hostile values a crafted link could carry; every one must end on /admin.
const HOSTILE_NEXT = [
  "javascript:void(document.title='MARK')",
  '//evil.example',
  'https://evil.example',
  '/\\evil.example',
]

async function signInOnForm(page: import('@playwright/test').Page, next: string) {
  await page.goto('/auth?next=' + encodeURIComponent(next))
  await page.locator('.ap-alt .ap-link').click() // sign-ups are paused; switch to sign-in
  await page.locator('input[type=email]').fill('fixture@example.test')
  await page.locator('input[type=password]').fill('fixture-only-pass')
  await page.locator('.ap-submit').click()
}

const FORM_FORWARDS: { name: string; arrive: (page: import('@playwright/test').Page, next: string) => Promise<void> }[] = [
  {
    // The server answers the password with "verify your email" (403); the code check then admits.
    name: 'after an email-code verification',
    arrive: async (page, next) => {
      await stubSession(page, null)
      await page.route('**/api/auth/sessions', (route) => route.fulfill({
        status: 403, contentType: 'application/json', body: '{"message":"Email not verified"}',
      }))
      await page.route('**/api/auth/email/verify', (route) => route.fulfill({
        status: 200, contentType: 'application/json',
        body: JSON.stringify({ accessToken: 'stub-access-token', user: { id: 'owner-1', email: OWNER } }),
      }))
      await signInOnForm(page, next)
      await expect(page.getByRole('heading', { name: 'Verify your email' })).toBeVisible()
      await page.locator('input[inputmode=numeric]').fill('123456')
      await page.locator('.ap-submit').click()
    },
  },
  {
    // A password sign-in by an account the role answer admits (the owner).
    name: 'after an admitted password sign-in',
    arrive: async (page, next) => {
      await stubSession(page, { id: 'owner-1', email: OWNER })
      await page.route('**/api/auth/sessions', (route) => route.fulfill({
        status: 200, contentType: 'application/json',
        body: JSON.stringify({ accessToken: 'stub-access-token', user: { id: 'owner-1', email: OWNER } }),
      }))
      await signInOnForm(page, next)
    },
  },
  {
    // A password sign-in the role answer refuses: the account is signed back out, and the
    // form still forwards (to /admin, which explains the refusal).
    name: 'after a refused password sign-in',
    arrive: async (page, next) => {
      await stubSession(page, { id: 'intruder-1', email: DENIED })
      await page.route('**/api/auth/sessions', (route) => route.fulfill({
        status: 200, contentType: 'application/json',
        body: JSON.stringify({ accessToken: 'stub-access-token', user: { id: 'intruder-1', email: DENIED } }),
      }))
      await signInOnForm(page, next)
      await expect(page.locator('.ap-denied')).toContainText(DENIED)
    },
  },
]

// One test per state; each value runs in its own fresh context, so it starts signed out. Reusing
// one page let the signed-in /admin write the session hint back after a clear, and the next value
// was then forwarded on load instead of by the form.
for (const f of FORM_FORWARDS) {
  test(`forward ${f.name}: every hostile value ends on /admin`, async ({ browser }) => {
    for (const next of HOSTILE_NEXT) {
      await test.step(next, async () => {
        const context = await browser.newContext()
        const page = await context.newPage()
        await keepLocal(page)
        const offSite: string[] = []
        page.on('request', (r) => { if (new URL(r.url()).hostname === 'evil.example') offSite.push(r.url()) })
        await f.arrive(page, next)
        await expect(page).toHaveURL(/^http:\/\/localhost:\d+\/admin$/)
        expect(await page.title(), next).not.toBe('MARK')
        expect(offSite).toEqual([])
        await context.close()
      })
    }
  })
}

test('/auth?next=/auth ends on /admin in one hop, not a loop', async ({ page }) => {
  await stubSession(page, { id: 'owner-1', email: OWNER })
  await page.addInitScript(() => { window.localStorage.setItem('origin.auth.session', '1') })
  const visited: string[] = []
  page.on('framenavigated', (fr) => { if (fr === page.mainFrame()) visited.push(new URL(fr.url()).pathname) })
  await page.goto('/auth?next=/auth')
  await expect(page).toHaveURL(/\/admin$/)
  expect(visited, visited.join(' -> ')).toEqual(['/auth', '/admin'])
})
