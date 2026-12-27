import { test, expect, type Page } from '@playwright/test'

// Second design release: how the home page is laid out. The fallback-font check runs this file in
// Verdana and DejaVu Sans as well.
// A phone's first screen has the hero's main button. "What Origin is not" is five ruled rows, each
// heading left of its text, or above it from 860 px down. The offer's two links share the line
// under its button where both fit, and take one each where they do not. The words beside the small
// result marks in the walkthrough stay on one line. The links to "What Origin
// is not" stop with its heading clear of the header. At every size nothing scrolls sideways and no
// text is wider than its box, and on phones every link and button is at least 44 x 44. The words
// are in ir2-home.spec.ts.

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-chromium', 'viewports are set explicitly')
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    return ['localhost', '127.0.0.1'].includes(url.hostname) && !url.pathname.startsWith('/api/') ? route.continue() : route.abort('blockedbyclient')
  })
})

// S7: a phone that opens the page has the hero's main button on its first screen. The window has
// its size before the page loads; smoke.spec.ts resizes a page that has loaded, and reads only
// the bottom edge. 320 px phones have no agreed height, so at 320 x 640 the top and bottom edges
// are recorded, not required.
for (const [width, height, onFirstScreen] of [[375, 812, true], [320, 812, true], [320, 640, false]] as const) {
  test.describe(`S7: / opened cold at ${width} x ${height}`, () => {
    test.use({ viewport: { width, height } })

    test(`the main button is ${onFirstScreen ? 'whole on the first screen, below the header' : 'inside both side edges'}`, async ({ page }, testInfo) => {
      await page.goto('/')
      await expect.poll(() => page.evaluate(() => document.fonts.status)).toBe('loaded')
      const button = await page.locator('.hero__actions .btn--primary').evaluate((el) => el.getBoundingClientRect().toJSON())
      const header = await page.locator('.site-header').evaluate((el) => el.getBoundingClientRect().toJSON())
      testInfo.annotations.push({ type: 'main button, cold load', description: `left ${button.left}, right ${button.right}, top ${button.top}, bottom ${button.bottom}; the header ends at ${header.bottom}` })

      expect(await page.evaluate(() => scrollY), 'not scrolled').toBe(0)
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scroll').toBe(true)
      expect(button.left, 'left edge').toBeGreaterThanOrEqual(0)
      expect(button.right, 'right edge').toBeLessThanOrEqual(width)
      if (onFirstScreen) {
        expect(button.top, 'top edge').toBeGreaterThanOrEqual(header.bottom)
        expect(button.bottom, 'bottom edge').toBeLessThanOrEqual(height)
      }
    })
  })
}

const MATRIX = [[1280, 800], [1440, 900], [1024, 768], [768, 1024], [375, 812], [320, 640]] as const

async function open(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height })
  await page.goto('/')
  await expect.poll(() => page.evaluate(() => document.fonts.status)).toBe('loaded')
}

/** The page as it stands: whether it scrolls sideways, which text is wider than its box, and which
 *  links or buttons are under 44 x 44. */
const fit = (page: Page) => page.evaluate(() => {
  const shown = (el: Element) => el.checkVisibility({ visibilityProperty: true })
  const name = (el: Element) => `${el.tagName.toLowerCase()} "${(el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 40)}"`
  return {
    sideScroll: document.documentElement.scrollWidth > innerWidth,
    // An inline element has a client width of 0, and Firefox still gives it a scroll width.
    clipped: [...document.querySelectorAll('body *')]
      .filter((el) => shown(el) && getComputedStyle(el).display !== 'inline' && el.scrollWidth > el.clientWidth + 1 && [...el.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim()))
      .map(name),
    small: [...document.querySelectorAll('a[href], button')].filter(shown).flatMap((el) => {
      const { width, height } = el.getBoundingClientRect()
      return width < 43.5 || height < 43.5 ? [`${name(el)} ${Math.round(width)}x${Math.round(height)}`] : []
    }),
  }
})

