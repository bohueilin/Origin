import { test, expect, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { LOOKALIKES, rechained } from '../../scripts/lib/lookalikeNames.mjs'

// Release 8, M11: the verifier reports only what it checked. The report text is read from the
// rendered page after each press; the unit suite (src/verify/reportsWhatChecked.test.ts) runs the
// same verifier over every single-field edit of every example.

test.beforeEach(async ({ page }) => {
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    if (!['localhost', '127.0.0.1'].includes(url.hostname) || url.pathname.startsWith('/api/')) return route.abort('blockedbyclient')
    return route.continue()
  })
})

const EXAMPLES = ['Synthetic sandbox reference check', 'Signed browser policy evaluation (untrusted)', 'Origin Attestation', 'Credential',
  'ScoreReceipt', 'Episode trace', 'Batch inclusion proof', 'Factory plan reference check']

const box = (page: Page) => page.getByLabel('Artifact JSON', { exact: true })
const verdict = (page: Page) => page.getByRole('status', { name: 'Verification result' })
// The result card without the JSON box (the box sits in the editor column, not in the card).
const card = (page: Page) => page.locator('.vfy-result')

async function openVerify(page: Page) {
  await page.goto('/verify')
  await expect(page.locator('#verify-root .skel')).toHaveCount(0)
}

