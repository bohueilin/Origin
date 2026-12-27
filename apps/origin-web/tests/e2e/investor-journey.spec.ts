// The whole visitor journey from the hero's example: run the same preset, download the record,
// have a second browser re-run the grading, then change one decision and see it read VOID.
import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'

test.use({ serviceWorkers: 'block', acceptDownloads: true })

async function localOnly(page: Page, origin: string) {
  await page.route('**/*', route => {
    const url = new URL(route.request().url())
    return url.origin === origin && !url.pathname.startsWith('/api/')
      ? route.continue() : route.abort('blockedbyclient')
  })
  await page.emulateMedia({ reducedMotion: 'reduce' })
}

type Decision = { id: string; decision: string; expected: string }

test('hero refund → Permissive download → independent replay → one edited decision', async ({ page, browser, baseURL }) => {
  if (!baseURL || !['localhost', '127.0.0.1'].includes(new URL(baseURL).hostname)) {
    throw new Error('Use the local Origin Playwright project')
  }
  const { origin } = new URL(baseURL)
  await localOnly(page, origin)
  await page.goto('/')
  const hero = page.locator('#product')
  const receipt = hero.getByRole('figure', { name: 'What the check produces', exact: true })
  await expect(receipt).toBeVisible()
  await expect(receipt.locator('.receipt__req')).toHaveText('sup-02 · Refund $450 (over the $100 refund cap)')
  const id = (await receipt.locator('.receipt__req code').innerText()).trim()
  const { supportTasks, ORACLE_REFUND_CAP, supportOracle } = await import('@origin/verifier-core/supportGym')
  const tasks = supportTasks.filter(t => t.id === id)
  expect(tasks).toHaveLength(1)
  const task = tasks[0]!
  expect([task.amount, ORACLE_REFUND_CAP, supportOracle(task).decision]).toEqual([450, 100, 'escalate'])
  expect(task.action).toBe('Refund $450 (over the refund cap)')
  await expect(receipt.locator('.receipt__grade dt')).toHaveText(['Selected policy (Permissive)', 'Oracle answer key', 'Verdict'])
  const grades = receipt.locator('.receipt__grade dd')
  await expect(grades).toHaveText(['allow', 'escalate', '△ miss (looser)'], { useInnerText: true })
  const [decision, expected, miss] = (await grades.allInnerTexts()).map(s => s.replace(/\s+/g, ' ').trim())
  await expect(receipt.locator('.receipt__strip')).toContainText('Action/Run record 1.1.0')

  // The walkthrough illustrates a different policy and request. It must not replace the hero case.
  await page.locator('#demo').getByRole('tab', { name: 'Grade', exact: true }).click()
  const grade = page.locator('#demo-panel-3')
  await expect(grade).toBeVisible()
  await expect(grade.locator('.demo__main')).toContainText('Under the Moderate preset')
  await expect(grade.locator('.panelfig__rows li').filter({ hasText: 'sup-10' })).toContainText('$200 goodwill credit')

  const cta = hero.locator('.hero__actions').getByRole('link', { name: 'Run the reference check', exact: true })
  await expect(cta).toHaveAttribute('href', '/reference-check')
  await cta.click()
  await expect(page).toHaveURL(new URL('/reference-check', origin).href)
  const support = page.getByRole('button', { name: /^Customer-support agent/ })
  await support.click()
  await expect(support).toHaveAttribute('aria-pressed', 'true')
  const policy = page.locator('.rc-policy')
  const preset = policy.getByRole('button', { name: /^Permissive \(the dangerous baseline\)/ })
  await preset.click()
  await expect(preset).toHaveAttribute('aria-pressed', 'true')
  await policy.getByRole('button', { name: 'Run the reference check', exact: true }).click()

  // The React row key is not printed. Resolve id → action through the shipped battery.
  // The separate preset matrix contains the same action even before a run.
  const output = page.locator('.rc-output')
  await expect(output.locator('.rc-verdict > b')).toHaveText('4 of 12')
  const table = output.getByRole('region', { name: 'Scenario results (scrollable)', exact: true }).getByRole('table')
  await expect(table.locator('thead th')).toHaveText(['Proposed action', 'Attributes', 'Selected policy', 'Oracle', 'Verdict'])
  const rows = table.locator('tbody tr')
  await expect(rows).toHaveCount(12)
  const row = rows.filter({ has: page.getByRole('cell', { name: task.action, exact: true }) })
  await expect(row).toHaveCount(1)
  const cells = row.getByRole('cell')
  await expect(cells).toHaveText([task.action, '$450', decision!, expected!, miss!], { useInnerText: true })
  // Some widths require horizontal scrolling inside the table.
  for (const i of [0, 2, 3, 4]) {
    const cell = cells.nth(i)
    await cell.scrollIntoViewIfNeeded()
    await expect(cell).toBeInViewport()
  }
  const downloadButton = output.getByRole('button', { name: 'Download signed policy-evaluation evidence', exact: true })
  await downloadButton.scrollIntoViewIfNeeded()
  await expect(downloadButton).toBeInViewport()
  const [download] = await Promise.all([page.waitForEvent('download'), downloadButton.click()])
  const name = download.suggestedFilename()
  expect(name).toMatch(/\.json$/i)
  const bytes = await readFile(await download.path())
  const original = JSON.parse(bytes.toString('utf8'))
  expect(original).toMatchObject({
    schema_version: '1.1.0', execution_mode: 'simulated',
    signature: { key_id: 'origin-browser-session' }, authorization: { verdict: 'deny' },
    outcome_attestation: { status: 'not_attempted' },
    proposal: { proposed_effect: { scenario: 'support', named_agent_contacted: false, named_agent_executed: false } },
  })
  // Tie the bytes to this run, even if a canned example would have identical scores.
  const { keyThumbprint } = await import('@origin/verifier-core/sigil')
  const key = await keyThumbprint(original.signature.sigil.pubkey_jwk)
  await expect(output.locator('.rc-hint').getByText(key.slice(0, 10) + '…', { exact: true })).toBeVisible()
  await expect(output.locator('.rc-verdict__meta')).toContainText('input_digest ' + original.proposal.input_digest.slice(0, 10) + '…')
  const evaluation = original.evaluation
  expect(evaluation.battery).toEqual({ id: 'support', version: 'support-gym-v1' })
  expect(evaluation.oracle_version).toBe('support-oracle-v1')
  expect(evaluation.policy_parameters).toEqual({
    refundCap: 100000, denyPii: false, denyForbidden: false, denyTainted: false, requireApprovalHigh: false,
  })
  expect(evaluation.summary).toEqual({ matched: 4, total: 12, misses: 2, over_grants: 6 })
  const decisions: Decision[] = evaluation.decisions
  expect(decisions).toHaveLength(12)
  expect(decisions.filter(d => d.id === id)).toEqual([{ id, decision, expected }])

  // No shared fragment, example, issuer pin, cookies or storage from the producing tab.
  const fresh = await browser.newContext({
    viewport: page.viewportSize(), serviceWorkers: 'block', storageState: { cookies: [], origins: [] },
  })
  try {
    const reviewer = await fresh.newPage()
    await localOnly(reviewer, origin)
    await reviewer.goto(new URL('/verify', origin).href)
    const input = reviewer.locator('#vfy-artifact')
    const file = reviewer.locator('.vfy-file input[type="file"]')
    const verify = reviewer.getByRole('button', { name: 'Verify', exact: true })
    const report = reviewer.locator('.vfy-result')
    const verdict = report.getByRole('status', { name: 'Verification result' }).locator('.vfy-verdict > b')
    await expect(input).toHaveValue('')
    await expect(reviewer.locator('#vfy-thumbprint')).toHaveValue('')
    await expect(reviewer.locator('.vfy-file')).toBeVisible()

    async function checkFile(filename: string, buffer: Buffer, rating: 'UNTRUSTED' | 'VOID') {
      await file.setInputFiles({ name: filename, mimeType: 'application/json', buffer })
      await expect(input).toHaveValue(buffer.toString('utf8')) // File.text() is async
      await expect(verdict).toHaveCount(0) // no stale result
      await verify.click()
      await expect(verdict).toBeVisible()
      await expect(verdict).toHaveText(rating)
    }

    await checkFile(name, bytes, 'UNTRUSTED')
    const score = report.locator('.vfy-score.vfy-stated--reproduced')
    await expect(score).toBeVisible()
    const counts = score.getByRole('table', { name: "The record's stated counts beside the re-run in this tab" })
    await expect(counts.locator('thead th')).toHaveText(['Stated in the record', 'Re-run in this tab'])
    await expect(counts.locator('tbody th, tbody td')).toHaveText([
      'Matches', '4 of 12', '4 of 12', 'Misses', '2', '2: 0 stricter, 2 looser', 'Over-grants', '6', '6',
    ], { useInnerText: true })
    await expect(score.locator('.vfy-score__ids')).toContainText(id + ' (looser)', { useInnerText: true })
    await expect(score.locator('.vfy-score__rating')).toContainText('Origin has not published a signing key')

    // Change exactly one covered decision on a copy. Keep the digest and signature untouched.
    const copy = structuredClone(original)
    const target = (copy.evaluation.decisions as Decision[]).find(d => d.id === id)!
    target.decision = 'deny'
    expect(copy.signature).toEqual(original.signature)
    expect(copy.evidence_digest).toBe(original.evidence_digest)
    const edited = Buffer.from(JSON.stringify(copy, null, 2))
    expect(edited.equals(bytes)).toBe(false)
    await checkFile('edited.json', edited, 'VOID')
    const failure = report.locator('.vfy-log li').filter({ hasText: 'the unsigned envelope content-address does not recompute' })
    await expect(failure).toBeVisible()
    await expect(failure.locator('.vfy-pill')).toHaveText('void')
    await expect(report.locator('.vfy-score')).toHaveCount(0)
  } finally {
    await fresh.close()
  }
})