/** A limit has one rule above it and no box of its own. */
const RULED = { borderWidth: '1px 0px 0px', borderTopStyle: 'solid', borderTopColor: 'rgb(201, 210, 194)', backgroundColor: 'rgba(0, 0, 0, 0)', borderRadius: '0px', boxShadow: 'none' }
/** Beside its text a heading is one line, except that the first and third take two in a wide font. */
const HEADING_LINES = [2, 1, 2, 1, 1]

for (const [width, height] of [...MATRIX, [860, 800]] as const) {
  const beside = width > 860
  test(`home at ${width} x ${height}: the page fits, and the five limits are ruled rows, each heading ${beside ? 'left of' : 'above'} its text`, async ({ page }) => {
    await open(page, width, height)
    const { small, ...rest } = await fit(page)
    expect(rest).toEqual({ sideScroll: false, clipped: [] })
    if (width <= 375) expect(small, 'links and buttons under 44 x 44').toEqual([])

    const rows = page.locator('#trust .notlist > li')
    await expect(rows).toHaveCount(5)
    const limits = await rows.evaluateAll((els) => els.map((row) => {
      const { borderWidth, borderTopStyle, borderTopColor, backgroundColor, borderRadius, boxShadow } = getComputedStyle(row)
      const [heading, text] = row.children
      const [list, headingBox, textBox] = [row.parentElement!, heading, text].map((el) => el.getBoundingClientRect())
      const lines = (el: Element) => {
        const range = document.createRange()
        range.selectNodeContents(el)
        return [...range.getClientRects()]
      }
      const measured = {
        drawn: { borderWidth, borderTopStyle, borderTopColor, backgroundColor, borderRadius, boxShadow },
        type: [getComputedStyle(heading).fontSize, getComputedStyle(heading).fontWeight, getComputedStyle(text).fontSize],
        headingFrom: headingBox.left - list.left, textFrom: textBox.left - list.left, gap: textBox.top - headingBox.bottom,
        headingLines: new Set(lines(heading).map((line) => line.top)).size,
        widestLine: Math.max(...lines(text).map((line) => line.right)) - textBox.left,
      }
      // The width of 60 zeros in the text's own font, which no line may pass.
      const ruler = text.appendChild(document.createElement('span'))
      ruler.style.cssText = 'display: block; width: 60ch'
      const sixty = ruler.getBoundingClientRect().width
      ruler.remove()
      return { ...measured, sixty }
    }))
    for (const [i, row] of limits.entries()) {
      expect(row.drawn).toEqual(RULED)
      expect(row.type).toEqual(['17px', '600', '16px'])
      expect(row.headingFrom).toBe(0)
      expect(row.widestLine).toBeLessThanOrEqual(row.sixty)
      if (beside) {
        expect(Math.abs(row.textFrom - 312), 'the text starts after a 280 px column and a 32 px gap').toBeLessThanOrEqual(1)
        expect(row.headingLines).toBeLessThanOrEqual(HEADING_LINES[i])
      } else {
        expect(row.textFrom).toBe(0)
        expect(row.gap).toBeCloseTo(6, 1)
      }
    }
    if (width <= 375) {
      const proof = (await rows.first().getByRole('link', { name: '/proof', exact: true }).boundingBox())!
      expect(Math.min(proof.width, proof.height), 'the /proof link').toBeGreaterThanOrEqual(44)
    }
  })
}

for (const [width, height] of MATRIX) {
  test(`home at ${width} x ${height}: under the offer's button its two links share a line where both fit, else take one each`, async ({ page }, testInfo) => {
    await open(page, width, height)
    const row = page.locator('#offer .cta-row')
    const items = row.locator('button, a')
    await expect(items).toHaveCount(3)
    await expect(items.first()).toBeVisible()
    const [button, brief, report] = await items.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().toJSON()))
    testInfo.annotations.push({ type: 'offer links', description: report.top === brief.top ? 'one line' : 'one line each' })
    expect(brief.top).toBeGreaterThanOrEqual(button.bottom)
    if (brief.width + 22 + report.width <= (await row.boundingBox())!.width) expect(report.top).toBe(brief.top)
    else expect(report.top).toBeGreaterThanOrEqual(brief.bottom + 8)
    if (width <= 375) for (const link of [brief, report]) expect(link.height).toBeGreaterThanOrEqual(44)
  })
}

