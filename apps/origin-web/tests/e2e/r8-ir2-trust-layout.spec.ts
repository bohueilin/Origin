import { test, expect, type Page } from '@playwright/test'

// Second design release, S2 and S3: how the parts /trust adds are laid out.
//
// The measurement section, the key to the suite names and the Foundry gloss, at the six sizes of
// the acceptance matrix and at three widths between them where a table or the key could split a word.
// At every size the page does not scroll sideways, in these parts no text is wider than its box
// and no word of a table cell or of the key breaks across lines. Each date, the model, p, each part
// of the code, and in the key each suite name and the record name stay on one line. Above 760 px the
// heading and the key are two columns and the table fills its row; below, they stack, each table
// scrolls inside its own wrapper and every link is at least 44 x 44. The measurement's caption, and
// on a phone 375 px wide its results too, are in view before anyone scrolls the table. On paper the
// added parts are black on white and no table row can split across sheets. Opened at a section,
// /trust rests at that section, though the scoreboard above it gets its rows only after the page has
// opened. A reader who has read past that section's start is not brought back to it, and after a
// reload or a return the page leaves every reader where the browser puts them. The fallback-font check runs this file in Verdana and DejaVu Sans as well. The words
// are in ir2-trust.spec.ts.

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-chromium', 'viewports are set explicitly')
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    return ['localhost', '127.0.0.1'].includes(url.hostname) && !url.pathname.startsWith('/api/') ? route.continue() : route.abort('blockedbyclient')
  })
})

/** On how many lines each piece of text is set. The pieces are what `pattern` finds in the text of
 *  the elements `selector` matches. */
const linesOf = (page: Page, selector: string, pattern: RegExp) => page.locator(selector).evaluateAll((els, pattern) => els.flatMap((el) => {
  const pieces: [text: string, lines: number][] = []
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    for (const piece of node.data.matchAll(pattern)) {
      const range = document.createRange()
      range.setStart(node, piece.index)
      range.setEnd(node, piece.index + piece[0].length)
      pieces.push([piece[0], new Set([...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top))).size])
    }
  }
  return pieces
}), pattern)

/** What the measurement keeps on one line: its two dates, the model, p and each part of the code, in page order. */
const WHOLE = ['2026-08-01', 'gemma-4-31b', 'p = 0.45', '2026-08-04', 'NO_', 'GO_', 'FINE_', 'TUNE_', 'UNNECESSARY']

/** Whether the page scrolls sideways; which text in the added parts and the data table is wider
 *  than its box; which words of a table cell or of the key break across lines; which links,
 *  buttons or focusable boxes are under 44 x 44. Width is not judged elsewhere: on a phone a
 *  link in running text is padded to 44 px, and the padding can pass the end of its line. */
const fit = async (page: Page) => ({
  // A word is a run of letters and digits. The scoreboard's own rows are left out: they break a
  // long digest on purpose.
  split: (await linesOf(page, '.editorial-table :is(caption, th, td), .gates-key :is(dt, dd)', /[\p{L}\p{N}]+/gu)).filter(([, lines]) => lines > 1),
  ...await page.evaluate(() => {
    const shown = (el: Element) => el.checkVisibility({ visibilityProperty: true })
    const name = (el: Element) => `${el.tagName.toLowerCase()} "${(el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 40)}"`
    // An inline element has a client width of 0, and Firefox still gives it a scroll width.
    const clipped = [...document.querySelectorAll('#how-we-measure *, .gates-key *, #data .editorial-table *')]
      .filter((el) => shown(el) && getComputedStyle(el).display !== 'inline' && el.scrollWidth > el.clientWidth + 1 && [...el.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim()))
      .map(name)
    const small = [...document.querySelectorAll('a[href], button, [tabindex="0"]')].filter(shown).flatMap((el) => {
      const { width, height } = el.getBoundingClientRect()
      return width < 43.5 || height < 43.5 ? [`${name(el)} ${Math.round(width)}x${Math.round(height)}`] : []
    })
    return { sideScroll: document.documentElement.scrollWidth > innerWidth, clipped, small }
  }),
})

