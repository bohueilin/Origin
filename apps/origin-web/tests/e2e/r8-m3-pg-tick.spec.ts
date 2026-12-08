import { test, expect, type Locator, type Page } from '@playwright/test'
import { axe } from './axe'

// Release 8, M3 — the /proving-ground tick readout, Step, "Back to tick 0" and "Reset view".
//
// Under each playback view a readout prints the tick the view is drawing: each robot's fleet,
// code, cell and whether it is carrying, how many items are picked, and the planner's
// plan-wide check. It shows only what the playback has at a tick; there is no per-tick reward
// or collision count to show. This spec holds the readout three ways:
//   to the plan     planMultiAgent is run in Node on the starter floor, and every tick of the 2D
//                   view is compared with it;
//   to the picture  in 2D the robot cells and carried boxes the grid draws, in 3D the cells the
//                   scene's own robot groups stand on and whether each cargo mesh is shown
//                   (published by the scene after each frame), after a Step, after a Pause in
//                   the middle of a move and after "Back to tick 0";
//   across views    switching 2D and 3D keeps the tick and the words.
// It also holds the layout (no control or line moves on any press or tick, with scroll
// anchoring off; new buttons are 44 × 44 on phones), the 3D frame budget (a Step draws one
// frame, a paused view none) and "Reset view" (the default framing returns exactly after a drag).
//
// Two floors where the 3D view draws something the plan does not say are built through the
// editor and held the same ways: a robot retyped to an arm (3D bolts it to its start cell) and
// a floor with every robot erased (3D draws one at the floor's start cell; 2D draws none).

// The seven widths of r6-p4-tap-targets.spec.ts.
const WIDTHS = [[360, 800], [375, 812], [430, 932], [768, 1024], [960, 800], [1280, 800], [1919, 998]] as const

test.beforeEach(async ({ page }) => {
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    return ['localhost', '127.0.0.1'].includes(url.hostname) && !url.pathname.startsWith('/api/')
      ? route.continue() : route.abort('blockedbyclient')
  })
})

/** The planner's plan for the starter floor, built as the views build it. */
async function starterPlan() {
  const { starterUnderstanding } = await import('../../src/proving-ground/starterFloor')
  const { siteFleets } = await import('../../src/workflowDraft')
  const { planMultiAgent } = await import('../../src/multiAgent')
  const map = starterUnderstanding().siteMap
  const fleets = siteFleets(map)
  const plan = planMultiAgent({
    width: map.width, height: map.height, blocked: map.obstacles, unsafe: [...map.hazards, ...map.humanOnly],
    robots: fleets.flatMap((f) => f.robots), items: fleets.flatMap((f) => f.items), drops: fleets.flatMap((f) => f.drops),
    robotFleet: fleets.flatMap((f, fi) => f.robots.map(() => fi)), itemFleet: fleets.flatMap((f, fi) => f.items.map(() => fi)), dropFleet: fleets.flatMap((f, fi) => f.drops.map(() => fi)),
  })
  return { map, plan, last: Math.max(plan.ticks - 1, 0), items: fleets.flatMap((f) => f.items) }
}

const stage = (page: Page) => page.locator('#pg-playback')
const readout = (page: Page) => stage(page).locator('.tick-readout')
const noAnchoring = (page: Page) => page.addStyleTag({ content: '* { overflow-anchor: none !important }' })

/** The readout as a visitor reads it: the tick line, one row of four words per robot, and the
 *  planner line. */
const words = (page: Page) => readout(page).evaluate((el) => ({
  tick: Number((el as HTMLElement).dataset.tick),
  line: el.querySelector('.tick-readout__tick')?.textContent?.trim() ?? '',
  rows: [...el.querySelectorAll('tbody tr')].map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent ?? '')),
  notes: [...el.querySelectorAll('.tick-readout__note')].map((n) => n.textContent ?? ''),
  plan: el.querySelector('.tick-readout__plan')?.textContent ?? '',
}))

// The editor above the playback. Its cells carry their 0-based column and row.
const editorCell = (page: Page, p: { x: number; y: number }) => page.locator(`.site-cell[data-x="${p.x}"][data-y="${p.y}"]`)
const tool = (page: Page, name: string) => page.locator('.smp-tool').filter({ hasText: name }).first()

/** Retypes the robot at `home` to an arm, as a visitor does: the Robot tool, the AR placement
 *  type, a tap on the placed robot. */
async function makeArm(page: Page, home: { x: number; y: number }) {
  await tool(page, 'Robot').click()
  await page.getByRole('group', { name: 'Robot type to place' }).getByRole('button', { name: /^AR / }).click()
  await editorCell(page, home).click()
  await expect(editorCell(page, home).locator('.site-cell-code')).toHaveText(/^AR\d$/)
}

/** Erases every robot on the floor with the Erase tool. With the 3D view open, each erase
 *  rebuilds the scene on a new canvas a moment after the editor's cell shows the erase (16 to
 *  49 ms later, measured), so each erase also waits for the canvas it found to be replaced:
 *  a canvas found in that moment is removed while a later step still holds it. */
async function eraseRobots(page: Page, homes: { x: number; y: number }[]) {
  await tool(page, 'Erase').click()
  const canvas = page.locator('.pg3d-canvas canvas')
  for (const home of homes) {
    const old = (await canvas.count()) ? await canvas.elementHandle() : null
    await editorCell(page, home).click()
    await expect(editorCell(page, home)).toHaveClass(/cell-clear/)
    if (!old) continue
    await expect.poll(() => old.evaluate((c) => c.isConnected), { message: `the 3D canvas drawn before erasing ${home.x},${home.y} is replaced` }).toBe(false)
    await expect(canvas).toHaveCount(1)
  }
}

async function open2D(page: Page) {
  await page.goto('/proving-ground')
  await noAnchoring(page)
  await page.getByRole('button', { name: '2D', exact: true }).click()
  await page.locator('.sim-grid').scrollIntoViewIfNeeded()
  await expect(readout(page)).toBeVisible()
}

/** What the 2D grid draws: each robot's cell, named from the grid's own axis labels, whether
 *  it shows a carried box, and how many item cells show as picked and as waiting. A robot
 *  standing on an item's cell is drawn in place of the item's mark. */
const drawn2D = (page: Page) => page.locator('.sim-board').evaluate((board) => {
  const cols = [...board.querySelectorAll('.sim-axis--cols > span')].map((s) => s.textContent ?? '')
  const rows = [...board.querySelectorAll('.sim-axis--rows > span')].map((s) => s.textContent ?? '')
  const cells = [...board.querySelectorAll('.sim-grid > .sim-cell')]
  return {
    robots: cells.flatMap((cell, i) => (cell.classList.contains('robot') ? [`${cols[i % cols.length]}${rows[Math.floor(i / cols.length)]} ${cell.classList.contains('carrying') ? 'carrying' : 'empty'}`] : [])).sort(),
    picked: cells.filter((cell) => cell.classList.contains('cell-I') && cell.classList.contains('picked')).length,
    waiting: cells.filter((cell) => cell.classList.contains('cell-I') && !cell.classList.contains('picked')).length,
  }
})

const sim = (page: Page, name: string) => page.locator('.sim-controls').getByRole('button', { name, exact: true })
const pg3d = (page: Page, name: string) => page.locator('.pg3d-controls').getByRole('button', { name, exact: true })

