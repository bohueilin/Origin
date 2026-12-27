import { test, expect, type Page, type Request } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { readFile } from 'node:fs/promises'
import { verifyArtifact } from '../../src/verify/detect.mjs'
import { replayPolicyEvaluation } from '@origin/verifier-core/policyEvaluation'
import { decodeArtifact } from '../../src/shared/shareLink'

// Release 8, M8 — a record that arrives in a /verify#a= link.
//
// M8.1  The arrival bar sits in the first viewport with one "Verify this record" button; one
//       press runs the page's verifier and moves focus to the result. The verdict word and the
//       counts are held to verifyArtifact and replayPolicyEvaluation run here in Node on the
//       record the page holds. Every "4 of 12" in that viewport is labelled as an example.
// M8.2  The Re-verify links on the three Labs pages carry their signed record the same way.

const SIZES = [[375, 812], [1280, 800]] as const
const EXAMPLE = 'Example, not the record in your link'
// Every request the page makes, third-party ones included (the route below aborts those after they
// are seen, so the analytics script never loads: tagLeaks checks what its beacon would carry).
const requests: Request[] = []

test.beforeEach(async ({ page }) => {
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    return ['localhost', '127.0.0.1'].includes(url.hostname) && !url.pathname.startsWith('/api/')
      ? route.continue() : route.abort('blockedbyclient')
  })
  page.on('request', (request) => requests.push(request))
})

