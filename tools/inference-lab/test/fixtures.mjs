// Shared test fixtures: manifests built from config.example.json, a recording fake fetch and
// canned provider responses. No test needs a network, a provider account or a real key.
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildManifest } from '../lib/record.mjs'
import { canonical, sha256 } from '../lib/oracle.mjs'
import { runExperiment } from '../run.mjs'

export const CONFIG = JSON.parse(readFileSync(new URL('../config.example.json', import.meta.url), 'utf8'))
// A stand-in credential: not a real key, and not shaped like one.
export const CREDENTIAL = 'inference-lab-test-credential'
export const tempDir = (name) => mkdtempSync(join(tmpdir(), `inference-lab-${name}-`))

export function mockManifest(edit = (pilot) => pilot) {
  return buildManifest({ ...CONFIG, pilots: { test: edit(structuredClone(CONFIG.pilots['mock-example'])) } }, 'test')
}

/** A live manifest with one Fireworks model and every eligibility item marked confirmed (tests only). */
export function liveManifest({ batteries = ['support'], repeats = 1, model = {}, limits = {}, confirm = true } = {}) {
  const pilot = structuredClone(CONFIG.pilots['fireworks-t0'])
  const fw = pilot.models.find((m) => m.label === 'deepseek-v4p1-flash-spot')
  if (confirm) for (const key of Object.keys(fw.eligibility)) fw.eligibility[key] = 'confirmed'
  Object.assign(fw, model)
  return buildManifest({ ...CONFIG, pilots: { test: { ...pilot, batteries, repeats, models: [fw], limits: { ...pilot.limits, ...limits } } } }, 'test')
}

/** A fetch that answers with steps (functions returning a Response; the last repeats) and records requests. */
export function fakeFetch(...steps) {
  const calls = []
  const fetch = async (url, init) => {
    calls.push({ url, body: JSON.parse(Buffer.from(init.body).toString('utf8')), headers: init.headers })
    return steps[Math.min(calls.length, steps.length) - 1](calls.at(-1))
  }
  return { fetch, calls }
}

export const completion = (content, { usage = { prompt_tokens: 300, completion_tokens: 7, total_tokens: 307 }, finish = 'stop' } = {}) => () =>
  new Response(JSON.stringify({ id: 'c', object: 'chat.completion', model: 'accounts/fireworks/models/deepseek-v4p1-flash', choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: finish }], ...(usage === null ? {} : { usage }) }), { status: 200, headers: { 'content-type': 'application/json' } })

export const httpError = (status, headers = {}) => () => new Response(JSON.stringify({ error: { message: `status ${status}` } }), { status, headers: { 'content-type': 'application/json', ...headers } })

export const thrown = (name) => () => { throw name === 'TimeoutError' ? new DOMException('timed out', 'TimeoutError') : new TypeError('fetch failed') }

/** Runs a live manifest against a fake fetch, claiming in a temporary state directory; sleeps are recorded, not waited. */
export async function runLive(manifest, fetch, extra = {}) {
  const sleeps = []
  const options = {
    manifest, approvedSha256: sha256(canonical(manifest)), outDir: extra.outDir ?? tempDir('live'), stateDir: extra.stateDir ?? tempDir('state'), mode: 'live', env: { FIREWORKS_API_KEY: CREDENTIAL },
    approveSpendUsd: manifest.inputs.pilot.limits.spend_ceiling_usd, fetchImpl: fetch, sleep: async (ms) => { sleeps.push(ms) }, ...extra,
  }
  const result = await runExperiment(options)
  return { ...result, sleeps, stateDir: options.stateDir }
}
