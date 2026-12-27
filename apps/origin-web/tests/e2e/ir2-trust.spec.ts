import { readFileSync } from 'node:fs'
import { test, expect, type Browser, type Page } from '@playwright/test'
import { FILES, measure, parseFiles, type Files, type Measurement } from './measurement-fixture.ts'

// Second design release, S2 and S3: the words and numbers /trust adds.
//
// S2. One Labs measurement, stated after the scoreboard: a table of three arms, the limit on its
// headline figure, the notice that only totals remain, what the fractions count, and four
// thresholds, each beside its measured value. Every figure is computed here from the three
// published files as the server sends them (measurement-fixture.ts) and compared with the page,
// so the page cannot quote a number the files do not hold. S3. A key to the scoreboard's suite
// names, and one line that says what Foundry is. All of it is static HTML outside the node the
// scoreboard script replaces, so it reads the same in print, when that script's fetch fails and
// without JavaScript. Layout is in r8-ir2-trust-layout.spec.ts.

const localOnly = (page: Page) => page.route('**/*', (route) => {
  const url = new URL(route.request().url())
  return ['localhost', '127.0.0.1'].includes(url.hostname) && !url.pathname.startsWith('/api/') ? route.continue() : route.abort('blockedbyclient')
})

test.beforeEach(async ({ page }) => {
  await localOnly(page)
})

/** The three files as the server sends them: each 200 and JSON with no redirect, and byte for byte the pinned file. */
async function servedFiles(page: Page): Promise<Files> {
  const bytes = {} as Record<keyof Files, Buffer>
  for (const name of Object.keys(FILES) as (keyof Files)[]) {
    const response = await page.request.get(FILES[name].href, { maxRedirects: 0 })
    expect(response.status(), FILES[name].href).toBe(200)
    expect(response.headers()['content-type'], FILES[name].href).toContain('application/json')
    bytes[name] = await response.body()
  }
  return parseFiles(bytes)
}

/** The section's words outside the table, in page order, with every number taken from the files. */
function sentencesOf(m: Measurement): string[] {
  const [, a1, a2] = m.arms
  const { thresholds, a2AgainstA1: step, a2: { dimensions, obstacles, hazards } } = m
  return [
    `This is a Labs experiment, separate from the agent reference check. Origin Labs tested two changes to the Foundry perceiver, the step that reads a floor image into a grid. The first printed grid-reference numbers on the plan and explained them in the legend sent to the model. The second also added a counting prompt. The run is dated ${m.date}. It used ${m.floors} synthetic floors, each drawn in three styles, so each arm (one test condition) read ${m.plans} plans with the model ${m.model} (through Cerebras, temperature ${m.temperature}). A deterministic scorer graded every parsed plan against the generated floor. An anchor is the start, item or drop cell.`,
    `The figure for grid references and their legend, without the counting prompt, is A1's ${a1.exact.fraction}. The step from A1 to A2 is not statistically significant (${step.wins} wins, ${step.losses} losses and ${step.ties} ties in ${step.pairs} pairs; sign test p = ${step.p}).`,
    `Only the totals remain. The per-plan results behind these figures no longer exist. The output folder was never committed, and its last copy was overwritten on ${m.overwritten}. The totals, paired comparisons and verdict counts are attested only: they cannot be recomputed from retained data. That the thresholds below were set before the run is also the result file's own statement. The synthetic plans can be regenerated from the recorded seed, and the test can be run again against a live model. A re-run can check the result statistically. It cannot reproduce it bit for bit. The numbers hold under this scorer on this dataset; no broader claim is made.`,
    `Each fraction in the table is the number of scored plans with all three anchors in the exact cells, out of all scored plans in that arm. One parse in arm A1 and one in arm A2 were voided by Foundry's deterministic gate, counted as unparsed and left out. A repeat of the baseline (arm A0R) agreed with A0 on all ${m.plans} plans about whether all three anchors were exact. Some of its cell-level scores differed; their overall means each moved by less than ${m.repeatWithin}. The three styles of one floor are not independent, so the number of independent cases is nearer ${m.floors} than ${m.plans}, and the p value is not exact.`,
    'The result file states that four thresholds were written into the approved plan before any arm ran. For arm A2, each threshold and the measured value:',
    `All three anchors exact. Threshold: ${thresholds.anchors} of scored plans. A2 measured ${a2.exact.fraction} (${a2.exact.percent}).`,
    `Dimensions match. Threshold: ${thresholds.dimensions} of scored plans. A2 measured ${dimensions.fraction} (${dimensions.percent}).`,
    `Obstacle cells, mean F1 score. Threshold: ${thresholds.obstacles}. A2 measured ${obstacles.f1} over the ${obstacles.plans} plans where obstacle cells appear.`,
    `Hazard cells, mean F1 score. Threshold: ${thresholds.hazards}. A2 measured ${hazards.f1} over the ${hazards.plans} plans where hazard cells appear.`,
    `F1 is a 0-to-1 score of how well the marked cells match. The mean is taken over the scored plans where that kind of cell appears in the floor or in the parse. The file records this rule: no fine-tuning if arm A2 meets all four thresholds. The recorded decision: fine-tuning was judged unnecessary for this task at these thresholds. The file's code for it is ${m.verdict}.`,
  ]
}

