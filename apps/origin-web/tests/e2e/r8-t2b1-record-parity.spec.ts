import { expect, test } from '@playwright/test'
import { createHash } from 'node:crypto'
import { canonical } from '@origin/evidence/env-evidence'
import { CLOCK_NAME, NOW, loadCorpus, nodeResult } from '../../scripts/lib/record-corpus.mjs'
import { firstDifference } from '../../scripts/record-parity.mjs'

// Release 8, T2B1.3: the parity gate, browser side. The suite runs on the Vite dev server, so this
// imports the page's own modules as the dev server serves them, in one page.evaluate per engine,
// and checks canonical(), the SHA-256 the page uses (the pure-JS one in a browser) and the report
// for every corpus input against Node's. No hook is added to product code. The minified
// production bundle is covered by tests/bundle/r8-bundle-parity.spec.ts (npm run record:parity:bundle).

test('the browser and Node give the same canonical bytes, digest and report for every corpus input', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'mobile-chromium', 'one run per engine: the desktop project covers Chromium')
  test.setTimeout(60_000)
  const corpus = await loadCorpus()
  const sha256 = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex')
  const node: Record<string, { canonical: string; sha256: string | null; report: string }> = {}
  for (const { name, text } of corpus) node[name] = await nodeResult(text, canonical, sha256)

  await page.goto('/verify')
  // The path the dev server serves the evidence package at, read from the page's own verifier.
  const detect = await (await page.request.get('/src/verify/detect.mjs')).text()
  const evidenceUrl = detect.match(/from\s+"([^"]*\/packages\/evidence\/env-evidence\.mjs)"/)?.[1]
  expect(evidenceUrl, 'detect.mjs imports the evidence package from a path the dev server serves').toBeTruthy()

  const browser = await page.evaluate(async ({ inputs, now, clockName, evidenceUrl }) => {
    const detect = await import('/src/verify/detect.mjs')
    const size = await import('/src/verify/siteRecordSize.mjs')
    const ev = await import(evidenceUrl)
    type Report = { verdict: string; error?: string; [key: string]: unknown }
    const comparable = (r: Report) => r.verdict !== 'NOT VERIFIABLE' ? r
      : { verdict: r.verdict, error: String(r.error).startsWith('not valid JSON (') ? "not valid JSON (the engine's message)" : r.error }
    const out: Record<string, { canonical: string; sha256: string | null; report: string }> = {}
    for (const { name, text } of inputs) {
      let canon: string
      try { canon = ev.canonical(JSON.parse(text.trim())) } catch (e) { canon = `throws ${e instanceof SyntaxError ? 'SyntaxError' : 'other'}` }
      // As /verify: the size limit first, then the page's intake, then the verifier.
      const bytes = new TextEncoder().encode(text).length
      let report: Report
      if (bytes > size.MAX_VERIFY_BYTES) report = { verdict: 'NOT VERIFIABLE', error: size.tooLargeMessage(bytes) }
      else {
        const parsed = detect.parseArtifact(text)
        if (!parsed.ok) report = { verdict: 'NOT VERIFIABLE', error: parsed.error }
        else {
          try { report = await detect.verifyArtifact(parsed.value, { now, clockName }) } catch (e) { report = { verdict: 'NOT VERIFIABLE', error: (e as Error).message } }
        }
      }
      out[name] = { canonical: canon, sha256: canon.startsWith('throws') ? null : ev.sha256(canon), report: ev.canonical(comparable(report)) }
    }
    return out
  }, { inputs: corpus, now: NOW, clockName: CLOCK_NAME, evidenceUrl: evidenceUrl! })

  const differences: string[] = []
  for (const { name } of corpus) {
    for (const what of ['canonical', 'sha256', 'report'] as const) {
      const at = firstDifference(browser[name]?.[what], node[name][what])
      if (at >= 0) differences.push(`${name} (${testInfo.project.use.browserName ?? 'browser'}): ${what} differs from Node at byte ${at}`)
    }
  }
  expect(differences, `${corpus.length} inputs compared`).toEqual([])
  expect(corpus.length).toBeGreaterThan(60)
})