test('M3: in 2D the readout at every tick is the plan\'s state and the state the grid draws', async ({ page }) => {
  const { plan, last, items } = await starterPlan()
  expect(last, 'the starter plan has ticks to step through').toBeGreaterThan(5)
  await open2D(page)
  // Neither project runs with reduced motion, so the view opens on tick 0 (the reduced-motion
  // opening is held by its own test below).
  await expect(readout(page)).toHaveAttribute('data-tick', '0')
  await expect(sim(page, 'Back to tick 0')).toHaveAttribute('aria-disabled', 'true')
  const letter = (x: number) => String.fromCharCode(65 + x)
  let moved = 0, carried = 0
  for (let t = 0; t <= last; t++) {
    const w = await words(page)
    const picked = plan.itemPickTick.filter((pick) => pick <= t).length
    expect(w.line, `tick ${t}`).toBe(`Tick ${t} of ${last} · ${picked} of ${plan.itemPickTick.length} items picked`)
    // The plan: each robot's fleet, its cell and whether it is carrying at this tick.
    expect(w.rows.map(([fleet, , cell, load]) => [fleet, cell, load]), `tick ${t}: the readout against the plan`).toEqual(plan.robots.map((r) => [`F${r.fleet + 1}`, `${letter(r.timeline[t].x)}${r.timeline[t].y + 1}`, r.carryingAt[t] ? 'carrying' : 'empty']))
    expect(w.rows.map(([, code]) => code)).toEqual(['AM1', 'AM2', 'HU1', 'DG1'])
    // The picture: the same cells and carried boxes, and the same number of picked items.
    const d = await drawn2D(page)
    expect(d.robots, `tick ${t}: the grid against the readout`).toEqual(w.rows.map(([, , cell, load]) => `${cell} ${load}`).sort())
    // Item marks: every item not under a robot shows as picked or waiting, as the readout counts them.
    const open = items.map((it, i) => ({ picked: plan.itemPickTick[i] <= t, covered: w.rows.some(([, , cell]) => cell === `${letter(it.x)}${it.y + 1}`) })).filter((it) => !it.covered)
    expect([d.picked, d.waiting], `tick ${t}: picked and waiting item marks`).toEqual([open.filter((it) => it.picked).length, open.filter((it) => !it.picked).length])
    expect(d.picked, `tick ${t}: picked marks never exceed the readout's count`).toBeLessThanOrEqual(picked)
    if (t > 0 && plan.robots.some((r) => r.timeline[t].x !== r.timeline[t - 1].x || r.timeline[t].y !== r.timeline[t - 1].y)) moved += 1
    if (plan.robots.some((r) => r.carryingAt[t])) carried += 1
    if (t < last) {
      await sim(page, 'Step').click()
      await expect(readout(page)).toHaveAttribute('data-tick', String(t + 1))
    }
  }
  expect(moved, 'ticks on which a robot moved').toBeGreaterThan(5)
  expect(carried, 'ticks on which a robot carried').toBeGreaterThan(0)
  // At the last tick Step has nothing to do; Back to tick 0 returns the first tick's words.
  await expect(sim(page, 'Step')).toHaveAttribute('aria-disabled', 'true')
  await sim(page, 'Step').click({ force: true })
  await expect(readout(page)).toHaveAttribute('data-tick', String(last))
  await sim(page, 'Back to tick 0').click()
  await expect(readout(page)).toHaveAttribute('data-tick', '0')
  expect((await words(page)).line).toBe(`Tick 0 of ${last} · 0 of ${plan.itemPickTick.length} items picked`)
  // The planner line is the plan's own flag, and names what the playback does not have.
  const w = await words(page)
  expect(w.plan).toContain(plan.fullyDeconflicted ? 'Planner check, whole plan: no two robots share a cell or swap cells at any step.' : 'Planner check, whole plan: not confirmed free of shared or swapped cells.')
  expect(w.plan).toContain('The playback holds no per-tick collision count and no reward')
})

test('M3: the readout can be selected and copied, reads the same twice at rest and is announced only at rest', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.clock.install()
  await open2D(page)
  expect(await readout(page).evaluate((el) => [el, ...el.querySelectorAll('*')].map((n) => getComputedStyle(n).userSelect).filter((v) => v === 'none'))).toEqual([])
  expect(await readout(page).evaluate((el) => getComputedStyle(el).fontVariantNumeric)).toContain('tabular-nums')
  const first = await readout(page).innerText()
  await page.clock.runFor(5_000)
  expect(await readout(page).innerText()).toBe(first)
  // Selecting the readout's contents yields its words, tick line first.
  const selected = await readout(page).evaluate((el) => { const s = getSelection()!; s.selectAllChildren(el); return s.toString() })
  // (On a phone the two halves of the tick line stack, and the copy has a line break for the dot.)
  for (const half of (await words(page)).line.split(' · ')) expect(selected).toContain(half)
  expect(selected).toContain('AM1')
  // One status line; quiet while the playback runs.
  const line = readout(page).locator('.tick-readout__tick')
  await expect(line).toHaveAttribute('role', 'status')
  await expect(line).toHaveAttribute('aria-live', 'polite')
  await sim(page, 'Play').click()
  await expect(sim(page, 'Pause playback')).toBeVisible()
  await expect(line).toHaveAttribute('aria-live', 'off')
  await sim(page, 'Pause playback').click()
  await expect(line).toHaveAttribute('aria-live', 'polite')
})

/** Opens /proving-ground's 3D view with time held still and draws its first frame (the pattern
 *  of r6-p4-pg-3d.spec.ts). `press` is how the 3D button is pressed: a mouse click unless a test
 *  is of a touch screen, where a mouse pointer left on the page would take :hover back from a
 *  tapped button at the next layout. */
async function open3D(page: Page, edit?: () => Promise<void>, press = (button: Locator) => button.click()): Promise<Locator> {
  await page.clock.install()
  await page.clock.pauseAt(Date.now() + 1000)
  await page.goto('/proving-ground')
  await edit?.()
  const webgl = await page.evaluate(() => {
    try { const c = document.createElement('canvas'); return !!(c.getContext('webgl') || c.getContext('experimental-webgl')) } catch { return false }
  })
  test.skip(!webgl, 'This runner has no WebGL, so the proving ground cannot draw its 3D scene here.')
  await noAnchoring(page)
  await press(page.getByRole('button', { name: '3D', exact: true }))
  await expect(pg3d(page, 'Play')).toBeVisible()
  return draw(page)
}

/** Brings the canvas into view and lets the paused scene draw a frame. */
async function draw(page: Page): Promise<Locator> {
  const canvas = page.locator('.pg3d-canvas canvas')
  await canvas.scrollIntoViewIfNeeded()
  await page.clock.runFor(200)
  return canvas
}

/** What the 3D scene drew on its last frame, read from its own objects: the tick, the cell each
 *  robot's group stands on (fleet:x,y), whether each cargo mesh is shown, and how many item
 *  boxes are still on the floor. */
async function drawn3D(page: Page) {
  const mount = page.locator('.pg3d-canvas')
  await expect(mount).toHaveAttribute('data-robot-cells', /\d/)
  return mount.evaluate((el) => {
    const d = (el as HTMLElement).dataset
    return { tick: Number(d.tick), cells: (d.robotCells ?? '').split(' '), carrying: (d.carrying ?? '').split('').map((c) => c === '1'), headings: (d.headings ?? '').split(' ').map(Number), itemsOnFloor: Number(d.itemsOnFloor), frames: Number(d.frames) }
  })
}

type Cell = { x: number; y: number }
/** The way a resting robot faces at tick `t`: along the last move its timeline made (the
 *  scene's own angle, atan2 of the column step over the row step), or 0 before its first move. */
function facing(timeline: Cell[], t: number): number {
  let k = Math.min(t, timeline.length - 1)
  while (k > 0 && timeline[k].x === timeline[k - 1].x && timeline[k].y === timeline[k - 1].y) k -= 1
  return k > 0 ? Math.atan2(timeline[k].x - timeline[k - 1].x, timeline[k].y - timeline[k - 1].y) : 0
}
function expectFacing(got: number[], want: number[], what: string) {
  expect(got, what).toHaveLength(want.length)
  got.forEach((h, i) => expect(Math.abs(h - want[i]), `${what}: robot ${i} faces ${h}, its last move was towards ${want[i].toFixed(3)}`).toBeLessThanOrEqual(0.001))
}

/** The readout's rows in the scene's own terms (fleet:x,y and a carrying flag), from the cell
 *  names a visitor reads. */
function rowsAsDrawn(rows: string[][]) {
  return {
    cells: rows.map(([fleet, , cell]) => `${fleet.slice(1)}:${cell.charCodeAt(0) - 65},${Number(cell.slice(1)) - 1}`),
    carrying: rows.map(([, , , load]) => load === 'carrying'),
  }
}

/** Waits for the readout to show the tick the scene last drew, then holds one to the other. */
/** `itemBoxes` is how many item boxes the scene draws when that is not the plan's item count
 *  (with no robot placed the scene draws every fleet's item and plans the floor's one). */
async function expectReadoutIsPicture(page: Page, what: string, itemBoxes?: number) {
  await expect.poll(async () => (await words(page)).tick, { message: `${what}: the readout shows the drawn tick` }).toBe((await drawn3D(page)).tick)
  const [w, d] = [await words(page), await drawn3D(page)]
  for (const cell of d.cells) expect(cell, `${what}: a resting robot stands on a whole cell`).toMatch(/^\d+:\d+,\d+$/)
  // Each row is four words and nothing else; the load is one of two.
  for (const row of w.rows) { expect(row, what).toHaveLength(4); expect(['carrying', 'empty'], what).toContain(row[3]) }
  expect(rowsAsDrawn(w.rows), what).toEqual({ cells: d.cells, carrying: d.carrying })
  const said = /^Tick (\d+) of (\d+) · (\d+) of (\d+) items? picked$/.exec(w.line)!
  expect(said, `${what}: "${w.line}"`).not.toBeNull()
  expect(Number(said[1]), what).toBe(d.tick)
  expect((itemBoxes ?? Number(said[4])) - Number(said[3]), `${what}: items still drawn on the floor`).toBe(d.itemsOnFloor)
  return { w, d }
}

