/**
 * Origin homepage — progressive enhancement only.
 *
 * The homepage is fully readable and usable as static HTML with this module
 * absent. Everything here is additive: header elevation, the lead-form modal,
 * the walkthroughs, and analytics. Nothing moves unless the visitor asks:
 * scrolling never starts a walkthrough or a video. All motion is gated on
 * `prefers-reduced-motion`.
 */

export {} // ensure this file is treated as a module (required for `declare global`)

import './cinematic'
import './captionTray'
import './a11y.css'
import { releaseStamp, stampDate } from '../shared/gateStamp'

type Gtag = (...args: unknown[]) => void
declare global {
  interface Window { gtag?: Gtag; dataLayer?: unknown[] }
}

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

function track(event: string, params: Record<string, unknown> = {}): void {
  try {
    if (typeof window.gtag === 'function') window.gtag('event', event, params)
    else (window.dataLayer = window.dataLayer || []).push({ event, ...params })
  } catch { /* analytics must never break the page */ }
}

/* ---------- footer year ---------- */
document.querySelectorAll<HTMLElement>('[data-year]').forEach((el) => {
  el.textContent = String(new Date().getFullYear())
})

/* ---------- /brief print button (bound here: no inline handler under the script policy) ---------- */
document.querySelector('[data-print]')?.addEventListener('click', () => window.print())

/* ---------- sticky header elevation ---------- */
const header = document.querySelector<HTMLElement>('.site-header')
if (header) {
  const onScroll = () => header.toggleAttribute('data-elevated', window.scrollY > 8)
  onScroll()
  window.addEventListener('scroll', onScroll, { passive: true })
}

/* ---------- mobile nav (hamburger) ---------- */
const burger = document.querySelector<HTMLButtonElement>('[data-nav-toggle]')
const siteNav = document.getElementById('site-nav')
if (burger && siteNav) {
  // Only the first Tab after opening is sent into the menu; later Tabs go on to the page (no trap).
  let enterOnTab = false
  const setNav = (open: boolean) => {
    enterOnTab = open
    siteNav.classList.toggle('is-open', open)
    burger.setAttribute('aria-expanded', String(open))
    burger.setAttribute('aria-label', open ? 'Close menu' : 'Open menu')
  }
  burger.addEventListener('click', () => setNav(!siteNav.classList.contains('is-open')))
  // The menu comes before the burger in the page, so Tab from the burger would leave it behind:
  // the first Tab from the burger after opening goes to its first link.
  burger.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab' || e.shiftKey || !enterOnTab) return
    enterOnTab = false
    const first = siteNav.querySelector<HTMLAnchorElement>('a')
    if (!first) return
    e.preventDefault()
    first.focus()
  })
  // Firefox does not scroll a part-visible focused link into the capped menu; this does, in every
  // engine (block 'nearest' moves nothing when the link and its ring are already in view).
  siteNav.addEventListener('focusin', (e) => {
    const link = e.target as HTMLElement
    if (siteNav.classList.contains('is-open') && link.matches(':focus-visible')) link.scrollIntoView({ block: 'nearest' })
  })
  siteNav.querySelectorAll('a').forEach((a) => a.addEventListener('click', () => setNav(false)))
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && siteNav.classList.contains('is-open')) { setNav(false); burger.focus() }
  })
  document.addEventListener('click', (e) => {
    if (!siteNav.classList.contains('is-open')) return
    const t = e.target as Node
    if (!siteNav.contains(t) && !burger.contains(t)) setNav(false)
  })
  // Mark the controls bound so the early header reservation survives load.
  // Without this marker the head script restores ordinary navigation links.
  document.documentElement.classList.add('nav-ready', 'nav-bound')
}

/* ---------- analytics: delegated CTA + section tracking ---------- */
document.addEventListener('click', (ev) => {
  const el = (ev.target as HTMLElement)?.closest<HTMLElement>('[data-analytics]')
  if (!el) return
  const name = el.getAttribute('data-analytics')
  if (!name) return
  const params: Record<string, unknown> = {}
  const audience = el.getAttribute('data-audience')
  if (audience) params.audience = audience
  const intent = el.getAttribute('data-intent')
  if (intent) params.intent = intent
  track(name, params)
})

/* ---------- copy-address control ----------
   The address and its mailto link are plain HTML. The copy button waits in a hidden
   [data-copy-wrap] and appears only where the Clipboard API exists. A control a page's own
   script already binds (data-copy-bound, as on /proof) is left to that script, so one click
   writes the clipboard once, whichever script loads first. The status text clears when the
   label returns. No analytics event. */
