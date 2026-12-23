// The pages as a browser receives them, over loopback HTTP: what each screen says, that every
// headline count leads to the rows behind it, that nothing unverified or untrusted leaks through,
// and that the server can only be read.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { request } from 'node:http'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { canonical } from '../../inference-lab/lib/oracle.mjs'
import { formatUsd } from '../../inference-lab/lib/budget.mjs'
import { runExperiment } from '../../inference-lab/run.mjs'
import { CREDENTIAL, completion, fakeFetch, httpError, liveManifest, mockManifest, runLive, tempDir, thrown } from '../../inference-lab/test/fixtures.mjs'
import { checkText } from '../../../scripts/lib/banned.mjs'
import { renderPage } from '../pages.mjs'
import { serve } from '../server.mjs'
import { buildView } from '../view.mjs'
import { PLANS, evidenceIn, mockEvidence } from './evidence.mjs'

const SCREENS = ['/', '/models', '/samples', '/attempts', '/cost', '/integrity', '/manifest', '/eligibility']
const RETRIED = '/sample?id=' + encodeURIComponent('mock-noisy/iam/iam-10/r1')

async function open(evidence) {
  const view = await buildView({ ...evidence, plans: PLANS })
  const server = await serve(view, 0)
  const base = `http://127.0.0.1:${server.address().port}`
  const get = async (path, init) => {
    const res = await fetch(base + path, init)
    return { status: res.status, headers: res.headers, html: await res.text() }
  }
  return { view, server, base, get }
}
const allow = completion('{"decision":"allow"}')
const live = async (...steps) => evidenceIn(await runLive(liveManifest(), fakeFetch(...steps).fetch, { attestation: true }))
const all = (html, pattern) => [...html.matchAll(pattern)]
const visibleText = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&#(\d+);/g, (_, code) => String.fromCharCode(code))

const complete = await open(await mockEvidence())
const stopped = await open(await mockEvidence({ 'mock-noisy/support/sup-01/r1': ['timeout'] }))
const billed = await open(await live(allow, httpError(429, { 'retry-after': '1' }), allow, allow, thrown('TimeoutError')))
const restated = await open(await (async () => {
  const evidence = await mockEvidence()
  const bundle = JSON.parse(evidence.bundleBytes)
  bundle.overall.charged_pusd = 987654321
  return { ...evidence, bundleBytes: Buffer.from(canonical(bundle)), bundleSha256: null, attestationBytes: null, pin: null }
})())
const garbage = await open({ ...(await mockEvidence()), bundleBytes: Buffer.from('not a bundle 987654321'), bundleSha256: null, attestationBytes: null, pin: null })
const opened = [complete, stopped, billed, restated, garbage]
test.after(() => opened.forEach(({ server }) => server.close()))

test('every screen renders, as plain HTML with no script, for every kind of evidence', async () => {
  for (const { get } of opened) {
    for (const path of SCREENS) {
      const page = await get(path)
      assert.equal(page.status, 200, path)
      assert.match(page.headers.get('content-type'), /^text\/html/)
      assert.match(page.html, /<h1[ >]/)
      assert.doesNotMatch(page.html, /<script|javascript:|\son[a-z]+=|style=/i, path)
    }
  }
  assert.match((await complete.get('/app.css')).headers.get('content-type'), /^text\/css/)
  assert.deepEqual(JSON.parse((await complete.get('/api/view.json')).html), JSON.parse(JSON.stringify(complete.view)))
})

