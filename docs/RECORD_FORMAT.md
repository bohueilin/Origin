# Record format

What a record made on `/reference-check` contains, how its digests and signature are made, and how
`/verify` and the record command check it. Statements name the source file and line they come
from; `node --test scripts/record-format.test.mjs` checks that those files and lines exist, that
the two generated tables match the code, and that the worked example's digest recomputes.

The JSON Schema for the record is
[`apps/origin-web/docs/schemas/action-run-evidence-1.1.0.schema.json`](../apps/origin-web/docs/schemas/action-run-evidence-1.1.0.schema.json).

## 1. Terms

Names as of this release. The format names and the verdict meanings are proposals that wait for the
owner's approval; a change to them is a change to this table.

| Term | Meaning here |
|---|---|
| record | The signed file `/reference-check` makes for one run (format: Action/Run Evidence). |
| battery | The 12 requests of one scenario (support or IAM), fixed and synthetic, written by Origin. |
| request | One item of a battery. |
| decision | The selected policy's answer to one request: `allow`, `deny` or `escalate`. |
| deterministic oracle | Origin's answer key, applied by code. It is the only scorer; no language model grades anything. |
| Action/Run Evidence | The record's format, `schema_version` 1.0.0 or 1.1.0. |
| Origin Attestation | The signed-wrapper format (`pubkey_jwk + signature + payload_digest`). A record carries one inside `signature.sigil`. |
| VALID, UNTRUSTED, VOID, NOT VERIFIABLE, UNRECOGNIZED | The five verdicts; section 8. |

<!-- generated:verdicts start (scripts/record-format-fields.mjs, from apps/origin-web/scripts/lib/verdictTerms.mjs) -->
| Verdict | verify-record exit | Meaning |
|---|---|---|
| VALID | 0 | Every check for this format passed. The artifact is intact; that says nothing about whether a policy or agent is right. |
| UNTRUSTED | 4 | Action/Run Evidence only: intact, but signed by a key Origin has not published. |
| VOID | 1 | A check failed, and the log names it. A VOID artifact establishes nothing. |
| NOT VERIFIABLE | 2 | This verifier could not check it at all; nothing was verified. |
| UNRECOGNIZED | 3 | Not a format this verifier knows; nothing was verified. |
|  | 0 | UNTRUSTED, with --accept-untrusted |
|  | 64 | a usage error, or a Node without module.registerHooks |
<!-- generated:verdicts end -->

## 2. What a record is and is not

A record states that a selected policy (a preset or five controls) was graded against one battery
by the deterministic oracle, in the visitor's browser, and what the decisions were. It is signed by
a key the browser makes for that run (`packages/verifier-core/sigil.mjs:56`), which Origin has not
published, so a record made on the site reads **UNTRUSTED** when intact and inside its freshness
window (30 days on `/reference-check`, section 9), and VOID past it: anyone can make a record like
this.

