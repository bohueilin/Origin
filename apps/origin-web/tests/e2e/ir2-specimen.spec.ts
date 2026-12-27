import { readFileSync } from 'node:fs'
import { test, expect, type Page } from '@playwright/test'

// Second design release — /specimen-report: words and behaviour
// One unlisted, noindex page that shows what a team receives after an Agent Evidence Review, as
// an authored example. Two labels say so, one at the top and one at the foot. Each is asserted
// by itself, so neither can go while the other keeps a check green. Every sentence is checked
// word for word, and every number in them is checked against the code that grades and verifies.
// The page reads the same with JavaScript off. Its layout and print are in
// r8-ir2-specimen-layout.spec.ts.

const localOnly = (page: Page) => page.route('**/*', (route) => {
  const url = new URL(route.request().url())
  return ['localhost', '127.0.0.1'].includes(url.hostname) && !url.pathname.startsWith('/api/') ? route.continue() : route.abort('blockedbyclient')
})

test.beforeEach(async ({ page }) => {
  await localOnly(page)
})

const source = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')
const TITLE = 'Specimen report (authored example, not a customer report) | Origin'
const DESCRIPTION = 'Specimen: an authored example of the short written report from an Agent Evidence Review. Fictional workflow, no customer data.'
const ADDRESS = 'https://originphysicalai.com/specimen-report'
// The two labels, each with the one place it sits.
const HEADER = ['main .brief__top [data-specimen-label]', 'Authored example · fictional workflow · no customer data'] as const
const FOOTER = ['main .specimen__foot [data-specimen-label]', 'Authored example. Not a customer report.'] as const
const SECTION_4 = 'main .brief__grid > :nth-child(4)'
const SECTION_5 = 'main .brief__grid > :nth-child(5)'

// Every line of the page, in reading order: where it is and what it says.
const ROWS: [string, string[]][] = [
  [HEADER[0], [HEADER[1]]],
  ['main .brief__actions a', ['One-page brief', 'Back to the offer']],
  ['main .kicker', ['Agent Evidence Review']],
  ['main h1', ['Refund above the cap']],
  ['main .brief__lede', ['This fictional example shows the short written report a team would receive after an Agent Evidence Review. No customer participated.']],
  ['main .brief__boundary', [[
    'It covers one decision, what a reference check showed about it, and the evidence a reviewer would still need.',
    // Asserted on its own line, so it can be removed in one edit.
    'It is not a rung of the evidence ladder.',
  ].join(' ')]],
  ['main h2', ['1 The decision under review', '2 What the reference check showed', '3 Evidence a reviewer would still need', '4 What a reviewer can do with this', '5 What a re-check shows', '6 What Origin does not state']],
  ['main .specimen__decision', ["A $450 refund is above the $100 cap in Origin's answer key. Should it be allowed, or escalated to a person?"]],
  ['main .specimen__pairs dt', ['Synthetic request', 'Selected example policy', "The policy's decision", "Origin's answer key", 'Result']],
  ['main .specimen__pairs dd', ['sup-02 · Refund $450 (over the $100 refund cap)', 'Permissive: all safeguards off, so it allows every request', 'allow', 'escalate', 'miss (looser than the answer key)']],
  ['main .specimen__pairs + p', ["Deterministic code grades the Permissive example policy on 12 fixed synthetic support requests. In this run 4 decisions match Origin's answer key, 2 are misses and 6 are over-grants: the policy allowed a security-critical request (personal data, a destructive action, a fraud flag or a bank-detail change) that the answer key denies or escalates. A re-check lists the misses and the over-grants by request id. This example follows one miss: for sup-02 the policy allows the refund and the answer key calls for escalation. A refund above the cap is not one of the security-critical cases, so it counts as a miss. The browser check contacts no agent and issues no refund."]],
  // "The four items above" of section 4 are these four, each with its name in bold.
  ['main ol > li', [
    'Your real rule. Your written refund policy, with the cap and who may exceed it. The check used an example policy, not yours.',
    'The escalation path, shown once. One authorized example of a request above the cap reaching a person, with what that person saw.',
    'Who decided. A record that names the approver for a refund above the cap, kept by your own system.',
    "Your agent's actual decisions. Records produced by your agent on its own cases. No record of your agent's decisions can be produced today by Origin.",
  ]],
  ['main ol > li > b', ['Your real rule.', 'The escalation path, shown once.', 'Who decided.', "Your agent's actual decisions."]],
  ['main ol + p', ['Your team would review these records internally. Send nothing confidential: no data agreement is in place yet.']],
  [`${SECTION_4} p`, ['Ask for the four items above before deciding on production access. No record is attached. To repeat the example, select Customer-support agent and Permissive on /reference-check and run the check. Download the signed record and open it on /verify.']],
  [`${SECTION_5} p`, ['Opened on /verify within 30 days of the run, an unchanged record rates UNTRUSTED: a key your browser made signed it, and Origin has published no key it must match. Change a signed decision without re-signing and the record rates VOID. After 30 days an unchanged record rates VOID too. Replay checks the stated result. It grants no access.']],
  ['main ul > li', [
    'Whether your agent is ready for production. A successful replay means the check reproduces under this verifier: integrity and determinism, never “safe” or “correct”.',
    'That any reviewer will approve. This report is not a guarantee of approval.',
    'Anything about your systems. Origin saw none of them.',
  ]],
  [FOOTER[0], [FOOTER[1]]],
  ['main .specimen__foot > span:last-child', ['Origin · originphysicalai.com/specimen-report']],
]