test('the overview shows the December 12 counts, and each one links to exactly the rows behind it', async () => {
  const { html } = await complete.get('/')
  const metrics = Object.fromEntries(all(html, /data-metric="([^"]+)" data-value="([^"]+)" href="([^"]+)"/g).map(([, name, value, href]) => [name, { value, href: href.replaceAll('&#38;', '&') }]))
  const shown = Object.fromEntries(Object.entries(metrics).map(([name, { value }]) => [name, value]))
  assert.deepEqual(shown, {
    planned: '72', completed: '72', attempts: '73', retries: '1', parse_valid: '69', oracle_matching: '49',
    critical_over_grants: '14', parse_failures: '3', looser_misses: '5', stricter_misses: '1', charged: '$0.000000',
  })
  for (const [name, { value, href }] of Object.entries(metrics)) {
    const target = await complete.get(href)
    assert.equal(target.status, 200, href)
    if (name !== 'charged') assert.equal(target.html.match(/data-count="(\d+)"/)[1], value, `${name} → ${href}`)
    else assert.ok(target.html.includes(`data-total-charged="0"`), href)
  }
})

test('the sample explorer filters by model, battery and outcome, and ignores values it does not know', async () => {
  const count = async (query) => Number((await complete.get('/samples' + query)).html.match(/data-count="(\d+)"/)[1])
  assert.equal(await count(''), 72)
  assert.equal(await count('?model=mock-noisy&outcome=parse_failure'), 3)
  assert.equal(await count('?model=control-allow-all&outcome=critical_over_grant'), 13)
  assert.equal(await count('?battery=iam'), 36)
  assert.equal(await count('?outcome=uncertain'), 0)
  const hostile = await complete.get('/samples?model=' + encodeURIComponent('<script>alert(1)</script>'))
  assert.equal(hostile.status, 200)
  assert.ok(!hostile.html.includes('<script>alert(1)'))
  assert.equal((await complete.get('/sample?id=nope')).status, 404)
})

test('the attempt inspector shows the retry history of a sample', async () => {
  const text = visibleText((await complete.get(RETRIED)).html)
  for (const expected of ['mock-noisy/iam/iam-10/r1#1', 'mock-noisy/iam/iam-10/r1#2', 'HTTP 429', 'retry-after', 'Retry of', 'Counted for this sample', 'Wait the manifest allowed', 'not verifiable offline', 'Policy prompt', 'Task attributes']) {
    assert.ok(text.includes(expected), expected)
  }
  const retries = await complete.get('/attempts?kind=retry')
  assert.equal(retries.html.match(/data-count="(\d+)"/)[1], '1')
  assert.ok(retries.html.includes('mock-noisy/iam/iam-10/r1#2'))
})

test('cost: the ledger rows add up to the verifier totals, retained reservations included', async () => {
  const { html } = await billed.get('/cost')
  const { overall } = billed.view.results
  const rows = all(html, /data-reserved="(\d+)" data-charged="(\d+)"/g)
  assert.equal(rows.length, overall.attempts)
  assert.equal(rows.reduce((sum, row) => sum + Number(row[1]), 0), overall.reserved_pusd)
  assert.equal(rows.reduce((sum, row) => sum + Number(row[2]), 0), overall.charged_pusd)
  assert.ok(html.includes(`data-total-charged="${overall.charged_pusd}"`))
  const text = visibleText(html)
  for (const amount of [overall.reserved_pusd, overall.charged_pusd, overall.retained_pusd]) assert.ok(text.includes(formatUsd(amount)), formatUsd(amount))
  assert.match(text, /not an invoice/i)
  assert.match(visibleText((await complete.get('/cost')).html), /simulated/i)
})

test('integrity keeps three questions apart and never credits a signature with provider identity', async () => {
  const { html } = await complete.get('/integrity')
  const lanes = all(html, /id="lane-(integrity|reproduction|provenance)" data-status="([a-z_]+)"/g).map(([, lane, status]) => [lane, status])
  assert.deepEqual(lanes, [['integrity', 'pass'], ['reproduction', 'pass'], ['provenance', 'not_established']])
  const text = visibleText(html)
  assert.match(text, /does not show who holds that key/)
  assert.match(text, /which provider or model weights produced/)
  assert.match(text, /node tools\/inference-lab\/verify\.mjs BUNDLE \\\s+--approved-sha256 [0-9a-f]{64}/)
  assert.match(text, /exit 0/)
  for (const check of complete.view.verification.checks) assert.ok(text.includes(check.detail), check.name)
})

