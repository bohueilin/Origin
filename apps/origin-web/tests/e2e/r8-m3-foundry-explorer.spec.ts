import { test, expect, type Page } from '@playwright/test'
import { axe } from './axe'

// Release 8, M3 — the single-cell check on /foundry's sample floor.
//
// The visitor selects a cell on the 10 × 10 drawing (a tap, the arrow keys, or four arrow
// buttons) and blocks one free cell at a time. The page then shows, for that floor, the oracle's
// verdict, the route and its length, the single-cell sweep and the disconnection margin. This
// spec holds every one of those to the real modules: it runs evaluateDrawnSite and
// analyzeFloorMargin in Node for the unblocked floor and for each of its 92 free cells, and
// compares the words on the page and the route drawn in the SVG with what they return.
//
// It also holds the layout: every control is at least 44 × 44 px at the seven sweep widths; the
// drawing's cells are one focusable grid, not a hundred small buttons; text is at least 12 px on
// a 360 px phone; and nothing above or below a control moves when it is used, measured with
// scroll anchoring off (Chromium's anchoring hides shifts that Safari shows).

// The seven widths of r6-p4-tap-targets.spec.ts.
const WIDTHS = [[360, 800], [375, 812], [430, 932], [768, 1024], [960, 800], [1280, 800], [1919, 998]] as const
type Cell = { x: number; y: number }
const key = (p: Cell) => `${p.x},${p.y}`
const where = (p: Cell) => `column ${p.x + 1}, row ${p.y + 1}`

test.beforeEach(async ({ page }) => {
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    return ['localhost', '127.0.0.1'].includes(url.hostname) && !url.pathname.startsWith('/api/')
      ? route.continue() : route.abort('blockedbyclient')
  })
})

/** The real modules, called directly: the floor, and the oracle's and the margin report's
 *  result for it with `blocked` turned into a wall (or with nothing blocked). */
async function modules() {
  const { sampleFloorMap } = await import('../../src/foundry/sampleFloor')
  const { evaluateDrawnSite } = await import('../../src/siteEval')
  const { analyzeFloorMargin } = await import('../../src/floorMargin')
  const map = sampleFloorMap()
  const result = (blocked: Cell | null) => {
    const floor = blocked ? { ...map, obstacles: [...map.obstacles, blocked] } : map
    const scored = evaluateDrawnSite(floor, 'amr')
    const margin = analyzeFloorMargin(floor)
    return { verdict: scored.verdict, route: scored.pathCells, moves: Math.max(0, scored.pathCells.length - 1), swept: margin.sweptCells, critical: margin.criticalCells.length, margin: margin.disconnectionMargin }
  }
  const kinds: Record<string, Cell[]> = { dock: [map.start], 'pick cell': [map.item], drop: [map.drop], wall: map.obstacles, hazard: map.hazards, 'human-only cell': map.humanOnly }
  const taken = new Set(Object.values(kinds).flat().map(key))
  const free: Cell[] = []
  for (let y = 0; y < map.height; y++) for (let x = 0; x < map.width; x++) if (!taken.has(`${x},${y}`)) free.push({ x, y })
  return { map, result, kinds, free }
}

async function open(page: Page) {
  await page.goto('/foundry')
  // No scroll anchoring: a shift must show here as it would in Safari.
  await page.addStyleTag({ content: '* { overflow-anchor: none !important }' })
  await expect(page.locator('.fdy-schematic .fdy-schematic__svg')).toBeVisible()
  await expect(panel(page)).toHaveAttribute('data-blocked', 'none')
  // /foundry adds content once a JSON file has loaded; measure only after the page has settled.
  await page.waitForLoadState('networkidle')
}

const gridCell = (page: Page, p: Cell) => page.locator(`.fdy-schematic__grid [data-x="${p.x}"][data-y="${p.y}"]`)
/** The result rows; data-blocked names the floor they describe. */
const panel = (page: Page) => page.locator('.fdy-fault--results')
const button = (page: Page, name: string) => page.locator('.fdy-schematic').getByRole('group', { name: 'Single-cell check', exact: true }).getByRole('button', { name, exact: true })
const readout = (page: Page) => page.locator('.fdy-fault__readout [role="status"]')

/** Selects `p` by a tap on the drawing and waits for the readout to name it. */
async function select(page: Page, p: Cell) {
  await gridCell(page, p).click()
  await expect(readout(page)).toContainText(new RegExp(`^Column ${p.x + 1}, row ${p.y + 1}: `))
}

/** Blocks the selected cell and waits for the result to land. */
async function block(page: Page, p: Cell) {
  await select(page, p)
  await button(page, 'Block this cell').click()
  await expect(panel(page)).toHaveAttribute('data-blocked', key(p))
}