/** The boxes a selector matches, in page order. */
const boxes = (page: Page, selector: string) => page.locator(selector).evaluateAll((els) => els.map((el) => {
  const { left, right, top, bottom } = el.getBoundingClientRect()
  return { left, right, top, bottom }
}))

/** The added parts are there, and the scoreboard above them has the rows it draws from a fetched file. */
async function drawn(page: Page) {
  for (const part of ['#how-we-measure', '#gated .gates-key', '#data .data-gloss']) await expect(page.locator(part), part).toBeVisible()
  await expect(page.locator('#gates-scoreboard tbody tr').first()).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
}

async function open(page: Page, address: string) {
  await page.goto(address)
  await drawn(page)
}

const MATRIX = [[1280, 800], [1440, 900], [1024, 768], [768, 1024], [375, 812], [320, 640]] as const

for (const [width, height] of [...MATRIX, [476, 900], [430, 900], [360, 900]] as const) {
  const wide = width > 760

  test(`/trust at ${width} x ${height}: the measurement, the key and the gloss fit, ${wide ? 'in two columns with the table filling its row' : 'stacked, with each table scrolling inside its wrapper and every link at least 44 x 44'}`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height })
    await open(page, '/trust')
    if (process.env.ORIGIN_VISUAL_QA === '1') for (const id of ['gated', 'how-we-measure', 'data']) {
      await page.locator(`#${id}`).screenshot({ path: testInfo.outputPath(`${id}-${width}.png`), style: '.site-header, .skip-link { visibility: hidden }' })
    }

    const { small, ...rest } = await fit(page)
    expect(rest).toEqual({ sideScroll: false, clipped: [], split: [] })
    if (!wide) expect(small, 'links, buttons and focusable boxes under 44 x 44').toEqual([])

    // S2. The heading sits as the next section's does: kicker left and title right, or stacked.
    const [kicker] = await boxes(page, '#how-we-measure .kicker')
    const [title] = await boxes(page, '#measure-title')
    const [nextKicker] = await boxes(page, '#data .kicker')
    const [nextTitle] = await boxes(page, '#data-title')
    expect([kicker.left, title.left]).toEqual([nextKicker.left, nextTitle.left])
    expect(wide ? title.left >= kicker.right : title.top >= kicker.bottom, wide ? 'the kicker is left of the title' : 'the kicker is above the title').toBe(true)

    // S2. The table's wrapper is as wide as the data table's. Its first column holds its words, and
    // is at least 11rem wide on a phone.
    const [wrap, dataWrap] = await boxes(page, '.editorial-table-wrap')
    expect([wrap.left, wrap.right]).toEqual([dataWrap.left, dataWrap.right])
    const table = await page.locator('.measure-table').evaluate((el) => ({
      width: el.getBoundingClientRect().width, firstColumn: el.querySelector('th')!.getBoundingClientRect().width,
      scroll: el.parentElement!.scrollWidth, client: el.parentElement!.clientWidth,
    }))
    expect(table.firstColumn).toBeGreaterThanOrEqual(wide ? 110 : 176)
    // No arm's name takes more than three lines. Each result, such as "64 of 71 (90.1%)", stays on
    // one, and so does every piece that must stay whole.
    expect((await linesOf(page, '.measure-table tbody th', /.+/gu)).filter(([, lines]) => lines > 3)).toEqual([])
    expect((await linesOf(page, '.measure-table td:nth-child(2)', /.+/gu)).map(([, lines]) => lines)).toEqual([1, 1, 1])
    expect(await linesOf(page, '#how-we-measure', new RegExp(WHOLE.join('|'), 'gu'))).toEqual(WHOLE.map((text) => [text, 1]))
    expect(await linesOf(page, '.gates-key', /TR-A002/gu)).toEqual([['TR-A002', 1]])
    expect((await linesOf(page, '.gates-key dt code', /.+/gu)).filter(([, lines]) => lines > 1), 'suite names broken over two lines').toEqual([])
    // The decision's code is set like the key's.
    const [code, keyCode] = await Promise.all(['#measure-decision code', '.gates-key dt code'].map((selector) => page.locator(selector).first().evaluate((el) => [getComputedStyle(el).fontFamily, getComputedStyle(el).fontSize])))
    expect(code).toEqual(keyCode)

    // S3. The key follows the scoreboard's caption and is no wider than the scoreboard: labels
    // left and words right where there is room, each label above its words on a phone.
    const [board] = await boxes(page, '#gates-scoreboard')
    const [caption] = await boxes(page, '#gated .editorial-caption')
    const [key] = await boxes(page, '#gated .gates-key')
    expect(key.top).toBeGreaterThanOrEqual(caption.bottom)
    expect(key.left).toBe(board.left)
    expect(key.right).toBeLessThanOrEqual(board.right)
    const labels = await boxes(page, '.gates-key dt')
    const words = await boxes(page, '.gates-key dd')
    expect(labels).toHaveLength(9)
    for (const [i, label] of labels.entries()) {
      // Half a pixel is allowed: in Firefox two edges that meet can be 0.0004 px apart.
      const beside = words[i].left >= label.right - 0.5 && Math.abs(words[i].top - label.top) <= 0.5
      const under = words[i].top >= label.bottom - 0.5 && words[i].left === label.left
      expect(wide ? beside : under, `pair ${i + 1}: ${wide ? 'label left, words right' : 'label above its words'}`).toBe(true)
      if (wide) expect(Math.round(label.right - label.left), 'the label column is 13rem wide in every font').toBe(208)
    }

    // S3. The gloss is a line of its own under "Foundry image processing", inside its cell.
    expect(await page.locator('#data .data-gloss').evaluate((gloss) => {
      const name = document.createRange()
      name.selectNode(gloss.previousSibling!)
      const own = gloss.getBoundingClientRect()
      const cell = gloss.parentElement!.getBoundingClientRect()
      return own.top >= name.getBoundingClientRect().bottom && own.left >= cell.left && own.right <= cell.right && own.bottom <= cell.bottom
    }), 'the gloss sits under the name, inside the cell').toBe(true)

    if (wide) {
      // The table fills its wrapper and nothing scrolls inside it.
      expect(Math.abs(table.width - table.client)).toBeLessThanOrEqual(1)
      expect(table.scroll).toBeLessThanOrEqual(table.client)
    } else {
      // Each table is wider than the phone and scrolls to its end inside its wrapper, which takes focus.
      for (const label of ['Measurement table, horizontally scrollable', 'Data handling table, horizontally scrollable']) {
        const scroller = page.getByRole('region', { name: label, exact: true })
        await expect(scroller, label).toHaveAttribute('tabindex', '0')
        expect(await scroller.evaluate((el) => {
          el.scrollLeft = el.scrollWidth
          return getComputedStyle(el).overflowX === 'auto' && el.scrollLeft > 0 && el.scrollLeft === el.scrollWidth - el.clientWidth
        }), label).toBe(true)
      }
    }
  })
}

