import { test, expect, type Page, type Route } from '@playwright/test'

// Release 8, M7 — the review-request dialog tells the truth.
// M7.1  The tick and "received" appear only when /api/lead says stored or delivered. Every other
//       outcome (404, 500, a network error, 200 with neither flag, no answer in 10 s) shows the
//       not-sent state with the address, inside the dialog's visible area. The form is gone after
//       an outcome, and an accepted request cannot be sent twice.
// M7.2  Each validation message sits under its field and describes it; an invalid field stays red
//       while focused; editing clears it; the asterisk is explained; nothing moves.
// The phone project measures 375 x 667 and the desktop project 1280 x 800 (and 320 x 256 for M7.2).

test.beforeEach(async ({ page }) => {
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    return ['localhost', '127.0.0.1'].includes(url.hostname) && !url.pathname.startsWith('/api/')
      ? route.continue() : route.abort('blockedbyclient')
  })
})

const sizeFor = (project: string) => project.startsWith('mobile') ? { width: 375, height: 667 } : { width: 1280, height: 800 }

async function openAndFill(page: Page) {
  await page.goto('/')
  await page.locator('[data-open-lead]').first().click()
  await page.locator('#lead-name').fill('Test Visitor')
  await page.locator('#lead-email').fill('visitor@example.test')
  await settled(page)
}

// The dialog's 180 ms opening animation scales it; measure once it has finished.
const settled = (page: Page) => page.locator('#lead-modal').evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)).then(() => undefined))

const visibleFields = (page: Page) => page.locator('#lead-form > .field').filter({ visible: true }).count()

// True when the element's box lies inside the dialog's box as drawn now, with no scrolling.
const inDialogView = (page: Page, selector: string) => page.evaluate((sel) => {
  const box = document.querySelector(sel)!.getBoundingClientRect()
  const dlg = document.getElementById('lead-modal')!.getBoundingClientRect()
  return box.height > 0 && box.top >= dlg.top && box.bottom <= dlg.bottom
}, selector)

test('M7.1: an accepted request shows "received", hides the form and cannot be sent twice', async ({ page }, info) => {
  await page.setViewportSize(sizeFor(info.project.name))
  let posts = 0
  await page.route('**/api/lead', (route) => { posts++; return route.fulfill({ json: { ok: true, stored: true, delivered: false } }) })
  await openAndFill(page)
  await page.locator('#lead-submit').click()
  // toContainText also matches the hidden heading's static text, so wait for it to be shown.
  await expect(page.locator('#lead-success h3')).toBeVisible()
  await expect(page.locator('#lead-success h3')).toContainText('received')
  await expect(page.locator('#lead-success h3')).toBeFocused()
  expect(posts).toBe(1)
  expect(await visibleFields(page)).toBe(0)
  await expect(page.locator('#lead-submit')).toBeHidden()
  await expect(page.locator('#lead-unsent')).toBeHidden()
  // A second submit by script or Enter key sends nothing further.
  await page.locator('#lead-form').evaluate((f: HTMLFormElement) => { f.requestSubmit(); f.requestSubmit() })
  await page.waitForTimeout(300)
  expect(posts).toBe(1)
  // Reopening starts a fresh form view.
  await page.locator('#lead-success [data-close-lead]').click()
  await page.locator('[data-open-lead]').first().click()
  expect(await visibleFields(page)).toBe(4)
  await expect(page.locator('#lead-submit')).toBeVisible()
  await expect(page.locator('#lead-success')).toBeHidden()
})

const FAILURES: Array<[string, (route: Route) => Promise<void> | void]> = [
  ['500', (route) => route.fulfill({ status: 500, body: 'error' })],
  ['404', (route) => route.fulfill({ status: 404, body: 'not found' })],
  ['abort', (route) => route.abort('failed')],
  ['200 with neither flag', (route) => route.fulfill({ json: { ok: true, stored: false, delivered: false } })],
]