if (typeof navigator.clipboard?.writeText === 'function') {
  document.querySelectorAll<HTMLElement>('[data-copy-wrap]').forEach((wrap) => { wrap.hidden = false })
  const copyState = new WeakMap<HTMLElement, { label: string; timer: number }>()
  document.addEventListener('click', (ev) => {
    const btn = (ev.target as HTMLElement | null)?.closest<HTMLElement>('[data-copy-wrap] [data-copy]')
    if (!btn || btn.hasAttribute('data-copy-bound')) return
    if (!copyState.has(btn)) {
      copyState.set(btn, { label: btn.textContent ?? '', timer: 0 })
      // Hold the label's width, so the shorter "Copied ✓" cannot reflow the line and move
      // the button from under a second tap.
      btn.style.minWidth = `${btn.getBoundingClientRect().width}px`
    }
    const state = copyState.get(btn) ?? { label: btn.textContent ?? '', timer: 0 }
    const status = btn.closest('[data-copy-wrap]')?.parentElement?.querySelector<HTMLElement>('[data-copy-status]')
    const report = (shown: string, said: string) => {
      btn.textContent = shown
      if (status) status.textContent = said
      window.clearTimeout(state.timer)
      state.timer = window.setTimeout(() => {
        btn.textContent = state.label
        if (status) status.textContent = ''
      }, 2000)
    }
    // A control that copies something other than the address names its own strings, as on
    // /proof: data-copy-done is what the status says on success, data-copy-fail is shown and
    // said on failure. Without them, the address wording.
    const failed = btn.getAttribute('data-copy-fail') ?? 'Copy unavailable — select the address'
    const done = btn.getAttribute('data-copy-done') ?? 'Address copied'
    // Started inside a promise, so a synchronous throw also reports the failure text.
    Promise.resolve().then(() => navigator.clipboard.writeText(btn.getAttribute('data-copy') ?? ''))
      .then(() => report('Copied ✓', done), () => report(failed, failed))
  })
}

/* ---------- Product walkthrough stepper ----------
   Enhancement only. With JS off or reduced-motion on, CSS shows all four panels
   stacked (the workflow is fully communicated) and the tabs/controls stay hidden.
   It advances only on a click of Replay, a tab or a mode, never on scroll. */
const walk = document.querySelector<HTMLElement>('[data-walk]')
if (walk && !reduceMotion) {
  const blocks = Array.from(walk.querySelectorAll<HTMLElement>('.walk__mode-block'))
  const modeBtns = Array.from(walk.querySelectorAll<HTMLButtonElement>('[data-walk-mode-btn]'))
  const fill = walk.querySelector<HTMLElement>('.walk__progress-fill')
  const replay = walk.querySelector<HTMLButtonElement>('[data-walk-replay]')
  const curOf = new WeakMap<HTMLElement, number>()

  if (blocks.length) {
    walk.classList.add('is-enhanced')
    let activeBlock = blocks[0]
    let timer = 0
    let interacted = false
    const markInteracted = () => { if (!interacted) { interacted = true; track('product_demo_interaction') } }
    const tabsOf = (b: HTMLElement) => Array.from(b.querySelectorAll<HTMLButtonElement>('.walk__tab'))
    const panelsOf = (b: HTMLElement) => Array.from(b.querySelectorAll<HTMLElement>('.walk__panel'))

    const show = (block: HTMLElement, i: number) => {
      const tabs = tabsOf(block); const panels = panelsOf(block)
      const idx = Math.max(0, Math.min(i, panels.length - 1))
      curOf.set(block, idx)
      tabs.forEach((t, k) => { const a = k === idx; t.classList.toggle('is-active', a); t.setAttribute('aria-pressed', String(a)) })
      panels.forEach((p, k) => p.classList.toggle('is-active', k === idx))
      if (fill) fill.style.width = `${((idx + 1) / panels.length) * 100}%`
    }
    const stop = () => { if (timer) { window.clearInterval(timer); timer = 0 } }
    const play = (block: HTMLElement) => {
      stop(); show(block, 0)
      timer = window.setInterval(() => {
        const panels = panelsOf(block); const cur = curOf.get(block) ?? 0
        if (cur >= panels.length - 1) { stop(); return }
        show(block, cur + 1)
      }, 1700)
    }

    // wire tabs (keyboard-accessible) in every mode block
    blocks.forEach((block) => {
      const tabs = tabsOf(block)
      tabs.forEach((t, i) => {
        t.addEventListener('click', () => { stop(); markInteracted(); show(block, i) })
        t.addEventListener('keydown', (e) => {
          if (e.key === 'ArrowRight') { e.preventDefault(); stop(); markInteracted(); const n = (i + 1) % tabs.length; tabs[n].focus(); show(block, n) }
          else if (e.key === 'ArrowLeft') { e.preventDefault(); stop(); markInteracted(); const n = (i - 1 + tabs.length) % tabs.length; tabs[n].focus(); show(block, n) }
        })
      })
      show(block, 0)
    })

    // mode switch (Normal / Exception)
    modeBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.getAttribute('data-walk-mode-btn')
        const block = blocks.find((b) => b.getAttribute('data-walk-mode') === mode)
        if (!block) return
        stop(); markInteracted()
        modeBtns.forEach((b) => { const a = b === btn; b.classList.toggle('is-active', a); b.setAttribute('aria-pressed', String(a)) })
        blocks.forEach((b) => b.classList.toggle('is-active', b === block))
        activeBlock = block
        show(block, 0)
        track('product_demo_interaction', { mode: mode || '' })
      })
    })

    replay?.addEventListener('click', () => { markInteracted(); play(activeBlock) })
  }
}

