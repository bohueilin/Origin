# inference-lab-ui

A local, read-only viewer for one Origin Inference Lab evaluation bundle. It makes the evidence a run leaves behind readable: what was planned, what came back, how each response was scored, what it cost, and what the offline verifier found.

It is a research tool for the operator's own machine. It is not part of the Origin website, and nothing in `apps/origin-web` was changed to build it.

## What it does not do

- It cannot start a run. It has no run command and holds no provider credential, and no file it loads sends a request: the lab runner, `run.mjs`, is never imported.
- It does not score anything. Every verdict, check and count is the output of [`../inference-lab/verify.mjs`](../inference-lab/verify.mjs), which re-parses and re-scores each saved response with the shipped deterministic oracle.
- It does not show what a bundle says about its own results. If the verifier does not reproduce the bundle, every count, sample, attempt, cost and configuration is withheld.
- It does not establish which provider or model produced a response. A valid signature shows that the recorder key signed the hashes, and nothing more.
- It calls no function that writes a file, and answers on `127.0.0.1` only, to `GET` and `HEAD` only.

## Run it

Needs Node 22.15 or later, the same as the lab. No install step and no new dependency.

Make a synthetic mock run with the lab, then open it. From the repository root:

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
node tools/inference-lab-ui/server.mjs "$OUT/mock-run/bundle.json" --approved-sha256 "$H" \
  --bundle-sha256 "$B" --attestation "$OUT/mock-run/attestation.json" --pin "$P" --plans "$OUT"
```

Then open <http://127.0.0.1:4610/>. Stop it with Ctrl-C.

The viewer takes the same evidence and anchors as `verify.mjs`, in the same flags:

| Flag | Meaning |
|---|---|
| `BUNDLE` | The evaluation bundle to read. |
| `--approved-sha256 HEX` | The manifest digest the owner approved. Required. |
| `--bundle-sha256 HEX` | The bundle hash printed when the run ended, kept apart from the bundle. |
| `--attestation FILE` and `--pin THUMBPRINT` | The recorder signature and the signer printed when the run ended. |
| `--plans DIR` | A directory of `*.manifest.json` plan files for the live-run eligibility screen. |
| `--port N` | Port on `127.0.0.1`. Default 4610. `0` picks a free port. |

It exits 64 on a usage error and 1 if an input cannot be read. Each input must be a regular file. An error names no file path.

## Screens

| Screen | Address | What it shows |
|---|---|---|
| Overview | `/` | The verifier verdict, the three separate questions (below), runner stops beside response coverage, and each headline figure as a link to the rows it counts. |
| Models and controls | `/models` | One row per model label, with the deterministic controls marked as controls. Outcome of every planned sample, by model and by battery, with tokens and latency. |
| Samples | `/samples` | One row per planned sample, filtered by model, battery and outcome. |
| Sample | `/sample?id=…` | The result, what the model was shown, and every attempt for that sample with its request and response bodies, retry link, wait allowed and charge. |
| Attempts and retries | `/attempts` | Every reserved request in recorded order, with retries and non-200 attempts as filters. |
| Cost | `/cost` | Ceiling, reservations and estimated charge, by model and by charge basis, then a ledger whose rows are added up and compared with the verifier totals. |
| Integrity | `/integrity` | Every verifier check, its status and its detail, grouped by the question it answers, the anchors, and the command that repeats the check. |
| Manifest | `/manifest` | The approved plan: limits, models, corpus, parser and derived budget. |
| Live-run eligibility | `/eligibility` | What each proposed plan records: blocked, with the unresolved declarations the runner would refuse on; not a live plan; or no blocker recorded, which is not an approval. |

`/api/view.json` returns the same data the pages are drawn from.

## Three questions, kept apart

The verdict panel and the integrity screen answer three questions separately. A pass on one says nothing about the others.

| Question | Statuses | Source |
|---|---|---|
| Integrity: does the record match the supplied bundle hash or signer pin? | Anchored, Not anchored, Not checked, Failed | Every supplied bundle hash and signer pin must match. An unpinned signature alone leaves the record unanchored. An early stop can leave a check unfinished. |
| Score reproduction: do the stated results follow from the saved responses? | Reproduced, Failed, Not checked | Every other check: structure, approved manifest, planned samples, attempts, rescoring and scorer sources. A check that fails because the verifier could not read or process the file is Not checked. A disagreement, such as a rescoring failure, is Failed and stays Failed if a later step is inconclusive. |
| Provider provenance: which provider or model produced the responses? | Not established | The verifier's own `provider provenance` note. This viewer has no other status for it. |

Runner stops are a fourth, operational report and are shown apart from all three. A run can stop with every response captured, or finish with one missing, so stops and response coverage are never merged.

A run in `mock` mode is labelled "Synthetic mock run. No provider was called." on every screen. A record in `live` mode is labelled "Live-mode record. Provider provenance not established."

## How it is built

```
files named at launch ──► verifyBundle()  (tools/inference-lab/verify.mjs, unchanged)
                               │  verdict, checks, recomputed evaluation (or none)
                               ▼
                          view.mjs    one JSON-safe view, built once at launch
                               ▼
                          pages.mjs   plain HTML for each screen
                               ▼
                          server.mjs  node:http on 127.0.0.1, GET and HEAD
