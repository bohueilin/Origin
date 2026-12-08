import { afterEach, describe, expect, it, vi } from 'vitest'
import { onRequestPost } from './lead.ts'

const env = { INSFORGE_BASE_URL: 'https://test.insforge.app', INSFORGE_API_KEY: 'server-only-test-key', LEAD_WEBHOOK_URL: 'https://notify.example/hook' }
const post = (headers: Record<string, string> = { 'cf-connecting-ip': '203.0.113.5' }, config = env) => onRequestPost({ env: config, request: new Request('https://origin.test/api/lead', { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify({ name: 'Test', email: 'test@example.test' }) }) })
afterEach(() => vi.unstubAllGlobals())

describe('lead admission before persistence and notification', () => {
  it('returns 429 with retry time and performs no side effects on denial', async () => {
    const fetch = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => Response.json({ allowed: false, retry_after: 420 }))
    vi.stubGlobal('fetch', fetch)
    const result = await post()
    expect(result.status).toBe(429)
    expect(result.headers.get('retry-after')).toBe('420')
    expect(await result.json()).toEqual({ ok: false, error: 'rate_limited' })
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(fetch.mock.calls[0][0]).toBe(`${env.INSFORGE_BASE_URL}/api/database/rpc/admit_origin_lead`)
  })
  it('sends an HMAC identifier, never a raw address or spoofable forwarded header', async () => {
    const fetch = vi.fn(async (url: RequestInfo | URL, _init?: RequestInit) => String(url).includes('/rpc/') ? Response.json({ allowed: true, retry_after: 0 }) : Response.json([]))
    vi.stubGlobal('fetch', fetch)
    expect((await post({ 'cf-connecting-ip': '203.0.113.5', 'x-forwarded-for': '198.51.100.1' })).status).toBe(200)
    const first = JSON.parse(String(fetch.mock.calls[0][1]?.body))
    expect(first).toEqual({ client_key: expect.stringMatching(/^[a-f0-9]{64}$/) })
    expect(JSON.stringify(first)).not.toContain('203.0.113.5')
    await post({ 'cf-connecting-ip': '203.0.113.5', 'x-forwarded-for': '198.51.100.2' })
    expect(JSON.parse(String(fetch.mock.calls[3][1]?.body))).toEqual(first)
    await post({ 'cf-connecting-ip': '203.0.113.6' })
    expect(JSON.parse(String(fetch.mock.calls[6][1]?.body))).not.toEqual(first)
  })
  it.each(['error', 'malformed', 'throw'])('fails closed if the shared limiter is %s', async mode => {
    const fetch = vi.fn(async () => { if (mode === 'throw') throw new Error('unavailable'); return mode === 'error' ? new Response('', { status: 503 }) : Response.json({ allowed: 'yes' }) })
    vi.stubGlobal('fetch', fetch)
    expect((await post()).status).toBe(503)
    expect(fetch).toHaveBeenCalledTimes(1)
  })
  it('fails closed without a trusted edge address or backend configuration', async () => {
    const fetch = vi.fn(); vi.stubGlobal('fetch', fetch)
    expect((await post({ 'x-forwarded-for': '203.0.113.5' })).status).toBe(503)
    expect((await post(undefined, { ...env, INSFORGE_API_KEY: '' })).status).toBe(503)
    expect(fetch).not.toHaveBeenCalled()
  })
})

// Release 8, M7 follow-up (W16): admission's own 5 s limit sits inside the handler's 8 s deadline.
describe('lead admission inside the one 8 s deadline', () => {
  afterEach(() => { vi.useRealTimers() })
  it('an admission that takes 5 s, then a store that never answers: stored false, delivered true, within 8.5 s', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    // As fetch does: reject at once on an aborted signal or when it aborts later, else answer after `ms`.
    const later = (ms: number, response: () => Response, init?: RequestInit) => new Promise<Response>((resolve, reject) => {
      const signal = init?.signal
      if (signal?.aborted) return reject(signal.reason)
      if (ms < Infinity) setTimeout(() => resolve(response()), ms)
      signal?.addEventListener('abort', () => reject(signal.reason), { once: true })
    })
    vi.stubGlobal('fetch', vi.fn((url: RequestInfo | URL, init?: RequestInit) => {
      if (String(url).includes('/rpc/')) return later(5000, () => Response.json({ allowed: true, retry_after: 0 }), init)
      if (String(url).includes('/records/')) return later(Infinity, () => Response.json([]), init)
      return later(0, () => new Response('ok'), init)
    }))
    const { body, elapsed } = await answered(post())
    expect(body).toEqual({ ok: true, stored: false, delivered: true })
    expect(elapsed).toBeLessThanOrEqual(8500)
  })
  it('a deadline that ends during admission answers as admission unavailable', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    // As fetch does: reject at once when the signal has already aborted.
    const fetch = vi.fn((_url: RequestInfo | URL, init?: RequestInit) => new Promise<Response>((_, reject) => {
      if (init?.signal?.aborted) return reject(init.signal.reason)
      init?.signal?.addEventListener('abort', () => reject(init.signal?.reason), { once: true })
    }))
    vi.stubGlobal('fetch', fetch)
    const { body, elapsed } = await answered(post())
    expect(body).toEqual({ ok: false, error: 'admission_unavailable' })
    expect(elapsed).toBeLessThanOrEqual(8500)
    // Nothing after admission ran.
    expect(fetch).toHaveBeenCalledTimes(1)
  })
})

// The fake-clock helper from lead.test.ts (a test file is not imported from another), plus a
// wait for the first fetch. That file mocks admission; here the real one hashes before it calls.
async function answered(pending: Promise<Response>): Promise<{ body: unknown; elapsed: number }> {
  const start = Date.now()
  let res: Response | undefined
  void pending.then((r) => { res = r })
  const turn = () => new Promise((resolve) => setImmediate(resolve))
  // Before its first fetch the handler does real work: it reads the body and hashes the address
  // off-thread. Hold the fake clock until that call, or a slow machine spends the fake 8 s on it.
  const giveUp = performance.now() + 4000
  while (!res && !vi.mocked(fetch).mock.calls.length && performance.now() < giveUp) await turn()
  if (!res && !vi.mocked(fetch).mock.calls.length) throw new Error('no fetch within 4 s of real time')
  for (let i = 0; i < 100 && !res; i++) {
    await vi.advanceTimersByTimeAsync(100)
    await turn()
  }
  if (!res) throw new Error('no answer within 10 s')
  return { body: await res.json(), elapsed: Date.now() - start }
}