// WebKit and Firefox size a label from the mark's own width, not from its flex basis, and broke
// these words until the marks had a minimum width. Chromium never did, and CI runs only Chromium, so
// that width is checked as well. Every stage keeps its box while another shows, so one pass reads the
// marks of all of them. The last check of Reverify is a sentence: on a phone it may take two lines.
for (const [width, height] of [[1280, 800], [768, 1024], [375, 812]] as const) {
  test(`home at ${width} x ${height}: in the walkthrough the words beside each result mark are on one line`, async ({ page }) => {
    await open(page, width, height)
    await page.locator('#demo-tab-3').click()
    const labels = page.locator('#demo :has(> .mk)')
    await expect(labels).toHaveCount(12)
    await expect(labels.first()).toBeVisible()
    expect(await labels.locator('.mk').evaluateAll((els) => els.map((el) => getComputedStyle(el).minWidth))).toEqual(Array(12).fill('14px'))
    expect(await labels.evaluateAll((els, phone) => els.filter((el) => {
      const words = document.createRange()
      words.selectNodeContents(el.lastChild!)
      const most = phone && el.textContent === '✓replay: the grading re-runs and every row matches' ? 2 : 1
      return new Set([...words.getClientRects()].map((line) => line.top)).size > most
    }).map((el) => el.textContent), width === 375), 'labels on too many lines').toEqual([])
  })
}

// The page names no paper size, so it is laid out here as wide as a Letter sheet, 816 px.
test('home on paper: the five limits print with every word, nothing is wider than the sheet, no text is wider than its box and no skip link covers the words', async ({ page }) => {
  await open(page, 816, 1056)
  const rows = page.locator('#trust .notlist > li')
  await expect(rows).toHaveCount(5)
  const words = await rows.allInnerTexts()
  await page.emulateMedia({ media: 'print' })
  expect(await rows.allInnerTexts()).toEqual(words)
  expect(await fit(page)).toMatchObject({ sideScroll: false, clipped: [] })
  await expect(page.locator('.skip-link')).toBeHidden()
})

// Without JavaScript the navigation stays open at 960 px and below, and the header is then taller
// than the room a link leaves above its target.
for (const js of [true, false]) test.describe(js ? 'with JavaScript' : 'without JavaScript', () => {
  test.use({ javaScriptEnabled: js })

  for (const [width, height] of [...MATRIX, [960, 800]] as const) {
    test(`home at ${width} x ${height}: both links to "What Origin is not" stop with its heading clear of the header`, async ({ page }, testInfo) => {
      await open(page, width, height)
      for (const place of ['.cin-intro__links', '#demo-boundary']) {
        await page.locator(place).getByRole('link', { name: 'What Origin is not' }).click()
        // The jump is animated. It is over when the heading is on the screen and two readings of
        // its top edge, 300 ms apart, agree.
        let top = NaN
        await expect.poll(async () => {
          const last = top
          top = (await page.locator('#not').boundingBox())!.y
          return top === last && top < height
        }, { message: `the jump from ${place} ends`, intervals: [300] }).toBe(true)
        const header = (await page.locator('.site-header').boundingBox())!
        testInfo.annotations.push({ type: `stop, from ${place}`, description: `the heading's top edge is at ${top} px; the header ends at ${header.y + header.height} px` })
        expect(top, `the heading, from ${place}`).toBeGreaterThanOrEqual(header.y + header.height)
        await expect(page.locator('#not'), `the heading, from ${place}`).toBeInViewport({ ratio: 1 })
        if (js) await expect(page.locator('.site-header'), 'with JavaScript the header sticks').toBeInViewport({ ratio: 1 })
      }
    })
  }
})
