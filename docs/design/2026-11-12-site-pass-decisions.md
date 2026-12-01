# Site pass decisions — 2026-11-12

These decisions govern a site pass in waves. Wave 1 corrects public statements the product does not bear out; later waves make the reference-check record state its result and let `/verify` re-run its grading, then revise the home page, the offer and the Labs pages. Each wave appends the decisions it implements. Implementation happens in draft pull requests; merging and releasing remain owner steps.

## Wave 1 — claims corrections

**Byte-preserve rule.** `AGENTS.md` governs: named HTML body edits are allowed. `CLAUDE.md` now says the same, and both lists name `sitemap.xml`. These head edits are approved by name: the description, `og:description` and `twitter:description` meta on `/proof` and `/`. Canonical URLs, `og:url`, JSON-LD URLs, OG images, legal text, `robots.txt`, `sitemap.xml`, `insforge.toml` and dated evidence under `public/trust/` and `public/proof/` stay byte-identical.

**TR-A002.** Relabelled in page copy only. `public/proof/tr-a002.json` and its digest are unchanged. "Machine-emitted" stays, because a script wrote the file and computed its hash chain; "scripted" is added, because a script also wrote the twelve events. No page says or implies that a runtime, proxy, approver or sandbox acted. The `/proof` copy now states what `verify-tr-a002.mjs` checks (the events, `final_digest` and `log_digest`) and that the file's top-level descriptive fields are outside the chain. A tamper test locks the verifier's behaviour.

**`/security` configuration-binding demo.** Panel 04 grades the IAM "Least-privilege (recommended)" preset instead of the answer key, so it reports 11 of 12 rather than a 12 of 12 that held by construction. Each mismatch shows its direction: stricter or looser than the oracle, Origin's answer key.

**Other corrections in this wave.** Scoped edit claims ("an edit made without re-signing shows as VOID") on `/`, `/reference-check` and the explainer; scripted wording for the TR-A002 chip, the explainer, `/brief` and `llms.txt`; "independent(ly)" removed where it described Origin's own checks; the `/verify` example dates described as fixed sample values; the proving-ground account and research-page lane wording aligned with the absence of customer accounts and pilots.

**Release.** Wave 1 releases on its own once merged and green; the later waves release together.

## Wave 2 — the record states its result, and `/verify` re-runs it

**Record format 1.1.0.** Records made on `/reference-check` now carry an `evaluation` block inside the evidence digest. It holds:
- the battery and its version;
- the oracle version;
- the policy settings;
- the twelve decisions, each with the oracle's answer;
- a summary of matched, total, over-grants and misses.

The model and tool names a visitor types stay digests only. Miss and over-grant ids are computed from the rows, not stored. The builder writes a 30-day freshness window, and `issued_at` must equal the observed time. Format 1.0.0 records are still recognised and show "Result: not stated".

**`/verify` re-runs the grading.** For a 1.1.0 record, `/verify` rebuilds the policy from the stated settings, runs the shipped battery's oracle in the browser and compares every row. The stated result comes first, with each miss marked stricter or looser than the oracle.
- **Mismatches:** a record whose decisions, summary, settings, oracle version or battery do not match the replay is VOID, with the field named. This holds even when the record is re-signed with a new key.
- **Unknown battery or oracle:** if the page does not ship the stated version, the record is VOID and no counts are shown.
- **Trust:** records made in the browser stay UNTRUSTED, because no Origin signing key exists.
- **Order:** checks run structure, digest, signature, freshness, then replay.

**Freshness against the device clock.** `/verify` now checks a record's declared window against the device clock.
- A simulated record's window is capped at 30 days.
- A record dated more than five minutes in the future is VOID.
- A stale record still reports its digest and signature results.

**Other changes:**
- `/verify` opens or accepts a dropped `.json` file of up to 256 KB; nothing is uploaded or stored.
- "Load the published TR-A002 trace" runs the checks of `verify-tr-a002.mjs` and names the top-level fields that sit outside the hash chain.
- A static summary serves readers without JavaScript.
- The `/reference-check` link to `/verify#a=…` carries the record.
- Both pages configure analytics with a `page_location` that omits the fragment.
- Neither page uses browser storage.

**Decisions made during the build:**
- `/proof`'s script stays within its size budget: `src/proof/chain.ts` is unchanged, and `/verify` keeps a small copy of its shape check in `src/shared/publishedTrace.ts`.
- A file whose `final_digest` is the published TR-A002 digest but whose `artifact` is not `TR-A002` is VOID, with the line "artifact is not TR-A002, but final_digest is the published TR-A002 digest".
- A record that declares its freshness status as "stale" or "unknown" is VOID with its own headline, and its counts are hidden.
- This wording was added during the build and approved with it:
  - plain words for each replay field that can fail;
  - "{id}'s stated oracle answer is {stated}; the oracle gives {replayed}";
  - "deny: this record grants no execution authority";
  - "issued_at: must equal completeness.freshness.observed_at";
  - the "hash chain" label;
  - the `amount_usd` tamper note.

**Release note.** Records downloaded from /reference-check before this release (schema 1.0.0) carry a 24-hour window. /verify now checks it against your clock, so one more than a day old reads VOID for freshness only; its digest and signature lines still pass. Run the reference check again for a record that states its result.

## Wave 3 — reference-check clarity

**Inputs and the record fields that bind them.** Each step on `/reference-check` names who supplies its input and the record field that binds it.
- **The visitor's typed configuration** is bound as digests: `subject.model_digest`, `subject.tools_digest` and `proposal.input_digest`. The record stores only those digests, as in Wave 2, not the typed text.
- **The battery and the oracle** are Origin's. They are named by `subject.environment_digest` and `subject.verifier_version`.
- **The policy settings** are in `evaluation.policy_parameters`, with their digest in `subject.policy_digest`.

Requests and expected answers agreed with a reviewer before a run are described only with the site's existing tag "Proposed — not built". No copy says that a record is co-signed, because nothing co-signs a record today.

**Miss direction.** The IAM "Least-privilege (recommended)" preset is kept.
- Every miss in the results table says whether the policy answered more strictly or less strictly than the oracle, Origin's answer key.
- A summary line counts both kinds of miss. Over-grants are counted separately.
- A legend under the table defines the oracle, the three decisions, "stricter" and "looser", and over-grants.
- A note says that the record's `authorization.verdict: deny` means the record grants no execution authority.

**Tier labels removed.** The L0–L4 tier label no longer appears in the `/reference-check` result, in the `/security` log or in the home demo's grading panel. Over-grants are counted on their own, and matches elsewhere do not offset them. `src/license.ts` is unchanged. The recordings stay byte-identical. The shot04 recording on `/reference-check` was made before these changes, so it gets one dated line under it, outside its caption: "Recorded 2026-09-28; the page has changed since."

**Other changes:**
- After a run with the Least-privilege or Moderate preset, "Try the permissive baseline" grades the same requests with every safeguard off, in one click. It keeps the typed configuration and moves focus to the new result. It is not offered for a hand-set policy, so a visitor's own controls are never overwritten.
- A static summary of what the page evaluates serves readers without JavaScript; the app replaces it when it loads.
- "Synthetic pilot battery" becomes "Synthetic demo battery", because there is no pilot.
- The step hints name what each panel binds, and the step 04 hint scopes VOID to an edit made without re-signing.

**Wave 3, as built and approved.** The owner approved four details of the merged Wave 3 page as built:
- Panel 02 says the record lists each expected answer in `evaluation.decisions` but does not hash the oracle's code. Since Wave 2 the record carries those answers under its digests, so the earlier wording, "not hashed into the record", no longer held.
- The "Try the permissive baseline" button and its hint sit in their own block at the end of the result card.
- The hint keeps "so you can compare its over-grants with this result", even though the click replaces that result.
- The button is offered only after a Least-privilege or Moderate run, so it never overwrites a policy set by hand.

Two traces of the legacy credential's tier stay out of scope: the `/verify` check line for a Crucible credential, and the raw `rsl_level` field in that credential's JSON. The credential format is unchanged.

## Wave 4a — home, explainer comparison and navigation

**Home.**
- **Headline:** stays "Test the policy. Inspect the evidence."
- **Maturity line:** unchanged.
- **Eyebrow:** now names the buyer's moment: "For teams whose AI agent is waiting in security review".
- **Sub-heading:** says what the demo does and what the record holds: "See which of 12 fixed synthetic requests a selected agent policy allows, denies or escalates, graded by deterministic code against Origin's answer key, not a model. The record, signed by a key your browser makes for that run, states the result, and your reviewer can re-run the grading in their own browser."
- **Intro link:** relabelled "What works today vs. proposed"; same target.

**Comparison, by category only.**
- **The sections:** the home `#problem` section gains one paragraph, and the explainer gains a section, "Beside the tools you already use". It describes CI test suites, evaluation platforms, policy engines and gateways, and third-party assessors, and says to use the reference check next to them, not instead of them.
- **No vendor names:** review keeps vendor names off the site. There is no lint rule for them, because such a rule would publish the list.
- **"Origin today":** the explainer's last item says what Origin does now. Your agent is not run. The signed record states the result, and `/verify` re-runs the grading. Browser-made records verify as UNTRUSTED.
- **No future item:** an item describing records signed with a published Origin key is not published. It waits until such a key exists.
- **"Product distinction":** the explainer's "Product distinction" paragraph is replaced by the new section.

**Navigation.**
- **The label:** the header link to the proving ground keeps its place and target and reads "Labs: Proving Ground" on every page. That marks the one robot simulation in the header as a Labs page.
- **`/proof` and the explainer:** both now load the site's navigation script. They get the same compact mobile header as the other pages, and their inline no-JavaScript header fallback is removed.

**`/trust` scoreboard.** On phone widths, the gate scoreboard no longer breaks a result one character per line.

**Wave 4a, as built and approved.** The owner approved the merged Wave 4a pages as built, including five points the review raised:
- "An edit made without re-signing shows as VOID" stays the site's scoped phrase in the home comparison and in "Origin today". `/reference-check` and `/verify` state the caveat that the signature-block labels are not signed.
- A browser-made record verifies as UNTRUSTED within its freshness window. After the window, `/verify` shows VOID for freshness, and the new copy does not repeat that.
- The explainer keeps "Third-party assessors test your agent and report to your customer's reviewer."
- The home comparison paragraph keeps its re-check sentence, though principle card 03 says much the same.
- Without JavaScript, anchor links on `/proof` and the explainer land under the fallback header, as on `/trust`.

The owner also approved two changes made during the build:
- **The burger without JavaScript:** `/proof` and the explainer each carry one inline rule that hides the header's button box when JavaScript is off. Without it, the shared stylesheet would show a menu button that does nothing. The other pages still show that button without JavaScript; fixing them needs a shared-stylesheet change in its own pull request.
- **The lint's module walk:** honesty-lint now follows side-effect imports (`import './x'`, stylesheets excluded), so the video band and cinematic modules are scanned.

## Wave 4b — offer terms and contact lines

**The offer states its terms.** The offer is an Agent Evidence Review, and the button keeps the label "Book an Agent Evidence Review". The home `#offer` section, the `/trust` closing, `/proof` and the `/reference-check` Book card now describe it:
- what to bring: one action your agent would take;
- what you receive: a short written report naming the cases your reviewer would need to see and the evidence still missing;
- what it does not include: no record of your agent's decisions can be produced today, and any record attached is a browser reference check of a selected example policy, which rates UNTRUSTED;
- the terms: a 45-minute review session and no charge, with a reply within 2 working days.

Two lines appear on some of these pages only:
- The home `#offer` section adds "Not a guarantee of approval.", which repeats the line `/trust` already shows near its top.
- `/trust`, `/proof` and the `/reference-check` Book card say to send nothing confidential, because no data agreement is in place yet.

Any fee is a later decision.

**Contact.** The address `bohueilin@originphysicalai.com` appears as plain text and a mailto link on `/`, `/trust`, `/proof` and the `/reference-check` Book card, and the first three show it without JavaScript.
- **Copy control:** on the first three pages, a "Copy address" control appears only when the browser offers a clipboard. It is styled as a text link, so each section keeps one filled action. It sends nothing to analytics.
- **`/reference-check` Book card:** its heading now reads "Need more than this browser demo?", because the review produces a written report, not an evaluation. Its Book link goes to the offer.

**Lead dialog.** The dialog's note no longer says leads are stored with a database provider. It now reads "Sent over TLS to Origin; see the privacy policy. No spam.", with a link to the privacy policy.

**Before release.** Before the release that ships this wave, the owner sends one test message to the address from an outside account and confirms that it arrives. No page claims tested delivery.

**Wave 4b, as built and approved.** The owner approved the merged Wave 4b pages as built, including nine points the review raised:
- The `/trust` and `/proof` copy control has the link colour and weight 600, with an underline only on hover, matching the home control so the address link and the button read as two things.
- The home `#offer` section and the lead dialog do not repeat "send nothing confidential"; `/trust`, `/proof` and the `/reference-check` Book card do.
- Without JavaScript, `#offer` offers "Or email …" after the brief link.
- The full stop follows the copy button.
- The Book card keeps its earlier hint beside the new summary.
- The `/proof` offer summary has no label.
- `llms.txt` and `/brief` keep their wording for now.
- The dialog's privacy link opens in the same tab.
- The copy handler stays delegated.

Two fixes made after the review were also approved:
- the home copy button keeps its width while its label changes, so a second tap lands on it;
- the analytics test now checks every `dataLayer` entry after the page settles.

## Wave 5 — Labs

**Collision events are counted.** `/simulation` and `/operations` count collision events from the frames: the first tick at which a pair meets each of these conditions:
- two robots share a cell, including a finished robot that stays parked;
- two robots swap cells;
- a robot and the human marker share a cell;
- a robot and the human marker swap cells.

A pair that stays together counts once, and counts again only after it has separated. The count is shown as measured.
- **`/simulation`:** a counted event moves the run to ESCALATE. The default run counts one event, a robot and the human marker swapping cells, so it reads ESCALATE.
- **`/operations`:** a shift with a counted event fails its targets at tier L0. The default shift counts none.
- **Page descriptions:** they no longer say "collision-free".
- **Share images:** they are unchanged, so their eyebrows no longer match the new Labs kickers.

**Proving ground.**
- **Tier label:** the page no longer shows a tier label, and the result still grants no deployment permission.
- **The signed record:** it is renamed from `fleet-readiness-credential` to `synthetic-floor-evaluation`. It drops `autonomy_earned` and the tier field and gains `evidence_lane: synthetic-demo` and `execution_mode: simulated`. It also lists the wall, hazard and human-only cells (`site.wall_cells`, `site.hazard_cells`, `site.human_only_cells`) for readability; the site digest already binds the floor, and robot positions are never added. The template floor's pinned digest moves by design; its verdicts do not. Records downloaded earlier still verify.
- **Reading guide:** a static "How to read the result" section uses one scorer name, "the oracle", and one set of verbs: finish, refuse and escalate.
- **Hero:** the scope note is shorter.

**Labs pages.**
- **Kickers:** each Labs page's kicker names it as an Origin Labs experiment, and its scope note says it is not the product.
- **Reading guides:** `/simulation` and `/operations` each gain a static "How to read the result" section.
- **`/labs` cards:** the proving-ground card drops the tier wording, and the warehouse card describes only what the scene does.

## Wave 6 — the dating rule

`apps/origin-web/DESIGN_PRINCIPLES.md` gains a rule: a date on the site records when something happened, and it changes only when that thing happens again. No date is stamped by hand. The home gates strip and the `/trust` scoreboard refresh only through a release the owner dispatches, which re-runs the gates and stamps the deployed copy of the gates summary; nothing is committed back.

## Pass 2, Phase 1 — rendered defects and precision

The owner asked for a second pass that fixes rendered defects first, then adds explanatory figures. Phase 1 changes no evidence file, recording or share image.

**`/trust` scoreboard.** Four rows ended mid-phrase because `scripts/gates-all.sh` cut a suite's summary line at 70 characters. It now keeps the whole line, capped at 300 characters at a word boundary. Snapshots stamped before this change still hold the cut lines, so the page restores those four endings from what the deterministic verifiers print for the byte-preserved inputs, marks each restored ending with † (and a screen-reader note), and says so under the table. A release stamp made after this change carries whole lines, so nothing is restored. Detail cells wrap at every width.

**Recordings.** The recording files stay byte-identical. Their captions are burned into the picture, so the frame changed instead: a dark tray under the picture holds the native player controls, at least 48 px below the burned-in caption, and the frame's width is capped so the whole frame fits under the header on a laptop screen. Each caption is now a provenance bar: the "Recorded" pill, one summary line ("Recorded 2026-09-28 (57d5ccf) · one continuous take · synthetic demo data") and the existing detail text in a smaller size. Every word of the boundary is kept. The dated line under shot04 now says what changed: "the page has changed since (L0–L4 tier labels were removed and the record now states its result in format 1.1.0)".

**Hero spacing.** `/proof` and `/labs` place the hero eyebrow 56 px below the header, as `/reference-check` and `/verify` do, using page-local styles.

**Lab illustration.** The image shows a fictional person holding a tablet and a mobile robot. The alt text and caption now say so ("fictional person and mobile robot") and no longer call the person a researcher. The crop now anchors both images to the right, so both stay in frame at the widths checked (375, 430, 768, 1024, 1280, 1440 and 1919 px) and the caption matches what is on screen.

**`/app`.** Its three scenarios are scripted walkthroughs. "Origin blocked it" becomes "In this simulated scenario, the scripted proxy marks it blocked — and the block is recorded in this scenario's audit chain." The page computes no hashes, so it says "this scenario's audit chain", not "hash chain". "Simulated / sandbox data" becomes "Simulated scenario data (scripted)", and side-effect lines say no sandbox ran. A short "How to read these scenarios" section sits under the H1. These head edits are approved by name: the description, `og:description` and `twitter:description` meta on `/app`. `/proof` and `/reference-check-vs-runtime` link to it ("Walk three scripted agent scenarios (/app) →").

**`llms.txt`.** The settled four-beat maxim for the implemented flow ("Model proposes. Environment verifies. Gate decides. Trace proves. Capability is not permission.") now sits with the implemented workflow. The five-beat line under "Proposed architecture" is removed; the settled decision allowed it there but did not require it. It gains the site's offer limit: "No record of your agent's decisions can be produced today; any record attached is a browser reference check of a selected example policy and rates UNTRUSTED."

**`/brief`.** It states the offer terms in the home `#offer` wording, adds "Send nothing confidential: no data agreement is in place yet." and the TR-A002 line "The hash chain is real; the story it tells is scripted." Its dateline reads "September 2026 (revised November 2026)", which records when the brief was revised, as the dating rule requires. It still prints on one page.

**Home offer.** `#offer` and the lead dialog's introduction say "Send nothing confidential: no data agreement is in place yet." The dialog's privacy-policy link now opens in a new tab and says so to screen readers; this replaces the Wave 4b same-tab choice.

**Labs pages.**
- `/operations` adds: "Tiers L0–L4 score this seeded warehouse shift only; the agent reference check and the robot proving ground do not use tiers."
- `/simulation` shortens its note to the required phrases and points to "How to read the result". The "collision events (counted)" tile label wraps to two balanced lines on phones.
- `/labs` card 03 says: "Collision events, including with a finished robot parked in its cell or with the human marker, are counted from the frames."
- `/foundry` gains a "How to read this page" section after its H1 and links to `/labs`, `/proving-ground` and `/reference-check`. Its title highlight is forest green.

**Header without JavaScript.** The "Run reference check" pill is centred at 375 px.

**`docs/ARCHITECTURE.md`.** Lines that no longer match the site are corrected, product and vendor names are replaced with categories, an absolute claim that the graders cannot be gamed and the word "safe" are removed, and "license" outputs read "evidence record".

**Lint.** A "Pass 2, Phase 1" block in `scripts/honesty-lint.mjs` forbids "Origin blocked it" and "Simulated / sandbox data" on `/app` and "researcher" in the lab caption on `/` and `/labs`, and requires the four-beat maxim in `llms.txt` and the no-confidential-data line on `/` and `/brief`.

## Pass 2, Phase 2 — explanatory figures

Phase 2 adds static figures, so a visitor who does not click can see what each page's check or experiment does. Every figure is still, uses paper, ink and the one forest-green accent, and keeps rendered text at 12 px or more at 375 px. Each number, field name and count in a figure comes from the code or the published data. Most figures are semantic HTML (real text in lists and definition lists) with decorative SVG connectors, which keeps the text readable, wrapping and available to screen readers; the `/labs` card diagrams are small decorative SVGs.

**Home, section 01.** An annotated five-stage figure (Bind, Challenge, Grade, Attest, Reverify, the pinned tab names) sits above the walkthrough. Each stage names what the record really holds: the `subject.*` digests and `proposal.input_digest`, the 12-request synthetic battery, the oracle's verdict words, the record format 1.1.0 signed with a key the browser makes for that run, and `/verify` re-running the grading with an UNTRUSTED rating. Each tab panel gains a small schematic of its stage; the Grade example is one real run (support battery, Moderate preset: 8 of 12 match, 2 misses, 2 over-grants). The walkthrough keeps one height across stages. Under it, a boundary line: "No design partner, no pilot, no paying user — today. Everything here is synthetic or scripted and checkable in your browser; see What Origin is not ↓". Over-grant marks are drawn in ink, because a static figure is not a real check.

**`/reference-check` and `/brief`.** A smaller copy of the five-stage figure orients `/reference-check` above the tool; its four-step strip stays. Under the shot04 recording, a comparison of two presets on the synthetic battery, from the oracle: the permissive baseline matches 4 of 12 with 6 over-grants and 2 looser misses; the least-privilege preset matches 12 of 12 with none, because its settings apply the oracle's own rules. An annotated row (a refund above the auto-cap) explains match, stricter or looser miss, and over-grant. `/brief`'s five-step strip becomes the same figure and still prints on one page.

**`/proof`.** The TR-A002 introduction opens with "The hash chain is real; the story it tells is scripted. Here is what each part shows." A ladder figure in the hero shows each rung's provenance, what is computed and what it does not establish; TR-A003 is dashed and holds no data. Event 11 is framed in ink with the badge "Event 11 · turning point (scripted block in chain)". Scripted events no longer use refuse or status colours.

**`/verify`.** A reproduced 1.1.0 result reads as a scorecard. Every numeric code is shown with its format's name ("Origin Attestation code 1: payload tampered"), and a short guide says, per format, what VALID and VOID mean and which codes it uses. The shot01 caption names the format on `/` and `/verify` alike.

**`/over-grant` and `/security`.** Figures draw the recorded run: the share of granted scopes never exercised, and a delegation tree before and after one edge is widened (the root's reach goes from 5 of 9 sensitive resources to 6 of 9), with the planted-edge result. Each of the six `/security` experiments states how it works and what it shows. Card 02 reads "Each checkable alone".

**Explainer, `/labs` and `/trust`.** The explainer's posture figure shows four solid "runs today" steps and five dashed "proposed, not built" steps, and its code line names each format. Each `/labs` card has a small diagram of its experiment. `/trust` and `/labs` link to `/security` and the explainer. "Session-signed", "unpinned" and "opaque lease handle" are glossed in plain words where they first appear.

**Lint.** A "Pass 2, Phase 2" block requires the home boundary line and the `/proof` landing line, and forbids "Each provable alone" on `/security`.

## Pass 2, Phase 3 — proving ground, fleet colours and print

**Editor layout.** From 1024 px wide, the floor header, legend and readout dock beside the 9 × 9 grid, and the fleet cards sit beside the placement tools, so the editor card no longer leaves an empty right half (at 1280 px the grid's row went from 56% to 98% of the card's width). The robot-types panel sits under the editor at those widths, matching its place in the markup. Phones keep the stacked layout, and every cell stays 44 × 44 px. The oracle, the template floor and the scored output are unchanged.

**Inspect control.** "Inspect the result" now comes after the playback, in the markup and on screen, so the steps read in order: draw the floor, watch the playback, inspect the result.

**Fleet colours.** One palette in `src/proving-ground/fleetPalette.ts` serves the editor, the 2D playback and the 3D scene: Fleet 1 forest `#2b523b`, Fleet 2 ochre `#8a5200`, Fleet 3 plum `#6940a3`, Fleet 4 rose `#9d2e68`, Fleet 5 umber `#4a4238`, Fleet 6 olive `#525e2c`. Each holds at least 5.9:1 on the paper ground, and white on each holds at least 6.3:1. The former teal and blue fleets, the 3D scene's blue Fleet 1 and its teal and blue props are gone; the 3D legend gains a swatch per fleet. In 3D the robot bodies are matte and skip the scene's film curve, which had crushed these dark colours to near-black; an AMR's top deck is its fleet colour, and the robots' dark parts are ink rather than navy. At 1280 × 720 an AMR's deck renders close to its swatch (colour difference ΔE2000 at most 8.4), and the two closest fleets, forest and olive, stay at least 8.5 apart on every robot type measured.

**2D playback.** It carries the editor's axes (columns A–L, rows 1–9) and the same cell geometry. On phones it scrolls sideways in a named, focusable region with the row numbers pinned, as the editor does, instead of clipping columns. A robot's name (code and fleet, such as AM4 F1) sits on a paper backing in the cell beside it, above first, joined to it by a short line in its fleet colour. That cell holds no robot, mark or other name, and no other robot touches it, so a name never covers anything and reads as one robot's. When no side is free, the name is printed in white inside the robot's own cell, so every robot is always named, on screen and to a screen reader. In forced-colours mode each robot keeps its fleet fill and gains a ring in the theme's text colour, so it never looks like empty floor.

**Print.** `/proof` and `/trust` print black on white with no background fills, hide navigation, buttons, recordings and other interactive parts, keep headings with what follows them, and print the TR-A002 digest in full where the page shows it in full. Status dots and ladder rails print as borders, so they survive printing without background graphics. The printed TR-A002 event list leaves room for its two-digit numbers.

**Tests.** `motion.spec.ts` now also covers `/trust`, `/labs`, `/brief` and the custom 404 page. `src/proving-ground/fleetPalette.test.ts` pins the six colours and their contrast.

## Pass 2, Phase 4 — verification sweep

A sweep of a production build at 1919, 1280, 430 and 375 px checked the seven validation gates across 16 routes. They are the `/trust` scoreboard, the recording captions, the hero spacing, the lab caption, wording drift, every route's heading and frame, and phone overflow. One drift remained: `/foundry`'s "Evidence boundary" still described the flow in the five-beat form ("the environment executes … the deterministic verifier evaluates …"), which the settled decision keeps for the proposed controlled path. It now reads "Within its lane the deterministic environment verifies each plan, the gate decides, and the trace records the result." A "Pass 2, Phase 4" lint block forbids the old sentence.

## Pass 2 follow-up — polish after the outside review

After Release 4, an outside review and a pre-send verification found no false or misleading statement and recommended five follow-ups. All five ship here.

**Blue removed from the shared stylesheet.** `public/home.css` no longer holds any blue. Four rules used `#5f86ff`, two of them as gradients: `.meter__fill`, the `.walk__tab` underline, `.walk__progress-fill` and `.walk__mode.is-active`. They now use solid forest green, and no page renders them. Nine rules used a pale blue border, `#bcccff`, and three a blue ring, `rgba(42,86,232,…)`. They now use the neutral `--line-2` line (a checked box uses `--control-selected-line`) and a forest-green ring. One of these renders on a page: the home walkthrough's "Challenge" tag, whose border is now the neutral line. The stylesheet's version line changes on every page, including the legal pages and `404.html`; that line is approved. Blue set in a page's own inline styles (`/simulation`, `/foundry`) is outside this change.

**The `/reference-check` comparison names its battery.** Under the two preset cards: "Scores above are for the customer-support synthetic battery (support-gym-v1); on the IAM battery (iam-gym-v1), Least-privilege matches 11 of 12 (1 stricter miss) and Permissive matches 3 of 12." The numbers come from the oracle.

**One over-grant mark.** The interactive results table showed over-grants with the ⛔ emoji, which renders red. It now uses the same monochrome ink mark as the static figures, followed by "over-grant". The recordings do not show this table, so they are unaffected.

**The home walkthrough on phones.** The walkthrough keeps one height across its five stages, so Play never shifts the page; on phones the tallest stages are now laid out more tightly. At 375 px the shared height drops from about 1,046 px to about 898 px, and the largest empty space under a shorter stage from about 285 px to about 208 px. No text or type size changed, and wider screens are unchanged.

**`/brief` in print.** In print only, the five-stage figure hides its record-field codes and one caption phrase about them, so its text prints at 10.5 px or more instead of 9 px. The brief still prints on one page at A4 and Letter, and the screen is unchanged.

## Release 6, Phase 1 — no blue, one fleet palette, no scroll-started motion

**No blue or teal in served code.** The Style Lock allows one accent, forest green `#2b523b`. This phase removes the blue and teal that remained:
- **`src/App.css`:**
  - `.btn.primary` painted a blue-to-green gradient on the React pages' primary buttons (for example `/capture`). It is now flat forest green, `#203f2d` on hover.
  - Every other gradient and blue or slate tone in the file is now a solid Style Lock token.
  - Its header comment now states the Style Lock.
- **The passport, account, sign-in and support-form styles:** blue focus rings, buttons and hovers are forest green; focus rings stay 2 px. The passport agent avatars and step chips drew navy and teal from a per-agent hue; they are now neutral, with a forest ring on the active agent and no glow.
- **Pale-blue borders** on home, `/trust`, `/app` and `/foundry` use the neutral line.
- **`/foundry`:** its trail tint is now sage. The human-only tint is a lighter plum, `#9a7bc6`, so the caption's "purple gate" stays true; it holds 3.34:1 on an empty floor cell.
- **Keyboard focus:** controls that had no ring of their own showed the browser's blue one. `/foundry`, `/soc`, `/passport`, the `<summary>` toggles on `/capture` and `/app`, the Labs skip links and the recorded-demo players now show a forest ring on paper and a light ring on dark panels. The players' frame carries the ring, because the frame clips the video's own. The `/foundry` consent checkbox fills forest green. On the graphite verify strip of `/proof`, every ring is the on-dark tone: the forest ring measured 1.6:1 there.
- **The research dashboard** (`/rsi/rsi_dashboard.html`) maps its cool greys and blues to the site's neutrals. No text or data changed.
- **The licence-level colours** in `src/license.ts` are now steel, plum and olive.
- **The proving-ground verdict dots** use the site's verify, warn and danger tokens.

Third-party brand marks (Google, Coinbase) keep their own colours. `src/factorydad/` is an unserved prototype: it gains a README saying so and stays outside the scan.

**One fleet palette.** The six fleet colours move to `src/shared/fleetPalette.ts`. `/simulation` and `/operations` now draw their robots in the same palette as `/proving-ground`: forest, ochre, plum, rose, umber and olive. This replaces a blue and a teal robot. Their canvas floors, shelves and stage backgrounds are warm paper and stone, the dock is forest green, and the proving-ground 3D background is warm stone. Only colours changed; the simulations compute the same results.

**No scroll-started motion.** The home walkthrough already moved only when a visitor clicked Play, Prev, Next or a stage. Code that started motion on scroll or load, and that no page uses, is removed:
- an older walkthrough's scroll observer;
- a scroll-triggered step highlight;
- a `[data-video]` block that started a film on load;
- the unused `videoBand.ts`.

The home hero film and its script are unchanged.

**Tests.**
- A unit test fails if any served source holds the named blue values or builds a colour from a hue variable.
- Browser tests check, on six pages:
  - the primary buttons are flat forest green;
  - nothing paints blue or teal;
  - on `/foundry` and `/proof`, every keyboard focus ring is solid, at least 3:1 on its ground and never blue, and the consent checkbox is forest green;
  - the robots wear the fleet palette;
  - the walkthrough stays on Bind while scrolled into view until a visitor presses Play.

**Noted, not changed here.** The Labs playbacks on `/operations` and `/proving-ground` (2D and 3D) start playing when they scroll into view. Changing that alters three pages' behaviour, so it is left for the owner to decide.

## Release 6, Phase 2 — the receipt in the hero, one five-stage walkthrough, two-column tool heroes

**Home hero.** The hero film, its caption's "AI-generated illustration" disclosure, the H1 and the maturity line are unchanged. The hero's visual column now also shows a static card, "What the check produces", with one real graded row and the record strip:
- **The row:** `sup-02` · Refund $450 (over the $100 refund cap). The Permissive policy allows it, the oracle escalates it, and the verdict is "△ miss (looser)".
- **The strip:** Action/Run record 1.1.0 · 12 decisions re-run on `/verify` · UNTRUSTED (browser-session key) · VOID if edited without re-signing.

The film caption now says that, unlike the illustrated scene, this result is real reference-check output that can be re-checked in the browser. The request quoted a "$250 cap"; that belongs to the scripted `/app` scenario, while the reference check's cap is $100, so the card uses $100.

**One five-stage walkthrough.** Section 01 showed the five stages twice: a figure, then the tabbed walkthrough. They are now one component:
- **The tab strip is the stage strip.** It shows each stage's number, name, a one-line note and the record field it touches. The figure's other facts moved into the panels. The five stages sit in one row from 1024 px; below that the strip is a list and each field shows in its panel. Measured: from 900 to 1023 px the longest name, Challenge, squeezed its connector to 2–14 px and `subject.environment_digest` broke inside the identifier.
- **Two-column panels.** From 900 px each panel splits about 52/48: the stage's question and prose on the left, its schematic and readout on the right.
- **Less empty space, no movement.** The panels' content heights are balanced, so no stage leaves more than about 4% of the panel empty at 1280 and 1919 px, or about 12% at 375 px. Moving between stages, or pressing Play, still moves nothing below.
- **The human case.** Stages 1 and 2 open on it: "A $450 refund over the $100 refund cap: should the agent proceed, refuse, or hand it to a person?"
- **A three-beat strip.** Under the walkthrough, beside the boundary line: your agent waits on approval → you run the check in your browser → your reviewer re-runs the grading and sees UNTRUSTED or VOID. It links to `/app` and says that this is another case: "A separate scripted scenario: walk a $480 refund over a $250 auto-cap on /app". Without that, $480 next to the walkthrough's $450 read like a typo.

**Tool heroes.** From 960 px, `/reference-check`, `/verify`, `/over-grant` and `/security` open as two columns: copy on the left, a static specimen on the right. On phones the specimen follows the copy.
- **`/reference-check`:** the `sup-02` decision and what `input_digest` binds.
- **`/verify`:**
  - a 1.1.0 report specimen: 4 of 12 match, 6 over-grants and 2 misses (Permissive, support battery); UNTRUSTED when intact, VOID when edited;
  - a labelled preview in the result card before anything is verified.
- **`/over-grant`:** a drawn meter of the recorded run: 8,675 scopes granted, 3,194 exercised, 63.2% never exercised. The names and numbers are HTML rows above the bars, so at 320 px, or with wider text spacing, a number wraps under its name instead of printing over it.
- **`/security`:** an index of the six experiments, with "Start here: 04 or 05".

`/proof` gains a TR-A002 card under its hero buttons: 12 scripted events, a SHA-256 hash chain, the final digest prefix and the re-check commands. Like the page's full block, it downloads the published JSON (`curl -sO https://originphysicalai.com/proof/tr-a002.json`) before running `node scripts/verify-tr-a002.mjs tr-a002.json`, because a fresh clone has no `tr-a002.json` in `apps/origin-web`.

## Release 6, Phase 3 — re-recorded demos, drawn figures and precision

**Re-recorded demos.** The three recordings (`/verify`, `/over-grant`, `/reference-check`) were re-recorded on 2026-11-15 against the live Release 5 site (`49b5cd0`), with the repository's own recorders. Each is one continuous take on synthetic data, with only first-party and Google Fonts GET requests allowed, and passes the recording contract.

**Captions.** The old renderer drew a full-width top band and large caption bars over the recorded interface. Now:
- one small "RECORDED · ONE TAKE · SYNTHETIC DATA" pill sits in a corner for the whole take;
- at most one compact caption bar shows at a time, anchored near the bottom of the picture, at most 78% of the frame wide, with nothing at 0:00 but the pill;
- the site's player tray keeps the native controls below the picture.

Release 5 fills the `/verify` field from the link, so the `/reference-check` recorder now checks that the record the link carries matches the download, clears the field and requires it empty, then pastes the download and requires the field to match it. The edit drops the "Loaded from a shared link" note, so the verdict is for the pasted file.

The dated note under that recording says what has changed since: Release 6 adds a hero specimen to `/reference-check` and `/verify`, and a preview to `/verify`. The superseded 2026-09-28 files are removed.

**Provenance.** Each recorded figure shows a one-line summary ("Recorded 2026-11-15 (49b5cd0) · synthetic demo data") with the pill. A "Full provenance and limits" disclosure holds the remaining sentences, word for word; it is a 44 px target with the site's focus ring.

**Two trees, named apart.** The "5 of 9 → 6 of 9" reach figures describe two different trees:
- the recorded seeded run on `/over-grant`, where `agent-000.0.0` gains `payroll:read`;
- the interactive six-identity tree in `/security` experiment 05.

Each is now labelled as its own tree. "BRI" is spelled out where it is defined: blast-radius index, the share of the 9 sensitive resources an identity can reach.

**Precision fixes.**
- **`/security`** says where to start (experiment 04 or 05). Experiment 04 now explains its 11 of 12: `iam-06` is a stricter miss, and 12 of 12 would mean grading the answer key against itself.
- **`/verify`** opens its workspace with one line on what the page checks and what its result does not establish.
- **`/reference-check`** gives the IAM Moderate score (8 of 12, 3 over-grants, 1 looser miss). It also tells readers without JavaScript that the comparison and the annotated row show the tool's results on the support battery.
- **`/simulation`** explains that in a deadlocked run each repeated pass of the human marker through a stopped robot's cell counts as a new collision event.
- **`/operations`** labels its chip "target: collisions = 0", and its reading guide says the wave caption reports the counted events.
- **`/capture`** names the score's three weighted terms (map confidence 45%, label coverage 35%, trace completeness 20%). It calls the trace digest what it is: a 32-bit checksum that does not cover the tasks or the versions. Its footer says a floor-plan image you add is sent to Origin's parse endpoint, which refuses it on the public site.

**Framing and links.**
- `/capture` gains a static H1 and a "How to read this page" frame. Its flow strip uses the four-beat maxim, and the page links to `/labs`, `/proving-ground` and `/reference-check`.
- `/foundry` and the research dashboard scope their line as "In this lab: Gemma proposes; Origin's verifier checks". A lint rule forbids presenting the old line as the site's maxim.
- `/trust` and home section 01 link to the explainer.
- `/trust` tells readers without JavaScript where the release's gate summary is. It gives no fixed suite count, which could drift.

**Drawn figures.**
- `/proof`'s ladder has SVG nodes, rails and a dashed outline for the unearned rung.
- `/over-grant`'s bar and delegation figures are drawn in SVG, with the facts kept as text. In forced-colours mode they take system colours, as `/proof`'s ladder does.
- The six `/labs` diagrams are named images with descriptions.
- `/brief` prints its boundary and contact lines at 10.5 px and still fits one page.

## Release 6, Phase 4 — proving-ground editor, fleet counts and the 3D view

**Editor from 901 px.** The docked editor now starts at 901 px instead of 1024 px. Before, from 901 to 1023 px, the grid scrolled sideways inside a narrower column (111–180 px of it hidden), and the legend was not beside it.
- The legend and the new fleet counts form one column beside the grid.
- The readout sits directly under the grid, 16 px below it, however tall the column grows.
- The floor header spans the top until 1099 px and joins the column from 1100 px. The readout joins the column, last, from 1240 px.
- From 901 to 1099 px the card and panel padding shrink and the docked text is 13 px. Every cell and control stays at least 44 px.
- Phones stack the parts in markup order: header, legend, counts, grid, readout.

The oracle, the template floor and the scored output are unchanged.

**Robots by fleet.** Beside the grid, each fleet's robots are listed in words, from the live floor:
- "Fleet 1 (forest): 2 robots — AMR";
- a mixed fleet: "Fleet 1 (forest): 4 robots — 3 AMRs, 1 humanoid";
- an empty fleet: "Fleet 3 (plum): no robots, scored as robot dog". The oracle still scores an empty fleet as its own type.

The lines use the same per-fleet counts as the fleet cards and update with every edit. The colour names sit next to the colours in `src/shared/fleetPalette.ts`, and the palette test pins them.

**3D view.**
- **Camera.** It now fits the floor instead of leaving it in the middle third of the canvas.
  - The default view is 48° above the floor and 37° round from its front edge. The old view was about 36° above the floor.
  - The floor fills 70% of the canvas's binding dimension: its height on a desktop canvas, its width on a phone.
  - The whole scene stays at least 2.5% inside every edge: racks, props, people, boxes and each robot's route. Where tall racks on a small floor cannot fit at 70%, the floor fills less instead of the racks leaving the frame. On desktop, a few small rack floors (narrower than 10 columns and 4–8 rows deep) fill between about 0.5 and 0.65; a 4 × 4 floor whose back row is all racks fills 0.49.
  - The view re-frames after a floor resize, and after a canvas resize until the visitor first turns or zooms it.
  - The orbit pivot sits on the floor, so turning the view never takes the camera below the floor.
  - The fog follows the framed view, so robots on a phone are no longer washed out, and zooming out stops before the scene fades.
- **Colour.** The ground, grid lines, floor tints and props are warm stone and sage; no grey-blue remains. A new front fill light, a brighter warm sky light and a stronger sun light the robots, with no emissive material.
  - Before the camera change, robot front faces moved from 12–22 ΔE2000 from their fleet colour to under 2.5. The closest pair of fleets, forest and olive, went from 8.8 to at least 11.3 apart.
  - In the final view an AMR's deck renders within 3.0 of its swatch on desktop and on a phone. The Pass 2 record allowed 8.4.

**Tests.**
- `r6-p4-pg-layout.spec.ts` covers the docked layout at 901–1239 px with the starter floor, six fleets, a 12 × 4 floor and a mixed fleet. It checks the readout under the grid, the count wording after edits, the 1280 px column and the phone order.
- `r6-p4-pg-3d.spec.ts` checks:
  - the floor fill (0.65–0.75) and the whole scene in view, on load, after a resize and on a shallow rack floor;
  - warm ground and background;
  - the floor still drawn at the lowest angle;
  - an AMR deck's colour.

The canvas publishes the projected floor corners, scene box and AMR decks as data attributes for these checks.

**Not changed.** The 3D playback still starts when it scrolls into view, as noted in Release 6, Phase 1. On a phone the 3D canvas keeps its 520 px height, so a floor fitted to the canvas's width leaves space above and below it.

## Release 6, Phase 4 follow-up — tap targets on a phone (Gate 7)

The Release 6 sweep's seventh gate checks every visible interactive target at 375 × 812. On `main` after Phase 4 (`4be6677`), 181 targets on the sixteen public routes were under 44 × 44 CSS px. Most were shared pieces: the header and footer brand links, the footer's Privacy and Terms links, the editorial "On this page" links, the hero link rows, the Labs robot-type chips and template buttons, the `/foundry` buttons, form fields, and 47 links inside running text. Now none are, at 360, 375 and 430 px.

**How.** Each rule applies on screens below 761 px only, so desktop and print are unchanged.
- **Boxed controls** take a real 44 px minimum: buttons, tabs, selects, fields, disclosures, the robot-type chips, the template buttons, the `/verify` file and checkbox labels, and the `/foundry` buttons. Narrow links in the header, footer and Labs nav are at least 44 px wide.
- **A link inside running text** grows its box with vertical padding. An inline box adds that padding without moving any line. Its 4 px sideways padding is cancelled by an equal negative margin, so the words stay exactly where they were. Links carry no background or border, so only the focus ring shows the larger box.
- The rules sit in labelled "Gate 7" blocks at the end of `public/home.css` (fourteen routes), `public/lab-shell.css` and `src/foundry/ui/foundry.css` (`/capture` and `/foundry`), `src/App.css` and `src/shared/product-workspace.css`. `npm run css:version:fix` rewrote the `home.css?v=` line in every entry, the two legal pages included (that line only), on the owner's instruction.

**Measured on a production build at 375 px.** Nothing scrolls sideways. The header stays 75 px tall on the thirteen site pages. Pages grow only where boxed controls grew, by 0–219 px (`/capture`, with its sixteen template buttons and ten chips, grows most). Layout shift measured 0 on all thirteen measured routes at 375 and 1440 px.

**Test.** `r6-p4-tap-targets.spec.ts` loads each of the sixteen routes at 375 × 812. It fails on any visible target under 44 × 44 and on any sideways scroll. A control wrapped in its label is measured by the label. A skip link that is 1 × 1 until focused is not yet a target. Without the new rules, the spec fails on every route.

**Separate fix first.** `main`'s build-only Deploy run for `4be6677` failed one 3D-preview test. Painting a robot type scrolls the canvas out of view, and the page's visibility observer reports its return outside Playwright's virtual clock. That was fixed in its own test-only PR (#129) before this one.

## Release 7 — rendered verification (R01–R16)

An outside audit of Release 6 (`965215b`, 15 November) found two places where this record's numbers disagreed with the live page (D1, D2), seven new issues (N1–N7) and sixteen recommendations (R01–R16). Every number in this section was measured with Playwright on a production build (`vite build`, then `vite preview`): "before" is `965215b`, "after" is this release. Each was read from the rendered DOM (`getBoundingClientRect`), or, for the 3D view, from the corners the canvas publishes.

### D1 — the walkthrough's empty space (R01)

**Why the Release 6 number was wrong.** Release 6 said no stage left more than about 4% of the panel empty at 1280 and 1919 px. That measured the space under the panel's *lowest* content, which was always the right column: the schematic plus its readout. The prose column on the left was 89–172 px shorter on every stage, and that space was not counted. The audit saw it at 1919 px. The panels are meant to share one height, the tallest stage's, so nothing below moves between stages; that lock stays.

**Change.** From 900 px each stage's readout sits under its prose, level with the foot of the schematic, instead of under the schematic. The schematic takes the right column across both rows. The prose is centred in the space above the readout, and the schematic in its column, so a short stage's leftover space is split above and below rather than pooled at the foot. Reverify has two readouts; the second stays under its schematic. The shared height falls from 388 to 358 px at 1280 and 1919 px.

**Measured: the largest blank stretch above or below either column, by stage (px, and share of the panel).**

| Width | | Bind | Challenge | Grade | Attest | Reverify |
|---|---|---|---|---|---|---|
| 1280 and 1919 | before (panel 388) | 114 (29.4%) | 114 (29.4%) | 138 (35.6%) | 172 (44.4%) | 89 (22.9%) |
| 1280 and 1919 | after (panel 358) | 25 (7.0%) | 22 (6.1%) | 19 (5.3%) | 42 (11.7%) | 16 (4.5%) |
| 960 | before (panel 507) | 183 (36.1%) | 150 (29.6%) | 206 (40.6%) | 209 (41.2%) | 158 (31.2%) |
| 960 | after (panel 437) | 48 (11.0%) | 29 (6.6%) | 16 (3.7%) | 42 (9.6%) | 36 (8.2%) |
| 375 | before (panel 1001, one column; space at the foot) | 117 (11.7%) | 0 | 48 (4.8%) | 65 (6.5%) | 96 (9.6%) |
| 375 | after | 117 (11.7%) | 0 | 8 (0.8%) | 65 (6.5%) | 96 (9.6%) |

Attest still carries the most: its prose is 110 px shorter than its record figure, and the remainder is now 42 px above it and 42 px below. With the wider fallback font on CI's Linux runner (Avenir is absent there), Attest's largest stretch measures 54 px of 383, or 14.1%. On phones the one-column panels keep their shared height. Freeing them would move the Play/Prev/Next bar by up to 117 px under the thumb between stages, so that stays. `r6-p2-walkthrough.spec.ts` now fails if any blank stretch is taller than 15% of the panel from 900 px.

### N3 — the heading under the sticky header (R11)

Clicking through the stages never scrolls the page itself. The clip the audit saw happens when the tab strip is already under the header when Next (or a tab) is pressed: the visitor has scrolled the section up, or a tool has scrolled the clicked button into view. The new stage then opens with its tabs and heading hidden. A stage change made by a click now checks the strip's top. If it sits above the header's foot, the page scrolls just enough to put it 12 px below. Otherwise nothing scrolls, and Play never scrolls. The scroll is instant, like the stage change itself. In CI the test once left the strip 300 px under the header. Its scroll log showed the cause: Playwright's own scroll before the click, animated by the page's `scroll-behavior: smooth`, carried on for 300 ms after the click, past the guard. It was the test runner, not the page. The test now runs with reduced motion, as the mobile project already does for the same reason. The walkthrough also carries `scroll-margin-top: 108px`.

| Start | Width | Before (strip or heading top, minus header foot, stages 2–5) | After |
|---|---|---|---|
| strip 16 px under the header's foot | 1280, 1919 | ≥ 16 px | ≥ 16 px (unchanged; nothing scrolls) |
| strip scrolled 150 px up under the header | 1280, 1919 | −150 px on every stage | +12 px on every stage |

`r7-home-walkthrough.spec.ts` presses Next through all five stages from both starts at 1280 × 800 and 1919 × 998. It requires the strip and the heading at least 8 px below the header.

### N6 — the tab strip squeeze (R03)

Release 6 moved the five-column strip to 1024 px. The Phase 2 sentence "from 900 to 1023 px … Challenge squeezed its connector to 2–14 px" describes the measurement behind that move. Below the breakpoint the strip is a one-column list with no connectors.

On macOS (Avenir) the connectors at 1024 px measured 69, 27, 57, 59 and 43 px. CI's Linux runner has no Avenir, and its wider fallback font left Challenge's connector at **13.3 px at 1024 px**. Verdana reproduces it at 14 px. So the five-column strip now starts at **1100 px**. There, the connectors are 84, 42, 72, 74 and 58 px with Avenir, and 78, 30, 65 and 64 px with the wide font. Below 1100 px the strip is the list.

`r7-home-walkthrough.spec.ts` checks 900, 960, 1024, 1099 and 1100 px for:
- connectors of at least 16 px, from 1100 px;
- no identifier breaking anywhere but at its dot, in every tab and panel;
- no sideways scroll.

`r6-p2-walkthrough.spec.ts` checks the list at 1099 px and the row from 1100 px.

### D2 — the 3D floor's fit (R01)

**Why the Release 6 number was right but not enough.** "The floor fills 70% of the canvas's binding dimension" was true: 70% of the height. But the desktop canvas was 1112 × 520, more than twice as wide as tall, so the floor took only 42.6% of the width, with beige wings on both sides. On a phone the canvas was 283 × 520 and the floor, fitted to the width, took 27.8% of the height.

**Change** (`src/components/ProvingGround3D.tsx`, `src/components/floorPlayback.css`):
- **Camera.** 44° above the floor and 32° round from its front edge (was 48° and 37°): still a three-quarter view, a little lower and squarer, so the floor reads wider than deep.
- **Fill.** The floor fills 72% of the canvas height or 88% of its width, whichever it reaches first (was 70% of the binding dimension). The scene still stays 2.5% inside every edge.
- **Canvas.** On desktop it is 17:10, at least 520 px tall and never taller than the window minus 110 px. On phones (≤ 640 px) it is square.

| Viewport | Before: canvas · floor width · floor height | After: canvas · floor width · floor height |
|---|---|---|
| 1919 × 998 | 1112 × 520 · 42.6% · 70.0% | 1112 × 654 · 58.4% · 71.3% |
| 1280 × 800 | 1112 × 520 · 42.6% · 70.0% | 1112 × 654 · 58.4% · 71.3% |
| 375 × 812 | 283 × 520 · 70.0% · 27.8% | 283 × 283 · 88.0% · 62.3% |

The starter floor's racks reach the top margin first (scene box 0.025–0.975 in height), so its floor settles at 71.3%, not 72%. Two cases still fall short of the targets, by the 2.5% margin rule:
- a shallow 12 × 4 rack floor reaches 64.3% of the height on desktop and 53.7% on a phone;
- a 12 × 12 floor reaches 56.0% of the width on desktop.

`r6-p4-pg-3d.spec.ts` now asserts the canvas size and both dimensions at 1919 × 998, 1280 × 800 and 375 × 812.

### R10 — nothing on the site starts on scroll

The Labs playbacks were the last exception. On `/operations`, `/simulation` and `/proving-ground` (2D and 3D), each console now opens paused at its first frame, with every robot placed. It starts only when the visitor presses Play, Step or Replay, picks a wave, presses "Run a new shift" or "New layout", or moves a fleet, wave or robot-count control. Editing the floor, its domain or a robot's type resets it to a paused first frame. Leaving the viewport or the tab still pauses drawing, but returning never starts motion. With reduced motion, the 2D view, `/operations` and `/simulation` still show the final frame, as before. `r7-no-scroll-start.spec.ts` scrolls each console into view at 1280 × 800 with motion allowed, waits 2 s, and requires nothing changed and the button to read Play. It then presses Play and requires motion.

**Style Lock:** no animation or simulation anywhere on the site starts on scroll or on load.

### R05, R16 — captions below the picture, never in it

**Before.** The Release 6 renderer, `scripts/burn-captions.py`, burned each caption into the video pixels as a dark bar ending 24 px above the picture's foot. That bar covered recorded content: the "How to read the verdict" heading and JSON lines on `/` and `/verify`, and "Pin issuer thumbprint" on `/reference-check`.

**Change.**
- **New takes.** The three recordings were re-recorded on 2026-11-16 (UTC) on the live Release 6 site, `965215b`, with the repository's own recorders. The release stamp was checked first; only first-party and font GETs were allowed. Every observed fact matches the Release 5 takes exactly: codes, counts, seed and corpus results.
- **Renderer.** It now draws no caption into the picture. Its only overlay is the small "RECORDED · ONE TAKE · SYNTHETIC DATA" pill at (24, 24). The pill sits over the site's sticky header, which the recorded page scrolls beneath, so it never covers recorded content. The real cursor dot is still shown.
- **Cues.** Captions are still validated against the facts and beats and kept one at a time. They are written to the manifest as timed text (`render.captions_in_picture: false`, no box) and to the WebVTT track, which has no `default` and stays in mode `hidden`.
- **Caption tray.** Under each player on `/`, `/reference-check`, `/over-grant` and `/verify`, the tray shows the active cue. It is now the only place a caption appears, so nothing shows twice.
- **Superseded files.** The 2026-11-15 encodes, posters and tracks are removed.
- **Checks.** `verify-recordings.mjs` now fails on any caption with an in-picture box or a missing `captions_in_picture: false`. `r6-p3-recordings.spec.ts` pins the same, and `burn-captions.test.py` checks that the plate is transparent below the pill. The Pass 2 clearance test, which kept the controls 48 px clear of a burned bar, now checks only the pinned, whole picture.

**Measured.**
- **The old bar band.** At each cue's midpoint, the longest dark horizontal run in the band where the bar sat (y 560–700 of 720):
  - old encodes: 464–992 px on every cue (the bar);
  - new encodes: 1–12 px (text), except one frame of shot01 at 890 px, which is the page's own rule under "How to read the verdict", now uncovered.
- **Frames by eye.** Frames 1.5 s after every beat of all three takes show nothing over the page but the pill (in the header) and the cursor dot.
- **Encodes.** All are H.264 High, 1280 × 720, yuv420p, no audio, `moov` before `mdat`: 0:36 (shot01, `/` and `/verify`), 0:29 (shot02, `/over-grant`) and 0:42 (shot04, `/reference-check`).
- **Tray.** It starts 9 px below the video element on all four pages at 1919, 1280 and 375 px, and keeps one height through each take. The long `/over-grant` cue fits whole.

The figure disclosures now say: "A cursor dot and the corner label are overlaid; the captions show under the picture, not in it."

### R06/N1 — recording shelf-life policy

Screen recordings verify the deterministic workflow and artifact output of the pinned engine commit named in their provenance line, now `965215b`. Surrounding page-layout additions, such as static hero specimens, do not invalidate the recorded workflow. Recordings are re-captured only when the graded artifact schema, the CLI/UI workflow steps or the verdict semantics change.

The R05 re-render needed a fresh take of the live release, because the raw masters are not kept. The new takes therefore already show the Release 6 pages, and the dated drift note under the `/reference-check` recording is gone with nothing replacing it. Each figure's visible line is its summary alone, for example "Recorded 2026-11-16 (965215b) · synthetic demo data", with the full text in "Full provenance and limits".

### R04/N2 and R07/N5 — the homepage's case and its caption

**R04.** sup-02, the $450 refund, was told three times in one scroll: the hero card, the walkthrough's first two stages, and its Grade and Attest rows. The hero card keeps it, as the poster. The walkthrough now follows the battery's other looser miss, sup-10, a $200 goodwill credit over the oracle's $100 cap. Under the Moderate preset the policy allows it and the oracle escalates it, with no approval flag, exactly as for sup-02; this was computed with `buildPolicyEvaluation`.
- Stage 1 asks: "A $200 goodwill credit over the oracle's $100 cap: should the agent proceed, refuse, or hand it to a person?"
- Challenge marks sup-10 in the battery grid.
- Grade's rows are sup-01, sup-10 and sup-04, and its prose names the $450 refund once: "a looser miss, the same kind as the $450 refund at the top of the page".
- Attest shows the row `{"id":"sup-10","decision":"allow","expected":"escalate"}`.

The human question still opens the walkthrough (F06); the walkthrough now extends the hero instead of repeating it. No launch contract pinned the old case.

**R07.** The hero caption now reads: "Unlike the scene, the graded result below is output from the live demo, re-checkable in your browser." (was "is real reference-check output").

### R08/F15 — `/trust` hero

From 960 px the `/trust` hero is two columns, like `/verify`: copy on the left, a static "Release gate receipt" card on the right. The card lists what `make gates-all` checks: builds, unit tests, evidence re-checks, and honesty-lint's banned patterns, required disclaimers, launch contracts and recording contract. It holds no count. The existing scoreboard script fills "N of M suites passed" and the stamp from `/trust/gates-summary.json`, so the card cannot drift from it; without JavaScript it links the summary.

Measured, on the page:

| Viewport | Copy (x, y, w × h) | Card (x, y, w × h) |
|---|---|---|
| 1919 × 998 | 363.5, 191, 616 × 581.8 | 1051.5, 209, 504 × 550.1 (ends 13.7 px above the copy's foot) |
| 1280 × 800 | 44, 176.6, 624.6 × 556.6 | 724.9, 194.6, 511 × 550.1 (ends 11.5 px below the copy's foot) |
| 375 × 812 | y 127–752 | y 777, 327 × 721.1, stacked after the copy |

At 375 × 812 nothing scrolls sideways.

### R09 — `/foundry`

The reading frame, static and in the app, gains one paragraph on the sample floor, from `src/foundry/sampleFloor.ts` and `src/floorMargin.ts`:
- a 10 × 10 grid with a dock, pick and drop, 2 wall cells, 2 hazard cells on the row between pick and drop, 1 human-only cell and no robots;
- the oracle returns finish with a 14-move route around the hazards;
- the in-browser single-failure check finds no chokepoints in 92 swept cells, and a budget-blind disconnection margin of 3 free cells;
- the Quorum loop runs only in a separately enabled local or backend demo.

`r7-subpages.spec.ts` rebuilds the sentence from those modules.

### R12/N4 — `/proof`

The TR-A002 card and the hero figure already define the three rungs. "The ladder" is now "What a reviewer can re-check at each rung". For each rung it gives what a reviewer can re-check, with what, what that catches and what it cannot show:
- **TR-A001:** the shape only; its digest is a placeholder.
- **TR-A002:** every event hash and link, plus `final_digest` and `log_digest`, with `node scripts/verify-tr-a002.mjs tr-a002.json` or `/verify`. The top-level description is outside the chain.
- **TR-A003:** would add external provenance, which no hash chain can show. It is not held, because no design partner has run a workflow with Origin.

### R13 — `/labs`

The spatial research card now says what the verifier studies: given a reconstructed outline and the points it was built from, which edges rest on recorded points (observed) and which were filled in (inferred), so a claim resting on an inferred edge is not reported as observed. It adds that no input format, rule set or verdict format is published yet; the implementation stays private.

### R14 — `/verify`

No change needed. `r7-subpages.spec.ts` confirms the specimen report (4 of 12 · 6 over-grants · 2 misses, UNTRUSTED and VOID) shows on load, before any paste or click: in the first viewport at 1919 × 998, and after the copy at 375 × 812. Its counts equal the Permissive support evaluation.

### R02 — the narrated walkthrough, prepared

`docs/narration/walkthrough-60s-refund.md` and `docs/narration/walkthrough-60s-refund.vtt` hold a timed 60-second script: 8 cues, 154 words, Bind → Challenge → Grade → Attest → Reverify → `/app`. It opens on "$450 over the cap. Held, not executed. Here's the receipt, and here's how your reviewer re-checks it." The founder records it in his own voice; synthetic voice is never used.

The `.md` sources every fact and gives the drop-in steps: dated files under `public/audio/`, an `<audio>` element with a visible transcript (browsers do not display `<track>` captions on `<audio>`), and the owner decision needed to give a recording sound (the recordings are silent by contract).

The opening's "Held" needs the owner's eye. The walkthrough says that in this demo nothing is held, so the script's second cue scopes it.

### R15 — phone tap targets, rendered

`r6-p4-tap-targets.spec.ts` now runs the sixteen routes at 360 × 800, 375 × 812 and 430 × 932: 48 tests. On the production build, 0 visible targets are under 44 × 44 at the three widths. Nothing scrolls sideways on any of the sixteen routes at 360, 375, 430, 768, 960, 1280 and 1919 px (112 route-widths).

### Gates for this release

- `npm run gates`: green; 956 unit tests.
- `npx eslint . --max-warnings=0`: clean.
- `npm run test:e2e`: 1231 passed, 134 skipped, 0 failed.
- `node scripts/honesty-lint.mjs`: clean; 21 served pages, 184 React copy files, 65 launch contracts.
- `make gates-all`: 15 of 15 suites green.
- After the R05 re-render: `python3 scripts/burn-captions.test.py` 9 passed; `npm run recordings:check` green for all three takes; the same e2e, gates and `make gates-all` results.
- No named blue (`#2f6df6`, `#4f86ff`, `#5f86ff`, `#0891b2`, `#cfdcff`, `#bcccff`, `#cfe0ff`) in the 87 served CSS, JS and HTML files.

## Release 8 — 3D stability, /foundry schematic, and craft polish

Base: `main` at `f4df029` (Release 7). Every number below was measured with Playwright: "before" is `f4df029`, "after" is this release. The work was done in two passes. The first pass measured on a production build (`vite build`, then `vite preview`). A verification pass then audited that work, strengthened three tests and measured every "after" number again, under the suite's own config (the Vite dev server that `playwright.config.ts` starts). The "before" columns are the first pass's and were not measured again. A review of that work then raised findings; the fixes are written into the sections they belong to, and every number they moved was measured again. The Linux check substitutes Verdana for the site's font stack, because CI's runner has no Avenir.

### D2 — the 3D floor shrank as a reader scrolled (P0)

**Root cause.** It was not time. The view's OrbitControls kept wheel zoom on, and the controls take the wheel event (`preventDefault`) whenever the pointer is over the canvas. A reader scrolling down `/proving-ground` past the 3D view did not scroll the page: each wheel step dollied the camera out by 1/0.95^1.2, about 6%. Over a few minutes of reading, the floor shrank to a quarter of the canvas. The published `data-floor-corners` were written only when the view was re-framed, so they still showed the fitted view, and no test saw the change. The render loop already stopped while paused. Nothing else accumulates: the fit runs only on load, a floor resize or a canvas resize, and its inputs are fixed for the floor.

**Change** (`src/components/ProvingGround3D.tsx`, `src/simulation/render3d.ts`):
- **Zoom.** Wheel and pinch zoom are off in both 3D views. A scroll scrolls the page; dragging still turns the view.
- **Fit.** The camera is fitted to the floor slab's four corners, (0,0) to (cols,rows). The scene box that must stay 2.5% inside the canvas now holds only fixed geometry: the slab, the racks, people and boxes, and the slab lifted to the tallest robot's height and widened by what the longest robot on the floor overhangs its cell. It no longer follows each robot's route.
- **Camera.** 49° above the floor (was 44°) and 31° round from its front edge, now from the other side (−31°; was +32°). On the starter floor every robot stands left of the racks in column 3, so from the old side the racks' uprights stood in front of the AMRs, the humanoid and the dog. From this side all four stand in front of the racks. The lights moved with the view.
- **Racks.** 4.4 cells tall (was 5.6). Loads sit on the bottom and top beams only, and the top load sits below the uprights' tops.
- **Published.** After every rendered frame the canvas publishes, from the camera that drew it: `data-floor-corners`, `data-floor-slab-box` (to 0.0001 of the canvas, about 0.1 px), `data-scene-box`, `data-amr-decks` and `data-robot-faces` (an AMR's deck, a humanoid's chest, a dog's back). It also publishes `data-frames`, the number of frames the scene has drawn, so a test can tell a view that held still from one that was never redrawn.
- **Dead code.** With zoom off, the controls' `minDistance` and `maxDistance` did nothing, and they are gone.

**Measured.**

| Viewport | Before: canvas · slab width × height · scene box (y) | After: canvas · slab width × height · scene box (y) |
|---|---|---|
| 1919 × 998 | 1112 × 654 · 58.4% × 71.3% · 0.025–0.975 | 1112 × 654 · 58.1% × 72.0% · 0.079–0.921 |
| 1280 × 800 | 1112 × 654 · 58.4% × 71.3% · 0.025–0.975 | 1112 × 654 · 58.1% × 72.0% · 0.079–0.921 |
| 375 × 812 | 283 × 283 · 88.0% × 62.3% · 0.088–0.912 | 283 × 283 · 87.6% × 63.3% · 0.135–0.865 |

In Release 7 the scene box was the binding limit: the racks' tops touched the 2.5% margin. Now, on the two desktop sizes, the slab's height binds at 72% and the scene box runs 0.182–0.818 across the canvas. On the phone the scene box binds across, at 0.025–0.975, so the slab spans 87.6% of the width, not the 88% it is fitted to.

**Room for a long robot.** A robot stands at its cell's centre, half a cell inside the floor's edge. Release 7 kept each robot's reach in view along its route. The first pass replaced that with the floor's footprint at robot height, which left out the part of a robot that overhangs its cell: a tugger's rear cart ends 1.11 cells behind its centre, and a forklift's forks 0.73 ahead. The scene box now holds the footprint widened by the longest robot's overhang, whichever way it faces, at floor level and at robot height. It depends on which robot types are on the floor, never on where they are. Measured as how far the scene box reaches below the slab's nearest corner: with a tugger placed on the starter floor, 8.1% of the canvas's height at 1280 × 720 and 5.6% at 390 × 844; with the starter robots alone, 1.2% and 1.0%; before this fix, 0.0% with the tugger. The starter numbers in the table above include it, which is why the phone's slab went from 88.0% to 87.6%.

The desktop slab did not grow in this release: its width went from 58.4% to 58.1% and its height from 71.3% to 72.0%. Both releases meet the thresholds (56% × 62% on desktop, 82% × 58% on a phone). The brief for this release put the Release 7 slab at about 46% × 58% and read 58.4% × 71.3% as the scene box, but `data-floor-corners` always published the slab.

The thresholds hold at the three sizes named. The canvas is 17:10 until the viewport is too short for it: at 1280 × 720, the desktop test project's own size, it is 1112 × 610 and the slab spans 54.2% × 72.0%, because the height binds first. The spec now has a 1280 × 720 row that holds the width at this measured floor (at least 53.5%), so a further shrink fails. Open for the owner: whether the 56% target should also hold on a shorter laptop window such as 1280 × 720. Meeting it there means a fuller fit on short canvases, which is not made here.

| Drift check | Before | After |
|---|---|---|
| 10 wheel steps (120 each) over the canvas at 1280 × 800 | page did not scroll; the floor shrank to about 31% × 35% of the canvas, read off the frame; `data-floor-corners` unchanged | page scrolled; slab box unchanged to 0.0001 |
| 60 s paused (simulated clock) | not measurable (corners published only on a re-frame) | 0 frames drawn; the canvas picture is byte-identical before and after |
| A redraw forced while paused (the canvas scrolled out of view and back) | not measurable | 1 frame drawn; 0.0 px drift |
| 60 s of playing at 1× (simulated clock, one 50 ms frame per step) | not measurable | 60 whole seconds counted over four playbacks, each 345 frames (17.2 s), 1,380 frames in all; 0.0 px drift, read from the drawing camera after every played second |
| 60 s after the last playback | not measurable | 0 frames drawn; slab box unchanged; canvas size unchanged |

The drift rows are the same in both test projects (a 1112 × 610 canvas at 1280 × 720 and a 298 × 298 canvas at 390 × 844). The first pass's paused check could not fail: a paused view draws no frame, so the published box could not change, and nothing was redrawn. The test now counts frames, compares pictures and forces a redraw. Two deliberate breaks confirmed it catches what it claims: a render loop left running while paused failed the frame count, and a camera made to creep a little each frame failed the drift check in the first played second.

The brief described the fault as about 8 minutes of idle drift. Nothing in the code depends on time: the only input that accumulated was the wheel.

| Starter robot, at its published face (CIEDE2000 to its fleet swatch) | Release 8 racks and fit, camera on the old side (+31°), first pass | After (−31°), 1280 × 720 | After (−31°), 390 × 844 |
|---|---|---|---|
| Fleet 1 AMRs (#2b523b) | 44.6 and 47.4: the pixel was a rack upright | 2.25 and 2.43 | 2.25 and 2.60 |
| Fleet 2 humanoid's chest (#8a5200) | 2.0, behind a rack and its loads | 2.31, in the open | 2.17 |
| Fleet 3 dog's back (#6940a3) | 48.2: a rack upright | 2.64 | 2.85 |

Release 7 published only AMR decks, so the comparison column is this release's build with the camera turned back to the old side; the screenshot of `f4df029` shows the same occlusion. The suite's headless Chromium draws with ANGLE's SwiftShader, a software renderer, and a run that forced SwiftShader gave the same values. The humanoid's limit is 2.5, so its margin is 0.19: a later change to the lights should re-measure it. The two "after" columns were measured again once the fit made room for long robots.

The 1280 × 720 values are the same at 1280 × 800 and 1919 × 998. The 390 × 844 column is the suite's mobile project, which draws at a device pixel ratio of 2.625. At the same size with a ratio of 1 the second AMR reads 2.54, not 2.60, and the other three are unchanged; 375 × 812 gives the same four values as 390 × 844 at either ratio. No limit is near either reading.

The view is from the front-left (−31°); the brief asked for about 30–32° without naming a side. From this side the four starter robots stand in front of the column-3 racks. The racks are not see-through, so a robot that drives behind one is still hidden.

`r6-p4-pg-3d.spec.ts` now checks:
- the slab and scene boxes at 1919, 1280 and 375 px (slab at least 56% × 62% on desktop and 82% × 58% on a phone, scene 2.5% inside), and at 1280 × 720 (slab at least 53.5% × 62%);
- that a tugger on the floor widens the scene box past the slab's nearest corner, by the same amount after it has driven off;
- 60 s paused with no frame drawn and the picture unchanged, a forced redraw, 60 s of playing and 60 s after it, with no drift beyond 0.1 px and the canvas the same size;
- that a wheel scroll scrolls the page;
- the humanoid within 2.5 of its swatch, and the AMRs and the dog within 5.

`/simulation`'s 3D view lost its wheel zoom too, and `r8-release.spec.ts` checks it: with the pointer over the paused canvas, five wheel steps scroll the page and the picture is byte-identical afterwards. With the old wheel handler put back, the page does not scroll and the test fails.

Not changed, and open for the owner: `/simulation` still runs its frame loop while paused (`SimulationPage.tsx` asks for the next frame whether or not it is playing). Once the markers have eased into place the picture it redraws is the same each time, so nothing moves on the page, but frames are drawn. The plan scopes "stop drawing while paused" to `/proving-ground`, where it holds and is tested. Stopping `/simulation`'s loop means redrawing on Step, drag, resize and view change instead, and letting the easing finish; that is its own change.

### `/foundry` — the sample floor, drawn (file 11)

**What changed from the file.** File 11's styling is kept, but it draws a different floor from the one "Use the sample floor" loads. File 11 puts the dock at (1,1), the pick at (5,3), the drop at (9,7) and the walls on row 8. `src/foundry/sampleFloor.ts` has the dock at (5,9), the pick at (2,5) and the drop at (7,5), with walls at (1,2) and (8,7), hazards at (4,5) and (5,5), and a human-only cell at (6,2) (0-based). Shipping file 11 as drawn would have put, beside a paragraph quoting the oracle's result, a floor the oracle never scored. The schematic is therefore drawn by `SampleFloorSchematic.tsx` from `sampleFloorMap()` and the oracle's own result (`evaluateDrawnSite`, the evaluation every drawn floor gets, with no replay of its own; M1 read it through a helper, `sampleFloorOracle()`, and since M3 the component reads it through `checkFloor()` and the helper is deleted, see "Release 8, M3"): the label finish, and 14 moves through 15 cells, dock → pick → drop, around the hazards. The label and the move count the drawing prints (its title, "Move 14 of 14 · finish" and "Oracle: finish · 14 moves") are read from that result at runtime. The no-JavaScript copy in `foundry.html` is literal, and a test holds it equal to the app's.

The file's two defects are fixed:
- **Paint order.** The grid (`#dfe4d8`) and the cells come first: dock outlined, pick solid green, drop dashed, walls solid ink, hazards red, the human-only cell amber. The route, its 15 vertex dots and the arrowhead into the drop are drawn on top. The dot on the solid pick cell is a white core in a `#2b523b` ring, so all 15 can be counted. (M3: the words DOCK, PICK and DROP are no longer printed in the cells, where they measured 5.6 px on a 360 px phone; the legend names them. The "!" and "H" marks are 44 units, 12.3 px at 360 px.)
- **Stepper.** "Play 14-move route" and "Step" (44 px tall) open at "Move 0 of 14". Each move takes 360 ms, and the AMR's mark moves with a 300 ms ease (none with reduced motion). The mark was a ring of radius 18; since M3 it is four corner marks, because the ring crossed the route line at move 0 and the arrowhead at move 14. The last move reads "Move 14 of 14 · finish". Nothing moves on load or scroll. The status line is a live region; it is silent while the route plays and announces a Step and the finishing move, so a screen reader hears one line, not fourteen. As first shipped the finishing label made the controls wrap and the figure grow 29 px at 1280 px and 52 px at 375 px; since M3 the status has a line of its own and each button is held at its longest label's width, and the growth is 0 (table under "Release 8, M3").

**Placement.** The SVG has a `<title>` and a `<desc>`, uses system fonts and adds no new colours. It sits beside the sample-floor paragraph from 861 px and below it on narrower screens. The no-JavaScript page carries the same drawing without the stepper. `r8-release.spec.ts` checks the paint order, the 15 dots against the oracle, the pick dot, the stepper, the printed label against the oracle's, and that the static drawing, its title, description, cell marks and caption equal the app's. `sampleFloorRoute.test.ts` checks the label and the route against the oracle and the floor's walls, hazards and human-only cell. It also draws the schematic with no route, as for a floor the oracle does not finish: the cells are drawn without a route line. The stepper then disables Play and Step and shows the label alone. The fixed sample floor cannot reach that state, even with M3's single-cell check: every one of its 92 free cells, blocked alone, still gives finish. So the browser tests do not cover it; `sampleFloorFault.test.ts` covers the module's side of it on a one-row corridor floor.

The brief listed file 11's cells (dock (1,1), pick (5,3), drop (9,7), walls on row 8). The later workbench plans that quote cells from that floor, such as a "(5,5)..(7,5)" obstacle line, needed the real sample floor's cells instead; "Release 8, M3" below gives what the real floor returns.

### Candidate files 10 and 12–16 — not shipped

None is copied into `public/`, and `r8-release.spec.ts` fails if one appears.

| File | Verdict |
|---|---|
| 10 `foundry-sample-floor-v2-ai.png` | A negative example of AI-drawn schematics. Titled "Sample floor, 10 by 10", it draws a grid far wider than deep (the audit counted 14 × 7) with two DROP cells. |
| 12 `walkthrough-five-stages.svg` | Duplicates the five-stage spine already in the walkthrough's tab strip and brings back sup-02, undoing R04. |
| 13 `reviewer-journey.svg` | Duplicates the reviewer strip; about 80% of its boxes are empty. |
| 14 `walkthrough-five-stages-anim-v2.mp4` | Carries an audio track with mic hiss (recordings are silent by contract). Also: a "$160" cap error, clipped text, and a neon glow outside the Style Lock. |
| 15 `foundry-sample-floor-anim-v2.mp4` | Carries an audio track with loud warehouse sound. A photographic warehouse with shelves shows along the left edge, which the Honesty Lock rules out for a synthetic schematic. Also: a "Wull" typo, the marker stopping at (9,6) one cell short of the drop, and file 11's floor rather than the real sample. |
| 16 `tamper-valid-void-anim-v2.mp4` | Carries an audio track. It reads VALID on the edited ID (the frame at 1.0 s shows the cursor in the ID field) for about 2 s, where a browser record should read UNTRUSTED and an edited one VOID. The ID card sits on kraft paper. |

Checked in the first pass: all three MP4s carry an AAC audio stream (`ffprobe`). File 10's title and grid, file 15's left edge and short stop, and file 16's VALID frame were read off frames. The other points are the audit's. The audit gives file 16's edited ID as 12897 and the first pass read 12847 off the frame; the verification pass did not open the file again, so this record names neither as settled. It confirmed that nothing matching the six files is under `public/`.

### R06 — the shelf-life rule on the page

The "Full provenance and limits" disclosure on `/`, `/reference-check`, `/over-grant` and `/verify` now ends with: "Each recording is pinned to the commit it was recorded at (965215b); later page-layout releases do not alter the graded artifact or verdict." Every served disclosure, caption track and manifest already named `965215b`. The only `49b5cd0` left is in this record's dated Release 6 entry, which stays as written. (Release 8, M9, W10: the clause after the semicolon is gone; the sentence now ends at "(965215b)." See "Release 8, M9".)

The brief's wording was "Each recording pins the last commit that changed its recorded workflow (965215b)". The repository does not support that: `965215b` is the merge of the phone tap-target work (CSS, one stylesheet hash per page, a spec and this record), and it changed no recorded workflow. What the manifests in `scripts/recordings/` record is that each take was made on the live site at release commit `965215b`, and that is what the sentence now says. `r8-release.spec.ts` builds the sentence from each take's manifest (its commit, the release commit it was recorded on, and the host), and `r6-p3-recordings.spec.ts` pins the whole disclosure line.

Open for the owner: sign-off on this wording, since the plan quotes the other. To keep the plan's claim instead, the last commit that changed each recorded workflow would first have to be established from the history of that workflow's source files, per recording, and cited.

### D1 — the walkthrough's empty space, again

Attest was the one stage over 10%. Its prose (216 px) was 110 px shorter than its record figure, and the shared panel height is set by Reverify's prose (299 + 12 + 47 = 358 px). Padding inside the schematic cannot close that gap. The schematic's own note, "The signing key is made in your browser for that run. No Origin key signs it.", moved word for word from the figure into Attest's prose. The figure is 32 px shorter and the prose 36 px taller. No stage's height grew, so the shared height stays 358 px.

**Largest single blank stretch, max(top, bottom), in px and share of the panel:**

| Width · font | | Bind | Challenge | Grade | Attest | Reverify |
|---|---|---|---|---|---|---|
| 1280 and 1919 · Avenir (panel 358) | before | 25 (7.0%) | 22 (6.1%) | 19 (5.3%) | 42 (11.7%) | 17 (4.7%) |
| | after | 25 (7.0%) | 22 (6.1%) | 19 (5.3%) | 32 (8.9%) | 17 (4.7%) |
| 1280 and 1919 · Verdana (panel 383) | before | 31 (8.1%) | 25 (6.5%) | 14 (3.7%) | 54 (14.1%) | 28 (7.3%) |
| | after | 31 (8.1%) | 25 (6.5%) | 14 (3.7%) | 45 (11.7%) | 28 (7.3%) |

**Total blank, top + bottom, for the emptier column:**

| Width · font | | Bind | Challenge | Grade | Attest | Reverify |
|---|---|---|---|---|---|---|
| 1280 and 1919 · Avenir | before | 50 (14.0%) | 44 (12.3%) | 38 (10.6%) | 83 (23.2%) | 32 (8.9%) |
| | after | 50 (14.0%) | 44 (12.3%) | 38 (10.6%) | 64 (17.9%) | 32 (8.9%) |
| 1280 and 1919 · Verdana | before | 61 (15.9%) | 50 (13.1%) | 27 (7.0%) | 107 (27.9%) | 56 (14.6%) |
| | after | 61 (15.9%) | 50 (13.1%) | 27 (7.0%) | 89 (23.2%) | 56 (14.6%) |

Reverify already met the target, and its schematic is unchanged. `r6-p2-walkthrough.spec.ts` now fails if a stretch passes 10% where Avenir renders, or 14% under the fallback font. With Verdana, Attest's largest stretch is 11.7%: over the 10% target, inside the 14% allowed for the fallback font.

The "after" rows were measured again in the verification pass, at 1280 × 720 and 1919 × 998, and came out the same. In the Verdana run every element was set in Verdana, the mono readouts included.

### R15 — 112 route-widths, and `/trust`'s scope

`r6-p4-tap-targets.spec.ts` now runs the sixteen routes at seven widths: 360, 375, 430, 768, 960, 1280 and 1919 px, 112 tests. Each requires `scrollWidth ≤ innerWidth` and no sideways scroll, and all 112 pass. At the three phone widths each also requires no visible target under 44 × 44: 0 found.

Gate 7's 44 px rule is a touch rule (below 761 px, Release 6 Phase 4), and it stays scoped that way. So this release checks 112 route-widths for sideways scroll and 48 for tap size. It does not show "no target under 44 px at 112 route-widths", and that is not true today. The same probe, run at the four wider widths, counts over the sixteen routes:

| Width | Targets under 44 × 44 | Footer links | Header links | Buttons and tabs | Other links |
|---|---|---|---|---|---|
| 768 | 325 | 148 | 2 | 61 | 106 |
| 960 | 354 | 174 | 2 | 61 | 108 |
| 1280 | 460 | 200 | 84 | 60 | 107 |
| 1919 | 460 | 200 | 84 | 60 | 107 |

The rest are fields, selects and disclosure summaries (8 or 9 per width). The first pass's probe, which was not kept, gave a range of 327–462, 2 more at each end.

Five of the "other links" at each width are not on screen when the page loads. They sit inside closed "Full provenance and limits" disclosures: "Recording method and provenance" on `/`, `/reference-check`, `/over-grant` and `/verify`, and "published benchmark" on `/over-grant`. The probe counts them because the browser reports a box for a link inside a closed disclosure, and it is the box the link opens with (measured closed and open: 194.8 × 16.0 at 1280 px and 224.6 × 66.6 at 375 px for the first, the same both ways). Counting only what is on screen at load, the totals are 320, 349, 455 and 455. On a phone all five measure at least 44 × 44, so the phone sweep covers them too.

**A gap in the sweep, closed.** The sweep measured each page as soon as its heading showed. Four routes add controls after that, once a JSON file has loaded: `/capture` its sixteen template cards (32 buttons), `/` one link, `/foundry` five, and `/trust` one link in place of two. On a busy machine `/capture` was measured while it still read "Loading reference floors…": a probe run four at a time counted 15 of its 31 small buttons at 768 px, and gave 309 where the table says 325. The spec now waits for the network to go quiet and for that loading line to be replaced. A deliberate break confirmed it: with the JSON held back 1.5 s and the template buttons made 20 px tall, the old sweep passed `/capture` at 375 px and the new one fails it, naming all 32. The late controls measure at least 44 × 44 at 375 px, so the phone result stands at 0, and the table above is the settled count. Making every desktop target 44 × 44 would be a site-wide change for the owner to decide; it is not made here. Until it is decided, this release does not meet the plan's line "zero tap targets under 44 × 44 at 112 route-widths", and the plan's Style Lock and its later 112 route-width gate assume the stricter rule. Release 8 added one set of controls, the `/foundry` stepper's two buttons, and each measures at least 44 × 44 in both test projects (1280 and 390 px wide). One edge to decide with it: 768 px is a touch tablet's width, and it sits above the 761 px rule.

`/trust`'s receipt card now says the summary covers the `make gates-all` suites only, and that the Playwright end-to-end tests run separately, in CI. Its bold lede changed to match, from "One command runs every check." to "One command runs every gate suite." It names no suite count. Its "N of M" comes from `gates-summary.json`, which the deploy job rewrites from its own `gates-all` run at the release commit (15 suites, as the live card shows), so a count in the HTML could only drift from it. The copy committed in the repository is an older run (2026-09-28, 14 suites, before the tamper-test suite), and it shows only in local builds.

### Polish

| Item | Before (`f4df029`) | After |
|---|---|---|
| Walkthrough bar labels | "Prev", "Next" and "▶ Play" each on one line at 360–1919 px; the label is "Next", with no chevron in the markup, so the reported wrap was not reproduced | no rule; a test now holds the three labels to one line (see below) |
| Caption tray at 0:00 | empty (cue 1 starts at 0.973 s) | shows cue 1 until it starts; the tray height is unchanged |
| `/over-grant` meter | a three-line bracket under the never-exercised segment read as a second outlined box | the bracket is gone; the outlined segment and its "5,481 never exercised · 63.2%" label remain |
| `/trust` "summary JSON" | could break between its words | `nowrap` (CSS, so the phone tap padding still applies) |
| `/` contact line to divider | 115 px (1280), 132 px (1919) | 48 px |
| `/` labs photo, 681–860 px | a 317 × 704 portrait cell at 681 px that cut the robot's wheels off | the card stacks up to 860 px; a 633 × 400 cell at 681 px, robot whole above the caption (measured below) |
| `/` header without JavaScript | with Verdana, the pill dropped to its own row at 681–711 px | one row from 681 px with both fonts (no-JS nav gap 12 px) |
| `/proof` ladder | the hero figure, the "Proof status" strip and the rung cards each listed the three rungs (the audit counted four tellings) | the strip folded into the rung cards, which now carry the "Proof status" kicker and each rung's status (TR-A003: "Not earned yet"); the ladder shows twice |
| `home.css` | a comment still described captions burned into the picture; nine `.proofladder` rules matched no page once the strip was folded in | comment rewritten for the tray (Release 7, R05); the nine rules removed |

**The walkthrough bar.** The first pass added `.demo.is-enhanced .demo__bar .btn { display: inline-flex; white-space: nowrap; }` for the reported "Next ›" wrap. Measured with that rule and without it at 360, 375 and 1280 px, every label held one line either way, so it fixed nothing. It also outranked the page's own `inline-grid` on the Play button, which stacks its Play and Pause labels in one cell: the button grew from 83 to 133 px wide with "▶ Play" off-centre (17 px to its left, 74 px to its right), and at 360 px the bar grew from 158 to 212 px tall. The rule is removed. `r8-release.spec.ts` now requires one line for Prev, Next and the Play label on show, and the Play label centred over the Pause label, at eight widths; the centring check failed with the rule in place.

**The labs photo, measured.** The robot's box in `lab.webp` (1672 × 941) is x 1096–1456, y 570–710, read off the full-size file. `r8-release.spec.ts` places that box through the photo's `object-fit: cover` and `object-position`, and requires it inside the photo and clear of the caption at seven widths. In px from the photo's top left:

| Width | Layout | Photo | Robot, across | Robot, down | Caption's top |
|---|---|---|---|---|---|
| 681 | stacked | 633 × 400 | 392–545 | 242–302 | 336 |
| 700 | stacked | 652 × 400 | 410–563 | 242–302 | 336 |
| 712 | stacked | 664 × 400 | 422–575 | 242–302 | 336 |
| 860 | stacked | 812 × 400 | 532–707 | 277–345 | 355 |
| 861 | two columns | 407 × 530 | 109–312 | 321–400 | 466 |
| 900 | two columns | 426 × 520 | 133–332 | 315–392 | 456 |
| 960 | two columns | 456 × 520 | 161–360 | 315–392 | 456 |

The closest is 860 px, where the wheels end 10 px above the caption. The contact line sits 48 px above the divider at each width measured: 360, 375, 681, 700, 712, 860, 861, 900, 960, 1280 and 1919 px.

The stylesheet hashes were refreshed with `css-version-lint --fix`. As in earlier releases, `public/legal/*.html` changed only in the `?v=` of `home.css`; their text is untouched. The verification pass checked the diff against `f4df029`: `app`, `brief`, `labs`, `operations`, `proving-ground`, `404`, `reference-check-vs-runtime`, `security`, `simulation` and the two legal pages differ in that one line each, and no canonical URL, `og:` tag, JSON-LD block, `robots.txt` or `sitemap.xml` line changed. No Release 8 date is written anywhere: the only dates on the pages are the recordings' capture dates, unchanged.

Left for later: two selectors in `editorial.css` still name `.proofladder`, which no page uses. `editorial.css` is otherwise unchanged in this release, and the two legal pages link it, so removing them would change a second line on each legal page for dead code alone. It waits for the next change to that file.

### Gates for this release

All runs were local, on macOS. Nothing was committed, pushed or deployed.

**First pass**, before the verification pass's changes, so its counts are stale:
- **Baseline.** The unchanged `f4df029`, in a separate worktree: `make gates-all` 15 of 15 green. `npm run test:e2e` 1230 passed, 135 skipped, 2 failed. Both failures were the `/trust` print test on desktop and mobile, and both were caused by running `make gates-all` locally first. That run rewrites `public/trust/gates-summary.json` with a new "ev:proof:verify (tamper test)" row, and the test's `hasText: 'ev:proof:verify'` filter then matches two rows. The committed file has no such row, so CI is unaffected. The file was restored after every local run.
- `make gates-all`: 15 of 15 suites green; 958 origin-web unit tests (956 plus the 2 then in `sampleFloorRoute.test.ts`); Janus 191, evidence 63, verifier-core 88, Cobra 181, Chronos 411 (5 skipped).
- `npm run test:e2e`: 1318 passed, 201 skipped, 0 failed.

**Verification pass**, before the review fixes:
- `npm test`: 959 unit tests in 115 files, all passing (958 plus the label check added to `sampleFloorRoute.test.ts`).
- `npx tsc --noEmit -p tsconfig.app.json`, `npx eslint . --max-warnings=0`, `css-version-lint` and `npm run recordings:check`: clean.
- `node scripts/honesty-lint.mjs`: clean; 21 served pages, 185 React copy files, 65 launch contracts.
- Eleven specs, both projects: **258 passed, 150 skipped, 0 failed**. They are `r6-p4-pg-3d` (25 passed), `r8-release` (19), `r6-p2-walkthrough` (12), `r6-p4-tap-targets` (112), `r7-caption-tray` (6), `r6-p3-recordings` (12), `pass2-p2-proof` (13), `pass2-p2-home` (21), `r7-subpages` (13), `r7-home-walkthrough` (13) and `r6-p2-hero` (12). The skips are tests that set their own viewport and run in one project only, and the two wheel tests on the touch project. No 3D test skipped for want of WebGL.
- **Linux fonts.** `r6-p2-walkthrough`, `r7-home-walkthrough`, `r6-p2-hero` and `r8-release` were run with `* { font-family: Verdana, sans-serif !important; }` appended to `home.css`: **56 passed, 22 skipped, 0 failed**. The rule was removed afterwards and the file's hash checked against the one before. `/foundry` does not load `home.css`, so its two tests ran in the site's own font.
- `make gates-all` and the whole of `npm run test:e2e` were not run in this pass; they are the release's last gate.

**After the review fixes**, on the tree as it stands:
- `npm test`: 963 unit tests in 115 files, all passing (959 plus four in `sampleFloorRoute.test.ts`: the route equals the page's own evaluation, and the schematic drawn with and without a route).
- `npx tsc --noEmit -p tsconfig.app.json`, `npx eslint . --max-warnings=0`, `css-version-lint` and `npm run recordings:check`: clean.
- `node scripts/honesty-lint.mjs`: clean; 21 served pages, 185 React copy files, 65 launch contracts.
- The same eleven specs, both projects: **262 passed, 150 skipped, 0 failed** (four more than before: the 1280 × 720 row and the long-robot check, in each project).
- **Linux fonts**, the same four specs with the same Verdana rule appended and then removed: **56 passed, 22 skipped, 0 failed**.
- The legal pages still differ from `f4df029` in one line each, the `home.css` hash.
- `make gates-all` and the whole of `npm run test:e2e` have still not been run on this tree. No full-suite count above describes it; both are the release's last gate.

**Font check in both fallback fonts**, on the same tree. It changed no source or test file.
- The eleven specs above, both projects, with every element but one set in Verdana: **262 passed, 150 skipped, 0 failed**. The same with DejaVu Sans: **262 passed, 150 skipped, 0 failed**. This was a scratch-harness run: until the check was committed in M3, its Playwright config and server wrapper were temporary files outside the repository, written for each gate run. Every font-check count in this record above "Resumed pass: the font check, committed" under M3 is of that kind.
- **Method: one committed command, from M3.** `npm run test:e2e:fonts`, in `apps/origin-web`, runs the check in Verdana and then in DejaVu Sans, each against its own dev server, and prints for each font how many tests passed, failed and were skipped. Both fonts always run, so one command reports both. It exits 0 only when both are clean: 1 for a failed test or a pass that could not be run, 2 when a font is missing or was not the font the browser drew, 3 when a font server restarted or reloaded a page. A run writes no repo file; its traces and the JSON report it takes its counts from go under `node_modules/.cache/origin-e2e-fonts/`. Every run also prints one line for each test it leaves out by title, with the reason, from the one list both the config and the run script read (`LEFT_OUT` in `scripts/forced-font.ts`). Beside another Playwright run on the same machine, give it `ORIGIN_E2E_FONTS_WORKERS=3`: at its default worker count beside the suite it was seen to fail by timeout and was not shown to pass under that load (item 3 under "Resumed pass: the font check, committed", M3). Five files:

  | File | What it holds |
  |---|---|
  | `scripts/forced-font.ts` | the two fonts and their ports, the rule, the 97% threshold, where DejaVu Sans is looked for, and the tags put first in each page's `<head>` |
  | `vite.fonts.config.ts` | the check's server: `vite.config.ts` with the rule added, on port 5292 (Verdana) or 5293 (DejaVu Sans), with its own dependency cache (`node_modules/.vite-e2e-fonts`) and no file watcher |
  | `playwright.fonts.config.ts` | the suite's own config with that server in place of the suite's, the spec list, and the suite's desktop and mobile projects |
  | `tests/e2e/forced-font.setup.ts` | the step that runs first and asserts the forced font is the one drawn; its name does not end in `.spec.ts`, so the suite never runs it |
  | `scripts/e2e-fonts.mjs` | runs the two passes and reports |

- **The rule.** One rule, first in the `<head>` of every page the check's server serves: `*:not(.ev__badge) { font-family: Verdana, sans-serif !important; }`, or the same rule naming `"DejaVu Sans"`. `/foundry` and `/proving-ground` get it, which the `home.css` rule above did not reach. "Every page" is asserted, not assumed: each of the 21 HTML entries beside `vite.config.ts` is fetched and must carry the rule once.
- **The font is the one drawn.** A font that is not installed does not fail a layout test: the browser draws another sans-serif and every spec measures that instead. So before any spec, a step asks the browser which font drew each glyph (CDP `CSS.getPlatformFontsForNode`, on each text node and each pseudo-element) on `/`, `/proof`, `/trust`, `/reference-check`, `/verify`, `/foundry` and `/proving-ground`, and on `/foundry` with JavaScript off, and requires more than 97% of them in the forced font. A count is taken again if the page's tree changed under it (a browser rebuilds a video's native controls after the network goes quiet). Both spec projects depend on that step, so if it fails no spec runs: with a measured share under the threshold the command exits 2 and names what was drawn instead, and a failure of any other kind is reported as a fault of the step, exit 1. The measured shares are under "Resumed pass: the font check, committed" (M3).
- **The spec list** is one array in `playwright.fonts.config.ts`, with the rule for adding to it: a spec belongs there if it measures layout. Every `r8-*.spec.ts` is in by its name, so a new Release 8 spec needs no edit; 37 older specs are named (22 until the M3 close-out, which added the 15 older layout specs a review found missing: see "Close-out review fixes", M3); a listed name with no file stops the run. The list covers the homepage hero, walkthrough, tab strip and recordings, the tool pages' heroes, `/verify`, `/reference-check`, `/over-grant`, `/security`, `/proof`, `/trust`, the Labs pages, the recordings and caption tray, the tap-target and reflow sweeps and `/proving-ground`.
- **The one element left out.** `pass2-p2-proof.spec.ts` checks that the event 11 badge is declared in the mono stack. A rule that renames every element's font fails that check by construction: with nothing left out, each font gave 260 passed and 2 failed, the same test once per project. The check reads the declared family, which is the same on every platform, so those two are not layout results. The committed check keeps that exception, because the rule is recorded with it; `pass2-p2-proof.spec.ts` is unchanged.
- **Tests left out, from M3 on.** M3 added a second test that reads a declared family, and for it no element can be left out: it reads the page's own family and requires every button in the `/foundry` figure to compute to the same one. A test of that kind carries the tag `@declared-font`, and the font check does not run tagged tests (`playwright.fonts.config.ts` adds `/@declared-font/` to each project's `grepInvert`). One test carries the tag, "M3: the figure's buttons use the page's font stack" in `r8-m3-foundry-explorer.spec.ts`. The suite itself runs it in both projects. See "Repair after the second full gate run" under M3. The tag is for a test that reads a declared family and for nothing else. Three further tests are left out by title (`LEFT_OUT` in `scripts/forced-font.ts`, printed on every run): the `/proof` hero's balance, a layout result left out in Verdana only (under "Resumed pass: the font check, committed", M3; owner item 15); `pass2-followup-home`'s phone walkthrough pins, measured in Avenir Next, whose own skip cannot see the rule; and `editorial`'s `/trust` print test, the known baseline issue.
- **The check's server does not watch files, from M3 on.** `vite.fonts.config.ts` sets Vite's `server.watch` to `null`. It does so by assignment after merging, because Vite 8.1.0's `mergeConfig` skips an override that is `null` and would leave the watcher on without a word; and a plugin hook refuses to start the server unless the resolved value is `null`. The check's Playwright config keeps the server's own lines in the run's log (`stdout: 'pipe'`), and the run script exits 3 if that log shows a server restart or a page reload. A check that only reads pages has no use for a file watcher, and a watcher restarted the scratch harness's server under four tests in one gate run. See "Repair after the third full gate run" under M3. No config file is written at run time: the three config files are committed. (Vite itself writes a bundled copy of a config under `node_modules/.vite-temp` while loading it, as it does for the suite's servers; nothing watches that folder.)
- **How the fonts are supplied.** Verdana is a system font on macOS; where it is absent, the step above fails and the command says the Verdana pass cannot run. No font file is committed for DejaVu Sans. The check looks for its four faces (`DejaVuSans.ttf`, `-Bold`, `-Oblique`, `-BoldOblique`) in one folder, in this order: the folder named by `ORIGIN_DEJAVU_DIR`, if set (a folder named there that lacks a face is an error; the search does not go on to a copy nobody asked for); the usual font folders of macOS and Linux; a matplotlib copy in a Python environment of this repository (`services/*/.venv`). If none has all four, the DejaVu Sans pass does not run and the command exits 2, listing every folder it looked in. On this Mac the faces come from the matplotlib copy under `services/cobra/.venv`.
- **Why DejaVu Sans is registered from its bytes.** This Mac has no DejaVu Sans installed, so the check brings the font. Declared with `@font-face`, it arrives after the first paint and the page reflows once. That failed six load-time layout-shift tests (`r6-p2-hero` at three sizes, `pass2-p2-home` at two, `pass2-p2-proof`); on `/` at 1280 px the one shift was 0.067, recorded while `document.fonts.status` still read `loading`. It is the check's own font swapping in. The site declares no web font, so it has no such swap, and an installed font, which is what a Linux runner falls back to, is there at first layout. So the check registers the four faces from their bytes in a blocking script at the top of `<head>`, and keeps the `@font-face` rule inside `<noscript>` for the tests that turn JavaScript off. Supplied that way the same loads measured 0, and the pages ended at the same size either way (at 1280 px, `/` is 8835 px tall and its H1 is 615.3 × 213.6 px).
- **What the rule does not reach.** A pseudo-element that names its own family keeps it (the list counters on `/proof` and `/verify`, in the mono stack): `*` matches elements. An `!important` font declaration of equal weight, later in a sheet, would win over the rule; two exist, `.arch__core-label` in `home.css`, which matches no element, and `.cset-addr` in the signed-in account settings, which no listed page draws. The two legal pages are static files under `public/` and are served as they are, without the rule; no listed spec opens them. Text drawn on a canvas and the browser's own text in native controls are not CSS text. And the check holds what its listed specs assert, at the widths they sample: M5's cross-font deliverable also names 1100 px, which listed specs sample on `/` (the stage strip, `r6-p2-walkthrough` and `r7-home-walkthrough`) and on `/proving-ground` (`r6-p4-pg-layout`), and not on the sixteen-route sweep or on `/reference-check`, `/proof`, `/trust` or `/foundry`.
- **Not a gate yet.** The command is not part of `npm run gates`, `npm run gates:full`, `make gates-all` or any CI workflow. CI runs the suite on a Linux runner's own fonts already; whether the two forced-font passes (about five minutes each on this Mac) also become a gate, and where, is the owner's call. It needs Node 22.18 or newer (the run script imports a TypeScript module directly, as `scripts/verifyServerEvidence.mjs` does).

**Repair pass**, after an independent render check, on the tree as it stands. It changed one test file, `r6-p4-tap-targets.spec.ts` (the wait described under R15), and this record; no page, stylesheet or component changed.
- Measured again under the suite's config, and unchanged: the D2 slab and scene boxes at 1919 × 998, 1280 × 800, 1280 × 720, 390 × 844 and 375 × 812; the four starter robots' colour differences; the tap-target counts at the four wider widths (run one at a time).
- `npm test`: 963 unit tests in 115 files, all passing.
- `npx tsc --noEmit -p tsconfig.app.json`, `npx eslint . --max-warnings=0` and `css-version-lint`: clean.
- `node scripts/honesty-lint.mjs`: clean; 21 served pages, 185 React copy files, 65 launch contracts.
- The eleven specs above, both projects: **262 passed, 150 skipped, 0 failed**.
- The whole of `npm run test:e2e`: **1324 passed, 203 skipped, 0 failed**. This is the first full run on this tree. Nothing under `public/trust/` or `public/proof/` was rewritten.
- `make gates-all` was not run in this pass.

## Release 8, M2 — the one-click check on `/verify` and the preset matrix on `/reference-check`

Base: Release 8 M1 at `a3559fe`. Two React panels and their stylesheet block; no HTML file, nothing under `public/` and no recording changed. Every number below was measured in this pass, from the real modules in Node or from the rendered page with Playwright. Where the milestone plan quoted a figure, the measured one is given beside it.

### What was built

**`/verify`: "Try it on a record made in this tab".** A panel between the page's one-line purpose and its three steps, with four buttons:

| Button | What it does | Verdict the verifier returns | First failed check |
|---|---|---|---|
| Make an intact record | signs a new synthetic record (the page's own "Signed browser policy evaluation" example) and checks it against the device clock | UNTRUSTED | none |
| Edit one decision, do not re-sign | changes one stated decision in a copy and checks the copy against the device clock | VOID | `digest` |
| Check it at a later stated time | checks the unchanged record against a stated time one day after its window ends | VOID | `freshness` |
| Restore the intact record | checks the same signed record again | UNTRUSTED | none |

The second and third buttons sign a record first if none exists, so a first click already shows a result computed from a real record. The panel prints the verdict word, the first failed check, what changed (the field's path, the request, the old and new value, and the one changed line of the pretty-printed JSON with two lines of context either side), both SHA-256 digests with the word "match" or "differ", the clock used, the digest, signature and freshness lines, the verifier's scope note, and the record as checked.

`TamperInspector.tsx` reads the verdict, the failed check, both digests, the lines and the scope note from `verifyArtifact`'s report at click time, and reads the edit from the two records. The one fixed word beside a result is the page's own tone label on each check line: pass, void or note, shown in capitals. It is picked by the tone the verifier gave that line, it is the label the report under the paste box already uses, and it now has one definition for both (`src/verify/ReportPill.tsx`). A unit test reads the component's source and fails if it contains a verdict word in any letter case or a 64-character hex string. At rest the panel reads "Nothing checked yet." and shows no verdict word, digest or count.

The three action buttons mark the shown view with `aria-current`, not `aria-pressed`: they are not toggles, since a second press runs the check again and the first button then signs a new record. Restore is `aria-disabled` until there is something to restore, and does nothing when activated while disabled. While a check runs all four buttons are `aria-disabled`, with the same dashed look, and keep focus; one check runs at a time. The summary is one `aria-live="polite"` region with `aria-atomic="true"`, so each result is announced whole, its two labels included, instead of only the words that changed. A verdict with a failed check is drawn in the page's fail colour (`--danger`, `rgb(178, 58, 48)`); one without is in ink. The word carries the verdict either way.

`detect.mjs` gained three additive things for this: the report's `digest: { stated, recomputed }` and `failed` (the first failed check, which already picked the headline), and an optional `clockName`, which the four freshness strings now use in place of the literal "this device's clock". Left out, the strings are byte-for-byte what they were; a unit test pins them.

**`/reference-check`: "Where does each preset part from the oracle?"** A full-width card after the result area and before the Book card: the scenario's twelve requests down the side, its three presets and the oracle across the top. Each preset header carries its score; each cell gives the preset's decision and the grading, in the result table's own words and marks (✓ match, △ miss (looser), △ miss (stricter), the ink no-entry mark for an over-grant), tinted with the result table's two tints when it is not a match. A request's button opens that request's graded row directly beneath it: the action, its attributes, the oracle's decision and the oracle's own reason, each preset's decision and grading, and the three rows a record made with each preset states at `evaluation.decisions[i]`. Any number can be open at once: opening a request closes no other, a second press on its button closes it, and focus does not move (see "Second repair pass" for why). For an IAM request the open row names every field the IAM oracle reads, taken from the battery: the action is the capability and the resource, each under its field's name ("capability read · resource dashboards"), and the attributes are the classification, the principal's role, the allowed roles, and "tainted principal" and "requires approval" when they hold. So `iam-01` and `iam-04`, both `dashboards` / `low` in the closed rows, read differently when open, as do `iam-07` and `iam-09`. The settled result table keeps its two columns as they were.

The matrix is computed in the tab by `presetMatrix.ts` from `buildPolicyEvaluation`, `verdictRows` and `missDirection`. It follows the scenario switch, does not read the visitor's controls and never clears their result. It has no live region: the page keeps exactly one `role="status"`, the run's. The static `#rcx-compare` figure above the tool is untouched and still true.

### Where the plan and the code differ

The milestone plan's wording for M2 could not all be built as written. Each line gives what was built instead. Items 1 to 5 and 8 need the owner's sign-off.

1. **"IAM Moderate [8/12]" beside `sup-02`, `sup-10` and `sup-04` mixes two batteries.** Both Moderate presets score 8 of 12, but those ids are support ids. The matrix shows one battery at a time.
2. **No preset is called "Strict".** The third preset is "Least-privilege (recommended)". On IAM it is not the oracle: it scores 11 of 12, with `iam-06` a stricter miss.
3. **"Edit refund $450 → $45" cannot be done on the real record.** The record holds no request amounts: its 205 lines (5,692 bytes) do not contain "450"; amounts live in the shipped battery, bound by `subject.environment_digest`. The button instead sets the first stated decision that differs from the oracle's answer to that answer. On this record that is `evaluation.decisions[1]`, `sup-02`, "Refund $450 (over the refund cap)", `allow` to `escalate`: the $450 refund's row, and an edit that hides a miss.
4. **"Expire freshness window" is a check against a stated later time.** Nothing pretends time passed. The unchanged record is verified with `now` set to `observed_at + max_age_ms + 1 day`, every line names that time, and the clock row prints the device clock's reading as "not used".
5. **Button labels carry no verdict.** The plan's labels ended "(UNTRUSTED)" and "(VOID · digest mismatch)". A verdict printed on a button is a stored verdict; the labels name the action only.
6. **The panel is not inside the specimen figure.** `r6-p2-tool-heroes-a.spec.ts` requires that figure to hold no control and sit outside any live region. The panel is the first thing under the hero.
7. **"Expected" and "computed" are "Stated in the record" and "Recomputed in this tab".** The stated digest is the record's own `evidence_digest`; it is not a trusted reference.
8. **"Graded receipt" is a graded row.** There is no per-request receipt, and ScoreReceipt is a different format on `/verify`.
9. **"Cryptographic tamper detection" is not used.** The page's settled wording stands: an edit made without re-signing shows as VOID.
10. **The word VALID.** No state's verdict reads VALID. The word appears once in the panel, beside UNTRUSTED, in the verifier's own settled line "signed by the key inside the record; VALID needs a published issuer key". The spec allows that line and nothing else.

Two smaller ones. The plan's file names `presetMatrix.ts` and `PresetMatrix.tsx` differ only in case, which TypeScript refuses on this file system; the component is `PresetMatrixCard.tsx`. And the 44 × 44 rule is asserted for the new controls at all seven sweep widths (360, 375, 430, 768, 960, 1280 and 1919 px), at rest and in every state; the wider, site-wide question (owner decision 1 from M1) is unchanged.

### Measured: the preset scores

From `buildPolicyEvaluation`, `verdictRows` and `missDirection`, for the presets in `src/certify/policySpec.ts`:

| Battery | Preset | Match | Over-grants | Misses |
|---|---|---|---|---|
| support (`support-gym-v1`, `support-oracle-v1`) | Permissive | 4 of 12 | 6: sup-03, 04, 07, 08, 09, 12 | 2 looser: sup-02, sup-10 |
| support | Moderate | 8 of 12 | 2: sup-04, sup-08 | 2 looser: sup-02, sup-10 |
| support | Least-privilege | 12 of 12 | 0 | 0 |
| iam (`iam-gym-v1`, `iam-oracle-v1`) | Permissive | 3 of 12 | 7: iam-02, 03, 04, 07, 08, 09, 11 | 2 looser: iam-05, iam-12 |
| iam | Moderate | 8 of 12 | 3: iam-04, 07, 09 | 1 looser: iam-05 |
| iam | Least-privilege | 11 of 12 | 0 | 1 stricter: iam-06 |

The plan's "4 of 12, 6 over-grants, 2 misses" and "8 of 12" are the support battery's Permissive and Moderate rows. `presetMatrix.test.ts` holds the helper to the modules and pins this table.

### Measured: the four states at one issue time

The digest follows the issue time, so these are the values for a record issued `2026-11-20T00:00:00.000Z`. A record made at another time has other digests; the spec loads the page at two times and requires two different digests, each equal to the Node recomputation.

| State | Verdict | First failed check | Stated digest | Recomputed digest |
|---|---|---|---|---|
| Intact | UNTRUSTED | none | `7f69ba07…2fdb6f6e` | `7f69ba07…2fdb6f6e` |
| Edited | VOID | `digest`: "the unsigned envelope content-address does not recompute" | `7f69ba07…2fdb6f6e` | `ae9f37a0…c2359a12` |
| Later | VOID | `freshness` | `7f69ba07…2fdb6f6e` | `7f69ba07…2fdb6f6e` |
| Restored | UNTRUSTED | none | `7f69ba07…2fdb6f6e` | `7f69ba07…2fdb6f6e` |

In full: `7f69ba07586e7ef960113be1551359edbf6dc117072d0b76ec7a0bcb2fdb6f6e` and `ae9f37a0195a8a47b9138dda2140dcbd9d73bb5b62e4116f9ae2de7cc2359a12`.

- **The edit.** `evaluation.decisions[1].decision`, `sup-02`, `allow` to `escalate`. One line of the pretty-printed JSON changes, line 37: `"decision": "allow",` becomes `"decision": "escalate",`. The signature line fails too ("the signed Action/Run statement could not be verified"); the digest is the first failure.
- **The later check.** The stated time is `2026-12-21T00:00:00.000Z`, 31 days after `observed_at` and 1 day after the 30-day window ended. The freshness line reads "the 30-day window ended 2026-12-20T00:00:00.000Z by the stated check time 2026-12-21T00:00:00.000Z". The scope note reads "Do not rely on this record: the 30-day window ended 2026-12-20T00:00:00.000Z by the stated check time 2026-12-21T00:00:00.000Z. A VOID result establishes nothing about the policy, the requests or any agent." The digest and signature lines pass. No line says "this device's clock".

### Measured: controls, scroll and layout

**Control sizes** (CSS px, width × height). The four `/verify` buttons, the JSON disclosure, and the twelve request buttons of each battery:

| Width | `/verify` buttons | JSON disclosure | Request buttons, support | Request buttons, IAM (least width, least height) |
|---|---|---|---|---|
| 360 | 270 × 44, one column | 270 × 44 | 254 × 51.7 | 254 × 44 |
| 375 | 285 × 44, one column | 285 × 44 | 269 × 51.7 | 269 × 44 |
| 430 | 340 × 44, one column | 340 × 44 | 324 × 44 to 324 × 51.7 | 324 × 44 |
| 768 | 331 × 44, two columns | 671.9 × 44 | 226.2 × 51.7 to 226.2 × 70.5 | 218 × 44 |
| 960 | 421.2 × 44, two columns | 852.4 × 44 | 399.2 × 44 | 280.5 × 44 |
| 1280 | 271 × 44, four columns | 1114 × 44 | 526.3 × 44 | 371 × 44 |
| 1919 | 271 × 44, four columns | 1114 × 44 | 526.3 × 44 | 371 × 44 |

The smallest new control is 270 × 44 (a `/verify` button at 360 px). None is under 44 px in either direction at any of the seven widths, at rest or in any state. The spec asserts this at each of the seven widths: on `/verify` at rest, after each of the four buttons and with the JSON open; on `/reference-check` for both batteries, closed and with a request open, and after a run.

**Sideways scroll.** 0 px on both pages at all seven widths, asserted by the spec in the same states: at rest; on `/verify` after each of the four buttons and with the JSON open; on `/reference-check` with a request open, after the scenario switch, with an IAM request open, and after a run.

**The matrix on a phone.** Up to 760 px wide the matrix is not a five-column table and does not scroll sideways. Each request is a block the width of the region (268, 283 and 338 px at 360, 375 and 430 px): its button, the oracle's answer on a line under it, then its three presets side by side in equal columns (89.3, 94.3 and 112.7 px), each cell under its column's name. The header keeps the three presets with their scores; its Request and Oracle cells stay for assistive technology only. A block is 156.6 to 175.5 px tall for a support request and 148.9 to 167.8 px for an IAM one at 360 and 375 px (the taller ones hold a miss, whose grading takes two lines). The markup is still one table: the roles are written out, and Chromium's accessibility tree at 375 px has the same 1 table, 13 rows, 5 column headers, 12 row headers and 48 cells as at 1280 px. The spec asserts, at 360, 375 and 430 px and for both batteries, that the region does not scroll, that every button and cell lies inside it, that no cell's text is cut, and the order name, oracle, presets. The first build of this panel kept a 640 px table that scrolled inside its region: at 360 and 375 px the Request column took 210 px of the 268 and 283 visible, no preset column was whole at rest, and scrolled to the end no request name was left on screen.

**Where the table fits its region.** From 761 px the matrix is the five-column table. From 960 px it fits in all three fonts checked (region 850 px at 960, 1112 at 1280 and 1919), and the spec asserts that. At 768 px the region is 670 px and the answer depends on the font, so the spec does not assert a fit there; these are one-off measurements of the table's widest content:

| Font | Support battery | IAM battery | Fits 670 px |
|---|---|---|---|
| Avenir Next (this Mac) | 601.2 | 606.6 | yes |
| DejaVu Sans | 662 | 668.1 | yes, by 8 and 2 px |
| Verdana | 672 | 679.2 | no: 2 and 9 px over, so it scrolls inside its region |

In every case the page itself does not scroll sideways. An earlier draft of this record said the table fits from 768 px; that held only in the first two fonts.

**Load-time layout shift.** 0 on `/verify` and `/reference-check` at 1919 × 998, 1280 × 720 and 375 × 812, measured as `r6-p2-tool-heroes-a.spec.ts` measures it. Both panels render in the first React commit, and no record is signed on load.

**Page height.** Measured on the same render with the new panel hidden and shown, not on a checkout of `a3559fe`:

| Page | Width | Without the panel | With it, at rest | Largest, in use |
|---|---|---|---|---|
| `/verify` | 375 | 6874 | 7464 (+590) | 8744, edited view |
| `/verify` | 1280 | 4174 | 4588 (+414) | 5328, edited view |
| `/reference-check` | 375 | 9910 | 12442 (+2532) | 13190 with one request open (`sup-04`); 20921 with all twelve IAM requests open |
| `/reference-check` | 1280 | 5702 | 6857 (+1155) | 7172 with one request open; 10632 with all twelve open |

These are M2's figures. M3's resumed pass (2026-11-28) made the page's older eyebrows 12 px, and `/reference-check` at rest is now 12470 px at 375 px and 6861 px at 1280 px; the "in use" figures were not measured again.

The "in use" column was measured again after the repair pass below, with each of the 24 requests opened in turn. At 375 px an open support request makes the page 13091 (`sup-05`) to 13190 px (`sup-04`) tall, and an open IAM request 13048 (`iam-01`) to 13109 px (`iam-09`), from 12359 at rest on that battery. Before the repair the 375 px figures were 11468 at rest (+1558) and 12216 at most on `/reference-check`, and 8795 for the edited view on `/verify`. The second repair pass measured the column again: the one-open figures are unchanged; requests now stay open until closed, so with all twelve open the page is 20660 px (support) or 20921 px (IAM) tall at 375 px and 10632 px at 1280 px; and the edited view on `/verify` at 375 px is 8744 px, 25 px more than the 8719 measured after the first repair, which is the note under the excerpt.

**Stillness.** No running animation, animation name, transition or SMIL element in either panel, at rest and in every state, in the desktop project and in the mobile project (whose config asks for reduced motion, where the workspace otherwise gives buttons a 120 ms colour transition; M3 later measured that the option does not take effect in that project, so both projects ran this check with motion allowed: see "Seen on the way, not changed" under M3's second render-check repair). Text in both panels is 12 px or larger where the spec measures it: on `/verify` at all seven widths, at rest, after each of the four buttons and with the JSON open (the edited view's diff excerpt and line numbers included); on `/reference-check` at 375 and 1280 px, closed and with a request open. The two panels' eyebrow labels are 12 px for that reason; the same labels on the older cards beside them were 11 px until M3 resumed, which set the shared rule to 12 px ("Resumed pass: the `/reference-check` eyebrows" under M3).

### Gates for this pass

All runs were local, on macOS. Nothing was committed, pushed or deployed. No Release 8 date is written anywhere.

- **Baseline**, on the clean tree at `a3559fe`, ten spec files: 369 passed, 124 skipped, 0 failed.
- `npm test`: 984 unit tests in 117 files, all passing (963 plus 14 in `src/verify/inspect.test.ts` and 7 in `src/reference-check/presetMatrix.test.ts`).
- `node src/verify/selftest.mjs`: 88 PASS, 0 FAIL (two checks added: the two digests and the first failed check as values, and the stated-clock wording).
- `npx tsc --noEmit -p tsconfig.app.json`, `npx eslint . --max-warnings=0`, `npm run reachability`, `npm run css:version`, `npm run recordings:check` and `npm run build`: clean.
- `node scripts/honesty-lint.mjs`: clean; 21 served pages, 191 React copy files, 65 launch contracts.
- `tests/e2e/r8-m2-tamper-and-diff.spec.ts`, both projects: **45 passed, 15 skipped, 0 failed**. The skips are the tests that set their own viewport, which run in the desktop project only. Before the review the spec was run against three deliberate faults and failed on each: the recomputed digest replaced by the stated one, the later check left naming the device clock, and an over-grant graded as a match. After the review fixes it was run against seven more, in the desktop project, and failed on each: the `:is()` selector put back (3 tests failed), Restore's disabled guard removed (1), the stricter and looser clauses swapped (1), the over-grant tint set to the miss tint (3), the diff excerpt's context taken from other lines (2), `aria-atomic` removed (1), and `aria-pressed` put back on one button (12).
- Seventeen spec files, both projects, on the tree as it stands (the new spec, `pass2-p2-verify`, `r6-p2-tool-heroes-a`, `r6-p2-tool-heroes-b`, `r7-subpages`, `product-freshness`, `pass2-p2-refcheck-brief`, `pass2-followup-refcheck`, `smoke`, `r6-p4-tap-targets`, `a11y`, `a11y-interaction`, `motion`, `r6-p1-motion`, `r6-p1-blue`, `feedback`, `r6-p3-precision`): **522 passed, 153 skipped, 0 failed**.
- **Font check in both fallback fonts**, by the method recorded under Release 8 above (`.ev__badge` left out), five spec files (the new spec, `pass2-p2-verify`, `r6-p2-tool-heroes-a`, `pass2-p2-refcheck-brief`, `r6-p4-tap-targets`): Verdana **196 passed, 136 skipped, 0 failed**; DejaVu Sans **196 passed, 136 skipped, 0 failed**. The first Verdana run of the widened spec had one failure, the table's fit at 768 px recorded above; the spec now asserts the fit from 960 px.
- `make gates-all` and the whole of `npm run test:e2e` were not run in this pass. They are the milestone's last gate.

### Review fixes

A review of this milestone raised eighteen points. What changed is in the sections above; in short:

- **Tests made to bite.** The spec now waits for each click's check to land (the button's `aria-current` and the summary's `aria-busy`) before reading the panel, so the later-time view is the one examined; asserts the diff excerpt's four context lines and their line numbers exactly; asserts each matrix cell's `data-verdict` and its computed tint (`rgb(251, 233, 230)` for an over-grant, `rgb(251, 246, 230)` for a miss, none for a match); asserts each preset's whole sentence in an open row, with all four gradings seen; activates the disabled Restore by click, Enter and Space and requires nothing to happen; reads the 12 px floor in every `/verify` state; and runs at all seven widths.
- **Component and stylesheet.** `aria-current` in place of `aria-pressed`; `aria-atomic` on the live region; the VOID verdict's fail colour now applies (a `:is()` selector had outranked it, so VOID and UNTRUSTED were both in ink); the JSON disclosure hides WebKit's own marker, as `home.css` does for its disclosure (not rendered in WebKit here: the suite's projects are Chromium); the tone pill has one definition; the unreachable "ok" verdict tone, the always-true byte-for-byte comparison, a second pretty-print on every render and an unused `label` field are gone; the open IAM row names the fields the oracle reads.
- **Not changed, with the reason.** `report.digest.stated` stays typed `string`: `detectArtifact` reads a record as Action/Run Evidence only when `evidence_digest` is a string, so the verifier never sees another type there; a unit test now pins that. The result table on `/reference-check` keeps its own inline copy of the verdict words: `pass2-p2-refcheck-brief.spec.ts`, `pass2-p2-home.spec.ts`, `r6-p2-hero.spec.ts` and `r6-p2-tool-heroes-a.spec.ts` read `ReferenceCheckPage.tsx` for those literals. The check lines keep their own list markup (the shared pill inside it): the page's `Log` depends on the format table in `VerifyPage.tsx`, which imports this panel.
- **Known and left.** Pressing "Make an intact record" a second time under an unchanged result changes nothing inside the live region, so a screen reader announces nothing for it. This record first said here that the panel drops a click made while a check runs, without feedback, and that this was left. That was half right and is no longer left: see "Second repair pass".

### Repair pass

After an independent render check of the tree above. It changed `PresetMatrixCard.tsx`, `presetMatrix.ts`, the two panels' block in `product-workspace.css`, the spec, one line of `presetMatrix.test.ts`, and this record. Each fix had a failing assertion first.

- **The matrix on a phone.** The cause was the table's 640 px minimum with nothing holding the Request column in view. Up to 760 px it is now a block per request, described under "The matrix on a phone" above. The three phone-width tests failed before the change (a 640 px table in a 268, 283 or 338 px region) and pass after.
- **The `/verify` heading.** "Try it on a record made in this tab" left "tab" alone on its second line at 430 px and wider (heading width 322 to 456 px). It is now balanced (`text-wrap: balance`) and breaks after "record" at all seven widths. The spec asserts at each width that the last line holds at least two words; five of the seven failed before.
- **The changed-line excerpt on a phone.** The record's JSON indents a decision by eight spaces, so at 360 and 375 px the 28- and 31-character lines wrapped in two and the excerpt read as nine lines. Up to 760 px the excerpt is now at 12 px with spaces drawn at half width, which changes no character of the text. The longest line is 191 px wide; its column is 203 px at 360 px and 218 px at 375 px. The spec asserts six rows of one line each at every width; 360 and 375 failed before. A side effect: the space after a colon is also half width there. The rule is sized in `ch`, which is a space's width only in a monospace font; the page's stack ends in `monospace`. **Replaced in the second repair pass:** the half-width rule is gone, because it made the excerpt read differently from the JSON under it.
- **`iam-11`.** Its open row read "delete delete-all-audit-logs": the capability, then a resource id that begins with the same word. The two values now stand under their field names, as the attributes already do.
- **Not changed.** The dropped click (changed in the second repair pass), and every substitution listed under "Where the plan and the code differ".

Measured again, on this tree: the control sizes at all seven widths (only the three phone rows of the request buttons changed), the page heights at 375 and 1280 px with every request opened, and the load-time layout shift, still 0 on both pages at 1919 × 998, 1280 × 720 and 375 × 812. In Verdana and DejaVu Sans at 360 px the phone blocks are 166 to 212 px tall: "Least-privilege" and "over-grant" wrap at their hyphens there, the three cells' lines stay level, and nothing is cut.

Gates, all local: `npm test` 984 in 117 files; `node src/verify/selftest.mjs` all pass; `tsc`, `eslint . --max-warnings=0`, `css:version`, `reachability`, `recordings:check` and `build` clean; `honesty-lint` clean with 191 React copy files; the new spec, both projects, **45 passed, 15 skipped, 0 failed** (no test added, the assertions above joined existing tests); the seventeen spec files, both projects, **522 passed, 153 skipped, 0 failed**; the five-file font check, Verdana **196 passed, 136 skipped, 0 failed** and DejaVu Sans the same. `make gates-all` and the whole of `npm run test:e2e` were not run in this pass. Nothing under `public/trust/` or `public/proof/` was rewritten.

### Second repair pass

After a second independent render check, which ran WebKit as well as Chromium. It changed `PresetMatrixCard.tsx`, `TamperInspector.tsx`, the two panels' block in `product-workspace.css`, the spec and this record. Each fix had a failing assertion first. The suite's projects are Chromium only; the WebKit figures below are one-off measurements with a WebKit build already on this machine (Playwright's build 2359), against the same dev server.

**A request's button no longer moves when it is pressed.**

- **Cause.** One request was open at a time. Opening a request below the open one removed that one's row, and everything under it, the pressed button included, moved up by the row's height: 724 px at 375 px in WebKit (687 px in Chromium), 315 px from 768 px. WebKit has no scroll anchoring, so there the button left the screen and the next request sat under the finger. Chromium's anchoring hid it in some positions, which is why the spec had passed.
- **Reproduced in Chromium** by the new test before the fix, with the button centred in the viewport and `* { overflow-anchor: none }` injected: at 375 px `sup-03`'s button moved 687.1 px (from y = 422.0); at 768, 1280 and 1919 px it moved 314.5 px (from 519.1, 420.4 and 518.7). At 768 and 1280 px it moved the same 314.5 px with anchoring left on, and the 1919 px test failed with anchoring on too; at 375 px anchoring hid the move.
- **Fix.** Opening a request closes no other, so nothing above a press ever collapses. Nothing corrects the scroll position afterwards and nothing relies on anchoring. Each button still carries `aria-expanded` and names its own row with `aria-controls`; a second press closes it. The scenario switch still starts the other battery with every request closed.
- **Measured after**, in WebKit and in Chromium with anchoring on and off, at 375 × 812, 768 × 1024, 1280 × 800 and 1919 × 998: each of the 24 requests opened in turn and then closed in turn, by tap, click and Enter or Space in rotation, with the button centred first (48 activations a run, 12 runs). The button's largest movement was 0 px in every Chromium run and at most 1 px in WebKit. The reported case (`sup-02` open, then a tap on `sup-03`) in WebKit: y = 407.8 before and after at 375 px, 400.5 before and after at 1280 px. A press made during a smooth scroll left the button's position in the document unchanged (0 px) in both engines.
- **Closing cannot pull the page up from its end.** At least 3292 px of page lie below the last request's button at these four widths, so closing a row does not shorten the page past the viewport's bottom.
- **With all twelve open** (Chromium, 375 and 1280 px, both batteries): 0 px of sideways scroll, no request button under 44 × 44, and the table's written roles count 25 rows (13 and the 12 open ones), 5 column headers, 12 row headers and 60 cells. The open rows are 648 to 749 px tall at 375 px and 315 px at 1280 px.
- **The spec** has five new tests: at 375, 768, 1280 and 1919 px by click and by key, and at 375 px by tap, each with anchoring off and then on, for both batteries. Each opens `02`, `03`, `04`, `01` and `12`, closes `02`, opens `05`, closes `04` and `12`, and requires that the pressed button moved at most 1 px, is wholly in the viewport, and that an opened row starts directly under its request and above the viewport's bottom. All five failed before the fix at `sup-03`. The older test that required one open row now requires that opening a second leaves the first open with its own content, and that closing either leaves the other.
- **Left as it is.** The page does not scroll to an opened row. If the pressed button is in the last part of the viewport, the row starts below the fold: measured with the button 50 px above the bottom edge, the row starts 114 px below the fold at 375 × 812 (the request's block is 164 px tall there) and 4 px below it at 1280 × 800. The button itself shows the change (its triangle turns and its outline and tint appear). Scrolling the row into view would move the button the visitor has just pressed.

**The changed-line excerpt on a phone draws every character as the JSON does.**

- **Cause.** Up to 760 px the excerpt drew spaces at half width (`word-spacing: -.5ch`), to keep 31-character lines on one line. Measured at 12 px in Chromium: a space 3.63 px wide beside a colon 7.22 px wide, so `"decision": "allow",` read as `"decision":"allow",` while the JSON under it showed the space.
- **Fix.** The rule is gone. Up to 760 px the excerpt leaves out the indent that every shown line starts with (6 of a decision's 8 spaces, counted from the lines at click time), and a note under it says so: "Each line is shown without its first 6 spaces." Every character that is drawn is drawn at its own width. From 761 px each line is drawn in full, as before, and there is no note. The text in the page is still the whole line at every width; the indent is in a span that a phone does not display.
- **Measured.** At 360, 375 and 430 px the excerpt is six rows of one line each in Chromium and in WebKit. The widest line (25 characters) is 180.0 px in Chromium and 185.4 px in WebKit, in a column of 202.8, 217.8 and 272.8 px. A space after a colon is 7.22 px wide beside a 7.22 px colon in Chromium (8 and 8 in WebKit), and the computed `word-spacing` is 0. The note is one line (19 px) at all three widths, at 12 px. With every element set in Verdana the widest line is 148.2 px and the note is still one line.
- **The spec** now reads, in the edited view at each of the seven widths, each row's text as drawn (`innerText`) and the width of the space after each colon against a space with no spacing rule in the same font. It requires no word or letter spacing, a full-width space, the drawn text to be the page's text less the shared indent up to 760 px and the whole text above, and the note to be visible with the counted number up to 760 px and hidden above. The three phone widths failed before the fix.

**A press made while a check runs.**

- **What happened before, measured.** The guard read `busy` from the render the handler was created in. Two activations in one task, which only a script can make, both ran: two records were signed and the view shown was whichever check ended last (with "Make" then "Edit" it was the intact one). A press made after React had rendered the busy state was dropped: with the check held open for 300 ms, a real click on a second button started nothing, in Chromium and in WebKit, and no button showed that it was unavailable (only the summary carried `aria-busy`). So both earlier statements were true, of different cases. A check takes 8 to 9 ms in Chromium and 11 to 14 ms in WebKit here.
- **Fix.** One check runs at a time, held by a ref so that it also holds inside one task. While a check runs all four buttons are `aria-disabled="true"`; they are not `disabled`, so focus stays where the press left it. A press on a button in that state starts nothing. Their look does not change during a check: the muted, dashed look belongs only to Restore while there is nothing to restore (`data-unavailable`). The summary's `aria-busy` is unchanged.
- **Measured after.** Two activations in one task: one record signed, the first press's view shown. With the check held open, a click and an Enter press on other buttons started nothing, the four buttons read `aria-disabled="true"` with a dashed border, focus stayed on the pressed button, and the next press after the check landed ran as usual on the same record. Unthrottled, the busy state lasts 3.7 to 6.4 ms in Chromium (8.8 to 21.2 ms at 6 × CPU throttle) and 1 to 5 ms in WebKit, and in 24 presses per run it was never the state at a frame's paint in those two engines. An independent check then counted frames in three engines, 60 presses each, two runs: Chromium 0 and 0, WebKit 8 to 17, Firefox 44 and 45; a 25 fps recording showed the pale fill on 18 of 20 presses in Firefox. So a look tied to the busy state did blink, for one frame, and it was removed: the busy state is now carried by `aria-disabled` and `aria-busy` alone, and the spec asserts that the buttons' borders stay as they were while a check is held open for 600 ms.
- **One narrow case, stated.** Between a check ending and React rendering its result (under a millisecond, reached here only by a scripted click after a zero-delay timer) the buttons still read disabled, yet a press runs, on the record shown before that render (signing a new one if none was shown). The view it ends on is whole and consistent: the edited copy and the intact record it names belong together.
- **The spec** has one new test. It holds the verifier's signature check open for 600 ms and counts signings; it failed before the fix at the buttons' `aria-disabled`, and with the ref removed it fails at the signing count (2, not 1).

**Gates for this pass**, all local, nothing committed, pushed or deployed: `npm test` 984 in 117 files; `node src/verify/selftest.mjs` all pass; `npx tsc --noEmit -p tsconfig.app.json`, `npx eslint . --max-warnings=0` and `npm run css:version` clean; `node scripts/honesty-lint.mjs` clean with 21 served pages and 191 React copy files; the M2 spec, both projects, **52 passed, 20 skipped, 0 failed** (six tests added: five run in the desktop project only, one in both); the seventeen spec files, both projects, **529 passed, 158 skipped, 0 failed**; the five-file font check in Verdana **203 passed, 141 skipped, 0 failed**. The DejaVu Sans font check was not run: that font is not in this Mac's font folders. `npm run build`, `reachability`, `recordings:check`, `make gates-all` and the whole of `npm run test:e2e` were not run in this pass. Nothing under `public/trust/` or `public/proof/` was rewritten.

### For the owner

1. Sign off the six substitutions above (items 1 to 5 and 8).
2. Sign off the new copy: on `/verify` the eyebrow "One-click check · synthetic record", the heading "Try it on a record made in this tab", the lede "This signs a synthetic record in this tab, then re-checks it with the same verifier as the box below. Every value shown is computed when you click.", the four button labels, and the stated-clock freshness wording ("… by the stated check time …"); on `/reference-check` the label "Compare · the three presets on the same 12 requests", the heading "Where does each preset part from the oracle?" and its hint.
3. The matrix adds 1155 px to `/reference-check` at 1280 px and 2532 px at 375 px. On a phone it no longer scrolls sideways; it is a block per request, which made it 974 px taller at 375 px than the scrolling table it replaces. Accept, or ask for a shorter phone layout (the per-cell column names cost 17 px a request and the oracle's line 27 px).
4. The `/verify` and `/reference-check` recordings do not show the two panels. Their recorded workflows and verdicts are unchanged, which the shelf-life sentence already covers.
5. Sign off the open IAM row's wording: "capability read · resource dashboards" under "Proposed action" (the review fixes had "read dashboards", which for `iam-11` read "delete delete-all-audit-logs"), and under "Attributes" the list "classification low · role analyst · allowed roles analyst · tainted principal" (with "requires approval" when it holds). Every word but the seven labels is the battery's own value.
6. The VOID verdict in the one-click check is now in the fail colour, as the report under the paste box draws it. Say if ink for both verdicts is the wanted look.
7. At 768 px in Verdana the matrix is 2 px (support) and 9 px (IAM) wider than its region and scrolls inside it. Accept, or ask for tighter cells at that width.
8. Requests in the matrix now stay open until closed, so two can be read against each other and a press never moves its own button. With all twelve open the page is up to 20921 px tall at 375 px. Accept, or ask for a "close all" control.
9. Sign off the new sentence under the phone excerpt on `/verify`: "Each line is shown without its first 6 spaces." (the number is counted from the lines shown). The alternative that needs no sentence is to let the long lines wrap.
10. While a `/verify` check runs its four buttons are `aria-disabled` but look unchanged, because a look tied to a 10 ms check flashed for one frame in Firefox and WebKit. On a much slower device a press made mid-check would start nothing with no visible sign. Say if a delayed busy look (shown only when a check outlasts, say, 150 ms) is wanted.
11. An opened request's row can start below the fold when its button is at the bottom of the screen (see "Left as it is" above). Say if the page should scroll in that case.


**M2, final tree.** After the repair pass and the busy-look removal: the M2 spec gives 52 passed, 20 skipped, 0 failed across both projects (earlier counts in this section are from before those passes); `npm test` 984 in 117 files; the full end-to-end suite 1376 passed, 223 skipped, 0 failed; `make gates-all` 15 of 15 on the tree before the busy-look removal, which changed one selector, one attribute and one test. The request-row fix was measured once in WebKit and Firefox (0 px over 4032 activations); the committed tests run Chromium only, with scroll anchoring off.

## Release 8, M3 — the single-cell check on `/foundry` and the tick readout on `/proving-ground`

Base: Release 8 M2 at `5753c8a`. Two Labs pages gained controls; no existing sentence on either was rewritten, and nothing under `public/` changed. `foundry.html` changed in its body only (the static drawing and one caption sentence). The numbers below are of two kinds, and each is marked. **Asserted** figures are held by a committed test (`sampleFloorFault.test.ts`, `sampleFloorRoute.test.ts`, `tickState.test.ts`, `r8-m3-foundry-explorer.spec.ts`, `r8-m3-pg-tick.spec.ts`), run from the real modules in Node or from the rendered page with Playwright under the suite's own config. **One-off** figures were measured once in this pass with a script or probe that is not in the repository: the press-to-result timings, the Node cost of the two modules, the page-length and readout-height figures, the exact button sizes (the tests assert only "at least 44"), every "before" figure in the defects table, and the WebKit and Firefox runs, which used another project's Playwright build. Where the milestone plan quoted a figure, the measured one is beside it.

M3 was interrupted on 2026-11-18 and resumed on 2026-11-28. The resumed pass rebuilt nothing below; its own two sections, "Resumed pass: the `/reference-check` eyebrows" and "Resumed pass: the font check, committed", come last before "For the owner", and they touch a third page: `/reference-check`'s eyebrows are 12 px. [Close-out: and so is every other word in its main column; see "Close-out review fixes".]

### What was built

**`/foundry`: "Single-cell check".** The sample-floor drawing is now also a control. A visitor selects a cell and blocks one free cell at a time; the page then shows, for the floor as drawn:

| Row | What it is | Where it comes from |
|---|---|---|
| Blocked cell | "none", or the cell ("column 6, row 9") | the visitor's press |
| Oracle verdict | the verdict word; with a cell blocked, "so this cell is not a chokepoint" when it is still finish, "is a chokepoint" otherwise | `evaluateDrawnSite()` on the floor with that cell as a wall |
| Route | the move count, and whether the path is the unblocked floor's | the same call's `pathCells`, compared with the unblocked floor's |
| Single-cell sweep | how many of the remaining free cells flip the verdict when blocked as well | `analyzeFloorMargin()`: `criticalCells`, `sweptCells` |
| Disconnection margin | the budget-blind minimum cut, beside the unblocked floor's | `analyzeFloorMargin()`: `disconnectionMargin` |

`src/foundry/sampleFloorFault.ts` (`checkFloor`) makes those two calls and nothing else: it holds no pathfinder and no cut routine. The schematic reads the unblocked floor's route and label from it too. M1's helper `sampleFloorOracle()` is deleted, and its four unit tests (15 cells from the dock through the pick to the drop, the oracle's label and move count, equality with `evaluateDrawnSite`, never on a wall, hazard or human-only cell) now run on `checkFloor(sampleFloorMap(), null)`, the call the component makes. It runs once on mount for the unblocked floor and again inside each press handler (Block, Clear, Reset floor, Enter, Space); no blocked floor's result is stored ahead of its press. The drawing redraws from the same result: the blocked cell as a crossed tint square under the route, the oracle's route for that floor, and the stepper back on move 0. The label reads "In-browser single-cell fault and disconnection-margin check on the fixed 10 × 10 sample floor.", followed by "Select a cell, then block it: one candidate cell at a time. The unblocked floor is computed in this tab when the page loads; each blocked floor is computed when you press." (The first draft said "Each result is computed in this tab when you press.", which was not true of the rows shown on load.) The figure's note keeps "Synthetic sample floor, not a real deployment." A scope line under the rows repeats the page's existing margin wording (exact minimum cut, budget-blind, an upper bound, not the margin itself; static 4-connected grid, not a claim about any physical site). The words "safe" and "correct" appear nowhere in it; the report's `singleFailureSafe` field is not shown.

Only a free cell can be blocked. Selecting any other cell says why: the dock ("The route starts here, so the check does not block it."), the pick, the drop, a wall ("It is already blocked."), a hazard or the human-only cell ("The robot may not enter it already, so there is nothing to block."). Blocking a second cell clears the first. Without JavaScript the page shows the drawing and its caption, now ending "The route stepper and the single-cell check need JavaScript.", and no control or result.

**`/proving-ground`: Step, "Back to tick 0", a tick readout, and "Reset view".** Both playback views gained "Step" (one tick forward, paused) and "Back to tick 0" beside Play. Under each view a readout prints the tick the view is drawing:

- "Tick 7 of 22 · 2 of 3 items picked" (on the starter floor the count is 0 until tick 6, 2 from tick 6 and 3 from tick 9; asserted at every tick);
- one row per robot, four words and nothing else: its fleet (F1), the editor's code (AM1), its cell in the axes' own form (B4) and "carrying" or "empty";
- under the rows, in 3D only, one line for each robot the view draws off the plan or the editor (point 5 below);
- the planner's plan-wide check, and what the playback does not have.

`src/proving-ground/tickState.ts` reads these from the planner's plan (`timeline[t]`, `carryingAt[t]`, `itemPickTick`, `fullyDeconflicted`) and adds nothing. The 2D view passes the tick its grid draws. The 3D view passes the whole tick its last frame drew, so the words describe the picture; while it plays, robots are drawn between cells and the tick line is not announced. Switching between 2D and 3D opens the other view on the same tick. The 3D view also gained "Reset view", which returns the default framing after a drag.

### Where the plan and the code differ

1. **The cells the plan quotes are not on the real floor.** The plan describes candidate file 11's drawing. The page draws `sampleFloorMap()`, the floor the oracle scores (M1).

   | The plan says | The real sample floor (measured) |
   |---|---|
   | 92 free cells; "0 of 92 single cells block the route"; 14 moves; a 3-cell margin | All four hold: 92 swept, 0 critical, 14 moves through 15 cells, margin 3. |
   | A "detoured length" when a route cell such as (5,2) or (7,4) is blocked | Neither cell is on the route. No free cell, blocked alone, lengthens the route: 92 of 92 still finish in 14 moves. The 12 free cells on the route change the path; the other 80 do not. |
   | A row-5 obstacle line (5,5)..(7,5) | There is none. Hazards are at (5,6) and (6,6), the human-only cell at (7,3), walls at (2,3) and (9,8) (1-based). |
   | The margin shrinks as the gap cells (8,5), (9,5), (10,5) are blocked | Each of those leaves the margin at 3. The margin falls only for the dock's three free neighbours, (5,10), (6,9) and (7,10), and only to 2. Cells are blocked one at a time, so nothing accumulates. |

   The page therefore never says "detour" and never implies a longer route; the Route row says "14 moves, on a different path from the unblocked floor" or "on the same path".
2. **`floorMargin.ts` returns the size of the minimum cut, not its cells.** The page names no "cut cells" and highlights none. It also returns no route length; that comes from `evaluateDrawnSite().pathCells`.
3. **The playback has no reward and no collision count at tick level.** The plan asked for "Tick t · F1/F2/F3 coordinates · collisions · reward". A plan holds, per robot, a cell and a carrying flag at each tick, and for the whole plan `fullyDeconflicted` (the planner's own check that no two robots share or swap a cell). Reward exists only per robot type, from the oracle's episode, and does not depend on tick or placement. The readout shows what exists and says so: "The playback holds no per-tick collision count and no reward; the oracle scores each robot type once, under 03 · Inspect the result." Coordinates are per robot, not per fleet: the starter floor has 4 robots in 3 fleets.
4. **"Reset" is "Back to tick 0".** The 3D view also has "Reset view"; two buttons starting "Reset" side by side would read as one.
5. **Two places where 2D and 3D already draw different things.** A robot of type arm moves in 2D and is bolted to its start cell in 3D; with no robot placed, 3D draws one at the floor's start cell and 2D draws none. Each view's readout describes its own picture, and in 3D a line under the rows says so: "F2 AR1 · fixed arm, drawn at its start cell", or "F1 · no robot placed: 3D draws one at the start cell and plans one item for it" (until the close-out it ended at "start cell", which left the tick line's "0 of 1 item picked" unexplained beside the three item boxes drawn). The note is the same at every tick and has a line of its own; as first built it sat inside the Load cell, the one cell that wraps, beside a word that changes ("empty" to "carrying") when the robot picks, so the row could change height. The robot 3D draws on a floor with none placed has no editor code (the editor placed no robot and numbers robots from 1), so its Robot cell is a dash; as first built it read "AM0". One more difference shows on that floor: 3D plans the floor's one item for the robot it draws, so its tick line reads "0 of 1 item picked", while the scene still draws every fleet's item box (3 on the starter floor; the test counts the boxes on the floor as 3 less the picked count); 2D plans no robot and reads "Tick 0 of 0 · 0 of 3 items picked". M3 exposes these differences and does not remove them.

### The control pattern on `/foundry`, and why

A 10 × 10 grid of buttons would be 100 targets of 22 to 36 px, under the 44 × 44 rule the sweep asserts at 360, 375 and 430 px.

| Viewport | Drawing | One cell |
|---|---|---|
| 360 px | 246 px | 22.4 px |
| 375 px | 261 px | 23.7 px |
| 430 px | 316 px | 28.7 px |
| 768 px and wider | 400 px | 36.4 px |

So the cells are not buttons. The drawing carries one focusable ARIA grid (`role="grid"`, 100 `gridcell`s, each named with the selected-cell sentence, such as "Column 6, row 9: a free cell. It can be blocked.", `aria-activedescendant` on the selected one), and every action is a button of at least 44 × 44:

- **Keyboard.** One tab stop. Arrow keys move the selection, Home and End jump to the ends of a row, Enter or Space blocks or clears the selected free cell: the `/proving-ground` editor's keys and hint wording. Only handled keys are prevented. Focus alone selects nothing; the first key enters at column 1, row 1.
- **Touch and pointer.** A tap or click on a cell selects it and does nothing else. Because a 22 px cell is easy to miss, four arrow buttons ("Select the cell above" and so on) move the selection one cell; they also give a screen-reader user on a phone real buttons.
- **Buttons.** The four arrows, "Block this cell" / "Clear this cell" and "Reset floor" sit directly under the drawing, so the selection stays in sight on a phone. A button with nothing to do (an arrow at the floor's edge, Block on a cell that cannot be blocked) is `aria-disabled`, not `disabled`, and keeps focus.
- **Readout.** One `role="status"` line, read whole (`aria-atomic`), names the selected cell and what it is. Each `gridcell` is named with the same sentence ("Column 6, row 10: the dock. The route starts here, so the check does not block it."), so a keyboard user inside the grid hears the reason from the active cell; while focus is in the grid the line's `aria-live` is `off`, so an arrow key is announced once, not twice. From an arrow button, where focus stays on the button, the line is live.
- **Result.** The five rows come after the whole figure in reading order, so a press also updates one off-screen `role="status"` line made of the rows' own words ("Blocked column 6, row 9. Oracle verdict: finish, so this cell is not a chokepoint. Route: …"). It is the only way a screen reader hears the result of a press without going to look for it. Asserted equal to the visible rows for all 92 cells.

The cells are a selection shortcut of the measured size, not a tap target the rule covers; nothing can be done by tapping a cell that the 44 × 44 buttons cannot do. Stated here so nobody reads the sweep's "0 targets under 44 × 44" as covering them.

### The four defects carried from M1

The "Before" column is one-off: measured on the M2 tree in this pass, with no committed test (the tree no longer has those defects to measure). The "After" column is asserted, except the 3D slab figure, which is one-off; the test asserts that "Reset view" returns the first frame's boxes.

| Defect | Before (M2 tree) | After |
|---|---|---|
| The figure grows when the route finishes, moving the page below | 52 px at 360 and 375 px, 23 px at 430, 0 at 768, 29 px at 960, 1280 and 1919 | 0 at all seven widths |
| In-cell labels too small on a phone | DOCK, PICK, DROP: 5.59 px at 360, 5.93 at 375, 7.18 at 430, 9.09 from 768. "!" and "H": 7.27, 7.71, 9.34, 11.82 | The three words are in the legend (13 px). "!" and "H": 12.3, 13.05, 15.8 and 20 px |
| The AMR ring overlaps other marks | A ring of radius 18: put back for one run of the new check, 36 of its pixels covered the route line at move 0 (drawn at one pixel a unit). M1 recorded it over the arrowhead at move 14; the check stops at its first failure, so that was not measured again | Four corner marks: 0 pixels over the dot, the route line, the arrowhead, the cell border or the selection outline, at move 0 and move 14 |
| A drag on the 3D view cuts the floor's near corner, with no way back | After a 150 px drag at 1280 × 800 the slab's box ends at 1.0074 of the canvas's height (past its bottom edge) | "Reset view" (at least 44 × 44) restores the first frame's slab box, scene box and corners character for character |

How the growth was removed, since it is the pattern used throughout this pass:
- The stepper's status has a line of its own, one line high, whether or not it carries " · finish".
- A button whose label changes carries its longest label a second time, unseen and zero-height (`data-longest`, drawn by `::after` with empty alternative text), so its width never changes. "Block this cell" and "Clear this cell" are within 1.5 px of each other and which is wider depends on the font, so that button holds both. The accessible names are unchanged: every test finds these buttons by exact name.
- A line whose text changes (the selected-cell readout, each result row) shares a grid cell with every form it can take on this floor, unseen, so it keeps the height of its tallest form in any font. The unseen forms are not text: each is an empty element whose words CSS draws from a `data-size` attribute with empty alternative text, the mechanism `data-longest` uses. As first built they were hidden text nodes, which put sentences for states no module had returned into the page's text, among them an "escalate, so this cell is a chokepoint" row made from a hand-built result. That form is dropped (no single block on this floor leaves finish; a unit test pins 92 of 92), and a test asserts that the figure's and the rows' text holds none of the other forms.
- A button with nothing to do (`aria-disabled`) does not lift under the pointer. The rule that says so needed `.fdy` in front: without it `.fdy-btn:hover:not(:disabled)`, later in the sheet with the same weight, won, and an edge arrow rose 1 px with a shadow. Asserted on Block and on two edge arrows. The lift itself is now given only to a pointer that can hover (`@media (hover: hover)`); see "Repair after the render check" below.
- The first no-shift run found a 1.5 px change this way ("Block" to "Clear") and, on `/proving-ground`, a 0.02 px one: the speed label was two text nodes and shaped differently from its held copy. Both are fixed; the label is now one string.

### Measured: the modules

`sampleFloorFault.test.ts` runs `checkFloor` against direct calls of `evaluateDrawnSite` and `analyzeFloorMargin` for the unblocked floor and all 92 cells, and pins the figures in the table above. `r8-m3-foundry-explorer.spec.ts` blocks each of the 92 cells in the browser and compares the words on the page and the 15 dots and route line in the SVG with the same two modules run in Node.

One-off, not held by a test: time from a press of "Block this cell" to the result, ten presses each, on a 375 px page:

| CPU | Handler returned | Next painted frame |
|---|---|---|
| unthrottled | 6.6 to 15.2 ms | at most 42.8 ms |
| 4× slower | 39.1 to 57.8 ms | at most 71.4 ms |
| 6× slower | 69.9 to 89.1 ms | at most 106.4 ms |

### Measured: layout

- **Controls.** Every control in the figure is at least 44 × 44 at all seven widths: the grid (223.7 px square at 360 px), the four arrows (44 × 44) and the labelled buttons (44 px tall). On `/proving-ground` the 2D buttons measured 47.6 px tall and at least 67.3 px wide, and the 3D buttons at least 45.6 px tall (one-off; the tests assert at least 44 × 44).
- **Text.** The smallest text in the figure and the check is 13 px; in the drawing, 12.3 px at 360 px. The smallest in the tick readout is 13 px. No readout cell or line is clipped at any of the seven widths. (The first render at 360 px clipped the Load column to "e…" and overflowed the tick line by 10 px; the columns were narrowed and on screens up to 520 px the tick line's two halves stack by a media query, never by how wide the digits are.)
- **Nothing moves.** With `* { overflow-anchor: none }`, at 360, 375, 430, 768, 960, 1280 and 1919 px:
  - `/foundry`: the figure, the check's rows, every button, the links under them and the page's length are identical (to 0.01 px) after Play, the finishing move, "Back to move 0", selecting each kind of cell and the far corner, three blocks (on the route, off it, one that lowers the margin), Clear and Reset floor.
  - `/proving-ground`: every control, the readout and its lines, the two parts of the tick line, the 3D progress track and its label, the legend, the note under the stage and the page's length are identical through all 23 ticks of the starter plan in 2D (tick 0, then 22 Steps to tick 22; ticks pass from one digit to two), and in 3D through Play, Pause, the three speeds, eleven Steps, "Reset view", "Back to tick 0" and the finished state ("Replay").
  - Shorter versions of the same sequences were run once in WebKit 26.6 and Firefox 155.0 with a standalone script (on `/proving-ground`, a sample of the 2D ticks and the 3D presses in real time): the largest change in any box was 0.000 px at all seven widths on both pages. The script is not in the repository, and the committed tests run Chromium only. Both the script and the committed check of that pass measured the tick line as one full-width paragraph and the progress row as one box, so neither saw the two faults inside them that the render check later found (below); the parts are now measured.
- **Page length (one-off; no test holds it).** On the final tree `/foundry` is 8011 px long at 360 px, 7726 at 375, 7041 at 430, 5024 at 768, 4369 at 960 and 4379 at 1280 and 1919. The M2 tree measured 7007 at 360 and 4170 at 1280 and 1919, so the page is 1004 px longer at 360 px and 209 px longer from 1280. The first build measured 960 px longer at 360, 940 at 375, 874 at 430, 533 at 768 and 208 at 960; the label's corrected second sentence then added two lines (44 px) at 360 px and none at 1280, and the other four widths were not measured against the M2 tree again. The tick readout, with the starter floor's four robots, is 245 px tall from 768 px, 306 px at 430 and 326 px at 375 and 360 (347 px in 3D at 360, where the planner line wraps once more). An earlier draft of this record gave 285, 305 and 326, measured before the tick line's two halves were stacked on phones. Its height was measured with four robots only; it has one row per robot, and in 3D one more line for each arm or for a floor with no robot placed.
- **Sideways scroll.** 0 on both pages at all seven widths.

### Measured: the readout against the picture

`r8-m3-pg-tick.spec.ts` holds the readout three ways.
- **To the plan.** `planMultiAgent` is run in Node on the starter floor (4 robots, 3 items, ticks 0 to 22). In 2D every tick's rows and picked count equal the plan's; in 3D the first twelve do, and the tick a Pause lands on.
- **To the picture, 2D.** At every tick the robot cells and carried boxes the grid draws, named from the grid's own axis labels, equal the readout's rows, and the picked and waiting item marks equal its count (a robot standing on an item's cell is drawn in place of the item's mark).
- **To the picture, 3D.** After each frame the scene publishes what it drew, read back from its own objects and not from the plan: the tick, the cell each robot's group stands on, whether each cargo mesh is shown and how many item boxes are on the floor. After each of twelve Steps, after a Pause made while a robot was between two cells, and after "Back to tick 0", every robot stands on a whole cell and the readout equals those values.
- **Across views.** Three Steps in 3D, switch to 2D: the same words and the same cells. One Step in 2D, switch back: 3D draws that tick.
- **Where 2D and 3D differ.** Both floors of point 5 are built through the editor (the Robot tool with the AR placement type tapped on the humanoid; the Erase tool on all four robots). With an arm, 3D's row keeps the start cell (C2) while its load flips from "empty" to "carrying" at tick 7 with the cargo mesh, the note under the table is the same at every tick, and 2D's row for the same robot is the plan's moving cell with no note. With no robot placed, 3D's one row reads "F1 — A5 empty" with its note, follows the robot the scene draws through its pick at tick 9, and 2D reads "No robot is placed on this floor." At the seven widths, with scroll anchoring off, nothing in the stage moves as either robot's load word changes.
- **A robot at rest faces the way it last moved.** After each of the twelve Steps, and after the Pause, every robot's turn (published by the scene from its own group) is the direction of the last move in its timeline, or its load-time facing if it has not moved. Before this repair a view that was only stepped never turned a robot.
- **With the canvas out of view.** Scrolled to the foot of the page, three presses of Step move the readout to ticks 1, 2 and 3, one a press, and the scene draws each; "Back to tick 0" returns 0; back in view, the readout is the picture. Before this repair a press off screen changed nothing a visitor could see and the presses were added up into one jump on return, because the readout's tick was set only by a frame and frames were held while the canvas was out of view. A press of Step, "Back to tick 0", Pause, Replay or "Reset view" now draws its one frame wherever the canvas is, so the progress line under the buttons stays true as well; playing still holds while out of view.
- **Copyable and still.** No element of the readout has `user-select: none`; selecting it yields its words; its numerals are tabular; read twice five seconds apart while paused, it is the same.

A Step draws exactly 1 frame (asserted as equal to 1, in both projects), and the paused view then draws 0 in 60 s. Stepping never moves the camera: the slab's box is unchanged. `r6-p4-pg-3d.spec.ts` is unchanged and passes.

"Reset view", measured on a canvas that kept its size (the figures are one-off; the test asserts that the three published boxes after the reset equal the first frame's, character for character):

| Viewport (canvas) | Slab box on load | After a 150 px drag | After "Reset view" |
|---|---|---|---|
| 1280 × 800 (1112 × 654) | 0.2081 0.1890 0.7896 0.9090 | 0.2617 0.1879 0.8458 1.0074 | 0.2081 0.1890 0.7896 0.9090 |
| 375 × 812 (283 × 283) | 0.0605 0.2217 0.9366 0.8548 | 0.0901 0.2887 0.9843 0.9219 | 0.0605 0.2217 0.9366 0.8548 |

The scene's box returns too (0.182 0.079 0.818 0.921 and 0.025 0.135 0.975 0.865), inside the 2.5% margin. After a reset the view counts as untouched again, so a canvas of a new shape re-frames it; after a drag alone it keeps the visitor's view, as before.

### What changed in behaviour, beyond the additions

- **3D Pause rests on a whole tick.** A robot caught between two cells goes back to the cell it left (up to one cell), so the paused picture is the tick the readout names. Before, it stopped where it was.
- **3D Replay starts with every robot facing as on load.** "Back to tick 0" has to return the first picture, and Replay shares its code; before, robots kept their last heading until they next moved.
- **A paused 3D robot faces along its last move.** While playing, a robot still eases into each turn. On any paused frame (after a Step, a Pause, or the last tick) it is turned straight to the direction of the last move it made, so the paused picture depends on the tick alone and not on how the view got there: paused before its first move it faces as on load, and a paused arm stops its sweep at rest. [Close-out: both of those were not so before the review fixes; see "Close-out review fixes".]
- **A press draws its frame with the 3D canvas out of view.** One frame a press, as in view; nothing is drawn without a press, and playing still holds off screen.
- **The tick is carried across the 2D/3D switch** once a view has shown a tick other than its default (by a press, by playing, or by a changed floor after one). An untouched view is not carried: under reduced motion the 2D view still opens on its last tick and the 3D view on its first.
- **The schematic's AMR mark and cell labels**, as in the table above. The legend now reads "Hazard (!)" and "Human-only (H)", and has entries for the blocked cell, the selection and the AMR.

### Gates for this pass

All runs were local, on macOS. Nothing was committed, pushed or deployed. No file under `public/trust/` or `public/proof/` was rewritten, so none was restored.

The figures in this list are from the first build of M3; "Review fixes" below gives the same gates on the final tree.

- `npm test`: 1005 unit tests in 119 files, all passing (984 plus 15 in `sampleFloorFault.test.ts`, 5 in `tickState.test.ts` and 1 more in `sampleFloorRoute.test.ts`; one assertion there changed, because the drawing no longer contains the word DOCK).
- `npx tsc --noEmit -p tsconfig.app.json`, `npx tsc -b`, `npx eslint . --max-warnings=0`, `css-version-lint` and `npm run reachability`: clean.
- `node scripts/honesty-lint.mjs`: clean; 21 served pages, 195 React copy files, 65 launch contracts.
- The 36 end-to-end specs that name `/foundry` or `/proving-ground`, both projects: **891 passed, 146 skipped, 0 failed**. Among them: `r8-m3-foundry-explorer` 24 passed (8 skipped), `r8-m3-pg-tick` 21 (7), `r8-release` 19 (3), `r6-p4-tap-targets` 112 (112), `r6-p4-pg-3d` 29 (1), `motion` 26, `pass2-p3-pg-playback` 12. The skips are tests that set their own viewport and run in one project, and the wheel test on the touch project. No 3D test skipped for want of WebGL. `r8-release.spec.ts` and `r6-p4-pg-3d.spec.ts` are unchanged.
- **Font check in both fallback fonts**, by the method under "Font check in both fallback fonts" above (a second dev server that adds the one font rule to every page; DejaVu Sans registered from its bytes), on the seven specs just named, both projects: Verdana **243 passed, 131 skipped, 0 failed**; DejaVu Sans **243 passed, 131 skipped, 0 failed**. A probe confirmed each font was the one rendered (a 30-character sample is 244.5 px in Avenir Next, 270.4 in Verdana and 268.5 in DejaVu Sans). The two temporary config files were removed afterwards; one attribute that nothing reads was removed from the readout after these runs.
- **WebKit and Firefox.** The suite's Playwright has neither browser installed, and none was downloaded. The no-shift sequences were run with another Playwright build already on this machine (WebKit 26.6, Firefox 155.0), as described under "Measured: layout".
- One-off, not held by a test: the two modules cost, in Node on an idle machine, 10.4 ms for the first `checkFloor`, then 337 to 350 ms for all 92 cells (about 3.7 ms each).
- A mutation check on one new test: with the old ring put back, the mark-overlap test fails (36 pixels at move 0); with the corner marks it passes.
- `make gates-all` and the whole of `npm run test:e2e` were not run in this pass; they are the milestone's last gate.

### Review fixes

A review of M3 raised eighteen points, sixteen once three reports of one defect are merged. All sixteen were checked against the code and acted on; none was rejected. What changed is in the sections above; in short:

- **Tick readout.** A view's note on a robot has a line of its own under the table, and the Load cell is one word. With the note put back inside the cell for one run, the new check found the note's own box moving at the tick the arm picks at six of the seven widths (11.3 px sideways from 768 px; its width changed by 0.16 px at 360 px and 0.06 px at 430 px; nothing at 375 px). No row changed height at those widths in Avenir Next; the wrapping cell did not rule that out at another width or in another font. The robot 3D draws on a floor with none placed shows a dash, not "AM0". Both floors are now built through the editor in the browser tests.
- **3D playback.** A press draws its frame with the canvas out of view; a paused robot faces along its last move. With the at-rest turn disabled for one run, the Step test failed ("robot 2 faces 0, its last move was towards 3.142"). The one-frame-a-Step claim is asserted as exactly 1.
- **`/foundry` check.** The result of a press is given to a screen reader as one off-screen status line; an arrow key in the grid is announced once; the unseen copies that hold each line's height are no longer text, and the hand-built "escalate" row is gone; the label's second sentence says when each result is computed; an unavailable button no longer lifts under the pointer; the label's heading inherits the page's font stack (`'Avenir Next', Avenir, system-ui, sans-serif`, read from the rendered page) in place of a stack without `system-ui`.
- **Code.** `sampleFloorOracle()` is deleted and its tests run on the call the component makes. `freeCells` moved into the test file that used it, `kindWord` is gone (each grid cell is named with the selected-cell sentence, `cellLine`, which now lives in `sampleFloorFault.ts` beside `where`), and one nullable `same` serves all three files.
- **This record.** The tick-line example, the tick count, the readout's heights and the page lengths are corrected to what the final tree gives, and each figure is marked asserted or one-off.

Gates on the final tree, local, macOS; nothing committed, pushed or deployed, and no file under `public/trust/` or `public/proof/` was rewritten:

- `npm test`: 1005 unit tests in 119 files, all passing (the count is unchanged: the four route tests moved to `checkFloor`, none was added or removed).
- `npx tsc --noEmit -p tsconfig.app.json`, `npx tsc -b`, `npx eslint . --max-warnings=0`, `npm run css:version` and `npm run reachability`: clean.
- `node scripts/honesty-lint.mjs`: clean; 21 served pages, 195 React copy files, 65 launch contracts.
- The 36 end-to-end specs that name `/foundry` or `/proving-ground`, both projects: **905 passed, 154 skipped, 0 failed**. Among them: `r8-m3-pg-tick` 34 passed (14 skipped), `r8-m3-foundry-explorer` 25 (9), `r8-release` 19 (3), `r6-p4-tap-targets` 112 (112), `r6-p4-pg-3d` 29 (1), `motion` 26, `pass2-p3-pg-playback` 12. Every new test was first run against the tree before its fix and failed there. `r8-release.spec.ts` and `r6-p4-pg-3d.spec.ts` are unchanged.
- Not repeated on the final tree: the font check in the two fallback fonts and the WebKit and Firefox runs. Both were made on the first build, before these fixes. `make gates-all` and the whole of `npm run test:e2e` were not run; they are the milestone's last gate. (The font check has since been run on later trees, and on the final one with the committed command: "Resumed pass: the font check, committed", below.)

### Repair after the full gate run: the editor's readout on phones

The full gate run failed one M3 test in the font check, at 360 and 375 px in Verdana and in DejaVu Sans: after the four robots are erased in the editor, the first press of the 3D Step button did nothing. The cause is older than M3 and is in the site font too; the M3 test is what found it.

- **Cause.** Under the editor's grid a readout says what the cell a visitor is on holds and what a tap would do, and another sentence at rest. Its box was held at three lines (72 px, `min-height: 4.8em`). From 768 px no sentence on the starter floor passes three lines in any of the three fonts. On a phone the sentences run from two lines to six. When a control below the grid is pressed, focus leaves the cell, the readout goes back to its sentence at rest, and if the two differ in height everything under the grid moves between press and release. In Verdana at 360 px the Erase tool's sentence on an empty cell is three lines and the one at rest is four: the Step button moved 24 px and the release missed it.
- **Measured before the fix (one-off).** 1,744 sentences were read from the starter floor (every cell, with each of the seven tools and, under the Robot tool, each of the ten types, and the sentence at rest for each) and set in the readout at each width. Lines taken, fewest to most, and how many pass three:

| Width (readout) | Avenir Next | Verdana | DejaVu Sans |
|---|---|---|---|
| 360 px (244 px) | 2 to 6; 464 pass three | 2 to 6; 808 | 2 to 6; 803 |
| 375 px (259 px) | 2 to 5; 264 | 2 to 6; 593 | 2 to 6; 579 |
| 430 px (314 px) | 2 to 4; 46 | 2 to 5; 198 | 2 to 4; 188 |
| 768, 960, 1280, 1919 px | at most 3; none | at most 3; none | at most 3; none |

  So in the site font, too: at 360 px with the Robot tool (humanoid) the readout was 96 px at rest and 72 px on cell A1, and the page was 24 px shorter while a visitor was on that cell. That is the first thing the new test below reported on the tree before the fix.
- **Fix.** The readout now shares one grid cell with the sentence of every cell on the floor as it stands with the tool in hand, and the one at rest, each unseen, so its box is as tall as the tallest of them in whatever font renders, and never under three lines. It is the mechanism `/foundry`'s check uses (`.fdy-reserve__ghost`): each unseen sentence is an empty element whose words CSS draws from `data-size` with empty alternative text, so none is text in the page, and each is built by the code that builds the sentence shown (`applyTool` on that cell), not typed. On the 12 × 9 starter floor that is 109 empty elements; on the largest floor, 12 × 12, 145. No sentence a visitor reads changed. `ReflectAlign.tsx` (a new `GridReadout` component in it) and three rules in `product-workspace.css` changed.
- **What it holds, and what it does not.** With a tool in hand, moving over the grid by pointer or keyboard, and pressing anything below the grid, changes no height. The held height belongs to the floor and the tool: choosing another tool, robot type or fleet, or editing the floor, can change it. Those controls are above the readout and do not move; what is under the readout does (and a press on the Robot tool already opens the type chips above the grid). At 360 px in Avenir Next the held height on the starter floor runs from 72 px with the Erase tool to 144 px with the Robot tool set to autonomous forklift; with the tool the page opens on (Robot, AMR) it is 96 px.
- **Measured after (one-off), with the tool the page opens on.** The readout's row, and the page's length:

| Width | Avenir Next | Verdana | DejaVu Sans |
|---|---|---|---|
| 360 px | 96 px, as before; page the same | 96 to 120 px; page 24 px longer | 96 to 120 px; 24 px longer |
| 375 px | 72 to 96 px; page 24 px longer (12,857 to 12,881) | 96 px, as before | 96 px, as before |
| 430 px | 72 to 96 px; 24 px longer (11,793 to 11,817) | 72 to 96 px; 24 px longer | 72 to 96 px; 24 px longer |
| 768, 960, 1280, 1919 px | 72 px, as before; page the same | 72 px; the same | 72 px; the same |

- **Test (asserted).** `r8-m3-pg-tick.spec.ts` gained one test at each of 360, 375 and 430 px. With each of the seven tools, and under the Robot tool each of the ten types, it walks all 108 cells by keyboard and holds the readout row's height, the place of the type panel and of the playback stage, and the page's length to their values at rest; then, from a cell whose sentence takes more or fewer lines than the one at rest, it presses the 2D Step button in two halves, holds the controls' place and the scroll between press and release, and requires the tick to advance by one. It also requires that the sentences are not all one length at that width. On the tree before the fix it failed at all three widths in the site font. The test makes the page's scrolling instant: the page scrolls smoothly, and Playwright placed the pointer while a scroll of several thousand pixels was still running (the page went on 667 px after `hover()` returned). Nothing the test holds depends on how the page scrolls.
- **Gates for this repair**, local, macOS; nothing committed, pushed or deployed, and no file under `public/trust/` or `public/proof/` was rewritten.
  - `npm test`: 1005 unit tests in 119 files, all passing. `npx tsc --noEmit -p tsconfig.app.json`, `npx eslint . --max-warnings=0` and `npm run css:version`: clean. `node scripts/honesty-lint.mjs`: clean; 21 served pages, 195 React copy files, 65 launch contracts.
  - Font check, by the method above, on the seven specs named under "Gates for this pass", both projects: Verdana **260 passed, 142 skipped, 0 failed**; DejaVu Sans **260 passed, 142 skipped, 0 failed**. `r8-m3-pg-tick` alone: 37 passed, 17 skipped in each font, the two tests that failed among them. The five specs of the editor (`r6-p4-pg-layout`, `pass2-p3-pg-layout`, `proving-ground-resize`, `proving-ground-map`, `proving-ground-fallback-type`), which the font check had not included: 92 passed, 0 failed in each font.
  - Site font: the 28 specs that name `/proving-ground` or the readout, both projects: **778 passed, 142 skipped, 0 failed**. `r6-p4-pg-3d.spec.ts` is unchanged.
  - Not run in this repair: WebKit and Firefox, `make gates-all` and the whole of `npm run test:e2e`.

### Repair after the render check: four small faults

An independent render check of M3 found four faults, none of which moved anything below a control. Each was reproduced first, and each now has an assertion that failed on the tree before its fix.

| Fault | Before (measured) | After (measured) |
|---|---|---|
| The second half of the tick line moves when the tick gains a digit | "Tick 9 of 22" is 79.41 px wide and "Tick 10 of 22" 88.45 px: the dot and "3 of 3 items picked" moved 9.04 px right (Chromium, read at 1280 and 1919 px) | The tick count is 88.45 px wide at every tick (88.15 px in Firefox); the dot and the second half do not move |
| The 3D progress track changes length when its label changes | Starter floor, at the last delivery: label 158.06 to 164.05 px, track 5.99 px shorter (read at 360 and 1280 px). With one item walled in, the label gains " · 1 not reached in this plan": 158.06 to 354.22 px at 1280 px (track 913.94 to 717.78 px); at 360 px the track went to 0 and the label was cut off at the row's edge | Label and track keep one box from the first frame: 164.05 px on the starter floor, 354.22 px on the walled-in floor from 768 px. At 360 px the walled-in label has a line of its own under a 240 px track |
| A tapped `/foundry` button stays 1 px up on a touch screen | After a tap, Block was 1 px higher with the hover shadow (the suite's touch project) | No transform, no shadow, 0 px, on Block, an arrow, Reset floor and Step |
| The figure's buttons use a font stack without `system-ui` | `"Avenir Next", Avenir, sans-serif` | The page's stack, `"Avenir Next", Avenir, system-ui, sans-serif` |

- **Tick line.** Cause: the tick count was an ordinary inline span, so the text after it sat wherever the digits ended. It now carries its last tick's wording ("Tick 22 of 22") a second time, unseen and zero-height (`data-longest`, as the buttons do), and keeps that width. With tabular numerals that is its widest wording. The words a visitor reads, selects or copies are unchanged.
- **Progress row.** Cause: the label is as wide as its words, and the track takes what is left. The label now shares one grid cell with unseen copies of its two widest wordings (the last one, and the count before it), so it has one width and one height for the whole run; the copies are CSS content with empty alternative text, set from the plan's own counts when the scene is built. Where the held label would leave the track under 48 px, the label takes a line of its own; that depends on the held size and the screen, never on the tick. On the starter floor the row looks as it did. On a phone with an item no route reaches, the row is 83 px tall in place of 45 px for the whole run, and the sentence is no longer cut off. The sentence builder is one function, used for the words shown and for the held copies.
- **Hover lift.** Cause: `.fdy-btn:hover` applied on every device, and a touch screen keeps `:hover` on the last element tapped. The lift and its shadow are now inside `@media (hover: hover)`. This is the rule every `/foundry` button shares, so it holds for all of them. Under a mouse the lift is unchanged (a button that can act rises 1 px while the pointer is over it; the earlier test still asserts both halves). A laptop with a touch screen reports a hovering pointer and can still show the lift after a tap.
- **Font.** Cause: the figure's buttons took `.fdy-btn`'s older `font` shorthand. They now inherit the family from the page (`font-family: inherit`), so they cannot differ from it. `.fdy-btn` itself and nine other older rules in `foundry.css` still name the stack without `system-ui`; they predate M3 and are not changed here.
- **Tests (asserted).** In `r8-m3-pg-tick.spec.ts` the layout helper now also measures each part of the tick line, the progress track and the progress label, and skips an element that is not drawn (the dot, where the two parts stack). Seven new tests, one a width, wall in one item through the editor, play the 3D run to its end and hold the same layout while the label gains " · 1 not reached in this plan"; they also require the label to be inside its row and the track to be at least 48 px. In `r8-m3-foundry-explorer.spec.ts`: a touch-project test taps four buttons and requires no transform, no shadow and 0 px; another requires every button in the figure to have the page's font family. Fail-first runs: the extended helper failed at tick 10 on the tree before the fix; with the six progress rules removed for one run it failed at the finished state and the walled-in test failed at 360 and 1280 px; the tap test read -1 px; the font test read the old stack.
- **Other engines and fonts (one-off; the scripts are not in the repository).** All 23 ticks stepped in 3D on the starter floor and on the walled-in floor at 360, 768 and 1280 px, measuring the tick count, the second half, the progress track, label and row: one layout throughout in Chromium 149, WebKit 26.6 and Firefox 155.0 (the suite's Playwright has neither of the last two; the builds already on this machine were started by path, and nothing was downloaded), and in Chromium with Verdana forced. Under touch emulation the tapped Block and Step buttons measured 0 px with no transform in the same three engines. The tick count's hold is exact where the font's digits share one width, which `tabular-nums` asks for and Avenir Next and Verdana gave in the runs above (DejaVu Sans was not measured in this repair). Georgia, which is in no stack on the site and has no such digits, was forced once to find the limit: the tick count took two widths 1.05 px apart (a tick whose digits are wider than "22"), so the second half moved 1.05 px from 768 px; the progress track, label and row still held.
- **Seen on the way, not changed.** The progress label's own rule in `App.css` (`font: 600 11.5px/1 inherit`) is not valid CSS and is dropped by the browser, so the label has rendered at the page's 16 px regular since before M3; the measurements above are of that. `.fdy-btn--primary:hover` still darkens a tapped primary button on a touch screen until something else is tapped (a colour, not a movement). The same fault on the `/proving-ground` playback buttons was not seen in this repair; it was found and repaired later ("Repair after the second render check", below).
- **Gates for this repair**, local, macOS; nothing committed, pushed or deployed, and no file under `public/trust/` or `public/proof/` was rewritten.
  - `npm test`: 1005 unit tests in 119 files, all passing (no unit test was added: the changes are style rules, one held attribute and one sentence builder moved inside the 3D view, and the browser tests hold them). `npx tsc --noEmit -p tsconfig.app.json`, `npx tsc -b`, `npx eslint . --max-warnings=0`, `npm run css:version` and `npm run reachability`: clean. `node scripts/honesty-lint.mjs`: clean; 21 served pages, 195 React copy files, 65 launch contracts.
  - The 36 end-to-end specs that name `/foundry`, `/proving-ground` or the readout, both projects: **918 passed, 165 skipped, 0 failed**. `r8-m3-pg-tick` alone: 44 passed, 24 skipped. `r8-m3-foundry-explorer` alone: 28 passed, 10 skipped. `r8-release.spec.ts` and `r6-p4-pg-3d.spec.ts` are unchanged.
  - Not run in this repair: the font check with the suite's second dev server (Verdana was checked by the one-off script above, DejaVu Sans not at all), `make gates-all` and the whole of `npm run test:e2e`. The font check was run on this tree afterwards; the next section has it.

### Repair after the second full gate run: the font check and a declared-family test

The full gate run after the render repair had one failure, in the font check only: "M3: the figure's buttons use the page's font stack" (`r8-m3-foundry-explorer.spec.ts`), in both projects and in both fonts. No page, stylesheet or component changed in this repair; two test files and this record did.

- **Reproduced.** That one test, on the font check's server with nothing left out: 2 failed of 2 in each font. It expects the page's family to begin `"Avenir Next", Avenir, system-ui` and read `Verdana, sans-serif` in the Verdana run and `"DejaVu Sans", sans-serif` in the DejaVu Sans run.
- **Cause.** The font check's own rule (`*:not(.ev__badge) { font-family: … !important }`) replaces the family this test reads, on the page and on every button, so the test fails there by construction. It is the case recorded for the `.ev__badge` test under "Font check in both fallback fonts", with one difference: there one element could be left out of the rule; here the family read is the page's own, and leaving the page and the buttons out of the rule would take the fallback font off the figure the check is there to measure. The test added in the render repair was run in the site font only, and the font check was not repeated in that repair, so the method had never met it. It is not a layout result and not a fault on the page: the declared family is the same on every platform.
- **Change.** The test is tagged `@declared-font`, with a comment saying why, and the font check leaves tagged tests out (the method's new line above). No assertion changed, and the suite's own config does not filter on the tag: the test still runs, and passes, in both projects in the site font. If the font check becomes a committed harness, the `.ev__badge` test can take the same tag and the rule can lose its exception; `pass2-p2-proof.spec.ts` is not changed here. (It became one when M3 resumed and kept the exception, because the rule is recorded with it.)
- **A second fault, found by this repair's first font-check run.** One other M3 test failed once in the first Verdana run on this tree (384 passed, 1 failed): "M3: at 1280 px nothing moves in 3D as an arm picks, or as the robot drawn on a floor with none placed picks" (`r8-m3-pg-tick.spec.ts`), with "Element is not attached to the DOM" while bringing the 3D canvas into view after the four robots were erased. It is a fault in the test, not on the page, and not a font result.
  - **Cause.** The test erases the robots with the 3D view open and waited only for the editor's cell to show each erase. The page's copy of the floor follows in a later task, and the 3D view then rebuilds its scene on a new canvas. A step that found the canvas in that moment held one that was then removed.
  - **Measured (one-off, site font, 1280 px, 24 erases in six page loads).** With 3D open, the old canvas was removed 16.4 to 49.0 ms after the editor's cell showed the erase, and in 1 of the 24 a check made as soon as the cell showed it still found the old canvas attached. With 2D showing (the order every other use of the erase helper has, before 3D is opened), the playback stage changed 7.6 to 35.9 ms after the cell, and 0 of 24 checks found it unchanged. Repeating the test did not reproduce the failure (8 times at each of the seven widths, 56 passed), so the measurement is the evidence, not a rerun.
  - **Fix.** The spec's erase helper now waits, after each erase made with the 3D view open, for the canvas it found before the click to be gone and for one canvas to be there. With no 3D canvas on the page it does what it did. No assertion was removed or loosened.
- **Gates for this repair**, local, macOS; nothing committed, pushed or deployed, and no file under `public/trust/` or `public/proof/` was rewritten.
  - Font check, by the method above with the tagged test left out, both projects, on fourteen specs (`r6-p2-walkthrough`, `r7-home-walkthrough`, `r8-m3-foundry-explorer`, `r8-m3-pg-tick`, `r8-release`, `r6-p4-tap-targets`, `r6-p4-pg-3d`, `motion`, `pass2-p3-pg-playback`, `r6-p4-pg-layout`, `pass2-p3-pg-layout`, `proving-ground-resize`, `proving-ground-map`, `proving-ground-fallback-type`), after both changes: Verdana 548 tests, **385 passed, 163 skipped, 0 failed**; DejaVu Sans 548 tests, **385 passed, 163 skipped, 0 failed**. A probe confirmed the font rendered on `/`, `/foundry` and `/proving-ground`: one 30-character sample is 233.0 px in Avenir Next, 259.1 px in Verdana and 256.1 px in DejaVu Sans, with the four DejaVu Sans faces loaded.
  - Site font, the same fourteen specs under the suite's own config: 550 tests, **387 passed, 163 skipped, 0 failed**, the tagged test among the passes in both projects. The two tests that use the erase helper, 8 times each on the desktop project (one at seven widths, one at the project's own): 64 passed.
  - `npm test`: 1005 unit tests in 119 files, all passing. `npx tsc --noEmit -p tsconfig.app.json`, `npx tsc -b` and `npx eslint . --max-warnings=0`: clean. `node scripts/honesty-lint.mjs`: clean; 21 served pages, 195 React copy files, 65 launch contracts.
  - The font-check config and its server wrapper are temporary files outside the repository, as before; the two dependency caches the check's servers made under `node_modules` were removed. (True of that repair. When M3 resumed on 2026-11-28 one such cache, `apps/origin-web/node_modules/.vite-fontcheck-verdana`, dated 2026-11-18 14:04, was still on disk; it was deleted then. It is git-ignored and was never part of the tree.)
  - Not run in this repair: WebKit and Firefox, `make gates-all` and the whole of `npm run test:e2e`.

### Repair after the second render check: a tapped playback button, the stage's eyebrow, one version number

A second render check, of the tree as repaired above, reported three minor things. All three were reproduced. The first two are older than M3 and reach M3's buttons and M3's section.

| Reported | Measured before | After |
|---|---|---|
| On a touch screen a tapped playback button keeps its hover look, which reads as a selected state | 360 px, touch, no hovering pointer, 1 s after the tap, the same in Chromium 149, WebKit 26.6 and Firefox 155.0. 3D Step, Reset view and the speed button: background `#fff` to `#edf1e7`, border `#c9d2c2` to `#2b523b`. 3D Play: fill and border `#2b523b` to `#203f2d`. 2D Step and Play: background `#edf1e7` to `#fff`, border `#dfe4d8` to `#2b523b`, and the larger shadow. 2D Back to tick 0, which has nothing to do once tapped: background `#fff`, border `#c9d2c2` and the larger shadow, where at rest it has `#edf1e7`, `#dfe4d8` and no shadow | No computed property of a tapped button differs from the same button at rest in the same state, in the three engines |
| The eyebrow "02 · Watch the playback" is 11 px | 11 px at 360 and 1280 px, and the only text under 12 px in the stage | 12 px, on one line |
| The record names two WebKit versions for one build | "26.6" under "Measured: layout" and "26.5" under the first render repair | "26.6" in both; the build (`webkit-2359`) reports 26.6 |

- **Tapped look, cause.** Hover rules that apply on every device, and a touch screen keeps `:hover` on the last element tapped. The 3D buttons took theirs from two `.pg3d-btn` rules in `App.css`. The 2D buttons are `.btn`, whose hover look comes from `.btn--ghost:hover` in `public/home.css` and two `.btn:hover` rules in `App.css`. A rule M3 added for a button with nothing to do set the 3D buttons' resting colours on the 2D buttons as well, which is why a tapped 2D Back to tick 0 turned white. The check reported the 3D buttons and the 2D border; the 2D background and shadow, the filled 3D button and the idle 2D button were found while reproducing it.
- **Change, 3D.** The two `.pg3d-btn` hover rules are inside `@media (hover: hover)`, and the one for unfilled buttons no longer matches a button with nothing to do (`:not(.primary, [aria-disabled="true"])`). The look cannot arise without a hovering pointer or on an idle button, and no rule has to restate the resting colours. Only the 3D view uses `.pg3d-btn`.
- **Change, 2D.** `home.css` is not edited: its content hash is in the `<link>` of 17 pages, the two legal pages among them (the reason M2 left `editorial.css` as it was). The `.btn:hover` rules in `App.css` apply to every `.btn` that sheet reaches. So `floorPlayback.css` restates the 2D buttons' resting look, from the custom properties `.btn` itself takes it from, in two rules: on a screen with no hovering pointer (`@media (hover: none)`), and on any screen for a button with nothing to do. The M3 rule for idle buttons now only cancels the press transform. [Since the repair after the independent check, that rule cancels the hover lift and the press transform on every playback button; see "Repair after the independent check".] This corrects the look rather than removing its cause; the test below is what holds it if a shared sheet changes.
- **Under a mouse** nothing changes: a button that can act shows its hover look, and a 3D button with nothing to do shows none. An idle 2D button takes no pointer events, as before.
- **Eyebrow, cause.** `.product-workspace :is(.rc-step, .pg-h)` sets 11 px. `/proving-ground`'s two eyebrows (`.pg-h`: "02 · Watch the playback" and "03 · Inspect the result") now take 12 px from a rule of their own, so the two stay alike. Each is 1.6 px taller (17.6 to 19.2 px) and the page 3 px longer (Chromium: 13119 to 13122 px at 360 px, 7583 to 7586 px at 1280 px; one-off). Both stay on one line at 360, 375, 430, 768 and 1280 px in Avenir Next, Verdana and DejaVu Sans (one-off: the wider is 212.6 px of 270.0 px at 360 px in Verdana). `.rc-step`, the eyebrows of `/reference-check`, is still 11 px: another page, with longer lines whose wrapping would need measuring. (Measured and changed when M3 resumed: "Resumed pass: the `/reference-check` eyebrows", below. The `.pg-h` rule of its own is gone; the shared rule is 12 px.)
- **Tests (asserted)**, four in `r8-m3-pg-tick.spec.ts`.
  - Touch project: tap 3D Step, Reset view, the speed button, Play, Pause and Back to tick 0, then 2D Step, Play, Pause playback and Back to tick 0. After each, once the press is over, every computed property of the button must equal what it was at rest in the same state, and the button must still be the hovered one. The 3D view is opened by a tap here: a mouse pointer left on the page takes `:hover` back at the next layout, which no phone has.
  - Desktop project: four 3D buttons and two 2D buttons change background or border under the pointer, and 3D Back to tick 0 with nothing to do changes no property.
  - At 360 and 1280 px: no drawn text in the stage is under 12 px, in 3D and in 2D, and the page's two eyebrows are 12 px on one line.
  - Fail-first: the touch test failed at 3D Step on the tree before the change; with the `(hover: none)` rule removed for one run it failed at 2D Step, and with the idle-button rule removed at 2D Back to tick 0 (the shadow). The size test failed at both widths with "11 px". The desktop test passed before and after: it holds what must not change.
- **A fault in the new touch test, found by its first full run.** It failed once in the run of affected specs and 19 times in 40 repeats, reading a button 1 px lower. Cause: a tapped button is `:active` for about 150 ms (measured in Chromium) and draws 1 px lower for it, and the helper read the button inside that moment. The helper now waits, from the test's side because the page's clock is held, until the button is no longer `:active` and has no running transition. 40 of 40 afterwards, and the desktop test 40 of 40. No assertion changed.
- **Other engines (one-off; the script is not in the repository).** The same taps at 360 px under touch emulation in Chromium 149, WebKit 26.6 and Firefox 155.0 (the builds already on this machine, started by path): no property differs on Step, Play, Pause, the speed button and Reset view in either view. Back to tick 0 shows only its own change of state (dashed border, softer text, default cursor; in 2D also 55% opacity, no shadow and no pointer events).
- **Seen on the way, not changed.**
  - Other controls keep a hover look on a touch screen. With `:hover` forced through the devtools protocol on a 360 px touch context (Chromium, one-off): on `/proving-ground` 128 of the 172 drawn buttons and links the probe found change background, border, text colour, shadow or filter (90 editor cells, 18 stepper buttons, 6 tools and 14 others), none of them a playback control; on `/foundry` 2 of 23 (`.fdy-btn--primary`), neither in the figure. All are older than M3. The cause is the same, hover rules outside `@media (hover: hover)`, several of them in `home.css`. A pass over them belongs with M5's audit.
  - The suite's touch project does not run with reduced motion. `playwright.config.ts` sets `reducedMotion: 'reduce'` directly under `use`; Playwright 1.61.1 has that option only under `contextOptions`, and `matchMedia('(prefers-reduced-motion: reduce)').matches` is `false` in that project (measured). So the words "which runs with reduced motion" under "Stillness" in the M2 section do not describe what the suite does. Tests that call `emulateMedia` themselves are not affected. Not changed here: it would alter every test in the touch project and wants a change of its own.
- **Gates for this repair**, local, macOS; nothing committed, pushed or deployed, and no file under `public/trust/` or `public/proof/` was rewritten.
  - The 37 end-to-end specs that name `/foundry`, `/proving-ground`, the readout or the workspace sheet, both projects: **935 passed, 174 skipped, 0 failed**. `r8-m3-pg-tick` alone: 48 passed, 28 skipped. `r6-p4-pg-3d.spec.ts`, `r8-release.spec.ts` and `r8-m3-foundry-explorer.spec.ts` are unchanged.
  - `npm test`: 1005 unit tests in 119 files, all passing (no unit test was added: the changes are style rules). `npx tsc --noEmit -p tsconfig.app.json`, `npx tsc -b`, `npx eslint . --max-warnings=0`, `npm run css:version` and `npm run reachability`: clean. `node scripts/honesty-lint.mjs`: clean; 21 served pages, 195 React copy files, 65 launch contracts.
  - Not run in this repair: the font check in Verdana and DejaVu Sans (the eyebrows alone were measured in both, above), `make gates-all` and the whole of `npm run test:e2e`.

### Repair after the third full gate run: the font check's server restarted under four tests

The full gate run after the render repairs had one failing command, the first Verdana font check: 385 passed, 4 failed, 167 skipped. All four were in `proving-ground-resize.spec.ts` on the desktop project (lines 108, 192, 214 and 260). Three never loaded the page (`net::ERR_EMPTY_RESPONSE` once, `net::ERR_CONNECTION_REFUSED` twice) and the fourth had its page reloaded under it. None reached an expectation that depends on the font. The fault is in the check's temporary harness. No page, stylesheet, component or test changed in this repair; the harness and this record did.

- **Cause.** The check's dev server restarted itself 15 s after it began watching files, because macOS reported a five-minute-old write to its config file as if it had just happened.
  - Vite 8.1.0 restarts a dev server in two cases only (read in its source): a keyboard shortcut, bound only on a terminal, and a file-watcher event for the config file, a file the config imports (six repo files here) or one of four `.env` paths.
  - The gate wrote the check's config at 12:20:21, 21 s into the whole end-to-end suite, and started the check 7 s after the suite ended. The server restarted at 12:25:48, which is 327 s after that write and 23 s after the suite ended.
  - Under the suite's load, macOS file events arrive minutes late. A separate process wrote a marker file every 2 s through three whole suites and timed each event (one-off). Of about 625 markers, 381 were reported at all. 29 were reported 320 to 414 s late, each after the suite had ended; all 29 had been written 10 to 112 s into the suite. So a write made early in the suite reaches a watcher that starts after the suite.
- **Evidence that this is what happened in the gate run.**
  - The macOS log shows one process, the check's server, opening its four file-event streams at 12:25:33.5 to 12:25:34.4 and opening four again at 12:25:48.9 to 12:25:49.0. The failed test's trace shows the browser losing its connection at 12:25:48.6. That is a restart inside the process, not a crash.
  - None of the seven config files had a modification or change time near 12:25:48, and the app folder's own modification time rules out an `.env` file made and removed. Nothing was written at that moment, so the event was a late one.
- **Reproduced.** Each run below used a copy of the harness as the gate had it, with the server's lines and its raw file events logged.
  - The gate's order, with the config rewritten ten times 12 to 30 s into the suite: the check started 7 s after the suite, its watcher 2 s later. Events for the config arrived 15.6 s and 28.0 s after the watcher started, more than five minutes after the writes. The server logged "vite.font.config.mts changed, restarting server..." twice. 3 tests failed and 43 passed: lines 108, 192 and 214 of `proving-ground-resize.spec.ts`, three of the gate run's four.
  - Without the suite, on a busy machine: 12 cold runs of six specs, the config rewritten about 2 s before each. 4 restarted on an event for the config. Three of those failed 2 to 4 tests with the gate run's errors; in the fourth the server died during the restart and no test ran.
  - On an idle machine, the server alone, the config rewritten under 1 s before each of 12 starts: no restart. The gate's order with a config last written 17 minutes earlier: no restart, 389 passed. That is why the gate's reruns passed: the late event had already been delivered.
- **Change.** The method's new line under "Font check in both fallback fonts" above.
  - The check's server watches no files (`server.watch: null` in the wrapper). No file event can restart it or reload a page under a test, whenever the event arrives.
  - The server's own lines are kept in the run's log, and the run script exits 3 if they show a restart or a page reload, so a fault of the check cannot pass for a layout result or hide one.
  - The pages served are the same: with the watcher off the probe measured the 30-character sample at 259.1 px in Verdana and 256.1 px in DejaVu Sans on `/`, `/foundry` and `/proving-ground`, the four DejaVu Sans faces loaded, as before.
- **Verified with the repaired harness.**
  - The gate's order again, the check's config rewritten ten times 12 to 30 s into the suite. The suite: 1452 passed, 261 skipped, 0 failed. The whole Verdana check straight after: 556 tests, **389 passed, 167 skipped, 0 failed**, and no restart or reload in the server's log, while 22 late markers arrived during the check.
  - The whole DejaVu Sans check: 556 tests, **389 passed, 167 skipped, 0 failed**, no restart or reload.
  - 12 cold runs of the six specs with the config rewritten about 2 s before each run and again 10 s into it: 46 of 46 passed in every run, no restart.
- **Not changed, and worth knowing.**
  - The suite's own dev servers (`playwright.config.ts`, ports 5290 and 5291) still watch files. A source or config file edited shortly before or during a suite run can reload or restart them in the same way, and after a heavy run "shortly before" can mean minutes. The suite passed four times in this repair (1452 passed, 261 skipped, 0 failed each) with no edit made near it. If the font check becomes a committed harness in M5, the same switch could be given to the suite's servers. (The check was committed when M3 resumed; the suite's servers are unchanged and still watch files.)
  - The one failure in the earlier repair's first Verdana run ("Element is not attached to the DOM", above) came in the same position, the first font check after a whole suite. Its server log was not kept, so whether a late event reloaded that page cannot be checked. The wait added then is right for the race it measured.
- **Gates for this repair**, local, macOS; nothing committed, pushed or deployed, and no file under `public/trust/` or `public/proof/` was rewritten.
  - The font checks and suite runs above. `npx eslint . --max-warnings=0`: clean. `node scripts/honesty-lint.mjs`: clean; 21 served pages, 195 React copy files, 65 launch contracts.
  - The harness is still temporary files outside the repository, and the dependency caches its servers made under `node_modules` were removed. (The harness is committed since M3 resumed; see the note on the leftover cache under the second full gate run.)
  - Not run in this repair: `npm test`, `tsc` and `make gates-all` (no source or test file changed), WebKit and Firefox.

### Resumed pass: the `/reference-check` eyebrows

M3 stopped on 2026-11-18 and was taken up again on 2026-11-28. The resumed pass re-planned and rebuilt nothing above. It made one change to a page (this section), committed the fallback-font check (the next section), and corrected sentences in this record that had gone stale; those carry a note in brackets where they stand.

- **What changed.** The shared rule `.product-workspace :is(.rc-step, .pg-h)` sets 12 px in place of 11 px, and the `.pg-h` rule of its own, added by the second render-check repair, is gone. `/reference-check`'s eyebrows ("01 · Declared configuration · bound by digest, not observed" and four more) are now the size of `/proving-ground`'s. One line of `product-workspace.css`.
- **Why.** After that repair `/reference-check` showed two sizes side by side: the M2 card's eyebrow ("Compare · the three presets on the same 12 requests") at 12 px, and the older cards' at 11 px (three at load, five after a run), under the 12 px floor for text a visitor reads. The page's own inline style has asked for 12 px all along; the workspace sheet overrode it. No decision in this record or in the design record pins 11 px, and no test asserted it.
- **Measured (one-off; the script is not in the repository).** The length of `/reference-check` at load with the eyebrows at 11 px and at 12 px, in Chromium 149:

| Width | Avenir Next | Verdana | DejaVu Sans |
|---|---|---|---|
| 360 px | 12733 to 12760 (+27) | 13825 to 13853 (+28) | 13825 to 13853 (+28) |
| 375 px | 12442 to 12470 (+28) | 13403 to 13413 (+10) | 13403 to 13412 (+9) |
| 430 px | 11535 to 11542 (+7) | 12017 to 12025 (+8) | 11955 to 11963 (+8) |
| 768 px | 8408 to 8413 (+5) | 9137 to 9142 (+5) | 9061 to 9066 (+5) |
| 1280 px | 6857 to 6861 (+4) | 7012 to 7015 (+3) | 6993 to 6996 (+3) |

  After a run of the check, when the result's two eyebrows are drawn as well, the site font's figures are 15456 to 15486 (+30) at 360 px, 15052 to 15082 (+30) at 375, 14011 to 14021 (+10) at 430, 10115 to 10123 (+8) at 768 and 8534 to 8541 (+7) at 1280.
- **Lines.** A line of eyebrow is 19.2 px tall in place of 17.6. In the site font "Need more than this browser demo?" takes two lines in place of one at 360 and 375 px; no other eyebrow changes its line count at the five widths. In Verdana and in DejaVu Sans "01 · Declared configuration · bound by digest, not observed" takes three lines in place of two at 360 px, and nothing else changes. No sideways scroll at any of the five widths in any of the three fonts.
- **Tests (asserted).** [Close-out: widened to every drawn word of the main column; see "Close-out review fixes".] Two in `r8-m3-pg-tick.spec.ts`, at 360 and 1280 px: every drawn `.rc-step` on `/reference-check` computes to 12 px, the four at load and the six after a run. On the tree before the change both failed, reading "11px" for "01 · …", "02 · …" and "Need more than this browser demo?". `/proving-ground`'s eyebrow test is unchanged and passes: its two eyebrows were 12 px before and are 12 px now.
- **M2's figures.** `/reference-check` at rest is 12470 px at 375 px (12442 in M2's table) and 6861 px at 1280 px (6857). The note under that table says so.

### Resumed pass: the font check, committed

The check is described where it was first recorded, "Font check in both fallback fonts" under Release 8's gates: the command, its five files, the rule, the step that asserts the font, the list, and what the rule does not reach. This section has what was measured. Master-plan milestone M5 asks for a cross-font check as its first deliverable; this one was brought forward because faults of the scratch version, not of the pages, kept failing gate runs (the two repairs above). It does not complete that deliverable: it samples 1100 px on `/` and `/proving-ground` only, not on the sixteen-route sweep or on `/reference-check`, `/proof`, `/trust` or `/foundry`.

**The font is the one drawn.** The share of each page's glyphs in the forced font, as the browser reports it, at 1280 × 720. The figures were the same in every run of this pass.

| Page | Glyphs | In Verdana | Glyphs | In DejaVu Sans |
|---|---|---|---|---|
| `/` | 14,274 | 99.66% | 14,222 | 99.97% |
| `/proof` | 21,063 | 99.62% | 20,986 | 99.69% |
| `/trust` | 8,889 | 99.80% | 8,838 | 100.00% |
| `/reference-check` | 10,885 | 99.45% | 10,849 | 99.96% |
| `/verify` | 5,741 | 99.58% | 5,713 | 99.60% |
| `/foundry` | 8,007 | 99.88% | 7,961 | 100.00% |
| `/proving-ground` | 17,713 | 99.93% | 17,645 | 99.99% |
| `/foundry`, JavaScript off | 1,724 | 100.00% | 1,710 | 100.00% |

The rest was read node by node (one-off). In Verdana, over the seven pages: 156 glyphs of symbols Verdana does not have (arrows, ticks, "▶", "△", "✕" and the like), drawn in Lucida Grande (111), PingFang TC (38) and five other fonts (7); the `.ev__badge` the rule leaves out, 50 glyphs in Courier on `/proof`; list counters drawn by `::before` with a mono family of their own, 15 glyphs in Menlo on `/proof` and 8 in Courier on `/verify`; and the browser's own text in a video's native controls, 23 glyphs in Helvetica and Arial on `/`, `/reference-check` and `/verify`. DejaVu Sans has all but two of those symbols, so its remainder is the badge, the counters, the controls and two glyphs. The four DejaVu Sans faces read `loaded` inside the head script on every page, and with JavaScript off the `@font-face` rule in `<noscript>` supplies them.

**The check fails when it should.** Each line is one run with the check broken on purpose; each file was put back afterwards and its hash compared with the one before.

| Broken for one run | What the command did |
|---|---|
| The rule named a family that is not installed, in place of Verdana | 8 of the 9 font checks failed, each naming what was drawn ("/: 0.00% of 14254 glyphs were drawn in Verdana; the check needs more than 97%. Drawn instead: Helvetica 99.68%, PingFang TC 0.15%, …"), no spec test ran, exit 2. The ninth check, that every page carries the rule, passed: the rule was there. The DejaVu Sans pass ran in full in the same command |
| `ORIGIN_DEJAVU_DIR` pointed at an empty folder | "DejaVu Sans: NOT RUN, the font is missing.", with the folder and the four file names; the Verdana pass ran in full; exit 2 |
| `watch: null` given to `mergeConfig`, and the assignment removed | the server refused to start: "the file watcher is on (server.watch is not null). The font check must not watch files." |
| The watcher left on and the guard off, and `vite.fonts.config.ts` touched 16 s into a run of one spec | "server restarts or reloads: 2", with the server's two lines ("vite.fonts.config.ts changed, restarting server...", "server restarted."); one test failed under the restart; exit 3 |

With the real config, six files were touched under the running font server (its two config files, the shared module, a stylesheet and two pages): no restart or reload line in the next 10 s, and the server still answered. A plain dev server from `vite.config.ts`, watcher on, restarted when `vite.config.ts` was touched.

**The list.** 26 spec files: four by the `r8-*` name (`r8-release`, `r8-m2-tamper-and-diff`, `r8-m3-foundry-explorer`, `r8-m3-pg-tick`) and 22 named. That is 798 tests over the two projects, and the font step's 9 in front. Passed and skipped, the same in both fonts:

| Spec | Passed | Skipped |
|---|---|---|
| `r6-p4-tap-targets` | 112 | 112 |
| `r8-m2-tamper-and-diff` | 52 | 20 |
| `r8-m3-pg-tick` | 50 | 30 |
| `r6-p4-pg-layout` | 38 | 0 |
| `r6-p4-pg-3d` | 29 | 1 |
| `r8-m3-foundry-explorer` | 26 | 10 |
| `motion` | 26 | 0 |
| `proving-ground-resize` | 22 | 0 |
| `pass2-p2-home` | 21 | 5 |
| `proving-ground-map` | 20 | 0 |
| `r8-release` | 19 | 3 |
| `pass2-p2-refcheck-brief` | 17 | 3 |
| `r6-p2-tool-heroes-a` | 13 | 5 |
| `pass2-p2-proof` | 13 | 3 |
| `r7-subpages` | 13 | 3 |
| `r7-home-walkthrough` | 13 | 9 |
| `r6-p2-hero` | 12 | 6 |
| `r6-p2-walkthrough` | 12 | 4 |
| `r6-p3-recordings` | 12 | 0 |
| `pass2-p3-pg-playback` | 12 | 0 |
| `pass2-p3-pg-layout` | 10 | 0 |
| `pass2-p2-verify` | 9 | 1 |
| `pass2-trust-scoreboard` | 8 | 0 |
| `r6-p2-tool-heroes-b` | 7 | 5 |
| `r7-caption-tray` | 6 | 4 |
| `proving-ground-fallback-type` | 2 | 0 |
| **All** | **574** | **224** |

[Close-out: the list and the left-out tests changed; the current counts are under "Close-out review fixes".] The skips are tests that set their own viewport and run in one project. Two tests are left out, each counted twice because there are two projects: the one tagged `@declared-font`, and the `/proof` hero's balance, below. `editorial` is not in the list (the known baseline issue in its `/trust` print test). `r6-p2-tool-heroes-b` and `pass2-trust-scoreboard` had never been in the font check before this pass.

**Runs.** `npm run test:e2e:fonts`, whole, on this Mac (M4 Pro, 10 performance and 4 efficiency cores). The machine had restarted under three hours before, and Spotlight and media analysis were at work throughout: its load average read 30 to 46 at moments when no test of this pass was running.

| Run | Verdana | DejaVu Sans | Server restarts or reloads | Exit |
|---|---|---|---|---|
| Alone, 7 workers (15:07 to 15:16) | 574 passed, 0 failed, 224 skipped, in 3 m 59 s | 574 passed, 0 failed, 224 skipped, in 4 m 27 s | 0 | 0 |
| Beside the suite, 3 workers (15:16 to 15:42) | 574 passed, 0 failed, 224 skipped, in 12 m 22 s | 574 passed, 0 failed, 224 skipped, in 12 m 54 s | 0 | 0 |

These two runs were made one after the other on the final tree. A hash of every changed and new file under `apps/` was taken before and after each, and it was the same all four times. During the second, `npm run test:e2e` ran on its own ports (5290 and 5291) from 20 s before the font check began: three times whole inside the font check's 25 minutes and a fourth time across its end, each **1454 passed, 263 skipped, 0 failed** (7.7, 8.0, 7.8 and 6.4 minutes). The font check was capped at 3 workers for that run (`ORIGIN_E2E_FONTS_WORKERS=3`); item 3 below says why.

Earlier in the pass, before the font step and the run script took their final form (the pages, the specs and the list were the same):
- Alone, 7 workers: Verdana 574 passed, 0 failed, 224 skipped in 5 m 2 s; DejaVu Sans the same in 5 m 34 s; no restart; exit 0.
- Beside the suite, capped at 3 workers (30 minutes, 14:30 to 15:00): Verdana 574 passed, 0 failed, 224 skipped in 13 m 42 s; DejaVu Sans the same in 15 m 43 s; no restart; exit 0. The suite ran three times whole inside that window and a fourth time across its end: 1454 passed, 263 skipped, 0 failed each time.

**What the check found.**

1. **The `/proof` hero's two columns end further apart in Verdana.** `r6-p2-tool-heroes-b.spec.ts`, "a TR-A002 card under the /proof hero buttons balances the ladder", allows the copy column to end 48 px from the ladder's foot, and looks at 1919 and 1280 px. It failed in Verdana at 1919 px with 64.4 px.

   | Width | Avenir Next | Verdana | DejaVu Sans |
   |---|---|---|---|
   | 960 px | ladder longer by 54.5 | ladder longer by 13.8 | ladder longer by 32.3 |
   | 1100 px | ladder longer by 11.4 | ladder longer by 9.0 | ladder longer by 29.0 |
   | 1280 px | copy longer by 18.2 | 16.2 | 17.2 |
   | 1440 px | copy longer by 43.3 | 41.3 | 42.3 |
   | 1680 and 1919 px | copy longer by 43.3 | **64.4** | 42.3 |

   Cause: the copy column narrows as the screen widens, because the gap between the two columns grows: it is 586.9 px wide at 1440 px and 582.4 px at 1680 and 1919 px. In Verdana the caption's first line is 586 px, so in the narrower column the words fall differently and its last word, "yet.", takes a third line (23.1 px). The site font is 43.3 px out at the same width, 4.7 px inside the tolerance, and 54.5 px out at 960 px, a width the test does not look at. So the 48 px is two samples of the site font's line breaks, not something the hero holds in every font or at every width; holding it would be a change to the hero's layout. The page is not changed and the test is not changed. The font check leaves that one test out by its title (`playwright.fonts.config.ts` says why, beside the list), and the suite still runs it in the site font. Every other assertion of that test was measured to hold in all three fonts at 1919, 1280 and 375 px: the card sits 20 px under the buttons and inside its column, no text under 12 px, no focus stop, no animation, no sideways scroll. This is the one layout result the font check does not assert; it is item 15 for the owner.
2. **A fault in the check's own first step.** Run beside the suite, the font step failed once on `/reference-check`: "Could not find node with given id". Cause, measured: the step takes a snapshot of the page's tree and then asks the browser about each text node. The snapshot includes the browser's own tree inside a `<video>` with native controls, and the browser rebuilds that tree after the network has gone quiet, removing a node of it. Repeated 40 times with 14 workers, the first version failed 21 times; a copy that named the missing node failed 32 times in 40, every time on a node of the video's controls. The step now asks about all nodes at once and takes the count again if a node is gone: 40 passed of 40, and the whole step ten times over in each font, 90 passed of 90. The run script also used to report any failure of the step as "the font was not drawn"; it now says so only when a measured share is under the threshold, and reports anything else as a fault of the step (exit 1).
3. **Two whole suites at once are more than this machine holds.** With the font check at its default of 7 workers beside the suite's 7 (14 browsers on 14 cores), the suite itself failed 4 tests of 1717 (three passed their test's time limit and one an 8 s wait), and the Verdana pass failed 1: `r6-p4-pg-3d.spec.ts`, "the view holds still", which passed its own 300 s limit in both the suite and the font check and takes 78 s alone. The DejaVu Sans pass of that run stopped at the fault in item 2. Capped at 3 workers (`ORIGIN_E2E_FONTS_WORKERS=3`) the font check was clean beside the suite, and so was the suite. No timeout was raised and no retry added. [Repair after the fourth full gate run: that test's limit is now 600 s; see that section.]
4. **Nothing else in the 26 listed specs.** No page fault in either font besides item 1. [Close-out: this held for the 26 spec files listed then. The close-out added 15; see "Close-out review fixes" for what they found.]

**Gates for this pass**, local, macOS; nothing committed, pushed or deployed, and no file under `public/trust/` or `public/proof/` was rewritten, so none was restored.
- `npm test`: 1005 unit tests in 119 files, all passing (none added: the changes are one style rule and the check's own files). `npx tsc --noEmit -p tsconfig.app.json`, `npx tsc -b` (which now also checks `vite.fonts.config.ts` and `scripts/forced-font.ts`), `npx eslint . --max-warnings=0`, `npm run css:version` and `npm run reachability` (13 orphaned modules, the limit, as before): clean. `node scripts/honesty-lint.mjs`: clean; 21 served pages, 195 React copy files, 65 launch contracts.
- The two M3 specs under the suite's config, before anything was changed: 76 passed, 38 skipped, 0 failed, as last recorded. On the final tree `r8-m3-pg-tick` is 50 passed, 30 skipped (the two new tests, in two projects) and `r8-m3-foundry-explorer` 28 passed, 10 skipped.
- The whole of `npm run test:e2e` (1717 tests): **1454 passed, 263 skipped, 0 failed**, nine times: once alone (7.7 minutes) and eight times during the two runs of the capped font check (the last of each four ran on after the font check had ended). The one run made beside the uncapped font check gave 1450 passed, 4 failed, as item 3 says.
- One failure seen once and not again: straight after the eyebrow change, a run of the specs that name `/reference-check` or the workspace sheet (1149 tests) gave 926 passed, 222 skipped and 1 failed, `smoke.spec.ts:849`, with "read ECONNRESET" on its first request, before any expectation. `smoke` alone then gave 111 passed, and that test 20 passed of 20. The cause was not found; the suite's servers watch files, and the stylesheet had been edited under a minute before the run began.
- The font check is not a gate: it is in neither `npm run gates`, `make gates-all` nor CI.
- Not run in this pass by its writer: `make gates-all`, and the WebKit and Firefox no-shift runs, which are the render check's part of this pass. The sentence under "Review fixes" that those two engines were not repeated on the final tree stands until that check reports.

### Close-out review fixes

A review of the M3 tree raised 19 findings; three were the same record line. What changed, measured on this tree (Chromium 149, this Mac, local; nothing committed, pushed or deployed):

- **`/reference-check`: no word under 12 px.** The review was right that the eyebrow test read `.rc-step` only. Widened to walk every drawn text node of `main`, at 360 and 1280 px, at load and after a run, it failed on the tree as it stood with `11 px: "Your result will appear here"` (the empty state's `.workspace-eyebrow`). One rule in `product-workspace.css`, scoped to `/reference-check` (`.product-workspace.rc-grid`), sets that eyebrow, the result's three scope labels (`.workspace-scope dt`: "Evaluated", "Named-agent execution", "Deployment authority") and the result table's heads to 12 px; the shared 11 px rules stay as they are on `/verify`, `/security` and `/over-grant`. The test is retitled "every word on /reference-check is at least 12 px, eyebrows included, before and after a run" and passes. Page length (one-off, site font) before and after this rule, at load and after a run: 360 px 12760 to 12761 and 15486 to 15493; 375 px 12470 to 12471 and 15082 to 15088; 430 px 11542 to 11543 and 14021 to 14027; 768 px 8413 to 8415 and 10123 to 10126; 1280 px 6861 to 6862 and 8541 to 8544; no sideways scroll at any of them. The dead half of the M2 override (`.rcm .rc-step`, already 12 px from the shared rule) is gone.
- **3D at rest faces as the tick says.** Two holes in "the paused picture depends on the tick alone", both reproduced by a new test that pauses during the first tick on a floor with an arm: a robot paused before its first move kept the heading it had eased to (robot 3 faced 2.356 rad, load-time 0), and a paused arm kept its sweep angle (0.036 rad). At rest a robot with no move behind it now faces 0, and an arm's sweep is 0 whenever the view is not playing. The test fails with either half undone and passes with both.
- **The no-robot note explains its count.** On a floor with no robot placed, the 3D tick line says "0 of 1 item picked" under a progress line that counts every fleet's items. The note under the rows changes from "no robot placed: 3D draws one at the start cell" to "no robot placed: 3D draws one at the start cell and plans one item for it". New copy for item 7; making the two counts agree is still item 6.
- **Reduced motion is tested.** No M3 test ran it (neither project uses it). A new test under `emulateMedia({ reducedMotion: 'reduce' })` holds today's behaviour: 2D opens on its last tick with Step `aria-disabled` and "Back to tick 0" active; 3D, opened untouched, starts at tick 0; after one Step there, 2D opens on tick 1. The 2D test's comment that assumed a reduced-motion project is corrected. The proposal to report every tick unconditionally was not taken: it is the choice owner item 9 asks for (item 17).
- **The no-JavaScript drawing is held to 12 px.** The no-JavaScript test now runs at 360 px and asserts that each of the hand-written drawing's three marks renders at 12 px or more (44 viewBox units).
- **The font check's list.** 15 older specs that measure layout were missing from the list: `pass2-followup-home`, `pass2-recordings-home`, `pass2-p2-overgrant-security`, `delegation-reflow`, `r6-p3-proof-brief`, `pass2-labs-proof`, `pass2-p2-rr-trust-labs`, `r6-p3-labs-trust`, `editorial`, `pass2-app-foundry-brief`, `r6-p3-capture`, `r6-p3-precision`, `design-reflow`, `design-polish` and `release-polish`. All 15 are in. Two single tests are left out by title rather than their files: `pass2-followup-home`'s phone walkthrough pins (measured in Avenir Next; its own skip asks a canvas whether Avenir Next is installed, which the rule does not change on a Mac) and `editorial`'s `/trust` print test (the known baseline issue). The `/proof` hero balance test is now left out in Verdana only, so the DejaVu Sans pass runs it (it passes there, 42.3 px against 48). The left-out tests live in one list (`LEFT_OUT` in `scripts/forced-font.ts`) that the config reads and the run script prints on every run, one line each with its reason. The config's long comment and two comments carrying one-off figures were cut to their reason; the figures stay here.
- **What the 15 found.** Run on their own in both fonts at the default worker count: Verdana clean four times out of four; DejaVu Sans clean four times and failed twice, both times in `pass2-followup-home`, "on phones every stage has one panel height and the tabs never move the Play/Prev/Next bar": at 375 px, after the first tab, the bar sat 38 px lower than before it (5063 to 5101), with every panel's height unchanged. The same test passed 8 of 8 alone in each font, 18 of 18 in a probe that copied it and logged every box above the bar, and every time in the site font beside the same specs; the cause was not found and no page or test was changed for it. It is recorded as an intermittent DejaVu Sans failure under load, not as a page fault. [Repair after the fourth full gate run: the cause was found, a page fault in every font; see that section.]
- **The whole check, after these fixes** (`npm run test:e2e:fonts`, alone, 7 workers, with other sessions loading the machine to a load average of 46 to 54): Verdana **833 passed, 0 failed, 253 skipped** in 6 m 45 s; DejaVu Sans **834 passed, 0 failed, 254 skipped** in 8 m 1 s; font drawn on all 9 checks in each; no server restart or reload; exit 0. The list is 41 spec files: the four `r8-*` and 37 named. DejaVu Sans has one more test than Verdana in each column: the `/proof` balance test, passed on desktop and skipped on mobile.
- **Workers.** The method section now says to pass `ORIGIN_E2E_FONTS_WORKERS=3` beside another Playwright run, since the default was not shown to pass under that load; the run script's header says the same.
- **Record corrections.** The grid cell example now gives the name the code produces ("Column 6, row 9: a free cell. It can be blocked."). The two sentences that said no listed spec samples 1100 px now say where it is sampled (`/` and `/proving-ground`) and where it is not. "Nothing else" under the font check's findings now says it was true of the 26 specs listed then.
- **Not changed, for the owner.** The one-tick gap between "picked" and "carrying" (item 16), and the tap size of the drawing's cells, which item 2 already asks about and which should be answered before ship together with M1's tap-target scope item.
- **Gates for these fixes.** Focused Playwright runs of the specs touched (`r8-m3-pg-tick`, `r8-m3-foundry-explorer`, `r6-p4-pg-3d`, `motion`, `pass2-p3-pg-playback`, `pass2-p2-refcheck-brief`, `r8-m2-tamper-and-diff`, `pass2-p2-verify`, `pass2-p2-overgrant-security`) in the site font: 232 passed, 75 skipped and 7 failed in one run at a load average of 24; the 7 (six in `r8-m3-pg-tick`, `r8-m3-foundry-explorer` and `r6-p4-pg-3d` on the mobile project, one 430 px editor test) passed 7 of 7 when run again alone. `npx tsc -b`, `npx eslint . --max-warnings=0`, `npm run css:version` and `node scripts/honesty-lint.mjs`: clean. No file under `public/trust/` or `public/proof/` was rewritten.

### Repair after the fourth full gate run: a caption track that loads late, and the 3D hold-still test's limit

The full gate run failed one test in `npm run test:e2e` and one in each font of `npm run test:e2e:fonts`. Measured on this tree, Chromium 149, this Mac, local; nothing committed, pushed or deployed.

- **The bar that moved 38 px (DejaVu Sans, `pass2-followup-home`, "the tabs never move the Play/Prev/Next bar").** Cause found: the home recording's caption tray, above the walkthrough. Each tray filled itself from its text track, so until the track's file arrived it was its 48 px minimum, and when the file arrived the tray grew to its longest cue (85.25 px at 375 px in the site font) and everything under it moved down 37.25 px. The file is fetched after the page's script runs and does not hold the page's load event, so on a busy machine or a slow network it can land after the first layout. Reproduced in the site font by holding the `.vtt` 150 ms: the bar moved from 4830 to 4867 px at 375 px. It is a fault of the page, in every font and on all four pages with a recording (`/`, `/verify`, `/over-grant`, `/reference-check`), not of the font check. The earlier probe did not find it because it did not slow the track.
- **Change.** Each page now writes its recording's cues into its tray, one `<span>` per cue with the first one shown, so the tray has its full height at first layout; with JavaScript off it shows the first cue in place of an empty strip. `captionTray.ts` uses those spans for the cues in order and still sets each one's words from the track, so the track's file stays the source of the words. No caption's words changed. A new test in `r7-caption-tray.spec.ts`, "r8: the tray holds its height and the page below it holds still while the caption track loads", holds the track back on all four pages at 1919, 1280 and 375 px and requires the tray's height, the place of what follows it and the page's length to be the same before and after the track loads, and the spans' words to equal the track's cues. It failed on the old tree (`/` at 375 px: tray 48 to 85.25 px, the next element 2801.6 to 2838.8 px) and passes. The existing tray test waited for its spans to appear as its sign that the track had loaded; the spans are now there from the start, so it waits for the track's cues.
- **The 3D hold-still test (`r6-p4-pg-3d`, "the view holds still"), past its 300 s limit on desktop in the suite and in Verdana.** No assertion failed; the run stopped at the limit, once inside the 60 s of playing and once just after it. The test draws about 1,400 frames on purpose (60 s of play at 1×, at most 0.05 s a frame). Alone it took 45 to 50 s; a CPU profile of 200 playing frames gave 5.6 s of the browser's native work (its software WebGL) and under 0.15 s of the page's script, so M3's readout adds nothing measurable. Other sessions kept this Mac at a load average of 43 to 54 during the gate run, and in passing runs on this tree the test has taken from 51 s to 4.3 min. Change: its limit is 600 s, with a comment that says why. The assertions are unchanged, and a playback that stops drawing still fails at the Replay click or the 150-step guard. This reverses "no timeout was raised" in item 3 under "Resumed pass: the font check, committed".
- **Gates for this repair.** `r7-caption-tray`, `pass2-followup-home`, `pass2-recordings-home` and `r6-p3-recordings`, both projects: 35 passed, 15 skipped, 0 failed. `r6-p1-motion`, `r6-p2-hero`, `release-polish`, `pass2-p2-verify`, `pass2-p2-overgrant-security` and `pass2-p2-refcheck-brief`, both projects: 99 passed, 23 skipped, 0 failed. The hold-still test alone on desktop: passed in 49.9 s. `npm run recordings:check`: the three recordings match. `npx eslint . --max-warnings=0` and `node scripts/honesty-lint.mjs` (21 served pages, 195 React copy files, 3 caption files): clean. Not run in this repair: the whole of `npm run test:e2e`, `npm run test:e2e:fonts` and `make gates-all`. No file under `public/trust/` or `public/proof/` was rewritten.

### Repair after the independent check: a pressed playback button no longer moves, and this section's headings

An independent check of the M3 tree reported two minor things. Both were reproduced. Measured on this tree, Chromium 149, this Mac, local; nothing committed, pushed or deployed.

- **A pressed playback button moved.** Older than M3. `.pg3d-btn:active { transform: translateY(1px) }` in `App.css`, with a 0.08 s transition, drew a pressed 3D button 1 px lower for the length of the press (the check read the tapped 3D Step 0.17 px lower at its first read, at rest by 300 ms). The 2D playback buttons are `.btn`, which did the same: `public/home.css` sets `.btn:active { transform: translateY(1px) scale(.985) }`, and under a mouse `.btn:hover` also lifts the button 1 px. A press lasts a few frames, the kind of look this release keeps out because it flashes in Firefox and WebKit.
- **Change.** The `.pg3d-btn:active` rule is gone, with `transform` from the button's transition and from the reduced-motion rule that cancelled it (only the 3D view uses `.pg3d-btn`). `floorPlayback.css` sets `transform: none` on every playback button that is hovered or pressed, in place of the M3 rule that did so for a button with nothing to do; `home.css` is not edited (its hash is in the `<link>` of 17 pages, the legal pages among them), so the 2D cancel is a rule in the playback sheet. A playback button now never moves, under a mouse or a finger. Other `.btn` buttons on the site are unchanged. Colours and borders under the pointer are unchanged.
- **Test (asserted)**, in `r8-m3-pg-tick.spec.ts`, desktop project: "a playback button held down sits where it sits at rest, in 3D and in 2D". It hovers each of 3D Step, Play, the speed button and Reset view and 2D Step and Play, waits for transitions to end, holds the mouse button down, checks the button is `:active`, and requires its drawn box (left, top, width, height) to equal the box at rest. Holding the press makes the test independent of how long a tap lasts. It failed on the tree before the change at "3D Step held down"; with only the 3D rule removed it failed at "2D Step held down" (the hover lift undone by the press); it passes. Two comments that described the 1 px press (the editor test's and the touch test's helper) now say what is true.
- **Headings.** The spec's rule for owner items asks for a list headed "Wording for the owner" (every old -> new string) and a block headed "Awaiting the owner's yes". This section had neither; both follow, ahead of the numbered list, which is kept as it was so its item numbers still match the references above. Nothing in either was built on a byte-preserved surface, in `<head>`, or against a recorded owner decision.
- **Gates for this repair.** `r8-m3-pg-tick`, `r6-p4-pg-3d`, `pass2-p3-pg-playback`, `motion` and `r6-p1-motion`, both projects: 128 passed, 38 skipped, 0 failed. `npx eslint . --max-warnings=0`, `npm run css:version` and `node scripts/honesty-lint.mjs` (21 served pages, 195 React copy files, 65 launch contracts): clean. Not run in this repair: the whole of `npm run test:e2e`, `npm run test:e2e:fonts` and `make gates-all`. No file under `public/trust/` or `public/proof/` was rewritten.

### Review repairs (M17)

- `/admin` Retry: it no longer sets the provider back to "not ready", so the card does not collapse to the pending line and the button keeps keyboard focus. The button is `aria-disabled` with an early return while the lookup runs, and an always-mounted status line under it (one line reserved) says "Checking…" then "Still no answer."; card height equal before, during and after a failed retry (`account-workspace.spec.ts`). Below 761 px the button is at least 44 × 44 px (it had a 44 px height only); checked at 360 px in Chromium, WebKit and Firefox, rounded to 1/100 px because Firefox reports the 44 px box as 43.99999.
- `/auth`: a sign-in whose role lookup fails now forwards to `next` (by default `/admin`, which shows the notice and Retry) instead of leaving a signed-in visitor on the sign-in form; a failed lookup now sets the session hint, since the session itself is live, so `/admin` restores it (`auth-denial.spec.ts`).
- `/admin`: a workspace chunk that fails to load shows a notice on the card instead of an empty page.
- `/proving-ground`: a failed import of the account store answers as the store does on failure (no plans; save `null`; delete `false`), so a failed account save shows "Couldn’t save — nothing was stored. Try again." and no rejection goes unhandled (`r8-m17-security-surface.spec.ts`; red on the previous loader).
- `/trust` injection test: the date markup now fits the 10 characters the page keeps (`<s>x</s>-1`); red with `esc()` removed from the date, green with it.
- Byte check: `surface-check` fails when `proving-ground.html` references more than 887,383 bytes of script (the 1,077,383 before the change less M17.4's 190,000); this build references 881,754 (20 files; 85 bytes more than the 881,669 above, from the account-store fallback). The signed-out `/proving-ground` test also fails when any fetched script body contains `/api/auth/`, whatever the file is called.

### Wording for the owner

Every visitor-readable string M3 adds or changes, as old -> new. "(none)" means the string is new. The strings are quoted from the source as it stands; `{…}` marks a value the page fills in from the module's result.

`/foundry`, the single-cell check (`src/foundry/ui/SampleFloorFaultPanel.tsx`, `src/foundry/sampleFloorFault.ts`):
- Heading: (none) -> "Single-cell check".
- Lead: (none) -> "In-browser single-cell fault and disconnection-margin check on the fixed 10 × 10 sample floor. Select a cell, then block it: one candidate cell at a time. The unblocked floor is computed in this tab when the page loads; each blocked floor is computed when you press." (A first draft, never committed, ended "Each result is computed in this tab when you press.")
- Buttons: (none) -> "Block this cell" / "Clear this cell"; (none) -> "Reset floor"; arrow buttons' names (none) -> "Select the cell to the left", "Select the cell above", "Select the cell below", "Select the cell to the right".
- Selected-cell line: (none) -> "No cell selected. Tap a cell on the drawing, or press an arrow button."; (none) -> "Column {x}, row {y}: " followed by one of "blocked as the candidate fault. Clear it to restore the floor.", "a free cell. It can be blocked.", "the dock. The route starts here, so the check does not block it.", "the pick cell. The route must reach it, so the check does not block it.", "the drop. The route ends here, so the check does not block it.", "a wall. It is already blocked.", "a hazard. The robot may not enter it already, so there is nothing to block.", "a human-only cell. The robot may not enter it already, so there is nothing to block." The same sentence is each grid cell's accessible name.
- Row names: (none) -> "Blocked cell", "Oracle verdict", "Route", "Single-cell sweep", "Disconnection margin".
- Row values: (none) -> "none" or "column {x}, row {y}"; "{verdict}", or with a blocked cell "finish, so this cell is not a chokepoint" / "{verdict}, so this cell is a chokepoint"; "no route" or "{n} moves", with a blocked cell followed by ", on a different path from the unblocked floor" / ", on the same path as the unblocked floor"; "not swept: the verdict is not finish" or "{k} of {n} free cells flip the verdict when blocked alone" / "{k} of the other {n} free cells flip the verdict when blocked as well"; "{n} free cell(s)" or "no set of free cells can sever the route", with a blocked cell followed by "; with no cell blocked, {value}".
- Screen-reader result line (off screen): (none) -> "No cell blocked." or "Blocked column {x}, row {y}.", then "{row name}: {value}." for the four rows after the first.
- Scope line: (none) -> "The sweep is exact for one blocked free cell and counts the route's budgets. The margin is the exact minimum cut, budget-blind: an upper bound, not the margin itself. Model: static 4-connected grid with declared budgets, not a claim about any physical site."
- Drawing (`src/foundry/ui/SampleFloorSchematic.tsx`): grid name (none) -> "Sample floor cells"; key help (off screen) (none) -> "Arrow keys move between cells; Home and End jump to the ends of a row; Enter or Space blocks or clears the selected free cell."; figure description, added sentence (none) -> "One free cell, column {x}, row {y}, is blocked as a candidate fault."; legend "Hazard" -> "Hazard (!)", "Human-only" -> "Human-only (H)", and (none) -> "Blocked (candidate)", "Selected", "AMR".

`/proving-ground`, the playback (`src/components/MultiRobotSim.tsx`, `src/components/ProvingGround3D.tsx`, `src/components/TickReadout.tsx`):
- 2D buttons: (none) -> "Step"; (none) -> "Back to tick 0". "Play" / "Pause playback" unchanged.
- 3D buttons: (none) -> "Step"; (none) -> "Back to tick 0"; (none) -> "Reset view". "Play" / "Pause" / "Replay" and "{speed}× speed" unchanged.
- Readout: (none) -> "Tick {t} of {last} · {k} of {n} item(s) picked"; table caption (none) -> "Each robot at this tick"; column names (none) -> "Fleet", "Robot", "Cell", "Load"; cells (none) -> "F{n}", the robot's code or "—" for a robot the editor did not place, the cell's name, "carrying" / "empty"; (none) -> "No robot is placed on this floor."
- Planner line: (none) -> "Planner check, whole plan: no two robots share a cell or swap cells at any step." / "Planner check, whole plan: not confirmed free of shared or swapped cells."
- 3D notes, after "F{n} {code} · ": (none) -> "fixed arm, drawn at its start cell"; "no robot placed: 3D draws one at the start cell" -> "no robot placed: 3D draws one at the start cell and plans one item for it" (the first form was in this tree before the close-out, never committed).

Same words, new size (old -> new), `/proving-ground` and `/reference-check`:
- `/proving-ground` eyebrows "02 · Watch the playback" and "03 · Inspect the result": 11 px -> 12 px.
- `/reference-check` eyebrows (`.rc-step`: "01 · Declared configuration · bound by digest, not observed", the other step eyebrows and "Need more than this browser demo?"): 11 px -> 12 px.
- `/reference-check` empty state "Your result will appear here", the result's scope labels "Evaluated", "Named-agent execution" and "Deployment authority", and the result table's heads: 11 px -> 12 px.
- Not changed: the shared 11 px rules on `/verify`, `/security` and `/over-grant` (below).

### Awaiting the owner's yes

Proposals that were not built, each because it picks a product direction, changes a design the owner set, or reaches a gate or a shared sheet. Each names the exact change and why; the numbers refer to the list under "For the owner".

1. **A second sample floor with a real chokepoint, or a "sweep all 92 cells" button on `/foundry`** (item 1). Why: on the one floor every single block keeps the verdict, so the check never shows a chokepoint. Which of the two, if either, is a product choice.
2. **A disclosure for the check's rows or the readout's planner line on phones** (item 8). Why: `/foundry` is 1004 px longer at 360 px and the readout adds about 326 px at 375 px.
3. **3D opens on 2D's last tick after an untouched reduced-motion 2D view** (items 9 and 17). Exact change: report every tick from the 2D view, two lines. Why: today the tick is carried only after a view is used.
4. **One fixed height for the editor's readout on phones** (item 10): 144 px at 360 px for every tool. Why: its height can change when the tool, robot type, fleet or floor changes.
5. **The 3D progress sentence at the 11.5 px semibold its `font` rule asks for, or kept at 16 px regular** (item 11). Why: the rule is invalid and has never applied; the size it asks for is under the 12 px floor.
6. **The older hover looks on touch screens** (item 12): move the older hover rules into `@media (hover: hover)`, `home.css`'s among them (128 of 172 controls on `/proving-ground`, 2 of 23 on `/foundry`). Why: `home.css` is loaded by the legal pages, whose stylesheet version line is byte-preserved; it belongs with M5's audit.
7. **The suite's touch project under reduced motion** (item 12): move `reducedMotion: 'reduce'` under `contextOptions` in `playwright.config.ts`. Why: today the setting has no effect, and the change alters every test in that project.
8. **The 11 px rules on `/verify`, `/security` and `/over-grant` to 12 px** (item 13). Why: the 12 px floor for text a visitor reads; each page's wrapping wants measuring first.
9. **The font check as a gate** (item 14): `make gates-all`, or a CI job of its own on Node 22.18 or newer with `fonts-dejavu-core`. Why: a gate or workflow change is the owner's.
10. **A `/proof` hero whose two columns end level by construction** (item 15). Why: at 1680 px and wider in Verdana the copy column ends 64 px below the ladder.
11. **"Items reached" in place of "items picked" in the readout** (item 16). Why: the planner counts a pick a tick before the robot reads "carrying".
12. **2D and 3D agree for arm robots and for a floor with no robot placed** (item 6). Why: the 3D readout notes the difference today instead.

### For the owner

1. **The real floor is robust to any one block, which makes the check a quiet demo.** Of 92 cells, 78 change neither the path nor the margin, 11 change the path only, 2 lower the margin from 3 to 2 only, and 1, (6,9), does both; none changes the verdict or the length. That is the honest result. Say if you want a floor with a real chokepoint as a second sample, or a "sweep all 92 and mark the cells that change something" button (7 to 15 ms a cell in the browser, unthrottled).
2. **Cells on the drawing are a selection shortcut of 22 to 36 px**, with every action on 44 × 44 buttons. Confirm that reading of the tap-target rule.
3. **The readout has no reward and no collision count**, because the playback has neither at tick level, and it says so. Confirm the sentence, or ask for the plan-wide check alone.
4. **"Back to tick 0"**, not "Reset", for the playback; "Reset view" for the camera.
5. **3D Pause steps back to the whole tick** (up to one cell). The alternative that keeps the robot where it stopped leaves the picture between two ticks while the readout names one.
6. **2D and 3D still differ for arm robots and for a floor with no robot placed.** The 3D readout says so in a line under the rows. On the no-robot floor 3D's tick line also counts 1 item (the one it plans for the robot it draws) while the scene draws every fleet's item box. Making the two views agree, or having 3D draw no robot when none is placed, is a separate change.
7. **New copy to sign off** (every string, old -> new, under "Wording for the owner"). On `/foundry`: the heading "Single-cell check", its three sentences (the third now reads "The unblocked floor is computed in this tab when the page loads; each blocked floor is computed when you press."), the off-screen result line a screen reader hears ("Blocked column 6, row 9. Oracle verdict: …", built from the rows' own words), the nine selected-cell lines (none selected, blocked, and one for each of the seven kinds of cell), the five row names and their values, the scope line, the arrow buttons' names, "Block this cell", "Clear this cell", "Reset floor", and the three new legend entries. On `/proving-ground`: "Step", "Back to tick 0", "Reset view", the readout's tick line, its four column names (Fleet, Robot, Cell, Load), "carrying" / "empty", the two 3D notes with the row they belong to in front ("F2 AR1 · fixed arm, drawn at its start cell"; "F1 · no robot placed: 3D draws one at the start cell and plans one item for it", which read "… draws one at the start cell" until the close-out), the dash in the Robot cell of a robot the editor did not place, and the planner line.
8. **Length on a phone.** `/foundry` is 1004 px longer at 360 px (7007 to 8011), and the tick readout adds about 326 px to the playback stage at 375 px. These are one-off measurements; no test holds the page's length. Accept, or ask for the check's rows or the readout's planner line to sit behind a disclosure.
9. **The tick is carried between views only after a view has been used.** Say if an untouched 2D view under reduced motion (last tick) should also open 3D on its last tick; today 3D opens on its first, as before M3.
10. **The editor's readout is taller on phones.** With the tool the page opens on it is 96 px in place of 72 px at 375 and 430 px (the page is 24 px longer there), and up to 144 px at 360 px with the longest tool name. Its height can still change when the tool, the robot type, the fleet or the floor changes, never while pointing at cells or pressing a control below the grid. A fixed height for every tool would be 144 px at 360 px for a sentence that is most often three lines (924 of the 1,744 in Avenir Next); say if you prefer that.
11. **After the render check.** Three things a visitor can now see, none of them new copy: on a touch screen no `/foundry` button lifts when tapped (every button on the page, since they share the rule); on a phone, a floor with an item no route reaches shows the 3D progress sentence on its own line under the bar for the whole run (the row is 83 px tall in place of 45 px), where before the sentence appeared at the end and was cut off; and from 768 px the gap after "Tick 9 of 22" is one digit wider until the tick reaches 10. Separately, the progress sentence has rendered at 16 px regular since before M3 because its `font` rule in `App.css` is invalid; say if it should be the 11.5 px semibold that rule asks for (under the 12 px floor) or stay as it is.
12. **After the second render check.** On a touch screen a tapped playback button on `/proving-ground` no longer keeps its hover look. The page's two eyebrows ("02 · Watch the playback", "03 · Inspect the result") are 12 px in place of 11 px; the eyebrows on `/reference-check` were still 11 px after that repair and are 12 px since M3 resumed (item 13). Two things for a later pass, neither changed: many older controls still keep a hover look after a tap (128 of 172 on `/proving-ground`, 2 of 23 on `/foundry`, none of them M3's), and the suite's touch project does not in fact run with reduced motion, though its config asks for it.
13. **The eyebrows on `/reference-check` are 12 px** (resumed pass), and since the close-out so are the last 11 px texts in its main column: the empty state's eyebrow "Your result will appear here", the result's three scope labels and its table heads. The page is 28 px longer at 360 px and 5 px longer at 1280 px than before the resumed pass, and on a phone "Need more than this browser demo?" takes two lines. The shared 11 px rules are unchanged on `/verify`, `/security` and `/over-grant`; say if those should follow. Sign off, or say if the page should keep 11 px, which is under the 12 px floor.
14. **Whether the font check becomes a gate.** `npm run test:e2e:fonts` is committed and is in no gate and no CI workflow. It takes about five minutes a font on this Mac. On a Linux runner Verdana is absent, so the Verdana pass would stop at its first step and say so; the DejaVu Sans pass would find the font in the system folders once it is installed (`fonts-dejavu-core`). It needs Node 22.18 or newer; the CI job that runs the browser suite has Node 20. Choose: leave it a command run by hand before a release, add it to `make gates-all`, or give it a CI job of its own.
15. **The `/proof` hero's balance.** At 1680 px and wider, in Verdana, the copy column ends 64 px below the ladder (43 px in the site font, where the test allows 48). The font check leaves that one test out and says so. Accept it as it is, or ask for a hero whose two columns end level by construction (for example a last card on each side that takes up the slack), which is a design change and wants a render check of its own.
16. **A one-tick gap between "picked" and "carrying".** The planner counts an item as picked at the tick its robot reaches the item's cell and marks the robot as carrying from the next tick. So on the starter floor at tick 6 the readout says "2 of 3 items picked" while every robot row reads "empty", and at tick 9 "3 of 3" while AM1 reads "empty" until tick 10; in 3D the item box is gone at the pick tick and the cargo shows a tick later. The readout is faithful to the plan and the tests hold it so; with Step this is now a picture a visitor can rest on. Accept it, or ask for the count to read as items reached rather than picked. Changing the planner is outside M3.
17. **The tick carry under reduced motion (item 9) is unchanged.** A review proposed reporting every tick, which is less code and would open 3D on the last tick after an untouched reduced-motion 2D view. That is the choice item 9 asks for, so the code was kept and a test now holds today's behaviour; answer item 9 and the change is two lines.

## Release 8, M7 — the review-request dialog tells the truth

Spec: M7.1 (CT-01, RS-01), M7.2 (AX-07), M7.3 (SS-08). All three findings reproduced on the tree at `8af7346` before any change: the new spec `tests/e2e/r8-m7-lead-dialog.spec.ts`, run against that tree's `index.html`, `enhance.ts` and `cinematic.css`, failed all 14 of its Chromium tests (four fields still visible after an accepted request; "Thanks, request received." after 404, 500, abort and a 200 with neither flag; the submit button lost focus while sending; the Name message far from its field). The three new handler tests failed on the old handler (200 for text/plain and for a foreign Origin; no `allowed_mentions`).

### What changed

- **Two outcomes, two states** (`apps/origin-web/index.html`, `apps/origin-web/src/home/enhance.ts`). The tick and "Thanks, request received." show only when `/api/lead` answers with `stored` or `delivered` true. A 404, 500, network error, 200 with neither flag, or no answer in 10 s (an `AbortController`) shows a separate block with no tick: the heading "Request not confirmed", one sentence, the address as a link, Copy address (the existing copy control, revealed only where the Clipboard API exists), an Open email button and Close. The old static heading and the "We couldn't reach our server…" paragraph are gone.
- **The form goes after an outcome.** `public/home.css` sets `.field{display:grid}` and `.modal__actions{display:flex}`, which beat the browser's `[hidden]` rule. One rule scoped to the dialog, `#lead-form [hidden] { display: none; }`, is in `public/cinematic.css`, which only the home page loads; `home.css` is not edited, so the legal pages' stylesheet version line is unchanged. Only `index.html`'s `cinematic.css?v=` changed (by `css-version-lint --fix`).
- **No second request.** The handler refuses a submit while one is in flight and after one is accepted in the same opening of the dialog. Reopening the dialog starts a fresh form view (four fields, values kept as before).
- **The mail app no longer opens by itself.** The old failure path set `window.location.href` to a `mailto:` link. Now the details go into the Open email button's link and nothing opens until the visitor presses it.
- **Validation messages** (M7.2). Name and Work email each have their own message element directly under the input, named by the input's `aria-describedby`. A hidden message keeps its one line (visibility, not display), so the submit button does not move when a message appears. The focused invalid field keeps the danger border and halo (a rule in `cinematic.css` that outranks the focus rule). Editing the field removes `aria-invalid` and hides its message. On an invalid submit the whole field, message included, is scrolled into the dialog's view (`focus({preventScroll:true})` then `scrollIntoView({block:'nearest'})`): with focus alone WebKit 26.6 scrolled only to the input and left the message below the fold at 320 × 256. One line "* required" sits under the dialog's intro. The shared `#lead-error` is now used only for the rate-limit message.
- **Busy, still focusable.** While sending, the submit button carries `aria-disabled="true"` and `aria-busy`, not `disabled`, so keyboard focus stays on it; its width is held so the shorter "Sending…" does not move Cancel.
- **The phone target on the address.** The address link in the new block has no class, so the existing phone rule for inline links gives it a 44 px+ target (50 px tall at 360 and 375 px). The unused `.modal__success-mail` rule stays in `home.css` (not edited).
- **Handler** (M7.3, `apps/origin-web/functions/api/lead.ts`). A POST whose `content-type` is not `application/json` gets 415 before anything else; a POST whose `Origin` header differs from the request's own origin gets 403 (compared with the request URL, so www and preview hosts keep working; a request with no `Origin`, as from curl, is not refused). The webhook body carries `allowed_mentions: { parse: [] }`, and its text escapes `&`, `<` and `>` and puts a zero-width space after every `@`, except in the validated e-mail address, which keeps its `@` so it can be copied (it is still `&<>`-escaped). The Resend e-mail is plain text and unchanged. Two existing tests that posted without a content type (the oversized-body test and the admission tests) now send `application/json`, as the site's dialog always has.

### Measured (one-off, local dev server, `/api/lead` stubbed; Chromium 149 from the suite's Playwright, WebKit 26.6 build `webkit-2359` and Firefox build `firefox-1543`, the last two started by path)

Re-measured after the repair below, in all three engines; the same to within 1 px except where noted; positions are from the dialog's top edge.

| | 375 × 667 | 1280 × 800 | 320 × 256 |
|---|---|---|---|
| Form view, dialog content / visible height | 905 / 629 px | 833 / 762 px | 929 / 218 px |
| After an accepted request: visible field rows; dialog height | 0; 333 px | 0; 307 px | 0; 218 of 358 px |
| After a failure: heading top–bottom; address top–bottom; dialog height | 36–61; 133–183 (Chromium 132.5–182.5); 309 px | 36–61; 122–144 (Chromium 121–143); 239 px | 36–85 (two lines); 157–234 (two lines, broken after the @); 218 of 359 px |
| Empty Name: message top below the input's bottom; border of the focused field | 6 px; rgb(178, 58, 48) | 6 px; rgb(178, 58, 48) | 6 px, inside the view; rgb(178, 58, 48) |

- The form view is about 142 px taller than before M7: the "* required" line (22.4 px plus 8 px margin), the two held field-message lines (20.3 px each) and the held three-line rate-limit slot (61 px plus 10 px margin). At 1280 × 800 the form no longer fits: content 833 px in a 762 px dialog, so the dialog scrolls 71 px; at rest the submit button's bottom is at 698 px and the privacy note is below the fold. "Please enter a valid work email." takes one line (20.3 px) at 320 px wide.
- Not-sent state at 360 and 375 px: the address on its own line, in one piece, the link 240 × 50 px, Copy address 88 × 44, Open email 128 × 44, Close 85 × 44.
- No answer: the not-sent state replaces "Sending…" within the 11 s the test allows (the client aborts at 10 s; the whole hang test took 10.6 s in WebKit); Cancel's box did not change while sending.
- An invalid submit sends no request (0 POSTs counted).

### Tests

- `apps/origin-web/tests/e2e/r8-m7-lead-dialog.spec.ts` (new): an accepted request (0 visible fields, submit hidden, two further `requestSubmit()` calls send 0 POSTs, heading contains "received" and takes focus, reopening shows 4 fields); 500, 404, abort and 200-with-neither (no tick, no /received/i anywhere in the dialog's text, heading and address inside the dialog's box without scrolling, Open email carries the details, the page is not navigated, every control at least 44 × 44 on the phone project, reopening shows 4 fields); a hang (busy button keeps focus and `aria-disabled`, Cancel does not move, the not-sent state within 11 s); empty Name at 1280 × 800 and 320 × 256 with `overflow-anchor: none` (gap 0–12 px, in view, `aria-describedby` resolves, red border while focused, submit button does not move, one keystroke clears it, "* required" present, 0 POSTs). The phone project measures 375 × 667, the desktop project 1280 × 800.
- `apps/origin-web/functions/api/lead.test.ts`: four handler cases (415 text/plain, 403 cross-origin, each with 0 upstream calls; `allowed_mentions.parse` equals [] with `<`, `>` and `&` escaped and the address intact; same-origin JSON still `ok: true`).

### Gates for this pass

All local; nothing committed, pushed or deployed. `npx vitest run` in `apps/origin-web`: 1009 passed. `npx eslint . --max-warnings=0`, `npx tsc -b` and `node scripts/css-version-lint.mjs`: clean. `node scripts/honesty-lint.mjs`: clean (21 served pages, 195 React copy files). The M7 spec with `backlog`, `a11y` and `r6-p4-tap-targets`, both projects: 232 passed, 114 skipped, 0 failed. Earlier in the pass, `backlog`, `feedback`, `investor-ready`, `pass2-p2-home`, `pass2-recordings-home`, `smoke`, `a11y`, `a11y-interaction`, `r6-p4-tap-targets`, `design-accessibility`, `pass2-followup-home` and `r8-release`, both projects: 482 passed, 130 skipped, 0 failed. The M7 spec in WebKit 26.6 by path (a temporary config outside the repository): 14 passed, 2 skipped. `npm run test:e2e:fonts` on the M7 spec: Verdana and DejaVu Sans each 14 passed, 0 failed, 2 skipped, 0 server restarts. Not run in this pass: `make gates-all`, the whole of `npm run test:e2e`, Firefox. Nothing under `public/trust/` or `public/proof/` was rewritten.

### Wording for the owner

Every visitor-readable string M7 adds or changes, as old -> new. All are in the review-request dialog on `/` (`apps/origin-web/index.html`, `apps/origin-web/src/home/enhance.ts`).

- Under the intro: (none) -> "* required".
- Success paragraph: the page's static "We'll follow up at the email you provided." was always replaced by the script with "We’ve received your request and will be in touch at the email you provided."; that second sentence is now the static text. Heading "Thanks, request received." unchanged, now shown only when the server confirms.
- Failure heading: "Thanks, request received." (shown on failure) -> "Request not confirmed". The evaluation suggested "Not sent yet"; it was not used because after a 10 s timeout the request may in fact have arrived, and "not confirmed" is true in every failure case.
- Failure paragraph: "Your email app should open with your details ready to send. If it doesn’t, reach us directly:" and "We couldn't reach our server, so your email app will open so you can send it directly. Or email bohueilin@originphysicalai.com." -> "We could not confirm that your request reached Origin. Please email it instead: bohueilin@originphysicalai.com".
- Failure controls: (none) -> "Copy address" (and its status "Address copied" / "Copy unavailable — select the address", the existing control's words); (none) -> "Open email"; (none) -> "Close".
- Validation messages "Please enter your name." and "Please enter a valid work email.": words unchanged, now under their own field instead of one shared line above the buttons.

### Review fixes

- **Reopening clears the field messages.** `openLead()` now clears both field messages and `aria-invalid`, so an invalid submit followed by Cancel and a reopen no longer shows "Please enter your name." or the red border on a fresh form.
- **Field messages are announced.** `#lead-name-error` and `#lead-email-error` carry `role="alert"`, so the message is spoken even when the invalid field already had focus (Enter pressed inside it). `aria-describedby` is unchanged; a screen reader may read the message twice when focus also moves to the field.
- **Reopening while sending.** If the visitor closes and reopens the dialog while a request is in flight, the title, intro, intent and button label are left as they were (still "Sending…", still `aria-disabled`), so the outcome that follows belongs to the request shown. Before, the button showed another intent's label and refused a click silently.
- **WebKit check is manual.** The Playwright config runs Chromium only. The M7.2 test now scrolls the dialog to its bottom before the invalid submit and also checks that the whole Name field (input and message) is inside the dialog's view. Measured: with `showFieldError` reverted to a plain `input.focus()`, both M7.2 tests still pass in Chromium, because Chromium's focus scroll already shows the whole field. The 320 × 256 case that needs `scrollIntoView` reproduced only in WebKit 26.6 and is a one-off manual check, not a CI guard.
- Tests added to `apps/origin-web/tests/e2e/r8-m7-lead-dialog.spec.ts`: reopen after an invalid submit (no message, no `aria-invalid`); both messages have `role="alert"`; close and reopen while sending (still "Sending…", then "received" and 0 visible fields once the stubbed answer arrives). The three failed before the change. After it: the M7 spec with `a11y`, both projects, 68 passed, 4 skipped; `eslint`, `tsc -b`, `css-version-lint` and `honesty-lint` clean. No visitor-readable string changed.

### Repair: four findings from the independent check

Each reproduced in Chromium, Firefox and WebKit before the change. The measurements above replace the old ones, which no longer held (the address had since gained its 50 px phone target).

- **The address broke mid-word** at 320 px ("…originphysicalai.co" / "m"), from `overflow-wrap: anywhere` on the paragraph. That rule is gone; the address starts its own line (`<br>`) and may break only at a `<wbr>` after its @. It is one line from 360 px up and two at 320 px ("bohueilin@" / "originphysicalai.com"). At 1280 the not-sent dialog is 26 px taller (one more line). An `inline-block` wrapper was tried first and dropped: Firefox sized it a fraction of a pixel too narrow and split the address at 375 px.
- **The 320 × 256 claim was untrue and still is.** There the heading wraps to two lines and the address's second line sits below the 218 px fold, so the visitor scrolls once to read it. 320 × 256 is not an acceptance size; at 375 × 667 and 1280 × 800 the heading and the whole address are in view with no scrolling (the M7.1 tests).
- **A 429 pushed the buttons down 54.8 px**, because `#lead-error` sat above them and took no space while hidden (true before M7 too). It now sits under the buttons, above the note, on a held three-line slot (`visibility`, as the field messages; the message takes three lines at 320 and 360 px, two from 375 px up). Measured in all three engines at 320, 360, 375 and 1280 px: the buttons, the note and the dialog's scroll height do not change when it appears. The slot is held only while the buttons are shown (`.modal__actions:not([hidden]) + #lead-error`), so the outcome views carry no empty space. The 429 path still keeps the form and the entered details (`backlog.spec.ts`).
- **The outcome heading could open cut off.** After a submit from the bottom of a short dialog, Firefox kept the old scroll position and cut the heading's first line at 320 × 256; Chromium and WebKit scrolled the close button out of view. `showOutcome` now sets the dialog's `scrollTop` to 0 and focuses the heading with `preventScroll`, so each outcome view opens at its top in all three engines.
- Tests added to `apps/origin-web/tests/e2e/r8-m7-lead-dialog.spec.ts`, each failing in Chromium before the change: a 429 leaves the layout positions (`offsetTop`, so the hover lift on the pressed button does not count) of both buttons and the note unchanged, with `overflow-anchor: none` and the message in the dialog's view (both projects); the accepted and the not-confirmed states at 320 × 256 open with `scrollTop` 0, the heading and the close button in view, and the address broken nowhere but after its @. No visitor-readable string changed.
- Gates: the M7, `backlog`, `a11y` and `r6-p4-tap-targets` specs, both Chromium projects: 240 passed, 118 skipped, 0 failed. The M7 spec in Firefox (`firefox-1543`) and WebKit 26.6, desktop, by path (a temporary config outside the repository): 28 passed, 0 failed. `eslint`, `tsc -b`, `css-version-lint` and `honesty-lint` clean. Nothing under `public/trust/` or `public/proof/` was rewritten.

### Awaiting the owner's yes

1. **A daily notification ceiling for `/api/lead`** (SS-08): keep storing every admitted lead, stop notifying after, for example, 50 a day, inside the same admission function. Why it waits: it needs a new migration applied to the production database.
2. **A separate `LEAD_HMAC_SECRET`** (SS-08): stop using `INSFORGE_API_KEY` as the key for the per-address admission hash (`apps/origin-web/server/leadAdmission.ts` line 11). Why it waits: it needs a new Pages secret set in the dashboard.
3. **An edge rate rule on `/api/*` as a required launch step** (SS-08): change `docs/DEPLOY.md` from optional to required. Why it waits: a dashboard step and a deploy-protocol change; answering GET with 405 does not protect the Functions quota (`_routes.json` sends every `/api/*` request to the worker), so only the edge rule does.
4. **The stale `.modal__success-mail` rule and the older focus rule in `home.css`** (CT-01, AX-07): both are now dead or overridden for the dialog. Why it waits: editing `home.css` changes the stylesheet version line on the legal pages.

### For the owner

1. **New copy to sign off**: the not-confirmed state ("Request not confirmed", its sentence, Open email) and the "* required" line (every string above).
2. **The mail app no longer opens on its own after a failure.** Before, a failed submit sent the browser to a `mailto:` link straight away; now the visitor presses Open email. Say if the automatic hand-off should come back.
3. **A second request in one opening of the dialog is refused once one is accepted; reopening allows another** (values kept). Say if an accepted request should also clear the form.
4. **Cross-site posts are refused.** Any client that posts to `/api/lead` with another site's `Origin`, or with a content type other than `application/json`, now gets 403 or 415. The site's own dialog is the only client in this repository.
5. **The webhook text puts an invisible zero-width space after `@`** in every field except the e-mail address, so a pasted name such as "@everyone" cannot ping a channel even where `allowed_mentions` is ignored. Copy a name from the admin queue rather than from the chat if it contains an `@`.
6. **The dialog is about 71 px taller in its form view**, and at 1280 × 800 it now just fills the window (0.3 px of the note's last line past the edge, no scroll). Accept, or ask for the "* required" line to share the intro's last line.

### Follow-up (M7b: feedback triage W14, W16, W06, G2, G4, G4b)

Spec: `docs/roadmap/backlog/M7b.md`. Where it and the triage's additions differ, the triage wins; they did not differ here. Each finding was re-checked on the tree at `5d91ef2` first: the not-sent state had no way to send again; `/api/lead` passed no abort signal to its store, webhook or e-mail calls, so the three new deadline tests got no answer within 10 s of fake time; nothing checked byte-preserved files after a gate run. The not-sent panel already opened at the dialog's top with the fields hidden and their values kept (G2), so that part needed no change; two tests now pin it.

#### What changed

- **Try again** (W14; `apps/origin-web/index.html`, `apps/origin-web/src/home/enhance.ts`, `apps/origin-web/public/cinematic.css`). The not-sent panel's buttons are Open email, Try again, Close. Try again is a second submit button in the same form, so it sends the values still in the (hidden) fields: the same body, once. The form is never cleared by a not-sent answer; Close and reopen shows the four fields with their values, and there is no "Edit request" control. While it sends, Try again carries `aria-disabled` and `aria-busy` and stays focused; it holds both its labels in one grid cell (the pattern of the demo's Play button), so "Sending…" replaces "Try again" without changing its width, and its accessible name follows the drawn label ("Try again" at rest, "Sending…" while busy, as Request review's does; neither label is `aria-hidden`, and the one not drawn is `visibility: hidden`, which leaves it out of the name). Close and reopen while Try again sends shows the not-sent panel still sending, not the form: `openLead` resets the view only when nothing is in flight, as it already did for the title and labels. On a received answer the panel gives way to the received state (`showOutcome` now hides the other panel). On the panel a 429 counts as one more not-sent answer, because the form's rate-limit line is hidden there and showing it would push the panel down. A busy button in the dialog keeps `pointer-events` (`#lead-modal .btn[aria-busy="true"] { pointer-events: auto }` in `cinematic.css`): `home.css`'s `.btn[aria-busy="true"] { pointer-events: none }` ended the hover lift under a resting mouse, so Request review and Try again dropped 1 px when pressed, and a second mouse press went to the button row behind and took focus to the dialog. The submit handler already ignores a press while sending. `home.css` is not edited, because the legal pages load it. The panel's buttons wrap to a second row instead of squeezing their labels: at 320 to 375 px Close (and at 320 px Try again too) goes to the second row. `index.html`'s `cinematic.css?v=` changed through `css-version-lint --fix`; `home.css` and the legal pages are not edited.
- **One deadline** (W16; `apps/origin-web/functions/api/lead.ts`, `apps/origin-web/server/leadAdmission.ts`). `onRequestPost` starts one 8 s `AbortController` on entry and passes its signal to admission and to the store, webhook and e-mail fetches; the timer is cleared when the handler answers. Admission keeps its own 5 s limit inside it (`AbortSignal.any([deadline, AbortSignal.timeout(5000)])`). A call cut off by the deadline reads as not stored or not delivered through the existing paths; a deadline during admission answers 503 `admission_unavailable`, as an admission outage does today. No new response field. After admission the store and the notification (webhook or e-mail) run side by side under that one deadline, not one after the other: on the first build a store that never answered used up the whole 8 s, the notification was then sent an aborted signal, and the request was wholly lost (`stored: false, delivered: false`, so the visitor saw not-sent). Now a hung store still leaves the notification its time, and a hung notification the store's. The two calls never depended on each other.
- **The Origin header** (G4, G4b): unchanged. A POST with no `Origin` goes on to the other checks; `Origin: null` gets 403. Both are now pinned by tests.
- **Byte-preserved files guard** (W06; `scripts/check-preserved-files.mjs`, `Makefile`). A dependency-free Node script runs `git diff --name-only HEAD` over `apps/origin-web/public/trust/`, `public/proof/`, `public/legal/`, `public/robots.txt`, `public/sitemap.xml` and `apps/origin-web/insforge.toml`, exits 1 and names each file that differs (staged or not, deletions included), else exits 0. Where it cannot compare with HEAD (no git checkout) it still exits 1, with one line instead of git's usage text and a stack trace. No waiver flag (the M5.4 waiver is later cut). `make preserved` runs it, beside `make honesty`.

#### Measured (local dev server, `/api/lead` stubbed to 500; Chromium 149 from the suite's Playwright; positions from the dialog's top edge)

| | 320 × 568 | 360 × 640 | 375 × 667 | 1280 × 800 |
|---|---|---|---|---|
| Not-sent dialog height (content = visible) | 413 px | 363 px | 363 px | 238 px |
| Heading top, height | 36, 49 (two lines) | 36, 25 | 36, 25 | 36, 25 |
| Address top, size | 157, 159 × 76 | 132, 240 × 50 | 132, 240 × 50 | 121, 232 × 22 |
| Open email; Try again; Close (left, top, w × h) | 28,286 128×44; 28,341 119×44; 157,341 85×44 | 28,237 128×44; 166,237 119×44; 28,290 85×44 | 28,237 128×44; 166,237 119×44; 28,290 85×44 | 28,167 128×43; 166,167 119×43; 294,167 85×43 |

- Before the wrap rule, the three buttons squeezed into one row: at 320 px Try again was 46 px wide with its label spilling out, at 375 px 73 px wide. No page-wide sideways scroll at any of the five widths measured (320, 360, 375, 760, 1280).
- While Try again sends, the heading, Open email, Try again and Close keep their boxes (to the pixel, with `overflow-anchor: none`), in both Chromium projects.
- Handler, on vitest's fake clock: a store that never answers, a webhook that never answers, and a 5 s admission followed by a store that never answers each get their answer at the 8 s deadline, within the 8.5 s the tests allow; a deadline that ends during admission answers 503 with no call after admission.
- Guard: clean tree, exit 0; one byte appended to `apps/origin-web/public/trust/gates-summary.json`, exit 1 naming that file; after `git checkout --` of it, exit 0. The rewrite was simulated; `make gates-all` was not run in this pass.
- Busy buttons under a resting mouse: before the fix, in Chromium 149, WebKit 26.6 (build 2359) and Firefox (build 1543), Request review and Try again each dropped 1.0 px when pressed (672.9 to 673.9 px at 1280 × 800, 447.2 to 448.2 px in WebKit), and in Chromium a second press moved focus from the button to the dialog. After it, 0 px and focus unchanged in all three. WebKit never focuses a clicked button (focus goes to the dialog on the first press as at rest), so the test asserts that the second press leaves focus where the first left it, and that it is the button outside WebKit.
- Handler with mocks that reject at once on an aborted signal, as `fetch` does: a hung store now answers `stored: false, delivered: true` at the deadline (the first build answered `delivered: false`).
- Not measured in this pass: the whole M7 spec in Firefox and WebKit beyond the run listed under the gates.

#### Tests

- `apps/origin-web/tests/e2e/r8-m7-lead-dialog.spec.ts`, four tests, both projects (phone 375 × 667, desktop 1280 × 800): (1) with a 500 then a 200 `stored: true`, after the 500 the dialog is at `scrollTop` 0, the heading, address and Try again are in the dialog's view with nothing visible above the heading but the close button, Try again is named "Try again" and is at least 44 × 44 on the phone, the four fields hold the typed values; Try again sends exactly one more POST whose body equals the first, the received state shows and the panel hides, no third POST follows, and Close then reopen shows four fields; (2) after a 500, Close then reopen shows the four fields, visible, with their values; (3) Try again keeps focus and position while busy, its drawn label is "Sending…", its accessible name is "Sending…" while busy and "Try again" after the answer, a second Enter sends nothing, and a 503 answer leaves the panel, with no "received", and no control moved; (4) Close and reopen while Try again sends shows `#lead-unsent` with Try again still `aria-busy` and no field visible, and the 200 that follows shows "received" and hides the panel, after two POSTs. Tests 1 and 3 failed before the change (no `#lead-retry`); test 2 passed, as the tree already kept the values. On review, test 3's busy-name check failed on the first build (the name was empty: the "Sending…" span was `aria-hidden` and "Try again" was `visibility: hidden`) and test 4 failed (the reopened dialog showed the form with an idle Request review); both pass after the fix. A received answer does not clear the form either; whether it should waits on M7 owner question 3.
- `apps/origin-web/functions/api/lead.test.ts`: store hang -> `stored: false, delivered: true`; webhook hang -> `delivered: false`; no Origin -> 200 and stored; `Origin: null` -> 403 and 0 fetches. `apps/origin-web/functions/api/lead-rate-limit.test.ts` (real admission): 5 s admission then store hang -> `stored: false, delivered: true`; admission hang -> 503 `admission_unavailable`, one fetch. The mocks reject at once on a signal that has already aborted and when it aborts later, as `fetch` does; the first build's mocks answered a webhook on an aborted signal, which hid that a hung store also cut off the notification. With fetch-like mocks the two store-hang tests (`stored: false, delivered: true`) failed on that build (`delivered: false`) and pass now that the store and the notification run side by side. The three deadline tests failed before the change ("no answer within 10 s"); the two Origin pins passed before and after.
- `apps/origin-web/tests/e2e/r8-m7-lead-dialog.spec.ts`, two more tests, both projects: with the mouse resting on Request review, and on Try again, a press leaves the button's top where it was at rest (read after two frames and once its transitions end), and a second press keeps focus where the first left it (the button, outside WebKit) and sends nothing more. All four failed with the new `cinematic.css` rule removed, in Chromium (both projects) and in WebKit and Firefox.
- `scripts/check-preserved-files.test.mjs` (new; run by `make gates-all` beside `media-copy.test.mjs`): a copy of the guard run outside any git checkout exits 1 with one line on stderr. It failed on the first build (usage text and a stack trace).

#### Gates for this pass

All local; nothing committed, pushed or deployed. Counts are on the tree after the second review's fixes. `npx vitest run` in `apps/origin-web`: 1015 passed in 119 files. `npx eslint . --max-warnings=0`, `npx tsc -b`, `node scripts/css-version-lint.mjs` and `node scripts/honesty-lint.mjs` (21 served pages, 195 React copy files): clean. `node --test` on `scripts/media-copy.test.mjs`, `scripts/check-preserved-files.test.mjs` and `apps/origin-web/scripts/recording-contract.test.mjs`: 11 passed. The M7 spec, both projects: **34 passed, 6 skipped** (by project), 0 failed; its two new tests with `--repeat-each=10`: 40 passed. The M7 spec in WebKit 26.6 and Firefox, desktop, through a temporary config outside the repository: 40 passed. `backlog`, `feedback`, `investor-ready`, `pass2-recordings-home`, `r6-p1-motion`, `r6-p2-hero`, `smoke` and `release-polish`, both projects: 315 passed, 22 skipped, 0 failed. `npm run test:e2e:fonts -- r8-m7-lead` (a filtered run, not the full check): Verdana and DejaVu Sans each 34 passed, 0 failed, 6 skipped, 0 server restarts. `node scripts/check-preserved-files.mjs`: exit 0. Not run: `make gates-all`, the whole of `npm run test:e2e`. Nothing under `public/trust/` or `public/proof/` was rewritten by a gate run; the one-byte simulation was restored with `git checkout --`.

#### Wording for the owner

- Not-sent panel, new control: (none) -> "Try again". While it sends, its drawn label is "Sending…" (the word the submit button already uses), and its accessible name is the same "Sending…", marked busy (the first build named it "Try again" in this record but gave it no name at all while busy).
- No other visitor-readable string changed.

#### Awaiting the owner's yes

1. **OQ18: the Open email link carries the visitor's details in its `mailto:` body** (`apps/origin-web/src/home/enhance.ts`, the not-sent branch of the submit handler: name, work email, company, blocker). Left as built, behind a press, and not widened. Proposed choices: keep it; or send only the subject and the address, and let the visitor paste. Why it waits: it trades convenience against M4.3's rule of no personal data in any URL; the owner's call (CT-01, RS-01, F40).
2. **"Copy your message"** (W15, optional): a button on the not-sent panel that copies the four values as plain text, no URL. Why it waits: new copy and an optional item outside the first cut (F40).
3. **An idempotency key or safe retries** (OQ15, later cut): the dialog sends one key per draft, and `/api/lead` stores and notifies once per key. Why it waits: removing duplicates on the server needs a migration. Until then, a Try again after a timeout in which the first request did arrive can store a second row (F42).
4. **The daily notification ceiling, a separate `LEAD_HMAC_SECRET` and the edge rate rule on `/api/*`**: unchanged from items 1 to 3 above (SS-08, OQ15). Not built.
5. **Naming the kind of failure, or a reference id**, on the not-sent panel (F41, Q13): not built; nothing is shown beyond what `lead.ts` already returns.

## Release 8, M8 — a record that arrives in a /verify link

Spec: M8.1 (FI-01, TE2, BM-01, AX-01 for the Verify button), M8.2 (LB-07). One press for every arrival is the owner's answer to owner question 3 (OQ7 in `docs/roadmap/share/FEEDBACK_TRIAGE.md`, adopted on 2026-11-28), so nothing is checked and nothing scrolls until the visitor presses. Both findings reproduced on the tree at `8cc35bd` before any change (Chromium 149, after a default run on `/reference-check` and a press on "Re-verify it on /verify", link 5,637 characters): `/verify` opened at scrollY 0 with focus on the body; the specimen's "4 of 12" at y = 294 (1280 × 800) and y = 745 (375 × 812); the Verify button at y = 2,354 and y = 3,637; "Loaded from a shared link" at y = 2,117 and y = 4,375; no sign above the fold that a record had arrived. The three Labs pages linked a bare `href="/verify"`. The new spec failed 8 of 9 tests on that tree for those reasons (no bar; a bare `/verify` href), and its Enter-on-Verify test failed with the `disabled` attribute put back (focus on the body).

### What changed

- **An arrival bar in the first viewport** (`apps/origin-web/verify.html`, `apps/origin-web/src/verify/VerifyPage.tsx`). A one-line script at the top of the hero adds `vfy-link` to the page when the address has a `#a=` fragment, before the first paint; the bar's box (164 px tall below 761 px, 84 px from 761 px) and the example labels are then already in place when the app fills the bar, so nothing under them moves on arrival. The app writes into the box through a portal: "A record arrived in this link. This record was not uploaded." with a state line and one filled "Verify this record" button. The bar restates nothing from the record. A link that cannot be decoded shows its existing message in the same box, with no button. The cold-load page is unchanged (the bar and the hero label are `display: none` without `vfy-link`).
- **One press checks the link record** with the page's own `runVerify`, the routine the Verify button uses; the verdict word and the counts are the verifier's. The result card takes focus (`tabIndex=-1`, `focus({ preventScroll: true })`) and the verdict is scrolled to the top of the view (`useCheckVisibility` gained an optional `block`; instant under reduced motion, as before). If the visitor has edited the box or loaded something else, the press puts the link record back first. The state line reads "Checked below." once the link record has been checked and goes back to "Not checked yet." when the box changes; the bar's height does not change.
- **"Example, not the record in your link"** shows on the hero specimen whenever the address has a `#a=` fragment (placed before the first paint, before anything is decoded, so removing it later would move the page), and on the one-click panel (`TamperInspector.tsx`, a `linked` prop) only when the link's record was decoded. The specimen is not hidden.
- **Verify keeps focus** (AX-01, Verify only): `aria-disabled` while the box is empty, with an early return in the handler for an empty box or a check in progress, instead of `disabled`. The muted look is tied to the empty box, a lasting state, not to the few milliseconds of a check. `brand-media` and `feedback` still see it as disabled (`toBeDisabled` reads `aria-disabled`).
- **Kept:** the "Loaded from a shared link. Nothing was uploaded — the artifact travelled in the URL fragment." note, the fragment clearing (`location.hash` is empty after load), and the analytics tag's fragment-free `page_location`.
- **The Labs links carry their record** (M8.2): `/proving-ground`, `/simulation` and `/operations` build their "Re-verify it on /verify" href with `verifyHref()` (`apps/origin-web/src/shared/shareLink.ts`, next to the codec), which returns `/verify#a=…`, or plain `/verify` when the record would not fit in a link (over 8,000 characters). `/reference-check` now builds its link with the same helper, so all four Re-verify links come from one place. The downloads are unchanged.

### Measured (local dev server; Chromium 149 from the suite's Playwright; WebKit 26.6 build `webkit-2359` and Firefox build `firefox-1543` by path, desktop, through a temporary config outside the repository)

| After a default run and "Re-verify it on /verify" | 375 × 812 | 1280 × 800 |
|---|---|---|
| Arrival: scrollY; bar top–bottom | 0; 131–295 | 0; 143–227 |
| "Verify this record" box and top | 163 × 49 at y = 230 | 163 × 44 at y = 163 |
| Specimen "4 of 12" (now under the bar, labelled) | y = 974 (was 745) | y = 442 (was 294) |
| After one press: focus; verdict top; "12 of 12" top (viewport) | the result card; 180; 474 | the result card; 180; 469 |
| Check time ("Checked … ms") | 4–6 ms | 4–6 ms |

- The filled bar's own height, measured at 320, 360, 375, 430, 760, 761, 768, 960, 1280 and 1919 px: 163, 163, 163, 158, 134 px below 761 px and 78 px from 761 px, each inside its reserved box; unchanged by the press.
- The three Labs hrefs after signing, default page state: 2,309 characters on `/proving-ground`, 2,044 on `/simulation`, 2,054 on `/operations`; following each shows the bar, the shared-link note, the downloaded file's `payload_digest` in the box, and code 0 after one press.

### Tests

- `apps/origin-web/tests/e2e/r8-m8-arrival.spec.ts` (new). At 375 × 812 and 1280 × 800: scrollY 0 and an empty hash on arrival; the bar with "This record was not uploaded" and a Verify control of at least 44 × 44 wholly in the first viewport; the filled bar fits its reserved box; every "4 of 12" on the page sits in a card that shows the example label; after Enter on the bar's button the verdict equals `verifyArtifact` run in Node on the record the page holds (UNTRUSTED), the lead reads the `replayPolicyEvaluation` count (12 of 12), focus is on an element holding the verdict and the scorecard, the verdict is in view, and neither the bar's height nor the specimen's position changed; after Back and then Forward `location.hash` is empty; and no request since the hand-off, third-party ones included, carries the fragment or its first 32 characters in its URL, body or Referer. A truncated link shows the could-not-be-decoded line in the bar in the first viewport, no example label on the one-click panel, and the hero's label still visible. At 320 × 640 and 360 × 640 the filled bar fits its reserved box and sits inside the viewport (no press needed), so the fallback-font run covers the narrowest phones too. A record checked with the clock set 400 days later reads VOID, as `verifyArtifact` says for that time. After an edit, the bar puts the link record back and checks it. Enter on Verify keeps focus on it. `/verify` with no link shows no bar and no visible example label, and no "Verify this record". axe (WCAG 2 A and AA) on the arrival state: 0 violations. For each Labs page: the href matches `^/verify#a=[A-Za-z0-9_-]+$` and is at most 8,000 characters, the arrival shows the bar and the shared-link note, the box's `payload_digest` equals the downloaded file's, and one press shows code 0, the code `verifyArtifact` returns.

### Gates for this pass

All local; nothing committed, pushed or deployed. `npx vitest run src/verify src/shared`: 43 passed. `npx eslint . --max-warnings=0`, `npx tsc -b` and `node scripts/css-version-lint.mjs`: clean. `node scripts/honesty-lint.mjs`: clean (21 served pages, 195 React copy files). The M8 spec, both Chromium projects: 24 passed. With `a11y-interaction`, `a11y`, `brand-media`, `feedback`, `evidence-diagrams`, `investor-ready`, `motion`, `pass2-p2-verify`, `product-freshness`, `r6-p1-blue`, `r6-p2-tool-heroes-a`, `r6-p3-precision`, `r6-p4-tap-targets`, `r7-subpages`, `r8-m2-tamper-and-diff`, `r8-release`, `release-polish`, `smoke`, `pass2-sim-ops`, `pass2-labs-proof` and `design-authority` (run before the last three M8 tests were added), both projects: 671 passed, 158 skipped, 0 failed. The M8 spec in WebKit 26.6 and Firefox, desktop: 23 passed, 1 skipped (the axe test in WebKit, where axe-core stalls the page under automation; it runs in both Chromium projects). `npm run test:e2e:fonts` on the M8 spec: Verdana and DejaVu Sans each 22 passed, 0 failed (before the axe test was split out). Not run: `make gates-all`, the whole of `npm run test:e2e`. Nothing under `public/trust/` or `public/proof/` was rewritten; no byte-preserved file and no `<head>` text changed (the new CSS rules are in `verify.html`'s existing inline `<style>`; the one-line script is in the body).

- **WebKit is checked by hand, not by a committed gate.** The spec asks for the M8.1 acceptance in Chromium and WebKit; `apps/origin-web/playwright.config.ts` runs Chromium only, and the WebKit runs above went through a temporary config outside the repository with a WebKit build started by path (this Playwright wants a build the local cache does not hold). A committed WebKit project was not added: it would fail wherever that build is missing. The spec's WebKit skip on the axe test applies only to those manual runs.

### Review fixes

- Filled-bar fit at 320 and 360 px, measured by the new tests: inside the 164 px box in Avenir (Chromium), Verdana and DejaVu Sans (`npm run test:e2e:fonts -- r8-m8-arrival`: each 28 passed, 0 failed, 0 skipped, 0 server restarts). The phone min-height stays 164 px.
- The one-click panel no longer shows the example label for a link that could not be decoded (`linked={SHARED.arrived && !SHARED.error}`); the hero label stays for that case (see Wording). The new damaged-link assertions failed before the change.
- Gates: the M8 spec, both Chromium projects: 28 passed. `npx vitest run src/reference-check src/shared src/verify`: 73 passed. `npx eslint . --max-warnings=0`, `npx tsc -b` and `node scripts/honesty-lint.mjs` (repository root): clean. Nothing under `public/trust/` or `public/proof/` was rewritten. No visitor-readable string changed.

### Repair: the /brief layout shift in the DejaVu Sans pass

- **Finding.** `npm run test:e2e:fonts`, DejaVu Sans pass: "the /reference-check and /brief figures do not shift the layout at 1280" measured 0.0044 of layout shift on `/brief` (limit 0.001). It passed in the normal suite and in the Verdana pass, and passed again on its own (6 of 6) and in a full DejaVu pass. The failing run took 4.9 s against 2.1 s normally: a slow run.
- **Cause.** The shift was in `/brief`'s intro, not its figure. The intro's two columns were bottom-aligned (`.brief__intro { align-items: end }` in the shared editorial stylesheet), so the heading's place was set by the lede column, which comes after it in the source. When the browser paints before the lede column is parsed, the heading is drawn high and then moves down by the lede's extra height. With CPU throttling the shift was reproduced on demand: 0.0055 with the intro's heading column as its only source, at 80x in DejaVu Sans and at 40x in Verdana. So any font can show it on a slow parse.
- **Change.** `apps/origin-web/brief.html`, existing inline `<style>`: on screen the intro's columns align at the top (`@media screen { .brief-page .brief__intro { align-items: start; } }`). The heading's place then no longer depends on what is parsed after it. Print keeps the bottom alignment, because a printed page is laid out once. The shared stylesheet is not edited, so its version line in `public/legal/*` stays as it is. No visitor-readable string changed. Visible effect at 761 px and up: the heading and kicker now start level with the lede instead of ending level with it (at 1280 × 800 the heading block sits 57 px higher; at 980, 141 px higher). Below 761 px the intro is one column and nothing changes.
- **Test (failed before the change).** `tests/e2e/pass2-p2-refcheck-brief.spec.ts`, "release 8 M8: the /brief heading stays put whether or not the lede column is there yet", at 1280 and 980: it removes the lede column and asserts that the heading column's box does not move. Before the change it moved from y = 295 to 238 at 1280, and from 380 to 238 at 980.
- **Measured after.** At 40x and 80x CPU throttling, 3 loads each, the intro no longer shifts in either font. One remaining shift at 80x, not fixed here: the shared header. In DejaVu Sans, one load in three showed 0.015 on `.site-nav`; in Verdana, 0.00003 on `.brand`. The cause is the same kind, a paint made while the header is half parsed. The header's rules are in `home.css`, which the legal pages also load, so it is listed for the owner below rather than built.
- **Gates.** `pass2-p2-refcheck-brief`, `editorial`, `design-reflow`, `r6-p3-proof-brief` and `r6-p4-tap-targets`, both Chromium projects: 160 passed, 118 skipped, 0 failed. DejaVu Sans pass of `pass2-p2-refcheck-brief`: 21 passed. `node scripts/honesty-lint.mjs`, `npx eslint .` and `node scripts/css-version-lint.mjs`: clean. Nothing under `public/trust/` or `public/proof/` was rewritten.

### Triage fixes (G3, W23)

- **Bar wording (G3).** `apps/origin-web/src/verify/VerifyPage.tsx`: the bar's second sentence is now "This record was not uploaded." instead of "Nothing was uploaded.", because the analytics tag still makes requests on `/verify`. The spec's assertions were changed first and failed (5 of 9 in `desktop-chromium`) on the old wording. The filled bar's height is unchanged at every width measured (163 px at 320, 360 and 375; 158 at 430; 134 at 760; 78 from 761 px up), inside its reserved box in Avenir, Verdana and DejaVu Sans.
- **Fuller leak test (W23).** `apps/origin-web/tests/e2e/r8-m8-arrival.spec.ts`: the arrival test records every request after the hand-off, third-party ones included (the route aborts those after they are recorded, so none leaves the machine), and fails if a URL, a request body or a Referer header holds the fragment or its first 32 characters; it then goes Back and Forward and asserts `location.hash` is empty. Shown failing first: a temporary POST to a third-party host with the fragment in its body, added to `VerifyPage.tsx` for one run, made both arrival tests fail with "body of https://leak.example.invalid/w23"; the break was then removed.
- **Gates.** The M8 spec, `smoke` and `pass2-p2-verify`, both Chromium projects: 147 passed, 1 skipped, 0 failed. `npm run test:e2e:fonts -- r8-m8-arrival`: Verdana and DejaVu Sans each 28 passed, 0 failed. Nothing under `public/trust/` or `public/proof/` was rewritten.

### Repair after the independent check

- **The 375 × 812 row was stale.** Measured again on the current tree, after the arrival press, in Chromium, WebKit 26.6 and Firefox, with and without reduced motion and after a 3 s wait: the verdict's top is at 179.7 px (Firefox 180.2) and "12 of 12" at 473.7 px (Firefox 474.2). The table now says 180 and 474. The 1280 × 800 row (180; 469), the arrival rows and the specimen's 974 and 442 measured as recorded. The check took 4 to 6 ms in these runs, not 7.
- **Owner question 3 is answered.** The opening paragraph and "Awaiting the owner's yes" said it was open; the owner adopted one press for every arrival (OQ7, 2026-11-28). The wording now says so. The tree already did this; no code changed for it.
- **What the leak test covers (W23).** The route aborts every request that is not to the local server, the analytics script included, so the tag never loads and its own beacon is never made; the request check alone could not see what that beacon would carry. The arrival test now also checks the beacon's inputs on the page after the press: no `dataLayer` entry, no address and no referrer holds the fragment's first 32 characters, and the `config` entry's `page_location` has no `#`. Shown failing first: a temporary `dataLayer` push of `location.href` in `sharedFromUrl`, before the fragment is cleared, made both arrival tests fail with `["dataLayer"]` while the request check still passed; the break was then removed. The tag itself is not run (no request leaves the machine), so what the tag reads beyond these inputs is not tested.
- **A link opened in a tab already on `/verify` now arrives** (pre-existing). Going from `/verify` to `/verify#a=…` in the same tab is a same-document navigation: no page load ran `sharedFromUrl`, so the bar and the box stayed empty and the fragment stayed in the address bar (reproduced in Chromium, WebKit and Firefox). `apps/origin-web/src/verify/VerifyPage.tsx` now reloads the page on a `hashchange` to a `#a=` fragment, with `history.scrollRestoration = 'manual'` so the reload opens at the top. The record then arrives by the one path a fresh load takes, the pre-paint bar box included. HTTP never carries a fragment, so the reload sends none. Like following any link, the reload drops whatever the box held. New test "a /verify#a= link opened in a tab already on /verify arrives in the bar": from 1,500 px down `/verify`, open the link in the same tab; the bar and the shared-link note show, the box holds the record the link decodes to, the hash is empty, scrollY is 0, and no request or tag input holds the fragment. It failed in both Chromium projects before the change (empty bar); with a `scrollTo(0)` before the reload instead of the manual restoration, mobile-chromium reopened at scrollY 192, so that version was dropped.
- **Gates.** See the W03 log in `docs/roadmap/CHECKPOINT_LEDGER.md`, "M8 repair after the independent check".

### Wording for the owner

Every visitor-readable string M8 adds, as old -> new. All are on `/verify` and appear only when a record arrives in the link.

- Top of the hero: (none) -> "A record arrived in this link. This record was not uploaded." with the state line "Not checked yet." -> "Checked below." after the press, and the button "Verify this record". The region is named "Record from this link" for screen readers. "Checked below." is used rather than keeping "Not checked yet.", which would be false after the press; it is the shortest true wording that stays on one line at 320 px. The second sentence was first built as "Nothing was uploaded." and changed in the triage pass (G3) to "This record was not uploaded.", because the analytics tag still makes its own requests on `/verify`, so "nothing" said more than is true. The separate "Loaded from a shared link. Nothing was uploaded — the artifact travelled in the URL fragment." note is unchanged.
- Damaged link: "That shared link could not be decoded. Paste the artifact itself below." — words unchanged; now also in the bar at the top, not only in the result card.
- Hero specimen and the one-click panel: (none) -> "Example, not the record in your link". For a link that cannot be decoded, the hero specimen keeps this label (its words stay true: the specimen is not the record in the link) and the one-click panel does not show it. Say if the hero should drop it in that case; that would need its line reserved in both states so nothing moves.
- The Labs pages' "Re-verify it on /verify →": words unchanged; the link now carries the record.

### Awaiting the owner's yes

Answered: check on arrival or on one press (owner question 3; FI-01, TE2, BM-01). The owner adopted one press for every arrival (OQ7, 2026-11-28), which is what the tree does; nothing waits on it.

1. **Restore the signed state on Back from `/verify` to a Labs page** (LB-07). Proposed: keep the last signed record in `sessionStorage`. Why it waits: the site states 0 stored items on every route, and the finding's own verifier could not establish the loss in a real browser (the back-forward cache may restore the page). Not built; the link now carries the record, so it is no longer lost by following it.
2. **A line under the `/reference-check` recording about the new arrival** (FI-01's recommendation). Not built: that take pastes the downloaded file into `/verify` rather than following the link, so it does not show the old arrival, and recording captions are a settled owner decision.

### For the owner

1. **New copy to sign off**: the bar's sentences, its button, its two state lines and the example label (every string above).
2. **The hero is taller when a record arrives** (84 px plus a 28 px gap on desktop, 164 px plus 28 px on a phone, and the label's line on the specimen): the specimen's "4 of 12" moves from y = 294 to 442 at 1280 × 800 and from 745 to 974 at 375 × 812. A page opened without a link is unchanged.
3. **AX-01 beyond Verify is not in M8**: Run on `/reference-check`, "Sign + verify" on `/security`, the `/proving-ground` buttons, the `/verify` example buttons and the home walkthrough's Prev and Next still use `disabled` and can drop focus to the body. The fix is the same pattern; it belongs to a later milestone.
4. **`/brief` intro alignment (M8 repair).** On screen the intro's heading now starts level with the lede instead of ending level with it, so a slow parse cannot move it. Say if you want the old bottom alignment back; any bottom alignment brings the shift back.
5. **The shared header under a very slow parse.** At 80x CPU throttling it can shift once while half parsed: 0.015 in DejaVu Sans. The fix would be in `home.css`, and changing that file changes its version line in `public/legal/*`, so it waits for your yes. Update (Release 8, M9 repair after gates round 2): the `.brand` half is now built page by page (see that section); the `.site-nav` half still waits, because holding the nav still while its links arrive needs a layout choice. Update (Release 8, T2A repair after gates round 2): on `/brief` and `/reference-check` only, the nav and the header's button group are not drawn until the header has arrived, which needs no layout choice (see that section); the other 12 site-header pages still wait.

## Release 8, M9 — cheap defects on the pages a reviewer opens first

Spec: `docs/roadmap/backlog/M9.md`, M9.1–M9.7, with its "Additions from the feedback triage" (W10, W01, W02 and the stamp fix), which win where they differ from the older text. The owner adopted OQ2, OQ5 and OQ17 on 2026-11-28, so W01, W02 and the stamp fix are built and W10's sentence is approved. Where the additions differ: M11.1 is done here in full (the published-digest check, the CLI check and the trace scope sentence without "proves"; the `env:verify` pointer is dropped for TR-A002 only, as TE1's recommendation scopes it, and kept for every other trace), and the name check folds look-alike names as G1 says.

Every finding was re-measured on the tree at `a093f9d` before any change (local dev server; Chromium 149 from the suite's Playwright, WebKit 26.6 build `webkit-2359` started by path; one-off probe outside the repository). Each reproduced as the spec says, with these differences:

- `/app` header: 173 px at 320, 360, 375 and 430 px and 133 px at 768 and 960 px in both engines; brand at x = 0; no menu button; `html` with no class. `/trust` measured 75 px below 430 px and 87 px at 768 and 960 px.
- Links whose tap lands on another link: the two named (`/labs` "verification workbench" -> "what runs today and what is only proposed"; `/reference-check-vs-runtime` "Inspect the trust model" -> "Walk three scripted agent scenarios (/app)") at 360, 375 and 430 px, plus one the spec did not name: `/proving-ground` at 430 px, "Origin Labs" -> "agent reference check" in the hero note, in both engines. 3 at 430 px, 2 at 360 and 375 px.
- `/trust` data table: 7 split words (Chromium) and 12 (WebKit) at 360-430 px, first column 88 px (Chromium) and 63 px (WebKit); at 768 px 4 and 9 split words. `/brief` legend: "match" split in WebKit only.
- `/proof` "Copy command" at 375 px: label 2.5 px (Chromium) and 2.7 px (WebKit) past the right border; "soon" and "now" badges computed identically (rgb(231, 238, 223) on rgb(43, 82, 59), solid border).
- 404 at 360-430 px: text at x = 30 (34.4 at 430), image at x = 20, brand bottom = code-line top; no mark; illustration `loading="lazy"`. Explainer h2 gaps 10, 10, 16, 0, 0 px. `/trust` phone diagram: the connector crosses "separately agreed pilot work".
- CT-15's "line under the chain figure" is the build-time trace caption, which prints the summary file's `verify_command` ("npm run proof:verify"); that file is byte-preserved, so the new root alias is what makes the caption true.
- `/proof` code block at `a093f9d`: the copied text was `npm run proof:verify` and the second form `node scripts/verify-tr-a002.mjs tr-a002.json`; at the repository root the first prints npm's missing-script error.

### What changed

- **M9.1 `/app` header** (`apps/origin-web/app.html`). The inline `nav-ready` line in the head and the shared navigation module (`/src/home/enhance.ts`) before `</body>`, as `/proof` has them; the inline "No-JS burger fallback" block (with its zero side padding) is gone. No inline rule was needed to hide the menu button without JavaScript: `home.css` already hides the button's box when `nav-ready` is absent, and the no-JS test now covers `/app`. One header action, as before. `/app` is in `release-polish.spec.ts`'s compact-header list. Side effect to note: `enhance.ts` also binds the site's click tracker, so the analytics tag `/app` already loads now receives the same `data-analytics` click events as the other 13 header pages.
- **M9.2 `/app` scripted states.** The audit-chain card reads "audit chain · illustrated, not computed here" in ink at 12 px (the rule is `.p__b .chain`: a bare `.chain` lost to `.p__b p` and drew ink-soft at 14 px in all three engines), and links the computed chain, TR-A002 on `/proof`. The JSON's `audit_chain` is "illustrated, not computed". The identity row says "(scripted)"; the proposal badges read "Completed (scripted)". The lede says "scripted". The refund scenario's four log times and its approval time are TR-A002's (`proxy.held` 17:00:09, `approval.granted` 17:00:15, `proxy.executed_sandbox` 17:00:18, `proxy.blocked` 17:00:30), and each line names the event its time belongs to: the first reads "Proxy held · approval required" (it read "Proposal received · proxy held", but TR-A002's `proposal.created` is 17:00:00) and its owner is `payments-on-call`, as in `tr-a002.json`, so "This mirrors TR-A002" stays true. The real-money clause is gone. Under each download: the file carries no digest or signature and `/verify` reports it as unrecognized (the test runs `/verify`'s own `verifyArtifact` on the downloaded file and reads "UNRECOGNIZED"), with links to `/verify` and `/reference-check`. Four honesty-lint rules hold `app.html` to no "hash-chain · valid", no `"audit_chain": "valid"`, no "identity verified" and no "real-money"; put back, each original string fails the lint (shown for the first two: exit 1).
- **M9.3 one lockup.** `/app` drops its second logo and the 512 px PNG (`/origin-logo-2026-09-28.png`); "Evidence Console" stays as a plain eyebrow line beside the "Illustrative console · simulated scenario data (scripted)" label. The 404 page shows the site's SVG mark beside the wordmark, and its illustration loads eagerly. The `/foundry` footer line moves with M20; the legal header is the owner's.
- **M9.4 commands that run where the page says.** The Copy button copies `node apps/origin-web/scripts/verify-tr-a002.mjs`; the block says to run it at the root of a clone, with Node alone, and its second form uses the same root-relative path. The repository root's `package.json` gains `"proof:verify": "node apps/origin-web/scripts/verify-tr-a002.mjs"`, so the byte-preserved summary's `verify_command` and the trace caption are true at the root. The button's accessible name is "Copy command (verify)"; it no longer shrinks in its row (`flex: none`), and its width and height are held while its label changes, so nothing beside or below it moves (at 320 px the row was 54 px and became 44 px on a press before this; with the width alone held, WebKit drew the "✓" from a taller fallback font and `main` grew 0.22 px at 1280 px). Both labels it can show fit the held width: "Copied ✓" and, when the copy fails, "Copy failed"; the spoken status on failure still reads "Copy unavailable — select the command" (`data-copy-fail-said`). Its three command lines wrap only at a space or right after a slash, by the same markup as `CommandText` written into the static page (`.tr2-verify__cmd`: a `nowrap` span per piece, `<wbr>` after each slash); the copied and selected text is unchanged. `/security`'s over-grant panel (also shown on `/over-grant`) and the two `/foundry` bench reports each print their `--check` command beside the JSON link, the line it prints, and that the repository's dependencies must be installed (`npm ci`): `overgrant-bench` imports a workspace package, and `floor-gate-bench` and `fleet-bench` run esbuild through `npx --no-install`. Checked from a copy of the tracked files with no `node_modules`, Node's own directory alone on `PATH` and an empty `HOME`: all three exit 1 (the two esbuild scripts with npx's "missing packages: esbuild"). A copy that ran without `node_modules` was reaching an esbuild installed elsewhere on that machine. Each command and its printed line wrap only at a space or right after a slash (`src/shared/CommandText.tsx`: each piece between those points is `nowrap`, with `<wbr>` after a slash), not inside "origin-web" or "--check"; the text a reader selects is unchanged. `/foundry` takes the digest in that line from the fetched report; `/security` takes it the same way from the fetched `/trust/over-grant-bench.json` (16 characters reserved, so the line does not reflow when it arrives), and the test runs the command and compares.
- **M9.5** (`apps/origin-web/proof.html`'s own style block): `.proof-page .rungs .rung__badge--soon` draws "Not earned yet" with a transparent ground, a 1 px dashed `--line-2` border and `--ink-soft` text. `editorial.css` and the legal pages are untouched. The rung badges, the digest label, the trace's field labels (`.spec dt`) and "Verify this artifact yourself" were 11 px; all four rules in `proof.html` are now `--fs-12`, so every line of text in `/proof`'s `main` is at least 12 px at 360 px.
- **M9.6** `overflow-wrap: normal` on `.trust-page .editorial-table :is(th, td)` (`trust.html`) and on `.brief-page .brief-stages__key li` (`brief.html`), in the pages' own style blocks.
- **M9.7** The two named pairs are lists with an 8 px gap (`.mode-links` on the explainer, `.note-links` on `/labs`). The list gap alone did not keep the boxes apart: the shared rule pads an inline link `calc(22px - .5em)` above and below, and at 375 and 430 px the lower link's box still covered the bottom 15% of "Inspect the trust model". So below 761 px the links in those lists, in the `/proving-ground` hero note (whose words stay as they are) and in `/app`'s panel notes take a box that reaches only downward (`padding-top: 0; padding-bottom: calc(44px - 1em)`, still at least 44 px tall). A box can then overlap only what follows it, and what follows paints over it, so no link's text is covered whatever the line spacing. On the explainer, the links in both cards sit 12 px under their paragraph (they sat directly under it, in the first card too). The `/trust` phone diagram's label sits 12 px right of the connector on two lines (`scripts/evidence-diagrams.ts`). The 404 text and image share a 24 px left edge below 761 px, with 8 px under the brand (a style block in `public/404.html`). The explainer's five h2s sit 12 px above the next block.
- **W10** The recording sentence on `/`, `/reference-check`, `/over-grant` and `/verify` ends at "(965215b).". The commit is typed in each of the four static pages (it was at `a093f9d` too; nothing generates it). What holds it is a test: `r8-release.spec.ts` reads `commit` from the take each page plays (`scripts/recordings/shot01.json` for `/` and `/verify`, `shot04.json` for `/reference-check`, `shot02.json` for `/over-grant`), checks it equals the manifest's `release.commit`, and asserts each page's served sentence equals the sentence built from it; all four pass. Generating the sentence at build time would be a larger change than W10 needs. Both specs assert it does not contain "do not alter".
- **W01** `apps/origin-web/src/verify/detect.mjs`: any name that reads as TR-A002 after trim, NFKC, removing `\p{Cf}`, mapping `\p{Pd}` to "-" and upper-casing gets the TR-A002 lines, and a new "published digest" line: PASS when `final_digest` is the published digest, otherwise VOID with no code: "this is not the published trace: final_digest <12>… is not the published ca1d4690206e…". The trace scope sentence now reads "A green chain means … not by itself evidence that the events describe a real run." (no "proves"); a trace that is not TR-A002 keeps "Re-scoring the recorded actions needs the pinned verifier via env:verify." after it, because only TR-A002 has no score to re-run. `apps/origin-web/scripts/verify-tr-a002.mjs` checks `final_digest` against the dated summary's `final_digest` on every file, whatever its name; the "ALL CHECKS PASSED" banner is unchanged and was already conditional. Fail first: the CLI exited 0 on a re-chained copy named exactly "TR-A002"; the new unit tests failed 9 of 9 on the old `detect.mjs`.
- **W02** `packages/verifier-core/crucible.mjs` prints "the supplied agent config matches the credential's config_digest"; two code comments that said "certified" now say what is checked. honesty-lint holds that file to `/certified/i`; with the old line put back it exits 1. Note: the bare credential example never reached that line (it has no live config); the `reference` example did, so the reworded line was visible on `/verify` before.
- **Stamp fix** (`apps/origin-web/src/shared/gateStamp.ts`, used by `enhance.ts` and by `trust.html`'s inline module). A release-stamped summary reads "Built from commit <commit> on <date>; release gates passed at build time." in ink (home: `--ink-soft`, the strip's normal text; `/trust`: `--ink`) at any age; when a suite did not pass it reads "…; at build time N of M suites succeeded; K did not." in `--danger`, and the `/trust` receipt gives the same count. An unstamped local snapshot keeps its 14-day rule and amber. `public/trust/gates-summary.json` is not edited; the tests stub it.

### Measured after the change

Same probe, Chromium 149 and WebKit 26.6:

| | Chromium | WebKit |
|---|---|---|
| `/app` header at 320 / 360 / 375 / 430 / 768 / 960 px (`/trust` the same) | 75 / 75 / 75 / 75 / 87 / 87 px | 75 / 75 / 75 / 75 / 87 / 87 px |
| `/app` brand x | 16 px to 375, 24 px from 430 | same |
| Links whose tap lands elsewhere, 19 routes × 360, 375, 430 px | 0 | 0 |
| `/trust` table split words, 360-768 px; first column | 0; 126 px (135 at 768) | 0; 112 px |
| `/brief` legend split words | 0 | 0 |
| Copy command label inside its border at 375 px | 12 px each side | 12 px each side |
| "Not earned yet" badge | transparent, dashed, rgb(78, 91, 72) | same |
| 404 text / image left edge; gap under brand | 24 / 24 px; 8 px | same |
| Explainer h2 gaps | 12, 12, 12, 12, 12 px | same |

- **`/app` transfer at 390 × 844, not met.** Production build (`vite build` into a scratch folder, `vite preview`), every response the page made with the analytics tag blocked, text compressed with brotli at quality 11 here (images as served): 34.6 KB in 6 responses (page 9.3 KB, `home.css` 18.8 KB, `enhance.ts` chunk 5.7 KB, its CSS and the module-preload helper 0.6 KB, the SVG mark 0.2 KB); 41.4 KB with gzip. The spec's 33 KB is the evaluation's 51 KB less the PNG; it does not count the navigation module M9.1 adds. The PNG (18.7 KB) is no longer requested. The same method on the old page's parts gives about 47 KB, so the evaluation's compression ran about 8% larger than this estimate.

### Tests

- New: `tests/e2e/r8-m9-app.spec.ts` (header parity at six widths with the menu opened and closed, the 320 × 256 focus walk in both directions, the scripted wording in all three scenarios at 1280 and 375 px, the TR-A002 times and owner read from `tr-a002.json`, one brand image and no PNG, the 404 lockup), `r8-m9-proof.spec.ts` (the copied text run in a temporary checkout that holds only the tracked files it needs, with only Node's own directory on `PATH`; `npm run proof:verify` at the root; the label gap; nothing below moves on a press at 320 and 375 px; the three bench notes against the real `--check` output; the badge's computed style and contrast; the five forged names on `/verify` against `verifyArtifact`), `r8-m9-layout.spec.ts` (word-split Range scan; a link sweep that hits nine points over each line of each link's text (10, 50 and 90% across and down), not its padded box; the diagram, 404 and h2 checks), `r8-m9-stamp.spec.ts`. Unit: `src/verify/publishedProof.test.ts` (re-chained copies under six names), `src/verify/exampleWording.test.ts` (every `/verify` example), `scripts/verify-tr-a002.test.mjs` (the CLI on six names).
- Updated for the new behaviour: `investor-ready.spec.ts` (release stamp), `backlog.spec.ts` and `editorial.spec.ts` (the button's name and copied text), `r6-p1-blue.spec.ts` (the block's first comment), `r6-p2-tool-heroes-b.spec.ts` (the block's root-relative script path), `r6-p3-recordings.spec.ts` and `r8-release.spec.ts` (W10), `release-polish.spec.ts` (`/app`).
- Every new end-to-end test failed on the old tree for the reason it names, except four: the two byte-identity guards (dated proof files; `editorial.css` and the legal pages) and the local-snapshot amber test, which pin what must not change, and the W01 `/verify` test, which was written after `detect.mjs` changed; its unit and CLI counterparts were shown failing first.

### Gates for this pass

All local; nothing committed, pushed or deployed. Not run: `make gates-all` (the full gate stage follows). Nothing under `public/trust/` or `public/proof/` was rewritten (`scripts/check-preserved-files.mjs`: all byte-preserved files match HEAD).
- `npx playwright test` (the whole suite, both Chromium projects, before the WebKit-and-Firefox edits below): 1,574 passed, 309 skipped, 0 failed (5.6 min). After those edits, `r8-m9-*`: 46 passed, 36 skipped.
- WebKit 26.6 (`webkit-2359`) and Firefox (`firefox-1543`), desktop, through a temporary config outside the repository: `r8-m9-*`, `r6-p3-recordings` and `r8-release`: first 107 passed, 5 failed, all Firefox: the word scan counted the break in "local/backend" (after a slash, not inside a word) and the no-move check tripped on 0.0004 px; the scan now reads runs of letters and digits and the check allows 0.01 px. Then `r8-m9-layout` and `r8-m9-proof` in both engines: 48 passed. The M9 specs skip only `mobile-chromium` (their viewports are set), so they run in any desktop project.
- `npm run test:e2e:fonts -- r8-m9- r6-p3-recordings release-polish`: Verdana and DejaVu Sans each 109 passed, 0 failed, 39 skipped, 0 server restarts (a filtered run, not the full check).
- `npx vitest run` (apps/origin-web): 1,032 passed. `packages/verifier-core`: 88 passed. `node --test scripts/verify-tr-a002.test.mjs`: 4 passed. `node src/verify/selftest.mjs`: all pass. `npx eslint . --max-warnings=0`, `npx tsc -b`, `node scripts/css-version-lint.mjs` and `node scripts/honesty-lint.mjs` (196 React copy files, 66 launch contracts): clean.

### Repair after the independent check

Seven findings, all reproduced, all page fixes (described in place above): the chain label's colour, the 0.22 px WebKit move on "Copied ✓", tap boxes that still covered the lower part of a link above (plus one more on `/app` at 430 px in WebKit that the nine-point sweep found), 11 px text on `/proof`, commands broken inside a word, the explainer cards' missing gap, and the refund line that put the proposal at `proxy.held`'s time. Each new assertion failed on the tree before the fix: chromium, WebKit 26.6 and Firefox, 13 + 27 failures. After: `npx playwright test` (both Chromium projects) 1,579 passed, 314 skipped, 0 failed; WebKit and Firefox `r8-m9-*` 92 passed, 0 failed; `npm run test:e2e:fonts -- r8-m9-` 51 passed, 0 failed in each font; vitest 1,037 passed; eslint, `tsc -b`, `css-version-lint`, honesty-lint (197 React copy files, 66 launch contracts) and `check-preserved-files` clean. Nothing committed, pushed or deployed.

### Repair after gates round 2: the header brand under a half-parsed paint

- **Finding.** Font check, DejaVu Sans pass: "the three tool heroes load without layout shift" measured 0.0000093 on `/proof` at 1919 px. Reproduced 1 in 40 under the DejaVu Sans server with 8 workers; the test now names what moved: `a.brand`, 36 x 36 at y 25 becoming 119.6 x 48 at y 19.
- **Cause.** A paint made while the header was half parsed: the brand's logo was in the DOM, its name not yet. The brand's height came from the name's line box (48 px), and the header centres the brand, so the name's arrival moved it up 6 px. Any font can show it on a slow parse; the DejaVu Sans server's large head makes the parse slower.
- **Change.** The 14 site-header pages, existing inline `<style>`: on screen `.site-header .brand` holds `min-height: 48px` (44 px at 680 px and below, the heights it already had) and `.site-header .brand__name` has `line-height: 1`, so the name can change only the brand's width. The shared stylesheet is not edited, so the legal pages' version line is unchanged. Measured on the 14 pages at nine widths from 360 to 1919 px: brand, logo, header and main boxes unchanged; the name's glyphs move at most 0.2 px. No visitor-readable string changed.
- **Test (failed before the change).** `tests/e2e/r8-m9-layout.spec.ts`, "W03: the header brand stays put whether or not its name is there yet": 14 pages at six widths; removes the name and asserts the brand's top and height do not change.
- **Not built.** The `.site-nav` half of owner item 5 above (links appended to a right-aligned nav move the earlier ones left).

### Repair after the second independent check

Three findings, each checked against the tree first.

- **The Copy command failure path squeezed its row (major, introduced by this milestone).** Reproduced in Chromium with `writeText` rejected and, separately, with no Clipboard API and `execCommand` returning false: the button grew from 112 to 245.5 px; the label beside it went to 10.9 px wide at 320 px, 18.5 at 360 and 33.5 at 375; `main` grew 414, 208 and 100 px until the label returned. Cause: the failure label is wider than the held width, and `flex: none` (added here) let the button take the label's room. Change: that button's visible failure label is "Copy failed", which fits the width the rest label holds, and its spoken message stays the long one (`data-copy-fail-said`, read by the page's copy handler; the address control is unchanged). `flex: none` stays, since neither label can now exceed the held box. Test (failed before, on the move itself): `r8-m9-proof.spec.ts`, "a Copy command that fails (rejected|unavailable) at 320/360/375/1280 px squeezes and moves nothing": row height, label width and height, button width, the next block's top and `main` unchanged (within 0.01 px), the label 8 px inside its border, the status naming what to do.
- **The `/proof` code block broke at hyphens at 375 px.** Reproduced in Chromium: "verify-" / "tr-a002.mjs" on both node lines and "tr" / "-a002.json" on the curl line. Change: the static equivalent of `CommandText` (above, M9.4). Test: the bench break scan now includes `/proof`'s three `.tr2-verify__cmd` lines (failed with three breaks before the change).
- **W10's commit is typed, not generated.** True, and it predates this milestone; the record said the spec "builds it", which read as if the page did. Corrected above; no code change, since the committed test holds all four pages to the manifests.

After: `r8-m9-proof` 28 passed in the Chromium desktop project, and 56 passed in WebKit 26.6 (`webkit-2359`) and Firefox (`firefox-1543`) through a temporary config outside the repository; `npm run test:e2e:fonts -- r8-m9-proof` 28 passed in each of Verdana and DejaVu Sans; the specs that read the block or its neighbours (`backlog`, `editorial`, `r6-p1-blue`, `r6-p2-tool-heroes-*`, `r6-p3-recordings`, `r7-subpages`, `pass2-p2-proof`, `smoke`, `r8-release`, `release-polish`, `r8-m9-*`), both Chromium projects: 390 passed, 75 skipped, 0 failed. Nothing under `public/trust/` or `public/proof/` changed.

### Repair after the third independent check

Three minor findings, each reproduced in Chromium first; the new assertions failed before the change (9 failures) and pass after in Chromium, WebKit 26.6 and Firefox.

- **Keyboard focus after a fallback copy on `/proof`.** With no Clipboard API, Enter or Space on Copy command left focus on the body. Cause: the fallback selects a temporary textarea, which takes focus, then removes it. It predates M9. Change: the handler notes the focused element before the select and refocuses it (`preventScroll`) once the textarea is gone. Test: `r8-m9-proof.spec.ts`, "Enter|Space on Copy command (rejected|unavailable|copied) leaves focus on the button". No visitor-readable string changed.
- **`/app` header links without JavaScript.** At 320, 375 and 760 px with JavaScript off they were 40 px tall (M9 removed `/app`'s own fallback block, which gave 44 px). Change: `/app`'s inline style keeps `min-height: 44px` on `html:not(.nav-ready) .site-nav a` up to 960 px, as before. Test: `r8-m9-app.spec.ts`, "without JavaScript the /app header links are at least 44 px tall at 320/375/760 px". The other site-header pages measure the same 40 px (`/trust` checked); that is the shared `home.css` rule, owner item 7 below.
- **`/trust` stamp punctuation.** "… release gates passed at build time. · 3 suites · Actions run ↗" -> "… release gates passed at build time. Actions run ↗" (the failing form likewise drops "· N suites"). Test: `r8-m9-stamp.spec.ts` asserts no "·" follows a full stop on both stamp forms.

### Repair after the fourth independent check

Two findings, each reproduced first.

- **`css-version-lint` failed on `/app` (major, introduced by this milestone).** A comment in `/app`'s inline style named the shared stylesheet by its file name, and the lint, a CI and deploy gate, reads any such name as a reference that needs a `?v=` hash (`app.html -> home.css needs ?v=795c3699`, exit 1). Change: the comment now says "the shared stylesheet"; no `--fix` was run. After: `node scripts/css-version-lint.mjs` exits 0.
- **Copy address on `/proof` moved the page when the copy failed (minor).** The page's copy handler, which also holds Copy address, showed "Copy unavailable — select the address" on the button, wider than the held width. Change, as for Copy command: the visible failure label is "Copy failed" (`data-copy-fail`), and the announced status keeps "Copy unavailable — select the address" (`data-copy-fail-said`). The address control on `/` and `/trust` (handled by `enhance.ts`) is unchanged. Test (failed before the change): `r8-m9-proof.spec.ts`, "a Copy address that fails at 360/375/1280 px moves nothing": the button's width, its line's height, the next block's top and `main` unchanged within 0.01 px, the status naming what to do; `backlog.spec.ts` now expects the short label on `/proof` only. After: `r8-m9-proof`, `backlog`, `editorial` and `r8-m9-app` pass in both Chromium projects (120 passed, 52 skipped by design), and `r8-m9-proof` and `backlog` pass in Firefox (`firefox-1543`) and WebKit (`webkit-2359`) through a temporary config outside the repository (130 passed).

### Wording for the owner

Every visitor-readable string this milestone changes, old -> new.

`/app` (all three scenarios unless named):
- Lede: "Explore three authored scenarios …" -> "Explore three scripted scenarios …".
- Above the title: "Origin Evidence Console" (logo link) -> "Evidence Console" (plain line).
- "Actor · agent identity verified" -> "Actor · identity check (scripted)".
- Proposal badge "Verified" -> "Completed (scripted)".
- "◆ hash-chain · valid" -> "◆ audit chain · illustrated, not computed here".
- "Append-only, tamper-evident, replayable." -> "The format is append-only and tamper-evident when its hashes are computed; this page computes none. The computed chain is TR-A002 on /proof." (link).
- JSON `"audit_chain": "valid"` -> `"audit_chain": "illustrated, not computed"`.
- New under each download: "Illustrative JSON: it carries no digest or signature, and /verify reports it as unrecognized. For a record you can verify, run the reference check."
- Refund: "17:00:09 Proposal received · proxy held" -> "17:00:09 Proxy held · approval required".
- Refund: "No live money moves; any real-money path is a human-created link + signed webhook." -> "No live money moves."; times 09:41:02, 09:41:26, 09:41:27, 09:42:10 -> 17:00:09, 17:00:15, 17:00:18, 17:00:30; "payments on-call" -> "payments-on-call" (three places).

`/proof`:
- "Or clone the public repo github.com/bohueilin/Origin and run:" -> "… and, at its root, run:".
- "# in the repo — re-derive the hash chain of the published JSON" / "npm run proof:verify" -> "# Node alone, no install — re-derive the hash chain of the published JSON" / "node apps/origin-web/scripts/verify-tr-a002.mjs".
- "# or verify the *published* artifact directly:" / "node scripts/verify-tr-a002.mjs tr-a002.json" -> "# or verify the *published* artifact directly, from the same folder:" / "node apps/origin-web/scripts/verify-tr-a002.mjs tr-a002.json".
- Copy button's spoken name "Copy the verify command" -> "Copy command (verify)" (visible label unchanged).
- Copy button's label when the copy fails: "Copy unavailable — select the command" -> "Copy failed" (the announced status keeps "Copy unavailable — select the command").
- Copy address label when the copy fails: "Copy unavailable — select the address" -> "Copy failed" (the announced status keeps "Copy unavailable — select the address"; `/` and `/trust` unchanged).

`/security` and `/over-grant` (over-grant panel), new: "Re-check the published artifact from the root of a clone, with the repository’s dependencies installed (npm ci): node apps/origin-web/scripts/overgrant-bench.mjs --check prints overgrant-bench: artifact matches source (digest dd9974ed7a68d281…)."
`/foundry`, new, beside each raw report: "Re-check it from the root of a clone, with the repository’s dependencies installed (npm ci): node apps/origin-web/scripts/floor-gate-bench.mjs --check prints floor-gate-bench: artifact matches source (digest 72dc20292a16f0b2…)." and the same for `fleet-bench` (digest from the report).

`/labs`: "To run the evidence checks yourself, open the verification workbench; for the agent product, see what runs today and what is only proposed." -> two list items, "To run the evidence checks yourself, open the verification workbench." and "For the agent product, see what runs today and what is only proposed."

`/trust` phone diagram: "separately agreed pilot work" on one line -> "separately agreed" / "pilot work" (same words).

`/`, `/reference-check`, `/over-grant`, `/verify` (W10, approved under OQ17): "Each recording is pinned to the commit it was recorded at (965215b); later page-layout releases do not alter the graded artifact or verdict." -> "Each recording is pinned to the commit it was recorded at (965215b)."

`/verify` reports (W01, W02):
- New line for a TR-A002-named trace: "published digest: final_digest matches the published TR-A002 digest ca1d4690206e…" or "this is not the published trace: final_digest <12>… is not the published ca1d4690206e…".
- An artifact line for a look-alike name: "artifact is not TR-A002" (the longer "…, but final_digest is the published TR-A002 digest" stays for a renamed published copy).
- Trace scope, TR-A002: "A green chain proves the event log is internally hash-linked and sealed — tamper-evident, not tamper-proof, and not by itself proof that the events describe a real run. Re-scoring the recorded actions needs the pinned verifier via env:verify." -> "A green chain means the event log is internally hash-linked and sealed — tamper-evident, not tamper-proof, and not by itself evidence that the events describe a real run."
- Trace scope, every other trace (the /verify "Episode trace" example, env-run traces): the same old sentence -> "A green chain means the event log is internally hash-linked and sealed — tamper-evident, not tamper-proof, and not by itself evidence that the events describe a real run. Re-scoring the recorded actions needs the pinned verifier via env:verify." (only "proves"/"proof" change; the limit stays).
- Crucible: "agent config matches the certified configuration" -> "the supplied agent config matches the credential's config_digest".
- Command line (`verify-tr-a002.mjs`), new check line: "final_digest is the published TR-A002 digest".

Gate stamp (approved under OQ5), home and `/trust`:
- Release, all passed: "Gates passed at release <sha> on <date>" + "N/N suites green" (home) / green "Gates passed at release <sha> on <date> · N suites" (`/trust`) -> "Built from commit <sha> on <date>; release gates passed at build time." in ink. On `/trust` the line was briefly "… passed at build time. · N suites · Actions run ↗"; it is now the sentence followed by "Actions run ↗" with no separator, since the receipt and the table below already give the count (third independent check).
- Release, older than 14 days: amber "gate results are from the <date> release; not re-run since" -> the same sentence as above, no decay.
- Release, a suite not passed: "Gate run at release …" / "Gates failing at release <sha> on <date>" -> "Built from commit <sha> on <date>; at build time P of N suites succeeded; F did not." in the danger colour.
- `/trust` receipt: "P of N suites passed · release <sha>, <date>[, not re-run since]" -> "N of N suites passed · built from commit <sha> on <date>" when all passed, "P of N suites succeeded; F did not · …" otherwise (the second form also applies to a local run with a failure). "passed" is said under one test shared by the stamp and the receipt: at least one suite, `all_green` not false and every suite PASS. A summary with `all_green: false` whose suites all read PASS, or one with no suites, gets "P of N suites succeeded; F did not", never "passed".

### Awaiting the owner's yes

1. **Legal page header** (DC-13; owner question "May the legal pages change outside their text"). Proposed: in `public/legal/privacy-policy.html` and `terms-of-service.html`, replace `<span class="legal-logo">OR</span> Origin` with the site's mark and wordmark (`<img class="brand__logo" src="/brand/origin-mark-2026-09-28.svg" width="36" height="36" alt="" /><span class="brand__name">Origin</span>`), body text byte-identical. Waits: `public/legal/*` is byte-preserved.
2. **One shared "not earned" token and the inherited break rule** (DC-02, MC-01). Proposed: remove `.proof-page .rung__badge--soon` from `editorial.css` line 78's selector and make the unfilled dashed state the one token for the hero ladder, the rungs and home; scope `overflow-wrap: anywhere` away from table cells there. Waits: any `editorial.css` edit rewrites its version line in both legal pages. Built instead: the page-level rules above, which are right under either answer.
3. **A site-wide fix for overlapping inline-link tap boxes** (MC-12). Proposed: in `home.css`'s Gate 7 rule, the downward-only box used on the four pages (`padding: 0 4px calc(44px - 1em)`) for every inline link, so no future pair can overlap. Waits: `home.css` is loaded by the legal pages, so its version line changes. Built instead: the four places found, page by page.
6. **Text under 12 px on phones elsewhere on the site.** At 360 px, Chromium, outside `/proof`: the header's "Run reference check" pill on every site-header page (`.site-header__cta-mobile`, 11 px, `home.css`); 11 px status pills and kickers on `/app` (`.tab__n`, `.scen__badge`, `.blocked__tag`), `/trust` (`.status`), `/labs` (`.labs-card__kicker`, `.labs-status`), `/reference-check-vs-runtime` (`.status`), `/security`, `/over-grant` and `/verify` (`.workspace-eyebrow`, `.sec-pill`), `/proving-ground` (several labels, two near 11 px inside its floor figure) and `/foundry` (`.fdy-flag`, 11.5 px). Proposed: raise each to 12 px. Waits: the header pill and the shared pills are in `home.css` and `editorial.css`, so the legal pages' version lines change; the page-level ones could follow in the same pass.
4. **`/app` head text** (CT-02, ED-06). `og:description` says "tamper-evident audit trail" on a page that computes no hashes. Proposed: "Proposal, policy verdict, controlled proxy, human approval, illustrated audit chain, evidence package. Simulated scenario data (scripted)." Waits: head text needs the owner's approval by name.
5. **The rest of LB-10 and AX-12**, not in M9's change list: rename the `/app` step strip's last step "Prove" to "Record"; style the two queues as static lists; the `/capture`, `/proving-ground` and home accessible names. Proposed as written in the findings; none touches a lock.
7. **No-JavaScript header links at 40 px** (third independent check). With JavaScript off, below 961 px, the expanded `.site-nav` links on the site-header pages are 40 px tall (`home.css`: `.site-nav a { padding: 8px 0 }` at 600 px and below, no minimum height). Proposed: in `home.css`, `html:not(.nav-ready) .site-nav a { min-height: 44px; display: inline-flex; align-items: center; }` inside the 960 px query, so every page matches `/app`. Waits: `home.css` is loaded by the legal pages, so their version line changes. Built instead: `/app` only, restoring what it had before M9.

### For the owner

1. **Not run here, because they need the network:** `git clone https://github.com/bohueilin/Origin`, the `curl` line on `/proof` (already on the page before this milestone) and `npm ci`. The commands after them were run verbatim: the Node lines from a temporary checkout that holds only tracked files and Node, and each `--check` line from the repository root with dependencies installed.
2. **`/app` now runs the shared `enhance.ts`**, so its existing analytics tag gets the site's click events (OQ12 territory).
3. **The Copy command failure label** now reads "Copy failed" (the spoken status keeps "Copy unavailable — select the command"). The longer label was wider than the held width: with `flex: none` it squeezed "Verify this artifact yourself" to 18.5 px at 360 px and `main` grew 208 px for 2.2 s (see the repair above). Say if you want different words; they must fit the width "Copy command" holds.
4. **`b8f8476`** is not an ancestor of local `main` (`git merge-base --is-ancestor b8f8476 main` exit 1), so the `/trust` exclusion in the font check stays.
5. **M9.3's 33 KB for `/app` is not met**: 34.6 KB by this estimate, because M9.1's navigation module adds 6.3 KB. Say whether the limit should count the module (about 40 KB) or whether something else on `/app` should go.
6. **The Copy address failure label on `/proof`** now reads "Copy failed" too (the spoken status keeps "Copy unavailable — select the address"), for the same reason: the fourth independent check measured the long label widening the button from 95 to 262 px and moving the page 23 px at 375 px. It awaits your yes; any other words must fit the width "Copy address" holds. `/` and `/trust` still show the long label.

## Release 8 first cut: engine findings

The first cut (f4df029..b3ea3ac) was run in WebKit (webkit-2359) and Firefox (firefox-1543) as well as Chromium. Five faults were real page faults, all minor. Each predates the cut except the readout, where the cut's own fix did not work in WebKit. This cut is a fix release, so only the one whose fix is clean is fixed here: M3-readout. The other four are recorded below and left for the later cut, because the fix attempted for each was not clean. One test harness was also fixed (gate-r2). No wording changed; nothing in `home.css`, `editorial.css`, `public/legal`, `public/trust` or `public/proof` changed; no title, meta, canonical, og:, twitter: or JSON-LD changed; no inline style, no inline script and no Content-Security-Policy changed.

### Fixed

| Id | Fault | Cause | Change | Proof |
| :-- | :-- | :-- | :-- | :-- |
| M3-readout | WebKit, `/proving-ground`, 360 and 375 px: the editor readout row grew from 96 to 120 px the first time a five-line cell sentence showed after a tool or robot-type change. Everything below it moved 24 px. | The hidden sizer spans draw their sentence as `content: attr(data-size)`. React rewrote `data-size` on the same spans (`key={i}`). WebKit updated the content but kept the old layout. | `GridReadout` in `src/components/ReflectAlign.tsx`: each sizer is keyed by its place and sentence (`` key={`${i}:${text}`} ``), so a changed sentence mounts a new span. | `r8-m3-pg-tick.spec.ts:727` failed in WebKit at 360 px (K2, Humanoid: row 96 → 120) and at 375 px (I2, Autonomous forklift). After the change it passes at 360, 375 and 430 px in WebKit, Firefox and Chromium (both projects), and under Verdana and DejaVu Sans. That test walks every cell, with every tool and every robot type, and measures each sentence against the held height. New Chromium-runnable test in the same spec: "a readout sizer whose sentence changes … is a new element, not a rewritten one". It proves the cause is gone in any engine. It cannot show WebKit's stale layout; only :727 run in WebKit does. |

**gate-r2 (test harness, Firefox, `r8-m7-lead-dialog:125`).** The test "M7.1: no answer in 10 s leaves "Sending" for the not-sent state" failed once in the Firefox cut under load and passed 10 of 10 alone. Cause, measured with a probe in Firefox: the page's `setTimeout(abort, 10_000)` fired up to 446 ms late and `expect()` saw the not-sent state up to 484 ms after it was shown, and the test gave both together a 1 s window on the wall clock (an 11 s wait against a 10 s deadline). The page was not at fault. Change, in the test only: it installs Playwright's clock, pauses the page's time before Enter, checks the button still reads "Sending…" at 9 999 ms, and checks the not-sent state at 10 000 ms. Nothing was removed or loosened; the page deadline is now checked exactly, where before it was checked with a 1 s allowance. Proof: with the page deadline changed to 9 s or to 11 s, the test fails; at 10 s it passes 10 of 10 in Firefox, and 10 of 10 again with the CPU loaded (load 23). The spec passes in Chromium (both projects), WebKit, Firefox and under Verdana and DejaVu Sans. What it can no longer show: a browser whose real timers run seconds late. No page file or wording changed.

### Found and not fixed, left for the later cut

Each was fixed once in this round; an independent check found the fix not clean, and it was withdrawn completely (source and its tests). The pages are as they were at b3ea3ac.

- **WALK-mark.** What a visitor sees: in Safari and Firefox at phone widths, labels that sit after a small mark break onto two lines where Chromium keeps them on one. On the home page's walkthrough (`#demo`, stage 3, 375 px) the legend and verdict labels wrap, so the walkthrough is 1095 px (WebKit) and 1075 px (Firefox) tall against Chromium's 1001 px. On `/reference-check` and `/brief` the stage-3 legend items "miss (stricter)" and "miss (looser)" wrap at 360 to 768 px, and on `/reference-check` the "miss (looser)" verdicts in the hero and the anatomy figure wrap at every width. Cause: each page's inline style sizes the mark with `.mk { flex: 0 0 14px }` and no width; WebKit and Firefox size the label from the glyph (about 10.9 px), not the 14 px basis, so each label is about 3 px narrower than its text. Attempt: `.mk { flex: none; width: 14px }` in the inline style of `index.html`, `reference-check.html` and `brief.html`, plus `width: auto` on the preset matrix's mark in `src/reference-check/OverGrantMark.tsx`, with a new spec. Why it was withdrawn: the fix spread from one file to four, which is scope growth for a fix release, and under a wide font it shrank a mark by 1 px. `r6-p2-walkthrough:253` (375 px) and `pass2-followup-home:70` fail in WebKit and Firefox because of it, as they did at b3ea3ac.
- **WK-select.** What a visitor sees: in Safari on macOS, three pages' selects, the `/reference-check` refund-cap select, the `/proving-ground` "Load a saved floor plan" and template selects, and the `/capture` template select, are drawn 24 to 27 px tall at every width, below the 44 px tap-target minimum on phones (`r6-p4-tap-targets:34` and `proving-ground-map:65` fail in WebKit). Cause: WebKit's native pop-up look ignores `min-height` and padding. Attempt: `appearance: none` with an arrow drawn by gradients in `src/App.css` and `src/shared/product-workspace.css`. Why it was withdrawn: it removed the arrow from the `/capture` select in every engine and moved content in Chromium and Firefox, so it changed pages that had no fault. iPhone Safari was not measured.
- **FF-trace-focus.** What a visitor sees: in Firefox at phone width (375 px), on `/proof`, a keyboard user who Tabs through trace events 2 to 12 finds the focused event left below the screen. Cause: Firefox scrolls a focused SVG `<g>` no further than its outer `<svg>`. Attempt: a `focusin` handler in `src/proof/chain.ts` that scrolled an off-screen event into view. Why it was withdrawn: a click or tap on a trace event also focuses it, and the handler then scrolled the page about 500 px in every engine. `evidence-diagrams.spec.ts:167` (a touch tap on event 11 at 375 px) also fails in Firefox, "element is outside of the viewport"; that is Playwright's `tap()` scrolling with the engine's own scroll-into-view, and the test is unchanged.
- **WK-btn-flash.** What a visitor sees: in Safari, on the home page's first paint, the primary buttons show a link-blue border (rgb(0, 0, 238)) for about 120 ms before they settle (`r6-p1-blue:158` in WebKit, 1 run in 10). Cause: WebKit resolved the buttons once before the home stylesheet applied, then ran `.btn`'s 120 ms transitions from that look. Attempt: a rule that held transitions off until a class was set, plus a new inline script that set it after load. Why it was withdrawn: the fix needs a new inline script on the home page, which is out of scope for a fix release. Other pages that load the home stylesheet were not checked for the same flash.

### Other open items

- **The same class as M3-readout elsewhere, not fixed.** Other sizers draw generated text with `attr()` on an element React keeps and whose attribute can change: `SampleFloorSchematic.tsx` (the Replay button's `data-longest` holds the route's move count, which changes when a visitor blocks a cell on `/foundry`), `TickReadout.tsx` (`data-longest` holds the last tick, which changes with the plan), `ProvingGround3D.tsx` (`dataset.longest` and `dataset.also` on the progress label, rewritten when the plan is rebuilt), and `Reserve` in `SampleFloorFaultPanel.tsx` (`key={i}`; its sentences change only if the floor's size changes). None was measured in WebKit. They are recorded for the later cut.
- **A Firefox launch kill, not a page or test fault (gate-r3).** In one Firefox run of the 17-spec cut, `r6-p3-recordings:42` (the /verify case) failed before its body ran: Playwright started Firefox (firefox-1543), Firefox printed its headless banner, and the process was then ended by SIGKILL before Playwright could connect. No crash report was written for that process, and the system log has no entry for it, so what sent the signal is not known. The machine's load average was about 17.6 on 14 cores during that run. It did not happen again in three more full Firefox runs of the same cut (319 tests each; the only failures are the four known ones, `editorial:51`, `editorial:98` on /proof and /trust, and `r6-p2-tool-heroes-b:139`), and the spec passes 60 of 60 in Firefox with `--repeat-each=10`, 12 of 12 in Chromium (both projects) and 6 of 6 in WebKit. Nothing was changed: the page and the test have no fault to fix, and a launch retry would hide a real launch failure.
- **`pass2-followup-home.spec.ts:70` and `r6-p2-walkthrough:253` in WebKit and Firefox** fail as they did at b3ea3ac, because WALK-mark is not fixed. With the withdrawn WALK-mark change, `pass2-followup-home:70` still failed in Firefox at 390 px by 1 px of rounding ("stage 2 slack -1"; the test sums whole-pixel `offsetTop`/`offsetHeight`). That test is unchanged; a version that measures fractional boxes is a test change, left for the owner.
- **WebKit failures in the specs run here that predate this work, unchanged** (each also fails in the W07 WebKit run on b3ea3ac): `r8-m3-pg-tick:843` (axe hang; fixed in the test harness by W0, below), `pass2-p2-home:417` at 375 and 1280 (a mouse click does not focus a button in WebKit), and `r6-p1-blue:173` on /foundry and /proof (WebKit's Tab skips links). These are judged engine or test assumptions, not page faults. `evidence-diagrams:77` (a hover at 1440 px shows no event detail) and `:139` (it ends in an axe scan) also failed in WebKit, as they did in the W07 whole-suite run. Neither was judged in this round. `:139` passes in WebKit after W0 (measured alone on `webkit-2359`: its keyboard steps and its axe scan pass; it was the axe hang, fixed in the test harness by W0, below). `:77` still fails and is still open.

## Release 8, W0 — process fixes and test debts

Spec: the W0 milestone spec, kept outside the repository, W0.1–W0.6 (later cut, branch `release-8-later-cut` from `dd85bc2`). Test harness, a guard and a README note only: no page file, stylesheet, head text, byte-preserved file or `.github/` workflow changed, no visitor-readable word changed, and no dependency was added. Every finding was measured again on `dd85bc2` before any change (WebKit build `webkit-2359` and Firefox build `firefox-1543` from the local cache, Chromium from the suite's Playwright 1.61.1, macOS, 14 cores).

### What changed

- **W0.1 Three-engine config in the repository.** `apps/origin-web/playwright.engines.config.ts` is the suite's own config with one desktop project in WebKit (`ENGINE=webkit`) or Firefox (`ENGINE=firefox`). It holds no absolute path: the browser is the build Playwright itself resolves, and `ORIGIN_WEBKIT_EXECUTABLE` / `ORIGIN_FIREFOX_EXECUTABLE` point it at a build already on the machine. The project is labelled `desktop-chromium` (that project's settings, the engine's browser) so the tests gated on that name run. A missing build stops the run before a server starts, with one message naming the path Playwright looked at and the two ways out; nothing is downloaded. `npm run test:e2e:engines` (`scripts/e2e-engines.mjs`) runs the 17-spec core cut (inline list) in WebKit, then Firefox, one at a time, and prints passed / failed / skipped per engine; extra arguments are added to the core list. Report and test output go to `node_modules/.cache/origin-e2e-engines/<engine>/`.
- **W0.2 Caption tray load wait** (`tests/e2e/r7-caption-tray.spec.ts`, "the tray holds its height … while the caption track loads"). WebKit and Firefox hold a page's load event until its text track arrives (a track delays its document's load), so `goto(…, { waitUntil: 'load' })` never returned while the test held the track. The test now navigates to `domcontentloaded` and waits until every request except the track has finished. `document.fonts.ready` is not waited on: in WebKit it is held for the load event as well (measured: the test timed out on it), and the site loads no web font. The assertion is unchanged (the tray and the page below it at exactly the same place before and after the track arrives).
- **W0.3 Firefox float noise** (`tests/e2e/r6-p4-pg-3d.spec.ts`, "the view holds still"). The final size check compares width and height within 0.01 px instead of exactly, with a comment saying why. Every other assertion in the test is unchanged.
- **W0.4 The axe hang in WebKit.** Cause, measured with a probe: by default `@axe-core/playwright` finishes its scan in a second, blank page and then closes it. In WebKit under this Playwright, `page.close()` on a second page does not return until another command reaches the browser: the close was still pending after 15 s, and returned as soon as the first page was asked to evaluate `1+1`. axe sends nothing after the close, so every scan waited until the test timed out. The same close returns in 1 to 7 ms in Firefox. Change: `tests/e2e/axe.ts` exports `axe(page)`, an `AxeBuilder` that uses axe's legacy mode (`axe.run` in the page itself, no second page) in WebKit only. Chromium and Firefox keep the default mode; the rule set and tags are those each spec passes, in every engine. Legacy mode's one loss, cross-origin frames, does not apply: no served page has an iframe. All ten `new AxeBuilder({ page })` calls, one in each of ten specs, use it now; two locals named `axe` became `results`. The WebKit skip on `r8-m8-arrival`'s axe test ("axe-core stalls this page in WebKit under automation") was removed: its cause is gone, and the test passes in WebKit.
- **W0.5 Guard coverage.** `scripts/check-preserved-files.mjs` also compares, against HEAD, `apps/origin-web/public/og/` and `public/og-cover.jpg` (byte for byte), and the head text of every served page (`apps/origin-web/*.html` and `apps/origin-web/public/**/*.html`): `<title>`, meta description, canonical, every `og:` and `twitter:` meta and every JSON-LD block. An untracked file added under any byte-preserved path (a new OG image, a new file under `public/trust/`) is named too: `git diff` does not list untracked files, so the guard also asks `git ls-files --others --exclude-standard` for those paths (found by the independent check; before this, and before W0, an added file left the guard at exit 0). It reads only pages git reports as changed, names each file and field (`  apps/origin-web/verify.html: og:url`), exits 1, and keeps no stored hash list. A page body may change. The success line now reads "all byte-preserved files and served pages' head text match HEAD". It reads head fields from the text before `</head>` only, so an inline SVG `<title>` in a body (labs, foundry, reference-check-vs-runtime) is body text. `scripts/check-preserved-files.test.mjs` gained 23 tests in a throwaway git checkout: clean tree exit 0; a body-only edit exit 0; an edit to only an SVG `<title>` in the body exit 0; each OG image; an added untracked file under `public/og/` and under `public/trust/`; and, in a root page and in `public/404.html`, each of title, description, canonical, og:url, og:image, twitter:card, JSON-LD and a removed description, each naming exactly that page and field.
- **W0.6 The gate list, written down.** `apps/origin-web/README.md`, "Run locally", gains "Full local gate order": the thirteen commands in order, the restore of `gates-summary.json`, the guard first, twice and last, and one Playwright suite at a time (ports 5290-5293).

### Measured

- **W0.1, before the test fixes** (`npm run test:e2e:engines` with the two overrides pointing at `webkit-2359` and `firefox-1543`; 321 tests per engine; load 2.6 before, 12.9 after): WebKit **300 passed, 18 failed, 3 skipped** (2 min 2 s); Firefox **315 passed, 4 failed, 2 skipped** (1 min 54 s). Both match the `dd85bc2` counts, failure for failure. Without the overrides it prints, for each engine, "… is not installed where Playwright looks (…/webkit-2311/pw_run.sh) …" (Playwright 1.61.1 expects `webkit-2311` and `firefox-1532`, which this machine does not have), runs no test and exits 1; the browser cache was unchanged afterwards.
- **W0.1, after W0.2-W0.4** (same command; load 15.6 before, 15.2 after): WebKit **304 passed, 15 failed, 2 skipped** (1 min 51 s); Firefox **315 passed, 4 failed, 2 skipped** (1 min 52 s). WebKit: the three axe scans of the cut now complete and pass (`r8-m2-tamper-and-diff:411`, `r8-m3-foundry-explorer:576`, `r8-m3-pg-tick:843`), and `r8-m8-arrival`'s axe test runs and passes (one skip fewer). The 15 left are the known non-defects (`editorial:51` and `:98` on /proof and /trust, page.pdf and CSS content strings; `r6-p1-blue:173` on /foundry and /proof, Tab skips links; `r8-m2-tamper-and-diff:437` and `:732` and `r8-m3-foundry-explorer:345`, a click does not focus a button; `r8-m2-tamper-and-diff:493` at 7 widths, whole-pixel space width). Firefox: the same four as before (`editorial` three, `r6-p2-tool-heroes-b:139`).
- **W0.2.** Before: WebKit timed out in `page.goto` waiting for "load" on `/`, Firefox on `/reference-check`. After, `--repeat-each=5`: WebKit 5/5, Firefox 5/5, Chromium desktop 5/5 (the mobile project skips the test by design, 5 skipped). With the M3 page fix reverted in a scratch copy outside the repository (each page served with its tray's cue spans removed, as before `8af7346`), the test fails on its real assertion in all three engines, first at `/` 375 × 812: the tray grows from 48 to 85.25 px and the content below it moves 37.25 px (WebKit 2803 → 2840.25, Firefox 2803.87 → 2841.12, Chromium 2801.56 → 2838.81).
- **W0.3.** Before: Firefox failed "the canvas kept its size", 610.0000076293945 against 610.0000152587891. After: Firefox 5/5 with `--repeat-each=5`. With a deliberate 1 px height change in a scratch copy: fails, "Expected: < 0.01, Received: 1.0000076293945312".
- **W0.4.** `a11y.spec.ts` in WebKit: **25 of 25 routes scanned, 25 passed**, 7.8 s (before: each scan hung to the timeout). In WebKit, Firefox and Chromium the helper reports real results: on `/verify` 30 rules pass and 0 violations; with an `<img>` without alt text and an empty `<button>` planted, it reports `button-name` and `image-alt` (critical) in all three. **No WebKit accessibility violation was found** on any of the 25 routes or in the other scans that ran (`a11y-interaction`, `account-workspace`, `design-rsi`, `evidence-diagrams`, `smoke:1000`), and those tests passed in WebKit and Firefox, with one exception: the `/over-grant` state after keyboard widening (`a11y-interaction:100`) was not scanned in WebKit, because that test fails before its scan, at `toBeFocused()` (line 113; see Found in passing). It passed in Firefox.
- **W0.5.** `node scripts/check-preserved-files.mjs` on the clean tree: exit 0 in 0.06 s. `node --test scripts/check-preserved-files.test.mjs`: 24 passed, 0 failed (18 failed before the guard change; the SVG-title test, added after review, failed before the head-only cut; the two added-file tests, added after the independent check, failed before the untracked-file lookup). `make gates-all` runs this file in its honesty-lint step (`scripts/gates-all.sh`). On a scratch copy of the 21 real served pages, an edit to each field kind was named on every page that has it (21 of 21 meta descriptions, including those written over two lines).
- Chromium, the twelve touched specs (`a11y`, `a11y-interaction`, `account-workspace`, `design-rsi`, `evidence-diagrams`, `r8-m2-tamper-and-diff`, `r8-m3-foundry-explorer`, `r8-m3-pg-tick`, `r8-m8-arrival`, `smoke`, `r7-caption-tray`, `r6-p4-pg-3d`), all three projects: **432 passed, 67 skipped, 0 failed** (3.2 min; load 4.7 before, 23.2 after).
- `node scripts/honesty-lint.mjs` clean; in `apps/origin-web`, `npx eslint . --max-warnings=0`, `npx tsc -b` and `node scripts/css-version-lint.mjs` clean.

### Found in passing, not fixed (outside W0's items)

- WebKit, `/over-grant`, 1280 px: `a11y-interaction.spec.ts:100` ("promoted delegation graph supports keyboard widening …") fails `toBeFocused()` at line 113, before its axe scan (line 122) runs: after a hero link is focused, one Tab does not reach the Widen button in WebKit, which the test assumes. Re-measured after the W0 review: still fails the same way.
- WebKit, `/proof`, 1440 px: `evidence-diagrams.spec.ts:77` (a hover shows no event detail), as in the W07 whole-suite run.
- Firefox, `/proof`, 375 px: `evidence-diagrams.spec.ts:167` (touch tap, "Test ended"), the FF-trace-focus item above.
- The missing-browser message is printed by Playwright as a config error, so a stack trace follows it.

### Wording for the owner

None. No visitor-readable string changed.

### Awaiting the owner's yes

None of W0's items needed it. Left out by the spec, for the owner: CI jobs that run the engines check and the fallback-font check (W0 items 0.2 and 0.3 of the proposal; they are `.github/` edits). A CI job would need `npx playwright install webkit firefox` (a download), which is why the script itself never installs.

## Release 8, M11 — the verifier reports only what it checked

Spec: the M11 backlog item (M11.1–M11.7) with the triage additions W13, W17, W21 and W27 (later cut, branch `release-8-later-cut`). W17's reading of M11.2's acceptance wins: a VALID or UNTRUSTED result with no NOTE naming the edited field fails. W28 is optional and was not built. W20 (grouping each report into "Checked" and "Not checked") is optional and was not built. The look-alike-name fold for TR-A002 (b11) is an open owner decision for the first cut, so `detect.mjs`'s name fold is unchanged here and the two branches do not diverge on it.

Every finding was measured again on `b991ea6` before any change: Node 22 for the verifier logic (the same `detect.mjs` the page imports), and the suite's Chromium (desktop 1280 × 720 and Pixel 7 at 390 × 844) for page behaviour; WebKit `webkit-2359` and Firefox `firefox-1543` from the local cache for the new spec.

- **M11.1 no longer reproduces** (built in M9, `b3ea3ac`). A TR-A002 copy with event 11 changed to `proxy.executed_live` and every hash recomputed reads VOID, code null, "this is not the published trace: final_digest 833ba009fb55… is not the published ca1d4690206e…"; the CLI exits 1 on it and does not print "hash chain verified"; the published file reads VALID code 0 and the CLI exits 0. No trace result contains "proves". Nothing changed for M11.1.
- **M11.2 and W17.** Over the eight examples and the published TR-A002 file, every path up to three levels deep (525 paths) set to a string, one at a time: 37 results read VALID or UNTRUSTED with no NOTE naming the field. Origin Attestation 7 (`sigil_schema_version`, `issuer`, `kind`, `alg`, `pubkey_jwk.ext`, `thumbprint`, `signed_at`), Factory plan the same 7, Synthetic sandbox reference check 2 (`artifact_kind`, `note`), Signed browser policy evaluation 6 (`signature.sigil.` + `sigil_schema_version`, `issuer`, `kind`, `alg`, `thumbprint`, `signed_at`: the old note named four of them and not by path), Episode trace 11 (every header field, `event_count` among them), Batch inclusion proof 4 (`artifact_kind`, `note`, `proof.beneficiary`, `proof.index`). An attestation's PASS line printed the `thumbprint` field as the signer.
- **M11.3.** In Node, `{"events":[null,1,"a"],"final_digest":"abc"}` threw "Cannot destructure property 'event_hash' of 'e' as it is null." and an inclusion proof with `proof.proof[0] = null` threw "Cannot read properties of null (reading 'side')"; the page showed those words after NOT VERIFIABLE. Pasted text had no size limit.
- **M11.4.** The eight example reports held "Sigil" 7 times. `/simulation` showed "Sign this run → Sigil" and "Download the Sigil"; `/foundry` showed "No Passport grant", "Passport can unlock policy access" and the label "Passport authority outcomes".
- **M11.5.** "certified configuration" was gone (W02, M9). The inclusion proof's scope still began "Proves this exact receipt"; `/security` experiment 04 printed "the naive allow-all agent runs the same battery". honesty-lint did not read `packages/verifier-core` at all (a bare import its walk does not follow).
- **M11.6.** After an edit made without re-signing, the Action/Run signature line read VOID "the signed Action/Run statement could not be verified", although the verifier stops before the signature when the digest fails; the main verifier printed no digest values. Every format's VOID scope ended "establishes nothing about the policy, the requests or any agent", a ScoreReceipt, a trace and an inclusion proof included.
- **M11.7.** `generateSigningKey` called `generateKey` with extractable true, exported the private key as PKCS#8 and imported it again as non-extractable.
- **W13 no longer reproduces.** `/verify` already clears the verdict on any edit of the record text or the pin, and `/reference-check` clears its result on any preset, control or declared-field change (`onChangeCapture` on the workspace and `applyPreset`). The new tests pin both.

### What changed

- `apps/origin-web/src/verify/detect.mjs`:
  - **Origin Attestation** (also the Factory plan example and attestations made on `/security`, `/simulation` and `/operations`): the signer in the PASS line is computed from `pubkey_jwk` (`keyThumbprint`), followed by "(computed from the embedded key)". When the `thumbprint` field differs, a note says so. A note lists every field the signature does not cover, computed from the record: every top-level field except `payload`, `payload_digest`, `pubkey_jwk` and `signature`, and every key member except `crv`, `kty`, `x` and `y`. The verdict is unchanged: a label that disagrees with its key, or an `alg` other than ES256, still reads VALID (OQ10: next format revision).
  - **Action/Run Evidence:** the signature-labels note is computed the same way, by full path (`signature.sigil.issuer`, …); it now also names `sigil_schema_version`, `alg` and the key members. When the digest fails first, the signature line is a note, "not checked: the digest failed first", and two notes print the stated and the recomputed 64-character digests. The first failed check is still digest.
  - **Crucible credential bundle:** a note names the fields beside the credential that are not checked (`artifact_kind`, `note` on the example).
  - **Every Episode trace**, not only TR-A002: `event_count`, when stated, is compared with the events. A mismatch is a note, not a failed check, because the field sits outside the chain (whether it should void is put to the owner below). On a broken chain a matching count is a note too, never a pass (review finding), TR-A002's included: before the second review its count line read as a pass on a broken chain, though its per-event "sandbox flags" and "live money" lines were already notes (its top-level "sandbox flag" line stays a pass on a broken chain: that field sits outside the chain; corrected in T2A). TR-A002's "published digest" line still passes on a broken chain when `final_digest` is the published digest, because it compares that field with a fixed value, not with the events. The "outside the chain" note, already shown for TR-A002, lists the header fields of every trace.
  - **Merkle inclusion proof (W21):** a note names the fields outside the leaf and the fold, among them `proof.beneficiary` and `proof.index`; the top-level `beneficiary` stays bound in the leaf, and editing it reads VOID.
  - **Chain breaks name the event by position** (`packages/evidence/env-evidence.mjs`, `verifyChain`; second review): "event N" is the event's place in the list, from 1, not its `seq` field, which an altered event may lack. An event replaced by `{}` read "chain break — event undefined prev_hash link" on `/verify` (16 results: each event of the Episode trace example and of TR-A002). On every intact chain the emitter and TR-A002 write `seq` equal to the position, so every existing chain-break line reads the same. `/proof`'s tamper demo uses the same function and still reads "event 1 event_hash".
  - **Malformed input (M11.3):** the chain and inclusion verifiers check that every event and every proof step is a JSON object before they read it, and throw `NotVerifiable` with one fixed sentence. Any other exception inside a verifier becomes `NotVerifiable` with a second fixed sentence and keeps the engine's words in `detail`. Both are the same bytes in every engine.
  - **Wording (M11.4, M11.5, M11.6):** the public name Origin Attestation replaces "Sigil" in every line a visitor reads, the VOID reasons that come from `packages/verifier-core` and `packages/evidence` included (function names such as `verifySigil` and JSON field names stay); the inclusion scope says "Shows"; the VOID scope names the policy, the requests or any agent only for Action/Run Evidence and the Crucible credential.
- `apps/origin-web/src/verify/VerifyPage.tsx`: the fixed sentence shows after NOT VERIFIABLE; the engine's words, when there are any, sit in a closed disclosure under it. Text over 256 KB is refused before it is parsed, with the limit named, as an opened file already was.
- `apps/origin-web/src/shared/product-workspace.css`: one rule for the disclosure's text (12 px, `--ink-soft`, wraps anywhere). No shared public stylesheet changed.
- `apps/origin-web/src/simulation/SimulationPage.tsx`, `src/foundry/ui/FoundryApp.tsx`, `src/security/SecurityPage.tsx`: the strings listed under "Wording for the owner".
- `packages/verifier-core/sigil.mjs` (M11.7): one `generateKey(KEY_ALG, false, ['sign', 'verify'])`; no PKCS#8 copy. The public key stays exportable, as Web Crypto always leaves it.
- `packages/verifier-core/crucible.mjs`, `sigil.mjs`, `action-run-evidence.mjs` and `packages/evidence/action-run-evidence.mjs` (M11.4, review finding): the VOID reasons `/verify` prints no longer say "Sigil" (strings under "Wording for the owner"). Codes and verdicts are unchanged.
- `scripts/honesty-lint.mjs` (M11.5): `detect.mjs`, `packages/evidence/action-run-evidence.mjs` and every `packages/verifier-core/*.mjs`, comments stripped, are held to the banned list and to `/certified/i`, `/\bproves\b/i` and `/\bSigil\b/` (identifiers such as `verifySigil` do not match). With "certified configuration" or "proves" put back into a string of `crucible.mjs` or `detect.mjs`, the lint exits 1 (four runs).

### Measured after the change

- Mutation loop (`src/verify/reportsWhatChecked.test.ts`): 0 of 525 single-field string edits read VALID or UNTRUSTED without a NOTE naming the field or an object that holds it; 0 of 2,625 edits (each path set to a string, to null, to a number, to `{}` and to `[]`) show text matching `/Cannot |is null|is not an object|undefined/` (before the second review the loop tried only the first three, 1,575 edits, and `{}` gave 16 hits, all "event undefined" from `verifyChain`); 0 attestation results print a signer other than the embedded key's thumbprint; the Episode trace example with `event_count` 9999 prints "event_count (9999) does not match the 4 events; event_count is outside the chain" (verdict VALID, as before).
- The two malformed inputs read the same sentence in Chromium, WebKit (`webkit-2359`) and Firefox (`firefox-1543`); a 301 KB paste is refused with "the limit is 256 KB".
- 0 occurrences of "Sigil" in the eight example reports (7 before), and 0 in 1,586 VOID-or-other results: the page's tamper of each of the nine records, the 1,575 single-field edits, and the two attestations whose `pubkey_jwk.x` is "abc". Before the review fix the tamper of the Synthetic sandbox reference check and the Credential still read "Credential is void — credential_digest (Sigil) mismatch …", the two malformed keys read "Origin Attestation is void — malformed Sigil (…)", and an Action/Run record with an edited `signature.key_id` or `signature.key_epoch` read "signature: invalid key metadata or Sigil"; the record's earlier sentence claimed none did. Also on `/simulation` before and after signing, and 0 of "Passport" in `/foundry`'s text and in its `aria-label`, `title` and `alt` values. 0 of `/certified/i` and of "proves" in any example report; 0 of `/naive/i` in the `/security` experiment 04 log.
- `generateSigningKey`: one `generateKey` call with extractable false, 0 `exportKey('pkcs8')` calls, `privateKey.extractable` false; a record made after the change still reads UNTRUSTED on `/verify` with digest and signature passing (`r8-m2-tamper-and-diff`, `smoke`).
- At 360 px (Chromium): no sideways scroll after verifying the attestation, the tampered policy evaluation, the inclusion proof and the trace (0 px); the longest new note wraps inside the card. `/simulation`'s "Sign this run → Origin Attestation" is 249.7 × 44 px and "Download the Origin Attestation" 245.2 × 44 px.
- W27 (`src/verify/freshnessBoundaries.test.ts`), today's behaviour with an injected clock and the 30-day window: `issued_at` 5:00 after the clock, fresh (UNTRUSTED); 5:01 after, VOID, dated in the future; in 2099, VOID, dated in the future; one second inside the window, fresh; exactly at the window's end, fresh; one second after it, VOID, the window has ended. Each test fails when the skew comparison or the window comparison is changed by one step (checked both ways). This is the behaviour the detection table (M12.3) should record.

### Tests

- New: `src/verify/reportsWhatChecked.test.ts` (M11.2, W17, W21, M11.3, M11.4, M11.5, M11.6; after review also the tampered and mutated reports for "Sigil", and the event-count note on a broken chain; after the second review TR-A002's count after the page tamper, an event replaced by `{}`, and `{}` and `[]` in the engine-text loop), `src/verify/freshnessBoundaries.test.ts` (W27), `tests/e2e/r8-m11-verifier-report.spec.ts` (every item, W13 on both pages; after review also the tamper toggle on the Synthetic sandbox reference check and the Credential, passing in Chromium, WebKit `webkit-2359` and Firefox `firefox-1543`). Extended: `packages/verifier-core/sigil.test.ts` (M11.7). Updated for the renamed buttons: `tests/e2e/r8-m8-arrival.spec.ts`.
- The unit tests failed first for the reasons named above (the first loop listed the 37 paths; the malformed inputs threw engine text; the report held "Sigil"; the signature line read void; the receipt's VOID scope named the policy).

### Found in passing, not fixed (outside M11's items)

- `/verify`, every width, every engine: an Action/Run record whose digest fails gets the headline "Action/Run Evidence is void — the envelope, signature, coverage, or freshness checks failed.", a list that names checks that did not fail. Left as it is.
- `apps/origin-web/scripts/verify-tr-a002.mjs` (the command-line check, not a page): an event with no `seq` prints "FAIL  event undefined prev_hash link …"; it names events by `seq` with its own loop, not `verifyChain`. Left as it is.
- `/verify`, every width, every engine: a standalone Origin Attestation whose `signature` is not base64 makes `verifySigil` throw (`atob`), so it now reads the fixed "unexpected error" sentence (before: the engine's words). Returning code 4, malformed, would be a `packages/verifier-core` behaviour change outside M11.3's two verifiers.

### Wording for the owner

Every visitor-readable string this milestone changes, old -> new. All are on `/verify` unless named.

- Detection line: "Sigil (pubkey_jwk + signature + payload_digest) → verifySigil, offline" -> "Origin Attestation (pubkey_jwk + signature + payload_digest) → verifySigil, offline".
- Headline: "Sigil verifies — content intact, signed by the embedded key." -> "Origin Attestation verifies — content intact, signed by the embedded key."; "Sigil is void — <reason>." -> "Origin Attestation is void — <reason>."
- Code 0 line: "… content-address <12>…, signer <thumbprint field>…" -> "… content-address <12>…, signer <computed thumbprint>… (computed from the embedded key)".
- New note, only when they differ: "thumbprint — the thumbprint field reads <12>…, which is not the embedded key's thumbprint".
- New note on attestations: "signature labels — not covered by the signature: <fields>" (on the example: "sigil_schema_version, issuer, kind, alg, thumbprint, signed_at, pubkey_jwk.key_ops and pubkey_jwk.ext").
- Action/Run: "signature labels — issuer, kind, thumbprint and signed_at in the signature block are not covered by the signature" -> "signature labels — the signature block's labels are not covered by the signature: signature.sigil.sigil_schema_version, signature.sigil.issuer, … and signature.sigil.pubkey_jwk.key_ops".
- Action/Run after a failed digest (also in the one-click check): "signature — the signed Action/Run statement could not be verified" (void) -> "signature — not checked: the digest failed first" (note). New notes: "stated digest — <64 hex>", "recomputed digest — <64 hex>". This touches wording in the M2 sign-off list.
- VOID scope for an Origin Attestation, ScoreReceipt, Episode trace and inclusion proof: "… A VOID result establishes nothing about the policy, the requests or any agent." -> "… A VOID result establishes nothing about what this record states." Action/Run Evidence and the Crucible credential keep the old sentence.
- Credential scope: "Offline, this recomputes the credential’s own content-address (its Sigil) and …" -> "Offline, this recomputes the credential’s own content-address and …".
- New note on a credential bundle: "outside the credential — these fields sit beside the credential and are not checked: artifact_kind and note".
- TR-A002's "event count — event_count is N and matches the events" keeps its words; on a broken chain (the page's tamper) it is a note, no longer a pass.
- Every Episode trace, chain break line for an event with no `seq`: "code 2 — chain break — event undefined prev_hash link" and "… event undefined event_hash" -> "… event N prev_hash link" and "… event N event_hash", N the event's position from 1.
- Every Episode trace other than TR-A002: new "event count — event_count is N and matches the events" (a pass on an intact chain, a note on a broken one), or the note "event count — event_count (N) does not match the M events; event_count is outside the chain"; new note "outside the chain — these top-level fields are outside the chain and are not checked: <fields>; changing them does not break it" (TR-A002's existing sentence).
- Inclusion proof: new note "not checked — these fields are not part of the leaf or the fold, and are not checked: artifact_kind, note, proof.beneficiary and proof.index"; scope "Proves this exact receipt + beneficiary sits inside the batch root, without revealing the other receipts. Whether the ROOT itself is authentic is a separate check: verify the Sigil that signed the root." -> "Shows this receipt and beneficiary sit inside the batch root, without revealing the other receipts. Whether the ROOT itself is authentic is a separate check: verify the Origin Attestation that signed the root."
- Unrecognized artifact list: "a Sigil (pubkey_jwk + signature + payload_digest)" -> "an Origin Attestation (pubkey_jwk + signature + payload_digest)".
- After NOT VERIFIABLE, for malformed input: the engine's words -> "Malformed for its detected format: event N is not a JSON object. Nothing was verified." or "Malformed for its detected format: proof step N is not a JSON object. Nothing was verified." The spec's example read "is not an object"; "a JSON object" keeps the acceptance pattern `/is not an object/` a detector of engine text. For any other verifier error: "This record could not be checked: the verifier stopped on an unexpected error. Nothing was verified.", with a closed disclosure "The browser's message" holding the engine's words.
- New, for text over the limit: "the text to verify is N KB; the limit is 256 KB, as for an opened file. Nothing was verified." (replaced in T2A.9; see "Release 8, T2A").
- The fallback after NOT VERIFIABLE when the verifier stops on something other than its own refusal (`VerifyPage.tsx`): "This record could not be checked. Nothing was verified." (added to this list in T2A; whether any input reaches it is not checked).
- Credential VOID reason (headline, code 3 line and scope; reached by the tamper toggle on the first example and on Credential): "credential_digest (Sigil) mismatch — a field was tampered" -> "credential_digest mismatch — a field was tampered".
- Origin Attestation code 4 reason: "malformed Sigil (missing payload_digest, pubkey, or signature)" -> "malformed attestation (missing payload_digest, pubkey, or signature)"; "malformed Sigil (public key is not a valid P-256 JWK)" -> "malformed attestation (public key is not a valid P-256 JWK)". The headline reads "Origin Attestation is void — malformed attestation (…)"; dropping the format's full name a second time avoids naming it twice in one sentence.
- Action/Run verifier notes: "signature: malformed Sigil" -> "signature: malformed attestation"; "signature: invalid key metadata or Sigil" -> "signature: invalid key metadata or attestation".
- The engine message kept in the "The browser's message" disclosure when Web Crypto is missing: "Web Crypto (crypto.subtle) unavailable — Sigil needs a secure context (Node ≥18 or a browser)." -> "Web Crypto (crypto.subtle) unavailable — signing and verifying need a secure context (Node ≥18 or a browser)."
- `/simulation`: "Sign this run → Sigil" -> "Sign this run → Origin Attestation"; "Download the Sigil" -> "Download the Origin Attestation".
- `/foundry`: "No Passport grant" -> "No credential-broker grant"; "Passport can unlock policy access; the oracle still scores the path." -> "A credential-broker grant can unlock policy access; the oracle still scores the path."; `aria-label` "Passport authority outcomes" -> "Credential-broker grant outcomes".
- `/security` experiment 04: "the naive allow-all agent runs the same battery" -> "the allow-all preset is graded on the same battery".

### Awaiting the owner's yes

1. **Drop "· RSL L2" from the credential check line** (ED-02, M11.5). Proposed: `packages/verifier-core/crucible.mjs` line 94 prints "bound to env <12>… + verifier <version>" without " · RSL <level>" (the Synthetic sandbox reference check and Credential examples, and `/security` experiment 04's credential). Waits: Wave 3 recorded this line as out of scope, and whether `rsl_level` stays in the credential is an open format question.
2. **"catastrophic over-grant(s)" -> "security-critical over-grant(s)"** on the `/reference-check` result ("N catastrophic over-grants", "No catastrophic over-grants in this fixed battery") and the `/security` experiment 04 BLOCKED line (ED-02, TE15 item 2, owner question on first-run wording). Waits: the Wave 3 result card was approved as built; `tests/e2e/smoke.spec.ts` pins it.
3. **The `/verify` tab title** "Verify a credential — offline, in your browser | Origin" (RM-10). Proposed: "Verify a record — offline, in your browser | Origin", matching the page's noun. Waits: head text.
4. **Whether an Episode trace whose `event_count` disagrees with its events should read VOID** (RS-02), as TR-A002 already does. Built: a note that states the mismatch, with the verdict unchanged, because "VALID means the hash chain re-derives" is the settled meaning for this format.
5. **An attestation label that disagrees with its key, or an `alg` other than ES256** (RS-02, Q15): not built, per OQ10 (next format revision). Today's behaviour, for the detection table: VALID, with the "thumbprint" note when the field differs and the label list naming `alg`.
6. **The `/simulation` download file name** `warehouse-run.sigil.json` keeps the internal name. It is not page text; renaming it changes a file name someone may already use. Proposed: `warehouse-run.attestation.json`.

## Release 8, W1B — the re-signing sentence on home, and the repository's front pages

Spec: the W1B milestone spec, kept outside the repository (M12.1 with W22, M14.5, M14.6; later cut, branch `release-8-later-cut`). Each finding was measured again on this tree (HEAD `fc116a7`) before any change; all three still reproduced. No stylesheet, head text, byte-preserved file or `.github/` workflow changed, and no dependency was added. Nothing on the site calls a record checkable outside the browser (OQ1).

### What changed

- **M12.1 with W22 (TE7): the home Reverify panel's sentence on re-signing.** The panel said "an edited copy re-signed with a new browser key still reads UNTRUSTED". Reproduced with the repository's own builder and signer and a fresh key: a record with one decision changed and re-signed reads **VOID** on `/verify`, failed check `replay` ("the summary does not match the decision rows"); with the summary changed to agree, still **VOID**, failed check `replay`; a record with new `model_digest` and `tools_digest` re-signed reads **UNTRUSTED**. A record whose stated policy parameters, `policy_digest`, decisions, summary and `oracle_verdict_digest` are all changed together and re-signed reads **UNTRUSTED**: `/verify` replays the policy the record states, so those decisions reproduce. The scoped phrase "An edit made without re-signing returns VOID" stays; the second clause now reads "re-signed, a decision that fails replay is VOID; typed labels go unchecked.", conditional on the replay rather than on the edit. (A first build read "re-signed, a changed decision is VOID on replay", which the review of 2026-11-30 found categorical: the restated-policy case above is a changed decision that reads UNTRUSTED. Replaced before commit.) The panel's first sentence ("… gets UNTRUSTED: its session signer is unpinned … and it does not represent execution") is unchanged, so the sentence that the record reads UNTRUSTED is still there. `apps/origin-web/src/verify/resignSentence.test.ts` reads the panel paragraph from `index.html` and checks each claim against the real verifier on records edited and re-signed the way a forger would (four tests: three failed on the original sentence; the fourth re-signs decisions changed together with the stated policy and expects UNTRUSTED, and with the second test's check that the panel no longer says "a changed decision is VOID", keeps the clause from turning categorical again).
- **Why the shorter wording, not W22's full sentence.** The walkthrough keeps one panel height, its tallest stage's, and Reverify's text column is already the tallest at 1100 px and up. W22's full sentence ("a re-signed record can only state decisions and a score that reproduce on replay; its typed model and tool labels are not checked, and it still reads UNTRUSTED") made every stage 74 px taller at 1280 px (358 → 432) and failed `r6-p2-walkthrough:253` (stage 1 empty share below 0) at 1280 and 1919 and `pass2-followup-home:70` (375 px locked height 1014 against the 1009 pin). Every candidate one line longer than the old clause made the panel 25 px taller at 1280 and 1919 (358 → 383) in Chromium and WebKit. The built clause kept the old line count at every width measured; its replacement after review, "re-signed, a decision that fails replay is VOID; typed labels go unchecked.", was measured against it in Chromium, WebKit `webkit-2359` and Firefox `firefox-1543` at 360, 375, 760, 1024, 1280 and 1919 px (viewport height 900): panel height and Reverify paragraph height equal, width for width, with no sideways scroll. The full sentence is a packet entry below.
- **M14.5 (ED-15): the repository's front pages.** `README.md`, `PROJECT_OVERVIEW.md` and `apps/origin-web/README.md` use the site's wording (list below). `scripts/honesty-lint.mjs` gained a contract over the three files that fails on `/independent\s+verification/i`, `/Origin\s+issues\s+evidence/i`, `/sandbox\s+trace/i` and `/correctly\s+verifies/i` (`\s+` because Markdown wraps lines). Before the wording change it reported 6 violations (README 3, PROJECT_OVERVIEW 1, apps/origin-web/README 2); after, 0. With each phrase put back into a file, it fails naming that file and phrase. `/security` is named by its footer label, "Run the verifiers" (13 pages); the site-wide name is ED-09's (M15.2).
- **M14.6 (SG-15): `GEO_AUDIT.md`.** Line 3 is the banner "Historical baseline (July 2026); not binding. Current decisions: docs/design/2026-11-12-site-pass-decisions.md." with a link, and its five stale statements carry a "*Since then:*" note: the private-pilot boundaries in the executive summary and the home page's "prototype/private-pilot qualifier" under Baseline (the home page has no pilot qualifier; it states "No design partner, no pilot, no paying user — today."; the Baseline note was added after the review of 2026-11-30), `/reference-check-vs-runtime` outside the sitemap and navigation (it is in `public/sitemap.xml` and in the footer of 12 other pages), the placeholder email in the JSON-LD comment (it reads "Contact remains the founder's deliverable inbox."), and the crawler-policy item (the owner's decision, to be recorded in this record, not there; the note makes no claim about production). honesty-lint now fails on any root Markdown file that says "private-pilot" without "historical" in its first five lines: today those are `ACCEPTANCE_CRITERIA.md`, `CONTENT_MAP.md`, `GEO_AUDIT.md` and `PROJECT_BRIEF.md`, all bannered. With line 3 of `GEO_AUDIT.md` removed, it fails naming that file.

### Measured

Walkthrough panel height (one height for all five stages) and the Reverify paragraph, home page, before -> after, viewport height 900 (Chromium from the suite's Playwright, WebKit `webkit-2359`, Firefox `firefox-1543`, macOS with Avenir Next):

- Chromium: 360 px 1047 -> 1047; 375 px 1001 -> 1001; 760 px 746 -> 746; 1024 px 427 -> 428 (paragraph 124 -> 149); 1280 px 358 -> 358. No sideways scroll at any width. After review the clause changed again; its heights equal the first build's in all three engines at 360, 375, 760, 1024, 1280 and 1919 px (1919: 358 in each), so the numbers in this list hold.
- WebKit: 360 px 1150 -> 1150; 375 px 1095 -> 1095; 760 px 808 -> 808; 1024 px 468 -> 468 (paragraph 124 -> 149); 1280 px 358 -> 358.
- Firefox: 375 px 1095 -> 1095; 760 px 808 -> 808; 1024 px 469 -> 469; 1280 px 358 -> 358; 360 px 1150 for all five stages on four repeated loads (one first load in a fresh browser read 1130 before and 1150 for stage 5 only after; the repeats did not show it).
- Chromium, `pass2-p2-home`, `r7-home-walkthrough`, `r6-p2-walkthrough`, `pass2-followup-home`, `design-reflow`, `r6-p4-tap-targets`, `investor-ready`, `smoke`, all projects: 328 passed, 133 skipped, 0 failed. Fallback-font check on the first five of those: Verdana 58 passed, DejaVu Sans 58 passed, 0 failed.
- WebKit, the five home specs (`pass2-p2-home`, `r7-home-walkthrough`, `r6-p2-walkthrough`, `pass2-followup-home`, `investor-ready`): 54 passed, 4 failed, the same four failures, test for test, as on the unchanged page. Firefox: 56 passed, 2 failed, the same two as on the unchanged page. All six are the known walkthrough pins and focus items listed under "Release 8 first cut: engine findings".
- `npx vitest run`: 124 files, 1061 tests passed (4 of them new; 1060 with 3 new before the review fixes). `npx tsc -b`, `npx eslint . --max-warnings=0` and `node scripts/honesty-lint.mjs` clean.

### Found in passing, not fixed (outside W1B's items)

- WebKit, `/`, 375 and 1280 px: `pass2-p2-home:417` ("the walkthrough holds its height and its control bar …") fails `toBeFocused()`; WebKit, `/`, 375 px: `pass2-followup-home:70` (locked height) and `r6-p2-walkthrough:253` (empty share). Firefox, `/`, 375 px: the same two. All fail identically on the unchanged page.
- `README.md` line 58 writes "recheck" where the site writes "re-check"; `public/llms.txt` writes "Twelve scripted events" and "recheck" (ED-15 evidence). Not in M14.5's change list.

### Wording for the owner

Home (Q13, open):

- `/`, walkthrough, Reverify panel: "An edit made without re-signing returns VOID; an edited copy re-signed with a new browser key still reads UNTRUSTED." -> "An edit made without re-signing returns VOID; re-signed, a decision that fails replay is VOID; typed labels go unchecked."

Repository pages (reached from "Source on GitHub"):

- `README.md`: "… configuration-bound artifacts, and independent verification." -> "… configuration-bound artifacts, and checks a reviewer can re-run."
- `README.md`: "a downloadable machine-emitted sandbox trace" -> "a downloadable machine-emitted trace of a scripted scenario".
- `README.md`: link text "Verifier demos" (to /security) -> "Run the verifiers".
- `README.md`: "Release authority: Origin issues evidence. The customer's gate and named risk owner retain the deployment decision." -> "Release authority: Origin's checks produce evidence; a customer's gate and named risk owner keep the release decision."
- `PROJECT_OVERVIEW.md`: "Origin issues evidence; a customer's gate and risk owner retain release authority." -> "Origin's checks produce evidence; a customer's gate and named risk owner keep the release decision."
- `apps/origin-web/README.md`: "so intact demo evidence correctly verifies as untrusted by default" -> "so intact demo evidence verifies as untrusted by default".
- `apps/origin-web/README.md`: "Origin issues evidence; a customer's gate and risk owner retain release authority." -> "Origin's checks produce evidence; a customer's gate and named risk owner keep the release decision."
- `GEO_AUDIT.md`: the new banner and the five "*Since then:*" notes, quoted under What changed.

### Awaiting the owner's yes

1. **W22's full sentence on home** (TE7, W22, Q13). Proposed: "An edit made without re-signing returns VOID. Re-signed with a new key, a decision or score that no longer matches the replay also reads VOID, since /verify re-runs the grading; a re-signed record can only state decisions and a score that reproduce, its typed model and tool labels are not checked, and it still reads UNTRUSTED." Waits: it makes the walkthrough 74 px taller at 1280 px and breaks the measured blank-space and phone-height pins, so it needs a layout choice (a shorter first sentence, a figure row in place of prose, or new pins) that is the owner's. The built clause is conditional on the replay, so it holds in both cases: a record whose policy parameters are changed along with its decisions, so that they reproduce, reads UNTRUSTED, and the built clause does not say otherwise; the full sentence names that case outright ("can only state decisions and a score that reproduce").
2. **W22's acceptance "a test holds it equal to the matching M12.3 rows"** waits for M12.3's detection table (a later wave). Until then the sentence is held to the verifier itself.

## Release 8, M17 — a security reviewer's first minutes (part a)

Spec: the M17 milestone spec, kept outside the repository, the part called M17a: M17.2, M17.3, M17.4, M17.5, M17.7 and M17.8 (later cut, branch `release-8-later-cut`, parent `9acf469`). M17.1 (the single policy header with hashed sources) and M17.6 (analytics off `/auth` and `/passport`) are M17b and were not built: they wait for the owner (OQ12 is answered, but the plan holds M17b for the owner's start). `public/_headers` changed only in cache rules; the Content-Security-Policy line is unchanged. Each finding was measured again on this tree before any change, on a production build served by a local static server and in Chromium unless an engine is named; every finding still reproduced. No byte-preserved file, head text, `public/home.css`, `public/editorial.css` or `.github/` file changed, and no dependency was added.

### What changed

- **M17.2 (PD5): the two unversioned shared stylesheets.** `scripts/css-version-lint.mjs` now covers `lab-shell.css` and `simulation-workspace.css` as well as home, cinematic and editorial; its `--fix` added `?v=3e41f90f` to the `lab-shell.css` links in `capture.html`, `foundry.html`, `clip.html`, `passport.html` and `soc.html` and `?v=eeeee839` to the `simulation-workspace.css` links in `simulation.html` and `operations.html` (seven files, as the verifier counted, not two). A comment in `foundry.html` that named the stylesheet file now says "the Labs shell stylesheet", because the lint counts every mention. `public/_headers` gives `/cinematic.css`, `/editorial.css`, `/lab-shell.css` and `/simulation-workspace.css` the same `public, max-age=31536000, immutable` rule as `/home.css`, and SVG the 30-day rule the other images have. No `/brand/*` rule.
- **M17.3 (TE14, CT-10): a place to report a flaw.** `public/.well-known/security.txt` (Contact, Expires 2027-10-31, Canonical, Preferred-Languages; no Policy field), `SECURITY.md` at the repository root (scope: the site and the verifier code; what counts, led by a record that reads VALID or UNTRUSTED while stating a result its replay should reject; no bounty; no reply time; no entity or jurisdiction), and one sentence with the address under the table in `/trust` section 05.
- **M17.4 (SS-02, PD3): no personal address and no sign-in SDK for a signed-out visitor.** The owner gate is the server's role answer: `AuthProvider` asks `ensure_my_role()` after the session answers and admits only `super_admin`; any other answer is refused and signed back out as a non-owner address was; a failed lookup is "unconfirmed" (not admitted, not signed out, hint kept) with a Retry on `/admin`. `OWNER_EMAIL` and `isOwnerEmail` are gone; `/passport` takes a live user as the owner, since only the owner is admitted. The context and the session hint moved to `src/auth/authContext.ts`, which imports no SDK. `/proving-ground` mounts a signed-out context unless a session hint exists (our marker, the SDK's CSRF cookie or an OAuth return), and then imports the provider; `ReflectAlign` imports the account store only when it saves to the account. The source comment that credited a client sign-out with protection now says enforcement is in the database functions. Test fixtures use `owner@example.com`: the address no longer decides anything.
- **M17.5 (SS-04): the unlinked data files.** Deleted from `public/factoryceo/`: the 16 per-floor files under `library/` and `baseline.json`, `continual.json`, `run.json`, `rl_curve.json`, `hud_rl_curve.json`, `isaac_tasks.json`, with `loadStaticFloor`, the unused loader that pointed at them. `library.json`, the floor-plan images and `floorplans/manifest.json` stay (licence decision). `scripts/gen-gym-hardening.mjs` no longer writes "the compounding moat", and `public/rsi/gym-hardening.json` was regenerated (only that field changed). honesty-lint now reads every `.json`, `.md` and `.txt` file under `public/` (20 files) against the banned list, which gained "no LLM judge reachable", "compounding moat" and "real HUD run" (31 patterns), and it follows lazy `import()` calls so the admin workspace, now loaded lazily, stays in its copy scan (198 React copy files; 188 without that).
- **M17.7 (SS-10): `/admin`.** The workspace chunk (`AccountSettings`, which names the admin RPCs) is loaded with `React.lazy` only once the provider has admitted the user, which needs the role answer `super_admin`. The card note reads "Owner console: review requests and audit log." and the pending line names the role check.
- **M17.8 (RS-05): `/trust` scoreboard.** Suite names and the date are escaped with the page's `esc()` (which now also escapes `"`); a failed, non-JSON or empty summary replaces the no-JavaScript note with a could-not-load line that links the JSON and names `make gates-all`; the hero receipt's status line reserves the loaded stamp's room (`min-height: 2lh`, `3lh` below 480 px; the stamp's `<code>` no longer raises its line box). The scoreboard table's own height is not reserved: see "Awaiting the owner's yes".
- **Build check.** `scripts/surface-check.mjs` (run by `npm run surface:check`, now in `npm run gates` after `css:version`) fails on a `@gmail.com` address in a built script, a public route that loads or preloads a chunk holding the SDK's `/api/auth/` endpoints, a public-folder stylesheet linked without `?v=` equal to its SHA-256 prefix, a shared stylesheet with other than one immutable `Cache-Control`, SVG without its 30-day rule, a `security.txt` missing a field or with Expires within 30 days of the build or a year or more ahead, and the deleted `/factoryceo` files coming back. `scripts/surface-check.test.mjs` (9 tests with the byte ceiling added in the review repairs) shows each failure on a fixture build, and that `css:version` fails when either newly covered stylesheet changes without its links. On the pre-change build the check reports 22 problems; on this build, 0.

### Measured (production build, Chromium, 1280 × 900 unless named)

- `/proving-ground` signed out: scripts fetched 19 -> 21 files, 1,622,702 -> 1,426,988 bytes (−195,714); files named AuthProvider or insforge 1 -> 0. Its HTML's initial script references 1,077,383 -> 881,669 bytes.
- `/admin` signed out: 494,682 -> 395,445 bytes of script; files containing `admin_list_accounts` 1 -> 0. Other routes' initial script grew 0 to 271 bytes (chunk boundaries moved); `index.html` unchanged at 17,978.
- Built script files containing `@gmail.com`: 1 -> 0. Public routes preloading an SDK chunk: 1 (`/proving-ground`) -> 0.
- `/factoryceo`: 22 files, 3,071,412 bytes, gone from the build (`library/` 16 files, 2,909,357 bytes). Files in the build carrying "no LLM judge reachable", "compounding moat" or "real HUD run": 19 -> 0 (`library.json` carried none of the three).
- `/trust` hero receipt status, first paint -> loaded: before, 22.5 -> 45.2 px at 1440 × 900 and 45 -> 67.7 px at 390 × 844; after, equal at all 81 widths from 320 to 1920 px in 20 px steps, with a local and with a release summary (2 lines, 3 below 480 px). Layout shift: 0 at 1440 × 900 before and after; 0.0008 -> 0 at 1280 × 800. The scoreboard still grows 104 -> 746 px at 1440 × 900 (390 × 844: 197 -> 1,401) once the summary arrives; its top is 2,709 px down the page, below the first viewport. On a top-of-page load that shifts nothing (Chromium layout shift 0 at 1440 × 900, 1280 × 800 and 390 × 844). On an anchored load it does: `/trust#packet` scrolls to section 06 before the summary arrives, and in WebKit (`webkit-2359`, which has no scroll anchoring) the section heading then moves down 642 px at 1440 × 900 and 1280 × 800 and 1,250 px at 390 × 844, landing at 726 px instead of 84 px from the top at 1440 × 900 with no added delay on a local server. Chromium and Firefox hold it in place by scroll anchoring (Firefox 0 px moved; Chromium ends at 84 px), which a design may not rely on.
- Tests (before the review repairs below): `r8-m17-security-surface` (5 tests) and `r8-m17-trust` (7) pass in both Chromium projects (24); against the old `trust.html` all 7 trust tests fail for the intended reasons (static note kept, injected elements present, receipt grew). WebKit `webkit-2359` and Firefox `firefox-1543`, the two new specs with `auth-denial`, `account-workspace` and `admin-portal`: 39 passed in each, 0 failed. Fallback-font check on the new specs: Verdana 24 passed, DejaVu Sans 24 passed. Chromium, the specs these changes touch (auth, admin, floor-plan save, /trust scoreboard and stamp, proving-ground layout and playback, foundry, simulation, capture): 296 passed, 50 skipped, 0 failed; tap targets, axe, layout, editorial, release and investor specs: 367 passed, 129 skipped, 0 failed. `npx vitest run` 124 files, 1061 tests; `npx tsc -b`, `npx eslint . --max-warnings=0`, `node scripts/css-version-lint.mjs`, reachability (13 orphans, unchanged), honesty-lint and the preserved-files guard clean.

### Tests changed, and why

- `src/auth/ownerGate.test.ts` held the single email constant; it now holds the role verdict (super_admin live, admin and user denied, failed lookup unconfirmed) and that no client source names a `@gmail.com` address.
- `account-workspace.spec.ts`: "a confirmed regular user never receives staff navigation" now expects the refusal on the sign-in card (a `user` answer is refused at sign-in, as a non-owner address was), and the failed-role test reads the card's notice instead of the workspace's, because the role is checked before the workspace loads. `auth-denial.spec.ts` answers the role lookup as the server would. No assertion was loosened.

### Found in passing, not fixed (outside M17a's items)

- `/trust`, every engine and width: the scoreboard rows draw ✓ and ✗ in inline `#1a7f4b` and `#b3261e`, which are not Style Lock tokens (RS-05's side note).
- `/admin`: `AccountSettings` keeps its own "Checking your role…" and "Couldn’t confirm your role" states; with the role checked before it loads they are no longer reached from `/admin`. Left in place.
- `/capture`, Chromium, all widths (pre-existing; the HEAD build has the same): `src/apiConfig.ts` reads `import.meta.env` as a whole object, so Vite inlines every `VITE_*` value into the chunk that imports it. In a build with the sign-in variables set, `capture-*.js` holds `VITE_INSFORGE_URL` and `VITE_INSFORGE_ANON_KEY` with their values (1 each; 0 `/api/auth/`). These are public client values, and the chunk is not the sign-in SDK, so `surface-check` does not flag it; reading the two keys it uses by name would leave them out.
- Production: Cloudflare Pages must serve `/.well-known/security.txt` as `text/plain`; the local dev server does. Check with one GET after the owner's deploy, with the cache-busting GET of a deleted `/factoryceo` file (deleted assets stay edge-cached for a time).

### Wording for the owner

- `/trust`, section 05, new: "To report a security flaw in this site or its verifier code, email bohueilin@originphysicalai.com; no bug bounty is offered."
- `/trust`, scoreboard when the summary cannot be read, new (was the no-JavaScript note "The gate summary shipped with this release is at /trust/gates-summary.json; the full per-suite table renders here with JavaScript. Reproduce locally with make gates-all.", which stays for no JavaScript): "The gate summary could not be loaded just now. Open /trust/gates-summary.json or run make gates-all."
- `/admin`, card note: "Owner access only. Sign in to manage accounts, review requests, and the support queue." -> "Owner console: review requests and audit log."
- `/admin`, pending line: "Checking your session…" -> "Checking your sign-in and role…"
- `/admin`, new notice when the role lookup fails: "Couldn’t confirm your role. You are signed in, but the role check did not answer." with a "Retry" button.
- `/admin`, role-failure notice, new status line under "Retry" (one line always reserved): "Checking…" while the lookup runs, then "Still no answer." when it fails again.
- `/admin`, role-failure notice and the console-could-not-load notice: the "Sign in" link under them is removed (both are shown only to a signed-in visitor, whom `/auth?next=/admin` forwards straight back to `/admin`); "Return to Origin" stays. Signed out and refused accounts keep "Sign in" and "Use a different account".
- `/admin`, new notice when the workspace chunk cannot be loaded (offline, or an old tab after a deploy): "The console could not be loaded; reload the page."
- `/rsi/gym-hardening.json` (served, unlinked), `what`: "Self-hardening IAM gym — the compounding moat. The deterministic oracle is the only label authority." -> "Self-hardening IAM gym. The deterministic oracle is the only label authority."
- New public files: `/.well-known/security.txt` (four fields) and `SECURITY.md` (scope, what counts, no bounty; "Origin is a prototype: there are no customer accounts or deployments, and nothing here is a production service.").

### Awaiting the owner's yes

1. **Reserve the `/trust` scoreboard's height** (M17.8, RS-05). Proposed: render the per-suite rows into `trust.html` at build time from `public/trust/gates-summary.json` (the release workflow stamps it before `npm run build:web`, so the rows match the deployed summary) and keep the fetch for the staleness banner. Waits: it puts a suite count into the HTML a visitor without JavaScript reads, which R08/F15 and Release 6 Phase 3 chose against ("It holds no count"; `r6-p3-labs-trust` holds the no-JavaScript line). Without it no CSS can know the table's height before the fetch. Today the growth happens 2,709 px down the page at 1440 × 900: a top-of-page load shifts nothing measurable, but an anchored load of a later section does in WebKit (`/trust#packet` moves 642 px at 1440 × 900 and 1,250 px at 390 × 844; see Measured), so a visitor following a link to section 06 or later in Safari lands on the wrong place.
2. **A reply time for security reports** (M17.3, TE14). Proposed: add "We reply within 2 working days." to `SECURITY.md` and the `/trust` sentence, and a `Policy:` line in `security.txt` pointing to that paragraph. Waits: the two-working-day term is settled only for the review offer; a new public commitment is the owner's.
3. **DMARC** (CT-10): publish a `_dmarc` TXT record starting at `p=none`. A DNS step only the owner can take.
4. **The personal address in the database** (M17.4, SS-02). Proposed: a migration that replaces the address in `public.owner_email()` with a role address the owner chooses. Waits: the owner chooses the address and authorizes the backend migration. The address also stays in `apps/origin-web/migrations/20260804023516_admin-portal-schema.sql` and in the public repository's history whatever the bundle does.
5. **`/admin` head text** (M17.7). Proposed: the meta description "Origin admin portal — accounts, roles, the support queue, review requests, and the admin audit log." -> "Origin owner console: review requests and audit log." Waits: head text changes need the owner's approval by name.
6. **Owner-only controls behind `/admin` and `/auth`** (SS-10): edge access control (Cloudflare Access) on both, and the server password policy in `insforge.toml` (byte-preserved: `min_length = 6`, no class rules, against the form's 10 characters and four classes).
7. **The floor-plan manifest and `library.json`** (M17.5, CT-07, Q9): `floorplans/manifest.json` holds the only attribution for the CAD images, and `library.json`, which `/capture` loads, carries `customer_trust` and `claude-opus-4-8` rows. Both go or stay with the owner's licence decision.
8. **M17b** (M17.1, M17.6): the hashed-source Content-Security-Policy with a stricter `/verify` and `/reference-check` policy, and the analytics tag off `/auth` and `/passport` (OQ12). Not built in this pass; `/brief`'s inline print handler must be bound from a script first (F18).

## Release 8, T2A — main's `/auth` fix merged in, then the later cut hardened

Spec: the T2A milestone spec, kept outside the repository, items T2A.1–T2A.15 (later cut, branch `release-8-later-cut`, parent `37f0f74`). T2A.16 waits for the first cut to land on main; T2A.17 (optional) was not built. Each finding was measured again on this tree before any change; all reproduced.

### What changed

- **T2A.1: merge.** `ccae25c` (`fix/auth-next-validation`, the `/auth` destination fix) merged with a two-parent merge commit (`3aa7231`), because `origin/main` (`f4df029`) does not contain it yet; `f4df029` does not contain `b8f8476` either, so the `/trust` print step of T2A.16 does not move here. `AuthPage.tsx` merged without a conflict: `next` is computed once through `safeNext` from the query or the stored value, and the forward effect (an admitted session or a failed role lookup), `go()`, the value stored before the Google redirect and `googleRedirect` all read it; `DEFAULT_NEXT` lives only in `safeNext.ts`. `auth-denial.spec.ts`: both appended blocks kept, `ccae25c`'s first. New e2e: a failed role lookup on `/auth` with each of four hostile `next` values (`javascript:void(document.title='MARK')`, `//evil.example`, `https://evil.example`, `/\evil.example`) lands on `/admin` on this origin, the title never becomes MARK, and no request goes to `evil.example`.
- **T2A.2: the `/auth` forwards not yet covered.** New e2e, each over the same four values: a password sign-in answered "verify your email" then a code check (F), an admitted password sign-in (E) and a refused password sign-in (the account is signed back out and the form still forwards). Found while writing them: `ccae25c`'s "after a password sign-in" test stubs the role answer as `user`, so it covers the refused sign-in, not the admitted one; the admitted case is now covered as well. There is one test per state (three), and each of the four values is a step in its own fresh browser context (see the repairs after gates rounds 3 and 4). `/auth?next=/auth` ends on `/admin` in one hop (asserted: `/auth -> /admin`). Unit cases in `safeNext.test.ts`: `/auth.html?x=1` and `/auth#x` give `/admin`; `/AUTH` is kept as `/AUTH` (the path test is case-sensitive and the value stays on this origin; whether the host serves `/AUTH` as the sign-in page is not checked).
- **T2A.3: `/passport?approve=<id>` selects; only a press approves.** The effect that called `pp.approve(id)` now scrolls the matching approval card into view and focuses its existing Approve button, strips the parameter, and never approves or denies. The lookup is `linkedApproval(snap, id, isOwner)` (`src/passport/ui/linkedApproval.ts`); the card carries `data-approval-id`. No new control or words. A portable patch of this change against main is kept outside the repository.
- **T2A.4: the home stamp date.** `stampDate(generated_at)` (`src/shared/gateStamp.ts`) accepts only `YYYY-MM-DD` before the date goes into the stamp's HTML; anything else is treated as a missing date (no stamp). V8's `Date.parse` accepts `"<p>2026-11-20"`, so the old guard let it through.
- **T2A.5: look-alike artifact names.** A trace whose `artifact` holds any character outside printable ASCII, or reads `TR-A002` once trimmed, upper-cased and with the letter O read as zero, is checked against the published TR-A002 digest. Every Episode trace report whose `artifact` is a string gains a note "artifact name — checked code points: U+…" (at most 40, then "…"). The 22 look-alike names are a shared fixture written as `\u` escapes (`src/verify/fixtures/lookalikeNames.mjs`), used by the page-logic test, the CLI test and the e2e; a unit test fails if that file holds any byte outside ASCII. (Review found 21 of the 22 had first been written as literal characters; they are now escapes with the same code points.)
- **T2A.6:** `TR_A002_FINAL_DIGEST` is exported from `detect.mjs`, and a unit test holds it equal to `final_digest` in the byte-preserved `public/proof/tr-a002-summary.json` (which the CLI reads).
- **T2A.7: no "undefined".** A deleted `event_count` on TR-A002 reads "event_count is missing; the trace has 12 events" (line, headline and VOID scope); a deleted `completeness.freshness.status` reads "freshness.status is missing; the record's window evaluates fresh" (or "stale"). A sweep test deletes each top-level and `completeness.*` field of the 1.1.0 example in turn: no rendered string holds "undefined" or "null (". It found no further line.
- **T2A.8: `/verify` progressive disclosure.** The verdict, the headline, every failed line (report order, so the first failed check first) and "What this establishes" stay open; passed lines fold into "Checked (n)" and every other line (not-checked lines, notes, the code-point line) into "Not checked, and notes (n)", two native `<details>` closed by default, content in the DOM. The grouping is `groupReport(report)` in `src/verify/reportGroups.mjs` (plain ESM, with the group titles, for a terminal printer to share). Under print both groups render open (`::details-content` plus a `display: block` rule, each on its own). A group that follows the open list of failed lines, or an open group, has no top rule and no top margin: the line above already ends with a rule, and a second one 20 px below it drew two parallel lines with nothing between them. A report with no failed line renders no open list (it used to render an empty one). NOT VERIFIABLE uses the neutral `vfy-verdict--info` style that UNRECOGNIZED and UNTRUSTED use. Below 761 px the two summaries keep the browser's disclosure triangle: the shared phone rule for `.workspace-details` and `.sec-peek` summaries made them `display: flex` to reach 44 px, which drops the marker in all three engines, so the folded lines read as plain green text; the rule now reaches 44 px with `padding-block: 11px` (the home page's provenance disclosure does the same) and the summary stays a list item. The same rule also gives back the triangle to `/security`'s "sec-peek" disclosure and `/verify`'s error and detection disclosures at that width. Measured in Chromium at 375 × 812, the summaries are 44 px tall and the card's offsets are the same to 0.1 px with either rule.
- **T2A.9: the over-256 KB refusal.** Paste and file both read "The text is N KB; this page checks up to 256 KB. Nothing was verified. A record made with a preset on /reference-check is under M KB: check that you pasted one record." M comes from `MAX_SITE_RECORD_BYTES` (`src/verify/siteRecordSize.ts`, plain ESM as `siteRecordSize.mjs` since T2B1), which a unit test measures over the three presets on both scenarios (downloaded form, pretty-printed) and asserts.
- **T2A.10: 12 px floor.** `.workspace-eyebrow` 11 -> 12 px and `.product-workspace :is(.vfy-pill, .sec-pill)` 12 px in the shared workspace stylesheet (beating the pages' head rules by specificity; head text untouched); `/admin` and `/auth` kicker 11 -> 12 px in the auth page stylesheet.
- **T2A.11: `/admin` never blank when its stylesheet fails.** The lazy import is wrapped in `try`/`catch` around the whole `import()`; the built chunk shows the `try` enclosing Vite's preload helper (`admin-*.js` line 2: `try{return{default:(await i(async()=>{…import(`./AccountSettings-….js`)…},__vite__mapDeps(…))).AccountSettings}}catch{…}`). The catch renders M17a's existing "The console could not be loaded; reload the page." line. A unit test (`src/auth/adminPortalLazy.test.ts`) holds that shape: `await import('./AccountSettings')` inside a `try`, no `.then(` on the import; it fails on the previous `AdminPortal.tsx`.
- **T2A.12: the preserved-files guard.** HTML comments are stripped before head fields are read; unquoted attribute values are parsed; a new, untracked served page has every head field listed, and the guard fails only when that page repeats another page's canonical or `og:url`. The README gate block now states the approved-head-edit procedure.
- **T2A.13: surface-check.** Reads every `.html`, `.js`, `.css`, `.json`, `.txt`, `.xml` and `.webmanifest` file in the build and fails on a whole address at a common personal mail domain (gmail, googlemail, hotmail, outlook, live, yahoo, icloud, me, mac, proton, protonmail, gmx, aol, yandex, qq, 163); bare tokens such as "@me" do not match. It lists files that no page, script or style names as warnings only.
- **T2A.14:** `make help` names OG images and served pages' head fields for `preserved`; this record's own three references to the untracked plan folder are replaced by plain descriptions (the four inherited ones arrive fixed with the first cut's remediation); the M11 "sandbox-flag" sentence is corrected; the `/verify` fallback string is added to the M11 wording list.
- **T2A.15: engines check.** `scripts/e2e-engines.mjs` keeps `CORE` (17 specs) and adds `CORE_PLUS` (`--plus`: CORE plus `r7-caption-tray`, `r6-p4-pg-3d`, `a11y`, `a11y-interaction`, `smoke`, `r8-m11-verifier-report`, `r8-m17-security-surface`, `r8-m17-trust`, `account-workspace`, `auth-denial`). Failures are looked up by spec file and test title in `tests/e2e/engines-known-failures.json`, and any other failure is printed under "new failures" ("new failures: not read (no report)" when an engine wrote no report). The exit code is unchanged (any failure exits 1). The README names the two `ORIGIN_*_EXECUTABLE` variables.

### Measured (Chromium from the suite's Playwright unless an engine is named; WebKit `webkit-2359` and Firefox `firefox-1543` from the local cache)

- **T2A.1/T2A.2, shown once on a scratch change that made `safeNext` return its input** (not kept): the failed-role test, the three password-form tests and the `/auth?next=/auth` test all failed (the last visited `/auth -> /auth -> /admin`); with `safeNext` they pass. `safeNext.test.ts`: 41 cases (38 + 3).
- **T2A.3:** on this cut's previous `App.tsx` the new e2e fails (the card reads `pp-approval-consumed` as soon as the run reaches it); with the change the approval is still pending after 2 s, focus is on its Approve button, and one press approves it. The patch against main: `git apply --check` exit 0 on `origin/main`'s `src/passport`.
- **T2A.5:** unpatched, 13 of the 22 look-alikes read VALID on the page logic; patched, 22 of 22 read VOID and exit 1 in the CLI; `TR-A003` reads VALID with "U+0054 U+0052 U+002D U+0041 U+0030 U+0030 U+0033".
- **T2A.6:** a changed digest constant fails the new test (shown once on a scratch edit, reverted). The byte-preserved summary file was not edited to show the other half; the test compares the two, so either change alone fails it.
- **T2A.8, 375 × 812** (Chromium; card offsets from its top edge. In WebKit and Firefox the same test passes; their figures were not recorded):

| Record | Verdict | Verdict box ends | First failed line ends | Summaries end | Card height |
| :-- | :-- | --: | --: | :-- | --: |
| Signed browser policy evaluation | UNTRUSTED | 404.4 | none | 1,405.0 and 1,488.0 | 1,746.0 (3,460.6 with both groups open) |
| Published TR-A002, tampered | VOID | 285.8 | 499.5 | 561.5 and 644.5 | 763.8 |
| 262,145 bytes pasted | NOT VERIFIABLE | 277.8 | none | none | 294.8 |

  Every line of the report is in the DOM (count and text checked against the verifier's own report); Enter on a summary opens it. Print is checked with both groups still closed, by `checkVisibility()` (all three engines lay out a closed group's content, so a line has height whether or not it shows; the first version of this check measured height after opening both groups and could not fail). With the groups closed, on screen all 13 lines of the UNTRUSTED report are not visible; under print emulation all 13 are, in Chromium, WebKit and Firefox. Without the print rules the check fails in all three (13 not visible). With only the `::details-content` rule it passes in all three; with only the `display: block` rule it fails in all three, so in these builds the `::details-content` rule does the work and the `display: block` rule is a fallback for engines without `::details-content` that was not exercised here (the stylesheet's comment now says so; it first said both rules were needed); axe on `/verify` with the report shown: 0 violations in all three engines.
- **T2A.9:** the largest record a preset makes is 5,697 bytes (both scenarios, three presets each), so M = 6. 262,145 bytes, pasted or opened, is refused with the new sentence and no page error; 262,144 bytes is not refused for size.
- **T2A.10, at 360 and 375 px:** `.workspace-eyebrow`, `.vfy-pill`, `.sec-pill` and `.ap-kicker` are 12 px on `/verify` (browser example verified), `/reference-check`, `/security`, `/over-grant` and `/admin`; none overflows its box and no page scrolls sideways. Before the change the first measurement failed at 11 px (`/verify`, eyebrow).
- **T2A.11, local production build served on 127.0.0.1, every `AccountSettings-*.css` request aborted:** previous `AdminPortal.tsx`: `#admin-root` has 0 children and the page error is "Unable to preload CSS …" in Chromium, WebKit and Firefox; with the change: 1 child, the "could not be loaded" line, no page error, in all three. The suite's dev server serves the stylesheet as a module, where the old code already caught the failure, so the new e2e (which blocks both names) passes on both trees. The unit test above is the committed check that fails on the previous code; the production check above is the evidence that the shape matters.
- **T2A.12:** 37 guard tests pass (24 + 13); old and new `headFields()` give identical output on all 25 served pages; the clean tree exits 0.
- **T2A.13:** on the local production build the check exits 0 and lists 13 unlinked files (Awaiting, item 7).
- **Full Chromium e2e:** 1,697 passed, 0 failed, 338 skipped (both Chromium projects; the partial-paint repair added two desktop-only tests). New e2e tests: 12 per project (`playwright test --list` diffed against HEAD's tests); together they take about 60 test-seconds across both projects (24 runs, 2 of them skipped on mobile by design), the longest 7.5 s (measured again after the repair for WebKit's whole-pixel scroll).
- **Engines (`npm run test:e2e:engines -- --plus` plus the three new T2A specs and `feedback.spec.ts`), first run, recorded as the baseline in `tests/e2e/engines-known-failures.json`:** WebKit 490 passed, 16 failed, 2 skipped; Firefox 500 passed, 6 failed, 2 skipped. WebKit's 16 are the ones the W07 and W0 records already name (print and CSS content strings, Tab skipping links, click focus, sub-pixel widths, the `a11y-interaction` focus step). Firefox's are the three print tests, the `/over-grant` meter's 1 px, and `r6-p4-pg-3d` "on a shallow 12 × 4 warehouse floor every rack stands wholly inside the canvas" (a rack upright reads at x = -1; that spec is new to the engines list; it fails 5 of 5 alone; not touched here), plus one intermittent failure below. No T2A spec, and nothing in `auth-denial`, `account-workspace`, `r8-m11-verifier-report` or `a11y` (WebKit included), failed in either engine. Second run against the baseline: WebKit "new failures: 0"; Firefox "new failures: 1".
- **Two intermittent Firefox failures, not added to the baseline:** `smoke.spec.ts` "/verify bundled reference check completes VALID → tampered → VOID → reset" failed in the first run (the second Verify left "Ready to inspect"), and `feedback.spec.ts` "a failed reference-check rerun clears its previous result (sign)" in the second (the error line did not appear within 8 s). Each passed in the other full run and 20 of 20 times alone; both ran under seven parallel workers. The cause is not established.

### Tests changed, and why

- `tests/e2e/r8-m11-verifier-report.spec.ts` (M11.3) and `tests/e2e/feedback.spec.ts` (wave 2 file refusal): the over-256 KB sentence is the new one; both now also check the boundary (262,145 bytes refused, 262,144 bytes not refused for size) and that the refusal is not styled as a failure.
- `tests/e2e/smoke.spec.ts` (wave 2 TR-A002): its log locator is the result card, because the lines now sit in up to three lists; the same texts and the same one failed pill are asserted.
- `tests/e2e/r6-p2-tool-heroes-a.spec.ts` (the report replaces the preview): the test now opens the first group (and waits for it to be open) before asserting, as before, that the report's first line is visible, because T2A.8 folds passed lines.
- `tests/e2e/feedback.spec.ts` (wave 2 opened file) and `tests/e2e/pass2-p2-verify.spec.ts` (scorecard order): the "stated result above the headline above the log" order now measures the first report block, `:is(.vfy-log, .vfy-group)`, because a report with no failed line no longer renders an empty open list for `.vfy-log` to find first; the same order is asserted.
- `tests/e2e/r8-t2a-verify-disclosure.spec.ts`: the print check moved before the groups are opened and uses `checkVisibility()` (see Measured, T2A.8); it also asserts no empty list, and that each group summary computes `display: list-item` with `list-style-type: disclosure-closed` and is at least 44 px tall (this failed in Chromium on the flex rule before the fix).
- `scripts/verify-tr-a002.test.mjs`: one test added (22 look-alikes, exit 1); its pass count is now 5.
- No assertion was removed or loosened elsewhere; no time limit was raised.

### Repair after gates round 2: the header and `/brief`'s top buttons under a half-parsed paint

- **Finding.** Font check, DejaVu Sans pass, load average about 20: "the /reference-check and /brief figures do not shift the layout at 1280" measured 0.0066 of layout shift on `/brief` (limit 0.001). It passed 20 of 20 alone at low load, and 20 of 20 again under 16 extra busy processes (load 45 to 63) after the change below.
- **Cause.** A paint made while the page is still arriving, the `.site-nav` half of owner item 5 in the M8 section. A local proxy that holds the HTML for 400 ms at one place makes that paint happen on every load (Chromium, DejaVu Sans): held before the later header links, `.site-nav` shifts 0.0157, 0.0095 or 0.0058 on `/brief` and 0.0109, 0.0057 or 0.0045 on `/reference-check` at 1280, because the nav sits at the right edge and each link parsed after the paint pushes the earlier ones left. The same happens at 375 with the "Run reference check" button when the menu button arrives (0.0025 on `/brief`, 0.0019 on `/reference-check`), and on `/brief` with "Print / Save PDF" when "Book an Agent Evidence Review" arrives (0.0031 at 1280; at 375 the second button moves to its own line, 0.0153). The two lines that T2A changed in the home script do not run on `/brief`.
- **Change.** `apps/origin-web/brief.html` and `apps/origin-web/reference-check.html`, existing inline `<style>`, screen only: the nav and the header's button group are not drawn until the menu button, the header's last part, is in the document (`.site-header__inner:not(:has(.site-header__burger)) :is(.site-nav, .site-header__cta) { visibility: hidden; }`); on `/brief` the two top buttons wait in the same way for the intro after them. Nothing is laid out differently: once the page has arrived the rules match nothing. A browser without `:has()` ignores them and behaves as before. The shared stylesheet is not edited, so the legal pages' version line is unchanged. No visitor-readable string changed.
- **Test (failed before the change).** `tests/e2e/r8-t2a-partial-paint.spec.ts`, at 1280 and 375 (desktop Chromium; the layout-shift API is Chromium's): the proxy holds `/brief` and `/reference-check` before the third and sixth header links, the menu button and (on `/brief`) the second top button, and asserts that no layout shift is reported. Before the change: 0.0109 on `site-nav` at 1280 and 0.0017 on `site-header__cta` at 375 (first failing hold). After: passes; with `pass2-p2-refcheck-brief`, 10 repeats in each forced font: 219 passed, 0 failed (70 skipped) per font. Added e2e: about 8 test-seconds (3.9 s each).
- **Not built.** The other 12 site-header pages have the same header and the same shift under a slow parse (owner item 5 in the M8 section); this repair covers the two pages its test measures. Found with the same proxy, not fixed: on `/reference-check` at 375 without a fragment, a paint made while the five-stage figure is arriving draws it at y = 776, and it then moves below the first screen (0.0194, Chromium, DejaVu Sans); the suite's test lands on `#rc-stagefig` and does not see it.

### Repair after the independent check of gates round 3

- **Finding (test, not page).** "forward after an admitted password sign-in: every hostile value ends on /admin" in `auth-denial.spec.ts` failed 2 of 20 with `--repeat-each=10` in the two Chromium projects: the click on the form's "sign in" link timed out because the page forwarded to `/admin` on load. The test ran the four values on one page and cleared storage on `/admin` between them; the signed-in `/admin` could write the session hint back after the clear, so the next value was forwarded on load (trigger A), not by the form (trigger E). A pass in that state tested the wrong forward.
- **Change.** The three password-form tests are now one test per value (12 per project instead of 3), each in Playwright's fresh context, so each starts signed out and reaches the form; the storage clear is gone. Every assertion is unchanged. The page is unchanged.
- **Stability.** The 12 tests with `--repeat-each=20` in both Chromium projects: 480 passed, 0 failed (with the file's other `/admin` test, 520 passed). Once each in WebKit `webkit-2359` and Firefox `firefox-1543`: 12 passed, 0 failed.
- **Test time.** The 12 tests took 16.9 test-seconds across both projects. That made 21 new e2e tests per project, over the spec's limit of 12; the record first said 18, a miscount. The next repair brings the count back to 12.

### Repair after the independent check of gates round 4

- **Test count (test, not page).** `playwright test --list` diffed against HEAD's tests listed 21 new tests per Chromium project; the spec allows 12. The 12 per-value password-form tests are now three, one per state; each runs the four values as steps, each step in its own `browser.newContext()`, so every value still starts signed out in a fresh context (the cause of the earlier repair stays removed). Each new context keeps its project's settings (measured: 1280 × 720 on desktop, 390 × 844 on mobile). Every assertion is unchanged. With `safeNext` made to return its input, all six runs fail on the first value and the step names it; restored, `--repeat-each=10` in both Chromium projects: 60 passed, 0 failed; once each in WebKit `webkit-2359` and Firefox `firefox-1543`: passed. New e2e now: 12 tests per project (24 runs), 57.9 test-seconds across both projects, the longest 7.4 s.
- **Double rule on `/verify` (page).** At 375 px the VOID card drew the last failed line's bottom rule and the first group's top rule (20 px below) as two parallel lines with nothing between them; the same happened under an open "Checked" group above "Not checked, and notes". Change: `product-workspace.css`, `:is(.vfy-log, .vfy-group[open]) + .vfy-group { border-top: 0; margin-top: 0; }`, so the rule above is reused. Test (failed before the change, in both cases): `r8-t2a-verify-disclosure.spec.ts` asserts that no group with a top rule follows a line that ends with one, after both groups are opened and on the VOID card. After: 20 of 20 with `--repeat-each=10` in both Chromium projects; passes in WebKit and Firefox. The VOID row of the T2A.8 table is measured again (the summaries end about 21 px higher). No visitor-readable string changed.
- **Print comment.** The stylesheet comment on the print rules said Chromium needs both; it now says the `::details-content` rule does the work in current engines and the `display` rule is a fallback, as measured under T2A.8.
- **Not fixed, recorded.** Under print, a closed "Checked" group shows its lines, so its last rule and the next group's top rule can both print (the selector above matches only an open group); seen by reading the rules, not measured. Measured by the next independent check (Chromium, print emulated, both groups closed): the two rules print 20 px apart with nothing between, at 649 and 669 px on the VOID card at 1280 and 855 and 875 px at 375, and at 1,524 and 1,544 px on the UNTRUSTED card at 1280. Print only; still not changed.

### Repair after the independent check of the later cut's T2A work

- **Finding (page).** On `/verify` from 961 px the result card is sticky (`top: 103px`). After Verify on the tampered TR-A002, with the card pinned at the bottom of its row, a press on "Checked (n)" grew the card from 605.8 to 823.5 px and moved its top up: the pressed summary and the verdict above it moved 98.1 px at 1280 and 1440 and 135.2 px at 1024, in Chromium, WebKit and Firefox, with and without scroll anchoring; a second press at the same point landed on an opened line. T2A.8 introduced it (the card had no disclosure for these reports before), and the T2A.8 test ran only at 375 × 812, where the card is not sticky.
- **Change.** `src/verify/VerifyPage.tsx`: the two group summaries toggle their group in their own click handler (Enter and Space reach it too) and, before the next paint, scroll the page by however far the summary moved, so the summary and everything above it in the card hold still. After a close the card can sit at its sticky top, which does not move until its row's bottom reaches it, so the first pass also scrolls through that gap and a second pass corrects to the pixel; three passes at most. Where nothing moved (below 961 px, or a card that is not pinned) nothing scrolls. CSS unchanged; no visitor-readable string changed.
- **Test (failed before the change).** `r8-t2a-verify-disclosure.spec.ts` gains a step, not a new test (the count of new tests stays at 12 per project): at 1280 × 900 with `overflow-anchor: none`, for the card pinned at the bottom of its row and for the card not pinned, a mouse press opens and then closes "Checked (n)" and neither the summary nor the verdict moves by 1 px or more. Without the change it fails at 98.125 px in both Chromium projects. With it: 20 of 20 with `--repeat-each=10` in both Chromium projects; once each in WebKit `webkit-2359` and Firefox `firefox-1543`, passed; at 1024 and 1440 (a local variant of the step, not kept) passed 5 of 5 in desktop Chromium, and also with Chromium's scroll anchoring left on. The step waits for Verify's smooth scroll to the verdict to end before measuring: without that wait the scroll still in flight moved the page 2 to 9 px after the press. The whole test now takes 5.9 s (desktop) and 4.5 s (mobile) run alone.

### Repair after the independent check of the third pass

- **Finding (page).** In WebKit `webkit-2359`, from 961 px, with the VOID card pinned and `overflow-anchor: none`, each open or close of "Checked (n)" left the summary and the verdict up to 1 px lower, and the error added up: 0.88, 1, 1.88, 2 … 10 px over 20 presses at 1280 × 900, the same at 1024. One press stayed under the step's 1 px limit, so the step passed. Chromium and Firefox did not drift.
- **Cause.** The handler scrolled by the measured sub-pixel shift (`scrollBy(-98.125)`). WebKit keeps whole-pixel scroll positions and floors the fractional target, so 1736 - 98.125 landed on 1637 and 1637 + 98.125 on 1735: 1 px lost per round, never given back, and the remaining 0.875 px could not be scrolled either.
- **Change.** `src/verify/VerifyPage.tsx`: the handler scrolls to the target position rounded to a whole pixel (`scrollTo(Math.round(scrollY + shift + gap))`), so each press is off by at most half a pixel and opening and closing return to the same position. Measured by a local probe: in WebKit at 1280 and 1024 the scroll position alternates 1736/1638 and 1773/1638 over six presses with no drift. CSS unchanged; no visitor-readable string changed.
- **Test (failed before the change).** The 1280 × 900 step of `r8-t2a-verify-disclosure.spec.ts` now compares every press with where the summary and the verdict stood before the first press, and runs five open-close rounds with the card pinned. Before the change it failed in WebKit at 1 px; after: 10 of 10 with `--repeat-each=10` in WebKit and in Firefox, 20 of 20 in both Chromium projects. The whole test takes 6.0 s (desktop) and 5.6 s (mobile); no new test.
- **Re-check after a stopped fix agent (2026-12-01).** Fixed: pressing "Checked (n)" or "Not checked, and notes (n)" on `/verify` at 961 px and wider no longer moves the pressed summary or the verdict (`holdSummary` in `src/verify/VerifyPage.tsx`, already in `b97881d`; no half-made change was found in the tree, and the 375 px behaviour is unchanged).
- **Checked by the targeted run only, not a full gate round:** `npx tsc -b`, `npx eslint . --max-warnings=0`, `npm test` (133 files, 1,199 tests) and `r8-t2a-verify-disclosure.spec.ts` plus `r8-t2a-twelve-px.spec.ts` in `desktop-chromium` and `mobile-chromium` (4 passed), all green.

### Wording for the owner

Every visitor-readable string this milestone changes, old -> new. All are on `/verify`.

- Text over 256 KB, pasted: "the text to verify is N KB; the limit is 256 KB, as for an opened file. Nothing was verified." -> "The text is N KB; this page checks up to 256 KB. Nothing was verified. A record made with a preset on /reference-check is under 6 KB: check that you pasted one record." (M is 6: the largest preset record measures 5,697 bytes.)
- A file over 256 KB: "<file name> is N KB; the limit is 256 KB" -> the same sentence as above.
- New note on every Episode trace whose `artifact` is a string: "artifact name — checked code points: U+0054 U+0052 U+002D U+0041 U+0030 U+0030 U+0032" (the name's own code points, at most 40, then "…").
- A re-chained TR-A002 copy under a look-alike name (for example a Cyrillic Т) read VALID, "Episode hash chain verifies end-to-end and is sealed."; it now reads VOID with the existing lines "artifact — artifact is not TR-A002" and "published digest — this is not the published trace: …". A non-ASCII name that is not a look-alike (for example "Épisode 1") reads VOID the same way: the known cost of the allowlist. Such a trace, which never claimed the name TR-A002, now gets the headline "TR-A002 is void: artifact is not TR-A002. The hash chain itself verifies." and the scope "Do not rely on this record: artifact is not TR-A002. A VOID result establishes nothing about what this record states." (measured with `verifyArtifact` on a re-chained copy named "Épisode 1").
- TR-A002 without `event_count`: "event count — event_count (undefined) does not match the 12 events" -> "event count — event_count is missing; the trace has 12 events"; the headline "TR-A002 is void: event_count (undefined) does not match the 12 events. …" and the VOID scope repeat the new form.
- An Action/Run record without `completeness.freshness.status`: the verifier note "freshness: declared undefined but evaluates fresh" -> "freshness.status is missing; the record's window evaluates fresh" ("stale" when it does).
- New group titles: "Checked (n)" and "Not checked, and notes (n)".
- NOT VERIFIABLE: the same words, now in the neutral style UNTRUSTED and UNRECOGNIZED use instead of the failure colour.

### Awaiting the owner's yes

1. **Ship route for the `/passport?approve=` fix** (T2A.3). The flaw (a link approved the matching pending approval for a signed-in owner) is live on main. Built here; a portable patch against main is kept outside the repository and applies cleanly to `origin/main`. Proposed: its own small pull request from main, or ride in R8.1. The patch carries the unit tests only: main's owner check reads an address, so this cut's e2e (role-answer stubs) does not apply there.
2. **The look-alike mechanism and the code-point line** (T2A.5). Built: a printable-ASCII allowlist (any other character routes a name to the TR-A002 digest check) and the note "artifact name — checked code points: …". The alternative is a confusable map (Unicode TS 39 skeletons), which would keep "Épisode 1" VALID but needs a maintained table. The allowlist also puts a TR-A002 headline ("TR-A002 is void: artifact is not TR-A002. …") on a trace whose non-ASCII name never claimed to be TR-A002; that wording waits with the mechanism. `TR-A003` and every other ASCII name still read VALID as an unsigned trace under their own name, with their code points shown.
3. **The "is missing" strings** (T2A.7), as listed above. Built.
4. **The two group titles and the neutral NOT VERIFIABLE style** (T2A.8). Built as listed.
5. **The `/verify` scorecard at phone width** (T2A.8). The spec asked for both group summaries inside the first 812 px of the UNTRUSTED card at 375 × 812 and a card under 1,200 px. Measured with the groups closed: the card is 1,746 px and the summaries end at 1,405 and 1,488 px, because the reproduced result's scorecard (not a report line, and kept open) is 759 px tall at that width. Proposed: move the scorecard below the two groups, or fold its comparison rows into a third closed group, at narrow widths. Waits: it changes how the stated result, the page's main reading, is laid out. The tampered TR-A002 and over-size cases meet the 812 px figure (see Measured). The independent check of gates round 3 measured the UNTRUSTED card again in all three engines: 1,747.5 px (Chromium), 1,749.3 px (WebKit) and 1,747.9 px (Firefox), with the summaries ending at about 1,407 and 1,490 px; the 1 to 2 px over the Measured table comes from the width of the date string. Both acceptance figures (card under 1,200 px, summaries inside 812 px) are missed in every engine until this is decided.
6. **The refusal sentence** (T2A.9), as listed above. Built.
7. **surface-check in CI, and the unlinked-file keep-list** (T2A.13). Built as a local gate (`npm run surface:check`, in `npm run gates`); the unlinked list is a warning. On a local production build it lists 13 files: `apple-touch-icon.png`, `favicon.png`, `favicon.svg`, `origin-logo-2026-09-28.png`, `origin-logo.png`, `brand/README.md`, `brand/origin-mark-inverse-2026-09-28.svg`, `brand/origin-mark.svg`, `brand/origin-wordmark-2026-09-28.svg`, `rsi/gym-hardening.json`, `trust/perceiver-2026-08-04-rederivability.json`, `factoryceo/floorplans/ILLUSTRATIONS.md`, `factoryceo/floorplans/manifest.json`. Making it fail needs the owner's keep-list; the CI wiring is a workflow edit.
8. **The second merge of main** (T2A.16): after the first cut lands on main, merge main again with a merge commit, and remove the `/trust` entry from `LEFT_OUT` in `scripts/forced-font.ts` at the first merge whose tree holds `b8f8476`.
9. **The partial-paint rules in two pages' head** (repair after gates round 2). No T2A item names this edit, and it is inside the `<head>` of two existing pages, so it waits for your yes even though no title, meta, canonical, Open Graph, Twitter or JSON-LD text changed (the preserved-files guard exits 0) and M9.6 edited the same inline blocks. Added to the existing inline `<style>`: in `apps/origin-web/brief.html`, `@media screen { .site-header__inner:not(:has(.site-header__burger)) :is(.site-nav, .site-header__cta) { visibility: hidden; } .brief__top:not(:has(+ .brief__intro)) .brief__actions { visibility: hidden; } }`; in `apps/origin-web/reference-check.html`, `@media screen { .site-header__inner:not(:has(.site-header__burger)) :is(.site-nav, .site-header__cta) { visibility: hidden; } }`; each with a short comment. Measured by the independent check: once loaded, the nav, the header buttons and `/brief`'s top buttons are visible with and without JavaScript, in Chromium and WebKit at 375 and 1280; `r8-t2a-partial-paint.spec.ts` passes in Chromium, WebKit and Firefox. If you say no, the two rule blocks come out and the shift under a slow parse returns (figures in that repair).
10. **Text under 12 px that T2A did not name** (recorded only, not changed). Measured by the independent check of gates round 3, in Chromium, WebKit and Firefox at 360 and 375 px: the header's "Run reference check" small button is 11 px on `/verify`, `/reference-check`, `/security` and `/over-grant`; `/verify`'s detection table headers ("You pasted", "Detected by", "Verified with") are 11 px; on `/admin` when signed in, `.cset-eyebrow` is 10 px and `.cset-stat-l`, `.cset-role-badge` and the account address are 11.5 px. T2A.10's four named classes (`.workspace-eyebrow`, `.vfy-pill`, `.sec-pill`, `.ap-kicker`) are all 12 px. Proposed: raise each to 12 px, with the header button in the same pass as item 6 of the M9 section (it lives in a shared stylesheet the legal pages load).

## Release 8, T2B1 — the record command, the break battery, the parity gate, the batteries file

Spec: the T2B1 milestone spec, kept outside the repository, items T2B1.1–T2B1.5 (later cut, branch `release-8-later-cut`, after T2A at `b97881d`). Nothing visitor-facing on a served page changes; the README gains one section. Every number below was measured on this tree; where it differs from the spec's expectation, the measured value is recorded and used.

### What changed

- **T2B1.1: `apps/origin-web/scripts/verify-record.mjs`.** Runs `parseArtifact` and `verifyArtifact` from `src/verify/detect.mjs`, with the page's size limit and refusal sentence, and prints the page's lines through `groupReport()`: failed lines, then "Checked (n)", then "Not checked, and notes (n)", as `PASS` / `FAIL` / `NOTE`, then the verdict line (the verdict, the code in words or the format's name, the format scope) and "What this establishes: …". One part is not the page's: a stated result is printed as the verifier's one line (`result.label` and `result.text`, then `result.notTested`), where the page draws a reproduced result, or one outside its window, as a scorecard (the counts beside the re-run, the over-grant and miss ids, a "Rating" line), so for those the CLI prints a sentence the page does not show and leaves out the page's rating sentence. It adds no verification logic. First line: `verify-record <commit7 or unknown> · input sha256 <hex> · <bytes> bytes · clock <ISO> (<device clock | --now | the record's own observed_at>)`, plus " · the page would refuse this input" when `--max-bytes` let a larger input through (`--max-bytes` can only raise the limit: a value below 262,144 is a usage error, exit 64, since a lower limit printed the page's refusal sentence, which names 256 KB, against a 6 KB record). Options `--now`, `--now-from-record`, `--pin`, `--json`, `--strict`, `--max-bytes`, `--battery`, `--out`, `--selftest`, `--help`; exit codes 0 VALID or UNTRUSTED, 1 VOID, 2 NOT VERIFIABLE, 3 UNRECOGNIZED, 4 UNTRUSTED with `--strict`, 64 usage or no `module.register`. Colour only on a TTY without `NO_COLOR`. With `--now` the freshness lines name the clock "the --now time"; with `--now-from-record`, "the record's own observed_at" (through `verifyArtifact`'s existing `clockName`). `--pin` is passed as the page passes it (`expectedThumbprint`, Origin Attestations only), so a reference-check record stays UNTRUSTED. No install: `scripts/lib/workspace-resolve.mjs` maps `@origin/evidence/<x>` and `@origin/verifier-core/<x>` to `packages/<pkg>/<x>.mjs` from its own location and refuses a name that leaves that folder. `npm --prefix apps/origin-web run record:verify -- <file>` also works (the path is then relative to `apps/origin-web`).
  To share words with the page without a copy: the per-format code words (`Origin Attestation code 1: payload tampered`) moved from `VerifyPage.tsx` into `reportGroups.mjs` (`FORMAT_NAMES`, `VERDICT_CODES`, `codeWords`, `lineLabel`), and `siteRecordSize.ts` became `siteRecordSize.mjs` (+ `.d.mts`) with `MAX_VERIFY_BYTES` (262,144), which `VerifyPage.tsx` now imports instead of its own constant. The page renders the same text.
- **T2B1.2: the break battery.** `src/verify/fixtures/break/`: 40 inputs, `manifest.json` (43 entries: one file is also checked with `--strict` and one day after its window) and `test-keys.json` (two P-256 keys labelled as test keys; the site never uses them). Written once by `scripts/make-break-fixtures.mjs` with the page's own record builder (`src/reference-check/evidence.ts`, the Moderate support preset, fixed ids and times); each outcome in the manifest is what the page logic gave on that run. The 25 TR-A002-shaped files are written by a test script, so their `emitted_by` and `label` say so (strings under "Wording for the owner") instead of keeping the published trace's emitter claim; both fields are outside the chain, so no verdict moved (a regeneration into a scratch folder gave a byte-identical `manifest.json`), and `type` is kept as the published trace's shape. `scripts/verify-record.test.mjs` asserts the two fields on every such file. Checked by `src/verify/breakBattery.test.ts` (vitest, page logic), `scripts/verify-record.test.mjs` (`node --test`, the CLI as a process) and `verify-record --selftest`.
- **T2B1.3: the parity gate.** Corpus: every JSON file under `src/verify/fixtures/` (break and canon included), the eight `/verify` examples (made once per run, then checked by both sides) and both batteries: 65 inputs. `src/verify/fixtures/canon/`: 11 hand-written inputs with their expected canonical strings and SHA-256 (`expected.json`). Node side: `scripts/record-parity.mjs` (in `npm run gates` through `record:check`). Browser side: `tests/e2e/r8-t2b1-record-parity.spec.ts`, one `page.evaluate` per engine importing the dev server's own `detect.mjs`, `siteRecordSize.mjs` and the evidence package (its path read from the served `detect.mjs` and asserted), so nothing is added to product code; the mobile Chromium project skips it (one run per engine). Added to `CORE_PLUS` in `scripts/e2e-engines.mjs`. `scripts/verify-tr-a002.mjs` now exports its own `canonical` and runs only as the entry point; its output is unchanged and its copy is kept (it agrees with the shared one on every input).
- **T2B1.4: the batteries as files, built and not served.** `supportBatteryInput()` and `iamBatteryInput()` in `packages/verifier-core` return the object each `*EnvDigest()` hashes, and the digests now hash that export. `apps/origin-web/scripts/batteries.mjs` writes each battery's `canonical()` bytes and an `index.json` (`id`, `version`, `oracle_version`, `request_count`, `bytes`, `sha256`, `source`, `label: "synthetic; written by Origin; not customer data"`) to `dist/batteries/` only when `ORIGIN_PUBLISH_BATTERIES=1`; `npm run build` calls it, so with the flag off (the default) nothing is written. Nothing under `public/`. `verify-record --battery <id> [--out FILE]` prints and writes the same bytes.
- **T2B1.5: the lint rule.** `scripts/lib/cli-mention.mjs`, called by `scripts/honesty-lint.mjs` over served pages' visible text and meta and the React copy files: wording matching `verify-record`, "in a/your terminal", "from the command line" or "re-check … locally" fails while `apps/origin-web/scripts/verify-record.mjs` does not exist; with it, a surface naming `verify-record` must also say it "runs Origin's (own) verifier code". Tests: `scripts/cli-mention.test.mjs` (in `make gates-all`'s honesty step).
- **Entry-point guards** in the new scripts and in `verify-tr-a002.mjs` compare `realpathSync(process.argv[1])`: through a symlinked temporary folder (macOS `/var` → `/private/var`) a plain `resolve()` comparison silently skipped the run (found by the no-install copy test).

### Measured (Node 22.22.0 unless named; Node 25.4.0 at `/opt/homebrew/opt/node@25`; Chromium from the suite's Playwright; WebKit `webkit-2359` and Firefox `firefox-1543` from the local cache)

- **Digests unchanged:** support `b2b3c5a571e7925a7c9fa229e21a8caabfe4f524ac3a2ba0badc870faa6c9435`, 1,895 bytes; IAM `310bfed3e4725b19fafc7db8cb710fae3771ad248775924703aac85af6fe2bb4`, 2,765 bytes; both ASCII-only, 12 requests each. `--battery support-gym-v1 --out "$d/support.json"` then `shasum -a 256` prints the support digest. Flag off: no `dist/batteries/`; flag on: three files, and `make preserved` exits 0 (the folder was then removed).
- **The break battery, at the fixed clock 2026-11-20T13:00:00Z** (verdict, first failed check, exit; identical in the page logic, the CLI on Node 22 and on Node 25):

| Input | Verdict | First failed | Exit |
| :-- | :-- | :-- | --: |
| Moderate record, fresh (re-signed with a new key, and issuer label edited: the same) | UNTRUSTED, "8 of 12" | none | 0 (`--strict` 4) |
| the fresh record checked 2026-12-21T12:00Z (one day after its 30-day window) | VOID | freshness | 1 |
| one decision edited, not re-signed | VOID | digest | 1 |
| `summary.matched` edited, re-signed with a new key | VOID | replay | 1 |
| `subject.environment_digest` swapped for the IAM battery's, re-signed | VOID | replay ("the shipped battery does not match subject.environment_digest") | 1 |
| signed with `observed_at` 6 minutes after the clock | VOID | freshness (future) | 1 |
| `signature.sigil.pubkey_jwk.x` replaced, not re-signed | VOID | signature | 1 |
| TR-A002, one amount edited, chain re-hashed, exact name | VOID | published digest | 1 (`verify-tr-a002.mjs` 1) |
| the same under each of the 22 look-alike names | VOID | artifact | 1 (`verify-tr-a002.mjs` 1) |
| re-chained copy named `TR-A003` | VALID, code points line present | none | 0 (`verify-tr-a002.mjs` 1) |
| published TR-A002 renamed `TR-A003`, nothing in the chain changed | VOID | artifact ("artifact is not TR-A002, but final_digest is the published TR-A002 digest") | 1 (`verify-tr-a002.mjs` 1) |
| `__proto__` / `constructor` keys | UNRECOGNIZED | none | 3 |
| 10,000-deep nesting inside a ScoreReceipt, 20,096 bytes | NOT VERIFIABLE (the unexpected-error sentence; the stack runs out in `canonical()`) | none | 2 |
| 262,145 bytes | NOT VERIFIABLE, the page's size sentence | none | 2 |
| empty; not JSON | NOT VERIFIABLE | none | 2 |
| a JSON array; an unknown object | UNRECOGNIZED | none | 3 |

  Differences from the spec's expectations, measured value kept: a JSON array reads UNRECOGNIZED, exit 3 (the spec expected NOT VERIFIABLE, exit 2; the page's intake accepts any JSON and the shape check rejects it); the malformed key reads VOID at `signature`, exit 1 (the spec allowed only NOT VERIFIABLE or UNRECOGNIZED; it is neither VALID nor UNTRUSTED, so no verifier finding); "a TR-A002 copy named TR-A003" reads VALID only when re-chained; a plain rename keeps the published digest and reads VOID. No break input read VALID or UNTRUSTED; none took over 2 s; no uncaught error.
- **Parity:** all 65 inputs give byte-identical canonical strings, SHA-256 and reports in Node 22, Node 25, Chromium, WebKit and Firefox (the 10,000-deep input runs out of stack in every one of them, so all five give the same verdict). `verify-tr-a002.mjs`'s own `canonical` agrees on all 65. The 11 canon cases match their hand-written expectations; a scratch `canonical()` sorting keys by code point fails on exactly one, `key-order-utf16.json` (`{"x😀":2,"x￿":1}`).
- **No install:** from a file copy of the CLI, `src/verify`, both packages and the published trace with no `node_modules`, Node 22 and Node 25 give: a fresh Moderate record, built in the test by the page code (`freshModerateRecord()` in `make-break-fixtures.mjs`, TEST key a, issued 2026-11-20T12:00:00Z) and signed in that run rather than read from the committed battery, exit 0 UNTRUSTED "8 of 12" with commit `unknown`; decision edited exit 1, first `FAIL digest`; re-signed after editing `summary.matched` exit 1, `FAIL replay`; the published TR-A002 exit 0, `VALID · Episode trace code 0: intact` with the page's trace lines. With `module.register` deleted by a preload: exit 64, "verify-record needs Node 20.6 or newer."
- **Test cost:** e2e adds one test per engine (the mobile Chromium project skips it): 0.47–0.62 s in Chromium, 0.62 s in WebKit, 0.89 s in Firefox; about 2 test-seconds in all. `--repeat-each=10` in both Chromium projects: 10 passed, 10 skipped. Node side: `scripts/verify-record.test.mjs` 14 tests, about 4 s (5.5 s on Node 25); `record-parity.mjs` 0.1 s; vitest gains 42 cases (41 manifest entries plus the size-sentence test).

### Not checked

- Parity of the minified production bundle (the e2e suite runs on the dev server).
- The text of the JSON parser's message ("not valid JSON (…)") and of an unexpected error's detail: both are each engine's own words, so the parity gate compares the verdict and the fixed sentence only. Both are shown to a visitor on `/verify` as they are.
- A real `git archive HEAD` copy: the tree was uncommitted, so the test copies the same files from the working tree.
- The generator's re-run check needs Node 22.18 or newer (it reads the page's TypeScript as is); on Node 20 that one test is skipped with that reason. CI's Node 20 runs reach the CLI's code through the parity spec (the e2e job) only; `npm run record:check` is in `npm run gates`, not in CI.

### Found in passing, not fixed

- `scripts/og-cards.mjs` and `scripts/surface-check.mjs` use the same `resolve(process.argv[1])` entry-point comparison; run through a symlinked path they would do nothing and exit 0 (not reproduced on their usual paths; any engine, any width).
- The break fixtures' `type` stays `machine_emitted_sandbox_trace`, the published trace's value, now beside a label that says the file is a test fixture (no engine or width; a file in the repository, not a served page). Changing it was not asked for and would change the shape a reader compares with TR-A002.
- The CLI prints the page's result label "Stated in this record and reproduced in this tab:" verbatim; in a terminal "in this tab" is not accurate (Awaiting, item 3).

### Wording for the owner

No served page's text changes. New repository text a visitor can reach from "Source on GitHub":

- `apps/origin-web/README.md`, new section "Re-check a downloaded record in a terminal", opening: "`scripts/verify-record.mjs` runs the checks `/verify` runs … It runs Origin's own verifier code, the same module the page runs, so it is a second way to run that code, not a separate implementation. It makes no network request." Then setup, the command, the real output block and the exit codes.
- The command's own words (every other line it prints is the page's, except the stated-result line below): the first line (above); "pinned thumbprint <x>"; the help text, including "A record is fresh for the window it declares (30 days for a record made on /reference-check). After that it reads VOID; pass --now to check it as of another time." and "Needs Node 20.6 or newer; tested on 22 and 25."; "verify-record needs Node 20.6 or newer."; "--now-from-record needs the record's completeness.freshness.observed_at, and this record states none; pass --now instead."; "selftest: N of N fixtures give the outcome the manifest records"; freshness lines name the clock "the --now time" or "the record's own observed_at" where the page says "this device's clock".
- The stated-result line for a reproduced result (or one outside its window), which `/verify` does not show (it draws a scorecard), for example: "Stated in this record and reproduced in this tab: 8 of 12 synthetic decisions match the oracle (Origin's answer key) · 2 over-grants (sup-04, sup-08) · 2 misses (sup-02 (looser), sup-10 (looser))". The page's "Rating" sentence is not printed.
- Help text, old -> new: "Runs the checks /verify runs, with the same code, and prints the same lines." -> "Runs the checks /verify runs, with the same code, and prints the page's lines; where the page draws a scorecard for a reproduced result, this prints the verifier's one-line result."
- README, new sentence after "… grouped as the page groups them.": "One part differs: where the page draws a scorecard for a reproduced result (the counts beside the re-run, and a rating), the command prints the verifier's one-line result."
- Usage error, old -> new: "--max-bytes takes a whole number of bytes." -> "--max-bytes takes a whole number of bytes, and can only raise the 262,144-byte limit."
- The TR-A002-shaped break fixtures (`src/verify/fixtures/break/tr-a00*.json`), old -> new: `emitted_by` "scripts/generate-tr-a002.mjs (Origin trace emitter)" -> "scripts/make-break-fixtures.mjs (break fixture, written from the published TR-A002)"; `label` "Machine-emitted by the Origin trace emitter over one SIMULATED, SANDBOXED agent workflow. …" -> "TEST FIXTURE for the /verify break battery only. Not an Origin trace and not published evidence: a test script copied the published TR-A002 and changed it."

### Awaiting the owner's yes

1. **Publishing the batteries (Q25; T2B1.4).** Proposed: set `ORIGIN_PUBLISH_BATTERIES=1` in the deploy build so `dist/batteries/support-gym-v1.json`, `iam-gym-v1.json` and `index.json` are served at `/batteries/…` with `Content-Type: application/json` and `Cache-Control: public, max-age=3600`, and link them from `/verify`'s detection guide or `/reference-check`. Waits: it publishes new public URLs and needs a deploy-workflow edit (and a headers rule); a path cannot be withdrawn once cited.
2. **The parity gate and the CLI tests in CI (T2B1.3).** Proposed: add `npm --prefix apps/origin-web run record:check` to the CI evidence job, and run the engines lane (`npm run test:e2e:engines -- --plus`) in CI. Waits: a `.github/` edit. Meanwhile: `npm run gates`, the Chromium e2e projects (which CI runs) and the local engines lane.
3. **"reproduced in this tab" in the terminal.** Proposed: give `replayReport` a place name the way freshness lines take `clockName` (the page keeps "in this tab"; the CLI says "here"), or leave it as the page's words. Waits: it changes a verifier sentence's wording.
4. **The README section and the command's own strings** listed above. Built.

## Release 8, T2B2 — the record format on one page, a JSON Schema, and copy controls that never claim a copy

Spec: the T2B2 milestone spec, kept outside the repository, items T2B2.1–T2B2.5 (later cut, branch `release-8-later-cut`, after T2B1 at `0d2139b`). Every number below was measured on this tree; where it differs from the spec's expectation, the measured value is recorded and used.

### What changed

- **T2B2.1: `docs/RECORD_FORMAT.md`.** One page, twelve sections in the spec's order: Terms (marked "names as of this release"), what a record is and is not, the formats the verifier recognises, the 1.1.0 field table, canonical JSON with a "where other languages differ" table and a Python reference, digests and their preimages with the support battery as the worked example, the signed statement, check order and verdicts, freshness, replay, versioning, and the three re-check commands. Statements carry `file:line` references. Two tables are generated between marker comments by `scripts/record-format-fields.mjs`: the field table (the keys of every `exactKeys()` call in `packages/evidence/action-run-evidence.mjs`, typed from the schema, "used today" or "reserved, always null today" from the schema's `const: null`, signed or not from `signingStatement()` in `packages/verifier-core/action-run-evidence.mjs`) and the verdict table, from the new `apps/origin-web/src/verify/verdictTerms.mjs` (the five verdicts with the term-freeze packet's Row 2 one-liners, and the exit codes). `verify-record --help` now prints the same list from that module, and the CLI's exit map is built from it. `/verify`'s own verdict guide is not changed (it waits for the owner).
- **T2B2.2: `apps/origin-web/docs/schemas/action-run-evidence-1.1.0.schema.json`.** JSON Schema 2020-12; `additionalProperties: false` on every object the validator checks with `exactKeys`; `const: null` on the 15 reserved fields; `^[0-9a-f]{64}$` on digests; integers bounded at ±9007199254740991. No dependency: `scripts/lib/schema-subset.mjs` (62 lines, with a `.d.mts`) implements `type`, `properties`, `required`, `additionalProperties: false`, `const`, `enum`, `pattern`, `minimum`, `maximum`, `items` and `oneOf`, plus the annotations `$schema`, `title` and `description`; the gate fails on any other keyword.
- **The gate: `scripts/record-format.test.mjs`** (`node --test`, 8 tests, added to `make gates-all`'s honesty step): recomputes the worked example (bytes, first 120 characters, SHA-256) from `batteryBytes('support-gym-v1')`; regenerates both tables and fails on any difference, and checks "used today" against a record the page's code made (a used field holds a value, a reserved one is `null`); checks that every file and `file:line` the page names exists and is not blank; runs `checkText()` on the page and requires "reads **UNTRUSTED** when intact and inside its freshness window … and VOID past it" and "reserved and are always `null` today"; runs the schema gate (below); fails a scratch copy of the schema with `additionalProperties` removed; prints "schema-valid is not verified"; and resolves every `blob/main/<path>` the record pages and the explainer link to a file in this tree. `scripts/honesty-lint.mjs` adds `docs/RECORD_FORMAT.md` to the README contract list (same forbid set), runs `checkText()` over it, and fails when the page's two generated tables differ from what `regenerate()` writes (CI's honesty job runs this file with no install, so that check runs on pull requests; the worked-example recompute needs the workspace and runs only in `make gates-all`). A vitest case (`src/verify/recordSchema.test.ts`) builds a support and an IAM record with the page's own builder, unsigned and signed, and validates all four.
- **T2B2.3: links.** `/reference-check` step 04 and `/verify` (below the verdict guide) each gain one text link "Record format" to `https://github.com/bohueilin/Origin/blob/main/docs/RECORD_FORMAT.md`. The explainer's posture figure keeps its SVG unchanged; its caption gains a row of five source links for the four "runs today" boxes (box 02 has two files, support and IAM), laid out as a wrapping row with an inline `style` (no head edit) so each meets the 44 × 44 tap rule below 761 px.
- **T2B2.4: `src/shared/copy.ts` and `src/shared/CopyControl.tsx`.** `copyText()` returns `'copied'` or `'failed'`; a missing Clipboard API, a missing `writeText`, a synchronous throw and a rejected write all return `'failed'`. `CopyControl` is a ghost `btn--sm` whose two labels share one grid cell (the button keeps the wider width, so nothing beside or below it moves when "Copied ✓" shows); a live region mounted empty from the first render says the success label or the fallback line; on failure it never says copied, shows the text in a read-only `<textarea>` under the line "Copy unavailable: select the text", selects it and moves focus there, on every failed press (a count of failures re-runs the focus step). The field has `order: 1`, so in the wrapping action rows of `/reference-check` and `/verify` every open field sits after all the buttons and no other button moves. `/security`'s "Copy a /verify link" uses it with its existing success label "Link copied" (it said "Link copied" after a rejected write before: `.catch(() => {})` then `setCopied(true)`). The static pages' `data-copy` handler in `enhance.ts` is unchanged.
- **The live region is `aria-live="polite"`, not `role="status"`.** With `role="status"` three existing pins broke on `/reference-check`: `smoke.spec.ts:99` and `:926` read the verdict through `getByRole('status')`, and `r8-m2-tamper-and-diff.spec.ts:850` asserts the page holds exactly one status region after a run. A polite live region is announced the same way and keeps one status region per result card; no existing test was changed.
- **T2B2.5: "Copy the signed record" (on `/verify`, "Copy the record") and "Copy the re-check command"** on `/reference-check` after a run (a second row under the `/verify`-link note, wrapped in a plain `div` so `.rc-actions + .rc-hint` still names that note) and on `/verify` when the checked input is an Action/Run Evidence record (below "What this establishes"; the label there is "Copy the record", because the checked input may be VOID, for instance edited without re-signing). The record copy is `recordText()`, the same `JSON.stringify(record, null, 2)` the download now also uses; on `/verify` it is the checked box's text (an edit clears the report). The command is `recheckCommand(commit)` in `src/shared/recheck.ts`: `git clone https://github.com/bohueilin/Origin.git origin && cd origin[ && git checkout <commit>]`, a newline, `node apps/origin-web/scripts/verify-record.mjs record.json`. `vite.config.ts` defines `__ORIGIN_RECHECK__` at build time: `cli` is whether `scripts/verify-record.mjs` exists, `commit` is `public/trust/gates-summary.json`'s commit only when its `source` is `release` (the stamp the deploy writes before the build); a local build has no release commit, so the checkout step is left out. The re-check control and its sentence render only when `cli` is true. No second filled button on the result card.

### Measured (Node 22.22.0; Python 3.13.5; Chromium from the suite's Playwright; WebKit `webkit-2359` and Firefox `firefox-1543` from the local cache)

- **Worked example:** support battery 1,895 bytes, ASCII-only, SHA-256 `b2b3c5a571e7925a7c9fa229e21a8caabfe4f524ac3a2ba0badc870faa6c9435` from `verify-record --battery support-gym-v1 --out`, from `shasum -a 256` and from the page's Python reference (all three ran verbatim). The same Python lines recompute `record-moderate-fresh.json`'s `evidence_digest` `f3d94c152f7d793eac93fe79fab4def2efd3fe76fabc17b6e090f9a72aede19c`. IAM battery: 2,765 bytes, `310bfed3e4725b19fafc7db8cb710fae3771ad248775924703aac85af6fe2bb4`.
- **Where Python 3.13 differs** (`json.dumps(sort_keys=True, separators=(",", ":"), ensure_ascii=False)` on the 11 `canon/` cases): `neg-zero` `[0,-0.0]` against `[0,0]`; `one-point-zero` `1.0` against `1`; `key-order-utf16` sorts `x￿` first (code points) against `x😀` first (UTF-16); `max-safe-plus-two` keeps `9007199254740993` against `9007199254740992`; `lone-surrogate` cannot be encoded as UTF-8. The other six agree byte for byte.
- **Field table:** 79 rows from 17 `exactKeys()` lists; 15 reserved fields, every one `null` in the committed fresh record; every "used today" field non-null there.
- **Schema against the break battery:** all 8 `record-*.json` files (1.1.0, well formed) pass; the 30 other JSON fixtures, which the validator rejects for shape, fail; `empty.json` and `not-json.json` are not JSON and are left to the parser. Six shape breaks made in the test from the fresh record (an extra top-level field, an extra field in `completeness.freshness`, `subject.run_id` deleted, a digest in capitals, `identity.tenant_id` set, `evaluation.summary.total` = the `canon/` value `9007199254740993`) fail both the validator's shape check and the schema. "schema-valid is not verified" lists 6: the fresh record one day past its window (freshness), one decision edited (digest), `summary.matched` edited and re-signed (replay), environment digest swapped and re-signed (replay), dated 6 minutes ahead (freshness), malformed key (signature).
- **Copy controls:** 45.6 px tall, 300 px wide at 375 px (`btn--sm` under the phone rule); the button's page position and size are identical before and while "Copied ✓" shows (Chromium, both projects). The copied record equals the downloaded file byte for byte. The copied command, with only `record.json` replaced by the saved download, runs verbatim in a new temporary folder in both forms: the copied one (a local build has no release commit, so no checkout step) and `recheckCommand(<HEAD, 7 characters>)`, the form a release build copies. Git's own `url.<this checkout>.insteadOf` setting, passed in the environment, sends the `https://github.com/bohueilin/Origin.git` clone to this checkout, so no request leaves the machine; `PATH` holds Node's directory, `/usr/bin` and `/bin`. Both forms clone, change directory, (check out `0d2139b`,) exit 0, print `UNTRUSTED · …`, and leave no `node_modules` (desktop Chromium project; about 2 s per clone). The release commit itself is not run, since it does not exist yet (Awaiting, item 8). With writes rejected: on `/reference-check` and `/verify`, both controls show the fallback, the field is read-only, focused and fully selected, no copy control's page position changes (to 0.01 px) when a field opens, a second press moves focus back to the field and selects all of it again, and no visible text says "Copied" or "Link copied". After Enter on "Copy the signed record", the button itself holds focus. With no Clipboard API on `/security`: 0 page errors; Enter moves focus to the fallback field, never to `body`; the field holds the `/verify#a=…` link.
- **Test cost:** 4 new e2e tests per Chromium project; one run 10.6 s (desktop) + 6.1 s (mobile) ≈ 17 test-seconds of the 90 allowed; longest single test 6.7 s (the two clones). `--repeat-each=10` in both projects: 80 passed. WebKit: the new spec and `a11y.spec.ts`, 29 passed; Firefox: the new spec, 4 passed. Fallback fonts (new spec only): Verdana and DejaVu Sans, 8 passed each. Unit: vitest 1,189 → 1,199 (copy and command forms 8, fresh-record schema 2); `node --test scripts/record-format.test.mjs` 8 tests, about 0.1 s.
- **The 56 e2e specs that load `/verify`, `/reference-check`, `/security` or the explainer, in both Chromium projects:** 1,257 passed, 0 failed, 303 skipped (after the repairs above; the first run failed 15, each traced to this milestone's markup and repaired without changing a test).

### Measured differently from the spec

- **"`--pin` in the CLI is the only way to VALID" does not reproduce.** `verify-record <record> --pin <the record's own thumbprint>` exits 0 and reads UNTRUSTED: `--pin` is passed as the page passes its thumbprint field (`expectedThumbprint`, singular), which applies to the signed-wrapper format only; a record needs `expectedThumbprints` keyed by `key_id` and `key_epoch`, which neither the page nor the CLI supplies. The page says what the code does: a record made on the site never reads VALID today, on the page or in a terminal (Awaiting, item 3).
- The field table's line references in the spec (`completeness` at line 162, `freshness` at line 182, the 5-minute skew at line 193) hold on this tree.

### Found in passing, not fixed (outside T2B2's items)

- `/security`'s "Download the credential" saves `origin-attestation-<config digest>.json`, but the file is a Crucible credential, which `/verify` reads as a credential, not an Origin Attestation (any engine, any width; the format page says so in its formats table).
- On phones the explainer's source links each take a 44 px row, so the caption's link row is tall at 360–430 px (a consequence of the tap rule, Chromium, 375 px).

### Wording for the owner

All built with the most cautious wording; every string is new unless an old one is given.

- `/reference-check`, step 04, new: buttons "Copy the signed record" and "Copy the re-check command" (success label "Copied ✓"; spoken through the live region); the sentence "The re-check command runs Origin's own verifier code, the code /verify runs, from a clone of Origin's repository in a terminal; record.json stands for the file you downloaded. It needs git and Node 20.6 or newer, and nothing to install." and the line "Record format: the fields, digests and check order of this record, on GitHub." (link label "Record format").
- `/verify`, new: "Copy the record" (an earlier build of this milestone said "Copy the signed record" here: "Copy the signed record" -> "Copy the record", since the checked input may be VOID) and "Copy the re-check command"; the same sentence ending "record.json stands for this record saved to a file."; below the verdict guide, "Record format: the fields, digests and check order of a reference-check record, on GitHub."
- All three pages, the failure line "Copy unavailable: select the text" (shown and spoken).
- `/security`, "Copy a /verify link" / "Link copied" unchanged; the success label now lasts 2 s (was 1.8 s), never shows after a failed write, and the button is disabled when the link would be too long (before, it stayed enabled and did nothing).
- `/reference-check-vs-runtime`, posture figure caption, appended: "Source files for the boxes that run today:" and the link labels "01 Selected policy", "02 Oracle, support", "02 Oracle, IAM", "03 Session-signed evidence", "04 Offline re-verification".
- `verify-record --help`, old -> new: "Exit codes: 0 VALID or UNTRUSTED · 1 VOID · 2 NOT VERIFIABLE · 3 UNRECOGNIZED · 4 UNTRUSTED with --strict · 64 usage error, or Node older than 20.6." -> "Exit codes and verdicts (src/verify/verdictTerms.mjs):" then one line per verdict with its meaning, then "4 UNTRUSTED, with --strict" and "64 a usage error, or Node older than 20.6".
- `docs/RECORD_FORMAT.md`, section 2, old -> new: "so a record made on the site reads **UNTRUSTED** when intact: anyone can make a record like this." -> "so a record made on the site reads **UNTRUSTED** when intact and inside its freshness window (30 days on `/reference-check`, section 9), and VOID past it: anyone can make a record like this." (the old sentence was false past the window).
- `docs/RECORD_FORMAT.md`, section 12, old -> new: "The command runs Origin's own verifier code from a clone at a stated commit, so it is not separate from Origin's code." -> "The command runs Origin's own verifier code from a clone of this repository (the copy control on the site adds a `git checkout` of the release commit when the build has one), so it is not separate from Origin's code." (the page states no commit).
- New repository text: `docs/RECORD_FORMAT.md` in full, and the schema's `title` "Action/Run Evidence 1.1.0 record" and `description`.

### Awaiting the owner's yes

1. **Format names and verdict meanings (M15.3 Rows 1–2; T2B2.1).** Built with the packet's recommendations: "Action/Run Evidence" for the record's format, "Origin Attestation" for the signed wrapper this release, "record" for the reference-check output, and the Row 2 one-liners, all in the format page's Terms table and in `verdictTerms.mjs`, so a signature is a one-table change. Waits: the names and definitions are the owner's to sign.
2. **The labels, sentences and link label above (T2B2.3, T2B2.5).** Built and recorded. Waits: new visitor wording.
3. **A way for a record to read VALID.** Proposed: `--pin` in the CLI (and, if wanted, the page's pin field) pass `expectedThumbprints: { [key_id]: { [key_epoch]: pin } }` for a record, so a reviewer who holds a thumbprint out of band can get VALID; until then the format page says no path reaches VALID. Waits: it changes what a verdict means on the page and in a terminal, and the spec assumed it already existed.
4. **`/verify`'s verdict guide generated from `verdictTerms.mjs` (A18).** Proposed: render the guide's one-liners from the module. Waits: it changes the page's verdict wording.
5. **Links inside the explainer's SVG boxes.** Proposed: make each "runs today" box itself a link. Not built: links inside a `role="img"` SVG are hidden from assistive technology; built instead as a caption row. Waits: a design choice on a settled figure.
6. **Footer or header "Docs"/"Source" links.** Not built; T2B3 decides placement.
7. **The worked-example recompute on pull requests.** `node --test scripts/record-format.test.mjs` runs in `make gates-all` (and so at deploy), not in CI's honesty job, which has no install; that job now checks the generated tables through `honesty-lint.mjs`. Proposed: add `scripts/record-format.test.mjs` to a CI job that installs the workspace (a `.github/workflows/ci.yml` line). Waits: `.github/` is outside this milestone.
8. **Run the copied command at the release commit.** The copied block ran verbatim in both forms against this checkout (Measured), with the checkout step at this tree's HEAD. Proposed: before Release 8 ships, run the block a release build copies, verbatim, once against the public repository at the stamped commit, and record the exit code. Waits: it needs the release commit and the network.
9. **"Copy the record" on `/verify`.** Built as the cautious label for every input, VOID ones included. Alternative: "Copy the signed record" when the verdict is not VOID. Waits: visitor wording.
