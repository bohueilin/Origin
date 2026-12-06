// Contract for POST /api/lead.
//
// WHY THIS FILE EXISTS. Until now the handler forwarded a lead to a webhook or to
// Resend and returned `{ delivered: true }` — with nothing written to the database.
// A live self-test proved it: the request succeeded, the email went out, and the
// admin queue stayed empty. "Delivered" meant "someone got an email", which is not
// the same as "the request is in the system", and an emailed lead is not a queue
// you can work. These tests pin the stronger contract:
//
//   1. Every valid lead is PERSISTED, and persistence is independent of delivery.
//   2. A failing/absent notification channel must never lose the row.
//   3. A failing database must never 500 the visitor's form.
//   4. The response reports the two outcomes SEPARATELY, so the site can stop
//      claiming success it did not achieve.
//
// Written before the implementation; expected to fail against the current handler.

import { describe, expect, test, vi, afterEach } from 'vitest'
import { onRequestGet, onRequestHead, onRequestPost, MAX_LEAD_BODY_BYTES } from './lead.ts'

// Persistence/delivery contracts begin after admission. The complete handler's
// real admission path is exercised separately in lead-rate-limit.test.ts.
vi.mock('../../server/leadAdmission.ts', () => ({ admitLead: async () => ({ allowed: true }) }))

interface Env {
  LEAD_WEBHOOK_URL?: string
  RESEND_API_KEY?: string
  LEAD_TO_EMAIL?: string
  LEAD_FROM_EMAIL?: string
  INSFORGE_BASE_URL?: string
  INSFORGE_API_KEY?: string
}

const DB_ENV: Env = { INSFORGE_BASE_URL: 'https://proj.insforge.app', INSFORGE_API_KEY: 'ins_test_key' }

const VALID = {
  name: 'Dana Reeve',
  email: 'dana@acme.example',
  company: 'Acme Robotics',
  blocker: 'Security review keeps bouncing our agent.',
  intent: 'review',
  cta_source: 'hero',
  page_path: '/',
}

