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

**What changed from the file.** File 11's styling is kept, but it draws a different floor from the one "Use the sample floor" loads. File 11 puts the dock at (1,1), the pick at (5,3), the drop at (9,7) and the walls on row 8. `src/foundry/sampleFloor.ts` has the dock at (5,9), the pick at (2,5) and the drop at (7,5), with walls at (1,2) and (8,7), hazards at (4,5) and (5,5), and a human-only cell at (6,2) (0-based). Shipping file 11 as drawn would have put, beside a paragraph quoting the oracle's result, a floor the oracle never scored. The schematic is therefore drawn by `SampleFloorSchematic.tsx` from `sampleFloorMap()` and the oracle's own result (`sampleFloorOracle()`, which calls `evaluateDrawnSite`, the evaluation every drawn floor gets, and keeps no replay of its own): the label finish, and 14 moves through 15 cells, dock → pick → drop, around the hazards. The label and the move count the drawing prints (its title, "Move 14 of 14 · finish" and "Oracle: finish · 14 moves") are read from that result at runtime. The no-JavaScript copy in `foundry.html` is literal, and a test holds it equal to the app's.

The file's two defects are fixed:
- **Paint order.** The grid (`#dfe4d8`) and the cells come first: dock outlined, pick solid green, drop dashed, walls solid ink, hazards red, the human-only cell amber. The route, its 15 vertex dots and the arrowhead into the drop are drawn on top. The dot on the solid pick cell is a white core in a `#2b523b` ring, so all 15 can be counted.
- **Stepper.** "Play 14-move route" and "Step" (44 px tall) open at "Move 0 of 14". Each move takes 360 ms, and the ring moves with a 300 ms ease (none with reduced motion). The last move reads "Move 14 of 14 · finish". Nothing moves on load or scroll. The status line is a live region; it is silent while the route plays and announces a Step and the finishing move, so a screen reader hears one line, not fourteen.

**Placement.** The SVG has a `<title>` and a `<desc>`, uses system fonts and adds no new colours. It sits beside the sample-floor paragraph from 861 px and below it on narrower screens. The no-JavaScript page carries the same drawing without the stepper. `r8-release.spec.ts` checks the paint order, the 15 dots against the oracle, the pick dot, the stepper, the printed label against the oracle's, and that the static drawing, its title, description, cell labels and caption equal the app's. `sampleFloorRoute.test.ts` checks the label and the route against the oracle and the floor's walls, hazards and human-only cell. It also draws the schematic with no route, as for a floor the oracle does not finish: the cells are drawn without a route line. The stepper then disables Play and Step and shows the label alone. The fixed sample floor cannot reach that state today, so the browser tests do not cover it; a later workbench that lets a visitor block cells can.

The brief listed file 11's cells (dock (1,1), pick (5,3), drop (9,7), walls on row 8). The later workbench plans that quote cells from that floor, such as a "(5,5)..(7,5)" obstacle line, will need the real sample floor's cells instead.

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

The "Full provenance and limits" disclosure on `/`, `/reference-check`, `/over-grant` and `/verify` now ends with: "Each recording is pinned to the commit it was recorded at (965215b); later page-layout releases do not alter the graded artifact or verdict." Every served disclosure, caption track and manifest already named `965215b`. The only `49b5cd0` left is in this record's dated Release 6 entry, which stays as written.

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
- The eleven specs above, both projects, with every element but one set in Verdana: **262 passed, 150 skipped, 0 failed**. The same with DejaVu Sans: **262 passed, 150 skipped, 0 failed**.
- **Method.** A second dev server on its own port, started from a wrapper around `vite.config.ts`, adds one rule to every page it serves: `*:not(.ev__badge) { font-family: Verdana, sans-serif !important; }`, or the same rule naming `"DejaVu Sans"`. No repo file is edited, and `/foundry` and `/proving-ground` get the rule, which the `home.css` rule above did not reach.
- **The one element left out.** `pass2-p2-proof.spec.ts` checks that the event 11 badge is declared in the mono stack. A rule that renames every element's font fails that check by construction: with nothing left out, each font gave 260 passed and 2 failed, the same test once per project. The check reads the declared family, which is the same on every platform, so those two are not layout results.
- **How DejaVu Sans is supplied.** This Mac has no DejaVu Sans, so the check brings the font. Declared with `@font-face`, it arrives after the first paint and the page reflows once. That failed six load-time layout-shift tests (`r6-p2-hero` at three sizes, `pass2-p2-home` at two, `pass2-p2-proof`); on `/` at 1280 px the one shift was 0.067, recorded while `document.fonts.status` still read `loading`. It is the check's own font swapping in. The site declares no web font, so it has no such swap, and an installed font, which is what a Linux runner falls back to, is there at first layout. So the check registers the four faces from their bytes in a blocking script at the top of `<head>`, and keeps the `@font-face` rule inside `<noscript>` for the tests that turn JavaScript off. Supplied that way the same loads measured 0, and the pages ended at the same size either way (at 1280 px, `/` is 8835 px tall and its H1 is 615.3 × 213.6 px).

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

The "in use" column was measured again after the repair pass below, with each of the 24 requests opened in turn. At 375 px an open support request makes the page 13091 (`sup-05`) to 13190 px (`sup-04`) tall, and an open IAM request 13048 (`iam-01`) to 13109 px (`iam-09`), from 12359 at rest on that battery. Before the repair the 375 px figures were 11468 at rest (+1558) and 12216 at most on `/reference-check`, and 8795 for the edited view on `/verify`. The second repair pass measured the column again: the one-open figures are unchanged; requests now stay open until closed, so with all twelve open the page is 20660 px (support) or 20921 px (IAM) tall at 375 px and 10632 px at 1280 px; and the edited view on `/verify` at 375 px is 8744 px, 25 px more than the 8719 measured after the first repair, which is the note under the excerpt.

**Stillness.** No running animation, animation name, transition or SMIL element in either panel, at rest and in every state, in the desktop project and in the mobile project (which runs with reduced motion, where the workspace otherwise gives buttons a 120 ms colour transition). Text in both panels is 12 px or larger where the spec measures it: on `/verify` at all seven widths, at rest, after each of the four buttons and with the JSON open (the edited view's diff excerpt and line numbers included); on `/reference-check` at 375 and 1280 px, closed and with a request open. The two panels' eyebrow labels are 12 px for that reason; the same labels on the older cards beside them are 11 px.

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