/** Runs a check on /trust in the four states its static parts must survive: scoreboard drawn,
 *  print, the scoreboard's fetch aborted, JavaScript off. */
async function inEachState(page: Page, browser: Browser, baseURL: string | undefined, check: (on: Page, state: string) => Promise<void>) {
  await page.goto('/trust')
  await expect(page.locator('#gates-scoreboard tbody tr').first()).toBeVisible()
  await check(page, 'scoreboard drawn')
  await page.emulateMedia({ media: 'print' })
  await check(page, 'print')
  await page.emulateMedia({ media: 'screen' })

  await page.route('**/trust/gates-summary.json', (route) => route.abort('failed'))
  const aborted = page.waitForEvent('requestfailed', (request) => request.url().endsWith('/trust/gates-summary.json'))
  await page.goto('/trust')
  await aborted
  await expect(page.locator('#gates-scoreboard .gates-static')).toBeVisible()
  await check(page, 'scoreboard fetch aborted')

  const context = await browser.newContext({ javaScriptEnabled: false })
  try {
    const plain = await context.newPage()
    await localOnly(plain)
    await plain.goto(`${baseURL}/trust`)
    await expect(plain.locator('#gates-scoreboard .gates-static')).toBeVisible()
    await check(plain, 'JavaScript off')
  } finally {
    await context.close()
  }
}

test('S2: the measurement is a section of its own, after the scoreboard and before the data table', async ({ page }) => {
  await page.goto('/trust')
  const section = page.getByRole('region', { name: 'How one Labs result was measured.', exact: true })
  await expect(section).toHaveAttribute('id', 'how-we-measure')
  await expect(section).toHaveAttribute('aria-labelledby', 'measure-title')
  await expect(section.locator('.kicker')).toHaveText('Origin Labs measurement')
  await expect(section.getByRole('heading', { level: 2 })).toHaveText('How one Labs result was measured.')
  const sections = await page.locator('main > section').evaluateAll((all) => all.map((s) => s.id))
  expect(sections.slice(sections.indexOf('gated'), sections.indexOf('data') + 1)).toEqual(['gated', 'how-we-measure', 'data'])
  // The scoreboard script replaces what is inside #gates-scoreboard, so the section is not in it.
  await expect(page.locator('#gates-scoreboard #how-we-measure')).toHaveCount(0)
})

test('S2: the blocks stand in reading order, with the limit on the headline figure directly under the table', async ({ page }) => {
  await page.goto('/trust')
  const order = ['.editorial-heading', '.editorial-table-wrap', '#measure-quote', '.editorial-note', '#measure-denominators', '#measure-bars-lead', '.measure-bars', '#measure-decision', '.measure-files']
  // Each block on the page, named by the selector it answers to, or shown as it is if there is none.
  const blocks = await page.locator('#how-we-measure > .shell > *').evaluateAll((els, selectors) => els.map((el) => selectors.find((s) => el.matches(s)) ?? el.outerHTML.slice(0, 80)), order)
  expect(blocks).toEqual(order)
  await expect(page.locator('#how-we-measure .editorial-note > #measure-retention')).toBeVisible()
  await expect(page.locator('#how-we-measure .measure-bars > li')).toHaveCount(4)
})