function post(body: unknown, env: Env): Promise<Response> {
  const request = new Request('https://origin-physical-ai.pages.dev/api/lead', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  return onRequestPost({ request, env })
}

/** Every fetch call the handler made whose URL points at the InsForge data API. */
function dbCalls(spy: ReturnType<typeof vi.fn>): Array<{ url: string; init: RequestInit }> {
  return spy.mock.calls
    .map(([url, init]) => ({ url: String(url), init: (init ?? {}) as RequestInit }))
    .filter((c) => c.url.includes('/api/database/records/'))
}

afterEach(() => { vi.unstubAllGlobals() })

describe('POST /api/lead — persistence', () => {
  test('writes the lead to the leads table even with no notification channel configured', async () => {
    const fetchSpy = vi.fn(async () => new Response(JSON.stringify([{ id: 'row-1' }]), { status: 201 }))
    vi.stubGlobal('fetch', fetchSpy)

    const res = await post(VALID, DB_ENV)
    const body = (await res.json()) as { ok: boolean; stored: boolean; delivered: boolean }

    expect(res.status).toBe(200)
    expect(body.ok).toBe(true)
    expect(body.stored).toBe(true)
    // No webhook and no Resend key: nothing was emailed, and the response must say so
    // rather than reporting a success it did not achieve.
    expect(body.delivered).toBe(false)

    const calls = dbCalls(fetchSpy)
    expect(calls).toHaveLength(1)
    expect(calls[0].url).toBe('https://proj.insforge.app/api/database/records/leads')
    expect(calls[0].init.method).toBe('POST')
    const headers = calls[0].init.headers as Record<string, string>
    expect(headers.authorization).toBe('Bearer ins_test_key')

    // The data API takes an ARRAY body, and reserved columns must not be sent.
    const rows = JSON.parse(String(calls[0].init.body)) as Record<string, unknown>[]
    expect(Array.isArray(rows)).toBe(true)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      name: 'Dana Reeve',
      email: 'dana@acme.example',
      company: 'Acme Robotics',
      blocker: 'Security review keeps bouncing our agent.',
      intent: 'review',
      cta_source: 'hero',
      page_path: '/',
    })
    expect(rows[0]).not.toHaveProperty('id')
    expect(rows[0]).not.toHaveProperty('created_at')
    expect(rows[0]).not.toHaveProperty('status')
  })

  test('persists the lead even when the notification channel fails', async () => {
    // The regression this guards: a dead webhook used to mean the lead existed
    // nowhere at all.
    const fetchSpy = vi.fn(async (url: unknown) =>
      String(url).includes('/api/database/records/')
        ? new Response(JSON.stringify([{ id: 'row-2' }]), { status: 201 })
        : new Response('gone', { status: 500 }),
    )
    vi.stubGlobal('fetch', fetchSpy)

    const res = await post(VALID, { ...DB_ENV, LEAD_WEBHOOK_URL: 'https://hooks.example/dead' })
    const body = (await res.json()) as { ok: boolean; stored: boolean; delivered: boolean }

    expect(body.stored).toBe(true)
    expect(body.delivered).toBe(false)
    expect(dbCalls(fetchSpy)).toHaveLength(1)
  })

  test('a database outage still returns 200 so the visitor never sees a broken form', async () => {
    const fetchSpy = vi.fn(async (url: unknown) =>
      String(url).includes('/api/database/records/')
        ? new Response('nope', { status: 503 })
        : new Response('ok', { status: 200 }),
    )
    vi.stubGlobal('fetch', fetchSpy)

    const res = await post(VALID, { ...DB_ENV, LEAD_WEBHOOK_URL: 'https://hooks.example/live' })
    const body = (await res.json()) as { ok: boolean; stored: boolean; delivered: boolean }

    expect(res.status).toBe(200)
    expect(body.ok).toBe(true)
    expect(body.stored).toBe(false)
    expect(body.delivered).toBe(true)
  })

  test('a thrown fetch is contained — no 500, and delivery is still attempted', async () => {
    const fetchSpy = vi.fn(async (url: unknown) => {
      if (String(url).includes('/api/database/records/')) throw new Error('network down')
      return new Response('ok', { status: 200 })
    })
    vi.stubGlobal('fetch', fetchSpy)

    const res = await post(VALID, { ...DB_ENV, LEAD_WEBHOOK_URL: 'https://hooks.example/live' })
    const body = (await res.json()) as { ok: boolean; stored: boolean; delivered: boolean }

    expect(res.status).toBe(200)
    expect(body.stored).toBe(false)
    expect(body.delivered).toBe(true)
  })

  test('with InsForge unconfigured the handler degrades instead of failing', async () => {
    const fetchSpy = vi.fn(async () => new Response('ok', { status: 200 }))
    vi.stubGlobal('fetch', fetchSpy)

    const res = await post(VALID, { LEAD_WEBHOOK_URL: 'https://hooks.example/live' })
    const body = (await res.json()) as { ok: boolean; stored: boolean; delivered: boolean }

    expect(res.status).toBe(200)
    expect(body.stored).toBe(false)
    expect(body.delivered).toBe(true)
    expect(dbCalls(fetchSpy)).toHaveLength(0)
  })
})

