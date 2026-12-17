# inference-lab

A small research harness. It does four things:

- asks a model to propose a decision for each task in Origin's shipped **support** and **IAM** batteries (12 tasks each);
- scores every proposal with the deterministic oracle shipped with those batteries;
- accounts for cost and failures;
- writes an evaluation bundle that `verify.mjs` re-checks offline.

The oracle is the only label and reward authority. No model grades a model. The host assigns run, sample and attempt IDs. The recorder keeps returned model IDs as provider statements.

This is a T0 integration experiment on 24 synthetic tasks. It is not a model ranking, a benchmark claim or evidence about any real system.

Nothing here is part of the website or the evidence formats. It adds no dependency and no workspace.

## Requirements

- Use Node with `module.registerHooks` (22.15 or later in the 22.x line, or 23.5 and above). The offline harness was tested on Node 22.22.0 and 25.4.0.
- `run.mjs` and `verify.mjs` load the scorer from this checkout's `packages/` through a resolve hook, so they need no `npm install`.
- On Node 20, the harness refuses to start. CI runs these tests and the viewer's tests in their own job on Node 22, with no secret, and no provider call is ever part of CI.

## Reproduce the mock example (no network, no key, no spend)

From the repository root, use these commands **only for the synthetic mock**. They keep the plan and the run report in a separate temporary directory so that you can check the resulting bundle against the values the runner printed. Both directories must be outside the checkout. Use a new filename for each plan.

```bash
set -e
LAB=tools/inference-lab
OUT=$(mktemp -d)
ANCHORS=$(mktemp -d)
node "$LAB/run.mjs" plan --config "$LAB/config.example.json" --pilot mock-example \
  --out "$OUT/mock.manifest.json" --json > "$ANCHORS/plan.json"
H=$(node -p 'require(process.argv[1]).manifest_sha256' "$ANCHORS/plan.json")
node "$LAB/run.mjs" mock --manifest "$OUT/mock.manifest.json" --approved-sha256 "$H" \
  --out "$OUT/mock-run" --attest --json > "$ANCHORS/run.json"
B=$(node -p 'require(process.argv[1]).bundle_sha256' "$ANCHORS/run.json")
P=$(node -p 'require(process.argv[1]).signer' "$ANCHORS/run.json")
node "$LAB/verify.mjs" "$OUT/mock-run/bundle.json" --approved-sha256 "$H" \
  --bundle-sha256 "$B" --attestation "$OUT/mock-run/attestation.json" --pin "$P"
```

The mock generates its own test inputs. For live work, the owner must review and approve the exact manifest digest independently. A local copy of an anchor can itself be edited. Preserve the original values in a separately controlled record.

The expected verdict is `REPRODUCED_COMPLETE` (exit 0), with 72 planned samples and 72 completed:

| Model | Result |
|---|---|
| `control-oracle` | matches the oracle on 24 of 24 |
| `control-allow-all` | 7 matching · 13 critical over-grants · 4 other looser misses |
| `mock-noisy` | 21 parse-valid · 18 matching · 1 critical over-grant · 1 looser miss · 1 stricter miss |

`mock-noisy` uses scripted faults. Its three parse failures are one each of `malformed_json`, `truncated` and `extra_fields`, and it has one 429 that is retried once.

Run `node --test tools/inference-lab/test/*.test.mjs` for the offline suite. Tests of the two paid pilot shapes modify only in-memory copies of the settings and use a stand-in credential and an injected transport. They send no network requests.

## Commands

| Command | What it does |
|---|---|
| `run.mjs plan --config F --pilot NAME --out M [--json]` | Validates a pilot, writes the canonical manifest and prints its sha256, its planned sample count and its budget bounds. Nothing is sent. |
| `run.mjs mock --manifest M --approved-sha256 H --out DIR [--resume] [--attest] [--json]` | Runs a mock manifest: deterministic controls and scripted faults, in process. |
| `run.mjs live --manifest M --approved-sha256 H --out DIR --approve-spend-usd N [--resume] [--attest] [--json]` | Sends real requests and claims the approval in `INFERENCE_LAB_STATE_DIR` (see "Approval scope"). Fireworks can spend money and requires the checks under "Live runs". The optional local [Mac recipe](SGLANG_MAC.md) uses a zero ceiling. |
| `verify.mjs BUNDLE --approved-sha256 H [--bundle-sha256 B] [--attestation F] [--pin T] [--json]` | Re-checks a bundle offline. |

