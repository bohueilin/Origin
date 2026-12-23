import { test, expect, type Page } from '@playwright/test'

// Release 6 Phase 4 follow-up — Gate 7: tap targets on a phone
// At 375 × 812 (and, from Release 7, at 360 × 800 and 430 × 932) every visible interactive
// target on the sixteen public routes is at least 44 × 44 CSS px, and no route scrolls sideways. Boxed controls (buttons, tabs, chips,
// selects, fields, disclosures) take a real 44 px minimum below 761px. A link inside running
// text grows its box with vertical padding, which an inline box adds without moving any
// line, and any sideways padding is cancelled by an equal negative margin. A control wrapped
// in its label (a visually hidden file input, a checkbox) is measured by the label, which is
// what the finger hits. Visually hidden skip links (1 × 1 until focused) are not targets yet.
// A link inside a closed disclosure is measured too: it is not on screen until the disclosure
// opens, but the browser reports the box it opens with (the same box, measured closed and open).

const ROUTES = ['/', '/trust', '/labs', '/brief', '/verify', '/over-grant', '/security', '/reference-check', '/reference-check-vs-runtime', '/simulation', '/operations', '/proving-ground', '/proof', '/app', '/capture', '/foundry']

test.beforeEach(async ({ page }) => {
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    return ['localhost', '127.0.0.1'].includes(url.hostname) && !url.pathname.startsWith('/api/')
      ? route.continue() : route.abort('blockedbyclient')
  })
})

// Release 7 (R15): the same sweep runs at 360 × 800 and 430 × 932 as well as 375 × 812, so the
// "none at 360, 375 and 430 px" claim is a rendered result of this spec, not a commit message.
// Release 8 (R15): the sideways-scroll check runs at the seven widths the record names, 360,
// 375, 430, 768, 960, 1280 and 1919 px, and from step 8 at 667 x 375, a phone held sideways:
// 16 routes × 8 widths = 128 route-widths. The 44 × 44 rule is a touch rule (Gate 7, below
// 761 px), so the tap sweep runs at the phone widths. At 667 x 375 it is a test of its own,
// so a tap failure there cannot hide a sideways scroll at that width.
const PHONES = [[360, 800], [375, 812], [430, 932]] as const
const SIDEWAYS = [667, 375] as const
const WIDTHS = [...PHONES, SIDEWAYS, [768, 1024], [960, 800], [1280, 800], [1919, 998]] as const

const open = async (page: Page, route: string, width: number, height: number) => {
  await page.setViewportSize({ width, height })
  await page.goto(route)
  await page.evaluate(() => document.fonts.ready)
  await expect(page.locator('h1:visible').first()).toBeVisible()
  // Four routes add controls after the heading, once a JSON file has loaded: /capture its
  // sixteen template cards (two buttons a card), and /, /trust and /foundry a few links.
  // Measured before that, the sweep passed without seeing them, so it waits for the network
  // to go quiet and for /capture's "Loading reference floors…" to be replaced.
  await page.waitForLoadState('networkidle')
  await expect(page.locator('.floorlib-loading')).toHaveCount(0)
}

// Every visible target under 44 x 44, read in one pass.
const smallTargets = (page: Page) => page.evaluate(() => {
  const selector = 'a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button], [role=tab], [role=link], [role=slider], [role=switch], [role=checkbox], [role=radio], [tabindex]:not([tabindex="-1"])'
  const found: string[] = []
  for (const el of document.querySelectorAll<HTMLElement>(selector)) {
    const rect = el.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0) continue
    if (getComputedStyle(el).visibility === 'hidden' || el.closest('[hidden], [inert], [aria-hidden="true"]')) continue
    if (rect.width <= 1 && rect.height <= 1) continue
    let { width, height } = rect
    const label = el.closest('label')
    if (label && el.matches('input') && (width < 43.5 || height < 43.5)) ({ width, height } = label.getBoundingClientRect())
    if (width >= 43.5 && height >= 43.5) continue
    const name = (el.getAttribute('aria-label') || el.textContent || el.getAttribute('type') || '').trim().replace(/\s+/g, ' ').slice(0, 40)
    found.push(`${el.tagName.toLowerCase()} "${name}" ${Math.round(width)}x${Math.round(height)}`)
  }
  return found
})

for (const [width, height] of WIDTHS) for (const route of ROUTES) {
  const phone = PHONES.some(([w]) => w === width)
  test(`gate 7: ${route} at ${width} px does not scroll sideways${phone ? ', and every tap target is at least 44 x 44' : ''}`, async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-chromium', 'the viewport is set explicitly')
    await open(page, route, width, height)
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow, `sideways scroll on ${route} at ${width} px`).toBeLessThanOrEqual(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `scrollWidth within innerWidth on ${route} at ${width} px`).toBe(true)
    if (!phone) return
    expect(await smallTargets(page), `targets under 44 x 44 on ${route}`).toEqual([])
  })
}

for (const route of ROUTES) {
  test(`gate 7: ${route} at 667 x 375, every tap target is at least 44 x 44`, async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-chromium', 'the viewport is set explicitly')
    await open(page, route, ...SIDEWAYS)
    expect(await smallTargets(page), `targets under 44 x 44 on ${route}`).toEqual([])
  })
}

// The edges of the 601 to 760 px block in a11y.css, on /trust (buttons and footer links) and on
// / (text links that cinematic.css sizes only up to 680 px): if the block is narrowed, one fails.
for (const route of ['/trust', '/']) for (const width of [601, 760]) {
  test(`gate 7: ${route} at ${width} x 375, every tap target is at least 44 x 44`, async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-chromium', 'the viewport is set explicitly')
    await open(page, route, width, 375)
    expect(await smallTargets(page), `targets under 44 x 44 on ${route} at ${width} px`).toEqual([])
  })
}
