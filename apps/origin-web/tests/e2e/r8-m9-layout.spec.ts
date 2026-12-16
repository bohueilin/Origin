import { test, expect, type Page } from '@playwright/test'

// Release 8, M9.6 and M9.7: no word split across lines in the /trust data table or the /brief
// legend; a tap on any line of a link lands on that link; and four small alignment faults.

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'mobile-chromium', 'the viewport is set explicitly; one desktop project is enough')
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    return ['localhost', '127.0.0.1'].includes(url.hostname) && !url.pathname.startsWith('/api/') ? route.continue() : route.abort('blockedbyclient')
  })
})

/** Words (runs of letters and digits, so a break at a hyphen or slash is not a split) whose glyphs land on more than one line. */
const splitWords = (page: Page, selector: string) => page.evaluate((selector) => {
  const split: string[] = []
  for (const cell of document.querySelectorAll(selector)) {
    const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
      for (const match of node.data.matchAll(/[\p{L}\p{N}]+/gu)) {
        const range = document.createRange()
        range.setStart(node, match.index!)
        range.setEnd(node, match.index! + match[0].length)
        const tops = new Set([...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top)))
        if (tops.size > 1) split.push(match[0])
      }
    }
  }
  return split
}, selector)

for (const width of [360, 375, 430, 768]) test(`M9.6: no word splits across lines in the /trust table or the /brief legend at ${width} px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 })
  await page.goto('/trust')
  await page.evaluate(() => document.fonts.ready)
  expect(await splitWords(page, '#data .editorial-table :is(th, td)')).toEqual([])
  const firstColumn = await page.locator('#data .editorial-table th').first().evaluate((th) => th.getBoundingClientRect().width)
  expect(firstColumn).toBeGreaterThanOrEqual(110)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await page.goto('/brief')
  await page.evaluate(() => document.fonts.ready)
  expect(await splitWords(page, '.brief-stages__key li')).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
})

// Every served route, with the 404 page and the two legal pages.
const ROUTES = ['/', '/trust', '/labs', '/brief', '/verify', '/over-grant', '/security', '/reference-check', '/reference-check-vs-runtime', '/simulation', '/operations', '/proving-ground', '/proof', '/app', '/capture', '/foundry', '/404.html', '/legal/privacy-policy.html', '/legal/terms-of-service.html']

for (const width of [360, 375, 430]) test(`M9.7: a tap anywhere on the text of each line of a link lands on that link, on every route, at ${width} px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 800 })
  const mismatches: string[] = []
  for (const route of ROUTES) {
    await page.goto(route)
    // Late-loading links (the /capture library, the gate and bench strips) are measured too.
    await page.waitForLoadState('networkidle')
    await expect(page.locator('.floorlib-loading')).toHaveCount(0)
    const found = await page.evaluate(() => {
      const bad: string[] = []
      const name = (a: Element | null | undefined) => (a?.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 40)
      for (const link of document.querySelectorAll('a[href]')) {
        // The header's links are measured with its menu closed; a closed disclosure draws nothing.
        if (link.closest('[hidden], [inert], [aria-hidden="true"], .site-header, details:not([open])')) continue
        if (getComputedStyle(link).visibility === 'hidden') continue
        // Each line of the link's text (its glyphs, not its padded box), measured after scrolling it
        // to the middle of the view.
        const textLines = () => {
          const rects: DOMRect[] = []
          const walker = document.createTreeWalker(link, NodeFilter.SHOW_TEXT)
          for (let node = walker.nextNode(); node; node = walker.nextNode()) {
            const range = document.createRange()
            range.selectNodeContents(node)
            rects.push(...[...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0))
          }
          return rects
        }
        textLines().forEach((_, i) => {
          link.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' })
          const r = textLines()[i]
          // Nine points over the line's glyph box, not only its centre: a neighbour's padded box
          // reached 80-85% of the way down a line before this was checked.
          for (const fy of [0.1, 0.5, 0.9]) for (const fx of [0.1, 0.5, 0.9]) {
            const hit = document.elementFromPoint(r.x + r.width * fx, r.y + r.height * fy)
            if (hit && !hit.closest('.site-header') && hit.closest('a') !== link) bad.push(`"${name(link)}" text box ${i + 1} at ${fx * 100}%, ${fy * 100}% -> ${hit.closest('a') ? `"${name(hit.closest('a'))}"` : hit.tagName}`)
          }
        })
      }
      return bad
    })
    mismatches.push(...found.map((line) => `${route}: ${line}`))
  }
  expect(mismatches).toEqual([])
})