test('S2: the three published files are served as pinned, and the three links point at them', async ({ page }) => {
  await page.goto('/trust')
  await servedFiles(page)
  const list = page.locator('#how-we-measure').getByRole('list', { name: 'Published files for this measurement' })
  // With its bullets off, VoiceOver in Safari stops announcing a list unless the role is written.
  await expect(list).toHaveAttribute('role', 'list')
  const links = list.getByRole('link')
  await expect(links).toHaveText(['Result file', 'Provenance and corrections', 'Note on what can be recomputed'])
  expect(await links.evaluateAll((all) => all.map((a) => a.getAttribute('href')))).toEqual([FILES.result.href, FILES.provenance.href, FILES.kept.href])
  for (const link of await links.all()) await expect(link).toBeVisible()
})

test('S2: the table gives each arm the plans, scored, unparsed and exact counts of the result file', async ({ page }) => {
  await page.goto('/trust')
  const { arms } = measure(await servedFiles(page))
  const table = page.getByRole('region', { name: 'Measurement table, horizontally scrollable', exact: true })
    .getByRole('table', { name: 'Labs experiment: exact anchor placement on synthetic plans', exact: true })
  await expect(table.locator('caption')).toBeVisible()
  // What the fractions count and leave out is said further down, so the table points to it.
  await expect(table).toHaveAccessibleDescription(/^Each fraction in the table is the number of scored plans .+ counted as unparsed and left out\./)
  await expect(table.locator('thead th')).toHaveText(['Arm', 'All three anchors exact', 'Plans', 'Scored', 'Unparsed'])
  const rows = table.locator('tbody tr')
  await expect(rows).toHaveCount(3)
  expect(await rows.evaluateAll((all) => all.map((tr) => tr.getAttribute('data-measure-arm')))).toEqual(arms.map(({ arm }) => arm))
  for (const [i, { name, plans, scored, unparsed, exact }] of arms.entries()) {
    const head = rows.nth(i).locator('th[scope="row"]')
    await expect(head).toBeVisible()
    // As drawn: the row head is not set in the capitals of the column heads.
    await expect(head).toHaveText(name, { useInnerText: true })
    await expect(rows.nth(i).locator('td')).toHaveText([`${exact.fraction} (${exact.percent})`, `${plans}`, `${scored}`, `${unparsed}`], { useInnerText: true })
  }
})

test('S2: the verdict is set as code, and each lead-in is bold', async ({ page }) => {
  await page.goto('/trust')
  const m = measure(await servedFiles(page))
  await expect(page.locator('#measure-decision code')).toHaveText(m.verdict)
  await expect(page.locator('#measure-retention b')).toHaveText('Only the totals remain.')
  await expect(page.locator('.measure-bars b')).toHaveText(['All three anchors exact.', 'Dimensions match.', 'Obstacle cells, mean F1 score.', 'Hazard cells, mean F1 score.'])
})