for (const [label, answer] of FAILURES) {
  test(`M7.1: ${label} shows the not-sent state with the address in view, never "received"`, async ({ page }, info) => {
    await page.setViewportSize(sizeFor(info.project.name))
    await page.route('**/api/lead', answer)
    await openAndFill(page)
    await page.locator('#lead-submit').click()
    await expect(page.locator('#lead-unsent h3')).toBeVisible()
    await expect(page.locator('#lead-unsent h3')).toHaveText('Request not confirmed')
    await expect(page.locator('#lead-unsent h3')).toBeFocused()
    await expect(page.locator('.modal__success-mark')).toBeHidden()
    expect(await page.locator('#lead-modal').innerText()).not.toMatch(/received/i)
    expect(await visibleFields(page)).toBe(0)
    expect(await inDialogView(page, '#lead-unsent h3')).toBe(true)
    expect(await inDialogView(page, '#lead-unsent-addr')).toBe(true)
    await expect(page.locator('#lead-unsent-addr')).toHaveText('bohueilin@originphysicalai.com')
    // Open email carries the details; it is a link the visitor chooses, never opened for them.
    const href = await page.locator('#lead-unsent-mail').getAttribute('href')
    expect(decodeURIComponent(href ?? '')).toContain('Name: Test Visitor')
    expect(page.url()).not.toMatch(/^mailto:/)
    if (info.project.name.startsWith('mobile')) {
      // Every control in the state, the address link included, is at least 44 x 44 px on a phone.
      const small = await page.locator('#lead-unsent').evaluate((el) => [...el.querySelectorAll('a, button')]
        .filter((e) => e.checkVisibility())
        .map((e) => { const r = e.getBoundingClientRect(); return [e.textContent?.trim(), Math.round(r.width), Math.round(r.height)] as const })
        .filter(([, w, h]) => w < 44 || h < 44))
      expect(small).toEqual([])
    }
    await page.locator('#lead-unsent [data-close-lead]').click()
    await page.locator('[data-open-lead]').first().click()
    expect(await visibleFields(page)).toBe(4)
    await expect(page.locator('#lead-unsent')).toBeHidden()
  })
}

test('M7.1: no answer in 10 s leaves "Sending" for the not-sent state; Cancel never moves', async ({ page }, info) => {
  test.setTimeout(45_000)
  // The deadline is read on the page's own clock. On the wall clock the old 1 s window had to
  // absorb late engine timers (up to 446 ms measured in Firefox) and expect()'s poll interval
  // (up to about 500 ms), and it failed once in Firefox under load.
  await page.clock.install()
  await page.setViewportSize(sizeFor(info.project.name))
  await page.route('**/api/lead', () => { /* never answers */ })
  await openAndFill(page)
  const submit = page.locator('#lead-submit')
  const cancel = page.locator('#lead-form > .modal__actions [data-close-lead]')
  await submit.focus()
  const before = await cancel.boundingBox()
  // From here the page's time moves only by runFor.
  await page.clock.pauseAt(await page.evaluate(() => Date.now()) + 1_000)
  await page.keyboard.press('Enter')
  await expect(submit).toHaveText('Sending…')
  // Busy, but still focused, and still where it was.
  await expect(submit).toBeFocused()
  await expect(submit).toHaveAttribute('aria-disabled', 'true')
  expect(await cancel.boundingBox()).toEqual(before)
  // 1 ms short of 10 s it is still sending; at 10 s it shows the not-sent state.
  await page.clock.runFor(9_999)
  await expect(submit).toHaveText('Sending…')
  await expect(page.locator('#lead-unsent')).toBeHidden()
  await page.clock.runFor(1)
  await expect(page.locator('#lead-unsent h3')).toBeVisible()
  await expect(submit).not.toHaveText('Sending…')
  expect(await page.locator('#lead-modal').innerText()).not.toMatch(/received/i)
  expect(await inDialogView(page, '#lead-unsent-addr')).toBe(true)
})