/** What the panel shows, parsed from its words, and the route the SVG draws. */
const shown = (page: Page) => page.locator('.fdy-read').evaluate((root) => {
  const row = (name: string) => {
    const dt = [...root.querySelectorAll('.fdy-fault__results dt')].find((el) => el.textContent === name)
    // The whole cell's text: the copies that hold its height are drawn by CSS and are not text.
    return dt?.nextElementSibling?.textContent ?? ''
  }
  const svg = root.querySelector('.fdy-schematic .fdy-schematic__svg')!
  const cell = (v: string | null) => (Number(v) - 80) / 80
  const sweep = /^(\d+) of (?:the other )?(\d+) free cells flip the verdict when blocked (alone|as well)$/.exec(row('Single-cell sweep'))
  const margin = /^(\d+) free cells?(?:; with no cell blocked, (\d+) free cells?)?$/.exec(row('Disconnection margin'))
  const route = /^(\d+) moves(?:, on (a different|the same) path (?:from|as) the unblocked floor)?$/.exec(row('Route'))
  const blockedRect = svg.querySelector('.fdy-schematic__blocked rect')
  return {
    rows: ['Blocked cell', 'Oracle verdict', 'Route', 'Single-cell sweep', 'Disconnection margin'].map(row),
    announced: root.querySelector('.fdy-fault--results [role="status"]')?.textContent ?? '',
    blockedCell: row('Blocked cell'),
    verdict: row('Oracle verdict'),
    moves: route ? Number(route[1]) : null,
    path: route?.[2] ?? null,
    critical: sweep ? Number(sweep[1]) : null,
    swept: sweep ? Number(sweep[2]) : null,
    sweepHow: sweep?.[3] ?? null,
    margin: margin ? Number(margin[1]) : null,
    marginOpen: margin?.[2] ? Number(margin[2]) : null,
    dots: [...svg.querySelectorAll('.fdy-schematic__vertices circle')].map((c) => ({ x: cell(c.getAttribute('cx')), y: cell(c.getAttribute('cy')) })),
    line: (svg.querySelector('polyline')?.getAttribute('points') ?? '').split(' ').map((pt) => pt.split(',').map(Number)),
    drawnBlocked: blockedRect ? { x: (Number(blockedRect.getAttribute('x')) - 40) / 80, y: (Number(blockedRect.getAttribute('y')) - 40) / 80 } : null,
    title: svg.querySelector('title')?.textContent ?? '',
    note: root.querySelector('.fdy-schematic__note')?.textContent ?? '',
    status: root.querySelector('.fdy-schematic__status')?.textContent ?? '',
    amr: (svg.querySelector('.fdy-schematic__amr') as SVGGElement | null)?.style.transform ?? '',
  }
})

/** The line a screen reader is given after a press: the five rows' own words, in one sentence each. */
const spoken = ([blockedCell, verdict, route, sweep, margin]: string[]) =>
  `${blockedCell === 'none' ? 'No cell blocked' : `Blocked ${blockedCell}`}. Oracle verdict: ${verdict}. Route: ${route}. Single-cell sweep: ${sweep}. Disconnection margin: ${margin}.`

/** The polyline runs through the route's corners, in order, and stops 12 units short of the drop. */
function expectLineAlong(line: number[][], route: Cell[], what: string) {
  const c = (v: number) => 80 + v * 80
  const on = route.map((p) => `${c(p.x)},${c(p.y)}`)
  const head = line.slice(0, -1).map((pt) => pt.join(','))
  let at = -1
  for (const pt of head) {
    const next = on.indexOf(pt, at + 1)
    expect(next, `${what}: the line's point ${pt} is a later cell of the route`).toBeGreaterThan(at)
    at = next
  }
  expect(head[0], `${what}: the line starts at the dock`).toBe(on[0])
  const [ex, ey] = line[line.length - 1], end = route[route.length - 1]
  expect(Math.abs(ex - c(end.x)) + Math.abs(ey - c(end.y)), `${what}: the line ends 12 units short of the drop's centre`).toBe(12)
}