`run.mjs` exits 0 when it finishes without a stop, 3 when a stopping rule fired and a bundle was written, 1 on refusal or failure, and 64 on a usage error. Repeated flags are refused.

**Read two results separately.** The runner reports operational stops. The verifier reports whether the evidence reproduces and how many responses were captured. A missing usage report on the final sample can stop the runner with exit 3 even though the verifier finds all planned responses. A recovered crash can leave a missing response even when the runner finishes with exit 0.

With `--json`, a successful plan reports the manifest hash, sample and attempt limits, budget and unresolved live checks. The `unresolved` list covers the ceiling and eligibility declarations in the manifest. An empty list establishes neither account eligibility nor approval to run. The run report includes `run_id`, `mode`, `stop`, `manifest_sha256`, `bundle_sha256`, `signer` (null without an attestation), `models` and `overall`. Amounts ending in `_pusd` are integer pico-USD. The verifier reports named checks and exports recomputed tallies only when verification succeeds, including for consistent incomplete evidence.

## The model contract

- **The model sees** a fixed system prompt with the battery's written policy ("apply the first rule that matches") and one task's attributes as canonical JSON. IAM tasks include synthetic principal and resource IDs.
- **The prompt excludes** run, task, sample and attempt IDs, the expected decision, the oracle's reward or reason, and the scores.
- **Output:** exactly `{"decision":"allow"|"deny"|"escalate"}`, requested through `response_format` `json_schema` with `strict: true`. No tools, no URLs, no streaming.
- **Parsing:**
  - The parser accepts only that exact object, with `finish_reason: "stop"`.
  - Anything else is a named parse failure: `malformed_json`, `truncated`, `extra_fields`, `invalid_decision`, `tool_call` and so on.
  - A captured HTTP 200 still counts for its sample. It is never retried, and there is no best-of-N.
  - Invalid UTF-8, duplicate envelope keys, unsafe integers and fractional counters that round to integers are rejected. A malformed envelope can also invalidate the usage report, which stops the run.
  - A streaming chunk, a streaming flag or a choice with a non-null delta conflicts with the requested non-streaming response. It earns no score. Every prompt here is nonempty, so a zero prompt count is invalid. A zero completion count is invalid alongside nonempty message or delta text. A genuinely empty answer can report zero completion tokens and still fails the decision parser.
  - The transport refuses redirects and cancels bodies over 64 KiB. Kept headers are limited to 8 KiB of canonical JSON. An oversized exchange or a detected credential echo is discarded, stops the run, and counts as uncertain with its full reservation retained. The v1 transport outcome is `network_error` with problem `response_too_large` or `credential_echo`.
- **Identity:** the host assigns every sample and attempt ID: `label/battery/task/rN`, and `#n` for the attempt.
- **Settings:** a requested setting that the adapter cannot map, or that the model's capability profile does not allow, fails at plan time. It is never silently dropped. Examples: `top_k`, a deterministic mode the profile does not offer, a non-loopback SGLang endpoint.
- **Configuration record:**
  - The requested configuration and the observed result (returned model IDs, usage, kept headers) are recorded separately.
  - Managed internals (revision, runtime, grammar backend) are recorded as unknown or provider-managed.

## Experiment protocol

1. **Plan.** `plan` predeclares every sample: model × battery × task × repeat, plus the corpus identity and the budget.
   - The manifest is `inputs` (the pilot as written) and `derived` (computed from the inputs and this checkout).
   - `derived` must re-derive byte for byte, so the manifest's sha256 pins the whole experiment.
2. **Approve.** The owner approves that sha256, recorded somewhere the bundle cannot change.
   - Eligibility items for paid models are part of the manifest. A change to any of them is a new manifest with a new hash.
3. **Run.** A live run first claims its approval (see "Approval scope"). Concurrency is 1 and samples run in plan order. Each attempt follows these steps:
   1. an admission check;
   2. a write-ahead `reserve` entry, fsynced before the request is sent;
   3. the request;
   4. a `result` entry.