/* scroll depth: 25 / 50 / 75 / 100 */
{
  const marks = [25, 50, 75, 100]
  const seen = new Set<number>()
  const onScroll = () => {
    const doc = document.documentElement
    const scrollable = doc.scrollHeight - window.innerHeight
    if (scrollable <= 0) return
    const pct = Math.round((window.scrollY / scrollable) * 100)
    for (const m of marks) {
      if (pct >= m && !seen.has(m)) {
        seen.add(m)
        track('scroll_depth', { percent: m })
      }
    }
    if (seen.size === marks.length) window.removeEventListener('scroll', onScroll)
  }
  window.addEventListener('scroll', onScroll, { passive: true })
}

/* ---------- Lead form modal ---------- */
const dialog = document.getElementById('lead-modal') as HTMLDialogElement | null
const form = document.getElementById('lead-form') as HTMLFormElement | null
const titleEl = document.getElementById('lead-title')
// The intent copy only: the no-confidential-data line after it in #lead-sub stays for every intent.
const subEl = document.getElementById('lead-sub-copy')
const intentEl = document.getElementById('lead-intent') as HTMLInputElement | null
const errorEl = document.getElementById('lead-error') as HTMLElement | null
const successEl = document.getElementById('lead-success') as HTMLElement | null
const unsentEl = document.getElementById('lead-unsent') as HTMLElement | null
const submitEl = document.getElementById('lead-submit') as HTMLButtonElement | null
// Everything that makes up the form view, hidden together once a request has an outcome.
// Direct children only: the not-sent block has its own .modal__actions.
const FORM_VIEW = ':scope > :is(.field, .modal__actions, .modal__note, .modal__sub, .modal__req, .modal__title)'
let lastFocused: HTMLElement | null = null
// One request at a time, and none once one is accepted in this opening of the dialog.
let sending = false
let accepted = false

// Founder inbox, deliverable today. Swap to the company address once the custom
// domain lands — never ship an address whose domain has no MX. The primary lead
// path is the /api/lead Pages Function; this is only the mailto fallback.
const CONTACT_EMAIL = 'bohueilin@originphysicalai.com'

const INTENT_COPY: Record<string, { title: string; sub: string; cta: string }> = {
  review: { title: 'Book an Agent Evidence Review', sub: 'Tell us about the agent that’s stuck in review. We follow up to learn — not to pitch.', cta: 'Request review' },
  blocker: { title: 'Send us the reviewer blocker', sub: 'Tell us what’s blocking approval and who signs off. We’ll say honestly whether Origin can produce the evidence your reviewer needs.', cta: 'Send the blocker' },
  // default fallback for any CTA without an explicit intent
  demo: { title: 'Book an Agent Evidence Review', sub: 'Tell us about the high-consequence agent you need through security review.', cta: 'Request review' },
  investor: { title: 'Read the one-page brief', sub: 'Leave your details and we’ll share the brief on the wedge, the evidence ladder, and where Origin is going.', cta: 'Request brief' },
  'design-partner': { title: 'Become a design partner', sub: 'Run your agent (or a representative policy) through the gym and get a signed, config-bound reference check. Real-customer evidence stays blocked by default until you authorize it.', cta: 'Start as a design partner' },
}

