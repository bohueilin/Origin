import { test, expect, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { verifyArtifact } from '../../src/verify/detect.mjs'

// Release 8, M9.1-M9.3: /app gets the shared header, says its scripted states are scripted, and
// shows one brand lockup. The viewport is set in each test, so only desktop-chromium runs them.

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'mobile-chromium', 'the viewport is set explicitly; one desktop project is enough')
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    return ['localhost', '127.0.0.1'].includes(url.hostname) && !url.pathname.startsWith('/api/') ? route.continue() : route.abort('blockedbyclient')
  })
})

async function header(page: Page, route: string) {
  await page.goto(route)
  await page.waitForLoadState('load')
  await expect(page.locator('html')).toHaveClass(/nav-bound/)
  return page.evaluate(() => ({
    height: document.querySelector('.site-header')!.getBoundingClientRect().height,
    brandX: document.querySelector('.site-header .brand')!.getBoundingClientRect().x,
    classes: document.documentElement.className,
    overflow: document.documentElement.scrollWidth - window.innerWidth,
  }))
}

for (const width of [320, 360, 375, 430, 768, 960]) test(`M9.1: /app has the shared header at ${width} px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 800 })
  const trust = await header(page, '/trust')
  const app = await header(page, '/app')
  expect(Math.abs(app.height - trust.height), `/app ${app.height} px vs /trust ${trust.height} px`).toBeLessThanOrEqual(1)
  expect(app.brandX).toBeGreaterThanOrEqual(width >= 768 ? 24 : 16)
  expect(app.classes).toMatch(/\bnav-ready\b/)
  expect(app.classes).toMatch(/\bnav-bound\b/)
  expect(app.overflow).toBe(0)
  const burger = page.getByRole('button', { name: 'Open menu' })
  await expect(burger).toBeVisible()
  const box = (await burger.boundingBox())!
  expect(box.width).toBeGreaterThanOrEqual(44)
  expect(box.height).toBeGreaterThanOrEqual(44)
  const trustLink = page.getByRole('navigation', { name: 'Primary' }).getByRole('link', { name: 'Trust', exact: true })
  await expect(trustLink).toBeHidden()
  await burger.click()
  await expect(page.locator('[data-nav-toggle]')).toHaveAttribute('aria-expanded', 'true')
  await expect(trustLink).toBeVisible()
  await page.locator('[data-nav-toggle]').click()
  await expect(page.locator('[data-nav-toggle]')).toHaveAttribute('aria-expanded', 'false')
  await expect(trustLink).toBeHidden()
  // One header action, as on the other site-header pages.
  await expect(page.locator('.site-header a.btn:visible')).toHaveCount(1)
})

test('M9.1: at 320 x 256 (400% zoom) no focused element on /app is hidden under the header', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 256 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/app')
  await page.waitForLoadState('load')
  await expect(page.locator('html')).toHaveClass(/nav-bound/)
  const stops = await page.evaluate(() => document.querySelectorAll('a[href], button, summary, [tabindex="0"]').length)
  const covered: string[] = []
  for (const key of ['Tab', 'Shift+Tab']) {
    for (let i = 0; i < stops + 4; i++) {
      await page.keyboard.press(key)
      // Wait until the focus scroll has settled before measuring.
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
      const hidden = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null
        if (!el || el === document.body || el.closest('.site-header')) return null
        const r = el.getBoundingClientRect()
        const bottom = document.querySelector('.site-header')!.getBoundingClientRect().bottom
        // Fully covered: wholly within the header's band and not drawn over it (the skip link is).
        const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
        const drawn = top !== null && (el === top || el.contains(top))
        return r.bottom <= bottom && !drawn ? `${el.tagName} "${(el.textContent ?? '').trim().slice(0, 30)}" bottom ${Math.round(r.bottom)} under header ${Math.round(bottom)}` : null
      })
      if (hidden) covered.push(`${key}: ${hidden}`)
    }
  }
  expect(covered).toEqual([])
})

// M9.2: the scripted states say they are scripted.
const TRACE = JSON.parse(readFileSync(join(process.cwd(), 'public', 'proof', 'tr-a002.json'), 'utf8')) as {
  risk_owner: string
  events: { action: string; ts: string }[]
}
const at = (action: string) => TRACE.events.find((e) => e.action === action)!.ts.slice(11, 19)

for (const [width, height] of [[1280, 800], [375, 812]] as const) test(`M9.2: /app labels its scripted states as scripted at ${width} px`, async ({ page }) => {
  await page.setViewportSize({ width, height })
  await page.goto('/app')
  const tabs = page.getByRole('tab')
  await expect(tabs).toHaveCount(3)
  for (let i = 0; i < 3; i++) {
    await tabs.nth(i).click()
    await expect(tabs.nth(i)).toHaveAttribute('aria-selected', 'true')
    const panel = page.locator('.scen:visible')
    await expect(panel).toHaveCount(1)
    const text = await page.locator('body').innerText()
    for (const banned of [/hash-chain/i, /identity verified/i, /real-money/i, /authored/]) expect(text, String(banned)).not.toMatch(banned)
    const badges = await panel.locator('.st').allInnerTexts()
    expect(badges.map((b) => b.trim().toLowerCase())).not.toContain('verified')
    // Nothing in the audit-chain card is drawn in the verify colour.
    const card = panel.locator('section.p').filter({ has: page.locator('.p__h', { hasText: /^Audit chain$/ }) })
    await expect(card).toHaveCount(1)
    const verifyColour = await card.evaluate((root) => [root, ...root.querySelectorAll('*')].filter((el) => {
      const s = getComputedStyle(el)
      return [s.color, s.backgroundColor, s.borderTopColor].includes('rgb(15, 122, 87)')
    }).map((el) => el.textContent?.trim()))
    expect(verifyColour).toEqual([])
    // The chain label itself is drawn in ink (--ink, #272d26), as the decision record says.
    expect(await card.locator('.chain').evaluate((el) => getComputedStyle(el).color)).toBe('rgb(39, 45, 38)')
    await expect(card.locator('a[href="/proof#tr-a002"]')).toBeVisible()
    // The viewable JSON and the downloaded file hold no "valid" audit chain, and /verify's own
    // module does not recognise the file.
    const shown = JSON.parse((await panel.locator('details.json pre').textContent())!)
    expect(shown.audit_chain).not.toBe('valid')
    const download = page.waitForEvent('download')
    await panel.getByRole('button', { name: 'Download simulated evidence JSON' }).click()
    const file = JSON.parse(readFileSync(await (await download).path(), 'utf8'))
    expect(file).toEqual(shown)
    expect(file.audit_chain).not.toBe('valid')
    const report = await verifyArtifact(file)
    expect(report.verdict).toBe('UNRECOGNIZED')
    const pkg = panel.locator('section.export')
    await expect(pkg).toContainText('no digest or signature')
    await expect(pkg).toContainText(`/verify reports it as ${report.verdict.toLowerCase()}`)
    await expect(pkg.locator('a[href="/verify"]')).toBeVisible()
    await expect(pkg.locator('a[href="/reference-check"]')).toBeVisible()
  }
})

test('M9.2: the refund scenario takes its times and its owner from the published TR-A002 trace', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/app')
  const refund = page.locator('#scen-refund')
  expect(await refund.locator('.log time').allTextContents()).toEqual([at('proxy.held'), at('approval.granted'), at('proxy.executed_sandbox'), at('proxy.blocked')])
  // Each line names the event its time belongs to: a line that says the proposal arrived carries
  // proposal.created's time, not proxy.held's.
  for (const line of await refund.locator('.log li').allInnerTexts()) {
    if (/proposal received/i.test(line)) expect(line).toContain(at('proposal.created'))
  }
  await expect(refund).toContainText(`Approved for this one action, at ${at('approval.granted')}.`)
  const text = await refund.innerText()
  expect(text).not.toContain('payments on-call')
  expect(text.split(TRACE.risk_owner).length - 1).toBeGreaterThanOrEqual(3)
})

// M9.3: one brand lockup on /app and on the 404 page.
test('M9.3: /app shows one brand image and loads no PNG logo', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const requested: string[] = []
  page.on('request', (request) => requested.push(new URL(request.url()).pathname))
  await page.goto('/app')
  await page.waitForLoadState('networkidle')
  const brands = await page.evaluate(() => [...document.querySelectorAll('img')].filter((img) => !img.closest('footer') && /origin-(mark|logo)/.test(img.src)).length)
  expect(brands).toBe(1)
  expect(requested.filter((path) => /\/origin-logo-.*\.png$/.test(path))).toEqual([])
  await expect(page.getByText('Evidence Console', { exact: true })).toBeVisible()
  await expect(page.getByText('Illustrative console · simulated scenario data (scripted)', { exact: true })).toBeVisible()
})

test('M9.3: the 404 page shows the mark beside the wordmark and loads its illustration eagerly', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/404.html')
  const mark = page.locator('.nf .brand img')
  await expect(mark).toHaveAttribute('src', /\/brand\/origin-mark-[\d-]+\.svg$/)
  await expect(mark).toBeVisible()
  await expect(page.locator('.nf .brand .brand__name')).toHaveText('Origin')
  expect(await page.locator('.nf__visual img').getAttribute('loading')).not.toBe('lazy')
})

// Without JavaScript the nav stays expanded; each of its links keeps a 44 px tap height, as it
// had before M9 removed /app's own fallback block.
for (const width of [320, 375, 760]) test(`M9.1: without JavaScript the /app header links are at least 44 px tall at ${width} px`, async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width, height: 812 } })
  const page = await context.newPage()
  await page.goto('/app')
  const heights = await page.locator('.site-nav a').evaluateAll((links) => links.map((a) => [a.textContent!.trim(), a.getBoundingClientRect().height] as const))
  expect(heights.length).toBeGreaterThan(0)
  for (const [name, height] of heights) expect(height, name).toBeGreaterThanOrEqual(44)
  await context.close()
})