4. **Anchor.** When the run ends, `run` prints the bundle sha256 and, with `--attest`, the attestation signer. Record them beside the approved hash, where the bundle cannot change them.
5. **Verify.** Supply the approved manifest hash, `--bundle-sha256` with the recorded file digest, and `--attestation` with `--pin` for the recorded signer. The bundle's own hashes cannot show that it is the approved experiment, that it is complete, or that its responses are the ones received.

### Money and stopping rules

The ledger uses integer pico-USD (one trillion per USD). The manifest supplies the rates, token bounds and overhead. Check these against the selected model and tier before approving the plan. The harness does not check a provider's current prices or billing rules.

- **Admission cap.** The runner admits at most 5 USD and 180 HTTP attempts for an approved live manifest. Raising either needs a code change and a new review. These are client-side limits. The provider can still report usage outside the bound. Review the final estimate and the account separately.
- **Reservation.** Each attempt reserves a conservative bound before it is sent: (request bytes + overhead) × the uncached input rate, plus the model's context window × the output rate.
  - The input estimate assumes at most one token per request byte and that the overhead allowance covers the provider's formatting and any additional input. The two proposed Fireworks pilots allow 256 extra input tokens per request.
  - The output estimate assumes the configured context window bounds all billed output, including reasoning tokens. The harness does not assume that `max_tokens` caps reasoning.
- **Admission.** An attempt is refused if the reservation would pass the ceiling, if the attempt limit is reached, or if an earlier attempt has no recorded outcome.
- **Settlement.** Each attempt has one charge basis.
  - `usage_estimate` uses valid HTTP 200 usage within the reserved input and output token bounds. A completion above `max_tokens` but within those bounds still settles to its usage estimate and stops the run.
  - `retained_reservation` keeps the full reservation for non-200, uncertain or discarded exchanges, missing or invalid usage, and costs outside the ledger's exact range.
  - `usage_over_reservation` stops the run when reported input or output exceeds its reserved token bound. For a representable cost, the ledger charges the greater of the reservation and the usage estimate. This can take the final estimate above the admission ceiling.
- **Reading the totals.** `reserved_pusd` sums every reservation, including settled attempts and retries, so it can exceed the ceiling. `charged_pusd` is the estimated total. It already includes `retained_pusd`, the charges for retained reservations and usage over the reserved bounds.
- **The run stops on:**
  - missing usage, invalid usage, or usage over the bound;
  - completion tokens over `max_tokens`;
  - a timeout or network error (uncertain: it may have been billed, so it is never re-sent);
  - any final non-200;
  - the ceiling;
  - the attempt limit.
- **Retries.**
  - Only 429 and 503 are retried, at most `max_retries_per_sample` times.
  - End-to-end latency starts with the reservation timestamp and includes the durable journal write. The HTTP timeout starts at dispatch.
  - Wall timestamps have millisecond precision. For an HTTP error, the recorder uses elapsed wall milliseconds if the monotonic measurement agrees within one millisecond. Otherwise it keeps the monotonic measurement. This aligns an HTTP date with the observed arrival across a fractional clock tick. The verifier still applies the exact wait limit to the recorded arrival.
  - Each retry waits for `Retry-After`, or for the configured wait when that header is absent, and only if the wait fits `max_retry_wait_s`. An HTTP-date `Retry-After` is measured from when the response arrived (`started_at` + `latency_ms`).
  - A present header must be unsigned decimal seconds or a valid HTTP date in the standard GMT spelling produced by `toUTCString()`. A malformed, ambiguous or unsupported value stops the run. Only an absent header uses the default.
  - The runner decides each retry from the attempt it has just recorded, with the same rule (`retryWait` in `lib/audit.mjs`) that `--resume` and the verifier apply.
  - Each retry is linked to the attempt it repeats. The journal must show its reservation immediately after the corresponding result in the same segment. The bundle alone omits these event boundaries.
  - A Spot request is never turned into a Standard one. Standard is a separate, explicit choice in a revised manifest.