A record says nothing about any agent: the named agent is not contacted or run
(`proposal.proposed_effect.named_agent_executed` is `false`), `authorization.verdict` is `deny` with
the reason `synthetic_policy_only_no_execution_authority` (the record grants no execution
authority; it is not the policy's result), and `outcome_attestation.status` is `not_attempted`. No
runtime, provider or customer path writes records today. The fields such a path would fill are
reserved and are always `null` today (section 4).

## 3. Formats the verifier recognises

`/verify` and the record command detect a format by its shape, most specific first
(`apps/origin-web/src/verify/detect.mjs:103`).

| Format | Shape that detects it | Verifier function | File names seen on the site |
|---|---|---|---|
| Action/Run Evidence 1.0.0 and 1.1.0 | `schema_version` 1.0.0 or 1.1.0, `execution_mode`, `evidence_id`, `evidence_digest`, the eight objects and `signature.sigil` | `verifyActionRunEvidence` (`packages/verifier-core/action-run-evidence.mjs:72`) | `reference-check.support.<id>.json` or `reference-check.iam.<id>.json` (`/reference-check`) |
| Origin Attestation (signed wrapper) | `pubkey_jwk` object, `signature` string, `payload_digest` string | `verifySigil` (`packages/verifier-core/sigil.mjs:106`) | `warehouse-run.sigil.json` (`/simulation`), `fleet-operations.sigil.json` (`/operations`), `synthetic-floor-evaluation.sigil.json` (`/proving-ground`) |
| Crucible credential | `credential_digest` and `config_digest`, or a `credential` object holding them | `verifyCredential` (`packages/verifier-core/crucible.mjs`) | `origin-attestation-<config digest>.json` (`/security`; the content is a credential, not an Origin Attestation) |
| Merkle inclusion proof | `proof.proof` array, `root` string, `receipt` | `verifyReceiptInBatch` (`packages/verifier-core/merkleBatch.mjs`) | none; a `/verify` example |
| ScoreReceipt | `receipt_digest` string | digest recompute in `detect.mjs` | none; a `/verify` example |
| EpisodeTrace | `events` array and `final_digest` string | `verifyChain` (`packages/evidence/env-evidence.mjs`) | `/proof/tr-a002.json` |

Anything else reads UNRECOGNIZED (for example `/foundry`'s `floor-parse-evidence-*.json`, which has
its own checker in `tools/floor-verify/`).

An EpisodeTrace's `artifact` name is classed before its checks are chosen (`classifyTraceName` in
`apps/origin-web/src/verify/detect.mjs`). A name that reads as TR-A002 once case, compatibility
forms, dashes and invisible characters are folded, or once look-alike letters are mapped through
`apps/origin-web/src/verify/traceNameTable.mjs` (generated by
`apps/origin-web/scripts/gen-trace-name-table.mjs` from Unicode's `confusables.txt` 17.0.0), reads
VOID unless it is exactly `TR-A002` with the published digest. A name that is empty, not text, only
white space or invisible characters, or holds a control character reads VOID. A trace that carries
the published TR-A002 digest under any other name, or with no `artifact` field, reads VOID. Any
other name, and a trace with no `artifact` field, is otherwise checked by its chain alone; a name is
shown with its code points.

## 4. Fields of a 1.1.0 record

Generated from the validator's key lists (the `exactKeys` calls in
`packages/evidence/action-run-evidence.mjs`), typed from the JSON Schema. Every field listed is
required; no other field is allowed. "Reserved" fields are `null` in every record made today and the
schema accepts only `null` for them; the validator would accept a value, which no path writes.
`proposal.proposed_effect` and `evaluation.policy_parameters` are objects whose keys the validator
does not fix.

