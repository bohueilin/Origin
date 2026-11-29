import { test, expect, type Page } from '@playwright/test'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

// Release 8 — the /foundry schematic and the craft polish (the 3D floor is r6-p4-pg-3d.spec.ts).
// /foundry   the sample floor drawn beside its paragraph, from sampleFloorMap() and the oracle:
//            cells first, then the 14-move route, its 15 vertex dots and the arrowhead on top; a
//            stepper that opens at Move 0 of 14 and moves only on Play or Step; the verdict it
//            prints is the oracle's label; the no-JavaScript page carries the same drawing and
//            words. Candidate files 10 and 12-16 are not served.
// /simulation a wheel scroll over the paused 3D view scrolls the page and leaves the picture alone.
// R06        one shelf-life sentence in each recording's "Full provenance and limits".
// Polish     the walkthrough bar's labels never wrap; the home contact line sits 48 px above the
//            divider; the labs photo keeps the robot whole and clear of its caption from 681 to
//            960 px, stacked or beside the copy; without
//            JavaScript the header pill stays on the nav row from 681 px; /over-grant's meter has
//            no second outline under its "exercised" bar; /trust's "summary JSON" never breaks.

test.beforeEach(async ({ page }) => {
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    return ['localhost', '127.0.0.1'].includes(url.hostname) && !url.pathname.startsWith('/api/')
      ? route.continue() : route.abort('blockedbyclient')
  })
})

async function sampleFacts() {
  const { sampleFloorMap } = await import('../../src/foundry/sampleFloor')
  const { siteMapToWarehouseTask } = await import('../../src/siteEval')
  const { bfsOracle } = await import('../../src/warehouse')
  const map = sampleFloorMap()
  const oracle = bfsOracle(siteMapToWarehouseTask(map, 'amr'))
  return { map, oracle, moves: oracle.optimalPath.filter((a) => a.startsWith('move:')).length }
}

/** The drawing: each child's tag in paint order, the cells, the route and its dots, and every
 *  word it carries (its title, its description and its cell labels). */
const drawing = (svg: SVGSVGElement) => {
  const kids = [...svg.children].map((el) => el.tagName.toLowerCase())
  const rects = [...svg.querySelectorAll(':scope > rect')].map((r) => `${r.getAttribute('x')},${r.getAttribute('y')},${r.getAttribute('fill')}`)
  const dots = [...svg.querySelectorAll('.fdy-schematic__vertices circle')].map((c) => ({ x: Number(c.getAttribute('cx')), y: Number(c.getAttribute('cy')), fill: c.getAttribute('fill'), stroke: c.getAttribute('stroke') }))
  const words = [...svg.querySelectorAll('title, desc, text')].map((el) => `${el.tagName.toLowerCase()}: ${el.textContent}`)
  return { kids, rects, dots, words, points: svg.querySelector('polyline')!.getAttribute('points'), marker: !!svg.querySelector('polyline')!.getAttribute('marker-end') }
}

