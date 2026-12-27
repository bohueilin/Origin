import { test, expect, type Frame, type Page } from '@playwright/test'

// Second design release — /specimen-report: layout and print
// From 761 px up the label shares a row with the two return links, the request and the policy sit
// above the three comparison cells, section 3 is a two-by-two checklist across the page, sections
// 4 and 5 share a row and section 6 runs the full width. On phones everything is one column,
// except that the policy's decision and the answer key stay side by side. The label is one line
// from 1000 px and three lines below that, and no line of it ends with a dot. At every size
// nothing scrolls sideways, no text is wider than its box, and no word of a result pair, request
// id or dollar figure breaks across lines; on phones every link and button is at least 44 x 44.
// Each path link in section 4 is drawn on one line. The decision is one line from 1280 px. It,
// the section headings and the values in section 2 never end in a short leftover line. Section 1 starts less than 60 px
// below the introduction, and text at 200% does not make a 320 px screen scroll sideways. On paper
// the page is one sheet, A4 or Letter, with every word at 10.5 px or more, with JavaScript on and
// off. The fallback-font check runs this file in Verdana and DejaVu Sans as well.

const LABEL = '.brief__top [data-specimen-label]'
const ONE_LINE = ['Authored example · fictional workflow · no customer data']
const THREE_LINES = ['Authored example', 'fictional workflow', 'no customer data']

const localOnly = (page: Page) => page.route('**/*', (route) => {
  const url = new URL(route.request().url())
  return ['localhost', '127.0.0.1'].includes(url.hostname) && !url.pathname.startsWith('/api/') ? route.continue() : route.abort('blockedbyclient')
})

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-chromium', 'viewports are set explicitly')
  await localOnly(page)
})

/** The page as it stands: whether it scrolls sideways, which text is wider than its box, what
 *  breaks across lines and should not, and which links or buttons are under 44 x 44. */
const fit = (page: Page) => page.evaluate(() => {
  const shown = (el: Element) => el.checkVisibility({ visibilityProperty: true })
  const name = (el: Element) => `${el.tagName.toLowerCase()} "${(el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 40)}"`
  // Inline elements are left out: their client width is 0, and Firefox still gives them a scroll width.
  const clipped = [...document.querySelectorAll('body *')]
    .filter((el) => shown(el) && getComputedStyle(el).display !== 'inline' && el.scrollWidth > el.clientWidth + 1 && [...el.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim()))
    .map(name)
  // The request id and a figure with its dollar sign stay whole everywhere; in a result pair, so
  // does every word (a run of letters and digits). One is split when its glyphs land on two lines.
  const split: string[] = []
  const walker = document.createTreeWalker(document.querySelector('main')!, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    const whole = node.parentElement!.closest('.specimen__pairs') ? /sup-\d+|\$\d+|[\p{L}\p{N}]+/gu : /sup-\d+|\$\d+/g
    for (const word of node.data.matchAll(whole)) {
      const range = document.createRange()
      range.setStart(node, word.index)
      range.setEnd(node, word.index + word[0].length)
      if (new Set([...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top))).size > 1) split.push(word[0])
    }
  }
  const small = [...document.querySelectorAll('a[href], button')].filter(shown).flatMap((el) => {
    const { width, height } = el.getBoundingClientRect()
    return width < 43.5 || height < 43.5 ? [`${name(el)} ${Math.round(width)}x${Math.round(height)}`] : []
  })
  return { sideScroll: document.documentElement.scrollWidth > innerWidth, clipped, split, small }
})

const boxes = (page: Page | Frame, selector: string) => page.locator(selector).evaluateAll((els) => els.map((el) => {
  const { left, right, top, bottom } = el.getBoundingClientRect()
  return { left, right, top, bottom }
}))

/** The matched boxes by number (1 is the first), grouped by shared top edge, top row first. */
const rows = async (page: Page | Frame, selector: string) => {
  const tops = (await boxes(page, selector)).map((box) => Math.round(box.top))
  return [...new Set(tops)].sort((a, b) => a - b).map((top) => tops.flatMap((t, i) => (t === top ? [i + 1] : [])))
}