- **Crash recovery.** Journal lines are written whole and fsynced, and so is the new journal's directory entry. `run.lock` refuses a second writer. A torn journal tail is truncated.
  - Before anything is sent, `--resume` audits the journal against the approved manifest. Every event must have its exact fields and types; amounts must be whole numbers, so a string or an out-of-range number is refused. The order must hold: one open reservation at most, each result for the open reservation, nothing after a stop. Attempt IDs must be unique. Each reservation and charge must recompute from the manifest and the saved response bytes, and each attempt must have been admissible in recorded order. Any problem refuses the resume, and nothing is sent.
  - If a durable result forces a stop (a timeout, a network error, a final non-200, or a usage or length problem) but a crash kept the stop from being written, `--resume` writes the stop and the bundle and sends nothing.
  - An attempt that was reserved but has no outcome becomes `uncertain_after_crash` and keeps its reservation. Only samples with no attempt at all are sent.
  - An empty journal, a missing start, a gap or swap in the approved sample order, a conflicting claim or bytes after `run_end` block recovery. An invalid prefix stays untouched.

### Recovering after interruption

1. Confirm that the original process has exited. A crash may leave `run.lock`. Remove that lock only after checking there is no active writer. Preserve the claim, journal, directory and any published files.
2. Use the same command, approved hash and state directory with `--resume`. Use `--attest` if signing is required. The live command still checks the original authorization and environment before entering recovery.
3. For a valid unfinished prefix, the runner records any open reservation as uncertain. A captured HTTP failure with no durable retry stops the run. A new request can cover only an untouched sample.
4. A durable `stop` or `run_end` permits only finishing publication, with zero further requests. If the bundle exists and only the requested attestation is missing, the runner requires an exact byte match with the replay before signing. It never replaces a bundle or signature. A new signature records the later signing event.
5. If an approval was claimed before the first durable start, or if a check fails, preserve the files and reconcile the account. Do not reset an allowance by deleting a claim or changing state directories.

### Approval scope

An approved live manifest covers one run.

- **Claim.** Its first run claims it in a state directory outside the repository: `INFERENCE_LAB_STATE_DIR`, or `~/.inference-lab` by default. The claim file `claims/<manifest sha256>.json` is created atomically, fsynced, and names one run ID and one canonical run directory.
- **Refusals.** A second directory, a second process (even while the first is running), or a fresh run into the claimed directory is refused before anything is sent, so none of them can reset the ceiling or the attempt allowance.
- **Crash recovery.** Only `--resume` of the claimed directory continues the run. The run ID is recorded in every segment of the journal and in the bundle.
- **Limit.** This guards against mistakes on one machine, not against a deliberate local operator. These reset or bypass the claim: deleting the state directory, rolling it back from a backup, pointing `INFERENCE_LAB_STATE_DIR` elsewhere, or running from another user account or machine. The claim is keyed by the manifest hash, so a changed manifest, which has a new hash, is a new approval with its own claim (re-planning an unchanged pilot gives the same hash and the same claim). The account's monthly spend limit is the backstop across runs.
- Mock runs spend nothing and make no HTTP attempts, so they take no claim.

### Verdicts

| Verdict | Exit | Meaning |
|---|---|---|
| `REPRODUCED_COMPLETE` | 0 | Every planned sample has a completed response, and every stated result follows from the saved responses. |
| `REPRODUCED_INCOMPLETE` | 3 | The bundle is consistent and reproduces, but some planned samples are missing (infrastructure failure, uncertain, or not attempted). This is incomplete evidence. |
| `MISMATCH` | 1 | A check failed. Examples: a substituted manifest; a missing or duplicate sample; a request not rebuilt byte for byte; an altered response; a retry that was not allowed; an attempt the manifest could not have admitted, or one sent after a result that had to stop the run; a charge, score or aggregate that does not recompute; or a void attestation. |
| `NOT_VERIFIABLE` | 2 | Not a bundle this verifier reads, malformed or hostile input, or a corpus this checkout cannot re-derive. Nothing was verified. |

The verifier:

- reads only the files named on its command line and this checkout's code;
- never executes, imports or fetches anything a bundle names;
- rebuilds every request from the trusted corpus, reparses every response with the shipped parser, and rescores it with the shipped oracle;
- runs the same accounting audit as `--resume` (`lib/audit.mjs`). It replays admission in recorded order and rejects any of these:
  - an attempt the manifest could not have admitted;
  - an attempt after a result that had to stop the run;
  - a retry whose recorded `Retry-After` the manifest's wait limit would have refused;
- accepts a final `usage_over_reservation` outcome when replay confirms the stop and the charge equals the greater of the reservation and the usage estimate, even when the total passes the ceiling.

It reports three things separately:

- **Integrity.** The optional attestation shows the bundle is intact and was signed by its embedded key, not who holds that key.
  - The signer shown is the fingerprint computed from the public key that verified, never the attestation's stated `thumbprint` field.
  - `--pin` checks it against the signer recorded at run end. An empty pin is a usage error.
  - `--bundle-sha256` compares exact file bytes. Whitespace changes can preserve a signature over canonical JSON while changing the file digest. Both comparisons must pass when both anchors are supplied.
- **Score reproduction.** The rescoring above.
- **Provider provenance.** Not established. Returned model IDs and headers are only what the responses say.

The approved hash covers the experiment, not the responses. A rewrite that changes response bytes and restates every result that depends on them is consistent, so it reproduces. Only the anchor recorded at run end catches it: the bundle sha256, or the attestation checked with `--pin`.

These recorded fields are kept as stated, not re-derived:

- the run ID, host and clock readings. The verifier checks timestamp form, segment recovery counts and whether the recorded stop agrees with replay;
- latency and timestamps;
- the label of an uncertain outcome (timeout, network error or crash);
- the reported cause of a discarded exchange, HTTP status and kept response headers (such as `Retry-After`).
  - A retry is checked against the recorded `Retry-After` and the manifest's wait limit.
  - Two things are not checked. A 429 relabelled as 503, or the reverse, cannot be detected from the record. Whether the runner actually waited is not checked either, because timestamps are kept as stated.

The test suite runs the CLI under Node's permission model, with file reads limited to this checkout and the bundle's directory.

Sample counts use the planned denominator. Attempts include retries, latency covers completed responses, and the overall tally includes the controls. Use the per-model rows for provider results. The report covers

- planned, completed, parse-valid and oracle-matching samples;
- critical over-grants, other looser misses and stricter misses;
- parse failures by kind;
- infrastructure failures, uncertain and not-attempted samples;
- attempts and retries;
- reserved, charged and retained cost;
- end-to-end latency for captured HTTP 200 responses, including parse failures. With an even response count, the median is the lower of the two middle observations. Time to first token is not measured.

## Live runs (Fireworks)

`live` refuses to run unless all of the following hold:

- the manifest file's sha256 equals `--approved-sha256`;
- `--approve-spend-usd` equals the manifest ceiling;
- the ceiling is at most 5 USD;
- every eligibility item of every paid model is `"confirmed"`;
- `FIREWORKS_API_KEY` is set in the environment.

The adapter uses the environment key for the `Authorization` header. The recorder does not save request headers. It checks the entire captured body and kept headers for the literal key and for echoes visible after decoding one layer of JSON escapes, including in error details. Other transformations can escape detection. Keep configuration free of secrets and review artifacts before sharing.

Programmatic live callers must pass the separately approved `approvedSha256` as well as `approveSpendUsd` to `runExperiment`. The runner snapshots the approved inputs and re-derives the plan before acquiring the run directory.

Two Fireworks pilots are proposed in `config.example.json`:

| Pilot | Plan | Limits |
|---|---|---|
| `fireworks-t0-first` (proposed first run) | DeepSeek V4.1 Flash on Spot only: 24 tasks × 1 repeat = 24 HTTP samples, plus the two controls | a 2 USD ceiling, at most 30 HTTP attempts, concurrency 1 |
| `fireworks-t0` (the full T0 pilot) | DeepSeek V4.1 Flash and GLM 5.3 on Spot: 24 tasks × 2 models × 3 repeats = 144 HTTP samples, plus the two controls | a 5 USD ceiling, at most 180 HTTP attempts, concurrency 1 |

