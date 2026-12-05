// The verdicts, their one-line meanings and verify-record's exit codes, in one place. The verdict
// table in docs/RECORD_FORMAT.md is generated from this list (scripts/record-format-fields.mjs, which
// a gate re-runs and diffs) and verify-record --help prints it, so the three cannot drift apart.
// /verify's own verdict guide is not built from it yet.
export const VERDICTS = [
  { verdict: 'VALID', exit: 0, meaning: 'Every check this verifier runs on this format passed. For the signed-wrapper format, that means intact and signed by the key inside it, and, only if you supplied a thumbprint pin, that the key matches it.' },
  { verdict: 'UNTRUSTED', exit: 0, meaning: 'Intact, and its result replays under this verifier, but it is signed by a key Origin has not published, so anyone could have made it.' },
  { verdict: 'VOID', exit: 1, meaning: 'A check failed; the result names the first one, and nothing else about this record is established.' },
  { verdict: 'NOT VERIFIABLE', exit: 2, meaning: 'This verifier could not check it at all; nothing was verified.' },
  { verdict: 'UNRECOGNIZED', exit: 3, meaning: 'Not a format this verifier knows; nothing was verified.' },
]

// Exit codes that are not a verdict of their own.
export const OTHER_EXITS = [
  { exit: 4, when: 'UNTRUSTED, with --strict' },
  { exit: 64, when: 'a usage error, or Node older than 20.6' },
]