test('release 8: /foundry draws the sample floor and its oracle route, route on top, stepping only on request', async ({ page }) => {
  const { map, oracle, moves } = await sampleFacts()
  expect(oracle.label).toBe('finish')
  expect(moves).toBe(14)
  await page.goto('/foundry')
  const figure = page.locator('.fdy-read .fdy-schematic')
  await expect(figure).toBeVisible()
  const svg = figure.locator('svg')
  await expect(svg).toHaveAttribute('role', 'img')
  await expect(svg.locator('title')).toHaveText(`Sample floor, ${map.width} × ${map.height}, with the oracle's ${moves}-move route`)
  await expect(svg.locator('desc')).toContainText('A synthetic sample floor, not a real deployment.')
  const d = await svg.evaluate(drawing)
  // Paint order: every cell before the route, the route's dots and the AMR ring after it.
  const lastCell = d.kids.lastIndexOf('rect'), route = d.kids.indexOf('polyline')
  expect(lastCell).toBeLessThan(route)
  expect(d.kids.slice(route)).toEqual(['polyline', 'g', 'g'])
  expect(d.marker).toBe(true)
  // 15 dots, one per vertex, along the oracle's moves; the one on the solid pick cell is white in a green ring.
  expect(d.dots).toHaveLength(moves + 1)
  const cx = (x: number) => 40 + x * 80 + 40
  expect(d.dots[0]).toMatchObject({ x: cx(map.start.x), y: cx(map.start.y) })
  expect(d.dots[moves]).toMatchObject({ x: cx(map.drop.x), y: cx(map.drop.y) })
  for (let i = 1; i <= moves; i++) expect(Math.abs(d.dots[i].x - d.dots[i - 1].x) + Math.abs(d.dots[i].y - d.dots[i - 1].y), `step ${i}`).toBe(80)
  const pick = d.dots.filter((p) => p.x === cx(map.item.x) && p.y === cx(map.item.y))
  expect(pick).toEqual([{ x: cx(map.item.x), y: cx(map.item.y), fill: '#ffffff', stroke: '#2b523b' }])
  // The cells: dock, pick, drop, walls, hazards and the human-only cell, from sampleFloorMap().
  expect(d.rects).toHaveLength(1 + 3 + map.obstacles.length + map.hazards.length + map.humanOnly.length) // the frame, then the cells

  // The caption's verdict is the oracle's label and move count.
  await expect(figure.locator('.fdy-schematic__note')).toHaveText(`Synthetic sample floor, not a real deployment. Oracle: ${oracle.label} · ${moves} moves.`)

  // The stepper opens at move 0 and moves only on request.
  const status = figure.locator('.fdy-schematic__status')
  await expect(status).toHaveText('Move 0 of 14')
  for (const name of ['Play 14-move route', 'Step']) {
    const box = (await figure.getByRole('button', { name, exact: true }).boundingBox())!
    expect(box.width, name).toBeGreaterThanOrEqual(44)
    expect(box.height, name).toBeGreaterThanOrEqual(44)
  }
  await page.waitForTimeout(800)
  await expect(status).toHaveText('Move 0 of 14')
  await figure.getByRole('button', { name: 'Step', exact: true }).click()
  await expect(status).toHaveText('Move 1 of 14')
  // The status is announced on a Step and at the finish, and kept quiet while the route plays
  // (14 moves in about 5 s would queue 14 announcements).
  await expect(status).toHaveAttribute('aria-live', 'polite')
  await figure.getByRole('button', { name: 'Play 14-move route', exact: true }).click()
  await expect(figure.getByRole('button', { name: 'Pause', exact: true })).toBeVisible()
  await expect(status).toHaveAttribute('aria-live', 'off')
  await expect(status).toHaveText(`Move ${moves} of ${moves} · ${oracle.label}`, { timeout: 10_000 })
  await expect(status).toHaveAttribute('aria-live', 'polite')
  await expect(figure.getByRole('button', { name: 'Replay 14-move route', exact: true })).toBeVisible()
  const ring = await figure.locator('.fdy-schematic__amr').evaluate((g) => (g as SVGGElement).style.transform)
  expect(ring).toBe(`translate(${cx(map.drop.x)}px, ${cx(map.drop.y)}px)`)
})

test('release 8: without JavaScript /foundry carries the same drawing, and files 10 and 12-16 are not served', async ({ browser, baseURL }) => {
  const app = await browser.newPage()
  await app.goto(`${baseURL}/foundry`)
  const live = await app.locator('.fdy-read .fdy-schematic svg').evaluate(drawing)
  const note = (await app.locator('.fdy-read .fdy-schematic__note').textContent()) ?? ''
  await app.close()
  expect(note).toMatch(/ Oracle: \w+ · \d+ moves\.$/)
  const context = await browser.newContext({ javaScriptEnabled: false })
  const page = await context.newPage()
  await page.goto(`${baseURL}/foundry`)
  const figure = page.locator('.lab-frame__figure')
  await expect(figure).toBeVisible()
  // The static caption carries the app's own sentence, verdict and move count included.
  await expect(figure.locator('figcaption')).toContainText(note)
  const still = await figure.locator('svg').evaluate(drawing)
  // The app adds only the AMR ring (a <g>) on top.
  expect({ ...still, kids: still.kids }).toEqual({ ...live, kids: live.kids.slice(0, -1) })
  await context.close()

  const served = readdirSync(join(process.cwd(), 'public'), { recursive: true }).map(String)
  for (const name of ['foundry-sample-floor-v2-ai', 'walkthrough-five-stages', 'reviewer-journey', 'tamper-valid-void-anim', 'foundry-sample-floor-anim', 'foundry-sample-floor.svg']) {
    expect(served.filter((f) => f.includes(name)), name).toEqual([])
  }
})