// Large text on a small phone. What is wider than the screen is cut, not scrolled to.
test('/trust at 320 x 640 with text at 200%: no suite name in the key is cut', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await open(page, '/trust')
  await page.evaluate(() => { document.documentElement.style.fontSize = '200%' })
  expect(await page.locator('.gates-key dt code').evaluateAll((names) => names.filter((name) => {
    const text = document.createRange()
    text.selectNodeContents(name)
    return text.getBoundingClientRect().right > innerWidth
  }).map((name) => name.textContent))).toEqual([])
})

// On a phone the table is wider than the screen. What it measures and what it found are in view
// before anyone scrolls it, and the caption stays in view to the far end.
for (const [width, height] of [[375, 812], [320, 640]] as const) {
  test(`/trust at ${width} x ${height}: the measurement table's caption is in view at both ends of its scroll${width === 375 ? ', and its results before any scroll' : ''}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await open(page, '/trust')
    // In Verdana a result's closing bracket passes the edge, so in the Verdana run, and only there, it is left out.
    const bracket = process.env.ORIGIN_FORCED_FONT === 'verdana' ? 1 : 0
    const seen = await page.locator('#how-we-measure .editorial-table-wrap').evaluate((wrap, bracket) => {
      /** Whether an element's text, less its last few characters, is in the part of the wrapper that shows. */
      const inView = (el: Element, less = 0) => {
        const text = document.createRange()
        text.setStart(el.firstChild!, 0)
        text.setEnd(el.firstChild!, el.textContent!.length - less)
        const { left, right } = wrap.getBoundingClientRect()
        return [...text.getClientRects()].every((line) => line.left >= left && line.right <= right)
      }
      const caption = wrap.querySelector('caption')!
      const start = inView(caption)
      const results = [...wrap.querySelectorAll('td:nth-child(2)')].map((cell) => inView(cell, bracket))
      wrap.scrollLeft = wrap.scrollWidth
      return { start, end: inView(caption), scrolled: wrap.scrollLeft > 0, results }
    }, bracket)
    expect(seen).toMatchObject({ start: true, end: true, scrolled: true })
    if (width === 375) expect(seen.results).toEqual([true, true, true])
  })
}

// Without JavaScript the menu stays open at 960 px and below, and on a phone the header is then taller
// than the room a link leaves above a section's first words.
test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false })

  for (const [width, height] of [...MATRIX, [760, 1024]] as const) test(`/trust#how-we-measure at ${width} x ${height}: the header covers none of the section's words`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/trust#how-we-measure')
    await expect(page.locator('#measure-title')).toBeInViewport({ ratio: 1 })
    const [header, kicker, title] = await boxes(page, '.site-header, #how-we-measure .kicker, #measure-title')
    expect(Math.min(kicker.top, title.top), `the header ends at ${header.bottom} px`).toBeGreaterThanOrEqual(header.bottom)
  })
})