test('M3: in 3D the readout is the picture after a Step, after a Pause mid-move and after Back to tick 0, and matches the plan', async ({ page }) => {
  const { plan, last } = await starterPlan()
  await open3D(page)
  const opened = await expectReadoutIsPicture(page, 'on load')
  expect(opened.d.tick).toBe(0)
  await expect(pg3d(page, 'Back to tick 0')).toHaveAttribute('aria-disabled', 'true')
  const letter = (x: number) => String.fromCharCode(65 + x)
  const planRows = (t: number) => plan.robots.map((r) => [`F${r.fleet + 1}`, `${letter(r.timeline[t].x)}${r.timeline[t].y + 1}`, r.carryingAt[t] ? 'carrying' : 'empty'])

  // Step by step through a third of the plan: each Step draws, and lands on the plan's next tick.
  const steps = Math.min(last, 12)
  for (let t = 1; t <= steps; t++) {
    const before = (await drawn3D(page)).frames
    await pg3d(page, 'Step').click()
    await page.clock.runFor(200)
    await expect(page.locator('.pg3d-canvas')).toHaveAttribute('data-tick', String(t))
    const { w, d } = await expectReadoutIsPicture(page, `after Step ${t}`)
    expect(d.frames, `Step ${t} drew a frame`).toBeGreaterThan(before)
    expect(w.rows.map(([fleet, , cell, load]) => [fleet, cell, load]), `tick ${t}: the readout against the plan`).toEqual(planRows(t))
    // A stepped robot faces the way it last moved; one that has not moved keeps its load-time facing.
    expectFacing(d.headings, plan.robots.map((r) => facing(r.timeline, t)), `after Step ${t}`)
  }
  expect(plan.robots.filter((r) => facing(r.timeline, steps) !== 0).length, 'robots that turned in those Steps').toBeGreaterThan(1)

  // Play, then Pause part-way through a move: the robots rest on whole cells of the tick shown.
  await pg3d(page, 'Play').click()
  await expect(pg3d(page, 'Pause')).toBeVisible()
  let midMove = false
  for (let i = 0; i < 12 && !midMove; i++) {
    await page.clock.fastForward(50)
    midMove = (await drawn3D(page)).cells.some((cell) => /\.\d/.test(cell))
  }
  expect(midMove, 'while playing, a robot is drawn between two cells').toBe(true)
  await pg3d(page, 'Pause').click()
  await expect(pg3d(page, 'Play')).toBeVisible()
  await page.clock.runFor(200)
  const paused = await expectReadoutIsPicture(page, 'after Pause mid-move')
  expect(paused.w.rows.map(([fleet, , cell, load]) => [fleet, cell, load])).toEqual(planRows(paused.d.tick))
  expectFacing(paused.d.headings, plan.robots.map((r) => facing(r.timeline, paused.d.tick)), 'after Pause mid-move')

  // Back to tick 0: the first tick's words and cells again.
  await pg3d(page, 'Back to tick 0').click()
  await page.clock.runFor(200)
  const back = await expectReadoutIsPicture(page, 'after Back to tick 0')
  expect([back.d.tick, back.d.cells, back.d.carrying, back.d.headings, back.w.line, back.w.rows]).toEqual([0, opened.d.cells, opened.d.carrying, opened.d.headings, opened.w.line, opened.w.rows])
})

test('M3: a Step draws one frame and then the paused 3D view draws none for 60 s', async ({ page }) => {
  await open3D(page)
  const mount = page.locator('.pg3d-canvas')
  const frames = async () => Number(await mount.getAttribute('data-frames'))
  const slab = await mount.getAttribute('data-floor-slab-box')
  const before = await frames()
  await pg3d(page, 'Step').click()
  await page.clock.runFor(200)
  await expect(mount).toHaveAttribute('data-tick', '1')
  const stepped = await frames()
  expect(stepped - before, 'frames drawn by one Step').toBe(1)
  for (let i = 0; i < 12; i++) {
    await page.clock.runFor(5_000)
    expect(await frames(), `${(i + 1) * 5} s after the Step: frames drawn`).toBe(stepped)
  }
  // Stepping moves robots, never the camera.
  await expect(mount).toHaveAttribute('data-floor-slab-box', slab ?? '')
})

// Under reduced motion the page opens in 2D on the last tick. An untouched view's default is not
// carried, so 3D then opens on tick 0 as before M3 (owner item 9); once a view is used, it is.
test('M3: under reduced motion 2D opens on its last tick, an untouched view is not carried to 3D, a used one is', async ({ page }) => {
  const { last } = await starterPlan()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.clock.install()
  await page.clock.pauseAt(Date.now() + 1000)
  await page.goto('/proving-ground')
  await noAnchoring(page)
  await page.locator('.sim-grid').scrollIntoViewIfNeeded()
  await expect(readout(page)).toHaveAttribute('data-tick', String(last))
  await expect(sim(page, 'Step')).toHaveAttribute('aria-disabled', 'true')
  await expect(sim(page, 'Back to tick 0')).not.toHaveAttribute('aria-disabled', 'true')
  const webgl = await page.evaluate(() => {
    try { const c = document.createElement('canvas'); return !!(c.getContext('webgl') || c.getContext('experimental-webgl')) } catch { return false }
  })
  test.skip(!webgl, 'This runner has no WebGL, so the proving ground cannot draw its 3D scene here.')
  await page.getByRole('button', { name: '3D', exact: true }).click()
  await draw(page)
  await expect(readout(page)).toHaveAttribute('data-tick', '0')
  await pg3d(page, 'Step').click()
  await page.clock.runFor(200)
  await expect(readout(page)).toHaveAttribute('data-tick', '1')
  await page.getByRole('button', { name: '2D', exact: true }).click()
  await expect(page.locator('.sim-grid')).toBeVisible()
  await expect(readout(page)).toHaveAttribute('data-tick', '1')
})

test('M3: switching between 2D and 3D keeps the tick and the readout\'s words', async ({ page }) => {
  await open3D(page)
  for (let t = 1; t <= 3; t++) { await pg3d(page, 'Step').click(); await page.clock.runFor(200); await expect(readout(page)).toHaveAttribute('data-tick', String(t)) }
  const in3D = await words(page)
  await page.getByRole('button', { name: '2D', exact: true }).click()
  await expect(page.locator('.sim-grid')).toBeVisible()
  await expect(readout(page)).toHaveAttribute('data-tick', '3')
  expect(await words(page), '2D opens on the tick 3D showed').toEqual(in3D)
  expect((await drawn2D(page)).robots).toEqual(in3D.rows.map(([, , cell, load]) => `${cell} ${load}`).sort())
  // One more tick in 2D, then back: 3D draws that tick.
  await sim(page, 'Step').click()
  await expect(readout(page)).toHaveAttribute('data-tick', '4')
  const in2D = await words(page)
  await page.getByRole('button', { name: '3D', exact: true }).click()
  await draw(page)
  await expect(page.locator('.pg3d-canvas')).toHaveAttribute('data-tick', '4')
  const { w } = await expectReadoutIsPicture(page, 'back in 3D')
  expect(w).toEqual(in2D)
  // An untouched view is not carried: reloading opens each view on its own first frame.
})