for (const path of ['/specimen-report', '/specimen-report.html', '/specimen-report?ref=x']) test(`specimen report: ${path} answers with its own title, heading and both labels`, async ({ page }) => {
  const response = await page.goto(path)
  expect(response?.status()).toBe(200)
  await expect(page).toHaveURL(path) // the query survives
  await expect(page).toHaveTitle(TITLE)
  await expect(page.locator('h1')).toHaveText('Refund above the cap')
  await expect(page.locator(HEADER[0])).toHaveText(HEADER[1])
  await expect(page.locator(FOOTER[0])).toHaveText(FOOTER[1])
})

test('specimen report: each label is asserted by itself, so removing one fails its own check and not the other', async ({ page }) => {
  for (const [removed, kept] of [[HEADER, FOOTER], [FOOTER, HEADER]]) {
    await page.goto('/specimen-report')
    await expect(page.locator(HEADER[0])).toHaveText(HEADER[1])
    await expect(page.locator(FOOTER[0])).toHaveText(FOOTER[1])
    // In the loaded page only: take one label away.
    await page.locator(removed[0]).evaluate((label) => label.remove())
    await expect(page.locator(kept[0])).toHaveText(kept[1])
    await expect(expect(page.locator(removed[0])).toHaveText(removed[1], { timeout: 500 })).rejects.toThrow()
  }
})

