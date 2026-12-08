// Release 8, release pinning: on a release build every copied command and every format or schema link names
// the full 40-character commit the deploy stamped into public/trust/gates-summary.json. Shared by
// vite.config.ts (which pins), scripts/check-release-pins.mjs (which refuses a release build that
// would publish an unpinned one) and scripts/pinning.test.mjs.

/** A release build's stamped commit, only when it is all 40 hex characters; never an abbreviation. */
export const releaseCommit = (summary) =>
  summary?.source === 'release' && /^[0-9a-f]{40}$/.test(summary.commit ?? '') ? summary.commit : null

const FORMAT_LINK = /(github\.com\/bohueilin\/Origin\/blob\/)main(\/(?:docs\/RECORD_FORMAT\.md|apps\/origin-web\/docs\/schemas\/))/g
const FORMAT_ON_MAIN = /github\.com\/bohueilin\/Origin\/blob\/main\/(?:docs\/RECORD_FORMAT\.md|apps\/origin-web\/docs\/schemas\/)/
const CLONE = /git clone https:\/\/github\.com\/bohueilin\/Origin\.git origin && cd origin/g

/**
 * /docs with its format and schema links and its clone command, shown and copied, pinned to
 * `commit`. The shown commit may break once, in the middle, so it fits a 320 px screen.
 */
export function pinDocs(html, commit) {
  return html
    .replace(FORMAT_LINK, `$1${commit}$2`)
    .replace(/(<code id="cmd-clone" data-run>[\s\S]*?)(<\/code>)/, `$1 <span>&amp;&amp;</span> <span>git</span> <span>checkout</span> <span>${commit.slice(0, 20)}</span><wbr><span>${commit.slice(20)}</span>$2`)
    .replace(/(data-copy="git clone https:\/\/github\.com\/bohueilin\/Origin\.git origin &amp;&amp; cd origin)&#10;/, `$1 &amp;&amp; git checkout ${commit}&#10;`)
}

/**
 * What in built files would publish unpinned. In HTML: a format or schema link on `main`, or a
 * clone command not followed by the checkout of `commit`; each page is read with its entities
 * decoded, and again without its tags, so a copy attribute and a command split into spans both
 * count. A script builds the record pages' command and format link from the build stamp
 * (src/shared/recheck.ts), so a script that holds either must hold `commit`, and no script may
 * hold a format or schema link on `main`.
 */
export function unpinned(files, commit) {
  const problems = []
  const decode = (s) => s.replace(/&amp;/g, '&').replace(/&#10;/g, '\n')
  for (const { name, text } of files) {
    if (name.endsWith('.js')) {
      if (/verify-record\.mjs record\.json|\/docs\/RECORD_FORMAT\.md/.test(text) && !text.includes(commit)) problems.push(`${name}: builds the re-check command or the format link but does not hold ${commit}`)
      if (FORMAT_ON_MAIN.test(text)) problems.push(`${name}: a format or schema link names main`)
      continue
    }
    for (const view of [decode(text), decode(text.replace(/<[^>]+>/g, ''))]) {
      if (FORMAT_ON_MAIN.test(view)) problems.push(`${name}: a format or schema link names main`)
      for (const at of view.matchAll(CLONE)) {
        if (!view.startsWith(` && git checkout ${commit}`, at.index + at[0].length)) problems.push(`${name}: a clone command does not check out ${commit}`)
      }
    }
  }
  return [...new Set(problems)]
}