test('M3: /foundry labels the check, keeps the synthetic label and opens with nothing selected, blocked or moving', async ({ page }) => {
  const { result } = await modules()
  const base = result(null)
  await open(page)
  await expect(page.locator('.fdy-fault__what')).toContainText('In-browser single-cell fault and disconnection-margin check on the fixed 10 × 10 sample floor.')
  await expect(page.locator('.fdy-schematic__note')).toHaveText(`Synthetic sample floor, not a real deployment. Oracle: ${base.verdict} · ${base.moves} moves.`)
  // Honesty Lock: no claim word, and no exclamation mark outside the hazard glyph in the drawing.
  const words = await page.locator('.fdy-sample').evaluate((el) => {
    const copy = el.cloneNode(true) as HTMLElement
    copy.querySelectorAll('svg').forEach((svg) => svg.remove()) // the hazard glyph is the drawing's own
    return [copy.textContent ?? '', ...[...el.querySelectorAll('[aria-label]')].map((n) => n.getAttribute('aria-label') ?? '')].join(' \n ')
  })
  // The legend names the hazard glyph as "(!)"; no other exclamation mark is allowed.
  for (const banned of [/\bsafe/i, /correct/i, /proves?\b/i, /certif/i, /independent/i, /!(?!\))/]) expect(words, `${banned}`).not.toMatch(banned)

  // At rest: the unblocked floor's own figures, computed on mount by the same modules.
  const s = await shown(page)
  expect(s).toMatchObject({ blockedCell: 'none', verdict: base.verdict, moves: base.moves, path: null, critical: base.critical, swept: base.swept, sweepHow: 'alone', margin: base.margin, marginOpen: null, drawnBlocked: null })
  expect(s.dots).toEqual(base.route)
  expect(s.rows).toEqual(['none', 'finish', `${base.moves} moves`, `${base.critical} of ${base.swept} free cells flip the verdict when blocked alone`, `${base.margin} free cells`])
  expect(s.announced).toBe(spoken(s.rows))
  // The page's text holds only the result the modules returned: no word of a verdict, a route
  // or a cell line for a state that is not the one shown (the copies that hold each line's
  // height are drawn by CSS from attributes, and are not text).
  const text = await page.locator('.fdy-read').evaluate((el) => [...el.querySelectorAll('.fdy-schematic, .fdy-fault')].map((part) => part.textContent ?? '').join(' | '))
  expect(text).toContain('Single-cell sweep')
  for (const absent of ['escalate', 'no route', 'not swept', 'is a chokepoint', 'is not a chokepoint', 'The route starts here', 'blocked as the candidate fault', 'column 10, row 10']) expect(text, `"${absent}" in the page's text at rest`).not.toContain(absent)
  await expect(page.locator('.fdy-fault__what')).toContainText('The unblocked floor is computed in this tab when the page loads; each blocked floor is computed when you press.')
  await expect(readout(page)).toHaveText('No cell selected. Tap a cell on the drawing, or press an arrow button.')
  await expect(page.locator('.fdy-schematic__selected')).toHaveCount(0)
  await expect(page.locator('.fdy-schematic__grid')).not.toHaveAttribute('aria-activedescendant', /.+/)
  await expect(button(page, 'Block this cell')).toHaveAttribute('aria-disabled', 'true')
  // Nothing moves until asked: no animation is running, and the stepper stays on move 0.
  expect(await page.locator('.fdy-sample').evaluate((el) => el.getAnimations({ subtree: true }).length)).toBe(0)
  await page.waitForTimeout(800)
  await expect(page.locator('.fdy-schematic__status')).toHaveText(`Move 0 of ${base.moves}`)
  expect((await shown(page)).amr).toBe(`translate(${80 + base.route[0].x * 80}px, ${80 + base.route[0].y * 80}px)`)
})

test('M3: for each of the 92 free cells the page shows what the oracle and the margin report return', async ({ page }) => {
  // Slow: every one of the 92 cells is pressed and read; up to 28 s on a CI runner, 15 s here.
  test.setTimeout(180_000)
  const { result, free, map } = await modules()
  const base = result(null)
  expect(free).toHaveLength(base.swept)
  await open(page)
  const seen = { changed: 0, lower: [] as string[] }
  for (const p of free) {
    const want = result(p)
    await block(page, p)
    const s = await shown(page)
    const what = `(${p.x + 1},${p.y + 1}) blocked`
    expect(s.blockedCell, what).toBe(where(p))
    expect(s.drawnBlocked, what).toEqual(p)
    // The same words are given to a screen reader as one status line, off screen.
    expect(s.announced, what).toBe(spoken(s.rows))
    expect(s.announced, what).toMatch(new RegExp(`^Blocked column ${p.x + 1}, row ${p.y + 1}\\. Oracle verdict: ${want.verdict}`))
    // The verdict word is the oracle's, and "chokepoint" follows it and nothing else.
    expect(s.verdict, what).toBe(want.verdict === 'finish' ? 'finish, so this cell is not a chokepoint' : `${want.verdict}, so this cell is a chokepoint`)
    expect(s.moves, what).toBe(want.moves)
    const changed = JSON.stringify(want.route) !== JSON.stringify(base.route)
    expect(s.path, what).toBe(changed ? 'a different' : 'the same')
    expect([s.critical, s.swept, s.sweepHow], what).toEqual([want.critical, want.swept, 'as well'])
    expect([s.margin, s.marginOpen], what).toEqual([want.margin, base.margin])
    // The drawing: 15 dots on the oracle's cells for this floor, the line along them, never on the blocked cell.
    expect(s.dots, what).toEqual(want.route)
    expect(s.dots.map(key), what).not.toContain(key(p))
    expectLineAlong(s.line, want.route, what)
    expect(s.title, what).toBe(`Sample floor, ${map.width} × ${map.height}, with the oracle's ${want.moves}-move route`)
    expect(s.note, what).toBe(`Synthetic sample floor, not a real deployment. Oracle: ${want.verdict} · ${want.moves} moves.`)
    // A new floor puts the stepper back on its first move, on the new route's first cell.
    expect(s.status, what).toBe(`Move 0 of ${want.moves}`)
    if (changed) seen.changed += 1
    if (want.margin !== base.margin) seen.lower.push(`${p.x + 1},${p.y + 1}:${want.margin}`)
  }
  // The loop did meet both kinds of change, so neither comparison above passed emptily.
  expect(seen.changed, 'cells whose block changes the path').toBeGreaterThan(0)
  expect(seen.lower.length, 'cells whose block lowers the margin').toBeGreaterThan(0)
})