function openLead(trigger: HTMLElement): void {
  if (!dialog) return
  lastFocused = trigger
  const intent = trigger.getAttribute('data-intent') || 'demo'
  const copy = INTENT_COPY[intent] || INTENT_COPY.demo
  // While a request is in flight the dialog reopens as it stands, still "Sending…" (on the
  // form or on the not-sent panel), so the outcome that follows belongs to the request shown.
  if (!sending) {
    if (titleEl) titleEl.textContent = copy.title
    if (subEl) subEl.textContent = copy.sub
    if (intentEl) intentEl.value = intent
    if (submitEl) submitEl.textContent = copy.cta
    // reset to form view
    if (successEl) successEl.hidden = true
    if (unsentEl) unsentEl.hidden = true
    accepted = false
    if (form) { form.querySelectorAll<HTMLElement>(FORM_VIEW).forEach((n) => (n.hidden = false)) }
    if (errorEl) errorEl.hidden = true
    form?.querySelectorAll<HTMLInputElement>('#lead-name, #lead-email').forEach(clearFieldError)
  }
  // capture which CTA opened the form (hero, demo, evidence, offer, footer, etc.)
  const source = trigger.getAttribute('data-source') || trigger.getAttribute('data-analytics') || 'unknown'
  const srcEl = document.getElementById('lead-source') as HTMLInputElement | null
  if (srcEl) srcEl.value = source
  // CRM handoff context: role path (from a role card), page path, and open timestamp
  const audience = trigger.getAttribute('data-audience') || ''
  const audEl = document.getElementById('lead-audience') as HTMLInputElement | null
  if (audEl) audEl.value = audience
  const pageEl = document.getElementById('lead-page') as HTMLInputElement | null
  if (pageEl) pageEl.value = window.location.pathname + window.location.hash
  const tsEl = document.getElementById('lead-ts') as HTMLInputElement | null
  if (tsEl) tsEl.value = new Date().toISOString()
  track('lead_form_open', { intent, source })
  if (typeof dialog.showModal === 'function') dialog.showModal()
  else dialog.setAttribute('open', '')
  // Focus the first field now, not on a timer: a delayed focus could land after the
  // visitor had moved to another field and send what they typed into the name field.
  document.getElementById('lead-name')?.focus()
}

function closeLead(): void {
  if (!dialog) return
  if (dialog.open) dialog.close()
  lastFocused?.focus()
}

// Book buttons ship `hidden`: without this module they would do nothing. Reveal each
// one only once its click handler is bound.
document.querySelectorAll<HTMLElement>('[data-open-lead]').forEach((btn) => {
  btn.addEventListener('click', (e) => { e.preventDefault(); openLead(btn) })
  btn.hidden = false
})
document.querySelectorAll<HTMLElement>('[data-close-lead]').forEach((btn) => {
  btn.addEventListener('click', (e) => { e.preventDefault(); closeLead() })
})
// backdrop click closes
dialog?.addEventListener('click', (e) => {
  if (e.target === dialog) closeLead()
})
// Keep Tab cycling within the modal, including browsers that move focus into
// browser chrome at the last control. Native Escape still closes the dialog.
dialog?.addEventListener('keydown', (event) => {
  if (event.key !== 'Tab') return
  const items = [...dialog.querySelectorAll<HTMLElement>('button, input, textarea, select, a[href], [tabindex]')]
    .filter(el => el.tabIndex >= 0 && !el.matches(':disabled') && el.checkVisibility({ visibilityProperty: true }))
  const first = items[0], last = items[items.length - 1]
  if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus() }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
})
// return focus after native close (Escape)
dialog?.addEventListener('close', () => lastFocused?.focus())

// Each required field has its own message under it (the input's aria-describedby).
const fieldErrorOf = (input: HTMLInputElement) => document.getElementById(`${input.id}-error`)

function clearFieldError(input: HTMLInputElement): void {
  input.removeAttribute('aria-invalid')
  const el = fieldErrorOf(input)
  if (el) { el.textContent = ''; el.hidden = true }
}

function showFieldError(input: HTMLInputElement, msg: string): void {
  input.setAttribute('aria-invalid', 'true')
  const el = fieldErrorOf(input)
  if (el) { el.textContent = msg; el.hidden = false }
  // Bring the whole field, message included, into the dialog's view: focus alone scrolls only
  // to the input, which left the message below the fold of a short dialog in WebKit.
  input.focus({ preventScroll: true })
  input.closest('.field')?.scrollIntoView({ block: 'nearest' })
}

// The message goes as soon as the visitor edits the field it names.
form?.querySelectorAll<HTMLInputElement>('#lead-name, #lead-email').forEach((input) => {
  input.addEventListener('input', () => { if (input.hasAttribute('aria-invalid')) clearFieldError(input) })
})

