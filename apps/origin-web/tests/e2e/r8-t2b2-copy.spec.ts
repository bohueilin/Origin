import { test, expect, type Page } from '@playwright/test'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { recheckCommand } from '../../src/shared/recheck'

// Release 8, T2B2.3 to T2B2.5: the copy controls on /reference-check, /verify and /security say
// "copied" only when the clipboard took the text, and otherwise hand the text over in a selected
// field; the copied record is the downloaded file; the copied command runs from a clean clone.

const REPO = join(process.cwd(), '..', '..')
const RECORD_FORMAT = 'https://github.com/bohueilin/Origin/blob/main/docs/RECORD_FORMAT.md'
const FALLBACK = 'Copy unavailable: select the text'

test.beforeEach(async ({ page }) => {
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    return ['localhost', '127.0.0.1'].includes(url.hostname) && !url.pathname.startsWith('/api/') ? route.continue() : route.abort('blockedbyclient')
  })
})

const CLIPBOARD = {
  recorded: () => {
    const writes: string[] = []
    Object.defineProperty(window, '__writes', { value: writes })
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (text: string) => (writes.push(text), Promise.resolve()) } })
  },
  rejected: () => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new Error('denied')) } }),
  missing: () => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined }),
}
const writes = (page: Page) => page.evaluate(() => (window as unknown as { __writes: string[] }).__writes)