// The commit the sentence names is the one each take's manifest (scripts/recordings/) records it
// was made at, on the live site: a statement about where the take was recorded, not about which
// commit last changed the workflow it shows.
const TAKES = { '/': 'shot01', '/reference-check': 'shot04', '/over-grant': 'shot02', '/verify': 'shot01' } as const
for (const [route, shot] of Object.entries(TAKES)) test(`release 8 (R06): ${route} states the recording shelf-life rule in its provenance`, async ({ page }) => {
  const take = JSON.parse(readFileSync(join(process.cwd(), 'scripts', 'recordings', `${shot}.json`), 'utf8')) as { commit: string; host: string; release: { commit: string } }
  expect(take.host).toBe('originphysicalai.com')
  expect(take.release.commit, 'the live release the take was recorded on').toBe(take.commit)
  await page.goto(route)
  const details = page.locator('details.vband__prov-details')
  await expect(details).toHaveCount(1)
  await expect(details.locator('summary')).toHaveText('Full provenance and limits')
  // Release 8 (W10): the sentence states where the take was recorded and nothing more.
  const small = await details.locator('small').textContent()
  expect(small).toContain(`The run is one continuous take. Each recording is pinned to the commit it was recorded at (${take.commit}). Recording method and provenance.`)
  expect(small).not.toContain('do not alter')
  await expect(details.locator('small')).not.toContainText('last commit that changed')
  expect(await page.locator('main').textContent()).not.toContain('49b5cd0')
})

async function homeAt(page: Page, width: number, height = 900) {
  await page.setViewportSize({ width, height })
  await page.goto('/')
  await page.evaluate(() => document.fonts.ready)
}

test('release 8: the home polish holds at every width it names', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-chromium', 'viewports are set explicitly')
  test.setTimeout(60_000)
  for (const width of [360, 375, 681, 700, 712, 860, 1280, 1919]) {
    await homeAt(page, width)
    await expect(page.locator('[data-demo]')).toHaveClass(/is-enhanced/)
    // The walkthrough bar's labels each hold one line: Prev, Next and the Play button's label
    // on show ("▶ Play", two tokens, the only one that could wrap).
    for (const label of ['[data-demo-prev]', '[data-demo-next]', '[data-demo-play] .demo__play-label--play']) {
      const lines = await page.locator(`[data-demo] .demo__bar ${label}`).evaluate((el) => {
        const range = document.createRange()
        range.selectNodeContents(el)
        return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size
      })
      expect(lines, `${label} at ${width}`).toBe(1)
    }
    // Play and Pause share one cell of the Play button, so the label on show sits centred in a
    // button no wider than its longer label needs.
    const play = await page.locator('[data-demo] [data-demo-play]').evaluate((el) => {
      const b = el.getBoundingClientRect()
      const [shown, hidden] = ['play', 'pause'].map((k) => el.querySelector(`.demo__play-label--${k}`)!.getBoundingClientRect())
      return { left: shown.left - b.left, right: b.right - shown.right, stacked: Math.abs((shown.left + shown.right) / 2 - (hidden.left + hidden.right) / 2) }
    })
    expect(Math.abs(play.left - play.right), `Play label centred at ${width}: ${JSON.stringify(play)}`).toBeLessThanOrEqual(1)
    expect(play.stacked, `Play and Pause labels stacked at ${width}`).toBeLessThanOrEqual(1)
    // 48 px from "We reply within 2 working days." to the divider below it.
    const gap = await page.evaluate(() => {
      const line = document.querySelector('#contact .cin-small')!.getBoundingClientRect()
      const fresh = document.querySelector<HTMLElement>('#gates-freshness')!
      const next = fresh.hidden ? document.querySelector('footer')! : fresh
      return next.getBoundingClientRect().top - line.bottom
    })
    expect(gap, `contact gap at ${width}`).toBeGreaterThanOrEqual(44)
    expect(gap, `contact gap at ${width}`).toBeLessThanOrEqual(52)
    // The labs photo: one column up to 860 px, at least 400 px tall, and landscape from 681 px.
    const photo = await page.locator('.cin-labs .cin-image').evaluate((el) => {
      const r = el.getBoundingClientRect(), grid = el.parentElement!.getBoundingClientRect()
      return { w: r.width, h: r.height, full: Math.abs(r.width - grid.width) < 1 }
    })
    if (width <= 860) {
      expect(photo.full, `labs photo spans the card at ${width}`).toBe(true)
      if (width >= 681) expect(photo.w / photo.h, `labs photo is landscape at ${width}`).toBeGreaterThan(1.5)
      expect(photo.h, `labs photo height at ${width}`).toBeGreaterThanOrEqual(400)
    }
  }
})