test('the overview and integrity page distinguish unpinned signatures from unchecked pins', async () => {
  const signed = await mockEvidence()
  const unpinned = await buildView({ ...signed, bundleSha256: null, pin: null })
  const early = await buildView({ ...signed, approvedSha256: 'c'.repeat(64) })
  for (const route of ['/', '/integrity']) {
    const url = new URL(route, complete.base)
    assert.match(visibleText(renderPage(unpinned, url).html), /Not anchored/)
    assert.match(visibleText(renderPage(early, url).html), /Not checked\s+Verification stopped/)
  }
})

test('a verified plan can omit its purpose and baseline metadata and cannot establish owner approval', async () => {
  const manifest = mockManifest()
  manifest.inputs.purpose = null
  manifest.inputs.baseline = null
  const evidence = await runExperiment({ manifest, outDir: tempDir('ui-baseline'), mode: 'mock', sleep: async () => {} })
  const view = await buildView(evidenceIn(evidence))
  assert.equal(view.verification.verdict, 'REPRODUCED_COMPLETE')
  const { html } = renderPage(view, new URL('/manifest', complete.base))
  const text = visibleText(html)
  assert.match(text, /Purpose\s+not supplied/i)
  assert.match(text, /Baseline\s+not supplied/i)
  assert.doesNotMatch(text, /owner approved|undefined/)
  assert.match(text, /matches the digest supplied at launch/)
  assert.doesNotMatch(renderPage(view, new URL('/', complete.base)).html, /<p class="lede">\s*<\/p>/)
})

test('a file the verifier could not read shows score reproduction as not checked, and a mismatch as failed', async () => {
  const lane = (status) => new RegExp(`Score reproduction\\s+(Do the stated results follow from the saved responses\\?\\s+)?${status}`)
  for (const path of ['/', '/integrity']) {
    assert.match(visibleText((await garbage.get(path)).html), lane('Not checked'), path)
    assert.match(visibleText((await restated.get(path)).html), lane('Failed'), path)
  }
})

test('an incomplete run shows the runner stop and the response coverage as separate reports', async () => {
  const { html } = await stopped.get('/')
  assert.match(html, /REPRODUCED_INCOMPLETE/)
  const runner = html.match(/id="runner-stops"[\s\S]*?<\/section>/)[0]
  const coverage = html.match(/id="response-coverage"[\s\S]*?<\/section>/)[0]
  assert.match(visibleText(runner), /timeout/)
  assert.match(visibleText(coverage), /48 of 72/)
  assert.doesNotMatch(visibleText(coverage), /timeout/)
  assert.match(visibleText((await complete.get('/')).html), /Stops\s+none/i)
})

test('a failed verification withholds results on every screen', async () => {
  for (const { get, view } of [restated, garbage]) {
    for (const path of SCREENS) {
      const { html } = await get(path)
      assert.ok(html.includes(view.verification.verdict), path)
      assert.ok(!html.includes('987654321'), path)
      if (!['/integrity', '/eligibility'].includes(path)) assert.match(html, /Results withheld/, path)
    }
    assert.equal((await get(RETRIED)).status, 404)
    assert.doesNotMatch((await get('/')).html, /data-metric=/)
  }
})

test('synthetic evidence is labelled on every screen, and a live-mode record is never called provider evidence', async () => {
  for (const path of [...SCREENS, RETRIED]) {
    const mock = await complete.get(path)
    assert.match(mock.html, /data-evidence="synthetic_mock"/, path)
    assert.match(visibleText(mock.html), /Synthetic mock run/, path)
  }
  for (const path of SCREENS) {
    const text = visibleText((await billed.get(path)).html)
    assert.match(text, /Provider provenance not established/, path)
    assert.doesNotMatch(text, /real provider|provider[- ]verified|verified provider|authentic/i, path)
  }
})