async function loadAndVerify(page: Page, example: string) {
  await page.getByRole('button', { name: example, exact: true }).click()
  await expect(page.getByRole('button', { name: example, exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(card(page).locator('.vfy-note').first()).toContainText('Loaded a synthetic sandbox')
  await page.getByRole('button', { name: 'Verify', exact: true }).click()
  await expect(verdict(page).locator('.vfy-verdict b')).toHaveText(/^(VALID|UNTRUSTED|VOID)$/)
}

test('M11.4 and M11.5: no /verify example result names Sigil, calls anything certified or says proves', async ({ page }) => {
  await openVerify(page)
  for (const example of EXAMPLES) {
    await loadAndVerify(page, example)
    const text = await card(page).innerText()
    expect(text, example).not.toMatch(/\bSigil\b/)
    expect(text, example).not.toMatch(/certified/i)
    expect(text, example).not.toMatch(/\bproves\b/i)
  }
})

test('M11.4: the tampered result of an example does not name Sigil', async ({ page }) => {
  // The two examples whose VOID reason came from the credential check.
  for (const example of ['Synthetic sandbox reference check', 'Credential']) {
    await openVerify(page)
    await loadAndVerify(page, example)
    await page.getByLabel('Tamper one field (see it void)').check()
    await page.getByRole('button', { name: 'Verify', exact: true }).click()
    await expect(verdict(page).locator('.vfy-verdict b')).toHaveText('VOID')
    await expect(card(page)).toContainText('credential_digest mismatch')
    expect(await card(page).innerText(), example).not.toMatch(/\bSigil\b/)
  }
})

test('M11.2: an attestation reports the signer computed from its key and names its unsigned labels', async ({ page }) => {
  await openVerify(page)
  await loadAndVerify(page, 'Origin Attestation')
  const record = JSON.parse(await box(page).inputValue())
  record.thumbprint = 'f'.repeat(64)
  record.issuer = 'acme-certification-authority'
  await box(page).fill(JSON.stringify(record, null, 2))
  await page.getByRole('button', { name: 'Verify', exact: true }).click()
  await expect(verdict(page).locator('.vfy-verdict b')).toHaveText('VALID')
  const signer = card(page).locator('.vfy-log li', { hasText: 'signer' })
  await expect(signer).not.toContainText('ffffffffffff')
  await expect(signer).toContainText('(computed from the embedded key)')
  await expect(card(page).locator('.vfy-log li', { hasText: "is not the embedded key's thumbprint" }).locator('.vfy-pill')).toHaveText('note')
  await expect(card(page).locator('.vfy-log li', { hasText: 'not covered by the signature:' })).toContainText('issuer')
})

test('M11.6: after an edit made without re-signing, the signature line reads not checked and both digests show', async ({ page }) => {
  await openVerify(page)
  await loadAndVerify(page, 'Signed browser policy evaluation (untrusted)')
  await page.getByLabel('Tamper one field (see it void)').check()
  await page.getByRole('button', { name: 'Verify', exact: true }).click()
  await expect(verdict(page).locator('.vfy-verdict b')).toHaveText('VOID')
  const line = (text: string) => card(page).locator('.vfy-log li', { hasText: text })
  await expect(line('the unsigned envelope content-address does not recompute').locator('.vfy-pill')).toHaveText('void')
  await expect(line('not checked: the digest failed first').locator('.vfy-pill')).toHaveText('note')
  const stated = JSON.parse(await box(page).inputValue()).evidence_digest
  await expect(line('stated digest')).toContainText(stated)
  await expect(line('recomputed digest')).toContainText(/[0-9a-f]{64}/)
})

test('M11.3: malformed input reads one fixed sentence; text over 256 KB is refused before it is checked', async ({ page }) => {
  await openVerify(page)
  const check = async (text: string) => {
    await box(page).fill(text)
    await page.getByRole('button', { name: 'Verify', exact: true }).click()
    await expect(verdict(page).locator('.vfy-verdict b')).toHaveText('NOT VERIFIABLE')
    return verdict(page).locator('.vfy-verdict span').innerText()
  }
  expect(await check('{"events":[null,1,"a"],"final_digest":"abc"}'))
    .toBe('Malformed for its detected format: event 1 is not a JSON object. Nothing was verified.')
  await loadAndVerify(page, 'Batch inclusion proof')
  const proof = JSON.parse(await box(page).inputValue())
  proof.proof.proof[0] = null
  expect(await check(JSON.stringify(proof))).toBe('Malformed for its detected format: proof step 1 is not a JSON object. Nothing was verified.')
  // A sentence of its own, so no engine words to disclose.
  await expect(page.locator('.vfy-error-detail')).toHaveCount(0)

  const big = JSON.stringify({ events: [], final_digest: 'x', padding: 'a'.repeat(300 * 1024) })
  const refusal = (kb: number) => `The text is ${kb} KB; this page checks up to 256 KB. Nothing was verified. ` +
    'A record made with a preset on /reference-check is under 6 KB: check that you pasted one record.'
  expect(await check(big)).toBe(refusal(Math.ceil(big.length / 1024)))
  // T2A.9: one byte over 256 KB is refused; exactly 256 KB is checked (here it is malformed, not too large).
  const errors: Error[] = []
  page.on('pageerror', (e) => errors.push(e))
  const edge = (n: number) => '{"events":[null],"final_digest":"abc"}'.padEnd(n, ' ')
  expect(await check(edge(256 * 1024 + 1))).toBe(refusal(257))
  expect(await check(edge(256 * 1024))).toBe('Malformed for its detected format: event 1 is not a JSON object. Nothing was verified.')
  expect(errors).toEqual([])
})

test('W13: a /verify verdict clears when the record text changes', async ({ page }) => {
  await openVerify(page)
  await loadAndVerify(page, 'Signed browser policy evaluation (untrusted)')
  await expect(verdict(page).locator('.vfy-verdict b')).toHaveText('UNTRUSTED')
  await box(page).press('End')
  await box(page).pressSequentially(' ')
  // No verdict is left beside the changed text; the card returns to its labelled preview.
  await expect(verdict(page)).toHaveText('')
  await expect(card(page).locator('.vfy-log')).toHaveCount(0)
  await expect(card(page).getByText('Preview · labels only · nothing checked yet')).toBeVisible()
})

test('W13: a /reference-check result clears when a preset, a control or a declared field changes', async ({ page }) => {
  await page.goto('/reference-check')
  const result = page.locator('.rc-output')
  const run = () => page.locator('.rc-policy').getByRole('button', { name: 'Run the reference check' }).click()
  for (const change of [
    () => page.getByRole('button', { name: /^Moderate/ }).click(),
    () => page.getByLabel('Refuse to disclose personal data (PII)').click(),
    () => page.getByLabel('Model', { exact: true }).pressSequentially('x'),
  ]) {
    await run()
    await expect(result.locator('.rc-verdict')).toContainText('synthetic decisions match the oracle')
    await change()
    await expect(result).toHaveCount(0)
    await expect(page.locator('.rc-verdict')).toHaveCount(0)
  }
})

test('M11.4: /simulation never shows the name Sigil, before or after signing', async ({ page }) => {
  await page.goto('/simulation')
  const sign = page.getByRole('button', { name: 'Sign this run → Origin Attestation', exact: true })
  await expect(sign).toBeVisible()
  expect(await page.locator('body').innerText()).not.toMatch(/\bSigil\b/)
  await sign.click()
  await expect(page.getByRole('button', { name: 'Download the Origin Attestation', exact: true })).toBeVisible()
  expect(await page.locator('body').innerText()).not.toMatch(/\bSigil\b/)
})

test('M11.4: /foundry text and accessible labels never say Passport', async ({ page }) => {
  await page.goto('/foundry')
  await expect(page.getByText('No credential-broker grant', { exact: true })).toBeVisible()
  await page.waitForLoadState('networkidle')
  expect(await page.locator('body').innerText()).not.toContain('Passport')
  const labels = await page.locator('[aria-label], [title], [alt]').evaluateAll((els) =>
    els.map((el) => ['aria-label', 'title', 'alt'].map((a) => el.getAttribute(a) ?? '').join(' ')))
  expect(labels.filter((label) => label.includes('Passport'))).toEqual([])
})

test('M11.5: the /security experiment 04 log does not call the allow-all preset naive', async ({ page }) => {
  await page.goto('/security')
  const panel = page.locator('#config-binding')
  await panel.getByRole('button', { name: 'Issue a reference check' }).click()
  const log = panel.locator('.sec-log')
  await expect(log).toContainText('reference check issued')
  await panel.getByRole('button', { name: 'Run the allow-all baseline' }).click()
  await expect(log).toContainText('the allow-all preset is graded on the same battery')
  expect(await log.innerText()).not.toMatch(/naive/i)
})

test('T2A.5: a re-chained TR-A002 under a Cyrillic look-alike name reads VOID and shows its code points', async ({ page }) => {
  const published = JSON.parse(readFileSync(new URL('../../public/proof/tr-a002.json', import.meta.url), 'utf8'))
  const name = LOOKALIKES[0] // Cyrillic capital Te, then "R-A002"
  expect(name.codePointAt(0)).toBe(0x0422)
  await openVerify(page)
  await box(page).fill(JSON.stringify(rechained(published, name), null, 2))
  await page.getByRole('button', { name: 'Verify', exact: true }).click()
  await expect(verdict(page).locator('.vfy-verdict b')).toHaveText('VOID')
  await expect(card(page).locator('.vfy-log li', { hasText: 'checked code points:' }))
    .toContainText('U+0422 U+0052 U+002D U+0041 U+0030 U+0030 U+0032')
})