async function referenceLink(page: Page) {
  await page.goto('/reference-check')
  await page.getByRole('button', { name: 'Run the reference check', exact: true }).click()
  const link = page.getByRole('link', { name: /^Re-verify it on \/verify/ })
  await expect(link).toHaveAttribute('href', /^\/verify#a=[A-Za-z0-9_-]+$/)
  return link
}

// The route above aborts the analytics script itself, so its beacon is never made. What that
// beacon would carry comes from the tag's inputs on this page: every dataLayer entry (its
// page_location among them), the address and the referrer. None may hold the fragment.
async function tagLeaks(page: Page, needle: string) {
  return page.evaluate((n) => {
    const w = window as unknown as { dataLayer?: ArrayLike<unknown>[] }
    const config = [...(w.dataLayer ?? [])].map((e) => [...e]).find((e) => e[0] === 'config')
    const inputs = {
      dataLayer: JSON.stringify([...(w.dataLayer ?? [])].map((e) => [...e])),
      address: location.href,
      referrer: document.referrer,
    }
    const leaks = Object.entries(inputs).filter(([, v]) => v.includes(n)).map(([k]) => k)
    if (!config || String((config[2] as { page_location?: string })?.page_location ?? '#').includes('#')) leaks.push('config page_location')
    return leaks
  }, needle)
}

// The bar's box, the Verify control's box, and every "4 of 12" on the page (the acceptance asks for
// the first viewport; the whole page is stricter) with whether its card shows the example label. Waits for the React root to replace its skeleton.
async function firstScreen(page: Page) {
  await expect(page.locator('#verify-root .skel')).toHaveCount(0)
  return page.evaluate((label) => {
    const box = (el: Element | null) => {
      if (!el) return null
      const r = el.getBoundingClientRect()
      return { top: r.top, bottom: r.bottom, width: r.width, height: r.height, text: (el.textContent ?? '').replace(/\s+/g, ' ').trim() }
    }
    const leaves = [...document.querySelectorAll('main *')].filter((el) =>
      el.textContent?.includes('4 of 12') && ![...el.children].some((c) => c.textContent?.includes('4 of 12')) && el.getBoundingClientRect().height > 0)
    const labelled = (el: Element) => [...(el.closest('figure, section')?.querySelectorAll('*') ?? [])]
      .some((n) => n.textContent?.trim() === label && n.getBoundingClientRect().height > 0 && getComputedStyle(n).visibility !== 'hidden')
    // The filled bar's own height, without the box verify.html reserves before the app fills it.
    const bar = document.querySelector<HTMLElement>('#vfy-arrival')
    let natural = 0
    if (bar) { bar.style.minHeight = '0'; natural = bar.getBoundingClientRect().height; bar.style.minHeight = '' }
    return {
      natural,
      specimenY: document.querySelector('#vfy-spec')!.getBoundingClientRect().top + scrollY,
      scrollY,
      height: innerHeight,
      hash: location.hash,
      bar: box(document.querySelector('#vfy-arrival')),
      button: box([...document.querySelectorAll('#vfy-arrival button')].find((b) => b.textContent === 'Verify this record') ?? null),
      fours: leaves.map((el) => ({ text: (el.textContent ?? '').trim(), labelled: labelled(el) })),
    }
  }, EXAMPLE)
}

for (const [width, height] of SIZES) {
  test(`M8.1 at ${width}x${height}: the record from /reference-check arrives in a bar and one press checks it`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    const link = await referenceLink(page)
    const fragment = (await link.getAttribute('href'))!.slice('/verify#a='.length)
    const handOff = requests.length
    await link.click()
    await page.waitForURL('**/verify')

    const first = await firstScreen(page)
    expect(first.scrollY).toBe(0)
    expect(first.hash).toBe('')
    expect(first.bar?.text).toContain('A record arrived in this link. This record was not uploaded. Not checked yet.')
    expect(first.bar!.top).toBeGreaterThanOrEqual(0)
    expect(first.bar!.bottom).toBeLessThanOrEqual(first.height)
    // The reserved box holds the filled bar, so filling it moved nothing.
    expect(first.natural).toBeLessThanOrEqual(first.bar!.height)
    expect(first.button!.width).toBeGreaterThanOrEqual(44)
    expect(first.button!.height).toBeGreaterThanOrEqual(44)
    expect(first.button!.bottom).toBeLessThanOrEqual(first.height)
    expect(first.fours.length).toBeGreaterThan(0)
    expect(first.fours.filter((f) => !f.labelled)).toEqual([])
    await expect(page.getByText('Loaded from a shared link. Nothing was uploaded — the artifact travelled in the URL fragment.')).toBeVisible()

    // What the verifier says about this exact record, computed here.
    const record = JSON.parse(await page.getByLabel('Artifact JSON', { exact: true }).inputValue())
    const expected = await verifyArtifact(record, { now: new Date().toISOString() })
    const replay = replayPolicyEvaluation(record)
    if (replay.status !== 'match') throw new Error('replay did not match')
    expect(expected.verdict).toBe('UNTRUSTED')

    await page.locator('#vfy-arrival').getByRole('button', { name: 'Verify this record', exact: true }).press('Enter')
    const verdict = page.locator('.vfy-verdict b')
    await expect(verdict).toHaveText(expected.verdict)
    await expect(page.locator('.vfy-score__lead b')).toHaveText(`${replay.summary.matched} of ${replay.summary.total}`)
    expect(`${replay.summary.matched} of ${replay.summary.total}`).toBe('12 of 12')
    await expect.poll(() => page.evaluate(() => {
      const active = document.activeElement
      const r = document.querySelector('.vfy-verdict')!.getBoundingClientRect()
      return {
        body: active === document.body,
        holds: !!active?.contains(document.querySelector('.vfy-verdict')) && !!active?.contains(document.querySelector('.vfy-score')),
        inView: r.bottom > 0 && r.top < innerHeight,
      }
    })).toEqual({ body: false, holds: true, inView: true })
    await expect(page.locator('#vfy-arrival')).toContainText('A record arrived in this link. This record was not uploaded. Checked below.')
    // Nothing above the result changed height on the press.
    const after = await page.evaluate(() => ({
      bar: document.querySelector('#vfy-arrival')!.getBoundingClientRect().height,
      specimenY: document.querySelector('#vfy-spec')!.getBoundingClientRect().top + scrollY,
    }))
    // Within half a pixel: Firefox reports the scrolled position with sub-pixel noise.
    expect(Math.abs(after.bar - first.bar!.height)).toBeLessThan(0.5)
    expect(Math.abs(after.specimenY - first.specimenY)).toBeLessThan(0.5)
    expect(await tagLeaks(page, fragment.slice(0, 32))).toEqual([])

    // W23: Back then Forward brings no fragment back to the address bar.
    await page.goBack()
    await page.waitForURL('**/reference-check')
    await page.goForward()
    await page.waitForURL('**/verify')
    expect(await page.evaluate(() => location.hash)).toBe('')
    // No request since the hand-off carries the fragment, or its first 32 characters, in its URL, body or Referer.
    const needle = fragment.slice(0, 32)
    const leaks: string[] = []
    for (const request of requests.slice(handOff)) {
      const carried = { url: request.url(), body: request.postData() ?? '', referer: (await request.headerValue('referer')) ?? '' }
      for (const [where, value] of Object.entries(carried)) if (value.includes(needle)) leaks.push(`${where} of ${request.url()}`)
    }
    expect(leaks).toEqual([])
  })

  test(`M8.1 at ${width}x${height}: a damaged link says so in the first viewport`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    const link = await referenceLink(page)
    const href = (await link.getAttribute('href'))!
    await page.goto(href.slice(0, Math.floor(href.length / 2)))
    const first = await firstScreen(page)
    expect(first.hash).toBe('')
    expect(first.bar?.text).toBe('That shared link could not be decoded. Paste the artifact itself below.')
    expect(first.bar!.top).toBeGreaterThanOrEqual(0)
    expect(first.bar!.bottom).toBeLessThanOrEqual(first.height)
    expect(first.natural).toBeLessThanOrEqual(first.bar!.height)
    expect(first.button).toBeNull()
    // No record was decoded, so the one-click panel claims no link record; the hero's label is
    // placed before the first paint, before decoding, and stays (wording recorded for the owner).
    await expect(page.locator('.vfi .vfy-example-tag')).toHaveCount(0)
    await expect(page.locator('#vfy-spec .vfy-example-tag')).toBeVisible()
  })
}

