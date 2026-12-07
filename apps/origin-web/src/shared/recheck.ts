// What "Copy the re-check command" copies, and the record format page both record pages link to.
export const REPOSITORY_URL = 'https://github.com/bohueilin/Origin'

// Set at build time by vite.config.ts: whether this build's tree has scripts/verify-record.mjs, and
// the full commit a release build was stamped at. Unset under the unit tests, which pass both in.
declare const __ORIGIN_RECHECK__: { cli: boolean; commit: string | null } | undefined
export const RECHECK_BUILD = typeof __ORIGIN_RECHECK__ === 'undefined' ? { cli: false, commit: null } : __ORIGIN_RECHECK__

// A release build links the format at its own commit (O18); any other build links main.
export const RECORD_FORMAT_URL = `${REPOSITORY_URL}/blob/${RECHECK_BUILD.commit ?? 'main'}/docs/RECORD_FORMAT.md`

/** The sentence beside the control. `file` says what record.json stands for on this page. */
export const recheckHint = (file: string) =>
  `The re-check command runs Origin's own verifier code, the code /verify runs, from a clone of Origin's repository in a terminal; record.json stands for ${file}. It needs git and Node (tested on 22 and 25), and nothing to install.`

/** The record exactly as the download writes it, so a copy and a download are the same bytes. */
export const recordText = (record: unknown) => JSON.stringify(record, null, 2)

/**
 * The command block: clone, check out the stamped commit when there is one (a local build has
 * none, so the step is left out rather than invented), then run the record command on
 * record.json, which stands for the downloaded file. Nothing to install.
 */
export function recheckCommand(commit: string | null): string {
  const checkout = commit ? ` && git checkout ${commit}` : ''
  return `git clone ${REPOSITORY_URL}.git origin && cd origin${checkout}\nnode apps/origin-web/scripts/verify-record.mjs record.json`
}