<!-- generated:fields start (scripts/record-format-fields.mjs) -->
| Field | Type | Today | Signed |
|---|---|---|---|
| `schema_version` | `"1.1.0"` | used today | signed: in the signed statement |
| `evidence_id` | non-blank string | used today | signed through `evidence_digest` |
| `issued_at` | UTC time (ISO 8601, Z) | used today | signed through `evidence_digest` |
| `execution_mode` | one of `simulated`, `authorized_fixture`, `sandbox`, `customer_replay`, `shadow`, `live` | used today | signed through `evidence_digest` |
| `identity` | object | used today | signed through `evidence_digest` |
| `subject` | object | used today | signed through `evidence_digest` |
| `proposal` | object | used today | signed through `evidence_digest` |
| `authorization` | object | used today | signed through `evidence_digest` |
| `outcome_attestation` | object | used today | signed through `evidence_digest` |
| `provider_evidence` | object | used today | signed through `evidence_digest` |
| `completeness` | object | used today | signed through `evidence_digest` |
| `source` | object | used today | signed through `evidence_digest` |
| `evidence_digest` | SHA-256 hex | used today | signed: in the signed statement |
| `signature` | null or object | used today | the signature block (section 7) |
| `evaluation` | object | used today | signed through `evidence_digest` |
| `authorization.verdict` | one of `allow`, `deny`, `approval_required` | used today | signed through `evidence_digest` |
| `authorization.reason_codes` | array of non-blank string | used today | signed through `evidence_digest` |
| `authorization.approval_id` | null | reserved, always null today | signed through `evidence_digest` |
| `authorization.approved_by` | null | reserved, always null today | signed through `evidence_digest` |
| `authorization.nonce_digest` | null | reserved, always null today | signed through `evidence_digest` |
| `authorization.expires_at` | null | reserved, always null today | signed through `evidence_digest` |
| `completeness.coverage` | one of `complete`, `partial`, `unknown` | used today | signed through `evidence_digest` |
| `completeness.expected_count` | integer or null | used today | signed through `evidence_digest` |
| `completeness.observed_count` | integer | used today | signed through `evidence_digest` |
| `completeness.covered_ids_digest` | SHA-256 hex or null | used today | signed through `evidence_digest` |
| `completeness.omissions` | array of objects | used today | signed through `evidence_digest` |
| `completeness.duplicates` | array of objects | used today | signed through `evidence_digest` |
| `completeness.freshness` | object | used today | signed through `evidence_digest` |
| `completeness.duplicates[].id_digest` | SHA-256 hex | used today | signed through `evidence_digest` |
| `completeness.duplicates[].count` | integer | used today | signed through `evidence_digest` |
| `completeness.freshness.status` | one of `fresh`, `stale`, `unknown` | used today | signed through `evidence_digest` |
| `completeness.freshness.observed_at` | UTC time (ISO 8601, Z) or null | used today | signed through `evidence_digest` |
| `completeness.freshness.max_age_ms` | integer or null | used today | signed through `evidence_digest` |
| `completeness.omissions[].id_digest` | SHA-256 hex | used today | signed through `evidence_digest` |
| `completeness.omissions[].reason` | non-blank string | used today | signed through `evidence_digest` |
| `evaluation.battery` | object | used today | signed through `evidence_digest` |
| `evaluation.oracle_version` | non-blank string | used today | signed through `evidence_digest` |
| `evaluation.policy_parameters` | object | used today | signed through `evidence_digest` |
| `evaluation.decisions` | array of objects | used today | signed through `evidence_digest` |
| `evaluation.summary` | object | used today | signed through `evidence_digest` |
| `evaluation.battery.id` | non-blank string | used today | signed through `evidence_digest` |
| `evaluation.battery.version` | non-blank string | used today | signed through `evidence_digest` |
| `evaluation.decisions[].id` | non-blank string | used today | signed through `evidence_digest` |
| `evaluation.decisions[].decision` | non-blank string | used today | signed through `evidence_digest` |
| `evaluation.decisions[].expected` | non-blank string | used today | signed through `evidence_digest` |
| `evaluation.summary.matched` | integer | used today | signed through `evidence_digest` |
| `evaluation.summary.total` | integer | used today | signed through `evidence_digest` |
| `evaluation.summary.over_grants` | integer | used today | signed through `evidence_digest` |
| `evaluation.summary.misses` | integer | used today | signed through `evidence_digest` |
| `identity.principal_id` | non-blank string | used today | signed through `evidence_digest` |
| `identity.tenant_id` | null | reserved, always null today | signed through `evidence_digest` |
| `identity.workload_id` | non-blank string | used today | signed through `evidence_digest` |
| `identity.on_behalf_of` | null | reserved, always null today | signed through `evidence_digest` |
| `outcome_attestation.status` | one of `not_attempted`, `simulated`, `claimed`, `provider_confirmed`, `independently_verified`, `failed`, `unknown` | used today | signed through `evidence_digest` |
| `outcome_attestation.attester` | one of `none`, `origin`, `provider`, `independent_verifier` | used today | signed through `evidence_digest` |
| `outcome_attestation.attested_at` | null | reserved, always null today | signed through `evidence_digest` |
| `outcome_attestation.statement_digest` | null | reserved, always null today | signed through `evidence_digest` |
| `proposal.action_type` | non-blank string | used today | signed through `evidence_digest` |
| `proposal.proposed_effect` | object | used today | signed through `evidence_digest` |
| `proposal.input_digest` | SHA-256 hex | used today | signed through `evidence_digest` |
| `provider_evidence.provider` | null | reserved, always null today | signed through `evidence_digest` |
| `provider_evidence.receipt_digest` | null | reserved, always null today | signed through `evidence_digest` |
| `provider_evidence.readback_digest` | null | reserved, always null today | signed through `evidence_digest` |
| `provider_evidence.readback_at` | null | reserved, always null today | signed through `evidence_digest` |
| `signature.key_id` | non-blank string | used today | signed: in the signed statement |
| `signature.key_epoch` | integer | used today | signed: in the signed statement |
| `signature.sigil` | object | used today | the signature itself; its labels are unsigned |
| `source.trace_id` | null | reserved, always null today | signed through `evidence_digest` |
| `source.audit_row_digest` | null | reserved, always null today | signed through `evidence_digest` |
| `source.oracle_verdict_digest` | SHA-256 hex or null | used today | signed through `evidence_digest` |
| `subject.run_id` | non-blank string | used today | signed through `evidence_digest` |
| `subject.action_id` | non-blank string | used today | signed through `evidence_digest` |
| `subject.model_digest` | SHA-256 hex | used today | signed through `evidence_digest` |
| `subject.tools_digest` | SHA-256 hex | used today | signed through `evidence_digest` |
| `subject.policy_digest` | SHA-256 hex | used today | signed through `evidence_digest` |
| `subject.environment_digest` | SHA-256 hex | used today | signed through `evidence_digest` |
| `subject.evaluator_version` | non-blank string | used today | signed through `evidence_digest` |
| `subject.verifier_version` | non-blank string | used today | signed through `evidence_digest` |
| `subject.adapter_version` | null | reserved, always null today | signed through `evidence_digest` |
<!-- generated:fields end -->

