import { test, expect, type Page } from '@playwright/test'

// Release 8, C1: on a phone the /verify card puts the verdict, the first failed check and both
// group summaries within 812 px of the card's top edge, keeps every failed line open, and on a
// digest failure shows the stated and recomputed digests without a press. Card height is not the
// test. The offsets are from the card's top, not the viewport's: the page does not scroll the card
// to the top after Verify.
test.use({ viewport: { width: 375, height: 812 } })

test.beforeEach(async ({ page }) => {
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    if (!['localhost', '127.0.0.1'].includes(url.hostname) || url.pathname.startsWith('/api/')) return route.abort('blockedbyclient')
    return route.continue()
  })
})

const box = (page: Page) => page.getByLabel('Artifact JSON', { exact: true })

test('C1: a digest failure at 375 x 812 shows the verdict, the failed check, both digests and both summaries within 812 px of the card top', async ({ page }) => {
  await page.goto('/verify')
  await expect(page.locator('#verify-root .skel')).toHaveCount(0)
  await page.getByRole('button', { name: 'Signed browser policy evaluation (untrusted)', exact: true }).click()
  await expect(box(page)).not.toHaveValue('')
  await page.getByLabel('Tamper one field (see it void)').check()
  await page.getByRole('button', { name: 'Verify', exact: true }).click()
  await expect(page.getByRole('status', { name: 'Verification result' }).locator('.vfy-verdict b')).toHaveText('VOID')
  const stated = JSON.parse(await box(page).inputValue()).evidence_digest as string

  // Every box in one read: bottoms are offsets from the card's top edge.
  const card = await page.evaluate(() => {
    const result = document.querySelector('.vfy-result')!
    const top = result.getBoundingClientRect().top
    const bottom = (el: Element) => el.getBoundingClientRect().bottom - top
    const open = [...result.querySelectorAll('.vfy-log li')].filter((li) => !li.closest('.vfy-group'))
    const failed = [...result.querySelectorAll('.vfy-log li')].filter((li) => li.querySelector('.vfy-pill--bad'))
    const label = (li: Element) => li.querySelector('b')!.textContent
    return {
      verdict: bottom(result.querySelector('.vfy-verdict')!),
      firstFailed: bottom(failed[0]),
      failedVisible: failed.map((li) => !li.closest('.vfy-group') && li.checkVisibility()),
      summaries: [...result.querySelectorAll('.vfy-group > summary')].map(bottom),
      summaryHeights: [...result.querySelectorAll('.vfy-group > summary')].map((el) => el.getBoundingClientRect().height),
      closedGroups: result.querySelectorAll('.vfy-group:not([open])').length,
      openLabels: open.map(label),
      digests: open.filter((li) => ['stated digest', 'recomputed digest'].includes(label(li)!))
        .map((li) => ({ text: li.textContent, visible: li.checkVisibility(), bottom: bottom(li) })),
      score: result.querySelectorAll('.vfy-score').length,
    }
  })

  expect(card.verdict).toBeLessThanOrEqual(812)
  expect(card.firstFailed).toBeLessThanOrEqual(812)
  expect(card.failedVisible.length).toBeGreaterThan(0)
  expect(card.failedVisible.every(Boolean)).toBe(true)
  expect(card.summaries).toHaveLength(2)
  for (const s of card.summaries) expect(s).toBeLessThanOrEqual(812)
  // Each summary stays a 44 px target on a phone.
  for (const h of card.summaryHeights) expect(h).toBeGreaterThanOrEqual(44)
  // Both digests read in the open list, right after the failed digest line, with both groups closed.
  expect(card.closedGroups).toBe(2)
  const at = card.openLabels.indexOf('digest')
  expect(card.openLabels.slice(at, at + 3)).toEqual(['digest', 'stated digest', 'recomputed digest'])
  expect(card.digests).toHaveLength(2)
  expect(card.digests[0].text).toContain(stated)
  expect(card.digests[1].text).toMatch(/[0-9a-f]{64}/)
  expect(card.digests[1].text).not.toContain(stated)
  for (const d of card.digests) {
    expect(d.visible).toBe(true)
    expect(d.bottom).toBeLessThanOrEqual(812)
  }
  // Each digest is in the card once: the notes group no longer repeats it.
  await expect(page.locator('.vfy-result .vfy-log li', { hasText: 'stated digest' })).toHaveCount(1)
  await expect(page.locator('.vfy-result .vfy-log li', { hasText: 'recomputed digest' })).toHaveCount(1)
  // No replay ran after a failed integrity check, so there is no score table.
  expect(card.score).toBe(0)
})

test('C1: a hand-edited 1.1.0 record at 375 x 812 keeps both digests open and both summaries within 812 px of the card top', async ({ page }) => {
  await page.goto('/verify')
  await expect(page.locator('#verify-root .skel')).toHaveCount(0)
  await page.getByRole('button', { name: 'Signed browser policy evaluation (untrusted)', exact: true }).click()
  await expect(box(page)).not.toHaveValue('')
  // An edit by hand, not the tamper box: one field changes and nothing is re-signed.
  const record = JSON.parse(await box(page).inputValue())
  expect(record.schema_version).toBe('1.1.0')
  record.outcome_attestation.attester = 'edited by hand'
  await box(page).fill(JSON.stringify(record, null, 2))
  await page.getByRole('button', { name: 'Verify', exact: true }).click()
  await expect(page.getByRole('status', { name: 'Verification result' }).locator('.vfy-verdict b')).toHaveText('VOID')

  const card = await page.evaluate(() => {
    const result = document.querySelector('.vfy-result')!
    const top = result.getBoundingClientRect().top
    const open = [...result.querySelectorAll('.vfy-log li')].filter((li) => !li.closest('.vfy-group'))
    const label = (li: Element) => li.querySelector('b')!.textContent
    return {
      summaries: [...result.querySelectorAll('.vfy-group > summary')].map((el) => el.getBoundingClientRect().bottom - top),
      summaryHeights: [...result.querySelectorAll('.vfy-group > summary')].map((el) => el.getBoundingClientRect().height),
      openLabels: open.map(label),
      digests: open.filter((li) => ['stated digest', 'recomputed digest'].includes(label(li)!))
        .map((li) => ({ text: li.textContent, visible: li.checkVisibility(), bottom: li.getBoundingClientRect().bottom - top })),
    }
  })
  expect(card.summaries).toHaveLength(2)
  for (const s of card.summaries) expect(s).toBeLessThanOrEqual(812)
  for (const h of card.summaryHeights) expect(h).toBeGreaterThanOrEqual(44)
  const at = card.openLabels.indexOf('digest')
  expect(card.openLabels.slice(at, at + 3)).toEqual(['digest', 'stated digest', 'recomputed digest'])
  // Both full digests read without a press.
  expect(card.digests).toHaveLength(2)
  expect(card.digests[0].text).toContain(record.evidence_digest)
  expect(card.digests[1].text).toMatch(/[0-9a-f]{64}/)
  for (const d of card.digests) {
    expect(d.visible).toBe(true)
    expect(d.bottom).toBeLessThanOrEqual(812)
  }
})
