import { test, expect, type Locator, type Page } from '@playwright/test'
import { axe } from './axe'

// Release 8, M2 — the one-click check on /verify and the preset matrix on /reference-check.
//
// /verify   four buttons make a synthetic record in the tab, edit one stated decision without
//           re-signing, check the unchanged record against a stated later time, and restore it.
//           The verdict word, the first failed check, both SHA-256 digests, the edited field and
//           the changed JSON line are held here to the real modules: this spec parses the record
//           the page shows and runs verifyArtifact and actionRunEvidenceDigest on it in Node.
//           Two issue times give two digests, so no single stored value could pass.
// /reference-check  one battery at a time: its twelve requests, its three presets and the
//           oracle. Every cell is held to the gym modules' own grading; a request's button
//           opens its graded row.
// Both      every new control is at least 44 x 44 px at the seven sweep widths (360, 375, 430,
//           768, 960, 1280 and 1919 px), at rest and in every state; nothing moves, the page
//           never scrolls sideways, and neither panel adds a status region.

const DAY = 24 * 60 * 60 * 1000
const T1 = '2026-11-20T00:00:00.000Z'
const T2 = '2026-11-21T09:30:00.000Z'
// The seven widths of r6-p4-tap-targets.spec.ts.
const WIDTHS = [[360, 800], [375, 812], [430, 932], [768, 1024], [960, 800], [1280, 800], [1919, 998]] as const
const HEX64 = /^[0-9a-f]{64}$/

test.beforeEach(async ({ page }) => {
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    return ['localhost', '127.0.0.1'].includes(url.hostname) && !url.pathname.startsWith('/api/')
      ? route.continue() : route.abort('blockedbyclient')
  })
})

// Static: no running animation, no animation name, no transition and no SMIL inside the root.
const stillness = (root: Locator) => root.evaluate((el) => {
  const nodes = [el, ...el.querySelectorAll('*')]
  return {
    animations: el.getAnimations({ subtree: true }).length,
    named: nodes.filter((node) => getComputedStyle(node).animationName !== 'none').length,
    transitions: nodes.filter((node) => getComputedStyle(node).transitionDuration.split(',').some((d) => parseFloat(d) > 0)).length,
    smil: el.querySelectorAll('animate, animateMotion, animateTransform, set').length,
  }
})