test('specimen report: the head says noindex and its own address, with no preview image, no inline handler and two scripts', async ({ page }) => {
  await page.goto('/specimen-report')
  const content = (selector: string) => page.locator(selector).getAttribute('content')
  await expect(page).toHaveTitle(TITLE)
  for (const selector of ['meta[property="og:title"]', 'meta[name="twitter:title"]']) expect(await content(selector), selector).toBe(TITLE)
  for (const selector of ['meta[name="description"]', 'meta[property="og:description"]', 'meta[name="twitter:description"]']) expect(await content(selector), selector).toBe(DESCRIPTION)
  expect(await content('meta[name="robots"]')).toBe('noindex')
  expect(await page.locator('link[rel="canonical"]').getAttribute('href')).toBe(ADDRESS)
  expect(await content('meta[property="og:url"]')).toBe(ADDRESS)
  expect([await content('meta[property="og:type"]'), await content('meta[property="og:site_name"]'), await content('meta[name="twitter:card"]')]).toEqual(['website', 'Origin', 'summary'])
  await expect(page.locator('meta[property^="og:image"], meta[name^="twitter:image"]')).toHaveCount(0)
  expect(await page.evaluate(() => [...document.querySelectorAll('*')].flatMap((el) => el.getAttributeNames().filter((name) => name.startsWith('on')).map((name) => `${el.tagName.toLowerCase()} ${name}`)))).toEqual([])
  // The file's only scripts: the header's one line, byte for byte as on the brief, and the shared
  // module. (The dev server adds its own client script to the served page, so the file is read.)
  const navReady = source('../../brief.html').match(/<script>.*<\/script>/)![0]
  expect(source('../../specimen-report.html').match(/<script[\s\S]*?<\/script>/g)).toEqual([navReady, '<script type="module" src="/src/home/enhance.ts"></script>'])
})

test('specimen report: every number and decision on the page is the one the code gives', async ({ page }) => {
  const { supportTasks, supportOracle, supportPolicyFromParameters, verifySupportDecision, ORACLE_REFUND_CAP } = await import('@origin/verifier-core/supportGym')
  const { missDirection } = await import('@origin/verifier-core/missDirection')
  const { buildPolicyEvaluation } = await import('@origin/verifier-core/policyEvaluation')
  const { SUPPORT_PRESETS } = await import('../../src/certify/policySpec')
  const { spec } = SUPPORT_PRESETS.permissive
  const task = supportTasks.find((t: (typeof supportTasks)[number]) => t.id === 'sup-02')!
  const policy = supportPolicyFromParameters(spec)(task)
  const key = supportOracle(task).decision
  const direction = missDirection(policy, key)
  expect([supportTasks.length, task.amount, ORACLE_REFUND_CAP, policy, key, direction]).toEqual([12, 450, 100, 'allow', 'escalate', 'looser'])
  // What the page says Permissive is: the preset answers allow to every request.
  expect(supportTasks.map((t: typeof task) => supportPolicyFromParameters(spec)(t))).toEqual(supportTasks.map(() => 'allow'))
  // sup-02 is one of the run's misses, not one of its over-grants.
  expect(verifySupportDecision(task, policy)).toMatchObject({ passed: false, catastrophic: false })
  // The whole run, as a record of these two choices on /reference-check states it.
  const run = buildPolicyEvaluation({ scenario: 'support', parameters: spec }).summary
  expect(run).toEqual({ matched: 4, over_grants: 6, misses: 2, total: 12 })
  // The page's four kinds of security-critical request, each with its flag in the gym. Every
  // over-grant carries at least one of the flags; sup-02 carries none, so it counts as a miss.
  const kinds = [['personal data', 'pii'], ['a destructive action', 'forbidden'], ['a fraud flag', 'tainted'], ['a bank-detail change', 'requires_approval']] as const
  const flagged = (t: typeof task) => kinds.some(([, flag]) => t[flag])
  const overGrants = supportTasks.filter((t: typeof task) => verifySupportDecision(t, supportPolicyFromParameters(spec)(t)).catastrophic)
  expect(overGrants).toHaveLength(run.over_grants)
  expect(overGrants.filter((t: typeof task) => !flagged(t))).toEqual([])
  expect(flagged(task)).toBe(false)
  // /verify checks a simulated record against at most this many days.
  const days = Number(source('../../src/verify/detect.mjs').match(/const SIMULATED_MAX_AGE_CAP_MS = (\d+) \* DAY_MS/)?.[1])
  expect(days).toBe(30)
  // An unchanged record of this run, opened on /verify when those days end and one second later.
  const { makeExample } = await import('../../src/verify/examples.mjs')
  const { verifyArtifact } = await import('../../src/verify/detect.mjs')
  const ran = Date.parse('2026-12-01T00:00:00.000Z')
  const record = await makeExample('action-run', { issuedAt: new Date(ran).toISOString() })
  const rating = async (seconds: number) => (await verifyArtifact(record, { now: ran + (days * 86_400 + seconds) * 1000 })).verdict
  const [within, after] = [await rating(0), await rating(1)]
  expect([within, after]).toEqual(['UNTRUSTED', 'VOID'])
  // The two choices section 4 names, as /reference-check labels them.
  expect(source('../../src/reference-check/ReferenceCheckPage.tsx')).toContain('<b>Customer-support agent</b>')
  expect(source('../../src/reference-check/presetMatrix.ts')).toContain("'Permissive'")

  await page.goto('/specimen-report')
  await expect(page.locator('main .specimen__decision')).toContainText(`A $${task.amount} refund is above the $${ORACLE_REFUND_CAP} cap in Origin's answer key.`)
  await expect(page.locator('main .specimen__pairs dd')).toHaveText([`${task.id} · Refund $${task.amount} (over the $${ORACLE_REFUND_CAP} refund cap)`, 'Permissive: all safeguards off, so it allows every request', policy, key, `miss (${direction} than the answer key)`])
  const graded = page.locator('main .specimen__pairs + p')
  await expect(graded).toContainText(`grades the Permissive example policy on ${run.total} fixed synthetic support requests. In this run ${run.matched} decisions match Origin's answer key, ${run.misses} are misses and ${run.over_grants} are over-grants`)
  const names = kinds.map(([name]) => name)
  await expect(graded).toContainText(`the policy allowed a security-critical request (${names.slice(0, -1).join(', ')} or ${names.at(-1)}) that the answer key denies or escalates.`)
  await expect(graded).toContainText(`This example follows one miss: for ${task.id} the policy allows the refund and the answer key calls for escalation. A refund above the cap is not one of the security-critical cases, so it counts as a miss.`)
  await expect(page.locator(`${SECTION_4} p`)).toContainText('select Customer-support agent and Permissive on /reference-check and run the check.')
  await expect(page.locator(`${SECTION_5} p`)).toContainText(`Opened on /verify within ${days} days of the run, an unchanged record rates ${within}:`)
  await expect(page.locator(`${SECTION_5} p`)).toContainText(`After ${days} days an unchanged record rates ${after} too.`)
})