```

| File | Role |
|---|---|
| `server.mjs` | Command line, input size limits and the HTTP server. |
| `view.mjs` | The data contract. Calls the verifier, then arranges its output. Reads the bundle's own record only after the verifier reproduced it. |
| `pages.mjs` | The screens. Every interpolated value is escaped, with control and bidirectional characters shown as text, because response bodies, model IDs and headers are untrusted. |
| `app.css` | The Origin site's colour and type tokens, copied by value and held equal by a test. |

Choices worth knowing:

- **No script runs in the browser.** Pages are complete HTML. Filters are ordinary links and one `GET` form, and bodies open with `<details>`. The server sends `Content-Security-Policy: default-src 'none'; style-src 'self'; img-src 'self'`, so no script, inline style, frame or other origin can load.
- **No second scoring implementation.** The viewer imports the lab's verifier, retry rule, plan checks, money formatter and source digests. Its one derived value, the outcome class of a sample, only groups fields the verifier returned, and a test holds its counts equal to the verifier's tallies.
- **Nothing in `tools/inference-lab/` is edited.** Those files are recorded by digest in every bundle, so the viewer lives beside them.
- **The server refuses any `Host` other than loopback**, so a page on another site cannot read it by pointing a hostname at `127.0.0.1`.

## Tests

```bash
node --test tools/inference-lab-ui/test/*.test.mjs
npx playwright test -c tools/inference-lab-ui/playwright.config.mjs
```

The first command needs nothing installed. The optional December 12 archive check runs when `INFERENCE_LAB_REVIEW_PACK` points to the local folder containing `manifests/` and `evidence/mock-run/`. A configured but unreadable archive fails the test. The second command uses the Playwright, Chromium and axe that the repository's site tests already install, and starts its own servers on free loopback ports.

| File | Covers |
|---|---|
| `test/view.test.mjs` | Agreement with `verify.mjs --json` on seven kinds of evidence, the December 12 counts, malformed input, restated totals, mismatched anchors, incomplete runs, retry history, uncertain outcomes, cost reconciliation, plan statuses, and that no path or credential enters the view. |
| `test/server.test.mjs` | Every screen for five kinds of evidence, each headline figure against the rows it links to, the ledger sum, the three questions, withheld results, synthetic and live-mode labels, escaping of hostile text, the read-only loopback server, a malformed request address, the eligibility screen, the launch command, and the repository banned-claims check on page copy. |
| `test/browser.spec.mjs` | Chromium at 1280 by 800 and 390 by 844: no console message, no failed request, no sideways page scroll (also at 320 wide), no WCAG 2.2 A or AA finding from axe, and the skip link, menu, filters and disclosures operated from the keyboard. |

All evidence in the tests is synthetic, made in temporary directories by the lab's own runner and fixtures. No test needs a network, an account or a real key.

## Limits

- One bundle per launch, verified once at launch. Restart to read another file or after the file changes.
- The viewer cannot tell where an anchor was kept. Anchors stored beside the bundle show only that the files agree with each other.
- A live-mode record may hold real or injected responses. The viewer cannot tell which and does not say.
- Automated accessibility checks find a subset of problems. No screen reader or switch-device session was run.
- Browser tests run in Chromium only.