describe('POST /api/lead — validation still holds', () => {
  test('rejects declared and streamed oversized bodies before outbound work', async () => {
    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)
    const declared = new Request('https://origin.test/api/lead', { method: 'POST', headers: { 'content-type': 'application/json', 'content-length': String(MAX_LEAD_BODY_BYTES + 1) }, body: '{}' })
    expect((await onRequestPost({ request: declared, env: DB_ENV })).status).toBe(413)
    const streamed = new Request('https://origin.test/api/lead', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...VALID, blocker: 'x'.repeat(MAX_LEAD_BODY_BYTES) }) })
    expect((await onRequestPost({ request: streamed, env: DB_ENV })).status).toBe(413)
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  test('GET and HEAD remain benign public lead probes', async () => {
    expect(onRequestGet().status).toBe(200)
    const head = onRequestHead()
    expect(head.status).toBe(200)
    expect(await head.text()).toBe('')
  })
  test('the honeypot is accepted silently and writes nothing', async () => {
    const fetchSpy = vi.fn(async () => new Response('ok', { status: 200 }))
    vi.stubGlobal('fetch', fetchSpy)

    const res = await post({ ...VALID, company_website: 'http://spam.example' }, DB_ENV)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true, stored: false, delivered: false, suppressed: true })
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  test('an invalid email is rejected and writes nothing', async () => {
    const fetchSpy = vi.fn(async () => new Response('ok', { status: 200 }))
    vi.stubGlobal('fetch', fetchSpy)

    const res = await post({ ...VALID, email: 'not-an-email' }, DB_ENV)
    expect(res.status).toBe(422)
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  test('oversized free text is clipped to the column limits before it reaches the database', async () => {
    const fetchSpy = vi.fn(async () => new Response(JSON.stringify([{ id: 'row-3' }]), { status: 201 }))
    vi.stubGlobal('fetch', fetchSpy)

    await post({ ...VALID, company: 'C'.repeat(500), blocker: 'B'.repeat(9_000) }, DB_ENV)

    const rows = JSON.parse(String(dbCalls(fetchSpy)[0].init.body)) as Record<string, string>[]
    // Matches the CHECK constraints in migrations/20260804023516_admin-portal-schema.sql:
    // company <= 200, blocker <= 8000. Exceeding them would make Postgres reject the
    // row, which is exactly the silent loss these tests exist to prevent.
    expect(rows[0].company.length).toBe(200)
    expect(rows[0].blocker.length).toBe(8000)
  })
})

// Release 8, M7 (SS-08): a third-party page could post a text/plain form with no preflight,
// and the visitor's words reached the owner's channel unescaped.
describe('POST /api/lead — cross-site and mention hardening', () => {
  const SITE = 'https://origin-physical-ai.pages.dev/api/lead'
  const raw = (headers: Record<string, string>, body: unknown = VALID) =>
    onRequestPost({ request: new Request(SITE, { method: 'POST', headers, body: JSON.stringify(body) }), env: { ...DB_ENV, LEAD_WEBHOOK_URL: 'https://hooks.example/live' } })

  test('a text/plain POST is refused with 415 before any upstream call', async () => {
    const fetchSpy = vi.fn(async () => new Response('ok', { status: 200 }))
    vi.stubGlobal('fetch', fetchSpy)
    const res = await raw({ 'content-type': 'text/plain;charset=UTF-8' })
    expect(res.status).toBe(415)
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  test('a POST from another origin is refused with 403 before any upstream call', async () => {
    const fetchSpy = vi.fn(async () => new Response('ok', { status: 200 }))
    vi.stubGlobal('fetch', fetchSpy)
    const res = await raw({ 'content-type': 'application/json', origin: 'https://evil.example' })
    expect(res.status).toBe(403)
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  test('mentions cannot ping: allowed_mentions parses nothing and <, > and & are escaped', async () => {
    const fetchSpy = vi.fn(async (_url: unknown, _init?: RequestInit) => new Response('ok', { status: 200 }))
    vi.stubGlobal('fetch', fetchSpy)
    const res = await raw({ 'content-type': 'application/json', origin: 'https://origin-physical-ai.pages.dev' },
      { ...VALID, name: '@everyone <!channel>', blocker: 'Tom & Jerry <b>' })
    expect((await res.json() as { ok: boolean }).ok).toBe(true)
    const hook = fetchSpy.mock.calls.map(([url, init]) => ({ url: String(url), init: init as RequestInit })).find((c) => c.url === 'https://hooks.example/live')
    const sent = JSON.parse(String(hook?.init.body)) as { text: string; content: string; allowed_mentions: { parse: unknown[] } }
    expect(sent.allowed_mentions.parse).toEqual([])
    for (const text of [sent.text, sent.content]) {
      expect(text).not.toMatch(/<!channel>|@everyone|<b>/)
      expect(text).toContain('&lt;!channel&gt;')
      expect(text).toContain('Tom &amp; Jerry &lt;b&gt;')
      // The validated address stays copyable.
      expect(text).toContain('Email: dana@acme.example')
    }
  })

  test('a same-origin JSON POST is still accepted', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify([{ id: 'row-4' }]), { status: 201 })))
    const res = await raw({ 'content-type': 'application/json; charset=utf-8', origin: 'https://origin-physical-ai.pages.dev' })
    expect(res.status).toBe(200)
    expect((await res.json() as { ok: boolean }).ok).toBe(true)
  })
})

