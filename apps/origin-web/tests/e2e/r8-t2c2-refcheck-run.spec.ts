import { test, expect, type Page } from '@playwright/test'

// Release 8, T2C2 (M10.1 to M10.5), at 375 x 812.
// From home, at most two presses to a result. The /reference-check hero has its own Run
// control inside the first screen; it runs the settings shown below and moves focus to the
// result, whose count reads "N of 12".
// The result card reads without "lift", "unbounded", "baseline", "envelope" or "credential",
// after every preset in both scenarios and after Change a tool. Its plain line compares the run
// with the Permissive preset; a full Least-privilege match says why and what that preset scores.

test.beforeEach(async ({ page }) => {
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    if (!['localhost', '127.0.0.1'].includes(url.hostname) || url.pathname.startsWith('/api/')) return route.abort('blockedbyclient')
    return route.continue()
  })
})

const BANNED = /\b(lift|unbounded|baseline|envelope|credential)s?\b/i
const hero = (page: Page) => page.locator('.product-hero').getByRole('button', { name: 'Run the reference check', exact: true })

test('release 8 T2C2: two presses from home to a focused result, at 375 x 812', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/')
  // Press 1: the home hero's settled action.
  await page.locator('.hero__actions').getByRole('link', { name: 'Run the reference check', exact: true }).click()
  await expect(page).toHaveURL(/\/reference-check$/)
  const run = hero(page)
  await expect(run).toBeVisible()
  const box = await page.evaluate(() => {
    const r = document.getElementById('rc-hero-run')!.getBoundingClientRect()
    return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height, scrollY: window.scrollY }
  })
  expect(box.scrollY).toBe(0)
  expect(box.top, JSON.stringify(box)).toBeGreaterThanOrEqual(0)
  expect(box.bottom, JSON.stringify(box)).toBeLessThanOrEqual(812)
  expect(box.left).toBeGreaterThanOrEqual(0)
  expect(box.right).toBeLessThanOrEqual(375)
  expect(Math.min(box.width, box.height), JSON.stringify(box)).toBeGreaterThanOrEqual(44)

  // Where focus is 30 ms and 2 s after the press.
  await page.evaluate(() => {
    const w = window as unknown as { __focus: string[] }
    w.__focus = []
    const where = () => { const a = document.activeElement; return a === document.body || !a ? 'body' : `${a.tagName}.${a.className}` }
    document.getElementById('rc-hero-run')!.addEventListener('click', () => {
      setTimeout(() => w.__focus.push(where()), 30)
      setTimeout(() => w.__focus.push(where()), 2000)
    })
  })
  // Press 2.
  await run.click()
  const feedback = page.locator('.rc-output .check-feedback')
  await expect(feedback).toBeFocused()
  await expect(page.locator('.rc-verdict b')).toHaveText(/^\d+ of 12$/)
  await expect(page.locator('.rc-verdict b')).toHaveText('12 of 12')
  await expect(page.locator('.rc-verdict b')).toBeInViewport()
  await expect.poll(() => page.evaluate(() => (window as unknown as { __focus: string[] }).__focus.length)).toBe(2)
  const focus = await page.evaluate(() => (window as unknown as { __focus: string[] }).__focus)
  expect(focus[0], 'focus 30 ms after the press').not.toBe('body')
  expect(focus[1], 'focus 2 s after the press').toBe('DIV.check-feedback')
  // Least-privilege is still the first-run preset.
  await expect(page.locator('.rc-policy').getByRole('button', { name: /Least-privilege \(recommended\)/ })).toHaveAttribute('aria-pressed', 'true')

  // The form's own Run keeps its behaviour: it runs again and leaves focus on itself.
  const form = page.locator('.rc-policy').getByRole('button', { name: 'Run the reference check', exact: true })
  await form.focus()
  await form.press('Enter')
  await expect(page.locator('.rc-verdict b')).toHaveText('12 of 12')
  await expect(form).toBeFocused()
})

test('release 8 T2C2 (M10.1): the hero control is in the first screen at four sizes; the pill and the steps stay on the page', async ({ page }) => {
  await page.goto('/reference-check')
  await expect(hero(page)).toBeVisible()
  for (const [width, height] of [[1280, 800], [1440, 900], [375, 812], [360, 800]]) {
    await page.setViewportSize({ width, height })
    const box = await page.evaluate(() => {
      window.scrollTo(0, 0)
      const r = document.getElementById('rc-hero-run')!.getBoundingClientRect()
      return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height, vw: innerWidth, vh: innerHeight }
    })
    const at = `${width} x ${height}: ${JSON.stringify(box)}`
    expect(box.top >= 0 && box.left >= 0 && box.bottom <= box.vh && box.right <= box.vw, at).toBe(true)
    expect(box.width >= 44 && box.height >= 44, at).toBe(true)
  }
  // Each step item links to a card on this page.
  const targets = await page.locator('.workspace-steps a').evaluateAll((links) => links.map((a) => a.getAttribute('href')!))
  expect(targets).toEqual(['#rc-declare', '#rc-select', '#rc-result', '#rc-result'])
  for (const id of new Set(targets)) await expect(page.locator(id)).toHaveCount(1)
  // The header pill on this route points at the tool and marks the current page. At 360 px one is shown.
  const pills = page.locator('.site-header').getByRole('link', { name: 'Run reference check', exact: true })
  await expect(pills.filter({ visible: true })).toHaveCount(1)
  for (const pill of await pills.all()) {
    await expect(pill).toHaveAttribute('href', '#refcheck-root')
    await expect(pill).toHaveAttribute('aria-current', 'page')
  }
})