test('M3: Reset view returns the default framing after a drag, and a later resize re-frames', async ({ page }) => {
  const canvas = await open3D(page)
  const mount = page.locator('.pg3d-canvas')
  const first = { slab: await mount.getAttribute('data-floor-slab-box'), scene: await mount.getAttribute('data-scene-box'), corners: await mount.getAttribute('data-floor-corners') }
  const reset = pg3d(page, 'Reset view')
  const size = (await reset.boundingBox())!
  expect(size.width, 'Reset view width').toBeGreaterThanOrEqual(44)
  expect(size.height, 'Reset view height').toBeGreaterThanOrEqual(44)
  // A 150 px drag turns the view; the slab's box leaves where the first frame put it.
  const { x, y, width, height } = (await canvas.boundingBox())!
  await page.mouse.move(x + width / 2, y + height / 2)
  await page.mouse.down()
  await page.mouse.move(x + width / 2 - 150, y + height / 2, { steps: 6 })
  await page.mouse.up()
  await page.clock.runFor(200)
  await expect(mount).not.toHaveAttribute('data-floor-slab-box', first.slab ?? '')
  const turned = await mount.getAttribute('data-floor-slab-box')
  // Reset view: the same three published boxes as the first frame, character for character.
  await reset.click()
  await page.clock.runFor(200)
  await expect(mount).toHaveAttribute('data-floor-slab-box', first.slab ?? '')
  await expect(mount).toHaveAttribute('data-scene-box', first.scene ?? '')
  await expect(mount).toHaveAttribute('data-floor-corners', first.corners ?? '')
  const [x0, y0, x1, y1] = (first.scene ?? '').split(' ').map(Number)
  for (const edge of [x0, y0]) expect(edge, 'the scene starts inside the canvas').toBeGreaterThanOrEqual(0.0245)
  for (const edge of [x1, y1]) expect(edge, 'the scene ends inside the canvas').toBeLessThanOrEqual(0.9755)
  expect(turned).not.toBe(first.slab)
  // After a reset the view is the default one again, so a canvas of a new shape re-frames it
  // (after a drag alone it would keep the visitor's view).
  const viewport = page.viewportSize()!
  const widthNow = async () => (await canvas.boundingBox())!.width
  const wide = await widthNow()
  await page.setViewportSize({ width: viewport.width > 640 ? 768 : 720, height: viewport.height })
  await expect.poll(widthNow).not.toBe(wide)
  await page.clock.runFor(200)
  await expect(mount).not.toHaveAttribute('data-floor-corners', first.corners ?? '')
  const s = ((await mount.getAttribute('data-scene-box')) ?? '').split(' ').map(Number)
  expect(Math.abs((s[0] + s[2]) / 2 - 0.5), 're-framed: the scene is centred across').toBeLessThanOrEqual(0.01)
  expect(Math.min(s[0], s[1], 1 - s[2], 1 - s[3]), 're-framed: the scene is inside the margin').toBeGreaterThanOrEqual(0.0245)
  await page.setViewportSize(viewport)
  await expect.poll(widthNow).toBe(wide)
  await page.clock.runFor(200)
  await expect(mount).toHaveAttribute('data-floor-slab-box', first.slab ?? '')
})

// The starter floor's humanoid (fleet 2, robot index 2) retyped to an arm. The plan is the same
// plan; 3D draws the arm bolted to its start cell, and says so under the table.
const ARM = 2

test('M3: an arm in 3D reads its start cell with a note under the table, across its pick; 2D reads the plan\'s cell', async ({ page }) => {
  const { plan } = await starterPlan()
  const arm = plan.robots[ARM], carryFrom = arm.carryingAt.indexOf(true)
  expect(carryFrom, 'the tick the arm starts carrying').toBeGreaterThan(0)
  const letter = (x: number) => String.fromCharCode(65 + x)
  const home = `${letter(arm.start.x)}${arm.start.y + 1}`
  await open3D(page, () => makeArm(page, arm.start))
  const opened = await expectReadoutIsPicture(page, 'on load, with an arm')
  expect(opened.w.rows[ARM]).toEqual(['F2', 'AR1', home, 'empty'])
  expect(opened.w.notes).toEqual(['F2 AR1 · fixed arm, drawn at its start cell'])
  // Step past the tick it picks on: its row keeps the start cell and flips to carrying with the picture.
  for (let t = 1; t <= carryFrom + 1; t++) {
    await pg3d(page, 'Step').click()
    await page.clock.runFor(200)
    await expect(page.locator('.pg3d-canvas')).toHaveAttribute('data-tick', String(t))
    const { w } = await expectReadoutIsPicture(page, `arm floor, after Step ${t}`)
    expect(w.rows[ARM], `tick ${t}: the arm's row`).toEqual(['F2', 'AR1', home, arm.carryingAt[t] ? 'carrying' : 'empty'])
    expect(w.notes, `tick ${t}`).toEqual(opened.w.notes)
    // The other three rows are the plan's.
    expect(w.rows.filter((_, i) => i !== ARM).map(([, , cell, load]) => [cell, load])).toEqual(plan.robots.filter((_, i) => i !== ARM).map((r) => [`${letter(r.timeline[t].x)}${r.timeline[t].y + 1}`, r.carryingAt[t] ? 'carrying' : 'empty']))
  }
  // 2D draws the same robot moving, so its row is the plan's cell and there is no note.
  await page.getByRole('button', { name: '2D', exact: true }).click()
  await expect(page.locator('.sim-grid')).toBeVisible()
  const t = carryFrom + 1
  await expect(readout(page)).toHaveAttribute('data-tick', String(t))
  const w = await words(page)
  expect(w.rows[ARM]).toEqual(['F2', 'AR1', `${letter(arm.timeline[t].x)}${arm.timeline[t].y + 1}`, 'carrying'])
  expect(w.rows[ARM][2], 'in 2D the arm has left its start cell').not.toBe(home)
  expect(w.notes).toEqual([])
  expect((await drawn2D(page)).robots).toEqual(w.rows.map(([, , cell, load]) => `${cell} ${load}`).sort())
})

// A paused robot's facing is the tick's alone: paused during its first move it faces as on
// load, and a paused arm stops its sweep at rest (0), however long it played.
test('M3: in 3D a view paused during the first move, and a paused arm, face as the tick alone says', async ({ page }) => {
  const { plan } = await starterPlan()
  await open3D(page, () => makeArm(page, plan.robots[ARM].start))
  const opened = await drawn3D(page)
  await pg3d(page, 'Play').click()
  await expect(pg3d(page, 'Pause')).toBeVisible()
  let midMove = false
  for (let i = 0; i < 12 && !midMove; i++) {
    await page.clock.fastForward(50)
    const now = await drawn3D(page)
    midMove = now.tick === 0 && now.cells.some((cell) => /\.\d/.test(cell))
  }
  expect(midMove, 'while playing tick 0, a robot is drawn between two cells').toBe(true)
  // Turning while it played, so a kept heading would show.
  await page.clock.fastForward(100)
  await pg3d(page, 'Pause').click()
  await expect(pg3d(page, 'Play')).toBeVisible()
  await page.clock.runFor(200)
  const paused = await drawn3D(page)
  expect(paused.tick, 'paused inside the first tick').toBe(0)
  expectFacing(paused.headings, opened.headings, 'paused during the first move')
  expect(paused.headings[ARM], 'the paused arm').toBe(0)
})

/** The plan the 3D view makes for a floor with no robot placed: one robot at the floor's start
 *  cell, for the floor's one item and drop. */
async function loneRobotPlan() {
  const { map, items } = await starterPlan()
  const { planMultiAgent } = await import('../../src/multiAgent')
  const plan = planMultiAgent({ width: map.width, height: map.height, blocked: map.obstacles, unsafe: [...map.hazards, ...map.humanOnly], robots: [map.start], items: [map.item], drops: [map.drop], robotFleet: [0], itemFleet: [0], dropFleet: [0] })
  return { plan, floorItems: items.length }
}

test('M3: with no robot placed, 2D says so; 3D names the robot it draws with a dash and a note, and its readout is the picture', async ({ page }) => {
  const starter = await starterPlan()
  const { plan, floorItems } = await loneRobotPlan()
  const lone = plan.robots[0], carryFrom = lone.carryingAt.indexOf(true)
  expect(carryFrom, 'the tick the drawn robot starts carrying').toBeGreaterThan(0)
  const letter = (x: number) => String.fromCharCode(65 + x)
  await open3D(page, () => eraseRobots(page, starter.plan.robots.map((r) => r.start)))
  const opened = await expectReadoutIsPicture(page, 'on load, with no robot placed', floorItems)
  // No editor code: the editor numbers robots from 1 and placed none.
  expect(opened.w.rows).toEqual([['F1', '—', `${letter(lone.start.x)}${lone.start.y + 1}`, 'empty']])
  expect(opened.w.notes).toEqual(['F1 · no robot placed: 3D draws one at the start cell and plans one item for it'])
  expect(opened.w.line).toBe(`Tick 0 of ${plan.ticks - 1} · 0 of 1 item picked`)
  for (let t = 1; t <= carryFrom + 1; t++) {
    await pg3d(page, 'Step').click()
    await page.clock.runFor(200)
    await expect(page.locator('.pg3d-canvas')).toHaveAttribute('data-tick', String(t))
    const { w } = await expectReadoutIsPicture(page, `no robot placed, after Step ${t}`, floorItems)
    expect(w.rows, `tick ${t}`).toEqual([['F1', '—', `${letter(lone.timeline[t].x)}${lone.timeline[t].y + 1}`, lone.carryingAt[t] ? 'carrying' : 'empty']])
    expect(w.notes, `tick ${t}`).toEqual(opened.w.notes)
  }
  // 2D draws no robot and plans none: one row saying so, one tick, and the floor's own item count.
  await page.getByRole('button', { name: '2D', exact: true }).click()
  await expect(page.locator('.sim-grid')).toBeVisible()
  const w = await words(page)
  expect(w.rows).toEqual([['No robot is placed on this floor.']])
  expect(w.notes).toEqual([])
  expect(w.line).toBe(`Tick 0 of 0 · 0 of ${floorItems} items picked`)
  expect((await drawn2D(page)).robots).toEqual([])
})