// A link opened in a tab that already shows /verify is a same-document navigation: no new page
// load reads the fragment. It must arrive as it does from a fresh load.
test('M8.1: a /verify#a= link opened in a tab already on /verify arrives in the bar', async ({ page }) => {
  const href = (await (await referenceLink(page)).getAttribute('href'))!
  const fragment = href.slice('/verify#a='.length)
  await page.goto('/verify')
  await expect(page.locator('#verify-root .skel')).toHaveCount(0)
  // A reader part-way down the page: the bar must still be where they look.
  await page.evaluate(() => scrollTo({ top: 1500, behavior: 'instant' }))
  const opened = requests.length
  await page.goto(href)
  await expect(page.locator('#vfy-arrival')).toContainText('A record arrived in this link. This record was not uploaded. Not checked yet.')
  await expect(page.getByText('Loaded from a shared link. Nothing was uploaded — the artifact travelled in the URL fragment.')).toBeVisible()
  // The box holds the record the link carries, decoded here with the page's own codec.
  expect(JSON.parse(await page.getByLabel('Artifact JSON', { exact: true }).inputValue())).toEqual(decodeArtifact(fragment))
  expect(await page.evaluate(() => ({ hash: location.hash, scrollY }))).toEqual({ hash: '', scrollY: 0 })
  const needle = fragment.slice(0, 32)
  expect(await tagLeaks(page, needle)).toEqual([])
  const leaks: string[] = []
  for (const request of requests.slice(opened)) {
    const carried = { url: request.url(), body: request.postData() ?? '', referer: (await request.headerValue('referer')) ?? '' }
    for (const [where, value] of Object.entries(carried)) if (value.includes(needle)) leaks.push(`${where} of ${request.url()}`)
  }
  expect(leaks).toEqual([])
})

// The phone box is reserved by verify.html before the app fills it; the narrowest phones wrap most.
for (const width of [320, 360]) {
  test(`M8.1 at ${width}px: the filled arrival bar fits its reserved box`, async ({ page }) => {
    await page.setViewportSize({ width, height: 640 })
    await (await referenceLink(page)).click()
    await page.waitForURL('**/verify')
    const first = await firstScreen(page)
    expect(first.natural).toBeLessThanOrEqual(first.bar!.height)
    expect(first.bar!.top).toBeGreaterThanOrEqual(0)
    expect(first.bar!.bottom).toBeLessThanOrEqual(first.height)
  })
}

test('M8.1: a record past its freshness window reads VOID after the press', async ({ page }) => {
  const href = (await (await referenceLink(page)).getAttribute('href'))!
  // The device clock decides freshness; move it past the record's window.
  const later = new Date(Date.now() + 400 * 24 * 60 * 60 * 1000)
  await page.clock.setFixedTime(later)
  await page.goto(href)
  await firstScreen(page)
  const record = JSON.parse(await page.getByLabel('Artifact JSON', { exact: true }).inputValue())
  const expected = await verifyArtifact(record, { now: later.toISOString() })
  expect(expected.verdict).toBe('VOID')
  await page.getByRole('button', { name: 'Verify this record', exact: true }).click()
  await expect(page.locator('.vfy-verdict b')).toHaveText(expected.verdict)
})

