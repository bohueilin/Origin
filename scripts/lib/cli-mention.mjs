// Release 8, T2B1.5: a page may speak of re-checking a record in a terminal only once the command
// exists (apps/origin-web/scripts/verify-record.mjs), and a page that names the command must also
// say it runs Origin's own verifier code, so the claim cannot read as an independent check.
// Bare "command line" is not matched: /proof already shows the TR-A002 command, and a CSS comment
// there says "A command line wraps only at a space".
export const CLI_WORDING = /verify-record|in (a|your) terminal|from the command line|re-check[^.]{0,40}\blocally\b/i
export const INDEPENDENCE = /runs Origin's (own )?verifier code/i

/** surfaces: [{ name, text }] of visible text. Returns one sentence per failing surface. */
export function cliMentionFailures(surfaces, cliExists) {
  const failures = []
  for (const { name, text } of surfaces) {
    const match = text.match(CLI_WORDING)
    if (!cliExists && match) failures.push(`${name}: speaks of re-checking in a terminal (matched "${match[0]}"), but apps/origin-web/scripts/verify-record.mjs does not exist`)
    else if (cliExists && /verify-record/i.test(text) && !INDEPENDENCE.test(text)) failures.push(`${name}: names verify-record without saying it runs Origin's own verifier code`)
  }
  return failures
}