test('M3: only a free cell can be blocked, and the page says why for each other kind', async ({ page }) => {
  const { kinds, result } = await modules()
  const base = result(null)
  await open(page)
  const before = await shown(page)
  const reasons: Record<string, RegExp> = {
    dock: /the dock\. The route starts here, so the check does not block it\.$/,
    'pick cell': /the pick cell\. The route must reach it, so the check does not block it\.$/,
    drop: /the drop\. The route ends here, so the check does not block it\.$/,
    wall: /a wall\. It is already blocked\.$/,
    hazard: /a hazard\. The robot may not enter it already, so there is nothing to block\.$/,
    'human-only cell': /a human-only cell\. The robot may not enter it already, so there is nothing to block\.$/,
  }
  for (const [kind, cells] of Object.entries(kinds)) for (const p of cells) {
    await select(page, p)
    await expect(readout(page)).toHaveText(reasons[kind])
    // The cell's own name carries the same sentence, for a keyboard user inside the grid.
    expect(await gridCell(page, p).getAttribute('aria-label'), `${kind} at ${where(p)}`).toBe(await readout(page).textContent())
    const blockIt = button(page, 'Block this cell')
    await expect(blockIt).toHaveAttribute('aria-disabled', 'true')
    await blockIt.click({ force: true }) // aria-disabled: the press lands and does nothing
    await page.locator('.fdy-schematic__grid').focus()
    await page.keyboard.press('Enter')
    await page.keyboard.press('Space')
    await expect(panel(page)).toHaveAttribute('data-blocked', 'none')
    await expect(page.locator('.fdy-schematic__blocked')).toHaveCount(0)
    expect(await shown(page), `${kind} at ${where(p)}: nothing changed`).toEqual(before)
  }
  expect(before.moves).toBe(base.moves)
})

test('M3: a button with nothing to do does not lift under the pointer, and one that can act does', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-chromium', 'hover is a pointer state')
  await open(page)
  /** The button's transform and shadow once its hover transition has finished. */
  const hovered = async (name: string) => {
    const b = button(page, name)
    await b.hover()
    return b.evaluate(async (el) => {
      await Promise.all(el.getAnimations().map((a) => a.finished))
      const cs = getComputedStyle(el)
      return { hover: el.matches(':hover'), transform: cs.transform, shadow: cs.boxShadow }
    })
  }
  // Nothing is selected: Block has nothing to do.
  await expect(button(page, 'Block this cell')).toHaveAttribute('aria-disabled', 'true')
  expect(await hovered('Block this cell')).toEqual({ hover: true, transform: 'none', shadow: 'none' })
  // At the top-left corner the up and left arrows have nothing to do.
  await select(page, { x: 0, y: 0 })
  for (const name of ['Select the cell above', 'Select the cell to the left']) expect(await hovered(name), name).toEqual({ hover: true, transform: 'none', shadow: 'none' })
  // A button that can act still lifts 1 px.
  expect((await hovered('Select the cell below')).transform).toBe('matrix(1, 0, 0, 1, 0, -1)')
  expect((await hovered('Block this cell')).transform).toBe('matrix(1, 0, 0, 1, 0, -1)')
})

// A touch screen has no pointer to move away: without a hover-capable pointer a tapped button
// would keep the hover lift until something else is tapped.
test('M3: on a touch screen a tapped button stays where it was', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile-chromium', 'a touch screen with no hover-capable pointer')
  await open(page)
  expect(await page.evaluate(() => matchMedia('(hover: none)').matches), 'this project has no hover-capable pointer').toBe(true)
  const figure = page.locator('.fdy-schematic')
  /** Taps the button and reads its transform and shadow once any transition has finished. The
   *  element is held, not its name: a tap on Block renames it Clear. */
  const tapped = async (name: string, root = button(page, name)) => {
    const b = (await root.elementHandle())!
    await b.scrollIntoViewIfNeeded()
    const before = (await b.boundingBox())!
    await b.tap()
    const after = await b.evaluate(async (el) => {
      await Promise.all(el.getAnimations().map((a) => a.finished))
      const cs = getComputedStyle(el)
      return { transform: cs.transform, shadow: cs.boxShadow, y: el.getBoundingClientRect().y }
    })
    return { transform: after.transform, shadow: after.shadow, moved: Math.round((after.y - before.y) * 100) / 100 }
  }
  await gridCell(page, { x: 9, y: 9 }).tap()
  await expect(readout(page)).toContainText(/^Column 10, row 10: /)
  for (const name of ['Block this cell', 'Select the cell above', 'Reset floor']) expect(await tapped(name), name).toEqual({ transform: 'none', shadow: 'none', moved: 0 })
  expect(await tapped('Step', figure.getByRole('button', { name: 'Step', exact: true })), 'Step').toEqual({ transform: 'none', shadow: 'none', moved: 0 })
})

