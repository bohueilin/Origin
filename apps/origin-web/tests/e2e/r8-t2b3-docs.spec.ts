import { test, expect, type Page } from '@playwright/test'
import { axe } from './axe'

// Release 8, T2B3: /docs, the evaluator guide (a static page: no page script, no analytics), its
// copy controls, its one-press /verify link, and the three body links to it from /verify, /proof
// and /reference-check. The commands and outputs on the page are run by scripts/docs-commands.test.mjs.

const GOOGLE = /google|doubleclick\.net|gstatic\.com/

test.beforeEach(async ({ page }) => {
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    return ['localhost', '127.0.0.1'].includes(url.hostname) && !url.pathname.startsWith('/api/') ? route.continue() : route.abort('blockedbyclient')
  })
})

// Every write the page makes, and whether the clipboard takes it.
const clipboard = (page: Page, ok: boolean) => page.addInitScript((ok) => {
  const writes: string[] = []
  Object.defineProperty(window, '__writes', { value: writes })
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (text: string) => (writes.push(text), ok ? Promise.resolve() : Promise.reject(new Error('denied'))) } })
}, ok)

test('/docs: one heading, no Google request, no sideways scroll from 320 to 1440 px, and 0 axe violations at 375 and 1280', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'mobile-chromium', 'sets its own widths; one run is enough')
  const asked: string[] = []
  page.on('request', (request) => asked.push(request.url()))
  await page.goto('/docs')
  await page.waitForLoadState('networkidle')
  await expect(page.locator('h1')).toHaveCount(1)
  await expect(page.locator('h1')).toHaveText('Evaluator guide')
  expect(asked.filter((url) => GOOGLE.test(new URL(url).hostname))).toEqual([])
  for (const width of [320, 360, 375, 430, 768, 960, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `${width} px`).toBeLessThanOrEqual(0)
    if (width !== 375 && width !== 1280) continue
    const { violations } = await axe(page).withTags(['wcag2a', 'wcag2aa']).analyze()
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`), `${width} px`).toEqual([])
  }
})

test('/docs copy controls: the clipboard gets the command; a failed copy says so and moves nothing; 44 px on phones', async ({ page }) => {
  await clipboard(page, false)
  await page.setViewportSize({ width: 320, height: 800 })
  await page.goto('/docs')
  const buttons = page.locator('main [data-copy-wrap] button')
  await expect(buttons).toHaveCount(5)
  const names = await buttons.allTextContents()
  for (let i = 0; i < names.length; i++) {
    const button = buttons.nth(i)
    const box = await button.boundingBox()
    expect(box!.width, names[i]).toBeGreaterThanOrEqual(44)
    expect(box!.height, names[i]).toBeGreaterThanOrEqual(44)
    // What follows the control's block on the page: it must not move when the copy fails. Rounded
    // to 0.01 px: Firefox's rect + scrollY differs in the 5th decimal between two reads.
    const below = () => button.evaluate((el) => { const block = el.closest('.dx-cmd')!; const next = block.nextElementSibling ?? block.parentElement!.nextElementSibling!; return Math.round((next.getBoundingClientRect().top + scrollY) * 100) / 100 })
    const before = await below()
    await button.click()
    const failed = names[i] === 'Copy the link' ? 'Copy unavailable: open the link instead' : 'Copy unavailable: select the command'
    await expect(button).toHaveText(failed)
    await expect(button.locator('xpath=ancestor::*[contains(@class,"dx-cmd")][1]//*[@data-copy-status]')).toHaveText(failed)
    expect(await below(), names[i]).toBe(before)
    await expect(page.getByText('Copied ✓')).toHaveCount(0)
  }
  // Back at rest after about two seconds, with the label it started with.
  await expect(buttons.first()).toHaveText(names[0], { timeout: 5_000 })
})

// Without the Clipboard API (or with scripts off) the copy controls stay hidden: the page's own
// display rule for the rows must not override [hidden].
test('/docs without the Clipboard API: no copy control shows', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'mobile-chromium', 'a CSS check; one run is enough')
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined }))
  await page.goto('/docs')
  await page.waitForLoadState('networkidle')
  await expect(page.locator('main [data-copy-wrap] button')).toHaveCount(5)
  await expect(page.locator('main [data-copy-wrap] button:visible')).toHaveCount(0)
})

test('/docs copy: a successful copy writes the shown commands and says "Command copied"', async ({ page }) => {
  await clipboard(page, true)
  await page.goto('/docs')
  // Found by what it copies: its text, and so its name, changes while "Copied ✓" shows.
  const button = page.locator('button[data-copy-of="cmd-clone cmd-recheck"]')
  await expect(button).toHaveText('Copy the re-check command')
  await button.click()
  await expect(button).toHaveText('Copied ✓')
  await expect(page.locator('#terminal [data-copy-status]').first()).toHaveText('Command copied')
  const shown = await page.locator('#cmd-clone, #cmd-recheck').allTextContents()
  expect(await page.evaluate(() => (window as unknown as { __writes: string[] }).__writes)).toEqual([shown.join('\n')])
})

test('/docs to /verify in one press: the edited record reads VOID with the digest first, and /verify links back to /docs#terminal', async ({ page }) => {
  await page.goto('/docs')
  await page.locator('#verify-edited').click()
  await expect(page).toHaveURL(/\/verify/)
  const verify = page.locator('#vfy-arrival').getByRole('button', { name: 'Verify this record', exact: true })
  await verify.click()
  await expect(page.locator('.vfy-verdict b')).toHaveText('VOID')
  await expect(page.locator('.vfy-log').first()).toContainText('digest — the unsigned envelope content-address does not recompute')
  const back = page.getByRole('link', { name: 'Evaluator guide' })
  await expect(back).toHaveAttribute('href', '/docs#terminal')
  await expect(page.getByText('Re-check this record in a terminal: Evaluator guide')).toBeVisible()
  await back.click()
  await expect(page).toHaveURL(/\/docs#terminal$/)
  await expect(page.locator('#terminal h2')).toBeInViewport()
})

test('/reference-check and /proof link to /docs in their bodies; the result card keeps one filled button', async ({ page }) => {
  await page.goto('/reference-check')
  await page.locator('.rc-policy').getByRole('button', { name: 'Run the reference check', exact: true }).click()
  const line = page.getByText('Re-check this record in a terminal: Evaluator guide')
  await expect(line).toBeVisible()
  await expect(line.getByRole('link', { name: 'Evaluator guide' })).toHaveAttribute('href', '/docs#terminal')
  // The link is text: the download row keeps its one filled button, and the line adds none.
  await expect(page.locator('main .rc-actions', { hasText: 'Download signed policy-evaluation evidence' }).locator('.btn--primary:visible')).toHaveCount(1)
  await expect(line.locator('.btn')).toHaveCount(0)
  // The line keeps a gap below the copy row, and the link's two words stay on one line at 375 px,
  // where they wrapped.
  const size = page.viewportSize()!
  await page.setViewportSize({ width: 375, height: size.height })
  const spacing = await line.evaluate((p) => ({
    gap: p.getBoundingClientRect().top - p.previousElementSibling!.getBoundingClientRect().bottom,
    linkLines: p.querySelector('a')!.getClientRects().length,
  }))
  expect(spacing.gap).toBeGreaterThanOrEqual(10)
  expect(spacing.linkLines).toBe(1)
  await page.setViewportSize(size)
  await page.goto('/proof')
  const docs = page.locator('.tr2-verify').getByRole('link', { name: 'Evaluator guide' })
  await expect(docs).toHaveAttribute('href', '/docs')
  // Styled by the page's existing text-link class, not an inline style attribute.
  await expect(docs).toHaveClass('rung__link')
  expect(await docs.getAttribute('style')).toBeNull()
  // A link on its own line: a 44 px target on phones.
  if ((page.viewportSize()?.width ?? 1280) < 761) expect((await docs.boundingBox())!.height).toBeGreaterThanOrEqual(44)
})
