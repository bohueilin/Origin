import { test, expect } from '@playwright/test'

// Second design release — the home page: words and behaviour
// "What Origin is not" is one list of five limits named by its heading, and every word of every
// limit is compared here: the honesty check cannot see one of them go. The offer links to the
// specimen report by that page's own name, and the report leads back to the offer. Each
// walkthrough tab is described by its note and by its stage's record field, which below 1100 px
// is not on the screen. Sizes and positions are in r8-ir2-home-layout.spec.ts; the required
// warnings, each in its place, are in ir2-home-warnings.spec.ts.

test.beforeEach(async ({ page }) => {
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    return ['localhost', '127.0.0.1'].includes(url.hostname) && !url.pathname.startsWith('/api/') ? route.continue() : route.abort('blockedbyclient')
  })
})

const LIMITS = [
  ['Not yet validated by a customer', 'No design partner, no pilot, no paying user — today. Everything shown here is authored, synthetic, or machine-emitted from a scripted scenario; none of it is customer-owned. If a real workflow from a real reviewer is earned, it will appear on /proof, labelled as plainly as everything else.'],
  ['Not production SaaS', 'A working prototype on synthetic sandbox evidence. Customer-specific execution requires separately agreed work.'],
  ['Not a compliance certification', "Origin's checks produce evidence for your reviewer; your gate decides. The public demo's evidence is session-signed (signed with a key your browser makes for that run) and unpinned (no published key it must match), so it is not Origin-issued. Nothing here certifies anything."],
  ['Not “safe” or “correct”', 'A green result means the check reproduces under this verifier: integrity and determinism, never “safe” or “correct”. That is the whole claim.'],
  ['Not runtime enforcement', 'The runtime gate, controlled proxy and kill switch are proposed pilot architecture, not shipped.'],
]

test('home: "What Origin is not" is one list of five limits, named by its heading, with every word of each', async ({ page }) => {
  await page.goto('/')
  const list = page.locator('#trust').getByRole('list', { name: 'What Origin is not.', exact: true })
  await expect(list).toHaveClass('notlist')
  // The rows have no bullet, and Safari stops calling a list without bullets a list unless told.
  await expect(list).toHaveAttribute('role', 'list')
  await expect(list).toHaveAttribute('aria-labelledby', 'not')
  const rows = list.locator(':scope > li')
  await expect(rows).toHaveCount(LIMITS.length)
  for (const [i, [heading, text]] of LIMITS.entries()) {
    await expect(rows.nth(i).locator('h4')).toHaveText(heading)
    await expect(rows.nth(i).locator('p')).toHaveText(text)
    for (const part of ['h4', 'p']) await expect(rows.nth(i).locator(part)).toBeVisible()
  }
  await expect(list.getByRole('link')).toHaveCount(1)
  await expect(rows.first().getByRole('link', { name: '/proof', exact: true })).toHaveAttribute('href', '/proof')
})

// Below 1100 px the field is not drawn, so the description is the only place it is met.
const DESCRIPTIONS = [
  'Model and tools kept only as digests. proposal.input_digest',
  '12 fixed synthetic requests, the same every run. subject.environment_digest',
  'Code, not a model, compares with the oracle. evaluation.decisions',
  'Signed by a key your browser makes. schema_version 1.1.0',
  '/verify re-runs the grading. UNTRUSTED · VOID',
]

for (const width of [375, 768, 1099, 1280]) test(`home: at ${width} px each walkthrough tab is described by its note and its record field, which is ${width < 1100 ? 'not on the screen' : 'in its panel'}`, async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-chromium', 'viewports are set explicitly')
  await page.setViewportSize({ width, height: 800 })
  await page.goto('/')
  for (const [i, description] of DESCRIPTIONS.entries()) {
    const tab = page.locator(`#demo-tab-${i + 1}`)
    await expect(tab).toHaveAccessibleDescription(description)
    await tab.click()
    await expect(page.locator(`#demo-panel-${i + 1}`)).toBeVisible()
    await expect(page.locator(`#demo-panel-${i + 1} .demo__field`)).toBeVisible({ visible: width >= 1100 })
  }
})

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false })

  test('home: the offer links to the specimen report by its own name, and "Back to the offer" returns to the offer', async ({ page }) => {
    await page.goto('/')
    const links = page.locator('#offer .cta-row a')
    expect(await links.evaluateAll((els) => els.map((el) => `${el.textContent} -> ${el.getAttribute('href')}`))).toEqual([
      'Read the one-page brief -> /brief',
      'See a specimen report (authored example) -> /specimen-report',
    ])
    await links.last().click()
    await expect(page.locator('h1')).toHaveText('Refund above the cap')
    await page.getByRole('link', { name: 'Back to the offer', exact: true }).click()
    await expect(page).toHaveURL(/\/#offer$/)
    await expect(page.locator('#offer-title')).toBeInViewport()
  })
})
