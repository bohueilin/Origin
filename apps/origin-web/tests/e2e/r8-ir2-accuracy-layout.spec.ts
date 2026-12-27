import { test, expect, type Page } from '@playwright/test'

// Second design release, S6.5: the three accuracy fixes at the acceptance sizes, on screen and in
// print, and the verdict labels of /reference-check. The wide-font check runs every r8-*.spec.ts,
// so these also run in Verdana and DejaVu Sans.

// 960 px is the widest window where the navigation stays open without JavaScript.
const SIZES = [[1280, 800], [1440, 900], [1024, 768], [960, 800], [768, 1024], [375, 812], [320, 640]] as const
const ATTESTED = 'Only the totals remain: the per-plan results no longer exist, so these figures are attested only and cannot be recomputed from retained data.'
const SUMMARY = "The summary file you can download is also kept byte for byte. Both files give their type as machine_emitted_sandbox_trace. The summary's “shows” line lists “human approval” and “sandbox execution”. The approval and the sandbox these words name are part of the scripted scenario. No person approved anything and no sandbox ran."

async function localOnly(page: Page) {
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    return ['localhost', '127.0.0.1'].includes(url.hostname) && !url.pathname.startsWith('/api/') ? route.continue() : route.abort('blockedbyclient')
  })
}

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-chromium', 'viewports are set explicitly')
  await localOnly(page)
})

const noSidewaysScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)