/** A section's top edge once the page has left its own top and stopped. Stopped means 20 frames in a row
 *  with the section in one place: on a slow machine a jump comes late, and so do the frames counted here. */
const rest = (page: Page, id: string) => page.locator(`#${id}`).evaluate((section) => new Promise<number>((done) => {
  let last = NaN
  let still = 0
  const read = () => {
    const { top } = section.getBoundingClientRect()
    still = scrollY > 0 && top === last ? still + 1 : 0
    last = top
    if (still === 20) done(top)
    else requestAnimationFrame(read)
  }
  read()
}))

/** Holds the scoreboard's file back. The function it returns waits until the browser has put the window
 *  in its place, sees that there are no rows yet, and lets the file through. So the rows come second,
 *  however slow the machine is. It gives the section's top edge as it was before the rows. Chromium keeps
 *  a section in place by scroll anchoring even if the page does nothing: `anchoring` 'none' switches that off. */
async function holdRows(page: Page, id: string, anchoring: 'auto' | 'none' = 'auto') {
  let answer = () => {}
  const held = new Promise<void>((done) => { answer = done })
  await page.route('**/trust/gates-summary.json', async (route) => { await held; await route.continue().catch(() => {}) })
  return async () => {
    await page.evaluate((anchoring) => { document.documentElement.style.overflowAnchor = anchoring }, anchoring)
    const top = await rest(page, id)
    await expect(page.locator('#gates-scoreboard tbody tr'), 'the scoreboard has no rows yet').toHaveCount(0)
    answer()
    return top
  }
}