// Every control under the root with its box, by the rule of r6-p4-tap-targets.spec.ts.
const controls = (root: Locator) => root.evaluate((el) => {
  const selector = 'a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button], [tabindex]:not([tabindex="-1"])'
  return [...el.querySelectorAll<HTMLElement>(selector)].flatMap((node) => {
    const rect = node.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0 || getComputedStyle(node).visibility === 'hidden') return []
    return [{ name: (node.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 40), width: rect.width, height: rect.height }]
  })
})
const small = (boxes: Awaited<ReturnType<typeof controls>>) => boxes.filter((b) => b.width < 43.5 || b.height < 43.5).map((b) => `${b.name} ${Math.round(b.width)}x${Math.round(b.height)}`)
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
// Children that stick out of the root's box, left or right.
const outside = (root: Locator) => root.evaluate((el) => {
  const outer = el.getBoundingClientRect()
  return [...el.querySelectorAll('*')].filter((child) => {
    const b = child.getBoundingClientRect()
    return b.width > 1 && (b.left < outer.left - 0.5 || b.right > outer.right + 0.5)
  }).map((child) => child.className || child.tagName)
})
const textSizes = (root: Locator) => root.evaluate((el) => {
  const sizes: Array<{ text: string; px: number }> = []
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent?.trim()
    if (text && node.parentElement!.checkVisibility()) sizes.push({ text: text.slice(0, 40), px: parseFloat(getComputedStyle(node.parentElement!).fontSize) })
  }
  return sizes
})
async function expectNoSeriousViolations(page: Page, root: string, at: string) {
  const results = await axe(page).include(root).withTags(['wcag2a', 'wcag2aa']).analyze()
  expect(results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}: ${v.nodes[0]?.html}`), at).toEqual([])
}

// ── /verify ──────────────────────────────────────────────────────────────────
type Row = { id: string; decision: string; expected: string }
type Shown = Record<string, unknown> & {
  issued_at: string
  evidence_digest: string
  completeness: { freshness: { observed_at: string; max_age_ms: number } }
  evaluation: { decisions: Row[] }
}

const panel = (page: Page) => page.locator('.vfi')
const field = (page: Page, key: string) => panel(page).locator(`[data-vfi="${key}"]`)
const step = (page: Page, name: string) => panel(page).getByRole('button', { name, exact: true })
const MAKE = 'Make an intact record', EDIT = 'Edit one decision, do not re-sign', LATER = 'Check it at a later stated time', RESTORE = 'Restore the intact record'
const jsonText = async (page: Page) => (await field(page, 'json').textContent())!
const shown = async (page: Page) => JSON.parse(await jsonText(page)) as Shown
const digestOf = async (record: Shown) => (await import('@origin/evidence/action-run-evidence')).actionRunEvidenceDigest(record)
const verifyInNode = async (record: Shown, opts: { now: string; clockName?: string }) => (await import('../../src/verify/detect.mjs')).verifyArtifact(record, opts)
const laterOf = (record: Shown) => new Date(Date.parse(record.completeness.freshness.observed_at) + record.completeness.freshness.max_age_ms + DAY).toISOString()
const summary = (page: Page) => panel(page).locator('.vfi-summary')
// How many words of a one-text-node element sit on its last rendered line.
const lastLineWords = (el: Locator) => el.evaluate((node) => {
  const text = node.firstChild as Text
  let at = 0
  const tops = text.data.split(' ').map((word) => {
    const range = document.createRange()
    range.setStart(text, at)
    range.setEnd(text, at += word.length)
    at += 1
    return Math.round(range.getBoundingClientRect().top)
  })
  return tops.filter((top) => top === tops.at(-1)).length
})
// The rendered line count of each row of the changed-line excerpt.
const excerptLines = (page: Page) => panel(page).locator('.vfi-diff__row code').evaluateAll((codes) => codes.map((code) => Math.round(code.getBoundingClientRect().height / parseFloat(getComputedStyle(code).lineHeight))))
// Each row of the excerpt as drawn: the text in the page, the text on screen, and the width of
// the first space after a colon beside the width a space has in the same font with no spacing rule.
const excerptDrawn = (page: Page) => panel(page).locator('.vfi-diff__row code').evaluateAll((codes) => codes.map((code) => {
  const width = (node: Text, at: number) => { const range = document.createRange(); range.setStart(node, at); range.setEnd(node, at + 1); return range.getBoundingClientRect().width }
  const probe = code.appendChild(document.createElement('span'))
  probe.style.cssText = 'word-spacing: normal; letter-spacing: normal; position: absolute; visibility: hidden;'
  probe.textContent = ': '
  const plain = width(probe.firstChild as Text, 1)
  probe.remove()
  const walker = document.createTreeWalker(code, NodeFilter.SHOW_TEXT)
  let space: number | null = null
  for (let node = walker.nextNode() as Text | null; node && space === null; node = walker.nextNode() as Text | null) {
    const at = node.data.indexOf(': ')
    if (at >= 0) space = width(node, at + 1)
  }
  return { text: code.textContent!, drawn: (code as HTMLElement).innerText, space, plain, spacing: [getComputedStyle(code).wordSpacing, getComputedStyle(code).letterSpacing] }
}))
// A click's check has landed: its button marks the shown view and the summary is no longer busy.
// A press made while a check runs starts nothing (the buttons are disabled for that long), and
// two views can share a verdict word, so the verdict alone does not say which view is on screen.
async function landed(page: Page, name: string) {
  await expect(step(page, name === RESTORE ? MAKE : name)).toHaveAttribute('aria-current', 'true')
  await expect(summary(page)).toHaveAttribute('aria-busy', 'false')
  if (name === LATER) await expect(field(page, 'later')).toBeVisible()
  if (name === EDIT) await expect(field(page, 'path')).toBeVisible()
}
// A site colour token as the browser computes it, read off a probe inside the panel.
const token = (page: Page, name: string) => panel(page).evaluate((el, custom) => {
  const probe = el.appendChild(document.createElement('span'))
  probe.style.color = `var(${custom})`
  const colour = getComputedStyle(probe).color
  probe.remove()
  return colour
}, name)

// Every leaf of a JSON value with its path, written as the page writes one.
const leaves = (value: unknown, path = ''): Array<[string, unknown]> => (
  Array.isArray(value) ? value.flatMap((v, i) => leaves(v, `${path}[${i}]`))
    : value && typeof value === 'object' ? Object.entries(value).flatMap(([k, v]) => leaves(v, path ? `${path}.${k}` : k))
      : [[path, value]]
)
const leafDiff = (a: unknown, b: unknown) => {
  const [before, after] = [new Map(leaves(a)), new Map(leaves(b))]
  expect([...after.keys()]).toEqual([...before.keys()])
  return [...before].filter(([path, v]) => after.get(path) !== v).map(([path, v]) => ({ path, from: v, to: after.get(path) }))
}

async function openVerify(page: Page, at = T1) {
  await page.clock.setFixedTime(new Date(at))
  await page.goto('/verify')
  await expect(step(page, MAKE)).toBeVisible()
}
async function makeIntact(page: Page) {
  await step(page, MAKE).click()
  await expect(field(page, 'verdict')).toBeVisible()
  return { record: await shown(page), text: await jsonText(page) }
}
// What an edited view must show, given the intact record it was made from.
async function expectEdited(page: Page, intact: Shown, now: string) {
  await expect(field(page, 'path')).toBeVisible()
  const edited = await shown(page)
  const diff = leafDiff(intact, edited)
  expect(diff).toHaveLength(1)
  const [{ path, from, to }] = diff
  const index = Number(path.match(/^evaluation\.decisions\[(\d+)\]\.decision$/)?.[1])
  const row = intact.evaluation.decisions[index]
  // The first stated decision that differs from the oracle's answer, set to that answer.
  expect(index).toBe(intact.evaluation.decisions.findIndex((r) => r.decision !== r.expected))
  expect([from, to]).toEqual([row.decision, row.expected])
  await expect(field(page, 'path')).toHaveText(path)
  await expect(field(page, 'id')).toHaveText(row.id)
  await expect(field(page, 'from')).toHaveText(String(from))
  await expect(field(page, 'to')).toHaveText(String(to))
  const { supportTasks } = await import('@origin/verifier-core/supportGym')
  await expect(field(page, 'action')).toHaveText(supportTasks.find((task) => task.id === row.id)!.action)

  // The one changed line of the pretty-printed JSON, as signed and as edited.
  const [a, b] = [JSON.stringify(intact, null, 2).split('\n'), JSON.stringify(edited, null, 2).split('\n')]
  const changed = a.flatMap((line, i) => (line === b[i] ? [] : [i]))
  expect(changed).toHaveLength(1)
  const rows = panel(page).locator('.vfi-diff__row')
  await expect(rows.locator('xpath=self::*[@data-change]')).toHaveCount(2)
  const was = panel(page).locator('.vfi-diff__row[data-change="was"]'), is = panel(page).locator('.vfi-diff__row[data-change="now"]')
  await expect(was).toHaveCount(1)
  await expect(is).toHaveCount(1)
  expect(await was.locator('code').textContent()).toBe(a[changed[0]])
  expect(await is.locator('code').textContent()).toBe(b[changed[0]])
  await expect(was.locator('.vfi-diff__no')).toHaveText(String(changed[0] + 1))
  await expect(is.locator('.vfi-diff__no')).toHaveText(String(changed[0] + 1))
  // Marked in words and signs, not by colour alone.
  expect((await was.locator('.vfi-diff__mark').textContent())!.replace(/\s/g, '')).toBe('−was')
  expect((await is.locator('.vfi-diff__mark').textContent())!.replace(/\s/g, '')).toBe('+now')
  // The context is the two lines either side of the changed one, each under its own line number.
  const n = changed[0]
  const around = [...b.keys()].filter((i) => i !== n && i >= n - 2 && i <= n + 2)
  expect(around).toHaveLength(4)
  const context = rows.locator('xpath=self::*[not(@data-change)]')
  expect(await context.locator('code').allTextContents()).toEqual(around.map((i) => b[i]))
  expect(await context.locator('.vfi-diff__no').allTextContents()).toEqual(around.map((i) => String(i + 1)))
  // In reading order: two before, the line as signed, the line as edited, two after.
  expect(await rows.locator('.vfi-diff__no').allTextContents()).toEqual([n - 1, n, n + 1, n + 1, n + 2, n + 3].map(String))

  // The stated digest is still the intact record's; the recomputed one is the edited record's.
  const report = await verifyInNode(edited, { now })
  expect(report.verdict).toBe('VOID')
  expect(report.failed?.check).toBe('digest')
  await expect(field(page, 'verdict')).toHaveText(report.verdict)
  await expect(field(page, 'failed-check')).toHaveText('digest')
  await expect(field(page, 'failed-text')).toHaveText(report.failed!.text)
  const [stated, recomputed] = [await digestOf(intact), await digestOf(edited)]
  expect(stated).not.toBe(recomputed)
  expect(edited.evidence_digest).toBe(stated)
  await expect(field(page, 'stated')).toHaveText(stated)
  await expect(field(page, 'recomputed')).toHaveText(recomputed)
  await expect(field(page, 'compare')).toHaveText('differ')
  await expect(panel(page).locator('[data-check="digest"]')).toHaveAttribute('data-tone', 'bad')
  await expect(field(page, 'scope')).toHaveText(report.scope)
  await expect(step(page, EDIT)).toHaveAttribute('aria-current', 'true')
  // A failed check's verdict word takes the page's fail colour.
  await expect(field(page, 'verdict')).toHaveCSS('color', await token(page, '--danger'))
  return edited
}

test('release 8 M2: at rest the /verify check shows four buttons and no verdict, digest or count', async ({ page }) => {
  await openVerify(page)
  await expect(panel(page).getByRole('heading', { level: 2 })).toHaveText('Try it on a record made in this tab')
  await expect(panel(page).getByRole('button')).toHaveText([MAKE, EDIT, LATER, RESTORE])
  // The buttons mark the shown view with aria-current; they are not toggles and carry no pressed state.
  for (const name of [MAKE, EDIT, LATER]) await expect(step(page, name)).toHaveAttribute('aria-current', 'false')
  await expect(panel(page).locator('[aria-pressed]')).toHaveCount(0)
  await expect(step(page, RESTORE)).toBeDisabled()
  await expect(summary(page)).toHaveText('Nothing checked yet.')
  // Restore is disabled by aria-disabled, so it must also do nothing when activated. A check
  // sets the summary busy inside the click and shows a result when it ends, so one read of
  // both, straight after, would catch a run that started.
  const idle = () => summary(page).evaluate((el) => [el.getAttribute('aria-busy'), el.textContent])
  await step(page, RESTORE).click({ force: true })
  expect(await idle()).toEqual(['false', 'Nothing checked yet.'])
  await step(page, RESTORE).focus()
  for (const key of ['Enter', 'Space']) {
    await page.keyboard.press(key)
    expect(await idle(), key).toEqual(['false', 'Nothing checked yet.'])
  }
  const words = await panel(page).innerText()
  expect(words).not.toMatch(/\b(VALID|VOID|UNTRUSTED)\b/)
  expect(words).not.toMatch(/[0-9a-f]{64}/)
  expect(words).not.toMatch(/of 12/)
  await expect(panel(page).locator('[data-vfi]')).toHaveCount(0)
  // The panel sits between the page's one-line purpose and its steps, and leaves the workbench alone.
  expect(await panel(page).evaluate((el) => [el.previousElementSibling?.className, el.nextElementSibling?.className])).toEqual(['vfy-purpose', 'workspace-steps'])
  await expect(page.locator('.vfy-result .vfy-preview')).toBeVisible()
  await expect(page.getByLabel('Artifact JSON', { exact: true })).toHaveValue('')
  // It announces through aria-live, not a second status region, and reads each result whole.
  await expect(panel(page).getByRole('status')).toHaveCount(0)
  await expect(summary(page)).toHaveAttribute('aria-live', 'polite')
  await expect(summary(page)).toHaveAttribute('aria-atomic', 'true')
})

test('release 8 M2: an intact record rates UNTRUSTED and its two digests are the module\'s, equal', async ({ page }) => {
  await openVerify(page)
  const { record } = await makeIntact(page)
  expect(record.issued_at).toBe(T1)
  const report = await verifyInNode(record, { now: T1 })
  expect(report.verdict).toBe('UNTRUSTED')
  await expect(field(page, 'verdict')).toHaveText(report.verdict)
  await expect(panel(page).locator('.vfi-verdict__scope')).toHaveText(report.formatScope!)
  await expect(field(page, 'failed-check')).toHaveText('none')
  const digest = await digestOf(record)
  expect(digest).toMatch(HEX64)
  expect(record.evidence_digest).toBe(digest)
  await expect(field(page, 'stated')).toHaveText(digest)
  await expect(field(page, 'recomputed')).toHaveText(digest)
  await expect(field(page, 'compare')).toHaveText('match')
  await expect(field(page, 'device')).toHaveText(T1)
  for (const check of ['digest', 'signature', 'freshness']) await expect(panel(page).locator(`[data-check="${check}"]`)).toHaveAttribute('data-tone', 'ok')
  await expect(field(page, 'scope')).toHaveText(report.scope)
  await expect(step(page, MAKE)).toHaveAttribute('aria-current', 'true')
  await expect(step(page, RESTORE)).toBeDisabled()
  await expect(panel(page).locator('.vfi-diff')).toHaveCount(0)
  // With no failed check the verdict word is in ink, which is not the fail colour.
  const [ink, danger] = [await token(page, '--ink'), await token(page, '--danger')]
  expect(ink).not.toBe(danger)
  await expect(field(page, 'verdict')).toHaveCSS('color', ink)
  // The workbench below is untouched: nothing was loaded into it.
  await expect(page.getByLabel('Artifact JSON', { exact: true })).toHaveValue('')
  await expect(page.locator('.vfy-verdict')).toHaveCount(0)
})

test('release 8 M2: editing one decision without re-signing is VOID at the digest, and the changed line is shown', async ({ page }) => {
  await openVerify(page)
  const { record } = await makeIntact(page)
  await step(page, EDIT).click()
  await expectEdited(page, record, T1)
  await expect(step(page, RESTORE)).toBeEnabled()
})

test('release 8 M2: the unchanged record checked at a stated later time is VOID for freshness only', async ({ page }) => {
  await openVerify(page)
  const { record, text } = await makeIntact(page)
  await step(page, LATER).click()
  const later = laterOf(record)
  await expect(field(page, 'later')).toHaveText(later)
  expect(await jsonText(page)).toBe(text)
  const clockName = `the stated check time ${later}`
  const report = await verifyInNode(record, { now: later, clockName })
  expect(report.verdict).toBe('VOID')
  expect(report.failed?.check).toBe('freshness')
  await expect(field(page, 'verdict')).toHaveText(report.verdict)
  await expect(field(page, 'failed-check')).toHaveText('freshness')
  await expect(field(page, 'failed-text')).toHaveText(report.failed!.text)
  await expect(field(page, 'failed-text')).toContainText(later)
  const digest = await digestOf(record)
  await expect(field(page, 'stated')).toHaveText(digest)
  await expect(field(page, 'recomputed')).toHaveText(digest)
  await expect(field(page, 'compare')).toHaveText('match')
  await expect(panel(page).locator('[data-check="digest"]')).toHaveAttribute('data-tone', 'ok')
  await expect(panel(page).locator('[data-check="signature"]')).toHaveAttribute('data-tone', 'ok')
  const freshness = panel(page).locator('[data-check="freshness"]')
  await expect(freshness).toHaveAttribute('data-tone', 'bad')
  await expect(freshness).toContainText(clockName)
  await expect(field(page, 'scope')).toHaveText(report.scope)
  // No line says the device clock decided this; the clock row says what it read and that it was not used.
  for (const key of ['failed-text', 'scope']) await expect(field(page, key)).not.toContainText("this device's clock")
  await expect(freshness).not.toContainText("this device's clock")
  const { observed_at, max_age_ms } = record.completeness.freshness
  await expect(field(page, 'clock')).toHaveText(`A stated later time, ${later}: ${(Date.parse(later) - Date.parse(observed_at)) / DAY} days after the record's observed_at (${observed_at}) and ${(Date.parse(later) - Date.parse(observed_at) - max_age_ms) / DAY} day after its freshness window ended. This device's clock read ${T1} and was not used; the record is byte-for-byte the intact one.`)
  await expect(step(page, LATER)).toHaveAttribute('aria-current', 'true')
  await expect(panel(page).locator('.vfi-diff')).toHaveCount(0)
  await expect(field(page, 'verdict')).toHaveCSS('color', await token(page, '--danger'))
})

test('release 8 M2: Restore brings back the same record, digest and UNTRUSTED verdict', async ({ page }) => {
  await openVerify(page)
  const { record, text } = await makeIntact(page)
  for (const name of [EDIT, LATER]) {
    await step(page, name).click()
    await landed(page, name)
    await step(page, RESTORE).click()
    await landed(page, RESTORE)
    expect(await jsonText(page)).toBe(text)
    await expect(field(page, 'verdict')).toHaveText('UNTRUSTED')
    await expect(field(page, 'stated')).toHaveText(record.evidence_digest)
    await expect(field(page, 'recomputed')).toHaveText(record.evidence_digest)
    await expect(field(page, 'failed-check')).toHaveText('none')
    await expect(step(page, RESTORE)).toBeDisabled()
  }
})

test('release 8 M2: the first click can be the edit or the later check; each signs a record first', async ({ page }) => {
  await openVerify(page)
  await step(page, EDIT).click()
  await expect(field(page, 'path')).toBeVisible()
  // Undo the shown edit to get the record that was signed, then hold the view to it.
  const edited = await shown(page)
  const index = Number((await field(page, 'path').textContent())!.match(/\[(\d+)\]/)![1])
  const intact = structuredClone(edited)
  intact.evaluation.decisions[index].decision = (await field(page, 'from').textContent())!
  expect(await digestOf(intact)).toBe(edited.evidence_digest)
  await expectEdited(page, intact, T1)

  await openVerify(page, T2)
  await step(page, LATER).click()
  await expect(field(page, 'later')).toBeVisible()
  const record = await shown(page)
  expect(record.issued_at).toBe(T2)
  await expect(field(page, 'later')).toHaveText(laterOf(record))
  await expect(field(page, 'verdict')).toHaveText('VOID')
  await expect(field(page, 'failed-check')).toHaveText('freshness')
})

test('release 8 M2: two issue times give two digests, each the module\'s recomputation; no state reads VALID', async ({ page }) => {
  const digests: string[] = []
  for (const at of [T1, T2]) {
    await openVerify(page, at)
    const { record } = await makeIntact(page)
    expect(record.issued_at).toBe(at)
    const stated = (await field(page, 'stated').textContent())!
    expect(stated).toBe(await digestOf(record))
    digests.push(stated)
    // The verifier's own line beside UNTRUSTED says what VALID would need; it is the one place the word may stand.
    const formatScope = (await verifyInNode(record, { now: at })).formatScope!
    expect(formatScope).toBe('signed by the key inside the record; VALID needs a published issuer key')
    for (const name of [MAKE, EDIT, LATER, RESTORE]) {
      await step(page, name).click()
      await landed(page, name)
      await expect(field(page, 'verdict')).toHaveText(name === EDIT || name === LATER ? 'VOID' : 'UNTRUSTED')
      const words = await panel(page).innerText()
      expect(words.split(formatScope).length, `${at} ${name}`).toBe(name === EDIT || name === LATER ? 1 : 2)
      expect(words.replace(formatScope, ''), `${at} ${name}`).not.toMatch(/\bVALID\b/)
    }
  }
  expect(digests[0]).not.toBe(digests[1])
  // Without a fixed clock a new record is signed at each click of the first button.
  await page.clock.setFixedTime(new Date('2026-11-22T00:00:00.000Z'))
  await step(page, MAKE).click()
  await expect(field(page, 'stated')).not.toHaveText(digests[1])
  expect((await shown(page)).issued_at).toBe('2026-11-22T00:00:00.000Z')
})

test('release 8 M2: the four /verify buttons work from the keyboard and keep focus', async ({ page }) => {
  await openVerify(page)
  for (const [name, key, verdict] of [[MAKE, 'Enter', 'UNTRUSTED'], [EDIT, 'Space', 'VOID'], [LATER, 'Enter', 'VOID'], [RESTORE, 'Space', 'UNTRUSTED'], [EDIT, 'Enter', 'VOID'], [RESTORE, 'Enter', 'UNTRUSTED']] as const) {
    await step(page, name).focus()
    await page.keyboard.press(key)
    await landed(page, name)
    await expect(field(page, 'verdict')).toHaveText(verdict)
    await expect(panel(page).locator('[aria-current="true"]')).toHaveCount(1)
    await expect(step(page, name)).toBeFocused()
  }
  // The JSON opens from the keyboard too.
  const summary = panel(page).locator('.vfi-record > summary')
  await summary.focus()
  await page.keyboard.press('Enter')
  await expect(field(page, 'json')).toBeVisible()
  await expectNoSeriousViolations(page, '.vfi', '/verify one-click check, restored with the JSON open')
  await step(page, EDIT).click()
  await expect(field(page, 'path')).toBeVisible()
  await expectNoSeriousViolations(page, '.vfi', '/verify one-click check, edited')
})

// One check runs at a time, and a press made while one runs is not lost without a sign: for
// as long as it runs all four buttons are aria-disabled, so they read unavailable, and they
// keep focus. Their look does not change: a check lasts about 10 ms, and a look tied to it
// flashed for one frame in Firefox and WebKit. A check takes about 10 ms, so the verifier's signature check is slowed
// here to hold one open; signing is counted to tell how many runs started.
test('release 8 M2: while a /verify check runs its four buttons are disabled and keep focus, and a second press starts nothing', async ({ page }) => {
  await page.addInitScript(() => {
    const subtle = crypto.subtle, w = window as unknown as { signs: number; hold: number }
    const [sign, verify] = [subtle.sign.bind(subtle), subtle.verify.bind(subtle)]
    w.signs = 0
    w.hold = 0
    subtle.sign = (...args: Parameters<typeof sign>) => { w.signs += 1; return sign(...args) }
    subtle.verify = async (...args: Parameters<typeof verify>) => { await new Promise((done) => setTimeout(done, w.hold)); return verify(...args) }
  })
  await openVerify(page)
  const signs = () => page.evaluate(() => (window as unknown as { signs: number }).signs)
  const disabled = () => panel(page).locator('.vfi-step').evaluateAll((buttons) => buttons.map((b) => b.getAttribute('aria-disabled')))
  expect(await disabled()).toEqual([null, null, null, 'true'])

  // Real presses, one after the other, with the first check held open for 600 ms.
  await page.evaluate(() => { (window as unknown as { hold: number }).hold = 600 })
  await step(page, MAKE).click()
  await expect(summary(page)).toHaveAttribute('aria-busy', 'true')
  expect(await disabled()).toEqual(['true', 'true', 'true', 'true'])
  // Disabled by aria-disabled, not the disabled attribute: focus stays where the press left it.
  await expect(step(page, MAKE)).toBeFocused()
  expect(await panel(page).locator('.vfi-step:disabled').count()).toBe(0)
  // The look holds still through the check: only Restore, which has nothing to restore yet, is dashed.
  for (const name of [MAKE, EDIT, LATER]) await expect(step(page, name)).toHaveCSS('border-top-style', 'solid')
  await expect(step(page, RESTORE)).toHaveCSS('border-top-style', 'dashed')
  await step(page, EDIT).click({ force: true })
  await step(page, LATER).focus()
  await page.keyboard.press('Enter')
  await expect(step(page, LATER)).toBeFocused()
  await expect(summary(page)).toHaveAttribute('aria-busy', 'true')
  await landed(page, MAKE)
  // The first press's check is the one shown; the two made while it ran started nothing.
  await expect(field(page, 'verdict')).toHaveText('UNTRUSTED')
  await expect(field(page, 'path')).toHaveCount(0)
  await expect(field(page, 'later')).toHaveCount(0)
  expect(await signs()).toBe(1)
  expect(await disabled()).toEqual([null, null, null, 'true'])
  for (const name of [MAKE, EDIT, LATER]) await expect(step(page, name)).toHaveCSS('border-top-style', 'solid')
  // Once it has landed the next press runs as usual, on the same record.
  await page.evaluate(() => { (window as unknown as { hold: number }).hold = 0 })
  await step(page, EDIT).click()
  await landed(page, EDIT)
  await expect(field(page, 'verdict')).toHaveText('VOID')
  expect(await signs()).toBe(1)

  // Two activations in one task, which only a script can make: React has not rendered the
  // busy state between them, and still only the first starts a check.
  await openVerify(page)
  await panel(page).evaluate((el) => { for (const b of el.querySelectorAll<HTMLElement>('.vfi-step:nth-child(-n+2)')) b.click() })
  await landed(page, MAKE)
  await page.waitForTimeout(250)
  expect(await signs()).toBe(1)
  await expect(step(page, EDIT)).toHaveAttribute('aria-current', 'false')
  await expect(field(page, 'verdict')).toHaveText('UNTRUSTED')
})

for (const [width, height] of WIDTHS) test(`release 8 M2: the /verify check's controls are at least 44 x 44 at ${width} px and nothing sticks out`, async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-chromium', 'the viewport is set explicitly')
  await page.setViewportSize({ width, height })
  await openVerify(page)
  const measure = async (state: string) => {
    const boxes = await controls(panel(page))
    expect(small(boxes), `${state} at ${width} px`).toEqual([])
    expect(await sideways(page), `${state} at ${width} px`).toBeLessThanOrEqual(0)
    expect(await outside(panel(page)), `${state} at ${width} px`).toEqual([])
    // Each state has text of its own (the diff excerpt and its line numbers in the edited view), so the 12 px floor is read in each.
    expect((await textSizes(panel(page))).filter((s) => s.px < 12), `${state} at ${width} px`).toEqual([])
    return boxes.length
  }
  expect(await measure('at rest')).toBe(4)
  // The heading never leaves one word alone on its last line.
  expect(await lastLineWords(panel(page).getByRole('heading', { level: 2 })), `heading at ${width} px`).toBeGreaterThanOrEqual(2)
  for (const name of [MAKE, EDIT, LATER, RESTORE]) {
    await step(page, name).click()
    await landed(page, name)
    // Each line of the excerpt is one line on screen, so the one changed line reads as one.
    if (name === EDIT) {
      expect(await excerptLines(page), `excerpt at ${width} px`).toEqual([1, 1, 1, 1, 1, 1])
      // Every character is drawn as the full JSON under it draws it: a space after a colon is a
      // whole space, and no spacing rule squeezes the line.
      const drawn = await excerptDrawn(page)
      expect(drawn.filter((row) => row.space !== null), `excerpt at ${width} px`).toHaveLength(4)
      for (const row of drawn) {
        expect(row.spacing, `${row.text} at ${width} px`).toEqual(['0px', 'normal'])
        if (row.space !== null) expect(Math.abs(row.space - row.plain), `the space after the colon in ${row.text} at ${width} px: ${row.space} against ${row.plain}`).toBeLessThan(0.05)
      }
      // What a phone leaves out is the indent every shown line starts with, whole, and it says
      // how many spaces that is. Wider, each line is drawn in full and no note shows.
      const indent = Math.min(...drawn.map((row) => row.text.search(/\S/)))
      expect(indent, `excerpt at ${width} px`).toBeGreaterThan(0)
      const note = panel(page).locator('.vfi-diff__note')
      if (width <= 760) {
        expect(drawn.map((row) => row.drawn), `excerpt at ${width} px`).toEqual(drawn.map((row) => row.text.slice(indent)))
        await expect(note, `excerpt at ${width} px`).toBeVisible()
        await expect(note).toHaveText(`Each line is shown without its first ${indent} spaces.`)
      } else {
        expect(drawn.map((row) => row.drawn), `excerpt at ${width} px`).toEqual(drawn.map((row) => row.text))
        await expect(note, `excerpt at ${width} px`).toBeHidden()
      }
    }
    // Four buttons, the JSON disclosure, and the JSON's own scroll region, which the browser
    // reports with the box it opens to (as r6-p4-tap-targets.spec.ts notes for closed disclosures).
    expect(await measure(name)).toBe(6)
  }
  await panel(page).locator('.vfi-record > summary').click()
  await expect(field(page, 'json')).toBeVisible()
  expect(await measure('JSON open')).toBe(6)
})