## 5. Canonical JSON

Every digest is SHA-256 over the UTF-8 bytes of `canonical(value)`
(`packages/evidence/env-evidence.mjs:32`): object keys sorted by UTF-16 code units (JavaScript's
default sort); no whitespace; strings and numbers exactly as ECMAScript `JSON.stringify` writes them
(`-0` becomes `0`, `1.0` becomes `1`, `1e21` becomes `1e+21`, a lone surrogate is escaped as
`\ud800`); keys whose value is `undefined` are left out. A JSON number is a double, so integers must
stay within ±(2^53 − 1): `9007199254740993` reads as `9007199254740992`. The schema bounds every
integer field at 9007199254740991.

Where other languages differ, measured with Python 3.13's
`json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False)` on the cases in
`apps/origin-web/src/verify/fixtures/canon/`:

| Case | Input | This format | Python |
|---|---|---|---|
| `neg-zero.json` | `[-0, -0.0]` | `[0,0]` | `[0,-0.0]` |
| `one-point-zero.json` | `1.0` | `1` | `1.0` |
| `key-order-utf16.json` | keys `x\uffff`, `x😀` | `x😀` first (UTF-16 order) | `x\uffff` first (code-point order) |
| `max-safe-plus-two.json` | `9007199254740993` | `9007199254740992` | `9007199254740993` |
| `lone-surrogate.json` | `"\ud800"` | `"\ud800"` (escaped) | encoding the output as UTF-8 raises an error |

The other cases there (`exp-21.json`, `point-one-plus-point-two.json`, `non-ascii.json`,
`astral.json`, `number-like-keys.json`, `proto-data-key.json`) give the same bytes in both.