test('M3: with the 3D canvas scrolled out of view, Step and Back to tick 0 still move the readout one tick a press', async ({ page }) => {
  const canvas = await open3D(page)
  const mount = page.locator('.pg3d-canvas')
  await expect(readout(page)).toHaveAttribute('data-tick', '0')
  // Out of view. The view learns it from the browser's own frames, which the held clock does
  // not drive, so wait a moment of real time (as r6-p4-pg-3d.spec.ts does).
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  await expect(canvas).not.toBeInViewport()
  await page.waitForTimeout(150)
  // Pressed as a keyboard does it, on the focused button, with no scroll back to the canvas.
  const press = async (name: string) => { await pg3d(page, name).evaluate((b) => (b as HTMLButtonElement).click()); await page.clock.runFor(200) }
  for (let t = 1; t <= 3; t++) {
    await press('Step')
    await expect(readout(page), `Step ${t} with the canvas out of view`).toHaveAttribute('data-tick', String(t))
    expect((await words(page)).line).toMatch(new RegExp(`^Tick ${t} of `))
  }
  await expect(canvas).not.toBeInViewport()
  await expect(pg3d(page, 'Play'), 'the playback is still paused').toBeVisible()
  // The picture was drawn for the tick the readout names, so nothing jumps when it returns.
  await expect(mount).toHaveAttribute('data-tick', '3')
  await press('Back to tick 0')
  await expect(readout(page)).toHaveAttribute('data-tick', '0')
  await expect(pg3d(page, 'Back to tick 0')).toHaveAttribute('aria-disabled', 'true')
  await press('Step')
  await expect(readout(page)).toHaveAttribute('data-tick', '1')
  await draw(page)
  await expect(mount).toHaveAttribute('data-tick', '1')
  await expectReadoutIsPicture(page, 'back in view')
})

// Everything in the stage that could move: each control, the readout and its lines, the two
// parts of the tick line and the dot between them (a paragraph's own box is the full width
// whatever its words do), the progress row with its track and label, the legend, the note
// under the stage and the page's length.
const layout = (page: Page) => page.evaluate(() => {
  const box = (el: Element) => { const r = el.getBoundingClientRect(); return [r.left, r.top + window.scrollY, r.width, r.height].map((v) => Math.round(v * 100) / 100).join(' ') }
  const parts = [...document.querySelectorAll('#pg-playback :is(.sim-controls, .pg3d-controls) button, #pg-playback :is(.sim-controls, .pg3d-controls, .sim-scroll, .pg3d-canvas, .pg3d-progress, .pg3d-prog-track, .pg3d-prog-txt, .tick-readout, .tick-readout__tick, .tick-readout__tick > span, .tick-readout tr, .tick-readout__note, .tick-readout__plan, .sim-legend, .pg3d-legend, .pg-note), #pg-playback, .pg-inspect')].filter((el) => el.getClientRects().length > 0) // the dot is not drawn where the line's parts stack
  return { boxes: parts.map((el) => `${String(el.className).split(' ')[0] || el.tagName} ${box(el)}`), page: document.documentElement.scrollHeight, sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth }
})

for (const [width, height] of WIDTHS) test(`M3: at ${width} px no control, readout line or anything below moves through every 2D tick and each 3D press, and the new buttons are 44 x 44`, async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-chromium', 'the viewport is set explicitly')
  // Slow: a layout read after every 2D tick and each 3D press, 17 to 66 s on a CI runner (13 to 37 s here), longest at 768 px and wider.
  test.setTimeout(120_000)
  const { last } = await starterPlan()
  await page.setViewportSize({ width, height })
  const big = async (root: string, names: string[]) => {
    for (const name of names) {
      const b = (await page.locator(root).getByRole('button', { name, exact: true }).boundingBox())!
      expect(b.width, `${name} width at ${width} px`).toBeGreaterThanOrEqual(44)
      expect(b.height, `${name} height at ${width} px`).toBeGreaterThanOrEqual(44)
    }
  }
  /** Off the controls first: a hovered or pressed button lifts 1 px, which is not a shift. */
  const same = async (opened: Awaited<ReturnType<typeof layout>>, what: string) => {
    await page.mouse.move(1, 1)
    await expect.poll(() => layout(page), { message: `${width} px, ${what}`, timeout: 2_000 }).toEqual(opened)
  }

  // 3D: Play, Pause, Step, Back to tick 0, the three speeds, Replay and Reset view.
  await open3D(page)
  await page.evaluate(() => document.fonts.ready)
  await page.waitForLoadState('networkidle') // measure only once late-loading content is in
  await big('.pg3d-controls', ['Play', 'Step', 'Back to tick 0', 'Change playback speed', 'Reset view'])
  const opened3D = await layout(page)
  expect(opened3D.sideways, 'sideways scroll in 3D').toBeLessThanOrEqual(0)
  // No word of the readout is cut off: every cell and line is as wide as its text.
  const clipped = () => readout(page).evaluate((el) => [...el.querySelectorAll<HTMLElement>('th, td, p')].filter((n) => n.scrollWidth > n.clientWidth + 1).map((n) => `${n.tagName} "${n.textContent}" ${n.scrollWidth}>${n.clientWidth}`))
  expect(await clipped(), `clipped readout text in 3D at ${width} px`).toEqual([])
  await pg3d(page, 'Play').click(); await expect(pg3d(page, 'Pause')).toBeVisible()
  await page.clock.fastForward(300); await same(opened3D, '3D playing (the button reads Pause)')
  await pg3d(page, 'Pause').click(); await expect(pg3d(page, 'Play')).toBeVisible()
  await page.clock.runFor(200); await same(opened3D, '3D paused')
  for (let i = 0; i < 3; i++) { await pg3d(page, 'Change playback speed').click(); await same(opened3D, `3D speed press ${i + 1}`) }
  for (let t = 1; t <= 11; t++) { await pg3d(page, 'Step').click(); await page.clock.runFor(200); await same(opened3D, `3D Step ${t} (tick ${t}: two-digit ticks from 10)`) }
  await pg3d(page, 'Reset view').click(); await page.clock.runFor(200); await same(opened3D, '3D Reset view')
  await pg3d(page, 'Back to tick 0').click(); await page.clock.runFor(200); await same(opened3D, '3D Back to tick 0')
  // To the end, where the main button reads Replay and the progress line reads "all delivered".
  await pg3d(page, 'Change playback speed').click(); await pg3d(page, 'Change playback speed').click() // 2x
  await pg3d(page, 'Play').click()
  for (let i = 0; i < 3000 && !(await pg3d(page, 'Replay').isVisible()); i++) await page.clock.fastForward(50)
  await expect(pg3d(page, 'Replay')).toBeVisible()
  await page.clock.runFor(200); await same(opened3D, '3D finished (the button reads Replay)')
  await expect(readout(page)).toHaveAttribute('data-tick', String(last))

  // 2D: every tick by Step, then Play and Pause playback.
  await page.getByRole('button', { name: '2D', exact: true }).click()
  await expect(page.locator('.sim-grid')).toBeVisible()
  await sim(page, 'Back to tick 0').click()
  await expect(readout(page)).toHaveAttribute('data-tick', '0')
  await big('.sim-controls', ['Play', 'Step', 'Back to tick 0'])
  const opened2D = await layout(page)
  expect(opened2D.sideways, 'sideways scroll in 2D').toBeLessThanOrEqual(0)
  expect(await clipped(), `clipped readout text in 2D at ${width} px`).toEqual([])
  for (let t = 1; t <= last; t++) {
    await sim(page, 'Step').click()
    await expect(readout(page)).toHaveAttribute('data-tick', String(t))
    await same(opened2D, `2D tick ${t}`)
  }
  await sim(page, 'Back to tick 0').click(); await expect(readout(page)).toHaveAttribute('data-tick', '0'); await same(opened2D, '2D Back to tick 0')
  await sim(page, 'Play').click(); await expect(sim(page, 'Pause playback')).toBeVisible(); await same(opened2D, '2D playing (the button reads Pause playback)')
  await sim(page, 'Pause playback').click(); await expect(sim(page, 'Play')).toBeVisible(); await same(opened2D, '2D paused')
})