// The Style Lock stack is Avenir Next, Avenir, system-ui. The page sets it once; the figure's
// buttons take it from the page, so they cannot fall to another face where Avenir is absent.
// Tagged because it reads the declared family, which is the same on every platform. The
// fallback-font check (see the decision record) forces one family on every element, so it
// leaves tests with this tag out; the suite itself runs this test in both projects.
test("M3: the figure's buttons use the page's font stack", { tag: '@declared-font' }, async ({ page }) => {
  await open(page)
  const stacks = await page.locator('.fdy-sample').evaluate((el) => ({
    page: getComputedStyle(el.closest('.fdy')!).fontFamily,
    buttons: [...new Set([...el.querySelectorAll('button')].map((b) => getComputedStyle(b).fontFamily))],
  }))
  expect(stacks.page).toMatch(/^"?Avenir Next"?, Avenir, system-ui\b/)
  expect(stacks.buttons).toEqual([stacks.page])
})

test('M3: one candidate cell at a time, and Reset floor returns the drawing it opened with', async ({ page }) => {
  const { free, result } = await modules()
  await open(page)
  const opened = await shown(page)
  const openedSvg = await page.locator('.fdy-schematic .fdy-schematic__svg').evaluate((svg) => svg.outerHTML)
  // A cell on the route and one off it.
  const onRoute = free.find((p) => result(null).route.some((r) => key(r) === key(p)))!
  const offRoute = free.find((p) => !result(null).route.some((r) => key(r) === key(p)))!
  await block(page, onRoute)
  await expect(gridCell(page, onRoute)).toHaveAttribute('aria-label', `Column ${onRoute.x + 1}, row ${onRoute.y + 1}: blocked as the candidate fault. Clear it to restore the floor.`)
  await expect(readout(page)).toHaveText(`Column ${onRoute.x + 1}, row ${onRoute.y + 1}: blocked as the candidate fault. Clear it to restore the floor.`)
  await expect(button(page, 'Clear this cell')).toBeVisible()
  // Blocking a second cell clears the first.
  await block(page, offRoute)
  await expect(page.locator('.fdy-schematic__blocked')).toHaveCount(1)
  expect((await shown(page)).drawnBlocked).toEqual(offRoute)
  await expect(gridCell(page, onRoute)).toHaveAttribute('aria-label', `Column ${onRoute.x + 1}, row ${onRoute.y + 1}: a free cell. It can be blocked.`)
  // Clear on the blocked cell restores the unblocked figures.
  await button(page, 'Clear this cell').click()
  await expect(panel(page)).toHaveAttribute('data-blocked', 'none')
  expect(await shown(page)).toEqual(opened)
  // Reset floor: after a block, a selection and some steps, the drawing is the one it opened with.
  await block(page, onRoute)
  await page.locator('.fdy-schematic').getByRole('button', { name: 'Step', exact: true }).click()
  await expect(page.locator('.fdy-schematic__status')).toHaveText(/^Move 1 of /)
  await button(page, 'Reset floor').click()
  await expect(panel(page)).toHaveAttribute('data-blocked', 'none')
  await expect(page.locator('.fdy-schematic__selected')).toHaveCount(0)
  expect(await shown(page)).toEqual(opened)
  expect(await page.locator('.fdy-schematic .fdy-schematic__svg').evaluate((svg) => svg.outerHTML)).toBe(openedSvg)
  await expect(readout(page)).toHaveText('No cell selected. Tap a cell on the drawing, or press an arrow button.')
})

