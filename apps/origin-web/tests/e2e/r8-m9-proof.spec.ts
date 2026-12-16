import { test, expect, type Page } from '@playwright/test'
import { execFileSync, execSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { createHash } from 'node:crypto'
import { verifyArtifact } from '../../src/verify/detect.mjs'

// Release 8, M9.4, M9.5 and W01: the /proof commands run where the page says to run them, the
// "Not earned yet" rung is drawn unfilled, and a re-chained TR-A002 copy is not the published one.

const APP = process.cwd()
const REPO = join(APP, '..', '..')

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'mobile-chromium', 'the viewport is set explicitly; one desktop project is enough')
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    return ['localhost', '127.0.0.1'].includes(url.hostname) && !url.pathname.startsWith('/api/') ? route.continue() : route.abort('blockedbyclient')
  })
})

async function recordClipboard(page: Page) {
  await page.addInitScript(() => {
    const writes: string[] = []
    Object.defineProperty(window, '__writes', { value: writes })
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (text: string) => (writes.push(text), Promise.resolve()) } })
  })
}

test('M9.4: the /proof Copy command runs from the root of a fresh checkout with Node alone', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await recordClipboard(page)
  await page.goto('/proof')
  const button = page.locator('.tr2-verify__row .tr2-verify__copy')
  // The spoken name starts with the visible words (WCAG 2.5.3).
  const visible = (await button.textContent())!.trim()
  expect(await button.getAttribute('aria-label')).toMatch(new RegExp(`^${visible}\\b`))
  await button.click()
  await expect(button).toHaveText('Copied ✓')
  const [copied] = await page.evaluate(() => (window as unknown as { __writes: string[] }).__writes)
  // The copied text is the command the block documents, on a line of its own.
  const block = (await page.locator('.tr2-verify pre').textContent())!
  expect(block.split('\n').map((line) => line.trim())).toContain(copied)

  // A fresh checkout holds the tracked files only: no node_modules, no build. The command reads
  // the script and the two published files, so those are what it needs.
  const root = mkdtempSync(join(tmpdir(), 'm9-clone-'))
  try {
    for (const file of ['package.json', 'apps/origin-web/scripts/verify-tr-a002.mjs', 'apps/origin-web/public/proof/tr-a002.json', 'apps/origin-web/public/proof/tr-a002-summary.json']) {
      mkdirSync(dirname(join(root, file)), { recursive: true })
      copyFileSync(join(REPO, file), join(root, file))
    }
    // Node alone: the only directory on PATH is the one holding this node binary.
    const out = execSync(copied, { cwd: root, encoding: 'utf8', env: { PATH: dirname(process.execPath) } })
    expect(out).toContain('ALL CHECKS PASSED')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('M9.4: npm run proof:verify passes at the repository root', () => {
  const out = execSync('npm run proof:verify', { cwd: REPO, encoding: 'utf8' })
  expect(out).toContain('ALL CHECKS PASSED')
})

test('M9.4: the Copy command label sits at least 8 px inside its border at 375 px', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/proof')
  const gaps = await page.locator('.tr2-verify__row .tr2-verify__copy').evaluate((button) => {
    const box = button.getBoundingClientRect()
    const range = document.createRange()
    range.selectNodeContents(button)
    const text = range.getBoundingClientRect()
    return { left: text.left - box.left, right: box.right - text.right }
  })
  expect(gaps.left).toBeGreaterThanOrEqual(8)
  expect(gaps.right).toBeGreaterThanOrEqual(8)
})

for (const width of [320, 375, 1280]) test(`M9.4: pressing Copy command at ${width} px moves nothing below it`, async ({ page }) => {
  await page.setViewportSize({ width, height: 812 })
  await recordClipboard(page)
  await page.goto('/proof')
  const row = page.locator('.tr2-verify__row')
  // The row, what follows it, and the whole of main: WebKit drew "Copied ✓" 0.22 px taller at 1280 px.
  const measure = () => row.evaluate((el) => [el.getBoundingClientRect().height, el.nextElementSibling!.getBoundingClientRect().top + scrollY, document.querySelector('main')!.getBoundingClientRect().height])
  const before = await measure()
  await row.locator('button').click()
  await expect(row.locator('button')).toHaveText('Copied ✓')
  const after = await measure()
  // Sub-pixel noise from re-layout (Firefox reports 0.0004 px) is not a move.
  after.forEach((value, i) => expect(Math.abs(value - before[i])).toBeLessThan(0.01))
})

// The failure path too: a rejected writeText, and no Clipboard API with execCommand refusing.
// Neither may widen the button into the row's label or move anything below the row.
const FAILURES = {
  rejected: () => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new Error('denied')) } }),
  unavailable: () => { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined }); document.execCommand = () => false },
}
for (const [kind, script] of Object.entries(FAILURES)) for (const width of [320, 360, 375, 1280]) test(`M9.4: a Copy command that fails (${kind}) at ${width} px squeezes and moves nothing`, async ({ page }) => {
  await page.setViewportSize({ width, height: 812 })
  await page.addInitScript(script)
  await page.goto('/proof')
  const row = page.locator('.tr2-verify__row')
  const button = row.locator('button')
  const measure = () => row.evaluate((el) => {
    const [label, btn] = [el.querySelector('.tr2-verify__lbl')!, el.querySelector('button')!].map((n) => n.getBoundingClientRect())
    return [el.getBoundingClientRect().height, label.width, label.height, btn.width, el.nextElementSibling!.getBoundingClientRect().top + scrollY, document.querySelector('main')!.getBoundingClientRect().height]
  })
  const before = await measure()
  await button.click()
  // Measure while the failure label shows (it returns after 2.2 s).
  await expect(button).not.toHaveText('Copy command')
  const after = await measure()
  await expect(button).toHaveText('Copy failed')
  // The spoken message still says what to do instead.
  await expect(page.locator('#copy-status')).toHaveText(/select the command/)
  after.forEach((value, i) => expect(Math.abs(value - before[i]), `measure ${i}`).toBeLessThan(0.01))
  // The label inside the held box keeps its padding.
  const gaps = await button.evaluate((el) => {
    const box = el.getBoundingClientRect()
    const range = document.createRange()
    range.selectNodeContents(el)
    const text = range.getBoundingClientRect()
    return [text.left - box.left, box.right - text.right]
  })
  gaps.forEach((gap) => expect(gap).toBeGreaterThanOrEqual(8))
})

