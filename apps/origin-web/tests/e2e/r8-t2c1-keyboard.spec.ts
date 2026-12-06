import { test, expect, type Page } from '@playwright/test'
import { axe } from './axe'

// Release 8, T2C1 — keyboard and field checks (local checks, not a claim of WCAG conformance).
// T2C1.1  Enter on a control keeps focus on a control (never <body>) 30 ms after the press and once
//         the result shows; a second Enter while busy starts nothing and throws nothing; a busy
//         button keeps its colours; /reference-check and /security have an empty live region
//         before the first run that holds the result after it.
// T2C1.2  The phone menu: Tab from the burger lands on its first link, the open menu fits the
//         viewport and scrolls inside itself, nothing scrolls sideways.
// T2C1.3  Text inputs, selects and textareas: a steel border (3:1 or more against the surround)
//         and a focus outline of at least 2 px.

test.beforeEach(async ({ page }) => {
  // Same-origin only; the lead form's /api/lead is answered by the focus test.
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    return ['localhost', '127.0.0.1'].includes(url.hostname) && !url.pathname.startsWith('/api/')
      ? route.continue() : route.abort('blockedbyclient')
  })
})

// In-page probe on one control: when the next Enter reaches it, whether focus is on <body> 30 ms
// later; each Enter and whether the control was busy then; each start of a busy spell; and the
// control's colours on every attribute change and frame while it is busy.
async function arm(page: Page, selector: string) {
  await page.evaluate((sel) => {
    const el = document.querySelector<HTMLElement>(sel)!
    const busy = () => (el as HTMLButtonElement).disabled || el.getAttribute('aria-disabled') === 'true' || el.getAttribute('aria-busy') === 'true'
    const look = () => { const s = getComputedStyle(el); return `${s.color}|${s.backgroundColor}|${s.opacity}` }
    const probe = { rest: look(), looks: [] as string[], enters: [] as boolean[], runs: 0, bodyAt30: null as boolean | null, wasBusy: busy() }
    const sample = () => {
      if (!el.isConnected) return
      const now = busy()
      if (now && !probe.wasBusy) probe.runs++
      probe.wasBusy = now
      if (now) probe.looks.push(look())
    }
    new MutationObserver(sample).observe(el, { attributes: true, subtree: true, characterData: true, childList: true })
    const frame = () => { sample(); if (el.isConnected) requestAnimationFrame(frame) }
    requestAnimationFrame(frame)
    el.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return
      probe.enters.push(busy())
      if (probe.bodyAt30 === null) setTimeout(() => { probe.bodyAt30 = document.activeElement === document.body }, 30)
    }, true)
    ;(window as unknown as { __probe: typeof probe }).__probe = probe
    el.focus()
  }, selector)
}
type Probe = { rest: string; looks: string[]; enters: boolean[]; runs: number; bodyAt30: boolean | null }
const readProbe = (page: Page) => page.evaluate(() => (window as unknown as { __probe: Probe }).__probe)
const focusOnBody = (page: Page) => page.evaluate(() => document.activeElement === document.body || document.activeElement === null)