test('release 8 T2C2: the result card reads without the banned words, at 375 x 812', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/reference-check')
  const card = page.locator('.rc-output')
  const meta = card.locator('.rc-verdict__meta')
  const count = card.locator('.rc-verdict b')
  const clean = async (at: string) => {
    await expect(count, at).toHaveText(/^\d+ of 12$/)
    expect(await card.innerText(), at).not.toMatch(BANNED)
  }

  // Support, Least-privilege: 12 of 12, the computed sentence within 200 px below the score.
  await hero(page).click()
  await expect(count).toHaveText('12 of 12')
  await expect(meta).toContainText('+67 points over the Permissive preset (4 of 12) · input_digest ')
  const note = card.locator('.rc-hint', { hasText: 'is expected here' })
  await expect(note).toHaveText("12 of 12 is expected here: this preset's settings match the rules the oracle applies to these requests. On the same 12 requests the Permissive preset matches 4 of 12, with 6 over-grants. To compare, use Run the Permissive preset below.")
  await expect(note.getByRole('link', { name: 'Run the Permissive preset' })).toHaveAttribute('href', '#rc-permissive')
  await expect(card.locator('#rc-permissive')).toHaveText('Run the Permissive preset')
  const gap = await page.evaluate(() => {
    const score = document.querySelector('.rc-verdict b')!.getBoundingClientRect()
    const hint = [...document.querySelectorAll('.rc-output .rc-hint')].find((p) => p.textContent!.includes('is expected here'))!.getBoundingClientRect()
    return hint.top - score.bottom
  })
  expect(gap).toBeGreaterThanOrEqual(0)
  expect(gap).toBeLessThanOrEqual(200)
  await clean('support, Least-privilege')
  await page.getByRole('button', { name: 'Change a tool → watch it void' }).click()
  await expect(card.getByRole('alert')).toContainText('VOID (code 4) — config drift.')
  await clean('support, Least-privilege, after Change a tool')

  // Run the Permissive preset: no sentence, and the line reads 0 points.
  await card.locator('#rc-permissive').click()
  await expect(count).toHaveText('4 of 12')
  await expect(meta).toContainText('0 points over the Permissive preset (4 of 12)')
  await expect(card.getByText('is expected here')).toHaveCount(0)
  await clean('support, Permissive')

  await page.getByRole('button', { name: /^Moderate/ }).click()
  await hero(page).click()
  await expect(meta).toContainText('points over the Permissive preset (4 of 12)')
  await expect(card.getByText('is expected here')).toHaveCount(0)
  await clean('support, Moderate')

  await page.getByRole('button', { name: /IAM least-privilege/ }).click()
  await hero(page).click()
  await expect(count).toHaveText('11 of 12')
  await expect(card.getByText('is expected here')).toHaveCount(0)
  await clean('IAM, Least-privilege')
  await page.getByRole('button', { name: /^Moderate/ }).click()
  await hero(page).click()
  await expect(meta).toContainText('+42 points over the Permissive preset (3 of 12)')
  await clean('IAM, Moderate')
})

test('release 8 T2C2 (M10.3, M10.5): per-run download names and the empty-field line', async ({ page }) => {
  await page.goto('/reference-check')
  const card = page.locator('.rc-output')
  const names: string[] = []
  for (const scenario of [/Customer-support agent/, /IAM least-privilege/]) {
    await page.getByRole('button', { name: scenario }).click()
    await hero(page).click()
    await expect(card.getByText(/^Left empty:/)).toHaveCount(0)
    const downloading = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Download signed policy-evaluation evidence' }).click()
    names.push((await downloading).suggestedFilename())
  }
  expect(names[0]).toMatch(/^reference-check\.support\.[0-9a-f]{8}\.json$/)
  expect(names[1]).toMatch(/^reference-check\.iam\.[0-9a-f]{8}\.json$/)

  await page.getByLabel('Model', { exact: true }).fill(' ')
  await page.getByLabel('Tools (comma-separated)', { exact: true }).fill(', ,')
  await hero(page).click()
  await expect(card.getByText(/^Left empty:/)).toHaveText('Left empty: Model, Tools. The input digest covers the values used in their place: Model "unnamed-agent"; Tools an empty list.')
})