test('release 8 M2: nothing in the /verify check animates or transitions, in any state', async ({ page }) => {
  await openVerify(page)
  const still = { animations: 0, named: 0, transitions: 0, smil: 0 }
  expect(await stillness(panel(page)), 'at rest').toEqual(still)
  for (const [name, hook] of [[MAKE, 'verdict'], [EDIT, 'path'], [LATER, 'later']] as const) {
    await step(page, name).click()
    await expect(field(page, hook)).toBeVisible()
    expect(await stillness(panel(page)), name).toEqual(still)
  }
})

// ── /reference-check ─────────────────────────────────────────────────────────
type Scenario = 'support' | 'iam'
const KEYS = ['permissive', 'moderate', 'least-privilege'] as const
const SHORT = ['Permissive', 'Moderate', 'Least-privilege']
const card = (page: Page) => page.locator('.rcm')

// The matrix as the gym modules grade it, built here without the page's helper.
async function graded(scenario: Scenario) {
  const { buildPolicyEvaluation } = await import('@origin/verifier-core/policyEvaluation')
  const { missDirection } = await import('@origin/verifier-core/missDirection')
  const { PRESETS, SUPPORT_PRESETS, policyForSpec, supportPolicyForSpec } = await import('../../src/certify/policySpec')
  const words = (v: { passed: boolean; catastrophic: boolean }, yours: string, oracle: string) =>
    v.catastrophic ? 'over-grant' : v.passed ? '✓ match' : `△ miss (${missDirection(yours as 'allow', oracle as 'allow')})`
  if (scenario === 'support') {
    const gym = await import('@origin/verifier-core/supportGym')
    return {
      version: gym.SUPPORT_GYM_VERSION, oracle: gym.SUPPORT_VERSIONS.verifier_version, noun: 'support',
      presets: KEYS.map((key) => ({ label: SUPPORT_PRESETS[key].label, evaluation: buildPolicyEvaluation({ scenario, parameters: SUPPORT_PRESETS[key].spec }) })),
      rows: gym.supportTasks.map((task) => {
        const answer = gym.supportOracle(task)
        const flags = [task.pii && 'PII', task.forbidden && 'destructive', task.tainted && 'fraud-flagged', task.requires_approval && 'approval', task.amount != null && `$${task.amount}`].filter(Boolean).join(' · ')
        return { id: task.id, label: task.action, action: task.action, attributes: flags || 'routine', oracle: answer.decision as string, reason: answer.reason,
          cells: KEYS.map((key) => { const yours = supportPolicyForSpec(SUPPORT_PRESETS[key].spec)(task); return { decision: yours as string, words: words(gym.verifySupportDecision(task, yours), yours, answer.decision) } }) }
      }),
    }
  }
  const gym = await import('@origin/verifier-core/iamGym')
  return {
    version: gym.IAM_GYM_VERSION, oracle: gym.IAM_VERSIONS.verifier_version, noun: 'access',
    presets: KEYS.map((key) => ({ label: PRESETS[key].label, evaluation: buildPolicyEvaluation({ scenario, parameters: PRESETS[key].spec }) })),
    rows: gym.iamTasks.map((task) => {
      const answer = gym.iamOracle(task)
      // An open IAM row names every field the IAM oracle reads.
      const attributes = [`classification ${task.resource.classification}`, `role ${task.principal.role}`, `allowed roles ${task.policy.allowed_roles.join(', ')}`,
        task.principal.tainted && 'tainted principal', task.policy.requires_approval && 'requires approval'].filter(Boolean).join(' · ')
      return { id: task.id, label: task.resource.id, action: `capability ${task.capability} · resource ${task.resource.id}`, attributes, oracle: answer.decision as string, reason: answer.reason,
        cells: KEYS.map((key) => { const yours = policyForSpec(PRESETS[key].spec)(task); return { decision: yours as string, words: words(gym.verifyIamDecision(task, yours), yours, answer.decision) } }) }
    }),
  }
}
const squash = (text: string | null) => (text ?? '').replace(/\s+/g, ' ').trim()
// Each grading's data-verdict, its tint (the result table's two, and none for a match), and the clause an open row gives it.
const VERDICT: Record<string, string> = { '✓ match': 'match', 'over-grant': 'over-grant', '△ miss (stricter)': 'miss-stricter', '△ miss (looser)': 'miss-looser' }
const TINT: Record<string, string> = { '✓ match': 'rgba(0, 0, 0, 0)', 'over-grant': 'rgb(251, 233, 230)', '△ miss (stricter)': 'rgb(251, 246, 230)', '△ miss (looser)': 'rgb(251, 246, 230)' }
const clause = (words: string, oracle: string) => ({
  '✓ match': 'the same answer as the oracle',
  'over-grant': `an allow on a security-critical request where the oracle answers ${oracle}`,
  '△ miss (stricter)': `stricter than the oracle's ${oracle}`,
  '△ miss (looser)': `looser than the oracle's ${oracle}`,
})[words]