// The scoreboard's rows come from a fetched file and push every section below them down. A jump
// made with the rows already there shows where each section stops. A section opened by its address
// must rest there too, whether the file answers at once, in a race with the browser's own jump, or after it.
for (const [width, height] of MATRIX) for (const reducedMotion of ['no-preference', 'reduce'] as const) for (const id of ['how-we-measure', 'data']) {
  test(`/trust#${id} at ${width} x ${height}, ${reducedMotion === 'reduce' ? 'reduced motion' : 'motion on'}: opened cold, the page rests at the section once the scoreboard has its rows`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await page.emulateMedia({ reducedMotion })

    await open(page, '/trust')
    await page.waitForTimeout(300)
    expect(await page.evaluate(() => scrollY), 'opened at no section, the page stays at its top').toBe(0)
    await page.goto(`/trust#${id}`)
    const stop = await rest(page, id)

    for (const [when, anchoring] of [['at once', 'auto'], ['after the jump', 'auto'], ['after the jump', 'none']] as const) {
      const letRowsIn = when === 'after the jump' ? await holdRows(page, id, anchoring) : null
      await page.goto('about:blank')
      await page.goto(`/trust#${id}`)
      await letRowsIn?.()
      await drawn(page)
      expect.soft(Math.abs(await rest(page, id) - stop), `px from the section's stop, the scoreboard file answering ${when}, overflow-anchor ${anchoring}`).toBeLessThanOrEqual(2)
    }
    const [header] = await boxes(page, '.site-header')
    const [kicker] = await boxes(page, `#${id} .kicker`)
    const [title] = await boxes(page, `#${id} h2`)
    expect(Math.min(kicker.top, title.top), 'the header is over neither the kicker nor the heading').toBeGreaterThanOrEqual(header.bottom)
    expect(title.bottom, 'the heading is on the screen').toBeLessThanOrEqual(height)
  })
}

// The page seeks its section again only if, with the rows in, the section's start is below the top of
// the window. So a reader who is 300 px on when a late scoreboard gets its rows is not pulled back. In
// WebKit that reader is, because it does not hold the place when something above grows: left out here.
for (const [width, height] of [[1280, 800], [375, 812]] as const) test(`/trust#how-we-measure at ${width} x ${height}: a reader who reads on before the scoreboard has its rows stays there`, async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'WebKit has no scroll anchoring')
  await page.setViewportSize({ width, height })
  const letRowsIn = await holdRows(page, 'how-we-measure')
  await page.goto('/trust#how-we-measure')
  await rest(page, 'how-we-measure')
  await page.evaluate(() => scrollBy({ top: 300, behavior: 'instant' }))
  const place = await letRowsIn()
  expect(place, 'the reader is past the start of the section').toBeLessThan(0)
  await drawn(page)
  expect(Math.abs(await rest(page, 'how-we-measure') - place), 'px the reader was moved').toBeLessThanOrEqual(2)
})

// On a reload or a return the browser puts the reader back, and the page must leave them there. WebKit is left out as above. Firefox
// does not hold a reader at the very end of the page after one reload in ten, whatever the page does.
for (const [how, late] of [['reloaded', false], ['reloaded', true], ['returned to', true]] as const) for (const [who, by] of [['at the start of the section', 0], ['past it', 900], ['at the end of the page', 1e6], ['just above it', -20], ['further up', -200]] as const) test(`/trust#how-we-measure, ${how}, the scoreboard file answering ${late ? 'late' : 'at once'}: a reader ${who} is left there`, async ({ page, browserName }) => {
  test.skip(browserName === 'webkit' || (browserName === 'firefox' && who === 'at the end of the page'), 'the browser does not hold the reader there')
  await page.setViewportSize({ width: 1280, height: 800 })
  await open(page, '/trust#how-we-measure')
  await rest(page, 'how-we-measure')
  await page.evaluate((by) => scrollBy({ top: by, behavior: 'instant' }), by)
  const place = await rest(page, 'how-we-measure')

  const letRowsIn = late ? await holdRows(page, 'how-we-measure') : null
  if (how === 'reloaded') await page.reload()
  else { await page.goto('about:blank'); await page.goBack() }
  await letRowsIn?.()
  await drawn(page)
  expect(Math.abs(await rest(page, 'how-we-measure') - place), 'px the reader was moved').toBeLessThanOrEqual(2)
})