test('T2C1.1: Enter keeps focus on the control, a busy press starts nothing, results are announced', async ({ page }) => {
  test.setTimeout(60_000)
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const report: Record<string, unknown> = {}

  // Web Crypto answers in a few milliseconds, quicker than a second key press can arrive, so each
  // call is held 150 ms (the real call still runs). The second Enter then lands while busy.
  await page.addInitScript(() => {
    for (const name of ['generateKey', 'importKey', 'exportKey', 'sign', 'verify', 'digest'] as const) {
      const real = SubtleCrypto.prototype[name] as (...a: unknown[]) => Promise<unknown>
      ;(SubtleCrypto.prototype as unknown as Record<string, unknown>)[name] = function (this: SubtleCrypto, ...a: unknown[]) {
        return new Promise((r) => setTimeout(r, 150)).then(() => real.apply(this, a))
      }
    }
  })
  const busyNow = (selector: string) => page.waitForFunction((sel) => {
    const el = document.querySelector<HTMLButtonElement>(sel)
    return !!el && (el.disabled || el.getAttribute('aria-disabled') === 'true' || el.getAttribute('aria-busy') === 'true')
  }, selector, { timeout: 10_000 })

  // A busy control: Enter, then Enter again while it is busy; wait on its result, then read the probe.
  const pressTwice = async (name: string, selector: string, result: () => Promise<void>) => {
    await arm(page, selector)
    await page.keyboard.press('Enter')
    await busyNow(selector)
    await page.keyboard.press('Enter')
    await result()
    await page.waitForFunction(() => (window as unknown as { __probe: Probe }).__probe.bodyAt30 !== null)
    const p = await readProbe(page)
    const atResult = await focusOnBody(page)
    report[name] = { ...p, looks: [...new Set(p.looks)], atResult }
    expect.soft(p.bodyAt30, `${name}: focus on <body> 30 ms after Enter`).toBe(false)
    expect.soft(atResult, `${name}: focus on <body> once the result shows`).toBe(false)
    expect.soft(p.enters, `${name}: the second Enter arrived while busy`).toEqual([false, true])
    expect.soft(p.runs, `${name}: runs started`).toBe(1)
    expect.soft(new Set([p.rest, ...p.looks]).size, `${name}: colours while busy ${JSON.stringify([p.rest, ...new Set(p.looks)])}`).toBe(1)
  }
  const regionTexts = (page: Page, scope: string) => page.locator(`${scope} :is([role="status"], [aria-live])`).allInnerTexts()

  // /reference-check: Run the reference check.
  await page.goto('/reference-check')
  await page.locator('.rc-actions .btn--primary').waitFor()
  const rcBefore = await regionTexts(page, '.rc-grid')
  expect.soft(rcBefore.length, '/reference-check: a live region before the first run').toBeGreaterThan(0)
  expect.soft(rcBefore.join('').trim(), '/reference-check: the live region is empty before the first run').toBe('')
  await pressTwice('reference-check run', '.rc-actions .btn--primary', () => expect(page.locator('.rc-verdict')).toBeVisible())
  expect.soft((await regionTexts(page, '.rc-grid')).join(' '), '/reference-check: the live region holds the result').toMatch(/\d+ of \d+\s+synthetic decisions match the oracle/)
  await page.waitForTimeout(2000)
  expect.soft(await focusOnBody(page), 'reference-check: focus on <body> 2 s after the run').toBe(false)

  // /verify: an example button, then Verify.
  await page.goto('/verify')
  await page.locator('.vfy-examples button:nth-of-type(2)').waitFor()
  // The signed browser policy evaluation: it signs with a new key, and Verify checks that signature.
  await pressTwice('verify example', '.vfy-examples button:nth-of-type(2)', () => expect(page.locator('#vfy-artifact')).not.toHaveValue(''))
  await pressTwice('verify', '.vfy-actions .btn--primary', () => expect(page.locator('.vfy-verdict')).toBeVisible())

  // /security: Sign + verify, and its log region before and after.
  await page.goto('/security')
  const sign = page.locator('#signatures .sec-actions .btn--primary')
  await sign.waitFor()
  // An empty log takes no room: taking each one out of the page leaves its card's height unchanged.
  const emptyLogRoom = await page.evaluate(() => Array.from(document.querySelectorAll('.sec-card')).flatMap((card) => {
    const log = card.querySelector('.sec-log:empty')
    if (!log) return []
    const box = log.parentElement?.getAttribute('role') === 'status' ? log.parentElement : log
    const withLog = card.getBoundingClientRect().height
    const next = box.nextSibling
    const parent = box.parentNode!
    box.remove()
    const without = card.getBoundingClientRect().height
    parent.insertBefore(box, next)
    return [`${card.id} ${withLog - without}`]
  }))
  expect.soft(emptyLogRoom.length, '/security: empty logs before a run').toBeGreaterThan(0)
  expect.soft(emptyLogRoom, '/security: px each empty log adds to its card').toEqual(emptyLogRoom.map((s) => `${s.split(' ')[0]} 0`))
  const secBefore = await regionTexts(page, '#signatures')
  expect.soft(secBefore.length, '/security: a live region before the first run').toBeGreaterThan(0)
  expect.soft(secBefore.join('').trim(), '/security: the live region is empty before the first run').toBe('')
  await pressTwice('security sign', '#signatures .sec-actions .btn--primary', () => expect(page.locator('#signatures .sec-log li').first()).toBeVisible())
  expect.soft((await regionTexts(page, '#signatures')).join(' '), '/security: the live region holds the result').toContain('verified offline')

  // /proving-ground: Sign synthetic floor evidence (after Inspect the result), then a fleet stepper to zero.
  await page.goto('/proving-ground')
  await page.getByRole('button', { name: 'Inspect the result' }).click()
  await pressTwice('proving-ground sign', '.pg-evidence .btn--primary', () => expect(page.locator('.pg-thumb')).toBeVisible())
  const fewer = page.locator('[aria-label="One fewer robot in fleet 1"]')
  const unavailable = async () => (await fewer.getAttribute('aria-disabled')) === 'true' || await fewer.isDisabled()
  await arm(page, '[aria-label="One fewer robot in fleet 1"]')
  for (let i = 0; i < 12 && !(await unavailable()); i++) {
    const before = await page.locator('.smp-step-val strong').first().innerText()
    await page.keyboard.press('Enter')
    await expect(page.locator('.smp-step-val strong').first()).not.toHaveText(before)
  }
  expect(await unavailable(), 'the stepper reached zero').toBe(true)
  expect.soft(await focusOnBody(page), 'fleet stepper at zero: focus on <body>').toBe(false)
  const zero = await page.locator('.smp-step-val strong').first().innerText()
  await page.keyboard.press('Enter')
  await expect(page.locator('.smp-step-val strong').first()).toHaveText(zero)

  // Home walkthrough: Next to the last stage, then Prev back to the first.
  await page.goto('/')
  const cap = page.locator('[data-demo-cap]')
  await arm(page, '[data-demo-next]')
  for (let stage = 2; stage <= 5; stage++) {
    await page.keyboard.press('Enter')
    await expect(cap).toContainText(`Stage ${stage} of 5`)
  }
  expect.soft(await focusOnBody(page), 'walkthrough Next on the last stage: focus on <body>').toBe(false)
  await page.keyboard.press('Enter')
  await expect(cap).toContainText('Stage 5 of 5')
  await arm(page, '[data-demo-prev]')
  for (let stage = 4; stage >= 1; stage--) {
    await page.keyboard.press('Enter')
    await expect(cap).toContainText(`Stage ${stage} of 5`)
  }
  expect.soft(await focusOnBody(page), 'walkthrough Prev on the first stage: focus on <body>').toBe(false)

  // Lead dialog: its submit already uses aria-disabled while sending; included unchanged.
  await page.route('**/api/lead', async (route) => { await new Promise((r) => setTimeout(r, 150)); await route.fulfill({ json: { ok: true, stored: true, delivered: false } }) })
  await page.locator('[data-open-lead]').first().click()
  await page.locator('#lead-name').fill('Test Visitor')
  await page.locator('#lead-email').fill('visitor@example.test')
  await arm(page, '#lead-submit')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await expect(page.locator('#lead-success h3')).toBeVisible()
  await page.waitForFunction(() => (window as unknown as { __probe: Probe }).__probe.bodyAt30 !== null)
  const lead = await readProbe(page)
  expect.soft(lead.bodyAt30, 'lead submit: focus on <body> 30 ms after Enter').toBe(false)
  expect.soft(await focusOnBody(page), 'lead submit: focus on <body> once the result shows').toBe(false)

  console.log(`T2C1.1 ${test.info().project.name} ${JSON.stringify(report)}`)
  expect(errors, 'page errors').toEqual([])
})