// Two outcomes, two states: the tick and "received" only when the server said so.
function showOutcome(received: boolean): void {
  form?.querySelectorAll<HTMLElement>(FORM_VIEW).forEach((n) => (n.hidden = true))
  const shown = received ? successEl : unsentEl
  // After Try again, the not-sent panel gives way to the answer that followed it.
  const other = received ? unsentEl : successEl
  if (other) other.hidden = true
  if (!shown) return
  shown.hidden = false
  // Start the short outcome view at its top: focus alone kept the form's scroll position in
  // Firefox and cut the heading, and in other engines scrolled the close button away.
  if (dialog) dialog.scrollTop = 0
  shown.querySelector<HTMLElement>('h3')?.focus({ preventScroll: true })
}

form?.addEventListener('submit', async (e) => {
  e.preventDefault()
  if (sending || accepted) return
  // honeypot: a filled hidden field means a bot — show success, send nothing, track nothing.
  const hp = form.elements.namedItem('company_website') as HTMLInputElement | null
  if (hp && hp.value.trim() !== '') { accepted = true; return showOutcome(true) }
  const name = form.elements.namedItem('name') as HTMLInputElement
  const email = form.elements.namedItem('email') as HTMLInputElement
  clearFieldError(name)
  clearFieldError(email)
  if (errorEl) errorEl.hidden = true

  if (!name.value.trim()) return showFieldError(name, 'Please enter your name.')
  const emailOk = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.value.trim())
  if (!emailOk) return showFieldError(email, 'Please enter a valid work email.')

  const intent = intentEl?.value || 'demo'
  const val = (n: string) => {
    const el = form.elements.namedItem(n) as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null
    return el ? el.value.trim() : ''
  }
  // The visible form is four fields (name, work email, company, blocker). Role,
  // agent, touches, sign-off, workaround, and urgency were removed to cut
  // friction; val() already returns '' for absent controls, so nothing throws —
  // but we deliberately DO NOT send those keys rather than sending empty strings
  // that would look like answered-and-blank in the CRM.

  // Primary path: POST to the Cloudflare Pages Function (/api/lead). It reports two
  // independent outcomes — `stored` (the row is in the admin queue) and `delivered`
  // (a human was notified). EITHER one means we have the request, so the mailto
  // fallback only fires when BOTH failed. Keying off `delivered` alone used to push
  // a visitor into their mail client even when the request was already queued.
  let received = false
  let rateLimited = false
  // The pressed button shows the wait: Request review, or Try again on the not-sent panel.
  const busyEl = ((e as SubmitEvent).submitter as HTMLButtonElement | null) ?? submitEl
  const retrying = busyEl?.id === 'lead-retry'
  const busyLabel = busyEl?.textContent ?? 'Request review'
  // aria-disabled, not disabled, so keyboard focus stays on the button; `sending` refuses
  // a second submit. Request review holds its width so the shorter "Sending…" moves nothing;
  // Try again holds both labels in one cell (cinematic.css) and only takes aria-busy.
  sending = true
  if (busyEl) {
    busyEl.setAttribute('aria-disabled', 'true'); busyEl.setAttribute('aria-busy', 'true')
    if (!retrying) { busyEl.style.minWidth = `${busyEl.getBoundingClientRect().width}px`; busyEl.textContent = 'Sending…' }
  }
  // No answer in 10 s counts as not sent.
  const timeout = new AbortController()
  const timer = window.setTimeout(() => timeout.abort(), 10_000)
  try {
    const res = await fetch('/api/lead', {
      signal: timeout.signal,
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: val('name'), email: val('email'), company: val('company'),
        blocker: val('blocker'), intent,
        cta_source: val('cta_source'), role_path: val('role_path'),
        page_path: val('page_path'), opened_at: val('opened_at'), company_website: '',
      }),
    })
    rateLimited = res.status === 429
    if (res.ok) {
      const j = (await res.json().catch(() => ({}))) as { stored?: boolean; delivered?: boolean }
      received = !!j.stored || !!j.delivered
    }
  } catch { received = false }
  window.clearTimeout(timer)
  sending = false
  if (busyEl) {
    busyEl.removeAttribute('aria-disabled'); busyEl.removeAttribute('aria-busy')
    if (!retrying) { busyEl.textContent = busyLabel; busyEl.style.minWidth = '' }
  }
  // On the not-sent panel a 429 is one more not-sent answer: the form's message line is hidden there.
  if (rateLimited && !retrying) {
    if (errorEl) { errorEl.textContent = 'Too many requests from this connection. Please wait up to 10 minutes and try again.'; errorEl.hidden = false }
    return
  }

  accepted = received
  if (received) {
    track('lead_form_submit_success', { intent })
  } else {
    track('lead_form_submit_error', { intent })
    // The Open email button carries the details; nothing opens until the visitor asks.
    const subject = `Origin — ${intent} request`
    const body = [
      `Interest: ${intent}`,
      `Name: ${val('name')}`,
      `Email: ${val('email')}`,
      `Company: ${val('company')}`,
      `Blocker: ${val('blocker')}`,
    ].join('\n')
    document.getElementById('lead-unsent-mail')?.setAttribute('href', `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`)
  }
  showOutcome(received)
})