for (const size of [{ width: 1280, height: 800 }, { width: 320, height: 256 }]) {
  test(`M7.2: an empty Name is reported under the field, tied to it and in red at ${size.width}x${size.height}`, async ({ page }, info) => {
    test.skip(!info.project.name.startsWith('desktop'), 'sizes are set here; one project is enough')
    await page.setViewportSize(size)
    let posts = 0
    await page.route('**/api/lead', (route) => { posts++; return route.fulfill({ json: { ok: true, stored: true } }) })
    await page.goto('/')
    // Scroll anchoring would hide a jump; measure without it.
    await page.addStyleTag({ content: '* { overflow-anchor: none !important }' })
    await page.locator('[data-open-lead]').first().click()
    await settled(page)
    await expect(page.locator('#lead-modal')).toContainText('* required')
    const submit = page.locator('#lead-submit')
    await submit.scrollIntoViewIfNeeded()
    // Start from the bottom of the dialog, the farthest the Name field can be from view. Chromium's
    // focus() alone already shows the whole field; the WebKit case is a manual check (decision record).
    await page.locator('#lead-modal').evaluate((el) => { el.scrollTop = el.scrollHeight })
    const submitTop = await submit.evaluate((el) => el.offsetTop)
    await submit.click()
    const name = page.locator('#lead-name')
    await expect(name).toBeFocused()
    await expect(name).toHaveAttribute('aria-invalid', 'true')
    const error = page.locator('#lead-name-error')
    await expect(error).toHaveText('Please enter your name.')
    await expect(error).toBeVisible()
    // aria-describedby resolves to the message element.
    expect(await name.evaluate((el) => document.getElementById(el.getAttribute('aria-describedby') ?? '')?.id)).toBe('lead-name-error')
    const gap = await page.evaluate(() => document.getElementById('lead-name-error')!.getBoundingClientRect().top - document.getElementById('lead-name')!.getBoundingClientRect().bottom)
    expect(gap).toBeGreaterThanOrEqual(0)
    expect(gap).toBeLessThanOrEqual(12)
    expect(await inDialogView(page, '#lead-name-error')).toBe(true)
    expect(await inDialogView(page, '#lead-form > .field:has(#lead-name)')).toBe(true)
    expect(await name.evaluate((el) => getComputedStyle(el).borderTopColor)).toBe('rgb(178, 58, 48)')
    // The message's line was held, so the button the visitor pressed did not move.
    expect(await submit.evaluate((el) => el.offsetTop)).toBe(submitTop)
    await page.keyboard.type('T')
    await expect(name).not.toHaveAttribute('aria-invalid', /.*/)
    await expect(error).toBeHidden()
    expect(posts).toBe(0)
  })
}

test('M7.2: reopening after an invalid submit shows no stale message or red field', async ({ page }, info) => {
  test.skip(!info.project.name.startsWith('desktop'), 'one project is enough')
  await page.goto('/')
  await page.locator('[data-open-lead]').first().click()
  await page.locator('#lead-email').fill('not-an-address')
  await page.locator('#lead-email').press('Enter')
  await expect(page.locator('#lead-name-error')).toBeVisible()
  await page.locator('#lead-form > .modal__actions [data-close-lead]').click()
  await page.locator('[data-open-lead]').first().click()
  await expect(page.locator('#lead-name')).toBeFocused()
  await expect(page.locator('#lead-name-error')).toBeHidden()
  await expect(page.locator('#lead-name')).not.toHaveAttribute('aria-invalid', /.*/)
  await expect(page.locator('#lead-email')).not.toHaveAttribute('aria-invalid', /.*/)
})

test('M7.2: each field message is announced when it appears', async ({ page }) => {
  await page.goto('/')
  for (const id of ['#lead-name-error', '#lead-email-error']) await expect(page.locator(id)).toHaveAttribute('role', 'alert')
})

test('M7.1: closing and reopening while sending keeps "Sending…", and the outcome belongs to that request', async ({ page }, info) => {
  test.skip(!info.project.name.startsWith('desktop'), 'one project is enough')
  let release: (() => void) | undefined
  await page.route('**/api/lead', (route) => { release = () => void route.fulfill({ json: { ok: true, stored: true } }) })
  await openAndFill(page)
  const submit = page.locator('#lead-submit')
  await submit.click()
  await expect(submit).toHaveText('Sending…')
  await expect.poll(() => release !== undefined).toBe(true)
  await page.locator('#lead-form > .modal__actions [data-close-lead]').click()
  await expect(page.locator('#lead-modal')).not.toHaveAttribute('open', /.*/)
  await page.locator('[data-open-lead]').last().click()
  await expect(submit).toHaveText('Sending…')
  await expect(submit).toHaveAttribute('aria-disabled', 'true')
  release!()
  // toContainText also matches the hidden heading's static text, so wait for it to be shown.
  await expect(page.locator('#lead-success h3')).toBeVisible()
  await expect(page.locator('#lead-success h3')).toContainText('received')
  expect(await visibleFields(page)).toBe(0)
})