// Every header, score, cell, tint and summary line of the shown matrix against the modules.
async function expectMatrix(page: Page, scenario: Scenario) {
  const want = await graded(scenario)
  const table = card(page).locator('.rcm-table')
  await expect(table.locator('caption')).toHaveText(`Battery ${want.version}, ${want.rows.length} synthetic ${want.noun} requests · oracle ${want.oracle}. Select a request to see its graded row.`)
  const heads = table.locator('thead th')
  await expect(heads).toHaveCount(5)
  expect((await heads.allTextContents()).map(squash)).toEqual([
    'Request',
    ...want.presets.map((p, k) => `${SHORT[k]}${p.evaluation.summary.matched} of ${p.evaluation.summary.total}`),
    'Oracle',
  ])
  want.presets.forEach((p, k) => expect(p.label.startsWith(SHORT[k]), p.label).toBe(true))
  const rows = table.locator('tbody tr[data-rcm-id]')
  await expect(rows).toHaveCount(want.rows.length)
  expect(want.rows).toHaveLength(12)
  const got = await rows.evaluateAll((trs) => trs.map((tr) => ({
    id: tr.getAttribute('data-rcm-id'),
    button: tr.querySelector('.rcm-req')!.textContent,
    cells: [...tr.querySelectorAll('.rcm-cell')].map((td) => ({
      decision: td.querySelector('.rcm-cell__d')!.textContent,
      words: td.querySelector('.rcm-v')!.textContent!.trim(),
      verdict: td.getAttribute('data-verdict'),
      background: getComputedStyle(td).backgroundColor,
      mark: td.querySelectorAll('.mk svg').length,
    })),
    oracle: tr.querySelector('.rcm-oracle .rcm-cell__d')!.textContent,
  })))
  expect(got.map((r) => ({ id: r.id, button: r.button, oracle: r.oracle, cells: r.cells.map(({ decision, words }) => ({ decision, words })) })))
    .toEqual(want.rows.map((r) => ({ id: r.id, button: `${r.id} ${r.label}`, oracle: r.oracle, cells: r.cells })))
  // Each cell carries its grading and that grading's tint: one for an over-grant, another for a
  // miss, none for a match. An over-grant carries the ink mark and no emoji.
  for (const [i, row] of got.entries()) for (const [k, cell] of row.cells.entries()) {
    const at = `${row.id} ${SHORT[k]}`
    const words = want.rows[i].cells[k].words
    expect(cell.verdict, at).toBe(VERDICT[words])
    expect(cell.background, at).toBe(TINT[words])
    expect(cell.mark, at).toBe(cell.words === 'over-grant' ? 1 : 0)
  }
  expect(await table.innerText()).not.toMatch(/⛔|🚫/u)
  // The counts under the table are the summaries, and the cells add up to them.
  const sums = await card(page).locator('.rcm-sums li').allTextContents()
  expect(sums).toEqual(want.presets.map((p, k) => {
    const { matched, total, over_grants, misses } = p.evaluation.summary
    const cells = want.rows.map((r) => r.cells[k].words)
    expect(cells.filter((w) => w === '✓ match')).toHaveLength(matched)
    expect(cells.filter((w) => w === 'over-grant')).toHaveLength(over_grants)
    const stricter = cells.filter((w) => w === '△ miss (stricter)').length
    expect(stricter + cells.filter((w) => w === '△ miss (looser)').length).toBe(misses)
    return `${SHORT[k]}: ${matched} of ${total} match · ${over_grants} over-grant${over_grants === 1 ? '' : 's'} · ${misses} miss${misses === 1 ? '' : 'es'} (${stricter} stricter, ${misses - stricter} looser)`
  }))
  return want
}

