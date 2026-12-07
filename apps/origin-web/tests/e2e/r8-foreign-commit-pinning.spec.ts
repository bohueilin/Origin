import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { recheckCommand } from '../../src/shared/recheck'
import { releaseCommit } from '../../scripts/lib/pinning.mjs'

// Release 8, release pinning: a record that names another commit, and a command to fetch it, is checked
// on /verify. The page requests nothing that names that commit or its host, and the re-check
// command it copies names only this build's commit (none on a local build). The record command's
// side is scripts/pinning.test.mjs.

const OTHER = 'fedcba9876543210fedcba9876543210fedcba98'

test('/verify neither fetches nor copies a commit that a record names', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'mobile-chromium', 'one run is enough: no layout is checked')
  const requests: string[] = []
  page.on('request', (request) => requests.push(request.url()))
  await page.addInitScript(() => {
    const writes: string[] = []
    Object.defineProperty(window, '__writes', { value: writes })
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (text: string) => (writes.push(text), Promise.resolve()) } })
  })
  const record = JSON.parse(readFileSync('src/verify/fixtures/break/record-moderate-fresh.json', 'utf8'))
  const text = JSON.stringify({ ...record, source_commit: OTHER, recheck: `git clone https://example.invalid/other.git origin && cd origin && git checkout ${OTHER}` }, null, 2)

  await page.goto('/verify')
  await page.locator('#vfy-artifact').fill(text)
  await page.getByRole('button', { name: 'Verify', exact: true }).click()
  await expect(page.locator('.vfy-result .vfy-verdict b')).toHaveText('VOID')
  await page.getByRole('button', { name: 'Copy the re-check command' }).click()
  const copied = await page.evaluate(() => (window as unknown as { __writes: string[] }).__writes)
  // The commit the server's build was stamped with, read as vite.config.ts reads it.
  const own = releaseCommit(JSON.parse(readFileSync('public/trust/gates-summary.json', 'utf8')))
  expect(copied).toEqual([recheckCommand(own)])
  expect(copied[0]).not.toContain(OTHER)
  expect(requests.filter((url) => url.includes(OTHER) || url.includes('example.invalid'))).toEqual([])
})