for (const [width, height] of SIZES) {
  const at = `${width} x ${height}`

  test(`/foundry: the measured strip holds its words and five 44 px links at ${at}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await page.goto('/foundry')
    const strip = page.locator('.fdy-benchstrip').filter({ hasText: ATTESTED })
    await expect(strip.locator('span', { hasText: ATTESTED })).toBeVisible()
    await expect.poll(() => page.evaluate(() => document.fonts.status)).toBe('loaded')
    expect(await noSidewaysScroll(page)).toBe(true)
    // Nothing is cut off: the strip, its sentence and its links each hold their own words.
    expect(await strip.evaluate((el) => [el, ...el.children].filter((box) => box.scrollWidth > box.clientWidth + 1).length)).toBe(0)
    const links = strip.getByRole('link')
    await expect(links).toHaveCount(5)
    for (const link of await links.all()) {
      const box = (await link.boundingBox())!
      expect(box.height).toBeGreaterThanOrEqual(44)
      if (width < 761) expect(box.width).toBeGreaterThanOrEqual(44)
    }
  })

  test(`/proof: the TR-A002 note keeps its words inside its box at ${at}, on screen and in print`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await page.goto('/proof')
    const note = page.locator('.tr2-exec .tr2-not')
    await expect(note).toContainText(SUMMARY)
    await expect.poll(() => page.evaluate(() => document.fonts.status)).toBe('loaded')
    for (const media of ['screen', 'print'] as const) {
      await page.emulateMedia({ media })
      await expect(note, media).toBeVisible()
      expect(await noSidewaysScroll(page), media).toBe(true)
      expect(await note.evaluate((el) => {
        const box = el.closest('.tr2-exec')!.getBoundingClientRect()
        const own = el.getBoundingClientRect()
        return el.scrollWidth <= el.clientWidth + 1 && own.left >= box.left && own.right <= box.right && own.top >= box.top && own.bottom <= box.bottom
      }), media).toBe(true)
      // The type may break after an underscore and nowhere else: each part between two <wbr>
      // sits on one line.
      expect(await note.locator('code').evaluate((code) => [...code.childNodes].filter((node) => node.nodeName === '#text').map((part) => {
        const range = document.createRange()
        range.selectNode(part)
        return [part.textContent, range.getClientRects().length]
      })), `${media}: each part of the type and the lines it takes`).toEqual([['machine_', 1], ['emitted_', 1], ['sandbox_', 1], ['trace', 1]])
    }
  })

  for (const js of [true, false]) {
    test(`/over-grant: “Explore the analyzer” stops clear of the header at ${at}${js ? '' : ', without JavaScript'}`, async ({ browser }) => {
      // Reduced motion makes the jump to the link's target instant; where it stops is the same.
      const context = await browser.newContext({ javaScriptEnabled: js, viewport: { width, height }, reducedMotion: 'reduce' })
      try {
        const page = await context.newPage()
        await localOnly(page)
        await page.goto('/over-grant')
        const landing = js ? page.getByRole('heading', { name: 'What is held. What is used. What remains.', exact: true }) : page.locator('#overgrant-root .og-nojs')
        await expect(landing).toBeVisible()
        if (!js) await expect(landing).toHaveText('The interactive analyzer needs JavaScript. The recorded figures above need none.')
        await expect.poll(() => page.evaluate(() => document.fonts.status)).toBe('loaded')
        await page.getByRole('link', { name: 'Explore the analyzer ↓', exact: true }).click()
        await expect(page).toHaveURL(/#overgrant-root$/)
        expect(await noSidewaysScroll(page)).toBe(true)
        if (!js) expect(await landing.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), 'the sentence is whole').toBe(true)
        await expect(landing).toBeInViewport({ ratio: 1 })
        const edge = await page.evaluate(() => ({
          header: document.querySelector('.site-header')!.getBoundingClientRect().bottom,
          target: document.querySelector('#overgrant-root')!.getBoundingClientRect().top,
        }))
        expect(edge.target, `the header ends at ${edge.header} px`).toBeGreaterThanOrEqual(edge.header)
        if (js) await expect(page.locator('.site-header'), 'with JavaScript the header sticks').toBeInViewport({ ratio: 1 })
      } finally {
        await context.close()
      }
    })
  }
}

// WebKit and Firefox size a label from the mark's own width, not from its flex basis, and broke
// these words until the marks had a minimum width. Chromium never did, and CI runs only Chromium, so
// that width is checked as well.
for (const [width, height] of [[1280, 800], [768, 1024], [375, 812]] as const) {
  test(`/reference-check at ${width} x ${height}: the words beside each verdict mark are on one line, and no mark is narrower than what is drawn in it`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await page.goto('/reference-check')
    await expect.poll(() => page.evaluate(() => document.fonts.status)).toBe('loaded')
    const labels = page.locator(':is(.stagefig__key li, .hero-spec__verdict b, .rcx-anat__val b):has(> .mk)')
    await expect(labels).toHaveCount(6)
    expect(await labels.locator('.mk').evaluateAll((els) => els.map((el) => getComputedStyle(el).minWidth))).toEqual(Array(6).fill('14px'))
    expect(await labels.locator('.mk').evaluateAll((els) => els.flatMap((el) => {
      const drawn = document.createRange()
      drawn.selectNodeContents(el)
      const [mark, sign] = [el, drawn].map((box) => box.getBoundingClientRect().width)
      return mark < sign - 0.01 ? [`${el.parentElement!.textContent}: ${mark} px round ${sign} px`] : []
    })), 'marks narrower than what is drawn in them').toEqual([])
    const broken = await labels.evaluateAll((els) => els.flatMap((el) => {
      const words = document.createRange()
      words.selectNodeContents(el.lastChild!)
      if (new Set([...words.getClientRects()].map((line) => line.top)).size === 1) return []
      // Set on one line, do the words end inside the label's column?
      ;(el as HTMLElement).style.whiteSpace = 'nowrap'
      return [{ label: el.lastChild!.textContent, fits: words.getBoundingClientRect().right <= el.parentElement!.getBoundingClientRect().right }]
    }))
    // At 1280 px the longest label may take a second line, but only where it cannot fit on one: in
    // the two wide fonts its words are about 5 px longer than its column.
    expect(broken.filter(({ label, fits }) => fits || width < 1280 || label !== 'over-grant, counted separately'), 'labels not on one line').toEqual([])
  })
}

// Print is one medium whatever the screen: each fix's words are in the printed text.
for (const [route, words] of [['/foundry', ATTESTED], ['/proof', SUMMARY]] as const) test(`${route} prints its new words`, async ({ page }) => {
  await page.goto(route)
  await expect(page.locator('main')).toContainText(words)
  await page.emulateMedia({ media: 'print' })
  expect(await page.locator('main').innerText()).toContain(words)
})
