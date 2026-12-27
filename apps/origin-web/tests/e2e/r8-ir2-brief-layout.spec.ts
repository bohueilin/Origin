import { test, expect, type Frame, type Page } from '@playwright/test'

// Second design release — /brief: layout and print
// From 1000 px wide, and on paper, the reviewer's label is two whole lines, "Reviewer's browser"
// and "re-checks", and the dot between them takes no height, so no line ends in a dot. Below
// 1000 px the figure stacks, the label is one line with its dot, and each entry of the figure's
// keys is one line too (VOID's may take two at 320 px). At every size the evidence ladder has
// TR-A003 on top, the link to the specimen report shows, nothing scrolls sideways and no text is
// wider than its box; on phones every link and button is at least 44 x 44. On paper that link is
// left out, no mark of the Grade key is narrower than what is drawn in it, and the brief is one
// A4 sheet. The fallback-font check runs this file in Verdana and DejaVu Sans as well. The words
// are in ir2-brief.spec.ts.

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-chromium', 'viewports are set explicitly')
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    return ['localhost', '127.0.0.1'].includes(url.hostname) && !url.pathname.startsWith('/api/') ? route.continue() : route.abort('blockedbyclient')
  })
})

/** The page as it stands: whether it scrolls sideways, which text is wider than its box (an inline
 *  element has none: its client width is 0), how many lines the reviewer's label takes and whether
 *  its dot has any height (undefined: it has no box at all, and the two parts run together), which
 *  entries of the figure's keys are over one line high or wider than their box, the rungs from top
 *  to bottom, how many links to the specimen report show, and which links or buttons are under
 *  44 x 44. */
const read = (page: Page | Frame) => page.evaluate(() => {
  const shown = (el: Element) => el.checkVisibility({ visibilityProperty: true })
  const name = (el: Element) => `${el.tagName.toLowerCase()} "${(el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 40)}"`
  const top = (el: Element) => el.getBoundingClientRect().top
  const label = document.querySelector('.brief-stages__party--reviewer')!
  const dot = label.querySelector('.brief-stages__sep')?.getClientRects()[0]
  const { paddingTop, lineHeight } = getComputedStyle(label)
  return {
    sideScroll: document.documentElement.scrollWidth > innerWidth,
    clipped: [...document.querySelectorAll('body *')]
      .filter((el) => shown(el) && getComputedStyle(el).display !== 'inline' && el.scrollWidth > el.clientWidth + 1 && [...el.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim()))
      .map(name),
    labelLines: Math.round((label.clientHeight - parseFloat(paddingTop)) / parseFloat(lineHeight)),
    dot: dot && (dot.height ? 'drawn' : 'no height'),
    // At 320 px VOID's entry may take a second line: its words are longer than the line there, by
    // 1 to 2 px in the site's own font and by 25 to 29 px in the two wide ones.
    brokenEntries: [...document.querySelectorAll('.brief-stages__key li')].flatMap((li) => {
      const { clientWidth, clientHeight, scrollWidth } = li
      const most = innerWidth === 320 && li.textContent?.includes('VOID') ? 2 : 1
      return clientHeight > (most + .5) * parseFloat(getComputedStyle(li).lineHeight) || scrollWidth > clientWidth + 1 ? [`${name(li)} ${scrollWidth} px of text in ${clientWidth}x${clientHeight}`] : []
    }),
    // WebKit and Firefox size an entry from its mark's own width and broke entries until the marks had
    // a minimum width. Chromium never did, and CI runs only Chromium, so that width is read as well.
    marks: [...new Set([...document.querySelectorAll('.brief-stages .mk')].map((mk) => getComputedStyle(mk).minWidth))],
    rungs: [...document.querySelectorAll('.brief__rung')].sort((a, b) => top(a) - top(b)).map((rung) => rung.querySelector('b')?.textContent),
    specimenLinks: [...document.querySelectorAll('main a[href="/specimen-report"]')].filter(shown).length,
    small: [...document.querySelectorAll('a[href], button')].filter(shown).flatMap((el) => {
      const { width, height } = el.getBoundingClientRect()
      return width < 43.5 || height < 43.5 ? [`${name(el)} ${Math.round(width)}x${Math.round(height)}`] : []
    }),
  }
})