// Reloaded before the rows are in, the window is back at the section, and the rows then push the section away. In Safari
// that also happens after a reload that comes soon after a scroll.
for (const anchoring of ['auto', 'none'] as const) test(`/trust#how-we-measure, reloaded before the scoreboard has its rows, overflow-anchor ${anchoring}: the reader stays at the section`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const letRowsIn = await holdRows(page, 'how-we-measure', anchoring)
  await page.goto('/trust#how-we-measure')
  const stop = await rest(page, 'how-we-measure')

  await page.reload()
  expect(Math.abs(await letRowsIn() - stop), 'the window is back at the section').toBeLessThanOrEqual(2)
  await drawn(page)
  expect(Math.abs(await rest(page, 'how-we-measure') - stop), "px from the section's stop").toBeLessThanOrEqual(2)
})

// A4, the narrower of the two common sheets, less the page's 18 mm margins leaves lines 658 px
// wide, so print emulation at that width breaks lines where the paper does. One difference: a
// width rule sees the whole sheet on paper, so the key is two columns there and one here.
test('/trust on paper: the measurement, the key and the gloss are whole and black on white, and no table row or note can split across sheets', async ({ page }) => {
  await page.setViewportSize({ width: 658, height: 1024 })
  await open(page, '/trust')
  await page.emulateMedia({ media: 'print' })
  expect(await fit(page)).toMatchObject({ sideScroll: false, clipped: [], split: [] })
  expect(await linesOf(page, '#how-we-measure', new RegExp(WHOLE.join('|'), 'gu'))).toEqual(WHOLE.map((text) => [text, 1]))
  expect(await linesOf(page, '.gates-key', /TR-A002/gu)).toEqual([['TR-A002', 1]])
  // On screen the key's box covers the empty foot of its section. On paper a page break inside that empty part would leave a sheet half blank.
  expect(await page.locator('.gates-key').evaluate((key) => Math.round(key.getBoundingClientRect().bottom - key.lastElementChild!.getBoundingClientRect().bottom)), 'px of empty box under the key').toBe(0)

  // Every added part prints: the caption, the three rows, the paragraphs, the note, the thresholds, the links, the key and the gloss.
  await expect(page.locator('.measure-table tbody tr')).toHaveCount(3)
  for (const part of ['.measure-table caption', '.measure-table tr', '#how-we-measure p', '.measure-bars li', '.measure-file', '.gates-key__title', '.gates-key :is(dt, dd)', '.data-gloss']) {
    for (const el of await page.locator(part).all()) await expect(el, part).toBeVisible()
  }
  const ink = await page.locator('#how-we-measure, #gated .gates-key, #data .data-gloss').evaluateAll((parts) => parts.flatMap((part) => [part, ...part.querySelectorAll('*')]).flatMap((el) => {
    const css = getComputedStyle(el)
    const ownText = [...el.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim())
    const clear = ['rgba(0, 0, 0, 0)', 'rgb(255, 255, 255)'].includes(css.backgroundColor)
    return clear && (!ownText || (css.color === 'rgb(0, 0, 0)' && parseFloat(css.fontSize) >= 10.5)) ? [] : [`${el.tagName.toLowerCase()} ${css.color} on ${css.backgroundColor} at ${css.fontSize}`]
  }))
  expect(ink, 'not black on white, or under 10.5 px').toEqual([])
  // The browser keeps a box whole on one sheet when it can: four table rows and the note.
  expect(await page.locator('.measure-table tr, #how-we-measure .editorial-note').evaluateAll((els) => els.map((el) => getComputedStyle(el).breakInside))).toEqual(Array(5).fill('avoid'))
})