async function runCheck(page: Page) {
  await page.goto('/reference-check')
  await page.locator('.rc-policy').getByRole('button', { name: 'Run the reference check', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Copy the signed record' })).toBeVisible()
}

// A copy control: its button, the status region that follows it, and its fallback field if shown.
// Found by its text, which holds both labels: while "Copied ✓" shows, that is its accessible name.
const control = (page: Page, name: string) => {
  const button = page.locator('button.copy-control', { hasText: name })
  return { button, status: button.locator('xpath=following-sibling::*[@aria-live="polite"][1]'), field: button.locator('xpath=following-sibling::label[contains(@class,"copy-fallback")][1]//textarea') }
}

// Every control on screen fails over to a selected field holding its text, and none says copied.
// No copy control moves when a field opens, and a second press hands the field back, selected.
// Pressed from the keyboard: a mouse left over a button would lift it with the site's hover look.
async function expectFallback(page: Page, names: string[]) {
  // Rounded to 0.01 px: when focus scrolls the page, Firefox's rect + scrollY differs in the 5th decimal.
  const places = () => page.locator('button.copy-control').evaluateAll((els) => els.map((el) => { const r = el.getBoundingClientRect(); return [r.x, r.y + scrollY].map((v) => Math.round(v * 100) / 100) }))
  for (const name of names) {
    const { button, status, field } = control(page, name)
    await expect(status).toHaveText('')
    const before = await places()
    await button.focus()
    await page.keyboard.press('Enter')
    await expect(field).toBeVisible()
    await expect(field).toBeFocused()
    await expect(status).toHaveText(FALLBACK)
    expect(await places(), name).toEqual(before)
    const selected = () => field.evaluate((el: HTMLTextAreaElement) => ({ all: el.selectionStart === 0 && el.selectionEnd === el.value.length, length: el.value.length, readOnly: el.readOnly }))
    expect(await selected()).toEqual({ all: true, length: expect.any(Number), readOnly: true })
    expect((await selected()).length).toBeGreaterThan(10)
    await field.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(0, 0))
    await button.focus()
    await page.keyboard.press('Enter')
    await expect(field).toBeFocused()
    expect((await selected()).all).toBe(true)
  }
  expect(await page.locator('main').evaluate((el) => (el as HTMLElement).innerText)).not.toMatch(/Copied|Link copied/)
}

test('T2B2.5: the copied record is the downloaded file, and the copied command re-checks it from a clean clone', async ({ page }, testInfo) => {
  await page.addInitScript(CLIPBOARD.recorded)
  await runCheck(page)
  const card = page.locator('.rc-output')
  // One filled button on the result card, and the format link.
  await expect(card.locator('.btn--primary')).toHaveCount(1)
  await expect(card.getByRole('link', { name: 'Record format' })).toHaveAttribute('href', RECORD_FORMAT)

  const downloading = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download signed policy-evaluation evidence' }).click()
  const saved = join(testInfo.outputDir, 'record.json')
  await (await downloading).saveAs(saved)

  // The label swap holds the button's box: nothing beside or below it moves.
  const record = control(page, 'Copy the signed record')
  const place = () => record.button.evaluate((el) => { const r = el.getBoundingClientRect(); return [r.x, r.y + scrollY, r.width, r.height] })
  await record.button.focus()
  const before = await place()
  await page.keyboard.press('Enter')
  await expect(record.status).toHaveText('Copied ✓')
  expect(await place()).toEqual(before)
  await expect(record.button).toBeFocused()
  expect((await writes(page))[0]).toBe(readFileSync(saved, 'utf8'))

  await control(page, 'Copy the re-check command').button.click()
  const command = (await writes(page))[1]
  expect(command.split('\n')).toHaveLength(2)
  expect(command).toMatch(/^git clone https:\/\/github\.com\/bohueilin\/Origin\.git origin && cd origin/)

  // Both forms run verbatim, record.json aside: git's own insteadOf setting, passed in the
  // environment, sends the https clone to this checkout, so no request leaves the machine.
  // A local build has no release commit; the checkout form is the one a release build copies.
  if (testInfo.project.name !== 'desktop-chromium') return
  const head = execFileSync('git', ['-C', REPO, 'rev-parse', '--short=7', 'HEAD'], { encoding: 'utf8' }).trim()
  expect(command).toBe(recheckCommand(null))
  for (const block of [command, recheckCommand(head)]) {
    const dir = mkdtempSync(join(tmpdir(), 't2b2-clone-'))
    try {
      const env = { PATH: `${dirname(process.execPath)}:/usr/bin:/bin`, HOME: dir, GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: `url.file://${REPO}.insteadOf`, GIT_CONFIG_VALUE_0: 'https://github.com/bohueilin/Origin.git' }
      const out = spawnSync('/bin/bash', ['-c', block.replace('record.json', saved)], { cwd: dir, encoding: 'utf8', env })
      // A reference-check record is UNTRUSTED, which exits 4 unless --accept-untrusted is given.
      expect(out.status, out.stderr).toBe(4)
      expect(existsSync(join(dir, 'origin', 'node_modules')), 'nothing installed').toBe(false)
      expect(out.stdout).toMatch(/^UNTRUSTED · /m)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  }
})

test('T2B2.4: with clipboard writes rejected, no control says copied and each shows its text selected', async ({ page }) => {
  await page.addInitScript(CLIPBOARD.rejected)
  await runCheck(page)
  await expectFallback(page, ['Copy the signed record', 'Copy the re-check command'])

  const href = await page.getByRole('link', { name: 'Re-verify it on /verify →' }).getAttribute('href')
  await page.goto(href!)
  await page.getByRole('button', { name: 'Verify this record' }).click()
  await expect(page.getByRole('link', { name: 'Record format' })).toHaveAttribute('href', RECORD_FORMAT)
  // On /verify the checked input may be VOID, so its label does not say "signed".
  await expectFallback(page, ['Copy the record', 'Copy the re-check command'])
  expect(await control(page, 'Copy the record').field.inputValue()).toBe(await page.locator('#vfy-artifact').inputValue())
})

test('T2B2.4: /security with no Clipboard API: no page error, the link is handed over, and focus stays off the body', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(CLIPBOARD.missing)
  await page.goto('/security')
  await page.getByRole('button', { name: 'Issue a reference check' }).click()
  const share = control(page, 'Copy a /verify link')
  await expect(share.button).toBeEnabled()
  await share.button.focus()
  await page.keyboard.press('Enter')
  await expect(share.field).toBeFocused()
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(false)
  expect(await share.field.inputValue()).toMatch(/^http:\/\/localhost:\d+\/verify#a=/)
  await expectFallback(page, [])
  expect(errors).toEqual([])
})

test('T2B2.4: copy controls measure at least 44 by 44 at 375 px', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.addInitScript(CLIPBOARD.recorded)
  await runCheck(page)
  for (const name of ['Copy the signed record', 'Copy the re-check command']) {
    const box = (await control(page, name).button.boundingBox())!
    expect(Math.min(box.width, box.height), name).toBeGreaterThanOrEqual(44)
  }
})