const ALWAYS = { sideScroll: false, clipped: [], rungs: ['TR-A003', 'TR-A002', 'TR-A001'] }

for (const [width, height] of [[1280, 800], [1440, 900], [1024, 768], [768, 1024], [375, 812], [320, 640]] as const) {
  const label = width >= 1000 ? { labelLines: 2, dot: 'no height' } : { labelLines: 1, dot: 'drawn' }
  test(`brief at ${width} x ${height}: the reviewer's label is ${width >= 1000 ? 'two whole lines without a dot' : 'one line with its dot'}, TR-A003 is on top and the link to the specimen report shows`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await page.goto('/brief')
    await page.evaluate(() => document.fonts.ready)
    const { small, brokenEntries, ...rest } = await read(page)
    if (width < 1000) expect(brokenEntries, 'key entries over their lines or wider than their box').toEqual([])
    expect(rest).toEqual({ ...ALWAYS, ...label, marks: ['14px'], specimenLinks: 1 })
    if (width <= 375) expect(small, 'links and buttons under 44 x 44').toEqual([])
  })
}

// Browser zoom can leave a page a width between two whole pixels. A zoomed frame does the same.
test('brief at 999.1 px: the stages stack as at 999 px', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'WebKit and Firefox size a zoomed frame differently')
  await page.goto('/brief')
  await page.setContent('<iframe src="/brief" style="width: 999.1px; height: 800px; zoom: 1.1"></iframe>')
  const [, frame] = page.frames()
  expect(await frame.evaluate(() => matchMedia('(max-width: 999px), (min-width: 1000px)').matches)).toBe(false)
  expect(await read(frame)).toMatchObject({ ...ALWAYS, labelLines: 1, dot: 'drawn' })
})

// A4 less the page's 13 mm margins is 695 px wide and 1024 px tall, so at that width print
// emulation breaks lines where the paper does.
test("brief on paper: one A4 sheet, the reviewer's label in two whole lines without a dot, TR-A003 on top and no link to the specimen report", async ({ page, browserName }) => {
  await page.setViewportSize({ width: 695, height: 1024 })
  await page.goto('/brief')
  await page.evaluate(() => document.fonts.ready)
  await page.emulateMedia({ media: 'print' })
  // 10 px is a mark's least width here; in the Verdana run the triangle needs more.
  const marks = await page.locator('.brief-stages .mk').filter({ visible: true }).evaluateAll((els) => els.map((el) => {
    const drawn = document.createRange()
    drawn.selectNodeContents(el)
    return { entry: el.parentElement!.textContent, mark: el.getBoundingClientRect().width, drawn: drawn.getBoundingClientRect().width }
  }))
  expect(marks).toHaveLength(4)
  expect(marks.filter(({ mark, drawn }) => mark < drawn - 0.01), 'marks narrower than what is drawn in them').toEqual([])
  expect(await read(page)).toMatchObject({ ...ALWAYS, labelLines: 2, dot: 'no height', marks: ['10px'], specimenLinks: 0 })
  // Text past the right edge makes the page scroll sideways; text past the left edge does not.
  expect(await page.locator('main *').evaluateAll((els) => els.filter((el) => el.getBoundingClientRect().left < 0).map((el) => el.textContent))).toEqual([])
  const end = await page.locator('main').evaluate((main) => Math.round(main.getBoundingClientRect().bottom + scrollY))
  expect(end, 'where the text ends on a sheet of 1024 px').toBeLessThanOrEqual(1024)

  // Only Chromium writes PDFs. What is above runs in every engine.
  if (browserName !== 'chromium') return
  const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true })
  const sheets = pdf.toString('latin1').match(/\/Type\s*\/Page(?!s)/g) ?? []
  test.info().annotations.push({ type: 'print', description: `brief print: ${sheets.length} page(s); the text ends ${end} px down a sheet of 1024 px` })
  expect(sheets).toHaveLength(1)
})
