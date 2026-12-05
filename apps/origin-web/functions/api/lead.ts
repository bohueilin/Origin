// Cloudflare Pages Function — POST /api/lead
//
// Captures a demo/pilot lead. Two INDEPENDENT outcomes, reported separately:
//
//   stored     the row is in `public.leads`, which is what the admin queue reads
//   delivered  a human was notified via webhook or email
//
// They used to be one flag. The handler forwarded to a channel and returned
// `{ delivered: true }` with nothing written anywhere — a live self-test sent an
// email and left the admin queue empty. An emailed lead is not a queue you can
// work, and "delivered" was quietly standing in for "received". Persistence now
// runs first and does not depend on delivery; delivery does not depend on it.
//
// Configure via the Pages project → Settings → Env vars:
//   INSFORGE_BASE_URL + INSFORGE_API_KEY   persist to the leads table (server-only)
//   LEAD_WEBHOOK_URL                       Slack/Discord-compatible incoming webhook
//   RESEND_API_KEY + LEAD_TO_EMAIL [+ LEAD_FROM_EMAIL]   send email via Resend
//
// Degrades gracefully in every direction: with nothing configured it returns
// stored:false + delivered:false and the client falls back to composing a mailto:,
// so demand is never silently dropped. Admission fails closed on a database outage;
// the browser retains its email-composition fallback. Same file-based-routing dir as the InsForge Deno functions, but this is the
// only Pages-routable handler (scoped by public/_routes.json to /api/*).

import { admitLead } from '../../server/leadAdmission.ts'

interface LeadEnv {
  LEAD_WEBHOOK_URL?: string
  RESEND_API_KEY?: string
  LEAD_TO_EMAIL?: string
  LEAD_FROM_EMAIL?: string
  INSFORGE_BASE_URL?: string
  INSFORGE_API_KEY?: string
}

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/
export const MAX_LEAD_BODY_BYTES = 16 * 1024

// Mirrors the CHECK constraints in migrations/20260804023516_admin-portal-schema.sql.
// Postgres REJECTS an over-long value rather than truncating it, so clipping here is
// what keeps a verbose visitor from silently losing their request.
const COL_MAX = { name: 200, email: 320, company: 200, blocker: 8000, intent: 40, cta_source: 120, page_path: 200 } as const

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  })

async function boundedJson(request: Request): Promise<Record<string, unknown> | null> {
  const declared = Number(request.headers.get('content-length'))
  if (Number.isFinite(declared) && declared > MAX_LEAD_BODY_BYTES) throw new RangeError('too_large')
  const reader = request.body?.getReader()
  if (!reader) return null
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > MAX_LEAD_BODY_BYTES) throw new RangeError('too_large')
    chunks.push(value)
  }
  const raw = new TextDecoder().decode(chunks.length === 1 ? chunks[0] : (() => { const out = new Uint8Array(size); let at = 0; for (const c of chunks) { out.set(c, at); at += c.length } return out })())
  const value: unknown = JSON.parse(raw)
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null
}

/**
 * Write the lead to `public.leads` with the server-side admin key.
 *
 * Deliberately NOT written from the browser with the anon key: the table grants no
 * client INSERT, so the only writer is this handler — which means the row is always
 * server-validated and clipped, and an anon caller cannot inject rows directly.
 *
 * Best-effort by contract: never throws, never surfaces the key or the upstream body.
 * A false return means "not stored", which the caller reports honestly rather than
 * turning into a 500 in front of the visitor.
 */