// The same page handler holds Copy address, which sits inline in a sentence: a failed copy may not
// widen it, reflow its line or move anything below it.
for (const width of [360, 375, 1280]) test(`M9.4: a Copy address that fails at ${width} px moves nothing`, async ({ page }) => {
  await page.setViewportSize({ width, height: 812 })
  await page.addInitScript(FAILURES.rejected)
  await page.goto('/proof')
  const button = page.getByRole('button', { name: 'Copy address' })
  await button.scrollIntoViewIfNeeded()
  const measure = () => button.evaluate((btn) => {
    const line = btn.closest('p')!
    return [btn.getBoundingClientRect().width, line.getBoundingClientRect().height, line.nextElementSibling!.getBoundingClientRect().top + scrollY, document.querySelector('main')!.getBoundingClientRect().height]
  })
  const before = await measure()
  await button.click()
  await expect(button).not.toHaveText('Copy address')
  const after = await measure()
  await expect(button).toHaveText('Copy failed')
  await expect(page.locator('#copy-status')).toHaveText('Copy unavailable — select the address')
  after.forEach((value, i) => expect(Math.abs(value - before[i]), `measure ${i}`).toBeLessThan(0.01))
})

// A keyboard press keeps focus on the button on every path, including the fallback that selects
// a temporary textarea (selecting it moves focus there, and removing it drops focus to the body).
for (const [kind, script] of Object.entries({ ...FAILURES, copied: () => { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined }); document.execCommand = () => true } })) for (const key of ['Enter', 'Space']) test(`M9.4: ${key} on Copy command (${kind}) leaves focus on the button`, async ({ page }) => {
  await page.addInitScript(script)
  await page.goto('/proof')
  const button = page.locator('.tr2-verify__row button')
  await button.focus()
  await page.keyboard.press(key)
  await expect(button).not.toHaveText('Copy command')
  await expect(button).toBeFocused()
})