/** The text of an element as it is drawn, line by line. */
const drawnLines = (page: Page, selector: string) => page.locator(selector).evaluate((el) => {
  const lines = new Map<number, string>()
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    // Below 1000 px each of the label's dots sits in a zero-height box that hides it.
    const box = node.parentElement!
    if (box.getBoundingClientRect().height === 0 && getComputedStyle(box).overflow === 'hidden') continue
    for (let i = 0; i < node.length; i += 1) {
      const range = document.createRange()
      range.setStart(node, i)
      range.setEnd(node, i + 1)
      const glyph = range.getBoundingClientRect()
      if (glyph.width > 0) lines.set(Math.round(glyph.top), (lines.get(Math.round(glyph.top)) ?? '') + node.data[i])
    }
  }
  return [...lines.values()].map((line) => line.trim())
})

/** The decision, the section headings and the values in section 2 that end in a leftover: a last
 *  line under half as wide as the widest. */
const leftovers = (page: Page) => page.locator('.specimen__decision, .brief__card h2, .specimen__pairs dd').evaluateAll((els) => els.filter((el) => {
  const text = document.createRange()
  text.selectNodeContents(el)
  const lines = [...text.getClientRects()].map((line) => line.width)
  return lines.at(-1)! < Math.max(...lines) / 2
}).map((el) => el.textContent))

for (const [width, height] of [[1280, 800], [1440, 900], [1024, 768], [768, 1024]] as const) test(`specimen report at ${width} x ${height}: the label shares a row with the return links, and the comparison, the checklist and sections 4 and 5 sit side by side`, async ({ page }) => {
  await page.setViewportSize({ width, height })
  await page.goto('/specimen-report')
  await expect.poll(() => page.evaluate(() => document.fonts.status)).toBe('loaded')
  expect(await fit(page)).toMatchObject({ sideScroll: false, clipped: [], split: [] })

  // One row: the label on the left, the two return links level with each other on the right.
  const [label] = await boxes(page, LABEL)
  const [brief, offer] = await boxes(page, '.brief__actions a')
  const middle = (brief.top + brief.bottom) / 2
  expect(offer.top).toBe(brief.top)
  expect(brief.left).toBeGreaterThan(label.right)
  expect(middle > label.top && middle < label.bottom, 'the links sit level with the label').toBe(true)
  expect(await drawnLines(page, LABEL)).toEqual(width >= 1000 ? ONE_LINE : THREE_LINES)
  // The title is one line, or two in a wide font, beside the first sentence.
  expect((await drawnLines(page, 'main h1')).length).toBeLessThanOrEqual(2)
  expect(await rows(page, '.brief__intro > div')).toEqual([[1, 2]])
  // The decision is one line from 1280 px.
  if (width >= 1280) expect(await drawnLines(page, '.specimen__decision')).toHaveLength(1)
  expect(await leftovers(page), 'a short last line').toEqual([])

  expect(await rows(page, '.specimen__pairs > div')).toEqual([[1, 2], [3, 4, 5]])
  // Only the answer key is tinted, in the one accent at a tenth: no solid green, no amber.
  expect(await page.locator('.specimen__pairs > div').evaluateAll((cells) => cells.map((cell) => getComputedStyle(cell).backgroundColor)))
    .toEqual(['rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0)', 'rgba(43, 82, 59, 0.1)', 'rgb(248, 247, 244)'])

  expect(await rows(page, '.specimen__checklist > li')).toEqual([[1, 2], [3, 4]])
  expect(await rows(page, '.brief__card')).toEqual([[1], [2], [3], [4, 5], [6]])
  const [grid] = await boxes(page, '.brief__grid')
  const cards = await boxes(page, '.brief__card')
  for (const n of [1, 2, 3, 6]) expect([cards[n - 1].left, cards[n - 1].right], `section ${n} spans the page`).toEqual([grid.left, grid.right])
})

// Browser zoom can leave a page a width between two whole pixels. A zoomed frame does the same.
test('specimen report at 760.9 px: the checklist sits two by two, as the rest of the page does', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'WebKit and Firefox size a zoomed frame differently')
  await page.goto('/specimen-report')
  await page.setContent('<iframe src="/specimen-report" style="width: 760.9px; height: 800px; zoom: 1.1"></iframe>')
  const [, frame] = page.frames()
  expect(await frame.evaluate(() => matchMedia('(max-width: 760px), (min-width: 761px)').matches)).toBe(false)
  for (const part of ['.brief__intro > div', '.specimen__checklist > li']) expect((await rows(frame, part))[0], part).toEqual([1, 2])
})