test('M8.1: the arrival state passes axe, as /verify does at rest', async ({ page, browserName }) => {
  // The suite runs Chromium; in the WebKit build used for manual checks axe-core stalls the page.
  test.skip(browserName === 'webkit', 'axe-core stalls this page in WebKit under automation')
  await (await referenceLink(page)).click()
  await page.waitForURL('**/verify')
  await firstScreen(page)
  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([])
})

test('M8.1: after an edit, the bar puts the link record back and checks it', async ({ page }) => {
  await (await referenceLink(page)).click()
  await page.waitForURL('**/verify')
  await firstScreen(page)
  const box = page.getByLabel('Artifact JSON', { exact: true })
  const original = await box.inputValue()
  await box.fill('{}')
  await expect(page.locator('#vfy-arrival')).toContainText('Not checked yet.')
  await page.getByRole('button', { name: 'Verify this record', exact: true }).click()
  await expect(box).toHaveValue(original)
  const expected = await verifyArtifact(JSON.parse(original), { now: new Date().toISOString() })
  await expect(page.locator('.vfy-verdict b')).toHaveText(expected.verdict)
  await expect(page.locator('#vfy-arrival')).toContainText('Checked below.')
})

test('M8.1: Enter on Verify keeps keyboard focus on it', async ({ page }) => {
  await page.goto('/verify')
  await page.getByRole('button', { name: 'Legacy sandbox credential (unsigned)', exact: true }).click()
  await expect(page.getByLabel('Artifact JSON', { exact: true })).not.toHaveValue('')
  const verify = page.getByRole('button', { name: 'Verify', exact: true })
  await verify.focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('.vfy-checked')).toBeVisible()
  expect(await page.evaluate(() => document.activeElement?.textContent)).toBe('Verify')
})

test('M8.1: /verify with no link shows no arrival bar and no example label', async ({ page }) => {
  await page.goto('/verify')
  await expect(page.locator('#verify-root .skel')).toHaveCount(0)
  await expect(page.locator('#vfy-arrival')).toBeHidden()
  for (const label of await page.getByText(EXAMPLE).all()) await expect(label).toBeHidden()
  await expect(page.getByRole('button', { name: 'Verify this record' })).toHaveCount(0)
})

for (const [route, sign, download] of [
  ['/proving-ground', 'Sign synthetic floor evidence', 'Download signed floor evidence'],
  ['/simulation', 'Sign this run → Sigil', 'Download the Sigil'],
  ['/operations', 'Sign synthetic shift evidence', 'Download signed shift evidence'],
] as const) {
  test(`M8.2: the Re-verify link on ${route} carries the signed record to /verify`, async ({ page }) => {
    await page.goto(route)
    await page.getByRole('button', { name: sign, exact: true }).click()
    const downloading = page.waitForEvent('download')
    await page.getByRole('button', { name: download, exact: true }).click()
    const saved = JSON.parse(await readFile(await (await downloading).path(), 'utf8'))
    const link = page.getByRole('link', { name: /^Re-verify it on \/verify/ })
    const href = (await link.getAttribute('href'))!
    expect(href).toMatch(/^\/verify#a=[A-Za-z0-9_-]+$/)
    expect(href.length).toBeLessThanOrEqual(8000)
    await link.click()
    await page.waitForURL('**/verify')
    await expect(page.locator('#vfy-arrival')).toContainText('A record arrived in this link. This record was not uploaded. Not checked yet.')
    await expect(page.getByText('Loaded from a shared link. Nothing was uploaded — the artifact travelled in the URL fragment.')).toBeVisible()
    const held = JSON.parse(await page.getByLabel('Artifact JSON', { exact: true }).inputValue())
    expect(held.payload_digest).toBe(saved.payload_digest)
    const expected = await verifyArtifact(held, { now: new Date().toISOString() })
    expect(expected.code).toBe(0)
    await page.getByRole('button', { name: 'Verify this record', exact: true }).click()
    await expect(page.locator('.vfy-verdict')).toContainText(`code ${expected.code}`)
  })
}