// Each bench page prints the --check command beside its JSON link, and the line the command prints.
const BENCHES = [
  { route: '/over-grant', json: '/trust/over-grant-bench.json', script: 'overgrant-bench.mjs' },
  { route: '/security', json: '/trust/over-grant-bench.json', script: 'overgrant-bench.mjs' },
  { route: '/foundry', json: '/trust/floor-gate-bench.json', script: 'floor-gate-bench.mjs' },
  { route: '/foundry', json: '/trust/fleet-verify-bench.json', script: 'fleet-bench.mjs' },
]
for (const { route, json, script } of BENCHES) test(`M9.4: ${route} prints the re-check command beside ${json}`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto(route)
  const command = `node apps/origin-web/scripts/${script} --check`
  const printed = execFileSync(process.execPath, [`apps/origin-web/scripts/${script}`, '--check'], { cwd: REPO, encoding: 'utf8' }).trim().split('\n').pop()!
  expect(printed).toMatch(/artifact matches source/)
  const note = page.locator('[data-bench-check]').filter({ hasText: command })
  await expect(note).toHaveCount(1)
  await expect(note).toBeVisible()
  await expect(note).toContainText(printed)
  await expect(note).toContainText('npm ci')
  // Beside the link: the note follows the element that holds the link.
  expect(await note.evaluate((el, href) => Boolean(el.previousElementSibling?.matches(`a[href="${href}"], :has(a[href="${href}"])`)), json)).toBe(true)
})

// A bench command wraps only at a space or after a slash, never inside a word or an option.
// /proof's static block marks its three command lines .tr2-verify__cmd.
const COMMANDS = { '/security': '[data-bench-check] code', '/over-grant': '[data-bench-check] code', '/foundry': '[data-bench-check] code', '/proof': '.tr2-verify__cmd' }
for (const [route, selector] of Object.entries(COMMANDS)) test(`M9.4: the re-check commands on ${route} break only at a space or after a slash at 375 px`, async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto(route)
  await page.waitForLoadState('networkidle')
  const codes = page.locator(selector)
  if (route === '/proof') await expect(codes).toHaveCount(3)
  await expect(codes.first()).toBeVisible()
  const bad = await codes.evaluateAll((els) => els.flatMap((code) => {
    const text = code.textContent!
    const walker = document.createTreeWalker(code, NodeFilter.SHOW_TEXT)
    // Each drawn character in reading order, with its top and whether a space (drawn or collapsed
    // at the line end) came just before it.
    const breaks: string[] = []
    let last: { ch: string; top: number } | null = null
    let spaced = false
    for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
      for (let i = 0; i < node.data.length; i++) {
        const ch = node.data[i]
        if (/\s/.test(ch)) { spaced = true; continue }
        const range = document.createRange()
        range.setStart(node, i)
        range.setEnd(node, i + 1)
        const rect = [...range.getClientRects()].find((r) => r.width > 0)
        if (!rect) continue
        const top = Math.round(rect.top)
        if (last && top !== last.top && !spaced && last.ch !== '/') breaks.push(`${text}: "${last.ch}|${ch}"`)
        last = { ch, top }
        spaced = false
      }
    }
    return breaks
  }))
  expect(bad).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
})

// Readable text on /proof is at least 12 px at 360 px, the rung badges included.
test('M9.5: every line of text in /proof main is at least 12 px at 360 px', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 })
  await page.goto('/proof')
  await page.waitForLoadState('networkidle')
  const small = await page.evaluate(() => {
    const out: string[] = []
    const walker = document.createTreeWalker(document.querySelector('main')!, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
      const el = node.parentElement!
      if (!node.data.trim() || el.closest('[hidden], [aria-hidden="true"], details:not([open]), .sr-only')) continue
      const range = document.createRange()
      range.selectNodeContents(node)
      if (!range.getBoundingClientRect().width) continue
      const size = parseFloat(getComputedStyle(el).fontSize)
      if (size < 12) out.push(`${size}px "${node.data.trim().slice(0, 30)}" (.${el.className})`)
    }
    return out
  })
  expect(small).toEqual([])
})

test('M9.4: the dated proof files are byte-identical to HEAD', () => {
  expect(execSync('git status --porcelain -- public/proof public/trust', { cwd: APP, encoding: 'utf8' })).toBe('')
})