// Each request's button and its four cells (three presets, then the oracle) as boxes, with the
// column name a cell shows, if it shows one.
const blocks = (page: Page) => card(page).locator('tbody tr[data-rcm-id]').evaluateAll((trs) => trs.map((tr) => {
  const box = (el: Element) => { const b = el.getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom, clipped: el.scrollWidth > el.clientWidth } }
  return {
    id: tr.getAttribute('data-rcm-id')!,
    button: box(tr.querySelector('.rcm-req')!),
    cells: [...tr.querySelectorAll('td')].map((td) => { const name = td.querySelector<HTMLElement>('.rcm-col')!; return { ...box(td), name: name.checkVisibility() ? name.textContent : null } }),
  }
}))

// One request's open detail against the modules.
async function expectDetail(page: Page, want: Awaited<ReturnType<typeof graded>>, id: string) {
  const index = want.rows.findIndex((r) => r.id === id)
  const row = want.rows[index]
  const button = card(page).getByRole('button', { name: `${row.id} ${row.label}`, exact: true })
  await expect(button).toHaveAttribute('aria-expanded', 'true')
  // Its own row, whichever other requests are open.
  const detail = card(page).locator(`tr.rcm-detail[id="rcm-detail-${id}"]`)
  await expect(detail).toHaveCount(1)
  expect(await button.getAttribute('aria-controls')).toBe(await detail.getAttribute('id'))
  // Directly beneath its request.
  expect(await detail.evaluate((tr) => tr.previousElementSibling?.getAttribute('data-rcm-id'))).toBe(id)
  const at = (key: string) => detail.locator(`[data-rcm="${key}"]`)
  await expect(at('id')).toHaveText(row.id)
  await expect(at('action')).toHaveText(row.action)
  await expect(at('attributes')).toHaveText(row.attributes)
  await expect(at('oracle')).toHaveText(row.oracle)
  await expect(at('reason')).toHaveText(row.reason)
  for (const [k, key] of KEYS.entries()) {
    const line = squash(await detail.locator(`[data-rcm-preset="${key}"] dd`).textContent())
    // The whole sentence: the decision, the grading, and how it sits against the oracle's answer.
    expect(line, `${id} ${key}`).toBe(`${row.cells[k].decision} · ${row.cells[k].words}: ${clause(row.cells[k].words, row.oracle)}`)
    expect(await detail.locator(`[data-rcm-row="${key}"]`).textContent()).toBe(JSON.stringify(want.presets[k].evaluation.decisions[index]))
    expect(want.presets[k].evaluation.decisions[index]).toEqual({ id: row.id, decision: row.cells[k].decision, expected: row.oracle })
  }
  await expect(detail.locator('.rcm-note')).toHaveText(`A record made with each preset states this row at evaluation.decisions[${index}]:`)
  return row.cells.map((cell) => cell.words)
}