test('M7.1: a 429 shows its message without moving the buttons or the note', async ({ page }, info) => {
  await page.setViewportSize(sizeFor(info.project.name))
  await page.route('**/api/lead', (route) => route.fulfill({ status: 429, json: { ok: false, error: 'rate_limited' } }))
  await page.goto('/')
  await page.addStyleTag({ content: '* { overflow-anchor: none !important }' })
  await page.locator('[data-open-lead]').first().click()
  await page.locator('#lead-name').fill('Test Visitor')
  await page.locator('#lead-email').fill('visitor@example.test')
  await settled(page)
  await page.locator('#lead-modal').evaluate((el) => { el.scrollTop = el.scrollHeight })
  // Layout positions (offsetTop), so a hover lift on the pressed button does not count as a move.
  const boxes = () => page.evaluate(() => ['#lead-submit', '#lead-form > .modal__actions [data-close-lead]', '#lead-form > .modal__note']
    .map((s) => (document.querySelector(s) as HTMLElement).offsetTop))
  const before = await boxes()
  await page.locator('#lead-submit').click()
  await expect(page.locator('#lead-error')).toBeVisible()
  await expect(page.locator('#lead-error')).toContainText('Too many requests')
  // The message's lines were held, so nothing above or below it moved.
  expect(await boxes()).toEqual(before)
  expect(await inDialogView(page, '#lead-error')).toBe(true)
})

// Where each line of an element's text starts, as character offsets.
const lineBreaks = (page: Page, selector: string) => page.evaluate((sel) => {
  const walker = document.createTreeWalker(document.querySelector(sel)!, NodeFilter.SHOW_TEXT)
  const breaks: number[] = []
  let offset = 0
  let lastTop: number | null = null
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    for (let i = 0; i < node.textContent!.length; i++) {
      const range = document.createRange()
      range.setStart(node, i); range.setEnd(node, i + 1)
      const top = range.getBoundingClientRect().top
      if (lastTop !== null && top > lastTop + 1) breaks.push(offset + i)
      lastTop = top
    }
    offset += node.textContent!.length
  }
  return breaks
}, selector)

for (const [label, json, heading] of [['accepted', { ok: true, stored: true }, '#lead-success h3'], ['not confirmed', { ok: true, stored: false, delivered: false }, '#lead-unsent h3']] as const) {
  test(`M7.1: the ${label} state opens at its top at 320x256`, async ({ page }, info) => {
    test.skip(!info.project.name.startsWith('desktop'), 'the size is set here; one project is enough')
    await page.setViewportSize({ width: 320, height: 256 })
    await page.route('**/api/lead', (route) => route.fulfill({ json }))
    await openAndFill(page)
    // Press the button from the bottom of the form, as a visitor on a short screen does.
    await page.locator('#lead-modal').evaluate((el) => { el.scrollTop = el.scrollHeight })
    await page.locator('#lead-submit').click()
    await expect(page.locator(heading)).toBeFocused()
    // The dialog starts over at its top: the close button and the whole heading are in view.
    expect(await page.locator('#lead-modal').evaluate((el) => el.scrollTop)).toBe(0)
    expect(await inDialogView(page, heading)).toBe(true)
    expect(await inDialogView(page, '.modal__close')).toBe(true)
    // The address may wrap only after its @, never inside a word.
    if (label === 'not confirmed') expect((await lineBreaks(page, '#lead-unsent-addr')).filter((i) => i !== 'bohueilin@'.length)).toEqual([])
  })
}