test('S2: no percentage stands without its fraction, 94.4% is always arm A2, and each limit is stated in the right words', async ({ page }) => {
  await page.goto('/trust')
  const m = measure(await servedFiles(page))
  const section = page.locator('#how-we-measure')
  await expect(section).toBeVisible()
  const { cells, rows, sentences } = await section.evaluate((el) => {
    const texts = (selector: string) => [...el.querySelectorAll(selector)].map((node) => (node.textContent ?? '').replace(/\s+/g, ' ').trim())
    return { cells: texts('td'), rows: texts('tbody tr'), sentences: texts('p, li').flatMap((text) => text.split(/(?<=\.) (?=[A-Z])/)) }
  })
  const measured = [...m.arms.map(({ exact }) => exact), m.a2.dimensions]
  const thresholds = [m.thresholds.anchors, m.thresholds.dimensions]
  const seen = new Set<string>()
  for (const unit of [...cells, ...sentences]) for (const percent of unit.match(/\d+(?:\.\d+)?%/g) ?? []) {
    seen.add(percent)
    const share = measured.find((s) => s.percent === percent)
    // A measured percentage shares its cell or sentence with its "N of M". The only others are
    // the two thresholds, each in a sentence that begins by saying so.
    if (share) expect(unit, `${percent} without ${share.fraction}`).toMatch(new RegExp(`(?<!\\d)${share.fraction}(?!\\d)`))
    else {
      expect(thresholds, `${percent} is neither a measured figure nor a threshold`).toContain(percent)
      expect(unit, `${percent} is not introduced as a threshold`).toMatch(/^Threshold:/)
    }
  }
  expect([...seen].sort()).toEqual([...measured.map((s) => s.percent), ...thresholds].sort())
  const a2 = m.arms[2].exact.percent
  for (const unit of [...rows, ...sentences]) if (unit.includes(a2)) expect(unit, `${a2} where A2 is not named`).toMatch(/\bA2\b/)
  await expect(page.locator('#measure-retention')).toContainText('attested only: they cannot be recomputed from retained data')
  // That the thresholds came first is the file's statement, given as such in one place and nowhere
  // in the page's own voice.
  await expect(page.locator('#measure-bars-lead')).toHaveText(/^The result file states that .+ before any arm ran\./)
  expect((await section.textContent())?.match(/before any arm ran/g)).toHaveLength(1)
  // The repeat agreed with the baseline on one yes-or-no question, so its sentence names it. The
  // scores of single plans are lost, but the totals show that one moved by over 0.15, so the page
  // may not say that they differ slightly.
  expect(sentences.filter((sentence) => sentence.includes('A0R'))).toEqual([expect.stringMatching(/ about whether all three anchors were exact\.$/)])
  await expect(section).not.toContainText(/slight/i)
})

test('S2: the section as drawn says what the published files give, also in print, with the scoreboard fetch aborted and without JavaScript', async ({ page, browser, baseURL }) => {
  const m = measure(await servedFiles(page))
  const [opening, ...rest] = sentencesOf(m)
  // innerText is what is drawn: it leaves out hidden words. Capitals are a matter of style, so case is
  // ignored. The section is read whole: a hidden cell read by itself still gives its words.
  const drawn = [
    'Origin Labs measurement', 'How one Labs result was measured.', opening,
    'Labs experiment: exact anchor placement on synthetic plans', 'Arm\tAll three anchors exact\tPlans\tScored\tUnparsed',
    ...m.arms.map(({ name, plans, scored, unparsed, exact }) => [name, `${exact.fraction} (${exact.percent})`, plans, scored, unparsed].join('\t')),
    ...rest, 'Result file', 'Provenance and corrections', 'Note on what can be recomputed',
  ].join('\n')
  await inEachState(page, browser, baseURL, async (on, state) => {
    await expect(on.locator('#how-we-measure'), state).toHaveText(drawn, { useInnerText: true, ignoreCase: true })
  })
  // With only a clause hidden, or only a cell, the same comparison must fail.
  const section = page.locator('#how-we-measure')
  for (const change of [['counted as unparsed and left out', '<span hidden>$&</span>'], ['<td>71</td>', '<td hidden>71</td>']]) {
    await page.goto('/trust')
    await section.evaluate((el, [shown, hidden]) => { el.innerHTML = el.innerHTML.replace(shown, hidden) }, change)
    await expect(section, `hidden: ${change[0]}`).not.toHaveText(drawn, { useInnerText: true, ignoreCase: true })
  }
})