test('M3: the grid is one tab stop driven by the arrow keys, and the arrow buttons do the same', async ({ page }) => {
  const { map, result } = await modules()
  await open(page)
  const grid = page.locator('.fdy-schematic__grid')
  await expect(grid).toHaveAttribute('role', 'grid')
  expect(await grid.evaluate((el) => ({ rows: el.querySelectorAll('[role="row"]').length, cells: el.querySelectorAll('[role="gridcell"]').length, tabbable: el.querySelectorAll('[tabindex], button, a').length, self: el.tabIndex }))).toEqual({ rows: map.height, cells: map.width * map.height, tabbable: 0, self: 0 })
  const describedBy = (await grid.getAttribute('aria-describedby'))!
  await expect(page.locator(`[id="${describedBy}"]`)).toHaveText('Arrow keys move between cells; Home and End jump to the ends of a row; Enter or Space blocks or clears the selected free cell.')
  /** The selection, as the readout, aria-activedescendant, aria-selected and the drawn outline each give it. */
  const selection = async () => {
    const active = await grid.getAttribute('aria-activedescendant')
    const viaActive = active ? await page.locator(`[id="${active}"]`).evaluate((el) => `${(el as HTMLElement).dataset.x},${(el as HTMLElement).dataset.y}`) : null
    const viaSelected = await grid.locator('[aria-selected="true"]').evaluateAll((els) => els.map((el) => `${(el as HTMLElement).dataset.x},${(el as HTMLElement).dataset.y}`))
    const outline = await page.locator('.fdy-schematic__selected rect').first().evaluate((r) => `${(Number(r.getAttribute('x')) - 45) / 80},${(Number(r.getAttribute('y')) - 45) / 80}`)
    const said = /^Column (\d+), row (\d+): /.exec((await readout(page).textContent()) ?? '')
    const viaReadout = said ? `${Number(said[1]) - 1},${Number(said[2]) - 1}` : null
    expect([viaSelected, outline, viaReadout], 'aria-selected, the outline and the readout agree with aria-activedescendant').toEqual([[viaActive], viaActive, viaActive])
    return viaActive
  }
  const press = async (k: string, want: string) => { await page.keyboard.press(k); await expect.poll(selection, { message: `after ${k}` }).toBe(want) }
  // One announcement per input. Inside the grid the moving aria-activedescendant names the
  // cell, so the selected-cell line is not a live region there; from a button it is.
  await expect(readout(page)).toHaveAttribute('aria-live', 'polite')
  await grid.focus()
  await expect(readout(page)).toHaveAttribute('aria-live', 'off')
  await expect(page.locator('.fdy-schematic__selected')).toHaveCount(0) // focus alone selects nothing
  await press('ArrowDown', '0,0') // the first key enters the grid at column 1, row 1
  await press('ArrowUp', '0,0')   // clamped at the top
  await press('ArrowLeft', '0,0') // and at the left
  await press('ArrowRight', '1,0')
  await press('ArrowDown', '1,1')
  await press('End', `${map.width - 1},1`)
  await press('ArrowRight', `${map.width - 1},1`)
  await press('Home', '0,1')
  for (let y = 2; y < map.height; y++) await press('ArrowDown', `0,${y}`)
  await press('ArrowDown', `0,${map.height - 1}`)
  // Enter blocks the selected free cell, with the modules' result; Space clears it.
  const p = { x: 0, y: map.height - 1 }
  await page.keyboard.press('Enter')
  await expect(panel(page)).toHaveAttribute('data-blocked', key(p))
  expect((await shown(page)).margin).toBe(result(p).margin)
  await expect(grid).toBeFocused()
  await page.keyboard.press('Space')
  await expect(panel(page)).toHaveAttribute('data-blocked', 'none')
  const scrolled = await page.evaluate(() => window.scrollY)
  await page.keyboard.press('Space')
  await expect(panel(page)).toHaveAttribute('data-blocked', key(p))
  expect(await page.evaluate(() => window.scrollY), 'Space on the grid does not scroll the page').toBe(scrolled)
  // A key the grid does not handle is left to the browser.
  expect(await grid.evaluate((el) => { const e = new KeyboardEvent('keydown', { key: 'a', bubbles: true, cancelable: true }); el.dispatchEvent(e); return e.defaultPrevented })).toBe(false)

  // The four arrow buttons move the same selection, and read as unavailable at an edge.
  await button(page, 'Reset floor').click()
  await expect(page.locator('.fdy-schematic__selected')).toHaveCount(0)
  const nudge = async (name: string, want: string) => { await button(page, name).click(); await expect.poll(selection, { message: name }).toBe(want) }
  await nudge('Select the cell to the right', '0,0')
  await expect(readout(page), 'from a button the selected-cell line is announced').toHaveAttribute('aria-live', 'polite')
  expect(await gridCell(page, { x: 0, y: 0 }).getAttribute('aria-label')).toBe(await readout(page).textContent())
  await expect(button(page, 'Select the cell above')).toHaveAttribute('aria-disabled', 'true')
  await expect(button(page, 'Select the cell to the left')).toHaveAttribute('aria-disabled', 'true')
  await button(page, 'Select the cell above').click({ force: true }) // unavailable at the top row: nothing moves
  expect(await selection()).toBe('0,0')
  await nudge('Select the cell to the right', '1,0')
  await nudge('Select the cell below', '1,1')
  await nudge('Select the cell to the left', '0,1')
  await expect(button(page, 'Select the cell to the left')).toBeFocused() // an unavailable button keeps focus
  await expect(button(page, 'Select the cell above')).not.toHaveAttribute('aria-disabled', 'true')
})

// Everything that could move: the figure, the panel, each control and line in them, the links
// under them and the page's length.
const layout = (page: Page) => page.evaluate(() => {
  const box = (el: Element) => { const r = el.getBoundingClientRect(); return [r.left, r.top + window.scrollY, r.width, r.height].map((v) => Math.round(v * 100) / 100).join(' ') }
  const parts = [...document.querySelectorAll('.fdy-schematic, .fdy-schematic__stage, .fdy-fault__controls, .fdy-schematic__controls, .fdy-schematic__status, .fdy-schematic__legend, .fdy-fault, .fdy-schematic button, .fdy-fault__readout, .fdy-fault__results > div, .fdy-fault__scope, .fdy-read__links, .fdy-read')]
  return { boxes: parts.map((el) => `${el.className || el.tagName} ${box(el)}`), page: document.documentElement.scrollHeight, sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth }
})

