import { expect, test, type Page } from '@playwright/test'
import { NOW, loadCorpus } from '../../scripts/lib/record-corpus.mjs'
import { checkRecord } from '../../scripts/verify-record.mjs'
import { KIND_LABELS, parseArtifact } from '../../src/verify/detect.mjs'
import { codeWords, groupReport, lineLabel } from '../../src/verify/reportGroups.mjs'
import { replayPolicyEvaluation } from '@origin/verifier-core/policyEvaluation'

// Release 8, bundle parity (plan 5.3), run by `npm run record:parity:bundle` after a build. For every
// parity-corpus input, what /verify renders from the minified production bundle, with the page's
// clock fixed at the corpus's one verification time, equals what the terminal command's verifier
// (scripts/verify-record.mjs checkRecord, the same clock) gives, laid out as the page lays it out:
// the verdict and format words, the stated result, the headline, every line's tone, label and
// text in page order, and "What this establishes". No product hook: the page is driven as a visitor
// drives it. The scorecard's own wording is the page's; its re-run counts are compared. The source
// modules on a development server are covered by tests/e2e/r8-t2b1-record-parity.spec.ts.

type View = { verdict: string; words: string[]; result: unknown; headline: string | null; lines: string[]; scope: string | null }
type Line = { tone: string; label: string; text: string }
type Report = { verdict: string; error?: string; kind?: string; code?: number | null; formatScope?: string; headline?: string; scope?: string; lines?: Line[]
  result?: { status: string; label?: string; text: string; notTested?: string } }
type Summary = { matched: number; total: number; misses: number; over_grants: number; miss_rows: Array<{ direction: string }> }

// The page shows a parser's own message in a fold below one fixed sentence; engines word it differently.
const engineNeutral = (error: string) => error.startsWith('not valid JSON (') ? "not valid JSON (the engine's message)" : error

/** What the terminal command's verifier gives for one input, laid out as /verify lays it out. */
async function nodeView(text: string): Promise<View> {
  const { report } = (await checkRecord(Buffer.from(text, 'utf8'), { clock: { iso: NOW } })) as { report: Report }
  if (report.verdict === 'NOT VERIFIABLE') return { verdict: report.verdict, words: [engineNeutral(report.error!)], result: null, headline: null, lines: [], scope: null }
  const kind = report.kind!
  const groups = groupReport(report)
  const lines = [...groups.open, ...groups.checked, ...groups.notes].map((l: Line) => `${l.tone} ${lineLabel(kind, l.label)} — ${l.text}`)
  let result: unknown = null
  if (report.result) {
    const { label = null, text: said, notTested = null, status } = report.result
    const parsed = parseArtifact(text)
    const replay = (status === 'reproduced' || status === 'outside') && parsed.ok ? replayPolicyEvaluation(parsed.value) as { status: string; summary?: Summary } : null
    if (replay?.status === 'match') {
      const s = replay.summary!
      const stricter = s.miss_rows.filter((row) => row.direction === 'stricter').length
      result = { scorecard: true, label, rerun: [`${s.matched} of ${s.total}`, `${s.misses}: ${stricter} stricter, ${s.misses - stricter} looser`, `${s.over_grants}`], notTested }
    } else {
      result = { scorecard: false, said: label ? `${label} ${said}` : said, notTested }
    }
  }
  return {
    verdict: report.verdict,
    words: [report.code != null ? codeWords(kind, report.code) : KIND_LABELS[kind], ...(report.formatScope ? [report.formatScope] : [])],
    result, headline: report.headline!, lines, scope: `What this establishes: ${report.scope}`,
  }
}

/** What /verify renders for the text in its box, read in one evaluate. */
const pageView = (page: Page) => page.evaluate((): View => {
  const root = document.querySelector('.vfy-result')!
  const box = root.querySelector('.vfy-verdict')!
  const stated = root.querySelector('.vfy-stated')
  let result: unknown = null
  if (stated?.classList.contains('vfy-score')) {
    result = {
      scorecard: true, label: stated.querySelector('.vfy-score__label')!.textContent,
      rerun: [...stated.querySelectorAll('tbody tr')].map((tr) => tr.lastElementChild!.textContent),
      notTested: stated.querySelector('.vfy-score__untested')?.textContent ?? null,
    }
  } else if (stated) {
    const [said, notTested] = [...stated.querySelectorAll('p')].map((p) => p.textContent)
    result = { scorecard: false, said, notTested: notTested ?? null }
  }
  return {
    verdict: box.querySelector('b')!.textContent!,
    words: [...box.querySelectorAll(':scope > span')].map((s) => s.textContent!.startsWith('not valid JSON (') ? "not valid JSON (the engine's message)" : s.textContent!),
    result,
    headline: root.querySelector('p.section__lede')?.textContent ?? null,
    lines: [...root.querySelectorAll('.vfy-log li')].map((li) =>
      `${li.querySelector('.vfy-pill')!.className.match(/vfy-pill--(\w+)/)![1]} ${[...li.querySelectorAll(':scope > span:not(.vfy-pill)')].map((s) => s.textContent).join('')}`),
    scope: [...root.querySelectorAll('p.vfy-note')].find((p) => p.querySelector('b')?.textContent === 'What this establishes:')?.textContent ?? null,
  }
})

// The corpus is split into a fixed number of tests, each well inside the 30-second limit.
const PARTS = 6

for (let part = 0; part < PARTS; part += 1) {
  test(`the production bundle's /verify gives the terminal command's result, corpus part ${part + 1} of ${PARTS}`, async ({ page }) => {
    const corpus = (await loadCorpus()).filter((_, i) => i % PARTS === part)
    await page.clock.setFixedTime(NOW)
    await page.goto('/verify')
    const box = page.locator('#vfy-artifact')
    const verdict = page.locator('.vfy-result .vfy-verdict')
    const differences: string[] = []
    for (const { name, text } of corpus) {
      await box.fill(text)
      await expect(verdict).toHaveCount(0)
      const run = page.getByRole('button', { name: 'Verify', exact: true })
      const node = await nodeView(text)
      if (text.trim() === '') {
        // The page does not run on an empty box (its Verify control is marked unavailable); the command refuses it.
        await expect(run).toHaveAttribute('aria-disabled', 'true')
        expect(node.verdict, name).toBe('NOT VERIFIABLE')
        continue
      }
      await run.click()
      await expect(verdict).toHaveCount(1)
      const shown = await pageView(page)
      if (JSON.stringify(shown) !== JSON.stringify(node)) differences.push(`${name}\n  page: ${JSON.stringify(shown)}\n  node: ${JSON.stringify(node)}`)
    }
    expect(differences, `${corpus.length} inputs compared`).toEqual([])
    expect(corpus.length).toBeGreaterThan(5)
  })
}

test('the whole corpus is covered, at the one verification time', async () => {
  expect(NOW).toBe('2026-11-20T13:00:00.000Z')
  expect((await loadCorpus()).length).toBeGreaterThan(60)
})