// One-press booking (Release 8, M4.3): Book on another page goes to /?book and the dialog opens
// on arrival. The marker carries no personal data and leaves the address at once, so a reload, or
// a copy of the address after arrival, does not reopen the dialog. The address keeps no #offer
// either: set while the page loads, a fragment makes Chromium take focus back from the dialog's
// first field.
if (dialog && new URLSearchParams(window.location.search).has('book')) {
  history.replaceState(history.state, '', window.location.pathname)
  const offerBook = document.querySelector<HTMLElement>('#offer [data-open-lead]')
  if (offerBook) openLead(offerBook)
}

/* ---------- interactive 90-second demo (progressive enhancement) ---------- */
document.querySelectorAll<HTMLElement>('[data-demo]').forEach((demo) => {
  const panels = Array.from(demo.querySelectorAll<HTMLElement>('[data-demo-panel]'))
  const dots = Array.from(demo.querySelectorAll<HTMLButtonElement>('[data-demo-step]'))
  const cap = demo.querySelector<HTMLElement>('[data-demo-cap]')
  const playBtn = demo.querySelector<HTMLButtonElement>('[data-demo-play]')
  const prevBtn = demo.querySelector<HTMLButtonElement>('[data-demo-prev]')
  const nextBtn = demo.querySelector<HTMLButtonElement>('[data-demo-next]')
  if (panels.length < 2) return
  const CAPS = [
    'Declared inputs are bound into a single input digest.',
    'A deterministic battery exercises allow, deny, and escalate.',
    'The fixed oracle scores false accepts, false rejects, and catastrophic failures.',
    'The browser signs a synthetic envelope over the local policy evaluation.',
    'Offline it verifies UNTRUSTED; an edit made without re-signing returns VOID.',
  ]
  demo.classList.add('is-enhanced')
  const N = panels.length
  let step = 0
  let timer = 0

  // The bar keeps one size while stages change (index.html styles both): the caption sits in a
  // cell that also holds every stage's caption, hidden and aria-hidden, and the Play button holds
  // both its labels, so neither the bar's height nor Prev/Next move.
  if (cap) {
    const caps = document.createElement('span')
    caps.className = 'demo__caps'
    cap.replaceWith(caps)
    caps.append(...CAPS.map((text, i) => {
      const sizer = document.createElement('span')
      sizer.className = 'demo__capsizer'
      sizer.setAttribute('aria-hidden', 'true')
      sizer.textContent = `Stage ${i + 1} of ${N} · ${text}`
      return sizer
    }), cap)
  }
  if (playBtn) playBtn.innerHTML = '<span class="demo__play-label demo__play-label--play">&#9654; Play</span><span class="demo__play-label demo__play-label--pause">&#10073;&#10073; Pause</span>'

  const stop = () => {
    if (!timer) return
    window.clearInterval(timer); timer = 0
    playBtn?.setAttribute('aria-pressed', 'false')
  }
  // render() is the ONE place tab state changes: selection, roving tabindex,
  // panel visibility (both the class the CSS animates and the `hidden` attribute
  // assistive tech honours), and the caption.
  const render = () => {
    panels.forEach((p, i) => {
      const on = i === step
      p.classList.toggle('is-on', on)
      p.toggleAttribute('hidden', !on)
    })
    dots.forEach((d, i) => {
      const on = i === step
      d.classList.toggle('is-on', on)
      d.setAttribute('aria-selected', String(on))
      d.tabIndex = on ? 0 : -1
    })
    if (cap) cap.textContent = `Stage ${step + 1} of ${N} · ${CAPS[step] ?? ''}`
    // aria-disabled, not disabled, so focus stays on Prev or Next when it reaches an end
    // (home.css gives .btn[aria-disabled] the same muted look as :disabled).
    prevBtn?.setAttribute('aria-disabled', String(step === 0))
    nextBtn?.setAttribute('aria-disabled', String(step === N - 1))
  }
  const go = (i: number) => { step = Math.max(0, Math.min(N - 1, i)); render() }
  // Release 7 (R11/N3): a stage changed by a click must not open with its tab strip and heading
  // under the sticky header. If the strip's top sits above the header's foot (the visitor had
  // scrolled the section up, or a tool scrolled the clicked button into view), the page scrolls
  // just enough to put it 12 px below the header. Otherwise nothing scrolls. Play never calls it.
  const rail = demo.querySelector<HTMLElement>('.demo__rail')
  const keepStripInView = () => {
    if (!rail) return
    const headerBottom = document.querySelector('.site-header')?.getBoundingClientRect().bottom ?? 0
    const top = rail.getBoundingClientRect().top
    // Instant, like the stage change itself: the walkthrough has no transitions, and an
    // animated scroll can be cut short (seen in CI), leaving the strip under the header.
    if (top < headerBottom + 8) window.scrollBy({ top: top - headerBottom - 12, behavior: 'instant' })
  }
  const goByClick = (i: number) => { stop(); go(i); keepStripInView() }

  // WAI-ARIA tabs keyboard contract: Left/Right wrap, Home/End jump to the ends.
  dots.forEach((d) => {
    d.addEventListener('keydown', (event: KeyboardEvent) => {
      const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End']
      if (!keys.includes(event.key)) return
      event.preventDefault()
      stop()
      const next = event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? dots.length - 1
          : (step + (event.key === 'ArrowRight' ? 1 : -1) + dots.length) % dots.length
      go(next)
      dots[next].focus()
    })
  })
  const play = () => {
    if (timer) { stop(); return }
    playBtn?.setAttribute('aria-pressed', 'true')
    if (step === N - 1) go(0)
    timer = window.setInterval(() => { if (step >= N - 1) stop(); else go(step + 1) }, 1700)
  }

  dots.forEach((d, i) => d.addEventListener('click', () => goByClick(i)))
  prevBtn?.addEventListener('click', () => { if (step > 0) goByClick(step - 1) })
  nextBtn?.addEventListener('click', () => { if (step < N - 1) goByClick(step + 1) })
  if (reduceMotion && playBtn) playBtn.style.display = 'none'
  else playBtn?.addEventListener('click', () => { const wasPlaying = !!timer; play(); if (!wasPlaying) track('demo_play') })
  render()
})