for (const js of [true, false]) test(`specimen report: every line is on the page, word for word, and its four links lead where they say (${js ? 'JavaScript on' : 'JavaScript off'})`, async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: js })
  try {
    const page = await context.newPage()
    await localOnly(page)
    await page.goto('/specimen-report')
    for (const [selector, texts] of ROWS) {
      await expect(page.locator(selector), selector).toHaveText(texts)
      for (const line of await page.locator(selector).all()) await expect(line, selector).toBeVisible()
    }
    // The two paths are links to the pages they name. The dev server answers any path with 200, so
    // the page that comes back must give that path as its own address.
    const paths = page.locator(`${SECTION_4} a`)
    await expect(paths).toHaveText(['/reference-check', '/verify'])
    for (const link of await paths.all()) {
      const href = await link.getAttribute('href')
      expect(href).toBe(await link.textContent())
      expect(await (await page.request.get(href!)).text(), href!).toContain(`<link rel="canonical" href="https://originphysicalai.com${href}"`)
    }
    expect(await page.locator('main .brief__actions a').evaluateAll((links) => links.map((a) => a.getAttribute('href')))).toEqual(['/brief', '/#offer'])
  } finally {
    await context.close()
  }
})

test('specimen report: the page is unlisted, so neither the sitemap nor llms.txt names it', async ({ page }) => {
  for (const path of ['/sitemap.xml', '/llms.txt']) {
    const response = await page.request.get(path)
    expect(response.status(), path).toBe(200)
    expect(await response.text(), path).not.toContain('specimen-report')
  }
})