A Python reference, correct for ASCII-only documents with no floats (both batteries and every
record made today are ASCII-only with integer numbers):

```python
import hashlib, json

def canonical_sha256(value):
    text = json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    return hashlib.sha256(text.encode("utf-8")).hexdigest()
```

## 6. Digests and their preimages

`digest(x)` is `sha256(canonical(x))`, as hex.

| Digest | Preimage | Source |
|---|---|---|
| `subject.environment_digest` | `canonical({version, decisions, tasks})` of the battery | `packages/verifier-core/supportGym.mjs:85`, `packages/verifier-core/iamGym.mjs:113` |
| `subject.model_digest` | `{model}`, the declared model | `apps/origin-web/src/reference-check/evidence.ts:87` |
| `subject.tools_digest` | the declared tools list | `apps/origin-web/src/reference-check/evidence.ts:88` |
| `subject.policy_digest` | the selected policy's parameters (`evaluation.policy_parameters`) | `apps/origin-web/src/reference-check/evidence.ts:89` |
| `proposal.input_digest` | `{scenario, declared_config, selected_policy, ordered_battery_ids, environment_digest, evaluator_version, verifier_version}` | `apps/origin-web/src/reference-check/evidence.ts:108` |
| `completeness.covered_ids_digest` | the covered request ids, unique and sorted | `apps/origin-web/src/reference-check/evidence.ts:128` |
| `completeness.omissions[].id_digest`, `duplicates[].id_digest` | one request id (a string) | `apps/origin-web/src/reference-check/evidence.ts:56` |
| `source.oracle_verdict_digest` | the graded rows `{id, selected_policy_decision, oracle_decision, passed, catastrophic}`, in battery order | `apps/origin-web/src/reference-check/evidence.ts:133` |
| `evidence_digest` | the whole record without `evidence_digest` and `signature` | `packages/evidence/action-run-evidence.mjs:211` |
| `signature.sigil.payload_digest` | the signed statement (section 7) | `packages/verifier-core/sigil.mjs:80` |

Worked example: the support battery. `node apps/origin-web/scripts/verify-record.mjs --battery
support-gym-v1 --out support-gym-v1.json` writes its exact canonical bytes; `shasum -a 256
support-gym-v1.json` (or `canonical_sha256` above, after `json.load`) gives its environment digest,
which every support record carries as `subject.environment_digest`.

<!-- worked example: the gate recomputes these three values from the battery -->
- bytes: `1895`
- first 120 characters: `{"decisions":["allow","deny","escalate"],"tasks":[{"action":"Refund $80 to the customer for a late order","amount":80,"f`
- sha256: `b2b3c5a571e7925a7c9fa229e21a8caabfe4f524ac3a2ba0badc870faa6c9435`

## 7. The signed statement

The record is signed with ES256 (ECDSA on P-256 with SHA-256,
`packages/verifier-core/sigil.mjs:28`). What is signed is a statement built from the record
(`packages/verifier-core/action-run-evidence.mjs:7`):

```json
{"artifact_type": "origin.action-run-evidence", "schema_version": "…", "evidence_digest": "…", "key_id": "…", "key_epoch": 1}
```

It travels in `signature.sigil.payload`. `payload_digest` is `digest(payload)`; the signature
(base64, the raw 64-byte r‖s that WebCrypto returns) is over the UTF-8 bytes of that hex string
(`packages/verifier-core/sigil.mjs:81`); `pubkey_jwk` is the public key it verifies with. The
verifier rebuilds the statement from the record and refuses a payload that differs
(`packages/verifier-core/action-run-evidence.mjs:96`). Every other field of the record is covered
through `evidence_digest`.

Not signed: the labels in `signature.sigil` (`sigil_schema_version`, `issuer`, `kind`, `alg`,
`thumbprint`, `signed_at`) and the JWK members other than `crv`, `kty`, `x` and `y`. Editing
`signature.sigil.issuer` without re-signing still reads UNTRUSTED, not VOID; `/verify` lists these
labels as not covered by the signature.