for (const [width, height] of WIDTHS) test(`M3: at ${width} px nothing moves when the stepper or the check is used, every control is 44 x 44 and the page does not scroll sideways`, async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-chromium', 'the viewport is set explicitly')
  const { kinds, free, result } = await modules()
  const base = result(null)
  await page.setViewportSize({ width, height })
  await open(page)
  await page.evaluate(() => document.fonts.ready)
  const opened = await layout(page)
  expect(opened.sideways, 'sideways scroll').toBeLessThanOrEqual(0)
  // The pointer is moved off the controls first: a hovered button lifts 1 px (a transform, eased
  // over 80 ms), which is not a layout shift. A real shift stays and fails the poll.
  const same = async (what: string) => {
    await page.mouse.move(1, 1)
    await expect.poll(() => layout(page), { message: `${width} px, after ${what}`, timeout: 2_000 }).toEqual(opened)
  }

  // Sizes: each button, and the grid as the one focusable control over the drawing.
  const sizes = await page.locator('.fdy-sample').evaluate((el) => [...el.querySelectorAll<HTMLElement>('button, [tabindex]:not([tabindex="-1"])')].map((b) => {
    const r = b.getBoundingClientRect()
    return { name: b.getAttribute('aria-label') || b.textContent || '', w: r.width, h: r.height }
  }))
  expect(sizes.map((s) => s.name)).toEqual(['Sample floor cells', 'Select the cell to the left', 'Select the cell above', 'Select the cell below', 'Select the cell to the right', 'Block this cell', 'Reset floor', `Play ${base.moves}-move route`, 'Step'])
  for (const s of sizes) {
    expect(s.w, `${s.name} width at ${width} px`).toBeGreaterThanOrEqual(44)
    expect(s.h, `${s.name} height at ${width} px`).toBeGreaterThanOrEqual(44)
  }

  // The stepper: play to the finish (the status gains the label), then back to move 0.
  const figure = page.locator('.fdy-schematic')
  await figure.getByRole('button', { name: `Play ${base.moves}-move route`, exact: true }).click()
  await expect(figure.getByRole('button', { name: 'Pause', exact: true })).toBeVisible()
  await same('Play (the button reads Pause)')
  await expect(figure.locator('.fdy-schematic__status')).toHaveText(`Move ${base.moves} of ${base.moves} · ${base.verdict}`, { timeout: 15_000 })
  await expect(figure.getByRole('button', { name: `Replay ${base.moves}-move route`, exact: true })).toBeVisible()
  await same('the finishing move')
  await figure.getByRole('button', { name: 'Back to move 0', exact: true }).click()
  await expect(figure.locator('.fdy-schematic__status')).toHaveText(`Move 0 of ${base.moves}`)
  await same('Back to move 0')

  // The check: every kind of cell selected, the far corner (the longest cell name), a block on
  // the route, a block off it, a block that lowers the margin, clear and reset.
  for (const [kind, cells] of Object.entries(kinds)) { await select(page, cells[0]); await same(`selecting a ${kind}`) }
  await select(page, { x: 9, y: 9 }); await same('selecting column 10, row 10')
  const onRoute = free.find((p) => base.route.some((r) => key(r) === key(p)))!
  const lower = free.find((p) => result(p).margin !== base.margin)!
  for (const p of [onRoute, { x: 9, y: 9 }, lower]) { await block(page, p); await same(`blocking ${where(p)}`) }
  await button(page, 'Clear this cell').click()
  await expect(panel(page)).toHaveAttribute('data-blocked', 'none')
  await same('Clear this cell')
  await block(page, onRoute)
  await button(page, 'Reset floor').click()
  await expect(page.locator('.fdy-schematic__selected')).toHaveCount(0)
  await same('Reset floor')
  expect((await layout(page)).sideways, 'sideways scroll').toBeLessThanOrEqual(0)
})

test('M3: on a 360 px phone every word in the figure and the panel is at least 12 px, the cell marks included', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-chromium', 'the viewport is set explicitly')
  await page.setViewportSize({ width: 360, height: 800 })
  await open(page)
  await block(page, { x: 0, y: 0 })
  const small = await page.locator('.fdy-sample').evaluate((root) => {
    const found: string[] = []
    const svg = root.querySelector('.fdy-schematic .fdy-schematic__svg')!
    const scale = svg.getBoundingClientRect().width / 880
    // Text in the drawing is sized in viewBox units, so its rendered size is that times the scale.
    for (const t of svg.querySelectorAll('text')) {
      const px = parseFloat(getComputedStyle(t).fontSize) * scale
      if (px < 12) found.push(`svg "${t.textContent}" ${px.toFixed(2)}px`)
    }
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const el = node.parentElement!
      if (!node.textContent?.trim() || el.closest('svg, .fdy-sr')) continue
      const px = parseFloat(getComputedStyle(el).fontSize)
      if (px < 12) found.push(`"${node.textContent.trim().slice(0, 30)}" ${px}px`)
    }
    return { found, svgTexts: svg.querySelectorAll('text').length, scale }
  })
  expect(small.svgTexts, 'the hazard and human-only marks').toBe(3)
  expect(small.found).toEqual([])
})