// The robot in public/brand/lab.webp (1672 × 941), measured on the full-size file: its wheels
// and body span x 1097-1455 and y 572-708. The box below adds a pixel or two each way.
const LAB = { w: 1672, h: 941, robot: { x0: 1096, y0: 570, x1: 1456, y1: 710 } }

test('release 8: the labs photo shows the whole robot, clear of its caption, stacked and beside the copy', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-chromium', 'viewports are set explicitly')
  // 681-860 px: the card is stacked (681-712 px was the cut-off range). 861-960 px: two columns.
  for (const width of [681, 700, 712, 860, 861, 900, 960]) {
    await homeAt(page, width)
    const seen = await page.locator('.cin-labs .cin-image').evaluate((figure, lab) => {
      const img = figure.querySelector('img')!
      const style = getComputedStyle(img)
      const box = img.getBoundingClientRect(), frame = figure.getBoundingClientRect(), caption = figure.querySelector('figcaption')!.getBoundingClientRect()
      // object-fit: cover scales the picture to fill its box; object-position places the overflow.
      const scale = Math.max(box.width / lab.w, box.height / lab.h)
      const [px, py] = style.objectPosition.split(' ')
      const offset = (v: string, free: number) => (v.endsWith('%') ? (free * parseFloat(v)) / 100 : parseFloat(v))
      const left = box.left + offset(px, box.width - lab.w * scale), top = box.top + offset(py, box.height - lab.h * scale)
      const robot = { x0: left + lab.robot.x0 * scale, y0: top + lab.robot.y0 * scale, x1: left + lab.robot.x1 * scale, y1: top + lab.robot.y1 * scale }
      return {
        fit: style.objectFit, robot,
        frame: { x0: frame.left, y0: frame.top, x1: frame.right, y1: frame.bottom },
        caption: { x0: caption.left, y0: caption.top, x1: caption.right, y1: caption.bottom },
      }
    }, LAB)
    const at = `at ${width} px: robot ${JSON.stringify(seen.robot)}, photo ${JSON.stringify(seen.frame)}, caption ${JSON.stringify(seen.caption)}`
    expect(seen.fit, at).toBe('cover')
    expect(seen.robot.x0, `${at}: left edge`).toBeGreaterThanOrEqual(seen.frame.x0)
    expect(seen.robot.x1, `${at}: right edge`).toBeLessThanOrEqual(seen.frame.x1)
    expect(seen.robot.y0, `${at}: top edge`).toBeGreaterThanOrEqual(seen.frame.y0)
    expect(seen.robot.y1, `${at}: bottom edge`).toBeLessThanOrEqual(seen.frame.y1)
    const overlaps = seen.robot.x1 > seen.caption.x0 && seen.robot.x0 < seen.caption.x1 && seen.robot.y1 > seen.caption.y0 && seen.robot.y0 < seen.caption.y1
    expect(overlaps, `${at}: the caption covers part of the robot`).toBe(false)
  }
})