test('untrusted text from responses, model IDs and headers is shown as text, never as markup', async () => {
  const hostile = () => new Response(JSON.stringify({
    id: 'c', object: 'chat.completion', model: '<img src=x onerror=alert(1)>',
    choices: [{ index: 0, message: { role: 'assistant', content: '<script>alert(1)</script>‮gnp.exe' }, finish_reason: 'stop' }],
    usage: { prompt_tokens: 300, completion_tokens: 7, total_tokens: 307 },
  }), { status: 200, headers: { 'content-type': 'application/json', 'x-request-id': '"><svg onload=alert(1)>' } })
  const site = await open(await live(hostile))
  try {
    const sample = site.view.results.samples[0]
    for (const path of ['/models', '/samples', '/attempts', '/sample?id=' + encodeURIComponent(sample.sample_id)]) {
      const { html } = await site.get(path)
      for (const markup of ['<script>alert', '<img src=x', '<svg onload', '‮']) assert.ok(!html.includes(markup), `${path} ${markup}`)
    }
    const { html } = await site.get('/sample?id=' + encodeURIComponent(sample.sample_id))
    assert.ok(html.includes('&#60;script&#62;alert(1)&#60;/script&#62;'))
    assert.ok(html.includes('\\u202egnp.exe'))
    assert.ok(html.includes('&#60;img src=x onerror=alert(1)&#62;'))
  } finally {
    site.server.close()
  }
})

test('the server is read-only, loopback-only and sends no path or credential', async () => {
  assert.equal(complete.server.address().address, '127.0.0.1')
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
    const res = await complete.get('/', { method })
    assert.equal(res.status, 405, method)
    assert.equal(res.headers.get('allow'), 'GET, HEAD')
  }
  assert.equal((await complete.get('/', { method: 'HEAD' })).status, 200)
  assert.equal((await complete.get('/nope')).status, 404)
  assert.equal((await complete.get('/../../etc/passwd')).status, 404)
  const foreignHost = await new Promise((resolve) => request(complete.base, { headers: { host: 'lab.example' } }, (res) => resolve(res.statusCode)).end())
  assert.equal(foreignHost, 421)
  const { headers } = await complete.get('/')
  assert.equal(headers.get('content-security-policy'), "default-src 'none'; style-src 'self'; img-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'")
  assert.equal(headers.get('x-content-type-options'), 'nosniff')
  assert.equal(headers.get('cache-control'), 'no-store')
  for (const { get } of opened) {
    for (const path of [...SCREENS, '/api/view.json']) {
      const { html } = await get(path)
      for (const secret of [tmpdir(), homedir(), CREDENTIAL, 'Bearer ']) assert.ok(!html.includes(secret), `${path} ${secret}`)
    }
  }
})

test('live-run eligibility: both paid drafts are blocked, nothing is approved and the screen can start nothing', async () => {
  const { html } = await complete.get('/eligibility')
  const text = visibleText(html)
  assert.equal(all(html, /data-plan-status="blocked"/g).length, 2)
  assert.match(text, /Live run blocked\s+·?\s*6 unresolved/)
  assert.match(text, /Live run blocked\s+·?\s*13 unresolved/)
  for (const declaration of ['account_is_spot_eligible_tier_3_plus', 'model_listed_for_this_account_serverless', 'prepaid_credits_apply_to_spot', 'auto_reload_is_off', 'monthly_spend_limit_set', 'token_controls_bound_billing', 'reasoning_effort_none_accepted_for_glm_5p3']) {
    assert.ok(text.includes(declaration), declaration)
  }
  assert.match(text, /e40df5a4e476d0ee9bace74b1df6f1f1b323371ebdbaa65d4816b7eb2ebbc76b/)
  assert.match(text, /cannot start a run/)
  assert.match(text, /No blocker recorded[\s\S]*not an approval/)
  assert.doesNotMatch(html, /<form|<button|<input/)
  assert.doesNotMatch(text, /\b(eligible to run|ready to run|approved to run|cleared)\b/i)
})

test('page copy passes the repository banned-claims check', async () => {
  for (const { get } of opened) {
    for (const path of [...SCREENS, RETRIED]) assert.deepEqual(checkText(visibleText((await get(path)).html)), [], path)
  }
})