// Release 8, M7 follow-up (W14): the not-sent panel comes first and keeps the draft, and
// "Try again" sends the same request once more. A not-sent answer never clears the form.
// (Whether a received answer should clear it waits on the owner: M7 question 3.)
test('M7.1 follow-up: after a 500 the panel is in view, the draft is kept, and Try again sends it once', async ({ page }, info) => {
  await page.setViewportSize(sizeFor(info.project.name))
  const bodies: string[] = []
  await page.route('**/api/lead', (route) => {
    bodies.push(route.request().postData() ?? '')
    return bodies.length === 1 ? route.fulfill({ status: 500, body: 'error' }) : route.fulfill({ json: { ok: true, stored: true, delivered: false } })
  })
  await page.goto('/')
  await page.addStyleTag({ content: '* { overflow-anchor: none !important }' })
  await page.locator('[data-open-lead]').first().click()
  const typed = { '#lead-name': 'Test Visitor', '#lead-email': 'visitor@example.test', '#lead-company': 'Example Co', '#lead-blocker': 'Review keeps stalling.' }
  for (const [sel, value] of Object.entries(typed)) await page.locator(sel).fill(value)
  await settled(page)
  // Press from the bottom of the form, as a visitor on a short screen does.
  await page.locator('#lead-modal').evaluate((el) => { el.scrollTop = el.scrollHeight })
  await page.locator('#lead-submit').click()
  await expect(page.locator('#lead-unsent h3')).toBeVisible()
  expect(await page.locator('#lead-modal').evaluate((el) => el.scrollTop)).toBe(0)
  for (const sel of ['#lead-unsent h3', '#lead-unsent-addr', '#lead-retry']) expect(await inDialogView(page, sel), sel).toBe(true)
  // The panel is the first thing drawn after the close button: nothing visible sits above its heading.
  const above = await page.evaluate(() => {
    const top = document.querySelector('#lead-unsent h3')!.getBoundingClientRect().top
    return [...document.querySelectorAll('#lead-form > *')].filter((el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !el.matches('.modal__close, #lead-unsent') && el.getBoundingClientRect().bottom <= top).length
  })
  expect(above).toBe(0)
  const retry = page.locator('#lead-retry')
  await expect(retry).toHaveAccessibleName('Try again')
  if (info.project.name.startsWith('mobile')) {
    const box = (await retry.boundingBox())!
    expect(box.width).toBeGreaterThanOrEqual(44)
    expect(box.height).toBeGreaterThanOrEqual(44)
  }
  // The four values are kept, behind the panel.
  for (const [sel, value] of Object.entries(typed)) await expect(page.locator(sel)).toHaveValue(value)
  await retry.click()
  await expect(page.locator('#lead-success h3')).toBeVisible()
  expect(bodies).toHaveLength(2)
  expect(bodies[1]).toBe(bodies[0])
  await expect(page.locator('#lead-success h3')).toContainText('received')
  await expect(page.locator('#lead-unsent')).toBeHidden()
  await page.waitForTimeout(300)
  expect(bodies).toHaveLength(2)
  // Close and reopen after a received answer shows the four fields again.
  await page.locator('#lead-success [data-close-lead]').click()
  await page.locator('[data-open-lead]').first().click()
  expect(await visibleFields(page)).toBe(4)
})

test('M7.1 follow-up: Close and reopen after a not-sent answer shows the four fields with their values', async ({ page }, info) => {
  await page.setViewportSize(sizeFor(info.project.name))
  await page.route('**/api/lead', (route) => route.fulfill({ status: 500, body: 'error' }))
  await page.goto('/')
  await page.locator('[data-open-lead]').first().click()
  const typed = { '#lead-name': 'Test Visitor', '#lead-email': 'visitor@example.test', '#lead-company': 'Example Co', '#lead-blocker': 'Review keeps stalling.' }
  for (const [sel, value] of Object.entries(typed)) await page.locator(sel).fill(value)
  await page.locator('#lead-submit').click()
  await expect(page.locator('#lead-unsent h3')).toBeVisible()
  await page.locator('#lead-unsent [data-close-lead]').click()
  await page.locator('[data-open-lead]').first().click()
  expect(await visibleFields(page)).toBe(4)
  for (const [sel, value] of Object.entries(typed)) {
    await expect(page.locator(sel)).toBeVisible()
    await expect(page.locator(sel)).toHaveValue(value)
  }
})

test('M7.1 follow-up: Try again stays focused and in place while it sends, and a second failure keeps the panel', async ({ page }, info) => {
  await page.setViewportSize(sizeFor(info.project.name))
  let posts = 0
  let release: (() => void) | undefined
  await page.route('**/api/lead', (route) => {
    posts++
    if (posts === 1) return route.fulfill({ status: 500, body: 'error' })
    release = () => void route.fulfill({ status: 503, json: { ok: false, error: 'admission_unavailable' } })
  })
  await openAndFill(page)
  await page.addStyleTag({ content: '* { overflow-anchor: none !important }' })
  await page.locator('#lead-submit').click()
  await expect(page.locator('#lead-unsent h3')).toBeVisible()
  const retry = page.locator('#lead-retry')
  const positions = () => page.evaluate(() => ['#lead-unsent h3', '#lead-unsent-mail', '#lead-retry', '#lead-unsent [data-close-lead]']
    .map((s) => { const r = document.querySelector(s)!.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width)] }))
  const before = await positions()
  await retry.focus()
  await page.keyboard.press('Enter')
  // The drawn label is "Sending…", and the name follows it, marked busy.
  await expect(retry.getByText('Sending…')).toBeVisible()
  await expect(retry).toHaveAccessibleName('Sending…')
  await expect(retry.getByText('Try again')).toBeHidden()
  await expect(retry).toHaveAttribute('aria-busy', 'true')
  await expect(retry).toHaveAttribute('aria-disabled', 'true')
  await expect(retry).toBeFocused()
  expect(await positions()).toEqual(before)
  // A press while busy sends nothing more.
  await page.keyboard.press('Enter')
  await expect.poll(() => release !== undefined).toBe(true)
  expect(posts).toBe(2)
  release!()
  await expect(retry.getByText('Try again')).toBeVisible()
  await expect(retry.getByText('Sending…')).toBeHidden()
  await expect(retry).toHaveAccessibleName('Try again')
  await expect(retry).not.toHaveAttribute('aria-disabled', /.*/)
  await expect(page.locator('#lead-unsent h3')).toBeVisible()
  expect(await page.locator('#lead-modal').innerText()).not.toMatch(/received/i)
  expect(await positions()).toEqual(before)
  expect(posts).toBe(2)
})