// 320 and 667 are the spec's sizes; 740 x 360 and 900 x 300 sit in the 681-960 band, where the
// header is taller (86 px) than at 680 and below (74 px).
const MENU_SIZES = [{ width: 320, height: 256 }, { width: 667, height: 375 }, { width: 740, height: 360 }, { width: 900, height: 300 }]

test('T2C1.2: the phone menu is reached by Tab, fits the viewport and scrolls inside itself', async ({ page, browserName }) => {
  test.setTimeout(60_000)
  for (const route of ['/', '/verify']) {
    for (const size of [...MENU_SIZES, { width: 375, height: 667 }]) {
      await page.setViewportSize(size)
      await page.goto(route)
      const burger = page.locator('[data-nav-toggle]')
      await burger.focus()
      await page.keyboard.press('Enter')
      await expect(page.locator('#site-nav')).toHaveClass(/is-open/)
      await page.keyboard.press('Tab')
      const label = `${route} ${size.width}x${size.height}`
      expect.soft(await page.evaluate(() => document.activeElement?.textContent?.trim()), `${label}: Tab after the burger`).toBe('Product')
      const m = await page.evaluate(() => {
        const nav = document.getElementById('site-nav')!
        const links = Array.from(nav.querySelectorAll('a')).filter((a) => a.getClientRects().length > 0)
        const navBox = nav.getBoundingClientRect()
        const inView = (r: DOMRect) => r.top >= Math.max(0, navBox.top) - 0.5 && r.bottom <= Math.min(innerHeight, navBox.bottom) + 0.5
        const atRest = links.map((a) => inView(a.getBoundingClientRect()))
        // One column inside the menu: each link starts below the one before it and ends inside the menu.
        const boxes = links.map((a) => a.getBoundingClientRect())
        const oneColumn = boxes.every((r, i) => (i === 0 || r.top >= boxes[i - 1].bottom - 0.5) && r.right <= navBox.right + 0.5)
        return { count: links.length, navBottom: navBox.bottom, innerHeight, atRest, oneColumn, scrollWidth: document.documentElement.scrollWidth, innerWidth }
      })
      console.log(`T2C1.2 ${test.info().project.name} ${label} ${JSON.stringify(m)}`)
      expect.soft(m.count, `${label}: menu links`).toBe(6)
      expect.soft(m.navBottom, `${label}: menu bottom within the viewport`).toBeLessThanOrEqual(m.innerHeight + 0.5)
      expect.soft(m.oneColumn, `${label}: the links stay in one column`).toBe(true)
      expect.soft(m.scrollWidth, `${label}: no sideways scroll`).toBe(m.innerWidth)
      if (size.width === 375) expect.soft(m.atRest.every(Boolean), `${label}: all links in view without scrolling`).toBe(true)
      // WebKit, as Safari on macOS, skips links on a plain Tab; Option+Tab walks them all.
      const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab'
      // Each link reached by Tab sits fully in view with its focus ring, inside the menu's visible
      // box and the viewport (the page's own focus handling; the test scrolls nothing).
      for (let i = 0; i < m.count; i++) {
        if (i > 0) await page.keyboard.press(tab)
        await expect.soft.poll(() => page.evaluate(() => {
          const a = document.activeElement as HTMLElement
          const nav = document.getElementById('site-nav')!
          if (!nav.contains(a)) return `focus outside the menu: ${a?.textContent?.trim()}`
          const s = getComputedStyle(a)
          const ring = s.outlineStyle === 'none' ? 0 : parseFloat(s.outlineWidth) + Math.max(0, parseFloat(s.outlineOffset))
          const r = a.getBoundingClientRect()
          const top = Math.max(0, nav.getBoundingClientRect().top + nav.clientTop)
          const bottom = Math.min(innerHeight, nav.getBoundingClientRect().top + nav.clientTop + nav.clientHeight)
          return r.top - ring >= top - 0.5 && r.bottom + ring <= bottom + 0.5 ? 'in view' : `${a.textContent?.trim()} ${r.top - ring}-${r.bottom + ring} outside ${top}-${bottom}`
        }), { message: `${label}: link ${i + 1} fully in view when reached by Tab`, timeout: 2000 }).toBe('in view')
      }
      // No trap: from the last link, Tab reaches the burger and then leaves the header.
      for (let i = 0; i < 4 && !(await burger.evaluate((b) => b === document.activeElement)); i++) await page.keyboard.press(tab)
      await expect(burger, `${label}: Tab from the last link reaches the burger`).toBeFocused()
      await page.keyboard.press(tab)
      expect.soft(await page.evaluate(() => !!document.activeElement && !document.activeElement.closest('.site-header')), `${label}: the next Tab leaves the header`).toBe(true)
      // Closing with the burger returns focus to it.
      await burger.focus()
      await page.keyboard.press('Enter')
      await expect(page.locator('#site-nav')).not.toHaveClass(/is-open/)
      await expect(burger).toBeFocused()
    }
  }
})