// The AMR's mark must not cover the dot it stands on, the arrowhead into the drop, a cell's
// border or the selection outline. Read from the picture: the drawing is rendered at one pixel
// per viewBox unit with and without the mark, and every pixel the mark paints must have been
// plain cell fill (near white) without it.
test("M3: the AMR's mark covers no dot, arrowhead, border or selection outline at move 0 and at the last move", async ({ page }) => {
  const { map, result } = await modules()
  const base = result(null)
  await open(page)
  const covered = () => page.locator('.fdy-schematic .fdy-schematic__svg').evaluate(async (svg) => {
    const render = async (withMark: boolean) => {
      const copy = svg.cloneNode(true) as SVGSVGElement
      copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
      copy.setAttribute('width', '880'); copy.setAttribute('height', '880')
      if (!withMark) copy.querySelector('.fdy-schematic__amr')?.remove()
      const img = new Image()
      img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(copy))}`
      await img.decode()
      const ctx = Object.assign(document.createElement('canvas'), { width: 880, height: 880 }).getContext('2d')!
      ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, 880, 880); ctx.drawImage(img, 0, 0, 880, 880)
      return ctx.getImageData(0, 0, 880, 880).data
    }
    const [without, withMark] = [await render(false), await render(true)]
    let painted = 0, over = 0
    for (let i = 0; i < without.length; i += 4) {
      if (without[i] === withMark[i] && without[i + 1] === withMark[i + 1] && without[i + 2] === withMark[i + 2]) continue
      painted += 1
      if (Math.min(without[i], without[i + 1], without[i + 2]) < 235) over += 1
    }
    return { painted, over }
  })
  const figure = page.locator('.fdy-schematic')
  const status = figure.locator('.fdy-schematic__status')
  // Move 0, on the dock, with the dock selected so the selection outline is in the picture too.
  await select(page, map.start)
  await expect(page.locator('.fdy-schematic__selected')).toHaveCount(1)
  const atDock = await covered()
  expect(atDock.painted, 'the mark is drawn at move 0').toBeGreaterThan(300)
  expect(atDock.over, 'pixels of other marks under the AMR mark at move 0').toBe(0)
  // The last move, on the drop, where the arrowhead lands; the drop is selected.
  await select(page, map.drop)
  await page.emulateMedia({ reducedMotion: 'reduce' }) // the mark lands without its 300 ms ease
  for (let i = 1; i <= base.moves; i++) {
    await figure.getByRole('button', { name: 'Step', exact: true }).click()
    await expect(status).toHaveText(new RegExp(`^Move ${i} of ${base.moves}`))
  }
  const atDrop = await covered()
  expect(atDrop.painted, 'the mark is drawn at the last move').toBeGreaterThan(300)
  expect(atDrop.over, 'pixels of other marks under the AMR mark at the last move').toBe(0)
})

test('M3: without JavaScript the page shows the drawing and no single-cell check or result', async ({ browser, baseURL }) => {
  // At 360 px, so the hand-written copy of the drawing in foundry.html is held to 12 px too.
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 360, height: 800 } })
  const page = await context.newPage()
  await page.goto(`${baseURL}/foundry`)
  const figure = page.locator('.lab-frame__figure')
  await expect(figure.locator('svg')).toBeVisible()
  await expect(figure.locator('figcaption')).toContainText('The route stepper and the single-cell check need JavaScript.')
  for (const selector of ['.fdy-fault', '.fdy-schematic__grid', '[role="grid"]', '.fdy-schematic__blocked', '.fdy-schematic__selected', 'main button']) await expect(page.locator(selector), selector).toHaveCount(0)
  await expect(page.locator('main')).not.toContainText(/Blocked cell|Single-cell sweep|Disconnection margin:|not a chokepoint/)
  // The drawing's own text is the two hazard marks and the human-only mark, nothing smaller.
  expect(await figure.locator('svg text').allTextContents()).toEqual(['!', '!', 'H'])
  const small = await figure.locator('svg').first().evaluate((svg) => {
    const scale = svg.getBoundingClientRect().width / 880 // text is sized in viewBox units
    return [...svg.querySelectorAll('text')].map((t) => parseFloat(getComputedStyle(t).fontSize) * scale).filter((px) => px < 12).map((px) => px.toFixed(2))
  })
  expect(small, 'marks under 12 px at 360 px').toEqual([])
  await context.close()
})

test('M3: the figure and the panel pass axe at rest and with a cell blocked', async ({ page }) => {
  await open(page)
  const scan = async (what: string) => {
    const results = await axe(page).include('.fdy-read').withTags(['wcag2a', 'wcag2aa']).analyze()
    expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`), what).toEqual([])
  }
  await scan('at rest')
  await block(page, { x: 5, y: 8 })
  await scan('with a cell blocked and selected')
  await select(page, { x: 4, y: 5 })
  await scan('with a hazard selected')
})