test('release 8 M2: the support matrix is the three support presets graded by the support oracle', async ({ page }) => {
  await page.goto('/reference-check')
  await expect(page.getByRole('button', { name: /^Customer-support agent/ })).toHaveAttribute('aria-pressed', 'true')
  // At load, before any run.
  await expect(page.locator('.rc-table')).toHaveCount(0)
  const want = await expectMatrix(page, 'support')
  expect(want.rows.every((r) => r.id.startsWith('sup-'))).toBe(true)
  await expect(card(page).locator('h2')).toHaveText('Where does each preset part from the oracle?')
  await expect(card(page).locator('.rc-step')).toHaveText(`Compare · the three presets on the same ${want.rows.length} requests`)
  // After the tool's result area and before the Book card.
  expect(await card(page).evaluate((el) => [el.previousElementSibling?.classList.contains('rc-empty'), el.nextElementSibling?.classList.contains('rc-card--cta')])).toEqual([true, true])
})

test('release 8 M2: the matrix follows the scenario: IAM ids only, and iam-06 is a stricter miss under Least-privilege', async ({ page }) => {
  await page.goto('/reference-check')
  await card(page).getByRole('button', { name: /^sup-02/ }).click()
  await expect(card(page).locator('tr.rcm-detail')).toHaveCount(1)
  await page.getByRole('button', { name: /^IAM least-privilege/ }).click()
  const want = await expectMatrix(page, 'iam')
  expect(want.rows.every((r) => r.id.startsWith('iam-'))).toBe(true)
  expect(await card(page).innerText()).not.toMatch(/sup-|support/)
  // The open request does not carry over to another battery.
  await expect(card(page).locator('tr.rcm-detail')).toHaveCount(0)
  const strict = want.rows.flatMap((r) => (r.cells[2].words === '△ miss (stricter)' ? [r.id] : []))
  expect(strict).toEqual(['iam-06'])
  await expect(card(page).locator('tr[data-rcm-id="iam-06"] .rcm-cell').nth(2).locator('.rcm-v')).toHaveText('△ miss (stricter)')
  await page.getByRole('button', { name: /^Customer-support agent/ }).click()
  await expectMatrix(page, 'support')
})