const FIELD_ROUTES: Array<{ route: string; open?: (page: Page) => Promise<void> }> = [
  { route: '/', open: async (page) => {
    await page.locator('[data-open-lead]').first().click()
    await page.locator('#lead-name').waitFor()
    // The dialog's opening animation fades it in; axe reads colours once it has finished.
    await page.locator('#lead-modal').evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)).then(() => undefined))
  } },
  { route: '/verify' },
  { route: '/reference-check' },
  { route: '/proving-ground' },
  { route: '/capture' },
]

test('T2C1.3: fields have a steel 3:1 border and a focus outline of at least 2 px', async ({ page }) => {
  test.setTimeout(60_000)
  for (const { route, open } of FIELD_ROUTES) {
    await page.goto(route)
    await page.waitForLoadState('networkidle')
    if (open) await open(page)
    const fields = await page.evaluate(() => {
      const rgb = (c: string) => (c.match(/[\d.]+/g) ?? []).map(Number)
      const lum = (c: string) => {
        const [r, g, b] = rgb(c).map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 })
        return 0.2126 * r + 0.7152 * g + 0.0722 * b
      }
      const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }
      // The colour the border is drawn against: the first opaque background above the field.
      const surround = (el: Element) => {
        for (let n = el.parentElement; n; n = n.parentElement) {
          const bg = getComputedStyle(n).backgroundColor
          if (rgb(bg)[3] !== 0 && bg !== 'transparent') return bg
        }
        return 'rgb(255, 255, 255)'
      }
      const scope = document.querySelector('dialog[open], .modal[open], #lead-modal[open]') ?? document
      const all = Array.from(scope.querySelectorAll<HTMLElement>('input, select, textarea'))
        .filter((el) => !(el instanceof HTMLInputElement) || !['checkbox', 'radio', 'file', 'hidden', 'range', 'color', 'submit', 'button'].includes(el.type))
        // Visible to a visitor: not the review form's hidden spam trap (aria-hidden, tabindex -1).
        .filter((el) => el.checkVisibility() && el.getBoundingClientRect().width > 4 && !el.closest('[aria-hidden="true"]'))
      ;(document.activeElement as HTMLElement | null)?.blur()
      return all.map((el) => {
        const s = getComputedStyle(el)
        const border = s.borderTopColor
        const r = ratio(border, surround(el))
        const disabled = (el as HTMLInputElement).disabled
        el.focus()
        const f = getComputedStyle(el)
        const out = { name: el.id || el.getAttribute('name') || el.getAttribute('aria-label') || el.tagName, border, width: s.borderTopWidth, ratio: Math.round(r * 100) / 100, disabled, outline: f.outlineStyle === 'none' ? 0 : parseFloat(f.outlineWidth), focused: document.activeElement === el }
        el.blur()
        return out
      })
    })
    console.log(`T2C1.3 ${test.info().project.name} ${route} ${JSON.stringify(fields)}`)
    // a11y.spec.ts scans the four tool pages; the open review dialog is scanned here.
    if (open) expect.soft((await axe(page).include('#lead-modal').withTags(['wcag2a', 'wcag2aa']).analyze()).violations.map((v) => v.id), 'axe in the open dialog').toEqual([])
    expect.soft(fields.length, `${route}: visible fields`).toBeGreaterThan(0)
    for (const f of fields) {
      expect.soft(f.border, `${route} ${f.name}: border colour`).toBe('rgb(89, 102, 79)')
      expect.soft(f.ratio, `${route} ${f.name}: border contrast`).toBeGreaterThanOrEqual(3)
      // A disabled field cannot take focus, so it has no ring to measure.
      if (!f.disabled) expect.soft(f.outline, `${route} ${f.name}: focus outline width`).toBeGreaterThanOrEqual(2)
    }
  }
})