// Release 8, M7 follow-up (W16): one 8 s deadline from handler entry, so the handler answers
// before the dialog's 10 s limit. A hung upstream call counts as not stored or not delivered.
// The mocks behave as fetch does: they reject at once on a signal that has already aborted, and
// reject when it aborts later; a hung call never answers, any other answers at once.
describe('POST /api/lead — one server-side deadline', () => {
  const like = (init: RequestInit | undefined, answer?: () => Response) => new Promise<Response>((resolve, reject) => {
    const signal = init?.signal
    if (signal?.aborted) return reject(signal.reason)
    signal?.addEventListener('abort', () => reject(signal.reason), { once: true })
    if (answer) resolve(answer())
  })
  const hang = (init?: RequestInit) => like(init)
  afterEach(() => { vi.useRealTimers() })

  // The store and the notification run side by side, so a hung store cannot use up the
  // notification's time: the request still reaches a person.
  test('a store call that never answers: stored false, delivered true, answered within 8.5 s', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    vi.stubGlobal('fetch', vi.fn(async (url: unknown, init?: RequestInit) =>
      String(url).includes('/api/database/records/') ? hang(init) : like(init, () => new Response('ok', { status: 200 }))))
    const { body, elapsed } = await answered(post(VALID, { ...DB_ENV, LEAD_WEBHOOK_URL: 'https://hooks.example/live' }))
    expect(body).toEqual({ ok: true, stored: false, delivered: true })
    expect(elapsed).toBeLessThanOrEqual(8500)
  })

  test('a webhook call that never answers: delivered false, answered within 8.5 s', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    vi.stubGlobal('fetch', vi.fn(async (url: unknown, init?: RequestInit) =>
      String(url) === 'https://hooks.example/live' ? hang(init) : like(init, () => new Response(JSON.stringify([{ id: 'row-5' }]), { status: 201 }))))
    const { body, elapsed } = await answered(post(VALID, { ...DB_ENV, LEAD_WEBHOOK_URL: 'https://hooks.example/live' }))
    expect(body).toEqual({ ok: true, stored: true, delivered: false })
    expect(elapsed).toBeLessThanOrEqual(8500)
  })
})

describe('POST /api/lead — the Origin header', () => {
  const send = (headers: Record<string, string>) => onRequestPost({
    request: new Request('https://origin-physical-ai.pages.dev/api/lead', { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(VALID) }),
    env: DB_ENV,
  })

  test('no Origin header goes on to the other checks and is stored', async () => {
    const fetchSpy = vi.fn(async () => new Response(JSON.stringify([{ id: 'row-6' }]), { status: 201 }))
    vi.stubGlobal('fetch', fetchSpy)
    const res = await send({})
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true, stored: true, delivered: false })
    expect(dbCalls(fetchSpy)).toHaveLength(1)
  })

  test('Origin: null is refused with 403 and makes no upstream call', async () => {
    const fetchSpy = vi.fn(async () => new Response('ok', { status: 200 }))
    vi.stubGlobal('fetch', fetchSpy)
    const res = await send({ origin: 'null' })
    expect(res.status).toBe(403)
    expect(fetchSpy).not.toHaveBeenCalled()
  })
})

/** Advance the fake clock in 100 ms steps, yielding to real work between steps, until the
 *  handler answers; returns its body and the fake time it took. Gives up after 10 s. */
async function answered(pending: Promise<Response>): Promise<{ body: unknown; elapsed: number }> {
  const start = Date.now()
  let res: Response | undefined
  void pending.then((r) => { res = r })
  for (let i = 0; i < 100 && !res; i++) {
    await vi.advanceTimersByTimeAsync(100)
    await new Promise((resolve) => setImmediate(resolve))
  }
  if (!res) throw new Error('no answer within 10 s')
  return { body: await res.json(), elapsed: Date.now() - start }
}