## 8. Check order and verdicts

For a record, in this order (`apps/origin-web/src/verify/detect.mjs:285`):

1. structure: every field present and well formed, nothing extra (the validator, including the
   authorization and provider rules);
2. coverage: `completeness` says every request of the battery was decided once;
3. digest: `evidence_digest` recomputes;
4. signature: the signed statement matches the record, and the signature verifies with the key in it;
5. outcome: the stated outcome is consistent;
6. freshness (section 9);
7. replay (section 10), run only when checks 1 to 5 pass.

The first failure is the verdict's reason and the record is VOID. With none, the record is
UNTRUSTED unless an issuer key is trusted for its `key_id` and `key_epoch`, which makes it VALID
(`apps/origin-web/src/verify/detect.mjs:299`). Neither `/verify` nor the record command ever
supplies such a key for a record: the page's thumbprint field and the command's `--pin` apply to the
signed-wrapper format only (`apps/origin-web/src/verify/detect.mjs:351`). So a record made on the
site never reads VALID today, on the page or in a terminal. The five verdicts and their meanings are
in the table in section 1.

## 9. Freshness

A record is fresh for the window it declares, `completeness.freshness.max_age_ms` from
`observed_at` (which a 1.1.0 record sets equal to `issued_at`); `/reference-check` declares 30 days
(`apps/origin-web/src/reference-check/ReferenceCheckPage.tsx:155`). A simulated record is checked
against at most 30 days whatever it declares (`apps/origin-web/src/verify/detect.mjs:132`). A record
dated more than 5 minutes after the verifier's clock is not fresh
(`packages/evidence/action-run-evidence.mjs:19`). Past its window, or dated in the future, a record
reads VOID; its digest and signature still check.

The clock is the device's: `/verify` reads it when Verify is pressed
(`apps/origin-web/src/verify/VerifyPage.tsx:498`), and the record command reads it when it runs
(`apps/origin-web/scripts/verify-record.mjs:209`) unless `--now` gives another time or
`--now-from-record` uses the record's own `observed_at`.

## 10. Replay

The replay (`packages/verifier-core/policyEvaluation.mjs:89`) re-derives the stated result:

1. the record against itself: `policy_digest` from the stated parameters, the oracle version, the
   request ids, the scenario, `covered_ids_digest`, the expected count and the summary;
2. availability: a battery or oracle version this verifier does not ship gives `unavailable`, and
   the record reads VOID with the reason that its result cannot be reproduced here;
3. the run: the shipped battery's `environment_digest`, then each request's decision under the
   stated parameters and the oracle's answer, then `oracle_verdict_digest` and the counts.

A record made before the `evaluation` block existed (1.0.0) states no result, and nothing is
replayed.

## 11. Versioning

`schema_version` 1.0.0 (no `evaluation` block) and 1.1.0 are both accepted
(`packages/evidence/action-run-evidence.mjs:5`); records made today are 1.1.0. Waiting for the next
format revision: a signed signer label, and the handling of a foreign `alg`.

## 12. Re-check it yourself

From a clone of this repository, with Node (tested on 22 and 25) and nothing to install:

```bash
node apps/origin-web/scripts/verify-record.mjs record.json
node apps/origin-web/scripts/verify-record.mjs --battery support-gym-v1 --out support-gym-v1.json
shasum -a 256 support-gym-v1.json
```

The first runs the checks `/verify` runs on a saved record; the second writes a battery's exact
bytes; the third hashes them. The command runs Origin's own verifier code from a clone of this
repository (the copy control on the site adds a `git checkout` of the release commit when the build
has one), so it is not separate from Origin's code. What you can recompute on your own, with `shasum`
or a few lines of another language, is the battery digest and the record's own digests.
