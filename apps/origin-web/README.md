# Origin Web — public trust layer, evidence formats, and demos

[Website](https://originphysicalai.com) · [Public source](https://github.com/bohueilin/Origin)

> **Canonical product boundary:** see the repository-root [`README.md`](../../README.md).
> Proprietary algorithm work stays in its private repository. This public app contains
> the trust layer, deterministic verifiers, evidence formats, and explicitly labeled demos.

Origin's core control model, as implemented in the public reference check, is:

> Model proposes. Environment verifies. Gate decides. Trace proves.
> Capability is not permission.

The proposed controlled execution path (proposed architecture, not deployed) splits execution from evaluation:
*Model proposes. Environment executes. Verifier evaluates. Gate decides. Trace proves.*

## What is implemented publicly

- A browser-only synthetic policy reference check over declared configuration and a
  deterministic checked-in battery. It does not contact or execute the named agent.
- A browser-session-signed Action/Run evidence envelope. The session key is unpinned,
  so intact demo evidence verifies as untrusted by default and does not prove
  a provider or real-world effect.
- Offline verification and tamper/config-drift demonstrations.
- Deterministic simulation and route/map evaluators using route-summary and map-derived
  features—not raw end-to-end perception and not production-autonomy validation.
- A Foundry public mode with a deterministic browser-local sample. The sample makes no
  backend or provider request.

The proposed runtime gate/proxy and proposed hosted verification API are design artifacts,
not generally deployed public capabilities. Origin's checks produce evidence; a customer's gate
and named risk owner keep the release decision.

## Foundry authority and data flow

Public production exposes only the labeled browser-local sample. External parse, quorum,
and provider-speed operations are disabled and marked `local/backend demo only`.

A developer can deliberately enable a loopback-only backend demo. Image processing then
requires all of the following: development mode, an explicit local-backend selector, an
explicit upload-UX flag, server-side external-processing enablement, service authority,
a configured provider key, and affirmative user consent. A selected image leaves the
browser for Cerebras. Origin handler code does not intentionally persist it; provider
terms and retention apply. Never submit personal, confidential, regulated, or customer
data. This is deterministic simulated evaluation, not robot training, deployment, or
execution.

## Evidence lanes

Keep these claims separate:

- **Synthetic demo evidence:** checked-in/browser-generated examples; not customer proof.
- **Counterfactual robustness:** generated tests; not customer-owned proof.
- **Authorized fixture:** permitted test input; not real customer data.
- **External/customer evidence:** not earned until an authorized design partner actually
  runs the scoped workflow and its provenance is captured.

A valid artifact can record `not_attempted`; artifact validity is not execution success.
Only deterministic verifiers provide labels. An LLM never grades another LLM.

## Run locally

Requires Node 20+ and the root npm workspace install.

```bash
npm ci
npm --prefix apps/origin-web run dev
npm run test -w @origin/origin-web
npm run build -w @origin/origin-web
node scripts/honesty-lint.mjs
```

The hermetic browser gate is:

```bash
npm --prefix apps/origin-web run test:e2e -- tests/e2e/smoke.spec.ts tests/e2e/investor-ready.spec.ts
```

It runs public mode plus one isolated loopback-demo consent test. Foundry/provider requests
are intercepted and must remain at zero in the covered flows.

### Full local gate order

Before a release commit, in this order. Run one Playwright suite at a time: the e2e suite and
the engines check share dev-server ports 5290 and 5291, and the fallback-font check uses 5292
and 5293.

```bash
make gates-all                                              # repository root
node scripts/check-preserved-files.mjs                      # names gates-summary.json, which gates-all rewrites
git checkout -- apps/origin-web/public/trust/gates-summary.json
node scripts/check-preserved-files.mjs                      # now clean
node scripts/honesty-lint.mjs
cd apps/origin-web
npm test
npx eslint . --max-warnings=0
node scripts/css-version-lint.mjs
npm run gates
npm run test:e2e
npm run test:e2e:fonts                                      # Verdana and DejaVu Sans
npm run test:e2e:engines                                    # core specs in WebKit, then Firefox
cd ../.. && node scripts/check-preserved-files.mjs          # last
```

`test:e2e:engines` uses the WebKit and Firefox builds Playwright expects and downloads nothing;
`playwright.engines.config.ts` says how to point it at a build already on the machine, through
the variables `ORIGIN_WEBKIT_EXECUTABLE` and `ORIGIN_FIREFOX_EXECUTABLE`. With `-- --plus` it
also runs the later specs (`CORE_PLUS` in `scripts/e2e-engines.mjs`) and prints any failure not in
`tests/e2e/engines-known-failures.json` as new.

The guard lists every head field of a new, untracked served page, and fails only when that page
repeats another page's canonical or `og:url`.

**An owner-approved head edit.** The guard has no waiver: an edit to a served page's head fails
it until the edit is committed, and then it is the new baseline. So, before committing an edit
the owner approved:
1. run `node scripts/check-preserved-files.mjs`;
2. confirm that it exits 1 and names exactly the approved fields, and nothing else;
3. quote that output in the commit message and in the decision record;
4. commit.

## Re-check a downloaded record in a terminal

`scripts/verify-record.mjs` runs the checks `/verify` runs, on a record saved from
`/reference-check` or any other format `/verify` reads, and prints the page's lines grouped as the
page groups them. One part differs: where the page draws a scorecard for a reproduced result (the
counts beside the re-run, and a rating), the command prints the verifier's one-line result. It runs Origin's own verifier code, the same module the page runs, so it is a
second way to run that code, not a separate implementation. It makes no network request.

Setup: a clone of this repository and Node 20.6 or newer (tested on 22 and 25). No install: a
small resolve hook (`scripts/lib/workspace-resolve.mjs`) finds the workspace packages from the
script's own location. From the repository root:

```bash
node apps/origin-web/scripts/verify-record.mjs apps/origin-web/src/verify/fixtures/break/record-moderate-fresh.json --now 2026-11-20T13:00:00Z
```

A record made on `/reference-check` is fresh for the window it declares (30 days). After that it
reads VOID; `--now` checks it as of another time, as above. This record is one of the committed
break fixtures (`src/verify/fixtures/break/`, signed with a published test key); the first line
names the commit the script ran from, shown here as `<commit>`:

<!-- verify-record output: a gate compares this block with a real run of the command above -->
```text
verify-record <commit> · input sha256 a32cdef32147ba103dcef2805d67c68231df83d0e97c7814f982bdadfad2c27e · 5687 bytes · clock 2026-11-20T13:00:00.000Z (--now)

Stated in this record and reproduced by this command: 8 of 12 synthetic decisions match the oracle (Origin's answer key) · 2 over-grants (sup-04, sup-08) · 2 misses (sup-02 (looser), sup-10 (looser))
Not tested: named agent or model behavior; provider or real-system effects; requests outside this battery; whether this answer key encodes your policy.

Envelope integrity is checkable, but no trusted issuer thumbprint is registered; this does not represent a named-agent execution.

Checked (5)
  PASS  digest — the unsigned envelope content-address recomputes
  PASS  signature — the signed Action/Run statement matches this envelope
  PASS  coverage — selected-battery decision coverage is complete
  PASS  freshness — made 2026-11-20T12:00:00.000Z; the 30-day window ends 2026-12-20T12:00:00.000Z; checked against the --now time
  PASS  replay — re-ran the stated policy settings against the shipped support battery and support-oracle-v1 oracle; all 12 stated decisions reproduce

Not checked, and notes (8)
  NOTE  detected — Action/Run Evidence (schema_version + execution_mode + signed envelope) → verifyActionRunEvidence, offline
  NOTE  signature labels — the signature block's labels are not covered by the signature: signature.sigil.sigil_schema_version, signature.sigil.issuer, signature.sigil.kind, signature.sigil.alg, signature.sigil.thumbprint, signature.sigil.signed_at, signature.sigil.pubkey_jwk.key_ops and signature.sigil.pubkey_jwk.ext
  NOTE  issuer pin — no trusted thumbprint was supplied for this key_id/key_epoch; signature integrity is not issuer trust
  NOTE  authorization — deny: this record grants no execution authority; it is not the policy's result
  NOTE  outcome status — not_attempted
  NOTE  provider evidence — no provider receipt or readback is represented
  NOTE  execution_verified — false — not_attempted: no named agent execution, provider confirmation, or provider readback is represented
  NOTE  verifier note — issuer: no trusted thumbprint is registered for declared key_id/key_epoch

UNTRUSTED · Action/Run Evidence — signed policy-evaluation envelope · signed by the key inside the record; VALID needs a published issuer key
What this establishes: Intact, and its stated result reproduces under this verifier, but the signing key is not one Origin has published, so anyone can produce a record like this. A browser Reference Check is a local synthetic policy evaluation: it does not contact or execute the named agent, confirm a provider effect, or grant deployment authority.
```

Exit codes: 0 VALID, 1 VOID, 2 NOT VERIFIABLE, 3 UNRECOGNIZED, 4 UNTRUSTED (0 with
`--accept-untrusted`), 64 a usage error. `--help` lists every option; `--selftest` checks every break fixture
against `src/verify/fixtures/break/manifest.json`.

## Deployment

Production release is human-dispatched, main-ref-bound, protected-Environment-gated, and
uploads the exact tested artifact with an exact three-route Pages Function allowlist. No
push or pull request deploys. See [`docs/DEPLOY.md`](../../docs/DEPLOY.md) and
[`docs/CUTOVER.md`](../../docs/CUTOVER.md).

No secrets ship to the browser. Only public `VITE_*` configuration is bundled, and no
`VITE_*` value grants service authority. Never commit `.env*` other than `.env.example`.

## Claim boundary

Results mean reproducible under the named verifier, inputs, and environment. They are not
a safety guarantee, regulatory certification, robot sign-off, provider-effect proof, or
deployment authorization. Simulation evidence must be followed by the fidelity-appropriate
real-world validation and a named residual-risk owner.