for (const [width, height] of WIDTHS) test(`M3: at ${width} px nothing moves in 3D as an arm picks, or as the robot drawn on a floor with none placed picks`, async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-chromium', 'the viewport is set explicitly')
  const starter = await starterPlan()
  const arm = starter.plan.robots[ARM]
  await page.setViewportSize({ width, height })
  const clipped = () => readout(page).evaluate((el) => [...el.querySelectorAll<HTMLElement>('th, td, p')].filter((n) => n.scrollWidth > n.clientWidth + 1).map((n) => `${n.tagName} "${n.textContent}" ${n.scrollWidth}>${n.clientWidth}`))
  /** Steps 3D from tick 0 past `carryFrom`, holding the layout it opened with. */
  const stepsHold = async (what: string, carryFrom: number, row: number) => {
    await draw(page)
    await expect(readout(page)).toHaveAttribute('data-tick', '0')
    await page.mouse.move(1, 1)
    const opened = await layout(page)
    expect(opened.sideways, `${what}: sideways scroll`).toBeLessThanOrEqual(0)
    expect(await clipped(), `${what}: clipped readout text at ${width} px`).toEqual([])
    const loads: string[] = []
    for (let t = 1; t <= carryFrom + 1; t++) {
      await pg3d(page, 'Step').click()
      await page.clock.runFor(200)
      await expect(readout(page)).toHaveAttribute('data-tick', String(t))
      await page.mouse.move(1, 1)
      await expect.poll(() => layout(page), { message: `${width} px, ${what}, tick ${t}`, timeout: 2_000 }).toEqual(opened)
      loads.push((await words(page)).rows[row][3])
    }
    expect([loads[0], loads[loads.length - 1]], `${what}: the load word changed during the run`).toEqual(['empty', 'carrying'])
  }

  await open3D(page, () => makeArm(page, arm.start))
  await page.evaluate(() => document.fonts.ready)
  await page.waitForLoadState('networkidle')
  expect((await words(page)).notes).toHaveLength(1)
  await stepsHold('an arm', arm.carryingAt.indexOf(true), ARM)

  // The same page with every robot erased: 3D draws one at the start cell.
  await eraseRobots(page, starter.plan.robots.map((r) => r.start))
  const { plan } = await loneRobotPlan()
  await draw(page)
  await expect.poll(async () => (await words(page)).rows.length).toBe(1)
  await stepsHold('no robot placed', plan.robots[0].carryingAt.indexOf(true), 0)
})

// The 3D progress label changes its words as a run goes: "2 of 3 items delivered", then "✓ all 3
// items delivered", or, on a floor with an item no route reaches, a line about twice as long.
// The label keeps the box of its widest wordings from the first frame, so the track beside it
// keeps one length. Held here on the floor that changes the words most: one item walled in.
for (const [width, height] of WIDTHS) test(`M3: at ${width} px the 3D progress track and label keep their boxes when the label gains "not reached in this plan"`, async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-chromium', 'the viewport is set explicitly')
  // Slow: the 3D run is played to its end in 50 ms clock steps, 13 to 48 s on a CI runner (20 to 40 s here), longest at 768 px and wider.
  test.setTimeout(120_000)
  const { items } = await starterPlan()
  await page.setViewportSize({ width, height })
  await open3D(page, async () => {
    await tool(page, 'Wall').click()
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const beside = { x: items[0].x + dx, y: items[0].y + dy }
      await editorCell(page, beside).click()
      await expect(editorCell(page, beside)).toHaveClass(/cell-wall/)
    }
  })
  await page.evaluate(() => document.fonts.ready)
  await page.waitForLoadState('networkidle')
  const label = page.locator('.pg3d-prog-txt')
  await expect(label).toHaveText(`0 of ${items.length} items delivered`)
  const opened = await layout(page)
  expect(opened.sideways, 'sideways scroll').toBeLessThanOrEqual(0)
  // The label is inside its row and the track has a length, whatever the words will be.
  const fits = await page.locator('.pg3d-progress').evaluate((row) => {
    const r = row.getBoundingClientRect(), l = row.querySelector('.pg3d-prog-txt')!.getBoundingClientRect(), t = row.querySelector('.pg3d-prog-track')!.getBoundingClientRect()
    return { labelInRow: l.left >= r.left && l.right <= r.right + 0.5, track: t.width }
  })
  expect(fits.labelInRow, 'the label is inside the progress row').toBe(true)
  expect(fits.track, 'track length').toBeGreaterThanOrEqual(48)
  await pg3d(page, 'Change playback speed').click(); await pg3d(page, 'Change playback speed').click() // 2x
  await pg3d(page, 'Play').click()
  for (let i = 0; i < 3000 && !(await pg3d(page, 'Replay').isVisible()); i++) await page.clock.fastForward(50)
  await expect(pg3d(page, 'Replay')).toBeVisible()
  await page.clock.runFor(200)
  await expect(label).toHaveText(`${items.length - 1} of ${items.length} items delivered · 1 not reached in this plan`)
  await page.mouse.move(1, 1)
  await expect.poll(() => layout(page), { message: `${width} px, the run finished with an item not reached`, timeout: 2_000 }).toEqual(opened)
})

// The editor's readout, under the grid and above the playback, says what the cell a visitor is on
// holds and what a tap would do there, and another sentence at rest. On a phone those sentences
// run from two lines to six (measured; the tests below hold only that they differ), so the
// readout keeps the height of the tallest one the floor as it stands can give with the tool in
// hand. Before it did, a press on a control below the grid moved that control between press and
// release (focus leaves the cell, the readout changes sentence and height) and the click was lost.
const PHONES = WIDTHS.filter(([width]) => width <= 430)
for (const [width, height] of PHONES) test(`M3: at ${width} px the editor readout keeps its height on every cell with every tool and robot type, and a press below it lands`, async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-chromium', 'the viewport is set explicitly')
  // Slow: every cell is visited with every tool and robot type, 1.5 to 2.4 min on a CI runner (about 1.5 min here) at each phone width.
  test.setTimeout(240_000)
  await page.setViewportSize({ width, height })
  await open2D(page)
  // This test goes between the grid and the playback, thousands of pixels apart, once per tool.
  // The page scrolls smoothly, and a smooth scroll is still running when Playwright places the
  // pointer, so the page went on scrolling under it (seen: 667 px after hover() returned). The
  // scroll is made instant here; no height or place this test holds depends on how it scrolls.
  await page.addStyleTag({ content: 'html { scroll-behavior: auto !important }' })
  if ((await words(page)).tick !== 0) await sim(page, 'Back to tick 0').click()
  await expect(readout(page)).toHaveAttribute('data-tick', '0')
  await page.evaluate(() => document.fonts.ready)
  await page.waitForLoadState('networkidle')
  const sentence = page.locator('.grid-readout')
  const floor = await page.locator('.site-cell').evaluateAll((cells) => ({
    w: Math.max(...cells.map((c) => Number((c as HTMLElement).dataset.x))) + 1,
    h: Math.max(...cells.map((c) => Number((c as HTMLElement).dataset.y))) + 1,
  }))
  /** How many lines the readout's sentence takes, the height of its row, and where everything
   *  under it stands on the page. */
  const place = () => page.evaluate(() => {
    const row = document.querySelector('.grid-readout-row')!
    const text = document.createTreeWalker(row.querySelector('.grid-readout')!, NodeFilter.SHOW_TEXT).nextNode()!
    const range = document.createRange()
    range.selectNodeContents(text)
    const top = (selector: string) => Math.round((document.querySelector(selector)!.getBoundingClientRect().top + window.scrollY) * 100) / 100
    return {
      lines: new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size,
      held: { row: row.getBoundingClientRect().height, types: top('.pg-types-panel'), stage: top('#pg-playback'), length: document.documentElement.scrollHeight },
    }
  })
  /** Every cell by keyboard, then a press on the 2D Step button from a cell whose sentence takes
   *  more or fewer lines than the one at rest (when the floor has one). */
  let tick = 0
  const spans: string[] = []
  const holds = async (state: string) => {
    await page.mouse.move(1, 1)
    await expect(sentence).toHaveText(/^Active: /)
    const rest = await place()
    let low = rest.lines, high = rest.lines, other: { x: number; y: number } | null = null
    await editorCell(page, { x: 0, y: 0 }).focus()
    for (let y = 0; y < floor.h; y++) for (let x = 0; x < floor.w; x++) {
      const cell = `${String.fromCharCode(65 + x)}${y + 1}`
      await expect(sentence).toHaveText(new RegExp(`^${cell}: `))
      const now = await place()
      expect(now.held, `${state}, on ${cell}: the readout row, or something under it, moved`).toEqual(rest.held)
      low = Math.min(low, now.lines); high = Math.max(high, now.lines)
      if (now.lines !== rest.lines) other ??= { x, y }
      if (x < floor.w - 1) await page.keyboard.press('ArrowRight')
      else if (y < floor.h - 1) { await page.keyboard.press('ArrowDown'); await page.keyboard.press('Home') }
    }
    spans.push(`${state}: ${low} to ${high} lines, ${rest.lines} at rest`)
    if (other) {
      await editorCell(page, other).focus()
      await expect(sentence).toHaveText(new RegExp(`^${String.fromCharCode(65 + other.x)}${other.y + 1}: `))
    }
    // The press, in two halves. What is held between them is where the row of controls is laid
    // out and how far the page is scrolled.
    const step = sim(page, 'Step')
    await step.hover()
    const controls = () => page.locator('.sim-controls').evaluate((el) => ({ top: el.getBoundingClientRect().top + window.scrollY, scrolled: window.scrollY }))
    const before = await controls()
    await page.mouse.down()
    await expect(sentence).toHaveText(/^Active: /)
    expect(await controls(), `${state}: Step moved under the pointer between press and release`).toEqual(before)
    await page.mouse.up()
    tick += 1
    await expect(readout(page), `${state}: the press on Step did not land`).toHaveAttribute('data-tick', String(tick))
    expect((await place()).held, `${state}: after the press`).toEqual(rest.held)
  }
  for (const name of await page.locator('.smp-tool').evaluateAll((tools) => tools.map((t) => (t.lastChild as Text).data.trim()))) {
    await tool(page, name).click()
    await expect(tool(page, name)).toHaveAttribute('aria-pressed', 'true')
    if (name !== 'Robot') { await holds(`${name} tool`); continue }
    const types = page.getByRole('group', { name: 'Robot type to place' }).getByRole('button')
    for (let i = 0; i < await types.count(); i++) {
      await types.nth(i).click()
      await expect(types.nth(i)).toHaveAttribute('aria-pressed', 'true')
      await holds(`Robot tool, ${await types.nth(i).getAttribute('title')}`)
    }
  }
  // The check is of something: the sentences are not all one length at this width.
  expect(spans.filter((s) => !/: (\d) to \1 lines, \1 at rest$/.test(s)).length, spans.join('\n')).toBeGreaterThan(0)
})