// ── Hero self-verification ────────────────────────────────────────────────────
//
// The homepage argued that evidence is independently checkable, and then asked the
// visitor to take that on faith — an investor could read the whole page without ever
// seeing Origin refuse anything, or seeing a single claim actually verified.
//
// This recomputes the SHA-256 hash chain over the console's own audit entries, in the
// visitor's browser, with no network and no Origin server involved. It is the same
// computation /verify performs on a real exported package. The tamper button edits one
// entry and re-runs it, so the chain breaks in front of them.
//
// Honesty: these entries are the SIMULATED console's, not a customer's, and the
// caption says so. What is genuinely demonstrated is the mechanism — that altering any
// byte breaks the chain, and that checking it requires nothing of ours.
const chainRoot = document.querySelector<HTMLElement>('[data-chain-check]')
if (chainRoot && window.crypto?.subtle) {
  const out = chainRoot.querySelector<HTMLElement>('[data-chain-out]')
  const runBtn = chainRoot.querySelector<HTMLButtonElement>('[data-chain-run]')
  const tamperBtn = chainRoot.querySelector<HTMLButtonElement>('[data-chain-tamper]')
  // The tamper has to happen to the record the reader is LOOKING AT. Editing an in-memory
  // clone (what this did before) produced a red TAMPER verdict over a visibly unchanged
  // audit trail — a reviewer clicking "Alter one entry" saw nothing move and was asked to
  // take the mismatch on faith. On a page whose product is "verify it yourself", that is a
  // one-click refutation. So: mutate the DOM, then re-read the DOM to build the chain.
  const logItems = Array.from(document.querySelectorAll<HTMLElement>('.log li'))
  const pristineHTML = logItems.map((li) => li.innerHTML)
  const readRows = (): string[] =>
    logItems.map((li) => (li.textContent || '').replace(/\s+/g, ' ').trim())
  // Captured once, before any edit: the chain as it was sealed when the record was written.
  const sealedRows = readRows()
  const TAMPER_AT = 2 // the "Approved · payments on-call" entry
  let tampered = false

  const applyTamper = () => {
    const li = logItems[TAMPER_AT]
    if (!li) return
    li.innerHTML = tampered
      ? pristineHTML[TAMPER_AT].replace('Approved', 'Approved (altered)')
      : pristineHTML[TAMPER_AT]
    li.classList.toggle('log--altered', tampered)
  }

  const sha256 = async (text: string): Promise<string> => {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
    return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('')
  }

  // Same shape as the real chain: each link digests the previous hash plus this entry,
  // so one altered byte changes every hash after it.
  const buildChain = async (rows: string[]): Promise<string[]> => {
    const hashes: string[] = []
    let prev = ''
    for (const row of rows) { prev = await sha256(`${prev}|${row}`); hashes.push(prev) }
    return hashes
  }

  const render = (msg: string, state: 'ok' | 'bad' | 'busy') => {
    if (!out) return
    out.textContent = msg
    out.dataset.state = state
  }

  const verify = async () => {
    render('Recomputing…', 'busy')
    const sealed = await buildChain(sealedRows)        // what was sealed when written
    const recomputed = await buildChain(readRows())    // what the bytes on screen say now
    const bad = recomputed.findIndex((h, i) => h !== sealed[i])
    if (bad === -1) {
      render(`chain intact · ${sealed.length}/${sealed.length} links verified · head ${sealed[sealed.length - 1].slice(0, 12)}…`, 'ok')
    } else {
      render(`TAMPER at entry ${bad + 1} — recomputed ${recomputed[bad].slice(0, 12)}… ≠ sealed ${sealed[bad].slice(0, 12)}…`, 'bad')
    }
  }

  runBtn?.addEventListener('click', () => { void verify(); track('hero_chain_verify') })
  tamperBtn?.addEventListener('click', () => {
    tampered = !tampered
    applyTamper()
    if (tamperBtn) tamperBtn.textContent = tampered ? 'Restore the record' : 'Alter one entry'
    void verify()
    track('hero_chain_tamper')
  })
}

