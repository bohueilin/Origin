import { test, expect, type Page } from '@playwright/test'

// Second design release, S6: three accuracy fixes. The /foundry strip says its percentages are
// attested only and links the section of /trust that says how they were measured, the /proof
// note covers both downloadable files, and /over-grant's "Explore the analyzer" link has a
// target when JavaScript is off.

async function localOnly(page: Page) {
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    return ['localhost', '127.0.0.1'].includes(url.hostname) && !url.pathname.startsWith('/api/') ? route.continue() : route.abort('blockedbyclient')
  })
}

test.beforeEach(async ({ page }) => {
  await localOnly(page)
})

test('/foundry: the measured strip says its figures are attested only and links the note on what can be recomputed', async ({ page, request }) => {
  await page.goto('/foundry')
  const strip = page.locator('.fdy-benchstrip').filter({ hasText: 'Perceiver, measured' })
  await expect(strip.locator('span')).toHaveText('Perceiver, measured: with grid-reference numbers printed on the plan and explained in the legend sent to the model, exact anchor placement rose from 5.6% to 90.1% (71 of 72 parses scored; one was voided by the gate). Paired A/B on synthetic rendered plans — numbers hold under our deterministic scorer on that dataset only. Only the totals remain: the per-plan results no longer exist, so these figures are attested only and cannot be recomputed from retained data.')
  // Each name beside its own address, so two addresses cannot change places unnoticed.
  expect(await strip.getByRole('link').evaluateAll((links) => links.map((a) => [a.textContent, a.getAttribute('href')]))).toEqual([
    ['full A/B report', '/trust/perceiver-gridrefs-ab-2026-08-01.json'],
    ['provenance + corrections', '/trust/perceiver-gridrefs-ab-2026-08-01-provenance.json'],
    ['baseline', '/trust/perceiver-baseline-2026-08-01.json'],
    ['what can be recomputed', '/trust/perceiver-2026-08-04-rederivability.json'],
    ['how this was measured', '/trust#how-we-measure'],
  ])
  const link = strip.getByRole('link', { name: 'what can be recomputed', exact: true })
  await expect(link).toHaveAttribute('target', '_blank')
  await expect(link).toHaveAttribute('rel', 'noreferrer')
  const note = await request.get('/trust/perceiver-2026-08-04-rederivability.json')
  expect(note.status()).toBe(200)
  expect((await note.json()).kind).toBe('perceiver-rederivability-note')
})

test('/foundry: “how this was measured” opens the measurement section of /trust in the same tab', async ({ page }) => {
  await page.goto('/foundry')
  const link = page.locator('.fdy-benchstrip').filter({ hasText: 'Perceiver, measured' }).getByRole('link', { name: 'how this was measured', exact: true })
  // It leads to a section of a page, not to a file, so it opens no new tab.
  await expect(link).not.toHaveAttribute('target', /.*/)
  await link.click()
  await expect(page).toHaveURL(/\/trust#how-we-measure$/)
  await expect(page.locator('#how-we-measure')).toBeVisible()
  // The scoreboard's rows arrive after the page has opened and push the section down, so its place
  // is read only once they are there.
  await expect(page.locator('#gates-scoreboard tbody tr').first()).toBeVisible()
  await expect(async () => {
    const top = (await page.locator('#how-we-measure').boundingBox())!.y
    expect(top).toBeGreaterThanOrEqual(0)
    expect(top).toBeLessThanOrEqual(120)
  }, 'the section is at the top of the window').toPass({ timeout: 8_000 })
  await expect(page.locator('.site-header'), 'with JavaScript the header sticks').toBeInViewport({ ratio: 1 })
})

test('/proof: the TR-A002 note says the approval and the sandbox its quoted words name are part of the scripted scenario', async ({ page, request }) => {
  await page.goto('/proof')
  const note = page.locator('.tr2-exec .tr2-not')
  await expect(note).toContainText("so read that phrase as part of the scripted scenario. The summary file you can download is also kept byte for byte. Both files give their type as machine_emitted_sandbox_trace. The summary's “shows” line lists “human approval” and “sandbox execution”. The approval and the sandbox these words name are part of the scripted scenario. No person approved anything and no sandbox ran.")
  // The words the note quotes are the two downloadable files' own.
  const file = async (name: string, address: string) => {
    await expect(page.getByRole('link', { name, exact: true })).toHaveAttribute('href', address)
    const response = await request.get(address, { maxRedirects: 0 })
    expect(response.status(), address).toBe(200)
    return response.json()
  }
  const trace = await file('Download full trace (JSON · 12 events)', '/proof/tr-a002.json')
  const summary = await file('Download summary', '/proof/tr-a002-summary.json')
  for (const { type } of [trace, summary]) await expect(note.locator('code')).toHaveText(type)
  for (const quoted of ['human approval', 'sandbox execution']) expect(summary.shows[0]).toContain(quoted)
  // The facts below the note give the trace's own sandbox field and say it is part of the script.
  expect(trace.sandbox).toBe(true)
  await expect(page.locator('dl.spec > div', { has: page.locator('dt', { hasText: 'Sandbox' }) })).toHaveText(/^\s*Sandbox field in the file\s*true · scripted, no sandbox ran\s*$/)
})

test('/over-grant: “Explore the analyzer” lands on the analyzer, with its heading below the header', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/over-grant')
  const heading = page.getByRole('heading', { name: 'What is held. What is used. What remains.', exact: true })
  await expect(heading).toBeVisible()
  await page.getByRole('link', { name: 'Explore the analyzer ↓', exact: true }).click()
  await expect(page).toHaveURL(/#overgrant-root$/)
  await expect(heading).toBeInViewport({ ratio: 1 })
  expect((await heading.boundingBox())!.y).toBeGreaterThanOrEqual(await page.locator('.site-header').evaluate((el) => el.getBoundingClientRect().bottom))
  // The sentence is for readers without JavaScript only.
  await expect(page.locator('#overgrant-root')).not.toContainText('needs JavaScript')
})