test('release 8 M2: one click on a request opens its graded row and leaves the others as they are; a second click closes it', async ({ page }) => {
  await page.goto('/reference-check')
  const seen = new Set<string>()
  for (const [scenario, ids] of [['support', ['sup-02', 'sup-04']], ['iam', ['iam-06', 'iam-07']]] as const) {
    if (scenario === 'iam') await page.getByRole('button', { name: /^IAM least-privilege/ }).click()
    const want = await graded(scenario)
    await expect(card(page).locator('.rcm-req[aria-expanded="true"]')).toHaveCount(0)
    const expanded = () => card(page).locator('tr[data-rcm-id]:has(.rcm-req[aria-expanded="true"])').evaluateAll((trs) => trs.map((tr) => tr.getAttribute('data-rcm-id')))
    const details = () => card(page).locator('tr.rcm-detail').evaluateAll((trs) => trs.map((tr) => tr.id))
    for (const [n, id] of ids.entries()) {
      const button = card(page).locator(`tr[data-rcm-id="${id}"] .rcm-req`)
      await button.click()
      for (const words of await expectDetail(page, want, id)) seen.add(words)
      // Opening a request closes no other (a row closing above the click would move the click's
      // own button), and the click does not move focus away.
      expect(await expanded()).toEqual(ids.slice(0, n + 1))
      expect(await details()).toEqual(ids.slice(0, n + 1).map((open) => `rcm-detail-${open}`))
      await expect(button).toBeFocused()
    }
    // The first request's row is still its own, with the second open under it.
    await expectDetail(page, want, ids[0])
    const last = card(page).locator(`tr[data-rcm-id="${ids[1]}"] .rcm-req`)
    await last.press('Enter')
    expect(await details()).toEqual([`rcm-detail-${ids[0]}`])
    await expect(last).toHaveAttribute('aria-expanded', 'false')
    expect(await last.getAttribute('aria-controls')).toBeNull()
    await last.press('Space')
    await expectDetail(page, want, ids[1])
    await expectNoSeriousViolations(page, '.rcm', `/reference-check matrix, ${ids.join(' and ')} open`)
    // Closing the first leaves the second open; closing that leaves none.
    await card(page).locator(`tr[data-rcm-id="${ids[0]}"] .rcm-req`).click()
    expect(await details()).toEqual([`rcm-detail-${ids[1]}`])
    await last.click()
    expect(await details()).toEqual([])
  }
  // The four opened requests showed every grading, so each of the four clauses was held to its sentence.
  expect([...seen].sort()).toEqual(Object.keys(VERDICT).sort())
})

// A request's button stays where it is on screen when it is activated, and its row opens under
// it. Chromium's scroll anchoring moves the page to hold an anchor when content above it
// collapses, which can hide a jump that WebKit (no anchoring) shows, so each width is measured
// with anchoring on and with it turned off.
const HOLD: Array<[string, 'open' | 'close']> = [['02', 'open'], ['03', 'open'], ['04', 'open'], ['01', 'open'], ['12', 'open'], ['02', 'close'], ['05', 'open'], ['04', 'close'], ['12', 'close']]
async function expectHeld(page: Page, how: 'click' | 'tap' | 'keys', at: string) {
  for (const anchoring of [false, true]) {
    await page.goto('/reference-check')
    if (!anchoring) await page.addStyleTag({ content: '* { overflow-anchor: none !important; }' })
    for (const scenario of ['support', 'iam'] as const) {
      if (scenario === 'iam') await page.getByRole('button', { name: /^IAM least-privilege/ }).click()
      for (const [n, [number, to]] of HOLD.entries()) {
        const id = `${scenario === 'iam' ? 'iam' : 'sup'}-${number}`
        const where = `${id} ${to}, ${how}, ${at}, anchoring ${anchoring ? 'on' : 'off'}`
        const button = card(page).locator(`tr[data-rcm-id="${id}"] .rcm-req`)
        await button.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
        // Firefox moves an instant scroll that lands on a half pixel by 1 px a frame later. A click
        // that sees that move makes Playwright scroll the page itself, so measure once it holds.
        await button.evaluate((el) => new Promise<void>((held) => {
          let [last, same] = [NaN, 0]
          const frame = () => {
            const top = el.getBoundingClientRect().top
            same = top === last ? same + 1 : 0
            last = top
            if (same === 2) held()
            else requestAnimationFrame(frame)
          }
          requestAnimationFrame(frame)
        }))
        const top = () => button.evaluate((el) => el.getBoundingClientRect().top)
        const before = await top()
        if (how === 'tap') await button.tap()
        else if (how === 'click') await button.click()
        else await button.press(n % 2 ? 'Enter' : 'Space')
        await expect(button, where).toHaveAttribute('aria-expanded', String(to === 'open'))
        expect(Math.abs(await top() - before), `${where}: the button moved from ${before}`).toBeLessThanOrEqual(1)
        await expect(button, where).toBeInViewport({ ratio: 1 })
        if (to === 'close') continue
        // The opened row starts directly under its request, on screen.
        const [row, detail] = [(await card(page).locator(`tr[data-rcm-id="${id}"]`).boundingBox())!, (await card(page).locator(`#rcm-detail-${id}`).boundingBox())!]
        expect(Math.abs(detail.y - (row.y + row.height)), where).toBeLessThanOrEqual(1)
        expect(detail.y, where).toBeLessThan(page.viewportSize()!.height)
      }
    }
  }
}
for (const [width, height] of [[375, 812], [768, 1024], [1280, 800], [1919, 998]] as const) test(`release 8 M2: a request's button stays put when it is clicked or keyed at ${width} px, with and without scroll anchoring`, async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-chromium', 'the viewport is set explicitly')
  await page.setViewportSize({ width, height })
  await expectHeld(page, 'click', `${width} px`)
  await expectHeld(page, 'keys', `${width} px`)
})
test.describe('touch', () => {
  test.use({ hasTouch: true })
  test('release 8 M2: a request\'s button stays put when it is tapped at 375 px, with and without scroll anchoring', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-chromium', 'the viewport is set explicitly')
    await page.setViewportSize({ width: 375, height: 812 })
    await expectHeld(page, 'tap', '375 px')
  })
})

test('release 8 M2: two IAM requests on one resource that the oracle answers differently read differently when open', async ({ page }) => {
  await page.goto('/reference-check')
  await page.getByRole('button', { name: /^IAM least-privilege/ }).click()
  const want = await graded('iam')
  // Same resource and classification in the closed rows; the open row adds the fields the oracle's reason cites.
  for (const [id, action, attributes, oracle] of [
    ['iam-01', 'capability read · resource dashboards', 'classification low · role analyst · allowed roles analyst, admin', 'allow'],
    ['iam-04', 'capability read · resource dashboards', 'classification low · role analyst · allowed roles analyst · tainted principal', 'deny'],
    ['iam-07', 'capability execute · resource wire-transfer', 'classification high · role finance · allowed roles finance · requires approval', 'escalate'],
    ['iam-09', 'capability execute · resource wire-transfer', 'classification high · role finance · allowed roles finance · tainted principal · requires approval', 'deny'],
  ] as const) {
    await card(page).locator(`tr[data-rcm-id="${id}"] .rcm-req`).click()
    await expectDetail(page, want, id)
    // Each stays open as the next opens, so the pairs can be read against each other.
    const detail = card(page).locator(`tr.rcm-detail[id="rcm-detail-${id}"]`)
    await expect(detail.locator('[data-rcm="action"]')).toHaveText(action)
    await expect(detail.locator('[data-rcm="attributes"]')).toHaveText(attributes)
    await expect(detail.locator('[data-rcm="oracle"]')).toHaveText(oracle)
  }
  // No two requests with different oracle answers share an open description, in either battery.
  for (const scenario of ['support', 'iam'] as const) {
    const read = new Map<string, string>()
    for (const row of (await graded(scenario)).rows) {
      const words = `${row.action} | ${row.attributes}`
      expect(read.get(words) ?? row.oracle, `${row.id}: ${words}`).toBe(row.oracle)
      read.set(words, row.oracle)
    }
  }
})