// Release 8 first cut. The readout's unseen sizers draw their sentence as generated content,
// `content: attr(data-size)`. WebKit updated that content when the attribute was rewritten in
// place but kept the old text's layout, so after a tool or robot-type change a five-line
// sentence was held at four lines' height (the test above, in WebKit at 360 and 375 px). A
// sizer whose sentence changes is now a new element. This holds that in any engine; the layout
// itself is held by the test above, which sees the fault only when it runs in WebKit.
test('M3: a readout sizer whose sentence changes with the tool or robot type is a new element, not a rewritten one', async ({ page }) => {
  await open2D(page)
  const mark = () => page.locator('.grid-readout-size').evaluateAll((spans) => spans.forEach((s) => {
    (s as HTMLElement & { was?: string }).was = (s as HTMLElement).dataset.size
  }))
  const rewritten = () => page.locator('.grid-readout-size').evaluateAll((spans) => {
    const now = spans as (HTMLElement & { was?: string })[]
    return { rewritten: now.filter((s) => s.was !== undefined && s.was !== s.dataset.size).map((s) => s.dataset.size), fresh: now.filter((s) => s.was === undefined).length }
  })
  await mark()
  await tool(page, 'Robot').click()
  await expect(tool(page, 'Robot')).toHaveAttribute('aria-pressed', 'true')
  const types = page.getByRole('group', { name: 'Robot type to place' }).getByRole('button')
  for (let i = 0; i < await types.count(); i++) {
    await types.nth(i).click()
    await expect(types.nth(i)).toHaveAttribute('aria-pressed', 'true')
    const seen = await rewritten()
    expect(seen.rewritten, `robot type ${i + 1}: a sizer kept its element and changed its sentence`).toEqual([])
    // The check is of something: the change gave some cells a new sentence.
    if (i === 0) expect(seen.fresh, 'the Robot tool changed no sentence').toBeGreaterThan(0)
    await mark()
  }
})