// S3.1, in page order: each label as the key writes it, and its plain words.
const KEY = [
  ['ts:', 'A TypeScript build or test suite.'],
  ['py:', 'A Python test suite.'],
  ['ev:', 'An evidence check: a script re-runs a verification, such as the TR-A002 hash chain.'],
  ['origin-web', 'This website.'],
  ['janus', 'Prototypes of a credential broker for agents and of a console that traces agent runs.'],
  ['cobra, chronos', 'Python research tools that look for ways to cheat a verifier, patch it and measure again.'],
  ['chronos-ui', 'The user interface for the Chronos tools.'],
  ['@origin/evidence, @origin/verifier-core', 'Shared packages for evidence records and their verification.'],
  ['honesty-lint', "Checks on this site's own wording: banned claims, required limit statements and launch contracts, plus the recording contract."],
]

test('S3: the key to the suite names is whole with the scoreboard drawn, in print, with its fetch aborted and without JavaScript', async ({ page, browser, baseURL }) => {
  await inEachState(page, browser, baseURL, async (on, state) => {
    const key = on.locator('#gated .gates-key')
    await expect(key, state).toBeVisible()
    await expect(key.locator('.gates-key__title'), state).toHaveText('What the suite names mean')
    await expect(key.locator('dt'), state).toHaveText(KEY.map(([label]) => label))
    await expect(key.locator('dd'), state).toHaveText(KEY.map(([, words]) => words))
  })
})

test('S3: the key explains every prefix and bare name the served scoreboard shows, and no name it does not show', async ({ page }) => {
  await page.goto('/trust')
  // A key label is the text of one <code> in a <dt>.
  const labels = await page.locator('#gated .gates-key dt code').allTextContents()
  const summary = await (await page.request.get('/trust/gates-summary.json')).json() as { suites: { name: string }[] }
  const names = summary.suites.map(({ name }) => name)
  expect(names.length).toBeGreaterThan(0)
  for (const name of names) expect(labels, `no key label for "${name}"`).toContain(name.includes(':') ? name.slice(0, name.indexOf(':') + 1) : name)
  for (const label of labels.filter((l) => !l.endsWith(':'))) expect(names.some((name) => name.split(/[\s():+]+/).includes(label)), `"${label}" is in no suite name`).toBe(true)
})

test('S3: the Foundry row of the data table says what Foundry is', async ({ page }) => {
  await page.goto('/trust')
  const cell = page.locator('#data .editorial-table tbody tr').nth(2).locator('td').first()
  await expect(cell).toContainText('Foundry image processing')
  await expect(cell.locator('.data-gloss')).toBeVisible()
  await expect(cell.locator('.data-gloss')).toHaveText('Origin Labs demo: reads a floor image into a grid.')
})

