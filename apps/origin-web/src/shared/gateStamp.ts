// The release gate stamp, drawn on home and on /trust from /trust/gates-summary.json.
//
// A release build runs `make gates-all` at the deployed commit (deploy-origin-web.yml), so its
// summary describes that build whatever its age: the stamp does not decay. "passed" is said only
// when every suite passed; otherwise the stamp gives the counts.

export interface SuiteResult {
  result: string
}

// One pass test for both functions, so "passed" never appears beside a red stamp.
const allPassed = (suites: SuiteResult[], allGreen: boolean | undefined) =>
  suites.length > 0 && allGreen !== false && suites.every((s) => s.result === 'PASS')

/** "N of M suites passed" when all passed, else the counts without the word. */
export function suiteCount(suites: SuiteResult[], allGreen: boolean | undefined): string {
  const passed = suites.filter((s) => s.result === 'PASS').length
  return allPassed(suites, allGreen)
    ? `${passed} of ${suites.length} suites passed`
    : `${passed} of ${suites.length} suites succeeded; ${suites.length - passed} did not`
}

/** The release stamp sentence (HTML: the commit is in <code>), and whether every suite passed. */
export function releaseStamp(sha: string, when: string, suites: SuiteResult[], allGreen: boolean | undefined) {
  const passed = allPassed(suites, allGreen)
  const html =
    `Built from commit <code>${sha}</code> on ${when}; ` +
    (passed ? 'release gates passed at build time.' : `at build time ${suiteCount(suites, allGreen)}.`)
  return { html, passed }
}

/** The YYYY-MM-DD date of `generated_at`, or '' when it is not one (the stamp goes into innerHTML). */
export function stampDate(generatedAt: string | undefined): string {
  const when = (generatedAt ?? '').slice(0, 10)
  return /^\d{4}-\d{2}-\d{2}$/.test(when) ? when : ''
}