test('specimen report: the label is one line from 1000 px and three lines below that, and no line ends with a dot', async ({ page }) => {
  for (const width of [1000, 999, 900, 768]) {
    await page.setViewportSize({ width, height: 800 })
    await page.goto('/specimen-report')
    await expect.poll(() => page.evaluate(() => document.fonts.status)).toBe('loaded')
    expect(await drawnLines(page, LABEL), `${width} px`).toEqual(width >= 1000 ? ONE_LINE : THREE_LINES)
  }
})

// Without the page's rule the first link breaks at 430 px in the site's own font, and at 375 px in
// the two wide ones.
test('specimen report: each of the two path links in section 4 is drawn on one line', async ({ page }) => {
  for (const width of [430, 375, 320, 768, 1280]) {
    await page.setViewportSize({ width, height: 800 })
    await page.goto('/specimen-report')
    await expect.poll(() => page.evaluate(() => document.fonts.status)).toBe('loaded')
    for (const path of ['/reference-check', '/verify']) expect(await drawnLines(page, `.brief__card a[href="${path}"]`), `${path} at ${width} px`).toEqual([path])
  }
})

for (const [width, height] of [[375, 812], [320, 640]] as const) test(`specimen report at ${width} x ${height}: one column, the policy's decision beside the answer key, and every link or button at least 44 x 44`, async ({ page }) => {
  await page.setViewportSize({ width, height })
  await page.goto('/specimen-report')
  await expect.poll(() => page.evaluate(() => document.fonts.status)).toBe('loaded')
  expect(await fit(page)).toEqual({ sideScroll: false, clipped: [], split: [], small: [] })
  expect(await leftovers(page), 'a short last line').toEqual([])

  expect(await rows(page, '.brief__intro > div')).toEqual([[1], [2]])
  expect(await rows(page, '.brief__card')).toEqual([[1], [2], [3], [4], [5], [6]])
  expect(await rows(page, '.specimen__checklist > li')).toEqual([[1], [2], [3], [4]])
  // The request, the policy, the decision beside the answer key, and the result across both.
  expect(await rows(page, '.specimen__pairs > div')).toEqual([[1], [2], [3, 4], [5]])
  const [, , decision, key, result] = await boxes(page, '.specimen__pairs > div')
  expect(key.left).toBeGreaterThanOrEqual(decision.right)
  expect([result.left, result.right]).toEqual([decision.left, key.right])

  // The label's three lines are inside its box, and the box is on the screen.
  expect(await drawnLines(page, LABEL)).toEqual(THREE_LINES)
  expect(await page.locator(LABEL).evaluate((el) => {
    const box = el.getBoundingClientRect()
    const range = document.createRange()
    range.selectNodeContents(el)
    return box.left >= 0 && box.right <= innerWidth && [...range.getClientRects()].every((line) => line.left >= box.left && line.right <= box.right && line.top >= box.top && line.bottom <= box.bottom)
  })).toBe(true)
  // The foot takes up to four lines: four only at 320 px in a wide font.
  expect((await drawnLines(page, '.specimen__foot')).length).toBeLessThanOrEqual(4)

  // Neither path link's 44 px box covers the other's words: nine points on each line of a path
  // all land on that path.
  expect(await page.locator('.brief__card p a').evaluateAll((links) => links.flatMap((link) => {
    link.scrollIntoView({ block: 'center', behavior: 'instant' })
    const range = document.createRange()
    range.selectNodeContents(link)
    return [...range.getClientRects()].flatMap((line) => [0.1, 0.5, 0.9].flatMap((x) => [0.1, 0.5, 0.9].flatMap((y) => {
      const hit = document.elementFromPoint(line.x + line.width * x, line.y + line.height * y)
      return hit === link ? [] : [`${link.textContent} at ${x}, ${y} -> ${hit?.textContent}`]
    })))
  }))).toEqual([])
})

test('specimen report: section 1 starts less than 60 px below the introduction', async ({ page }) => {
  for (const [width, height] of [[1280, 800], [375, 812]] as const) {
    await page.setViewportSize({ width, height })
    await page.goto('/specimen-report')
    await expect.poll(() => page.evaluate(() => document.fonts.status)).toBe('loaded')
    const words = await boxes(page, '.brief__intro :is(h1, p)')
    const [section1] = await boxes(page, '.brief__card')
    expect(section1.top - Math.max(...words.map((box) => box.bottom)), `${width} x ${height}`).toBeLessThan(60)
  }
})

