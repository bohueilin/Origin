import { test, expect, type Page } from '@playwright/test'

// Second design release — /brief: words and behaviour
// The evidence ladder runs highest rung first, the order of the two drawn ladders on the home
// page and on /proof, and every rung keeps its words and its links. The offer card links to the
// specimen report by that page's own name, on screen only: on paper the offer card and the card
// of boundaries read as they did. Layout and print are in r8-ir2-brief-layout.spec.ts.

test.beforeEach(async ({ page }) => {
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    return ['localhost', '127.0.0.1'].includes(url.hostname) && !url.pathname.startsWith('/api/') ? route.continue() : route.abort('blockedbyclient')
  })
})

const card = (page: Page, heading: string) => page.locator('.brief__card').filter({ has: page.getByRole('heading', { name: heading, exact: true }) })
const RUNGS = ['TR-A003', 'TR-A002', 'TR-A001']
const SPECIMEN_LINK = 'See a specimen report (authored example)'
// What the two cards say on paper, heading first.
const OFFER = [
  'Start with one blocked workflow.',
  "Bring one action the agent would take, the tools it would touch and the approval question. After a founder-led review you receive a short written report naming the cases your reviewer would need to see and the evidence still missing. No record of your agent's decisions can be produced today; any record attached is a browser reference check of a selected example policy and rates UNTRUSTED.",
  '45-minute review session · no charge · reply within 2 working days. Not a guarantee of approval. Send nothing confidential: no data agreement is in place yet.',
  'Runtime gating and a controlled tool-call proxy are proposed pilot architecture, not deployed general enforcement. Real customer evidence requires separate authorization.',
  'Founder: Bo-Huei Lin',
]
const BOUNDARIES = [
  'One artifact, explicit boundaries.',
  'The configuration and evaluation context are bound to the result.',
  'The deterministic oracle is the sole grading authority.',
  'Signature and digest checks establish integrity under their bindings; an unpinned demo signer does not establish trusted Origin issuance.',
  'A synthetic pass does not establish production readiness.',
]

test('brief: the evidence ladder runs highest rung first, as on the home page and /proof, and every rung keeps its words and links', async ({ page }) => {
  await page.goto('/brief')
  const ladder = card(page, 'The evidence ladder.')
  const rungs = ladder.locator('.brief__rung')
  await expect(rungs.locator('b')).toHaveText(RUNGS)
  // Only the order changed: three rungs, each with the words and the links it had.
  await expect(rungs.locator('p')).toHaveText([
    'First external design-partner trace — not earned yet.',
    'Machine-emitted, scripted trace — 12 events with a re-verifiable SHA-256 chain. The hash chain is real; the story it tells is scripted. Download JSON.',
    'Authored specimen — evidence-package format only.',
  ])
  expect(await rungs.evaluateAll((els) => els.map((el) => [...el.querySelectorAll('a')].map((a) => `${a.textContent} -> ${a.getAttribute('href')}`)))).toEqual([
    [],
    ['Machine-emitted, scripted trace -> /proof#tr-a002', 'Download JSON -> /proof/tr-a002.json'],
    ['Authored specimen -> /proof#tr-a001'],
  ])
  await expect(ladder.locator(':scope > :last-child')).toHaveText('No customer data, live money, performance claim, or reviewer acceptance is implied by the published scripted trace.')

  // The two drawn ladders list their rungs in the same order.
  for (const [route, rung] of [['/', '.cin-ladder__rung'], ['/proof', '.ladderfig__rung']] as const) {
    await page.goto(route)
    expect(await page.locator(rung).evaluateAll((els) => els.map((el) => el.getAttribute('data-rung'))), route).toEqual(RUNGS)
  }
})

test('brief: the offer card links to the specimen report by its own name, after the sentence about the report and on screen only', async ({ page }) => {
  await page.goto('/brief')
  const offer = card(page, OFFER[0])
  const link = offer.getByRole('link', { name: SPECIMEN_LINK, exact: true })
  await expect(link).toBeVisible()
  await expect(link).toHaveAttribute('href', '/specimen-report')
  const paragraph = offer.locator('p').first()
  await expect(paragraph).toHaveText(OFFER[1].replace('still missing.', `still missing. ${SPECIMEN_LINK}.`))
  // Paper leaves out the whole sentence, not only the link.
  const sentence = paragraph.locator('.brief__screen-only')
  await expect(sentence).toHaveText(`${SPECIMEN_LINK}.`)
  await page.emulateMedia({ media: 'print' })
  await expect(sentence).toBeHidden()
})

test('brief: on paper the offer card and the card of boundaries read as before', async ({ page }) => {
  await page.goto('/brief')
  await page.emulateMedia({ media: 'print' })
  await expect(card(page, OFFER[0]).locator('h2, p')).toHaveText(OFFER, { useInnerText: true })
  await expect(card(page, BOUNDARIES[0]).locator('h2, li')).toHaveText(BOUNDARIES, { useInnerText: true })
})

// The dev server answers any path with 200, so the heading is what shows the right page came.
for (const js of [true, false]) test.describe(`JavaScript ${js ? 'on' : 'off'}`, () => {
  test.use({ javaScriptEnabled: js })

  test('brief: the link to the specimen report opens the specimen report, and its link leads back to the brief', async ({ page }) => {
    await page.goto('/brief')
    const response = page.waitForResponse('**/specimen-report')
    await page.getByRole('link', { name: SPECIMEN_LINK, exact: true }).click()
    expect((await response).status()).toBe(200)
    await expect(page.locator('h1')).toHaveText('Refund above the cap')
    await page.getByRole('link', { name: 'One-page brief', exact: true }).click()
    await expect(page).toHaveURL('/brief')
    await expect(page.locator('h1')).toHaveText('A reference check before the right to act.')
  })
})