test('M3: the playback stage passes axe in 2D and in 3D, with the new controls and the readout', async ({ page }) => {
  const scan = async (what: string) => {
    const results = await axe(page).include('#pg-playback').withTags(['wcag2a', 'wcag2aa']).analyze()
    expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`), what).toEqual([])
  }
  await open2D(page)
  await scan('2D')
  await expect(readout(page).locator('table caption')).toHaveText('Each robot at this tick')
  expect(await readout(page).locator('thead th').allTextContents()).toEqual(['Fleet', 'Robot', 'Cell', 'Load'])
  // Every word in the readout is at least 12 px.
  expect(await readout(page).evaluate((el) => [...el.querySelectorAll('*')].filter((n) => n.textContent?.trim() && parseFloat(getComputedStyle(n).fontSize) < 12).map((n) => n.tagName))).toEqual([])
  const webgl = await page.evaluate(() => { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl') || c.getContext('experimental-webgl')) } catch { return false } })
  if (!webgl) return
  await page.getByRole('button', { name: '3D', exact: true }).click()
  await expect(pg3d(page, 'Reset view')).toBeVisible()
  await scan('3D')
})

// A touch screen keeps :hover on the last element tapped, so a hover look on a playback button
// would stay after a tap and read as a selected state until something else is tapped. These
// hold the look itself: every property the browser computes for the button, at rest and after.
/** Every computed property of the button, read once it is no longer pressed and its transitions
 *  have finished. A tapped button is :active for a moment (measured: about 150 ms in Chromium);
 *  the read waits it out so it compares rest with rest. The wait is on the test's side: some of
 *  these tests hold the page's own clock still. */
async function look(button: Locator) {
  await expect.poll(() => button.evaluate((el) => el.matches(':active') || el.getAnimations().length > 0), { message: 'the press and its transitions are over' }).toBe(false)
  return button.evaluate((el) => {
    const cs = getComputedStyle(el)
    return Object.fromEntries([...cs].map((property) => [property, cs.getPropertyValue(property)]))
  })
}
type Look = Awaited<ReturnType<typeof look>>
const changes = (from: Look, to: Look) => Object.keys(from).filter((property) => from[property] !== to[property]).map((property) => `${property}: ${from[property]} -> ${to[property]}`)

test('M3: on a touch screen a tapped playback button looks as it did before the tap, in 2D and in 3D', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile-chromium', 'a touch screen with no hover-capable pointer')
  /** A tap on words that do nothing, so that no button is the last element tapped. */
  const elsewhere = () => page.locator('#pg-playback .pg-h').tap()
  /** Taps the button, waits for what the tap does, and lists what differs from `rest`. A button
   *  a tap renames (Play) is found by its place, not its name. */
  const tapped = async (button: Locator, rest: Look, done: () => Promise<unknown>) => {
    await button.scrollIntoViewIfNeeded()
    await button.tap()
    await done()
    expect(await button.evaluate((el) => el.matches(':hover')), 'the tapped button is still the hovered one').toBe(true)
    return changes(rest, await look(button))
  }

  // 3D first (it opens on tick 0 in every project): Step, Reset view, the speed, Play and Pause
  // (the filled button), and Back to tick 0, which has nothing to do once it is tapped.
  await open3D(page, undefined, (button) => button.tap())
  expect(await page.evaluate(() => matchMedia('(hover: none)').matches), 'this project has no hover-capable pointer').toBe(true)
  await elsewhere()
  await expect(pg3d(page, 'Back to tick 0')).toHaveAttribute('aria-disabled', 'true')
  const rest3D = { play: await look(pg3d(page, 'Play')), step: await look(pg3d(page, 'Step')), back: await look(pg3d(page, 'Back to tick 0')), speed: await look(pg3d(page, 'Change playback speed')), view: await look(pg3d(page, 'Reset view')) }
  const drew = (tick: number) => async () => { await page.clock.runFor(200); await expect(readout(page)).toHaveAttribute('data-tick', String(tick)) }
  expect(await tapped(pg3d(page, 'Step'), rest3D.step, drew(1)), '3D Step').toEqual([])
  expect(await tapped(pg3d(page, 'Reset view'), rest3D.view, drew(1)), '3D Reset view').toEqual([])
  const speed = pg3d(page, 'Change playback speed')
  const was = await speed.textContent()
  expect(await tapped(speed, rest3D.speed, () => expect(speed).not.toHaveText(was!)), '3D speed').toEqual([])
  const main = page.locator('.pg3d-controls .pg3d-btn.primary')
  expect(await tapped(main, rest3D.play, () => expect(main).toHaveText('Pause')), '3D Play, now reading Pause').toEqual([])
  expect(await tapped(main, rest3D.play, () => expect(main).toHaveText('Play')), '3D Pause, now reading Play').toEqual([])
  expect(await tapped(pg3d(page, 'Back to tick 0'), rest3D.back, async () => { await page.clock.runFor(200); await expect(pg3d(page, 'Back to tick 0')).toHaveAttribute('aria-disabled', 'true') }), '3D Back to tick 0, now with nothing to do').toEqual([])

  // 2D: the same for Step, Play and Pause playback, and Back to tick 0.
  await page.getByRole('button', { name: '2D', exact: true }).tap()
  await expect(page.locator('.sim-grid')).toBeVisible()
  await expect(readout(page)).toHaveAttribute('data-tick', '0')
  await elsewhere()
  await expect(sim(page, 'Back to tick 0')).toHaveAttribute('aria-disabled', 'true')
  const rest2D = { play: await look(sim(page, 'Play')), step: await look(sim(page, 'Step')), back: await look(sim(page, 'Back to tick 0')) }
  expect(await tapped(sim(page, 'Step'), rest2D.step, () => expect(readout(page)).toHaveAttribute('data-tick', '1')), '2D Step').toEqual([])
  const play = page.locator('.sim-controls button').first()
  await expect(play).toHaveText('Play')
  expect(await tapped(play, rest2D.play, () => expect(play).toHaveText('Pause playback')), '2D Play, now reading Pause playback').toEqual([])
  expect(await tapped(play, rest2D.play, () => expect(play).toHaveText('Play')), '2D Pause playback, now reading Play').toEqual([])
  expect(await tapped(sim(page, 'Back to tick 0'), rest2D.back, () => expect(readout(page)).toHaveAttribute('data-tick', '0')), '2D Back to tick 0, now with nothing to do').toEqual([])
})

// Under a mouse the hover look stays, on a button that can act and on no other.
test('M3: under a mouse a playback button that can act shows its hover look, and one with nothing to do shows none', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-chromium', 'hover is a pointer state')
  const paint = (l: Look) => [l['background-color'], l['border-top-color']].join(' / ')
  await open3D(page)
  await page.mouse.move(1, 1)
  await expect(pg3d(page, 'Back to tick 0')).toHaveAttribute('aria-disabled', 'true')
  for (const name of ['Step', 'Play', 'Change playback speed', 'Reset view']) {
    const rest = await look(pg3d(page, name))
    await pg3d(page, name).hover()
    expect(paint(await look(pg3d(page, name))), `3D ${name} under the pointer`).not.toBe(paint(rest))
    await page.mouse.move(1, 1)
  }
  const idle = await look(pg3d(page, 'Back to tick 0'))
  await pg3d(page, 'Back to tick 0').hover()
  expect(await pg3d(page, 'Back to tick 0').evaluate((el) => el.matches(':hover'))).toBe(true)
  expect(changes(idle, await look(pg3d(page, 'Back to tick 0'))), '3D Back to tick 0 with nothing to do, under the pointer').toEqual([])

  await page.mouse.move(1, 1)
  await page.getByRole('button', { name: '2D', exact: true }).click()
  await expect(page.locator('.sim-grid')).toBeVisible()
  await page.mouse.move(1, 1)
  for (const name of ['Step', 'Play']) {
    const rest = await look(sim(page, name))
    await sim(page, name).hover()
    expect(paint(await look(sim(page, name))), `2D ${name} under the pointer`).not.toBe(paint(rest))
    await page.mouse.move(1, 1)
  }
})

// A press lasts a few frames; a look tied to it flashes in Firefox and WebKit. So a playback
// button draws no differently while it is held down. The press is held here, so the test does
// not race it.
test('M3: a playback button held down sits where it sits at rest, in 3D and in 2D', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-chromium', 'a held mouse button')
  const held = async (button: Locator, what: string) => {
    await button.hover()
    /** The drawn box: a press transform moves it or scales it. */
    const box = async () => {
      await expect.poll(() => button.evaluate((el) => el.getAnimations().length), { message: 'its transitions are over' }).toBe(0)
      return button.evaluate((el) => { const r = el.getBoundingClientRect(); return [r.left, r.top, r.width, r.height] })
    }
    const rest = await box()
    await page.mouse.down()
    expect(await button.evaluate((el) => el.matches(':active')), `${what} is pressed`).toBe(true)
    expect(await box(), `${what} held down`).toEqual(rest)
    await page.mouse.up()
  }
  await open3D(page)
  for (const name of ['Step', 'Play', 'Change playback speed', 'Reset view']) await held(pg3d(page, name), `3D ${name}`)
  await page.getByRole('button', { name: '2D', exact: true }).click()
  await expect(page.locator('.sim-grid')).toBeVisible()
  for (const name of ['Step', 'Play']) await held(sim(page, name), `2D ${name}`)
})

// Text a visitor reads is at least 12 px. The stage's eyebrow ("02 · Watch the playback") was
// 11 px; the page's two eyebrows share one rule.
for (const width of [360, 1280]) test(`M3: at ${width} px every word in the playback stage is at least 12 px, the eyebrow included, in 2D and in 3D`, async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-chromium', 'the viewport is set explicitly')
  await page.setViewportSize({ width, height: 800 })
  /** Each drawn run of words in the stage under 12 px, with its size. */
  const small = () => stage(page).evaluate((root) => {
    const found: string[] = []
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    for (let node = walk.nextNode(); node; node = walk.nextNode()) {
      const el = node.parentElement!
      if (!node.nodeValue?.trim() || el.getClientRects().length === 0) continue
      const size = parseFloat(getComputedStyle(el).fontSize)
      if (size < 12) found.push(`${size} px: "${node.nodeValue.trim()}"`)
    }
    return found
  })
  await open3D(page)
  await page.evaluate(() => document.fonts.ready)
  await page.waitForLoadState('networkidle')
  expect(await small(), '3D').toEqual([])
  const eyebrows = await page.locator('.pg-h').evaluateAll((all) => all.map((el) => {
    const range = document.createRange()
    range.selectNodeContents(el)
    return { words: el.textContent, size: getComputedStyle(el).fontSize, lines: new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size }
  }))
  expect(eyebrows).toEqual([{ words: '02 · Watch the playback', size: '12px', lines: 1 }, { words: '03 · Inspect the result', size: '12px', lines: 1 }])
  await page.getByRole('button', { name: '2D', exact: true }).click()
  await expect(page.locator('.sim-grid')).toBeVisible()
  expect(await small(), '2D').toEqual([])
})

// `/reference-check` takes its eyebrows from the same rule (`.rc-step`). They were 11 px while
// the page's own inline style and the M2 card's eyebrow asked for 12 px, so one page showed
// both sizes. Every drawn word of the page's main column is read, at load and after a run (the
// empty state's eyebrow, the result's labels and table heads were 11 px too).
for (const width of [360, 1280]) test(`M3: at ${width} px every word on /reference-check is at least 12 px, eyebrows included, before and after a run`, async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-chromium', 'the viewport is set explicitly')
  await page.setViewportSize({ width, height: 800 })
  await page.goto('/reference-check')
  const small = () => page.locator('main').evaluate((root) => {
    const found: string[] = []
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    for (let node = walk.nextNode(); node; node = walk.nextNode()) {
      const el = node.parentElement!
      if (!node.nodeValue?.trim() || el.getClientRects().length === 0) continue
      const size = parseFloat(getComputedStyle(el).fontSize)
      if (size < 12) found.push(`${size} px: "${node.nodeValue.trim()}"`)
    }
    return found
  })
  await expect(page.locator('.rc-step')).toHaveCount(4)
  await page.waitForLoadState('networkidle')
  await page.evaluate(() => document.fonts.ready)
  expect(await small(), 'at load').toEqual([])
  await page.locator('.rc-policy').getByRole('button', { name: 'Run the reference check', exact: true }).click()
  await expect(page.locator('.rc-verdict')).toContainText('synthetic decisions match the oracle')
  await expect(page.locator('.rc-step')).toHaveCount(6)
  expect(await small(), 'after a run').toEqual([])
})
