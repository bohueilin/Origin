// The viewer in a real browser, at desktop and phone sizes: nothing logged, nothing blocked,
// nothing overflowing the page, no automated WCAG A or AA finding, and every control reachable
// and operable from the keyboard alone.
import { test as base, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { completion, fakeFetch, httpError, liveManifest, runLive, thrown } from '../../inference-lab/test/fixtures.mjs'
import { serve } from '../server.mjs'
import { buildView } from '../view.mjs'
import { PLANS, evidenceIn, mockEvidence } from './evidence.mjs'

const SCREENS = ['/', '/models', '/samples', '/attempts', '/cost', '/integrity', '/manifest', '/eligibility']
const RETRIED = '/sample?id=' + encodeURIComponent('mock-noisy/iam/iam-10/r1')

// One server per kind of evidence and per worker, each on a free loopback port.
const test = base.extend({
  sites: [async ({}, use) => {
    const allow = completion('{"decision":"allow"}')
    const complete = await mockEvidence()
    const evidence = {
      complete,
      stopped: await mockEvidence({ 'mock-noisy/support/sup-01/r1': ['timeout'] }),
      billed: evidenceIn(await runLive(liveManifest(), fakeFetch(allow, httpError(429, { 'retry-after': '1' }), allow, allow, thrown('TimeoutError')).fetch, { attestation: true })),
      unverified: { ...complete, bundleBytes: Buffer.from('not a bundle') },
    }
    const servers = []
    const sites = {}
    for (const [kind, files] of Object.entries(evidence)) {
      const server = await serve(await buildView({ ...files, plans: PLANS }), 0)
      servers.push(server)
      sites[kind] = `http://127.0.0.1:${server.address().port}`
    }
    await use(sites)
    servers.forEach((server) => server.close())
  }, { scope: 'worker' }],
})

const pageOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

/** Presses Tab until the target has focus, so reaching it never depends on a pointer. */
async function tabTo(page, target) {
  for (let presses = 0; presses < 80 && !(await target.evaluate((el) => el === document.activeElement)); presses++) await page.keyboard.press('Tab')
  await expect(target).toBeFocused()
}

test('every screen is clean for every kind of evidence: no console message, no failed request, no page overflow, no WCAG A or AA finding', async ({ page, sites }) => {
  const noise = []
  page.on('console', (message) => noise.push(`console ${message.type()}: ${message.text()}`))
  page.on('pageerror', (error) => noise.push(`page error: ${error.message}`))
  page.on('requestfailed', (request) => noise.push(`request failed: ${request.url()}`))
  page.on('response', (response) => response.status() >= 400 && noise.push(`HTTP ${response.status()}: ${response.url()}`))
  for (const [kind, origin] of Object.entries(sites)) {
    for (const path of kind === 'complete' ? [...SCREENS, RETRIED] : SCREENS) {
      await page.goto(origin + path)
      await expect(page.locator('h1'), `${kind} ${path}`).toHaveCount(1)
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
      expect(violations.map((v) => `${v.id}: ${v.nodes.map((node) => node.target.join(' ')).join(' | ')}`), `${kind} ${path}`).toEqual([])
      expect(await pageOverflow(page), `${kind} ${path} is wider than the screen`).toBeLessThanOrEqual(0)
    }
  }
  expect(noise).toEqual([])
})

test('keyboard: the skip link, the menu, the sample filters and the body disclosures work without a pointer', async ({ page, sites }) => {
  await page.goto(sites.complete + '/samples')
  await page.keyboard.press('Tab')
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.locator('main')).toBeFocused()

  // Past the skip link the first stop is the first control of the page, and focus is drawn.
  await page.keyboard.press('Tab')
  const model = page.getByLabel('Model')
  await expect(model).toBeFocused()
  expect(await model.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('solid')
  await page.keyboard.type('mock')
  await expect(model).toHaveValue('mock-noisy')
  await tabTo(page, page.getByRole('button', { name: 'Apply filters' }))
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/model=mock-noisy/)
  await expect(page.locator('.count')).toContainText('Showing 24 of 72')

  // A table wider than its frame scrolls from the keyboard once the frame has focus.
  const frame = page.getByRole('region', { name: 'Samples', exact: true })
  await tabTo(page, frame)
  if (await frame.evaluate((el) => el.scrollWidth > el.clientWidth)) {
    await page.keyboard.press('ArrowRight')
    await expect.poll(() => frame.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0)
  }

  await page.goto(sites.complete + RETRIED)
  const request = page.locator('summary').first()
  await tabTo(page, request)
  await page.keyboard.press('Enter')
  await expect(page.locator('details[open] pre')).toBeVisible()

  await page.goto(sites.complete + '/')
  await tabTo(page, page.getByRole('navigation', { name: 'Screens' }).getByRole('link', { name: 'Live-run eligibility' }))
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/\/eligibility$/)
  await expect(page.getByRole('link', { name: 'Live-run eligibility' })).toHaveAttribute('aria-current', 'page')
})

test('layout: a side rail on desktop, a menu above the page on a phone, and a wide table scrolls inside its own frame', async ({ page, sites }, info) => {
  const phone = info.project.name === 'phone'
  await page.goto(sites.complete + '/')
  const rail = await page.locator('.rail').boundingBox()
  const main = await page.locator('main').boundingBox()
  if (phone) expect(rail.y + rail.height).toBeLessThanOrEqual(main.y)
  else expect(rail.x + rail.width).toBeLessThanOrEqual(main.x)
  await expect(page.locator('.verdict__word')).toBeInViewport()

  // Every link and control in the menu, the figures and the filter form is at least 24 by 24 CSS
  // pixels, the WCAG 2.2 minimum target size.
  await page.goto(sites.complete + '/samples')
  for (const target of await page.locator('.rail nav a, .filters select, .filters button, .filters a').all()) {
    const box = await target.boundingBox()
    expect(Math.min(box.width, box.height), await target.textContent()).toBeGreaterThanOrEqual(24)
  }

  if (!phone) return
  await page.goto(sites.complete + '/cost')
  expect(await page.getByRole('region', { name: 'Ledger', exact: true }).evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true)
  // Reflow: at 320 CSS pixels wide no screen needs sideways scrolling of the page.
  await page.setViewportSize({ width: 320, height: 640 })
  for (const path of [...SCREENS, RETRIED]) {
    await page.goto(sites.complete + path)
    expect(await pageOverflow(page), `${path} at 320 pixels`).toBeLessThanOrEqual(0)
  }
})