async function storeLead(row: Record<string, string>, env: LeadEnv, signal: AbortSignal): Promise<boolean> {
  if (!env.INSFORGE_BASE_URL || !env.INSFORGE_API_KEY) return false
  const base = env.INSFORGE_BASE_URL.replace(/\/+$/, '')
  try {
    const r = await fetch(`${base}/api/database/records/leads`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${env.INSFORGE_API_KEY}`,
        prefer: 'return=representation',
      },
      // The data API takes an array body even for a single row. `id`, `created_at`
      // and `status` are database-managed and rejected if sent.
      body: JSON.stringify([row]),
      signal,
    })
    if (!r.ok) console.error(`[lead] store ${r.status} ${r.statusText}`)
    return r.ok
  } catch (err) {
    console.error('[lead] store failed:', err)
    return false
  }
}

// Slack reads <!channel> and <@id> as mentions and & as an entity; a zero-width space after
// @ stops "@everyone" pinging on Discord. Belt and braces with allowed_mentions below.
const escapeMarkup = (value: string): string => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const escapeChat = (value: string): string => escapeMarkup(value).replace(/@/g, '@\u200b')

// The dialog gives up at 10 s. One deadline from entry covers admission and the store, webhook
// and email calls, so the answer always comes first; a call cut off by it counts as failed.
const LEAD_DEADLINE_MS = 8000

export const onRequestPost = async (ctx: { request: Request; env: LeadEnv }): Promise<Response> => {
  const deadline = new AbortController()
  const timer = setTimeout(() => deadline.abort(), LEAD_DEADLINE_MS)
  try { return await handleLead(ctx, deadline.signal) } finally { clearTimeout(timer) }
}

async function handleLead(ctx: { request: Request; env: LeadEnv }, signal: AbortSignal): Promise<Response> {
  const { request, env } = ctx

  // A plain HTML form on another site can post text/plain with no preflight; the site's own
  // dialog always sends JSON. Browsers send Origin on every POST, so a different one is a
  // cross-site post. Compared with the request's own origin so www and preview hosts work.
  const type = (request.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase()
  if (type !== 'application/json') return json({ ok: false, error: 'unsupported_media_type' }, 415)
  const origin = request.headers.get('origin')
  if (origin !== null && origin !== new URL(request.url).origin) return json({ ok: false, error: 'forbidden_origin' }, 403)

  let data: Record<string, unknown> | null
  try {
    data = await boundedJson(request)
  } catch (error) {
    if (error instanceof RangeError) return json({ ok: false, error: 'body_too_large' }, 413)
    return json({ ok: false, error: 'bad_json' }, 400)
  }
  if (!data) {
    return json({ ok: false, error: 'bad_json' }, 400)
  }

  const field = (key: string): string => typeof data[key] === 'string' ? data[key] as string : ''

  // Honeypot: a filled hidden field means a bot — accept silently, deliver nothing.
  if (field('company_website').trim() !== '') {
    return json({ ok: true, stored: false, delivered: false, suppressed: true })
  }

  const name = field('name').trim()
  const email = field('email').trim()
  if (!name || !EMAIL_RE.test(email)) return json({ ok: false, error: 'invalid' }, 422)

  const admission = await admitLead(request, env, signal)
  if (!admission.allowed) {
    const response = json({ ok: false, error: admission.status === 429 ? 'rate_limited' : 'admission_unavailable' }, admission.status)
    response.headers.set('retry-after', String(admission.retryAfter))
    return response
  }

  const intent = (field('intent') || 'demo').slice(0, 40)
  const clip = (k: string, n: number) => field(k).slice(0, n)
  // Escaped for the chat webhook only; the Resend e-mail is plain text.
  const lines = (chat: boolean) => { const esc = chat ? escapeChat : (v: string) => v; return [
    `New Origin lead — ${esc(intent)}`,
    `Name: ${esc(name)}`,
    // The validated address keeps its @ so it can be copied; it holds no space or mention.
    `Email: ${chat ? escapeMarkup(email) : email}`,
    `Company: ${esc(clip('company', 200))}`,
    `Role: ${esc(clip('role', 100))}`,
    `Agent: ${esc(clip('agent', 400))}`,
    `Touches: ${esc(clip('touches', 300))}`,
    `Blocker: ${esc(clip('blocker', 600))}`,
    `Signs off: ${esc(clip('signoff', 200))}`,
    `Workaround: ${esc(clip('workaround', 200))}`,
    `Urgency: ${esc(clip('urgency', 200))}`,
    `Source: ${esc(clip('cta_source', 80))} · ${esc(clip('page_path', 120))} · role_path=${esc(clip('role_path', 40))} · ${esc(clip('opened_at', 40))}`,
  ].join('\n') }
  const text = lines(false)

  // The queue is the system of record; notification is a courtesy on top of it, and a broken
  // courtesy must not cost us the request. The two run side by side under the one deadline,
  // so a hung store cannot use up the notification's time, nor a hung notification the store's.
  const [stored, delivered] = await Promise.all([storeLead(
    {
      name: name.slice(0, COL_MAX.name),
      email: email.slice(0, COL_MAX.email),
      company: clip('company', COL_MAX.company),
      blocker: clip('blocker', COL_MAX.blocker),
      intent: intent.slice(0, COL_MAX.intent),
      cta_source: clip('cta_source', COL_MAX.cta_source),
      page_path: clip('page_path', COL_MAX.page_path),
    },
    env,
    signal,
  ), notify()])

  return json({ ok: true, stored, delivered })

  async function notify(): Promise<boolean> {
    try {
      if (env.LEAD_WEBHOOK_URL) {
        // `text` is the Slack field, `content` is the Discord field — send both;
        // each service ignores the key it doesn't use. Discord pings no one with parse [].
        const chat = lines(true)
        const r = await fetch(env.LEAD_WEBHOOK_URL, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ text: chat, content: chat, allowed_mentions: { parse: [] } }),
          signal,
        })
        return r.ok
      } else if (env.RESEND_API_KEY && env.LEAD_TO_EMAIL) {
        const r = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            authorization: `Bearer ${env.RESEND_API_KEY}`,
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            from: env.LEAD_FROM_EMAIL || 'Origin <onboarding@resend.dev>',
            to: [env.LEAD_TO_EMAIL],
            reply_to: email,
            subject: `Origin lead — ${intent}`,
            text,
          }),
          signal,
        })
        return r.ok
      }
    } catch { /* a failed or cut-off call counts as not delivered */ }
    return false
  }
}

// Friendly response for accidental GETs / health checks.
export const onRequestGet = (): Response =>
  json({ ok: true, service: 'origin-lead', method: 'POST only' })

export const onRequestHead = (): Response => new Response(null, { status: 200, headers: { 'cache-control': 'no-store' } })
