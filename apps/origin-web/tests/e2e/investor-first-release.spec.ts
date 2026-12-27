// First investor-readiness release: the drawn ladder on the home page, the hero card's emphasis,
// the brief's two parties, and two new lines of home copy. The wording was approved by the owner.
import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    return ['localhost', '127.0.0.1'].includes(url.hostname) && !url.pathname.startsWith('/api/') ? route.continue() : route.abort('blockedbyclient')
  })
})

test('the home evidence section is one ladder, highest rung first, with the unearned rung dashed', async ({ page }) => {
  await page.goto('/')
  const ladder = page.getByRole('figure', { name: 'The evidence ladder, highest rung first', exact: true })
  await expect(ladder).toBeVisible()
  // The rungs have no number, and Safari stops calling a list without markers a list unless told.
  await expect(ladder.getByRole('list')).toHaveAttribute('role', 'list')
  const rungs = ladder.getByRole('listitem')
  expect(await rungs.evaluateAll((els) => els.map((el) => el.getAttribute('data-rung')))).toEqual(['TR-A003', 'TR-A002', 'TR-A001'])
  await expect(ladder.locator('.cin-status')).toHaveText(['Not earned yet', 'Available · scripted', 'Available · authored'])
  await expect(rungs.nth(0)).toContainText('external design-partner evidence has not been collected. No customer validation is claimed.')
  await expect(rungs.nth(0).getByRole('link')).toHaveCount(0)
  await expect(rungs.nth(1).getByRole('link')).toHaveAttribute('href', '/proof#tr-a002')
  await expect(rungs.nth(2).getByRole('link')).toHaveAttribute('href', '/proof#tr-a001')
  expect(await rungs.evaluateAll((els) => els.map((el) => getComputedStyle(el).borderTopStyle))).toEqual(['dashed', 'solid', 'solid'])
  // Each rail meets the next rung's node; the lowest rung has none.
  const rails = await rungs.evaluateAll((els) => els.map((el) => {
    const top = el.getBoundingClientRect().top
    const rail = getComputedStyle(el, '::before')
    return { from: top + parseFloat(rail.top), to: top + parseFloat(rail.top) + parseFloat(rail.height), drawn: parseFloat(rail.borderLeftWidth) > 0 }
  }))
  for (const i of [0, 1]) expect(Math.abs(rails[i].to - rails[i + 1].from), `rail ${i + 1}`).toBeLessThanOrEqual(3)
  expect(rails.map((r) => r.drawn)).toEqual([true, true, false])
  // Each rung has a 12 px node in its own colour, centred on the rail: 1 px in from the edges of its 2 px line.
  // The unearned rung's node is a ring, filled with the page's own colour.
  expect(await rungs.evaluateAll((els) => els.map((el) => {
    const [rail, node] = ['::before', '::after'].map((part) => getComputedStyle(el, part))
    const size = parseFloat(node.width) + 2 * parseFloat(node.borderLeftWidth)
    const centre = (side: 'left' | 'top') => parseFloat(node[side]) + size / 2 - parseFloat(rail[side])
    return { content: node.content, colour: node.borderLeftColor, ring: node.backgroundColor === getComputedStyle(document.body).backgroundColor, size, x: centre('left'), y: centre('top') }
  }))).toEqual([['rgb(78, 91, 72)', true], ['rgb(43, 82, 59)', false], ['rgb(43, 82, 59)', false]].map(([colour, ring]) => ({ content: '""', colour, ring, size: 12, x: 1, y: 1 })))
  // Drawn, not only styled: a point inside each node, left of the rail, belongs to its rung.
  expect(await rungs.evaluateAll((els) => els.map((el) => {
    el.scrollIntoView({ block: 'center', behavior: 'instant' })
    const { left, top } = el.getBoundingClientRect()
    return document.elementFromPoint(left - 23, top + 36) === el
  }))).toEqual([true, true, true])
  // A whole rung is the link: it fills its card, keeps its padding and is not underlined at rest.
  for (const link of await ladder.getByRole('link').all()) {
    await expect(link).toHaveCSS('text-decoration-line', 'none')
    expect(await link.evaluate((el) => {
      const card = el.closest('li')!.getBoundingClientRect()
      const text = el.querySelector('h3')!.getBoundingClientRect()
      const arrow = el.querySelector('.cin-arrow')!.getBoundingClientRect()
      const copy = el.querySelector('p')!.getBoundingClientRect()
      return text.left - card.left >= 16 && copy.right <= arrow.left && Math.abs(el.getBoundingClientRect().width - card.width) <= 2
    })).toBe(true)
  }
  // Static: nothing in the ladder animates.
  expect(await ladder.evaluate((root) => [root, ...root.querySelectorAll('*')].filter((el) => getComputedStyle(el).animationName !== 'none').length)).toBe(0)
})