test('specimen report: with text at 200% a 320 px screen does not scroll sideways', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto('/specimen-report')
  await expect.poll(() => page.evaluate(() => document.fonts.status)).toBe('loaded')
  await page.evaluate(() => { document.documentElement.style.fontSize = '200%' })
  expect((await fit(page)).sideScroll).toBe(false)
})

// A4 less the page's 13 mm margins is 695 px wide. At that width print emulation lays the page
// out as the paper does, so what is checked on screen is what the PDF holds.
for (const js of [true, false]) test(`specimen report in print: one sheet, A4 or Letter, every word at 10.5 px or more, without the header or the return links (${js ? 'JavaScript on' : 'JavaScript off'})`, async ({ browser, browserName }) => {
  const context = await browser.newContext({ javaScriptEnabled: js, viewport: { width: 695, height: 1024 } })
  try {
    const page = await context.newPage()
    await localOnly(page)
    await page.goto('/specimen-report')
    await expect.poll(() => page.evaluate(() => document.fonts.status)).toBe('loaded')
    await page.emulateMedia({ media: 'print' })
    expect(await fit(page)).toMatchObject({ sideScroll: false, clipped: [], split: [] })
    expect((await rows(page, '.specimen__checklist > li'))[0], 'the checklist sits two by two').toEqual([1, 2])
    // Text past the right edge makes the page scroll sideways; text past the left edge does not.
    expect(await page.locator('main *').evaluateAll((els) => els.filter((el) => el.getBoundingClientRect().left < 0).map((el) => el.textContent))).toEqual([])

    // Every word prints, each part of a line too: both labels and the page's own address. The
    // header and the return links do not.
    const words = page.locator('main :is(h1, h2, p, li, dt, dd, b, code, span)')
    expect(await words.count()).toBeGreaterThanOrEqual(53)
    for (const line of await words.all()) await expect(line).toBeVisible()
    await expect(page.locator('main [data-specimen-label]')).toHaveCount(2)
    for (const label of await page.locator('main [data-specimen-label]').all()) await expect(label).toBeVisible()
    expect(await drawnLines(page, LABEL)).toEqual(ONE_LINE)
    for (const chrome of ['.site-header', '.skip-link', '.brief__actions']) await expect(page.locator(chrome), chrome).toBeHidden()
    // The two paths are words on the paper, not only link targets.
    const paths = page.locator('main .brief__card a')
    await expect(paths).toHaveText(['/reference-check', '/verify'])
    for (const path of await paths.all()) await expect(path).toBeVisible()

    const small = await page.evaluate(() => {
      const found: string[] = []
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const el = node.parentElement!
        const px = parseFloat(getComputedStyle(el).fontSize)
        if (node.textContent?.trim() && el.checkVisibility() && px < 10.5) found.push(`${px}px ${node.textContent.trim().slice(0, 40)}`)
      }
      return found
    })
    expect(small, 'printed text under 10.5 px').toEqual([])
    const end = await page.locator('main').evaluate((main) => Math.round(main.getBoundingClientRect().bottom + scrollY))
    expect(end, 'where the text ends on an A4 sheet of 1024 px').toBeLessThanOrEqual(1024)

    // Only Chromium writes PDFs. What is above runs in every engine.
    if (browserName !== 'chromium') return
    // page.pdf prints with print media, at the page's own size. Each sheet of the PDF names its
    // width and height in points: A4 is 595 x 842 and Letter is 612 x 792.
    const sheets = async () => [...(await page.pdf({ preferCSSPageSize: true, printBackground: true })).toString('latin1').matchAll(/\/MediaBox\s*\[0 0 ([\d.]+) ([\d.]+)\]/g)]
      .map(([, width, height]) => `${Math.round(Number(width))} x ${Math.round(Number(height))}`)
    const a4 = await sheets()
    // Letter stands for a browser that ignores the page's A4 rule, or a reader who picks Letter.
    // (Playwright's addStyleTag never returns with JavaScript off.)
    await page.evaluate(() => {
      const style = document.createElement('style')
      style.textContent = '@media print { @page { size: Letter; margin: 13mm; } }'
      document.head.append(style)
    })
    const letter = await sheets()
    test.info().annotations.push({ type: 'print', description: `specimen print, JavaScript ${js ? 'on' : 'off'}: A4 ${a4.length} page(s), forced Letter ${letter.length} page(s); the text ends ${end} px down an A4 sheet of 1024 px` })
    expect(a4).toEqual(['595 x 842'])
    expect(letter).toEqual(['612 x 792'])
  } finally {
    await context.close()
  }
})