/**
 * Gate freshness strip.
 *
 * The repo already generates public/trust/gates-summary.json on every `make gates-all`,
 * and /trust renders the full scoreboard from it. The home page said nothing — so the
 * cheapest credibility signal available was sitting in a file nobody visiting the front
 * door would ever open.
 *
 * A local snapshot uses the same 14-day staleness rule /trust uses, deliberately: two different
 * definitions of "fresh" on one site is how a trust page starts lying. A release stamp does not decay. If the summary is missing, or
 * its date will not parse, the strip stays hidden — an undated number is worse than no
 * number on a page whose whole argument is that its claims are checkable.
 */
{
  const el = document.getElementById('gates-freshness')
  if (el) {
    void (async () => {
      try {
        const res = await fetch('/trust/gates-summary.json', { cache: 'no-store' })
        if (!res.ok) return
        const data = (await res.json()) as {
          generated_at?: string
          all_green?: boolean
          suites?: { result: string }[]
          commit?: string
          tracked_clean?: boolean
          source?: string
          run_url?: string
        }
        const when = stampDate(data.generated_at)
        const sha = /^[0-9a-f]{7,40}$/.test(data.commit ?? '') ? (data.commit ?? '').slice(0, 7) : ''
        // A release build (deploy-origin-web.yml) runs gates-all at the deployed commit
        // and stamps source/commit/run_url. Anything else is a local run.
        const release = data.source === 'release' && sha !== ''
        const runUrl =
          release && /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/actions\/runs\/\d+$/.test(data.run_url ?? '') ? data.run_url : ''
        // Name a local run's commit only when the tree was clean, so the sha actually
        // identifies the code that was tested.
        const commit = data.tracked_clean === true ? sha : ''
        const ageDays = (Date.now() - Date.parse(data.generated_at ?? '')) / 86_400_000
        if (!Number.isFinite(ageDays) || !when) return
        const suites = data.suites?.length ?? 0
        const passing = data.suites?.filter((s) => s.result === 'PASS').length ?? 0
        const stale = ageDays > 14

        // A local run's status; a release stamp below states its own.
        const status = stale
          ? `<span class="gatesfresh__stale">snapshot from ${when} — stale</span>`
          : data.all_green
            ? `<span class="gatesfresh__ok">${passing}/${suites} suites green</span>`
            : `<span class="gatesfresh__stale">${passing}/${suites} suites passing</span>`

        // A release stamp names its build and does not decay (src/shared/gateStamp.ts); /trust draws the same.
        const built = releaseStamp(sha, when, data.suites ?? [], data.all_green)
        el.innerHTML = release
          ? `<b${built.passed ? '' : ' style="color:var(--danger)"'}>${built.html}</b>` +
            (runUrl ? `<span><a href="${runUrl}">Actions run &#8599;</a></span>` : '') +
            `<a href="/trust">See the full scoreboard &rarr;</a>`
          : `<b>Local gate run ${when}${commit ? ` at <code>${commit}</code>` : ''}</b>` +
            `<span>${status}</span>` +
            `<span>re-run with <code>make gates-all</code> · CI runs its own checks on pushes to main</span>` +
            `<a href="/trust">See the full scoreboard &rarr;</a>`
        el.hidden = false
      } catch {
        /* leave the strip hidden — never render an undated claim */
      }
    })()
  }
}