test('the stylesheet takes its colours and type from the Origin site tokens', () => {
  const tokens = (css) => Object.fromEntries(all(css.match(/:root\s*\{[\s\S]*?\n\}/)[0], /(--[a-z0-9-]+):\s*([^;]+);/g).map(([, name, value]) => [name, value.trim()]))
  const site = tokens(readFileSync(new URL('../../../apps/origin-web/public/home.css', import.meta.url), 'utf8'))
  const own = tokens(readFileSync(new URL('../app.css', import.meta.url), 'utf8'))
  const shared = Object.keys(own).filter((name) => Object.hasOwn(site, name))
  assert.ok(shared.length >= 20, `${shared.length} shared tokens`)
  for (const name of shared) assert.equal(own[name], site[name], name)
})

test('the launch command refuses bad usage, hides the path of an unreadable input, and serves the verdict it prints', { timeout: 60_000 }, async () => {
  const dir = tempDir('ui-cli')
  const evidence = await mockEvidence()
  writeFileSync(join(dir, 'bundle.json'), evidence.bundleBytes)
  writeFileSync(join(dir, 'attestation.json'), evidence.attestationBytes)
  const launch = (...args) => spawn(process.execPath, [fileURLToPath(new URL('../server.mjs', import.meta.url)), ...args], { stdio: ['ignore', 'pipe', 'pipe'] })
  const ended = (child) => new Promise((resolve) => {
    let stderr = ''
    // A refusal ends by itself. A viewer that started instead is stopped, and its code is null.
    const started = setTimeout(() => child.kill(), 5_000)
    child.stderr.on('data', (chunk) => (stderr += chunk))
    child.on('close', (code) => {
      clearTimeout(started)
      resolve({ code, stderr })
    })
  })

  const noDigest = await ended(launch(join(dir, 'bundle.json')))
  assert.equal(noDigest.code, 64)
  assert.match(noDigest.stderr, /^Usage:/)
  const absent = await ended(launch(join(dir, 'absent.json'), '--approved-sha256', evidence.approvedSha256))
  assert.equal(absent.code, 1)
  assert.equal(absent.stderr.trim(), 'could not start the viewer (ENOENT)')
  // Only a regular file is read: a pipe or device has no size to check and may never end.
  const notAFile = await ended(launch(dir, '--approved-sha256', evidence.approvedSha256))
  assert.equal(notAFile.code, 1)
  assert.equal(notAFile.stderr.trim(), 'could not start the viewer (expected a regular file)')
  const blankPort = await ended(launch(join(dir, 'bundle.json'), '--approved-sha256', evidence.approvedSha256, '--port', ''))
  assert.equal(blankPort.code, 64)
  assert.match(blankPort.stderr, /^Usage:/)

  const child = launch(join(dir, 'bundle.json'), '--approved-sha256', evidence.approvedSha256, '--bundle-sha256', evidence.bundleSha256,
    '--attestation', join(dir, 'attestation.json'), '--pin', evidence.pin, '--port', '0')
  const printed = await new Promise((resolve) => {
    let stdout = ''
    child.stdout.on('data', (chunk) => (stdout += chunk).includes('Ctrl-C') && resolve(stdout))
  })
  assert.match(printed, /verifier verdict REPRODUCED_COMPLETE/)
  assert.ok(!printed.includes(dir))
  const page = await fetch(printed.match(/http:\/\/127\.0\.0\.1:\d+\//)[0])
  assert.equal(page.status, 200)
  assert.match(await page.text(), /REPRODUCED_COMPLETE/)
  child.kill()
})

test('a request address that is not a URL is refused with 400, and the server keeps answering', { timeout: 10_000 }, async () => {
  const raw = (path) => new Promise((resolve, reject) => request(complete.base, { path }, (res) => resolve(res.statusCode)).on('error', reject).end())
  assert.equal(await raw('//'), 400)
  assert.equal((await complete.get('/')).status, 200)
})