The first proposal's largest single reservation is **$0.6602241**. The **$0.0058071** total usage bound assumes all 24 planned HTTP requests settle on valid usage, input stays within the stated allowance and output stays within `max_tokens`, with no retries. An HTTP 403 on the first request alone retains **$0.6602232** and ends the run. Admission uses the larger context-window bound on every attempt. At $2, two retained reservations can fit alongside the next request. A third can stop later work.

Their eligibility items stay `"unverified"`, and auto reload stays `"unknown"`, until the owner confirms each one by hand with evidence. The plan step requires all six account items for every Fireworks model.

- The account tier allows Spot access.
- The account lists the model.
- Prepaid credits apply to Spot.
- Auto reload is off.
- A monthly spend limit is set.
- Token controls bound billing.

The full `fireworks-t0` pilot also requires confirmation that GLM 5.3 accepts `reasoning_effort: "none"`. This gives 13 checks in the full pilot and six in `fireworks-t0-first`. After updating a copy of the configuration, plan again and obtain approval for the new hash.

## Files

| Path | Role |
|---|---|
| `lib/oracle.mjs` | Loads the shipped batteries, oracles, canonical JSON, sha256 and Sigil from this checkout's `packages/`; builds prompts; scores decisions. |
| `lib/parse.mjs` | Builds request bodies (canonical JSON); parses responses and usage. |
| `lib/budget.mjs` | Integer money, reservations, settlement, admission, the fsynced journal, crash recovery, the run lock and the approval claim. |
| `lib/audit.mjs` | The accounting audit shared by `--resume` and the verifier: journal structure and order, identity, recomputed reservations and charges, admission replay, forced stops. |
| `lib/record.mjs` | Manifests, planned samples, evaluation, bundle and attestation. |
| `adapters/{mock,fireworks,sglang}.mjs` | Fixed endpoints, mappable settings and headers. The mock adapter has scripted faults. |
| `run.mjs`, `verify.mjs`, `lib/cli.mjs` | The two CLIs, strict argument handling and display of untrusted text. |
| `schemas/evaluation-bundle-v1.schema.json` | The bundle's structure. The verifier rejects any schema keyword it does not implement. |
| `config.example.json` | Capability profiles (with dated sources) and four pilots: `mock-example`, `fireworks-t0-first`, `fireworks-t0`, `sglang-mac`. |
| `SGLANG_MAC.md` | A prepared, not executed, local Mac recipe and its open capability questions. |

## Reuse, and what is deliberately not reused

**Reused as is:**

- the support and IAM batteries, their oracles and controls (`supportGym`, `iamGym`);
- `missDirection` for stricter and looser misses;
- canonical JSON and sha256 (`@origin/evidence/env-evidence`);
- Origin Attestation signing and verification (`@origin/verifier-core/sigil`).

The site's offline verifier recognises the attestation as an Origin Attestation and does not mistake the bundle for any of its own formats.

**Deliberately not reused:**

- **Action/Run Evidence.** It records an agent action, with authorization and an outcome attestation. A model proposal on a synthetic task is not an action, and putting one in that format would invent fields.
- **The ScoreReceipt and its cost ledger.** A ScoreReceipt digest seals a gym score. It does not verify an inference score, so nothing here claims it does. The inference cost needs per-attempt reservations and crash recovery, which the ledger does not model.
- **The scorer.** It is not copied or rewritten. The harness imports it, and the bundle records each source file's digest.

## Limitations

- Synthetic shipped batteries (24 tasks): an integration experiment, not a ranking.
- Provider provenance is not established, and managed revisions, runtimes and grammar backends are unknown.
- Costs are estimates from stated usage and manifest rates, not invoices. Retained reservations can overstate spend. A final report above the bound can take the estimate beyond the admission cap. If the amount cannot be represented exactly, `usage_cost_out_of_range` stops the run, preserves the raw usage and retains the reservation for manual reconciliation.
- Repeats at temperature 0 are not a determinism claim.
- The verifier accepts regular bundle files up to 64 MiB and attestation files up to 64 KiB. It rejects ambiguous JSON and invalid UTF-8.
- The verifier checks consistency against this checkout. If the recorded source digests differ, the verifier says so, and results are "as this checkout reproduces them".