test('release 8: on /simulation a wheel scroll over the paused 3D view scrolls the page and leaves the picture alone', async ({ page, isMobile }) => {
  test.skip(isMobile, 'A wheel scroll needs a pointer; the phone project emulates touch.')
  await page.goto('/simulation')
  const webgl = await page.evaluate(() => {
    try {
      const c = document.createElement('canvas')
      return !!(c.getContext('webgl') || c.getContext('experimental-webgl'))
    } catch { return false }
  })
  test.skip(!webgl, 'This runner has no WebGL, so the simulation cannot draw its 3D view here.')
  await page.getByRole('group', { name: 'View' }).getByRole('button', { name: '3D', exact: true }).click()
  const canvas = page.getByRole('img', { name: 'Warehouse simulation, 3D view' }).locator('canvas')
  await expect(canvas).toBeVisible()
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible() // it opens paused
  await canvas.scrollIntoViewIfNeeded()
  // Switching to 3D eases the human marker from the floor's centre to its cell, ever more
  // slowly; wait until two pictures 600 ms apart are the same.
  let before = await canvas.screenshot({ scale: 'css' })
  await expect.poll(async () => {
    const next = await canvas.screenshot({ scale: 'css' })
    const settled = next.equals(before)
    before = next
    return settled
  }, { message: 'the paused 3D view settles', intervals: [600] }).toBe(true)
  const scrollY = () => page.evaluate(() => window.scrollY)
  const from = await scrollY()
  const { x, y, width, height } = (await canvas.boundingBox())!
  await page.mouse.move(x + width / 2, y + height / 2)
  expect(await page.evaluate(([px, py]) => document.elementFromPoint(px, py)?.tagName, [x + width / 2, y + height / 2]), 'the pointer is over the canvas').toBe('CANVAS')
  for (let i = 0; i < 5; i++) await page.mouse.wheel(0, 120)
  await expect.poll(scrollY, { message: 'the page scrolled' }).toBeGreaterThan(from)
  // The page scrolls smoothly, so let the wheel's scroll come to rest, then go back at once to
  // where the first picture was taken: both pictures show the canvas at rest in the same place.
  await expect.poll(async () => {
    const at = await scrollY()
    await page.waitForTimeout(200)
    return (await scrollY()) === at
  }, { message: 'the scroll comes to rest' }).toBe(true)
  await page.evaluate((top) => window.scrollTo({ top, behavior: 'instant' }), from)
  await expect.poll(scrollY).toBe(from)
  expect((await canvas.screenshot({ scale: 'css' })).equals(before), 'the paused 3D picture is unchanged').toBe(true)
})

test('release 8: without JavaScript the header pill stays on the nav row from 681 px', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false })
  const page = await context.newPage()
  for (const width of [681, 700, 712, 760, 960]) {
    await page.setViewportSize({ width, height: 700 })
    await page.goto(`${baseURL}/`)
    const row = await page.evaluate(() => {
      const items = [...document.querySelectorAll<HTMLElement>('.site-nav > *')].filter((el) => el.offsetParent)
      const mid = (el: HTMLElement) => { const r = el.getBoundingClientRect(); return (r.top + r.bottom) / 2 }
      return { first: mid(items[0]), pill: mid(items[items.length - 1]), pillText: items[items.length - 1].textContent?.trim() }
    })
    expect(row.pillText).toBe('Run reference check')
    expect(Math.abs(row.pill - row.first), `pill vs Product at ${width}`).toBeLessThanOrEqual(4)
  }
  await context.close()
})

test('release 8: /over-grant draws one outline under the exercised bar, and /trust keeps "summary JSON" whole', async ({ page }) => {
  await page.goto('/over-grant')
  const meter = page.locator('.product-hero .og-meter')
  await expect(meter.locator('line')).toHaveCount(0)
  await expect(meter.locator('rect.og-meter__gap')).toHaveCount(1)
  await page.goto('/trust')
  const link = page.locator('[data-gate-receipt-status]').getByRole('link', { name: 'summary JSON' })
  await expect(link).toBeVisible()
  expect(await link.evaluate((el) => getComputedStyle(el).whiteSpace)).toBe('nowrap')
  await expect(page.locator('.gate-receipt__limit')).toContainText('the Playwright end-to-end browser tests run separately, in CI')
  // The lede claims the gate suites only, as the limit under it says.
  await expect(page.locator('.gate-receipt__lede b')).toHaveText('One command runs every gate suite.')
})