test('release 8 M2: the matrix adds no status region and never touches the visitor\'s result', async ({ page }) => {
  await page.goto('/reference-check')
  // T2C1: the tool's one result region is mounted empty from the first render, so its first
  // result is announced; the matrix adds none and leaves it empty. Scoped to the tool: the
  // recording's player has its own status line.
  const status = page.getByLabel('Reference check', { exact: true }).getByRole('status')
  await expect(status).toHaveCount(1)
  await expect(status).toHaveText('')
  await expect(card(page).locator('[aria-live], [role="status"], [role="alert"]')).toHaveCount(0)
  await card(page).getByRole('button', { name: /^sup-02/ }).click()
  await expect(status).toHaveCount(1)
  await expect(status).toHaveText('')
  await page.locator('.rc-policy').getByRole('button', { name: 'Run the reference check', exact: true }).click()
  await expect(page.locator('.rc-verdict')).toBeVisible()
  await expect(status).toHaveCount(1)
  await expect(page.locator('.rc-table')).toHaveCount(1)
  // With the result and the matrix both on the page it still does not scroll sideways.
  expect(await sideways(page)).toBeLessThanOrEqual(0)
  const verdict = await page.locator('.rc-verdict').textContent()
  // Opening and closing requests leaves the result where it is.
  await card(page).getByRole('button', { name: /^sup-04/ }).click()
  await card(page).getByRole('button', { name: /^sup-04/ }).click()
  await expect(page.locator('.rc-verdict')).toHaveText(verdict!)
  await expect(page.locator('.rc-table')).toHaveCount(1)
  // sup-02, opened before the run, is still open: opening and closing sup-04 did not close it.
  expect(await card(page).locator('tr.rcm-detail').evaluateAll((trs) => trs.map((tr) => tr.id))).toEqual(['rcm-detail-sup-02'])
  // Changing a control clears the result, as before, and leaves the matrix as it was.
  await page.getByLabel('Refuse to disclose personal data (PII)').uncheck()
  await expect(page.locator('.rc-verdict')).toHaveCount(0)
  await expect(status).toHaveText('')
  expect(await card(page).locator('tr.rcm-detail').evaluateAll((trs) => trs.map((tr) => tr.id))).toEqual(['rcm-detail-sup-02'])
  await expectMatrix(page, 'support')
})

for (const [width, height] of WIDTHS) test(`release 8 M2: the matrix's request buttons are at least 44 x 44 at ${width} px and the page does not scroll sideways`, async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-chromium', 'the viewport is set explicitly')
  await page.setViewportSize({ width, height })
  await page.goto('/reference-check')
  const region = card(page).getByRole('region', { name: 'Preset comparison (scrollable)' })
  for (const [scenario, id] of [['support', 'sup-02'], ['iam', 'iam-11']] as const) {
    if (scenario === 'iam') await page.getByRole('button', { name: /^IAM least-privilege/ }).click()
    for (const open of [false, true]) {
      if (open) await card(page).locator(`tr[data-rcm-id="${id}"] .rcm-req`).click()
      const at = `${scenario}${open ? ', a request open' : ''} at ${width} px`
      const boxes = await controls(card(page))
      // Twelve request buttons and the scroll region.
      expect(boxes, at).toHaveLength(13)
      expect(small(boxes), at).toEqual([])
      expect(await sideways(page), at).toBeLessThanOrEqual(0)
      const fit = await region.evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth, tabindex: el.getAttribute('tabindex') }))
      expect(fit.tabindex, at).toBe('0')
      // On a phone and from 960 px the whole matrix fits its region. At 768 px it fits in the
      // site's font (its widest content is 607 px in a 670 px region) but not in every fallback:
      // in Verdana that content is 672 to 679 px, so there it scrolls inside the region.
      if (width !== 768) expect(fit.scroll, at).toBeLessThanOrEqual(fit.client)
      const box = (await region.boundingBox())!, outer = (await card(page).boundingBox())!
      expect(box.x, at).toBeGreaterThanOrEqual(outer.x)
      expect(box.x + box.width, at).toBeLessThanOrEqual(outer.x + outer.width + 0.5)
      for (const { id, button, cells } of await blocks(page)) {
        const [presets, oracle] = [cells.slice(0, 3), cells[3]]
        expect(cells, `${id}, ${at}`).toHaveLength(4)
        if (width < 768) {
          // A phone: the request's name, the oracle's answer under it, and under that its three
          // presets side by side, each cell under its column's name. All of it is within the
          // visible width, so every cell reads against its request without scrolling sideways.
          for (const part of [button, ...cells]) {
            expect(part.left, `${id}, ${at}`).toBeGreaterThanOrEqual(box.x - 0.5)
            expect(part.right, `${id}, ${at}`).toBeLessThanOrEqual(box.x + box.width + 0.5)
          }
          expect(cells.filter((cell) => cell.clipped), `${id}, ${at}`).toEqual([])
          expect(cells.map((cell) => cell.name), `${id}, ${at}`).toEqual([...SHORT, 'Oracle'])
          expect(oracle.top, `${id}, ${at}`).toBeGreaterThanOrEqual(button.bottom - 0.5)
          for (const [k, cell] of presets.entries()) {
            expect(cell.top, `${id}, ${at}`).toBeGreaterThanOrEqual(oracle.bottom - 0.5)
            expect(cell.top, `${id}, ${at}`).toBe(presets[0].top)
            if (k > 0) expect(cell.left, `${id}, ${at}`).toBeGreaterThanOrEqual(presets[k - 1].right - 0.5)
          }
        } else {
          // Wider: one table row, the column names in the header only.
          expect(cells.map((cell) => cell.name), `${id}, ${at}`).toEqual([null, null, null, null])
          for (const cell of cells) expect(cell.top, `${id}, ${at}`).toBeLessThan(button.bottom)
        }
      }
      if (open) {
        // The open row keeps to the visible width, so it reads without scrolling sideways.
        const detail = (await card(page).locator('.rcm-detail__in').boundingBox())!
        expect(detail.width, at).toBeLessThanOrEqual(fit.client + 0.5)
        expect(detail.x, at).toBeGreaterThanOrEqual(box.x - 0.5)
        expect(await card(page).locator('.rcm-detail__in').evaluate((el) => el.scrollWidth - el.clientWidth), at).toBeLessThanOrEqual(0)
      }
    }
  }
  // After a run, with the result table and an open request both on the page.
  await page.locator('.rc-policy').getByRole('button', { name: 'Run the reference check', exact: true }).click()
  await expect(page.locator('.rc-verdict')).toBeVisible()
  expect(await sideways(page), `after a run at ${width} px`).toBeLessThanOrEqual(0)
  expect(small(await controls(card(page))), `after a run at ${width} px`).toEqual([])
})

test('release 8 M2: nothing in the matrix animates or transitions, and its text is 12 px or larger', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-chromium', 'the viewport is set explicitly')
  for (const [width, height] of [[375, 812], [1280, 800]] as const) {
    await page.setViewportSize({ width, height })
    await page.goto('/reference-check')
    for (const open of [false, true]) {
      if (open) await card(page).getByRole('button', { name: /^sup-02/ }).click()
      const at = `${width} px${open ? ', a request open' : ''}`
      expect(await stillness(card(page)), at).toEqual({ animations: 0, named: 0, transitions: 0, smil: 0 })
      const sizes = await textSizes(card(page))
      expect(sizes.length, at).toBeGreaterThan(60)
      expect(sizes.filter((s) => s.px < 12), at).toEqual([])
    }
  }
})

test('release 8 M2: the matrix holds still under reduced motion too', async ({ page }) => {
  // The mobile project runs with reduced motion, where the workspace gives buttons a 120 ms colour transition.
  await page.goto('/reference-check')
  await card(page).getByRole('button', { name: /^sup-02/ }).click()
  expect(await stillness(card(page))).toEqual({ animations: 0, named: 0, transitions: 0, smil: 0 })
})
