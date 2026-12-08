import { test, expect, type Page } from '@playwright/test'

// Release 8, M9 stamp fix (OQ5, G5): a release's gate stamp does not decay with age. It reads
// "Built from commit <commit> on <date>; release gates passed at build time." in normal ink when
// every suite passed, and gives the counts, never "passed", when one did not. The summary is
// stubbed; public/trust/gates-summary.json is not edited.

const SHA = 'def5678'
const RUN_URL = 'https://github.com/bohueilin/Origin/actions/runs/123456789'
function release(ageDays: number, failing = 0) {
  const at = new Date(Date.now() - ageDays * 86_400_000).toISOString().replace(/\.\d{3}Z$/, 'Z')
  const suites = ['ts:origin-web', 'honesty-lint', 'ev:proof:verify'].map((name, i) => ({ name, result: i < failing ? 'FAIL' : 'PASS', detail: 'ok' }))
  return { generated_at: at, commit: SHA, tracked_clean: true, all_green: failing === 0, source: 'release', built_at: at, run_url: RUN_URL, suites, date: at.slice(0, 10) }
}
const AMBER = 'rgb(138, 88, 0)'
const GREEN = 'rgb(15, 122, 87)'

/** The stamp's text and every colour drawn in it. */
async function stamp(page: Page, route: '/' | '/trust') {
  const locator = route === '/' ? page.locator('#gates-freshness') : page.locator('#gates-scoreboard > div').first()
  await expect(locator).toBeVisible()
  await expect(locator).toContainText(SHA)
  const colours = await locator.evaluate((root) => [...new Set([root, ...root.querySelectorAll('*')].map((el) => getComputedStyle(el).color))])
  const receipt = route === '/trust' ? await page.locator('[data-gate-receipt-status]').innerText() : ''
  return { text: (await locator.innerText()).replace(/\s+/g, ' '), colours, receipt }
}

for (const route of ['/', '/trust'] as const) {
  test(`stamp: on ${route} a 30-day-old release summary in which every suite passed reads as built, in normal ink`, async ({ page }) => {
    const data = release(30)
    await page.route('**/trust/gates-summary.json', (r) => r.fulfill({ json: data }))
    await page.goto(route)
    const s = await stamp(page, route)
    expect(s.text).toContain(`Built from commit ${SHA} on ${data.date}; release gates passed at build time.`)
    expect(s.text).not.toMatch(/stale|not re-run/i)
    expect(s.colours).not.toContain(AMBER)
    expect(s.colours).not.toContain(GREEN)
    if (route === '/trust') expect(s.receipt).not.toMatch(/stale|not re-run/i)
    // The sentence ends the line: no separator follows its full stop.
    expect(s.text).not.toMatch(/\.\s*·/)
  })

  test(`stamp: on ${route} a release summary with one failing suite gives the counts and never says "passed"`, async ({ page }) => {
    const data = release(30, 1)
    await page.route('**/trust/gates-summary.json', (r) => r.fulfill({ json: data }))
    await page.goto(route)
    const s = await stamp(page, route)
    expect(s.text).toContain(`Built from commit ${SHA} on ${data.date};`)
    expect(s.text).toContain('2 of 3')
    expect(s.text).not.toMatch(/passed/i)
    expect(s.colours).not.toContain(AMBER)
    expect(s.text).not.toMatch(/\.\s*·/)
    if (route === '/trust') {
      expect(s.receipt).toContain('2 of 3')
      expect(s.receipt).not.toMatch(/passed/i)
    }
  })
}

test('stamp: an unstamped local snapshot past 14 days stays amber', async ({ page }) => {
  const data = { ...release(30), source: undefined }
  await page.route('**/trust/gates-summary.json', (r) => r.fulfill({ json: data }))
  await page.goto('/')
  const strip = page.locator('#gates-freshness')
  await expect(strip).toContainText('stale')
  expect(await strip.locator('.gatesfresh__stale').evaluate((el) => getComputedStyle(el).color)).toBe(AMBER)
})