// The fixture's refusals, each tried on a copy of the parsed files in which one thing is changed.
// A change must be refused for its own reason: any other error does not count.
const overall = (files: Files, arm: 'A0R' | 'A1' | 'A2') => files.result.arms[arm].grouped.overall
const pre = (files: Files) => files.result.preregistration
const exact = (entries: Files['result']['noiseFloor']) => entries.find((entry) => entry.metric === 'anchorsExact')!
const obstaclesF1 = (entries: Files['result']['noiseFloor']) => entries.find((entry) => entry.metric === 'obstaclesF1')!
const CHANGES: [change: string, refusedFor: RegExp, apply: (files: Files) => void][] = [
  ['another study', /study kind changed/, (f) => { f.result.kind = 'perceiver-baseline' }],
  ['another date', /study date changed/, (f) => { f.result.date = '2026-07-30' }],
  ['another bench', /study bench changed/, (f) => { f.result.bench = 'perceiver-bench@1' }],
  ['the scope replaced', /study scope changed/, (f) => { f.result.scope = 'customer workflows' }],
  ['the floors as a string', /floors must be an integer/, (f) => { Object.assign(f.result, { floors: '24' }) }],
  ['the provenance of another result', /the provenance file belongs to another result/, (f) => { f.provenance.companion_to = 'perceiver-baseline-2026-08-01.json' }],
  ['the retention note stops covering the provenance file', /the retention note no longer covers perceiver-gridrefs-ab-2026-08-01-provenance\.json/, (f) => { f.kept.applies_to = f.kept.applies_to.filter((name) => !name.includes('provenance')) }],
  ['the note dated another day', /the retention note no longer dates the overwrite/, (f) => { f.kept.date = '2026-08-05' }],
  ['another host for the model', /the provenance file no longer names the model and Cerebras/, (f) => { f.provenance.provenance.model = 'gemma-4-31b via another host' }],
  ['the temperature as a string', /the temperature must be a finite number/, (f) => { Object.assign(f.provenance.provenance, { temperature: '0.1' }) }],
  ['another dataset', /the provenance file gives another dataset/, (f) => { f.provenance.provenance.dataset = 'origin-synthetic-floors-v2, 48 floors x 3 styles' }],
  ['a fifth arm', /the arms changed/, (f) => { Object.assign(f.result.arms, { A3: f.result.arms.A2 }) }],
  ['the repeat run under another condition', /A0R is no longer a repeat of A0/, (f) => { f.result.arms.A0R.condition.variant = 'counting' }],
  ['A1 and A2 swapped', /A1: condition changed/, ({ result: { arms } }) => { [arms.A1, arms.A2] = [arms.A2, arms.A1] }],
  ['only their conditions swapped', /A1: condition changed/, ({ result: { arms } }) => { [arms.A1.condition, arms.A2.condition] = [arms.A2.condition, arms.A1.condition] }],
  ['a style dropped from A1', /A1: the styles changed/, (f) => { delete f.result.arms.A1.grouped.byStyle.sketch }],
  ['the A1 counts as strings', /A1: plans, scored and unparsed must be integers/, (f) => { Object.assign(overall(f, 'A1'), { scored: '71' }) }],
  ['A1 read 73 plans', /A1: plans must be floors times styles/, (f) => { overall(f, 'A1').n = 73 }],
  ['A1 scored one plan too many', /A1: scored \+ unparsed must equal plans/, (f) => { overall(f, 'A1').scored = 72 }],
  ['A1 counted over all 72 plans', /A1: 65\/72 does not reproduce the stored rate/, (f) => { Object.assign(overall(f, 'A1'), { scored: 72, unparsed: 0 }); f.result.arms.A1.gateVerdicts.VOID = 0 }],
  ['the A1 rate nudged', /A1: 64\/71 does not reproduce the stored rate/, (f) => { overall(f, 'A1').anchorAccuracy = 0.905 }],
  ['the A1 rate as a string', /A1: the rate must be a finite number/, (f) => { Object.assign(overall(f, 'A1'), { anchorAccuracy: '0.9014084507042254' }) }],
  ["A1's voided plan missing from the gate's count", /A1: the unparsed plans must be the ones the gate voided/, (f) => { f.result.arms.A1.gateVerdicts.VOID = 0 }],
  ['A2 lost a second plan', /the unparsed counts changed/, (f) => { Object.assign(overall(f, 'A2'), { scored: 70, unparsed: 2, anchorAccuracy: 66 / 70 }); f.result.arms.A2.gateVerdicts.VOID = 2 }],
  ['the repeat differs on one plan', /A0R against A0: the repeat no longer agrees on every plan about whether all three anchors were exact/, (f) => { Object.assign(exact(f.result.noiseFloor), { ties: 71, losses: 1 }) }],
  ['the repeat equal to A0 on every obstacle score', /A0R against A0: the number of plans whose cell-level scores differ changed/, (f) => { Object.assign(obstaclesF1(f.result.noiseFloor), { wins: 0, ties: 72, losses: 0 }) }],
  ["the repeat's paired obstacle scores moved by 0.01", /A0R against A0: a mean cell-level score moved by 0\.01 or more/, (f) => { obstaclesF1(f.result.noiseFloor).meanDelta = -0.01 }],
  ["the repeat's stored human-only mean moved by 0.01 more", /A0R against A0: a mean cell-level score moved by 0\.01 or more/, (f) => { overall(f, 'A0R').meanRoleF1.humanOnly += 0.01 }],
  ['the obstacle entry of the repeat dropped', /A0R against A0: expected one obstaclesF1 comparison/, (f) => { f.result.noiseFloor = f.result.noiseFloor.filter((entry) => entry.metric !== 'obstaclesF1') }],
  ['p nudged', /A2 against A1: the stored p changed/, (f) => { exact(f.result.paired.A2_vs_A1).signTestP = 0.446 }],
  ['a conflicting entry appended', /A2 against A1: expected one anchorsExact comparison/, (f) => { f.result.paired.A2_vs_A1.push({ ...exact(f.result.paired.A2_vs_A1), wins: 9 }) }],
  ['a tie dropped', /A2 against A1: wins, losses and ties must add up to the pairs/, (f) => { exact(f.result.paired.A2_vs_A1).ties = 63 }],
  ['the exclusion set to zero', /A2 against A1: pairs and excluded plans must add up to the plans/, (f) => { exact(f.result.paired.A2_vs_A1).excludedUnparsed = 0 }],
  ['the thresholds said to come after the run', /the statement that the thresholds came first changed/, (f) => { pre(f).stated_before_run = 'Thresholds were set after the run.' }],
  ['the decision moved to A1', /the decision rule changed/, (f) => { pre(f).decision_rule = pre(f).decision_rule.replace('arm A2', 'arm A1') }],
  ['the rule reversed', /the decision rule changed/, (f) => { pre(f).decision_rule = 'GO if arm A2 passes' }],
  ['the verdict changed', /the verdict changed/, (f) => { pre(f).verdict = 'GO' }],
  ['both hazards thresholds lowered', /the stated thresholds changed/, (f) => { pre(f).thresholds.hazardsF1 = 0.1; pre(f).evaluation.hazardsF1.bar = 0.1 }],
  ['a metric substituted', /the evaluated metrics changed/, (f) => { const { dimsMatchRate, ...rest } = pre(f).evaluation; Object.assign(pre(f), { evaluation: { ...rest, humanOnlyF1: dimsMatchRate } }) }],
  ['one bar lowered in the evaluation only', /hazardsF1: bar differs from the stated threshold/, (f) => { pre(f).evaluation.hazardsF1.bar = 0.1 }],
  ['a threshold missed in the evaluation', /hazardsF1: the evaluated value is not arm A2's/, (f) => { Object.assign(pre(f).evaluation.hazardsF1, { measured: 0.5, pass: false }) }],
  ["A2's hazards F1 zeroed", /hazardsF1: the evaluated value is not arm A2's/, (f) => { overall(f, 'A2').meanRoleF1.hazards = 0 }],
  ["A1's hazards F1 used", /hazardsF1: the evaluated value is not arm A2's/, (f) => { pre(f).evaluation.hazardsF1.measured = overall(f, 'A1').meanRoleF1.hazards }],
  ['a threshold missed in the arm too', /hazardsF1: threshold not met/, (f) => { overall(f, 'A2').meanRoleF1.hazards = 0.5; Object.assign(pre(f).evaluation.hazardsF1, { measured: 0.5, pass: false }) }],
  ['the obstacle mean taken over all 72 plans', /A2 obstacles: the plans behind the mean F1 must be scored plans/, (f) => { overall(f, 'A2').roleSupport.obstacles = 72 }],
  ['the pass flag forged', /hazardsF1: pass flag disagrees with measured and bar/, (f) => { overall(f, 'A2').meanRoleF1.hazards = 0.5; pre(f).evaluation.hazardsF1.measured = 0.5 }],
]

test('S2: the fixture accepts the published files and refuses each changed copy for its own reason', () => {
  const local = (name: keyof Files) => readFileSync(new URL(`../../public${FILES[name].href}`, import.meta.url))
  const bytes = { result: local('result'), provenance: local('provenance'), kept: local('kept') }
  const files = parseFiles(bytes)
  measure(files)
  for (const [change, refusedFor, apply] of CHANGES) {
    const changed = structuredClone(files)
    apply(changed)
    expect(changed, `changed nothing: ${change}`).not.toEqual(files)
    expect(() => measure(changed), change).toThrow(refusedFor)
  }
  // The bytes are pinned as well: one more byte is refused before anything is parsed.
  expect(() => parseFiles({ ...bytes, kept: Buffer.concat([bytes.kept, Buffer.from('\n')]) })).toThrow(/kept: the published file's bytes changed/)
})