/** True when a point of any path in the SVG falls inside a text box. */
const pathCrossesText = (page: Page, selector: string) => page.locator(selector).evaluate((svg: SVGSVGElement) => {
  const boxes = [...svg.querySelectorAll('text')].map((t) => ({ text: t.textContent, box: t.getBBox() }))
  const crossed = new Set<string>()
  for (const path of svg.querySelectorAll('path')) {
    const length = path.getTotalLength()
    for (let s = 0; s <= length; s += 0.5) {
      const p = path.getPointAtLength(s)
      for (const { text, box } of boxes) if (p.x >= box.x && p.x <= box.x + box.width && p.y >= box.y && p.y <= box.y + box.height) crossed.add(text ?? '')
    }
  }
  return [...crossed]
})

for (const width of [360, 375, 430]) test(`M9.7: four alignment faults are gone at ${width} px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 800 })
  // /trust phone diagram: no connector crosses a label.
  await page.goto('/trust')
  const mobile = page.locator('[data-diagram="posture"] svg').last()
  await expect(mobile).toBeVisible()
  expect(await pathCrossesText(page, '[data-diagram="posture"] svg:last-of-type')).toEqual([])
  // 404: the text and the image share one left edge, and the brand clears the code line.
  await page.goto('/404.html')
  const edges = await page.evaluate(() => ({
    text: document.querySelector('.nf__inner h1')!.getBoundingClientRect().left,
    image: document.querySelector('.nf__visual')!.getBoundingClientRect().left,
    brandBottom: document.querySelector('.nf .brand')!.getBoundingClientRect().bottom,
    codeTop: document.querySelector('.nf__code')!.getBoundingClientRect().top,
  }))
  expect(Math.abs(edges.text - edges.image)).toBeLessThanOrEqual(0.5)
  expect(edges.codeTop - edges.brandBottom).toBeGreaterThanOrEqual(8)
  // The explainer's five h2s sit the same distance above the block that follows each.
  await page.goto('/reference-check-vs-runtime')
  const gaps = await page.locator('main h2').evaluateAll((heads) => heads.map((h) => Math.round(h.nextElementSibling!.getBoundingClientRect().top - h.getBoundingClientRect().bottom)))
  expect(gaps).toHaveLength(5)
  expect(new Set(gaps).size, `gaps ${gaps.join(', ')}`).toBe(1)
  // Its two cards leave the same gap between the paragraph and the links under it.
  const linkGaps = await page.locator('.mode-card').evaluateAll((cards) => cards.map((card) => {
    const links = card.querySelector(':scope > .mode-links, :scope > p:has(> a:only-child)')!
    return Math.round(links.getBoundingClientRect().top - links.previousElementSibling!.getBoundingClientRect().bottom)
  }))
  expect(linkGaps).toHaveLength(2)
  expect(linkGaps[0]).toBeGreaterThan(0)
  expect(linkGaps[1], `gaps ${linkGaps.join(', ')}`).toBe(linkGaps[0])
})

// Repair (W03 gate run): a paint made while the header is half parsed, with the brand's logo in and
// its name not yet, drew the brand 6 px lower and then moved it (DejaVu Sans pass, /proof at 1919).
// The brand's box now holds the name's height, so the name arriving moves nothing.
const HEADER_PAGES = ['/', '/brief', '/app', '/labs', '/operations', '/over-grant', '/proof', '/proving-ground', '/security', '/reference-check-vs-runtime', '/simulation', '/reference-check', '/verify', '/trust']
test('W03: the header brand stays put whether or not its name is there yet', async ({ page }) => {
  // Slow: 84 page loads (14 pages at 6 widths), 36 to 45 s on a CI runner (about 28 s here).
  test.setTimeout(120_000)
  for (const route of HEADER_PAGES) {
    for (const width of [1919, 1280, 761, 700, 375, 360]) {
      await page.setViewportSize({ width, height: 800 })
      await page.goto(route, { waitUntil: 'load' })
      const brand = page.locator('.site-header .brand')
      const before = await brand.evaluate((el) => { const r = el.getBoundingClientRect(); return { top: r.top, height: r.height } })
      await brand.locator('.brand__name').evaluate((name) => name.remove())
      const after = await brand.evaluate((el) => { const r = el.getBoundingClientRect(); return { top: r.top, height: r.height } })
      expect(after, `${route} at ${width}px`).toEqual(before)
    }
  }
})