test('M7.1 follow-up: closing and reopening while Try again sends shows the panel still sending', async ({ page }, info) => {
  await page.setViewportSize(sizeFor(info.project.name))
  let posts = 0
  let release: (() => void) | undefined
  await page.route('**/api/lead', (route) => {
    posts++
    if (posts === 1) return route.fulfill({ status: 500, body: 'error' })
    release = () => void route.fulfill({ json: { ok: true, stored: true, delivered: false } })
  })
  await openAndFill(page)
  await page.locator('#lead-submit').click()
  await expect(page.locator('#lead-unsent h3')).toBeVisible()
  await page.locator('#lead-retry').click()
  await expect.poll(() => release !== undefined).toBe(true)
  await page.locator('#lead-unsent [data-close-lead]').click()
  await page.locator('[data-open-lead]').first().click()
  // The view waiting for the answer is the one shown, not an idle form.
  await expect(page.locator('#lead-unsent')).toBeVisible()
  await expect(page.locator('#lead-retry')).toHaveAttribute('aria-busy', 'true')
  expect(await visibleFields(page)).toBe(0)
  release!()
  await expect(page.locator('#lead-success h3')).toContainText('received')
  await expect(page.locator('#lead-unsent')).toBeHidden()
  expect(posts).toBe(2)
})

// A busy button must not drop out from under a resting mouse (its hover lift ending), and a
// second mouse press on it must land on it: focus stays and nothing more is sent.
for (const id of ['lead-submit', 'lead-retry']) {
  test(`M7.1 follow-up: a mouse resting on busy #${id} sees no move, and a second press keeps focus`, async ({ page, browserName }, info) => {
    await page.setViewportSize(sizeFor(info.project.name))
    let posts = 0
    let release: (() => void) | undefined
    await page.route('**/api/lead', (route) => {
      posts++
      if (id === 'lead-retry' && posts === 1) return route.fulfill({ status: 500, body: 'error' })
      release = () => void route.fulfill({ status: 500, body: 'error' })
    })
    await openAndFill(page)
    await page.addStyleTag({ content: '* { overflow-anchor: none !important }' })
    if (id === 'lead-retry') {
      await page.locator('#lead-submit').click()
      await expect(page.locator('#lead-unsent h3')).toBeVisible()
    }
    const button = page.locator(`#${id}`)
    await button.scrollIntoViewIfNeeded()
    const box = (await button.boundingBox())!
    const x = box.x + box.width / 2, y = box.y + box.height / 2
    // Read after two frames and once the button's transitions end, so a hover that ended has
    // been restyled and the press has settled.
    const top = () => button.evaluate(async (el) => {
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
      await Promise.all(el.getAnimations().map((a) => a.finished))
      return el.getBoundingClientRect().top
    })
    await page.mouse.move(x, y)
    const resting = await top()
    const focused = () => page.evaluate(() => document.activeElement?.id)
    await page.mouse.click(x, y)
    await expect(button).toHaveAttribute('aria-busy', 'true')
    await expect.poll(() => release !== undefined).toBe(true)
    expect(await top()).toBe(resting)
    // Chromium and Firefox focus a clicked button; WebKit never does (focus goes to the dialog).
    const afterFirst = await focused()
    if (browserName !== 'webkit') expect(afterFirst).toBe(id)
    await page.mouse.click(x, y)
    expect(await focused()).toBe(afterFirst)
    expect(await top()).toBe(resting)
    const sent = posts
    release!()
    await expect(button).not.toHaveAttribute('aria-busy', /.*/)
    expect(sent).toBe(id === 'lead-retry' ? 2 : 1)
  })
}