test('the hero card sets the policy and the answer key apart by size and tint, in the one accent', async ({ page }) => {
  await page.goto('/')
  const grade = page.locator('.receipt__grade')
  const styles = await grade.locator('dd').evaluateAll((els) => els.map((el) => {
    const s = getComputedStyle(el)
    return [s.fontSize, s.fontWeight, s.color]
  }))
  expect(styles[0].slice(0, 2)).toEqual(['20px', '700'])
  expect(styles[1]).toEqual(['20px', '700', 'rgb(43, 82, 59)'])
  await expect(grade.locator('.receipt__key')).toHaveCSS('background-color', 'rgba(43, 82, 59, 0.1)')
})

for (const width of [1100, 1280, 1919]) test(`each stage's field shares its question's line at ${width}`, async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-chromium', 'viewports are set explicitly')
  await page.setViewportSize({ width, height: 900 })
  await page.goto('/')
  for (const n of [1, 2, 3, 4, 5]) {
    await page.locator(`#demo-tab-${n}`).click()
    const field = page.locator(`#demo-panel-${n} .demo__field`)
    await expect(field).toBeVisible()
    // Drawn on the question's first line, after its words and inside its right edge: no identifier breaks and no height is added.
    expect(await field.evaluate((el) => {
      const drawn = (node: Node) => { const range = document.createRange(); range.selectNodeContents(node); return range }
      const [text, line] = [drawn(el).getBoundingClientRect(), drawn(el.nextSibling!).getClientRects()[0]]
      return { level: text.top >= line.top - 2 && text.bottom <= line.bottom + 2, after: text.left >= line.right, inside: text.right <= el.parentElement!.getBoundingClientRect().right + 1 }
    }), `stage ${n}`).toEqual({ level: true, after: true, inside: true })
  }
})

test('the lab card says why a lab about robots is here, and the founder name links to a profile', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.lab-index a[href="/proving-ground"] p')).toHaveText('Draw a synthetic floor, explore a mixed fleet, and inspect the oracle’s verdicts. Origin starts with AI agents; this lab asks the same evidence questions about simulated robots.')
  await expect(page.locator('#trust').getByRole('link', { name: 'Bo-Huei Lin', exact: true })).toHaveAttribute('href', 'https://www.linkedin.com/in/bohueilin/')
})

for (const width of [1280, 1000, 768, 375]) test(`the brief shows who runs which stages at ${width}`, async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-chromium', 'viewports are set explicitly')
  await page.setViewportSize({ width, height: 900 })
  await page.goto('/brief')
  const parties = page.locator('.brief-stages__party')
  await expect(parties).toHaveText(["Team's browser · evaluates and signs", "Reviewer's browser · re-checks"])
  const handoff = page.locator('.brief-stages + .brief-stages__handoff')
  await expect(handoff).toHaveText('The team shares the signed record. The reviewer repeats the grading and decides separately about access.')
  await expect(handoff).toBeVisible()
  const box = (selector: string) => page.locator(selector).evaluateAll((els) => els.map((el) => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom } }))
  const [team, reviewer] = await box('.brief-stages__party')
  const steps = await box('.brief__step')
  expect(team.bottom).toBeLessThanOrEqual(steps[0].top)
  expect(reviewer.bottom).toBeLessThanOrEqual(steps[4].top)
  if (width >= 1000) {
    // Side by side: the first label spans stages 1 to 4, the second sits over stage 5.
    expect(team.left).toBeGreaterThanOrEqual(steps[0].left)
    expect(team.right).toBeLessThanOrEqual(steps[3].right)
    expect(team.right).toBeGreaterThan(steps[3].left)
    expect(reviewer.left).toBeGreaterThanOrEqual(steps[4].left)
    expect(new Set(steps.map((s) => Math.round(s.top))).size).toBe(1)
  } else {
    // Stacked: the second label sits between stage 4 and stage 5.
    expect(reviewer.top).toBeGreaterThanOrEqual(steps[3].bottom)
    const heads = await box('.brief-stages__head')
    expect(heads[3].top, 'stage 5 arrowhead clears the label').toBeGreaterThanOrEqual(reviewer.bottom)
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})