// M9.5: "Not earned yet" is the unfilled, dashed state.
const luminance = (rgb: string) => {
  const [r, g, b] = rgb.match(/\d+(\.\d+)?/g)!.slice(0, 3).map(Number).map((c) => c / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
for (const width of [1440, 375]) test(`M9.5: the "Not earned yet" rung badge is unfilled and dashed at ${width} px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 })
  await page.goto('/proof')
  const style = (selector: string) => page.locator(selector).first().evaluate((el) => {
    const s = getComputedStyle(el)
    // The ground the badge sits on: the first ancestor with a painted background.
    let ground = 'rgb(255, 255, 255)'
    for (let node = el.parentElement; node; node = node.parentElement) {
      const bg = getComputedStyle(node).backgroundColor
      if (bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') { ground = bg; break }
    }
    return { background: s.backgroundColor, color: s.color, border: s.borderTopStyle, ground }
  })
  const now = await style('.rungs .rung__badge--now')
  const soon = await style('.rungs .rung__badge--soon')
  await expect(page.locator('.rungs .rung__badge--soon')).toHaveText('Not earned yet')
  expect(soon.background).not.toBe(now.background)
  expect(soon.color).not.toBe(now.color)
  expect(soon.background).toBe('rgba(0, 0, 0, 0)')
  expect(soon.border).toBe('dashed')
  const [hi, lo] = [luminance(soon.ground), luminance(soon.color)].sort((a, b) => b - a)
  expect((hi + 0.05) / (lo + 0.05)).toBeGreaterThanOrEqual(4.5)
})

test('M9.5: the shared editorial stylesheet and the legal pages are unchanged', () => {
  expect(execSync('git status --porcelain -- public/editorial.css public/legal', { cwd: APP, encoding: 'utf8' })).toBe('')
})

// W01: a re-chained copy of TR-A002 is VOID under every name that reads as TR-A002.
const PUBLISHED = JSON.parse(readFileSync(join(APP, 'public', 'proof', 'tr-a002.json'), 'utf8'))
const canonical = (value: unknown): string => {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']'
  if (value && typeof value === 'object') return '{' + Object.keys(value).sort().map((k) => JSON.stringify(k) + ':' + canonical((value as Record<string, unknown>)[k])).join(',') + '}'
  return JSON.stringify(value)
}
const sha256 = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex')
function rechained(artifact: string) {
  const trace = JSON.parse(JSON.stringify(PUBLISHED))
  trace.artifact = artifact
  trace.events[0].side_effect.amount_usd = 481
  let prev = '0'.repeat(64)
  for (const event of trace.events) {
    delete event.event_hash
    event.prev_hash = prev
    if (event.action === 'evidence.digest_sealed') event.chain_root = prev
    event.event_hash = sha256(canonical(event))
    prev = event.event_hash
  }
  trace.final_digest = prev
  trace.log_digest = sha256(canonical(trace.events.map((e: { event_hash: string }) => e.event_hash)))
  return trace
}
const NAMES = ['TR-A002', 'TR-A002 ', 'TR‑A002', 'tr-a002', 'TR​-A002']

test('W01: /verify reads a re-chained TR-A002 copy as VOID, with no code and both digest prefixes, under every name', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/verify')
  const box = page.getByLabel('Artifact JSON', { exact: true })
  for (const name of NAMES) {
    const forged = rechained(name)
    const expected = await verifyArtifact(forged)
    expect(expected.verdict, JSON.stringify(name)).toBe('VOID')
    expect(expected.code, JSON.stringify(name)).toBeNull()
    await box.fill(JSON.stringify(forged, null, 2))
    await page.getByRole('button', { name: 'Verify', exact: true }).click()
    const result = page.locator('.vfy-result')
    await expect(result.locator('.vfy-verdict b'), JSON.stringify(name)).toHaveText('VOID')
    await expect(result.locator('.vfy-verdict'), JSON.stringify(name)).not.toContainText(/code \d/)
    await expect(result, JSON.stringify(name)).toContainText(forged.final_digest.slice(0, 12))
    await expect(result, JSON.stringify(name)).toContainText(PUBLISHED.final_digest.slice(0, 12))
  }
  await box.fill(JSON.stringify(PUBLISHED, null, 2))
  await page.getByRole('button', { name: 'Verify', exact: true }).click()
  const result = page.locator('.vfy-result')
  await expect(result.locator('.vfy-verdict b')).toHaveText('VALID')
  await expect(result.locator('.vfy-verdict')).toContainText('code 0')
})
