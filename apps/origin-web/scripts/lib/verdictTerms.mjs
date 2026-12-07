// The verdicts, their one-line meanings, each format's meaning and verify-record's exit codes, in
// one place. /verify's verdict guide renders from it, the verdict table in docs/RECORD_FORMAT.md and
// the one on /docs are generated from it (scripts/record-format-fields.mjs, which a gate re-runs and
// diffs) and verify-record --help prints it, so the four cannot drift apart
// (src/verify/verdictTerms.test.ts reads all four). The VALID, UNTRUSTED and VOID lines are the
// ones /verify already showed.
export const VERDICTS = [
  { verdict: 'VALID', exit: 0, meaning: 'Every check for this format passed. The artifact is intact; that says nothing about whether a policy or agent is right.' },
  { verdict: 'UNTRUSTED', exit: 4, meaning: 'Action/Run Evidence only: intact, but signed by a key Origin has not published.' },
  { verdict: 'VOID', exit: 1, meaning: 'A check failed, and the log names it. A VOID artifact establishes nothing.' },
  { verdict: 'NOT VERIFIABLE', exit: 2, meaning: 'This verifier could not check it at all; nothing was verified.' },
  { verdict: 'UNRECOGNIZED', exit: 3, meaning: 'Not a format this verifier knows; nothing was verified.' },
]

// Exit codes that are not a verdict of their own.
export const OTHER_EXITS = [
  { exit: 0, when: 'UNTRUSTED, with --accept-untrusted' },
  { exit: 64, when: 'a usage error, or a Node without module.registerHooks' },
]

// Each format as /verify's detection table names it, in its order, with what its verdicts mean.
export const FORMATS = [
  { kind: 'action_run_evidence', what: 'the signed record a reference check downloads. UNTRUSTED when intact, because Origin has not published a signing key; VALID would need one. VOID when a check or the replay of its stated result fails. No numeric code.' },
  { kind: 'sigil', what: 'a payload signed by the key inside it. VALID: intact and signed by that key, which does not say who holds the key. VOID: changed, wrongly signed or malformed.' },
  { kind: 'credential', unsigned: true, what: 'the legacy configuration-bound reference check. VALID: its digests recompute, and anyone can make one. VOID: a field changed or a bound configuration drifted.' },
  { kind: 'receipt', unsigned: true, what: 'a sealed score record. VALID: the sealed digest matches, and anyone can make one. VOID: a field changed after sealing.' },
  { kind: 'trace', unsigned: true, what: 'a hash-chained event log. VALID: the chain re-derives, and anyone can make one. VOID: a link breaks, or another check on the published TR-A002 trace fails (then with no code).' },
  { kind: 'inclusion', what: "shows one receipt sits inside a batch root. VALID: it folds to this root; the root's signer is a separate check. VOID: it does not fold. No numeric code; the log reads included or not included." },
]
