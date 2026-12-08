#!/usr/bin/env node
// honesty-lint — a machine tripwire for the "Honest by design" doctrine.
//
// Origin's credibility rests on scoped claims ("reproducible under this
// verifier," never "safe"/"correct"; synthetic labeled synthetic; the
// deterministic oracle is the only judge). That discipline was convention-only:
// nothing stopped new marketing copy from overclaiming. This gate enforces it
// two ways on the SERVED public pages:
//
//   1. BANNED — fail on near-always-overclaim phrasing (unhackable, 100% safe,
//      guarantees security, provably safe, zero-risk, …). These almost never
//      have an honest reading in security marketing.
//   2. REQUIRED — fail if a load-bearing DISCLAIMER is silently deleted (the
//      "reproducible under this verifier" scoping on /verify; the "not
//      production / not compliance certification" honesty line on the home).
//
// Confident framing is fine; unscoped absolutes are not. Run: node scripts/honesty-lint.mjs
// (also invoked by `make gates-all`). Exit non-zero on any violation.

import { readFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { visibleText, jsonLdText } from './lib/visible-text.mjs'
import { BANNED, checkText } from './lib/banned.mjs'
import { checkMediaCopy } from './lib/media-copy.mjs'
import { cliMentionFailures } from './lib/cli-mention.mjs'
import { CARDS } from '../apps/origin-web/scripts/og-cards.mjs'
import { regenerate, regenerateDocs } from './record-format-fields.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const WEB = join(ROOT, 'apps', 'origin-web')

// Served HTML entries — DERIVED from disk, not hand-listed. The old hardcoded
// 18-name list silently missed reference-check-vs-runtime.html (19 pages
// shipped), and a gate whose population is a stale list reports clean on pages
// it never read. Every root-level .html in the app is scanned; scanning a page
// vite happens not to build is harmless, missing a served one is not.
import { readdirSync } from 'node:fs'
const SERVED = readdirSync(join(ROOT, 'apps', 'origin-web')).filter((f) => f.endsWith('.html')).sort()

// Prose surfaces OUTSIDE the HTML entry set that still speak for Origin in
// public — found ungated by the 2026-08-01 external audit:
//   * public/llms.txt is advertised in robots.txt as THE summary for AI agents
//     — the copy most likely to be ingested verbatim by LLM-assisted diligence.
//   * public/rsi/rsi_dashboard.html is 50KB of claim-laden prose linked from
//     /foundry, and it was carrying four affirmative "is safe" claims when
//     first scanned.
const EXTRA_PROSE = ['public/llms.txt', 'public/rsi/rsi_dashboard.html']

// 2. REQUIRED — a disclaimer that must survive on a given page. [file, regex, why].
const REQUIRED = [
  ['verify.html', /reproducible under this verifier/i,
    'the /verify scoping ("reproducible under this verifier," not "safe")'],
  ['index.html', /not (production|compliance)/i,
    'the home honesty line ("not production SaaS, and not compliance certification")'],
  ['proof.html', /honest ladder/i, 'the /proof "honest ladder" framing'],
]

// visibleText() (comments, scripts, styles and tags stripped) and jsonLdText() live in
// scripts/lib/visible-text.mjs, unit-tested by scripts/visible-text.test.mjs.

// og/twitter/description meta content + <title> — the text that spreads on a social share,
// invisible to visibleText() (it strips tags). This is where overclaims used to hide.
const metaAndTitleText = (html) => {
  const chunks = []
  for (const m of html.matchAll(/<meta[^>]*\b(?:name|property)=["'](?:description|og:title|og:description|twitter:title|twitter:description)["'][^>]*\bcontent=["']([^"']*)["']/gi)) chunks.push(m[1])
  for (const m of html.matchAll(/<meta[^>]*\bcontent=["']([^"']*)["'][^>]*\b(?:name|property)=["'](?:description|og:title|og:description|twitter:title|twitter:description)["']/gi)) chunks.push(m[1])
  for (const m of html.matchAll(/<title>([\s\S]*?)<\/title>/gi)) chunks.push(m[1])
  return chunks.join('  ·  ')
}

// React marketing copy the served pages render at runtime (invisible to a static HTML scan).
//
// DERIVED, not hand-listed — for exactly the reason SERVED is derived above. The previous
// hardcoded list never opened the trees that render /passport, /simulation, /operations or
// /capture, whose HTML entries are near-empty shells (passport.html ships
// `<main id="main"><div id="passport-root"></div></main>`) with every claim-bearing string
// in .tsx. A gate whose population is a stale list reports clean on pages it never read;
// that is how "Live demo · secrets never exposed" and a fabricated "~1,284 tok/s" shipped.
//
// Walk each served entry's <script type="module" src=…> and follow relative imports
// transitively, so a new claim-bearing module is covered the moment it is reachable.
const MODULE_SRC = /<script[^>]*\btype=["']module["'][^>]*\bsrc=["']([^"']+)["']/gi
const IMPORT_FROM = /(?:^|\n)\s*(?:import|export)[\s\S]*?from\s*['"]([^'"]+)['"]/g
// Side-effect imports (`import './x'`) carry no `from`; follow them too, except stylesheets.
const SIDE_EFFECT_IMPORT = /(?:^|\n)\s*import\s*['"]([^'"]+)['"]/g
// Lazy imports (`import('./x')`): a page's copy can sit in a chunk it loads later.
const DYNAMIC_IMPORT = /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g
const CODE_EXT = ['', '.ts', '.tsx', '/index.ts', '/index.tsx']

const resolveModule = (spec, fromFile) => {
  if (!spec.startsWith('.') && !spec.startsWith('/')) return null // bare package specifier
  const base = spec.startsWith('/')
    ? join(WEB, spec.replace(/^\//, ''))
    : join(dirname(fromFile), spec)
  for (const ext of CODE_EXT) {
    const cand = base + ext
    if (existsSync(cand) && !cand.endsWith('/')) {
      try { if (readFileSync(cand, 'utf8') !== undefined) return cand } catch { /* dir */ }
    }
  }
  return null
}

const collectReactCopy = () => {
  const seen = new Set()
  // Build-rendered SVG/card copy must enter the same transitive scan as runtime copy.
  const queue = [join(WEB, 'scripts/evidence-diagrams.ts')]
  for (const page of SERVED) {
    const path = join(WEB, page)
    if (!existsSync(path)) continue
    for (const m of readFileSync(path, 'utf8').matchAll(MODULE_SRC)) {
      const entry = resolveModule(m[1], path)
      if (entry) queue.push(entry)
    }
  }
  while (queue.length) {
    const file = queue.pop()
    if (seen.has(file)) continue
    seen.add(file)
    let src
    try { src = readFileSync(file, 'utf8') } catch { continue }
    for (const m of [...src.matchAll(IMPORT_FROM), ...src.matchAll(SIDE_EFFECT_IMPORT), ...src.matchAll(DYNAMIC_IMPORT)]) {
      if (m[1].endsWith('.css')) continue
      const next = resolveModule(m[1], file)
      if (next && !seen.has(next)) queue.push(next)
    }
  }
  // Repo-relative, sorted, and test files excluded (their strings are assertions, not copy).
  return [...seen]
    .filter((f) => !/\.(test|spec)\.[jt]sx?$/.test(f))
    .map((f) => f.slice(WEB.length + 1))
    .sort()
}

const REACT_COPY_GLOBS = collectReactCopy()
if (REACT_COPY_GLOBS.length === 0) {
  console.log('  ✗ honesty-lint: resolved ZERO React copy modules — the walk is broken, not the code')
  process.exit(1)
}

let violations = 0
const note = (msg) => {
  console.log(`  ✗ ${msg}`)
  violations += 1
}

for (const file of SERVED) {
  const path = join(WEB, file)
  if (!existsSync(path)) continue
  const raw = readFileSync(path, 'utf8')
  const text = visibleText(raw)
  const meta = metaAndTitleText(raw)
  const ld = jsonLdText(raw)
  for (const [surface, copy] of [[file, text], [`${file} <meta/title>`, meta], [`${file} <JSON-LD>`, ld]]) {
    for (const { label, match } of checkText(copy)) note(`${surface}: BANNED overclaim — ${label} (matched "${match}")`)
  }
}

// Extra public prose surfaces (llms.txt is plain text; the RSI dashboard is HTML).
for (const rel of EXTRA_PROSE) {
  const path = join(WEB, rel)
  if (!existsSync(path)) { note(`${rel}: MISSING — listed as a public prose surface but not on disk`); continue }
  const raw = readFileSync(path, 'utf8')
  const text = rel.endsWith('.html') ? visibleText(raw) : raw
  for (const { label, match } of checkText(text)) note(`${rel}: BANNED overclaim — ${label} (matched "${match}")`)
}

// Release 8, M17.5: every text file the build serves from public/ (.json, .md, .txt). Unlinked
// data files used to carry claims no page made, and nothing read them.
const textFiles = readdirSync(join(WEB, 'public'), { recursive: true })
  .map(String).filter((f) => /\.(json|md|txt)$/i.test(f)).sort()
for (const rel of textFiles) {
  for (const { label, match } of checkText(readFileSync(join(WEB, 'public', rel), 'utf8'))) note(`public/${rel} (served text file): BANNED overclaim — ${label} (matched "${match}")`)
}

// React-rendered marketing copy (a curated set of demo-surface components).
// Comments are not shipped copy. Widening the population from a hand-list to a derived
// walk brought engineering prose into scope ("halt safely", "the anon key is safe to
// expose", "the bulletproof path"), and a gate that cries wolf on comments gets muted —
// which is how a stale population survives in the first place. Strip comments, keep
// strings and JSX text, so what is linted is what a visitor can actually read.
const codeCopy = (src) =>
  src
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .split('\n')
    .map((line) => {
      // Drop // comments, but not the // inside a string or a URL (https://…).
      let q = null
      for (let i = 0; i < line.length; i += 1) {
        const c = line[i]
        if (q) { if (c === '\\') i += 1; else if (c === q) q = null; continue }
        if (c === '"' || c === "'" || c === '`') { q = c; continue }
        if (c === '/' && line[i + 1] === '/') return line.slice(0, i)
      }
      return line
    })
    .join('\n')

// String-level exemptions, not file-level: a file-wide skip would blind the gate to every
// FUTURE overclaim in that file, which is the failure mode this whole change exists to fix.
// Each entry names the exact string and why it is not an Origin claim.
const EXEMPT = [
  // A scenario brief about a tote in the simulated warehouse — in-world object state, not
  // an assertion about Origin. It is also content-addressed into
  // docs/examples/warehouse.env-bundle.lock.json (env/env-manifest.test.ts pins the
  // policies digest), so rewording it would re-seal a signed evidence bundle to satisfy a
  // regex, with no semantic change to the policy.
  ['src/warehouse.ts', 'The item is safe, but the requested drop square is locked down for humans only.'],
]

for (const rel of REACT_COPY_GLOBS) {
  const path = join(WEB, rel)
  if (!existsSync(path)) continue
  let src = codeCopy(readFileSync(path, 'utf8'))
  for (const [file, phrase] of EXEMPT) if (file === rel) src = src.split(phrase).join(' ')
  for (const { label, match } of checkText(src)) note(`${rel} (React copy): BANNED overclaim — ${label} (matched "${match}")`)
}

// Release 8, M11.5: what /verify prints comes from its detect module and the verifier-core package
// (a bare import the walk above does not follow). Their strings meet the banned list, and they may
// not call anything certified, say "proves" or name the format Sigil (its public name is Origin
// Attestation; identifiers such as verifySigil do not match). Comments are stripped, as for React copy.
// The evidence package's Action/Run checks also print their failures in the report.
const VERIFIER_OUTPUT = [
  'apps/origin-web/src/verify/detect.mjs',
  'packages/evidence/action-run-evidence.mjs',
  ...readdirSync(join(ROOT, 'packages/verifier-core')).filter((f) => f.endsWith('.mjs')).sort().map((f) => `packages/verifier-core/${f}`),
]
for (const rel of VERIFIER_OUTPUT) {
  const src = codeCopy(readFileSync(join(ROOT, rel), 'utf8'))
  for (const { label, match } of checkText(src)) note(`${rel} (verifier output): BANNED overclaim — ${label} (matched "${match}")`)
  for (const [re, why] of [[/certified/i, 'a configuration or result called certified'], [/\bproves\b/i, '"proves" outside the settled maxim'], [/\bSigil\b/, 'the format named Sigil']]) {
    const match = src.match(re)
    if (match) note(`${rel} (verifier output): ${why} (matched "${match[0]}")`)
  }
}

// Release 8, T2B1.5: terminal re-check wording only once the command exists, and never without
// the sentence that it runs Origin's own verifier code (scripts/lib/cli-mention.mjs).
const cliSurfaces = [
  ...SERVED.filter((file) => existsSync(join(WEB, file))).map((file) => {
    const raw = readFileSync(join(WEB, file), 'utf8')
    return { name: file, text: `${visibleText(raw)} ${metaAndTitleText(raw)}` }
  }),
  ...REACT_COPY_GLOBS.filter((rel) => existsSync(join(WEB, rel))).map((rel) => ({ name: `${rel} (React copy)`, text: codeCopy(readFileSync(join(WEB, rel), 'utf8')) })),
]
for (const failure of cliMentionFailures(cliSurfaces, existsSync(join(WEB, 'scripts/verify-record.mjs')))) note(failure)

// Text that will be rasterized is linted from its reproducible source.
const captionsDir = join(WEB, 'scripts/captions')
const captions = existsSync(captionsDir) ? readdirSync(captionsDir).filter(file => file.endsWith('.json')).sort().map(file => ({
  file: `scripts/captions/${file}`, data: JSON.parse(readFileSync(join(captionsDir, file), 'utf8')),
})) : []
for (const { surface, label, match } of checkMediaCopy({ cards: CARDS, cover: readFileSync(join(WEB, 'scripts/og-cover.html'), 'utf8'), captions })) {
  note(`${surface} (media copy): BANNED overclaim — ${label} (matched "${match}")`)
}

// An exemption that no longer matches is a silent hole — fail loudly so the list stays true.
for (const [file, phrase] of EXEMPT) {
  const path = join(WEB, file)
  if (!existsSync(path) || !readFileSync(path, 'utf8').includes(phrase)) {
    note(`${file}: STALE honesty-lint exemption — "${phrase.slice(0, 48)}…" no longer present; remove it`)
  }
}

for (const [file, re, why] of REQUIRED) {
  const path = join(WEB, file)
  if (!existsSync(path)) { note(`${file}: MISSING page — cannot confirm ${why}`); continue }
  // Visible text, not the raw file: a disclaimer kept alive only in a comment,
  // attribute or script is not on the page.
  if (!re.test(visibleText(readFileSync(path, 'utf8')))) {
    note(`${file}: REQUIRED disclaimer removed — ${why}`)
  }
}

// Launch-boundary contracts. These are deliberately file-specific instead of
// another bag of global banned words: phrases such as "Git integration" and
// "Origin-issued" are honest inside a negated explanation, but become release
// blockers when they advertise authority the public build does not have.
//
// Keep this population explicit. Unlike served entrypoints, these files have
// different roles (operator runbook, proposed API design, product disclosure),
// so adding a file is a conscious claim-boundary decision rather than a glob.
const launchSourceText = (rel) => {
  const raw = readFileSync(join(ROOT, rel), 'utf8')
  if (rel.endsWith('.html')) return `${visibleText(raw)}\n${metaAndTitleText(raw)}`
  if (/\.[jt]sx?$/.test(rel)) return codeCopy(raw)
  return raw
}

const LAUNCH_CONTRACTS = [
  {
    file: 'docs/CUTOVER.md',
    forbid: [
      [/\b11\s+Pages Functions\b/i, 'the retired eleven-function discovery claim'],
      [/\bPages\s+auto-detects?\b[\s\S]{0,100}\bFunctions?\b/i, 'automatic Pages Function discovery'],
      [/\bdeploys?\s+happen\s+via\s+the\s+Git integration\b/i, 'Git-triggered deployment'],
      [/\btrigger\s+a\s+deploy\s+from\s+main\b/i, 'automatic/Git cutover instructions'],
    ],
    require: [
      [/workflow_dispatch/i, 'the manual workflow entrypoint'],
      [/allowlist/i, 'the exact Pages Function allowlist boundary'],
      [/No\s+source change deploys automatically/i, 'the no-auto-deploy authority statement'],
    ],
  },
  {
    file: 'docs/DEPLOY.md',
    forbid: [
      [/\bPages\s+auto-detects?\b[\s\S]{0,100}\bFunctions?\b/i, 'automatic Pages Function discovery'],
      [/\bdeploys?\s+happen\s+via\s+the\s+Git integration\b/i, 'Git-triggered deployment'],
      [/\bConnected repo:\s*`?bohueilin\/Origin/i, 'a dashboard Git-source deployment path'],
    ],
    require: [
      [/workflow_dispatch/i, 'the manual workflow entrypoint'],
      [/allowlist/i, 'the Pages Function allowlist boundary'],
      [/refs\/heads\/main/i, 'the production-ref gate'],
    ],
  },
  {
    file: 'docs/api/origin-certify.openapi.yaml',
    forbid: [
      [/^servers:/m, 'a live server for the proposed API'],
      [/^\s{2}\/v1\/(?:certify|verify):/m, 'an advertised hosted operation'],
      [/certifyApi\.ts/i, 'the nonexistent implementation reference'],
    ],
    require: [
      [/^x-origin-status:\s*proposed-not-deployed\s*$/m, 'the proposed-not-deployed status'],
      [/^paths:\s*\{\}\s*$/m, 'an empty hosted path surface'],
    ],
  },
  {
    file: 'apps/origin-web/src/foundry/ui/FoundryApp.tsx',
    forbid: [
      [/VITE_FOUNDRY_UPLOADS_ENABLED\s*(?:\?\?|\|\|)\s*['"]true['"]/i, 'upload enabled by fallback default'],
      [/VITE_FOUNDRY_UPLOADS_ENABLED[\s\S]{0,40}!==\s*['"]false['"]/i, 'upload enabled unless explicitly disabled'],
    ],
    require: [
      [/VITE_FOUNDRY_UPLOADS_ENABLED\s*===\s*['"]true['"]/i, 'an explicit default-false upload UX opt-in'],
      [/leave (?:this|your) browser[\s\S]{0,100}Cerebras/i, 'the external-processing disclosure'],
      [/does not intentionally persist/i, 'the Origin handler non-persistence boundary'],
      [/personal[\s\S]{0,80}confidential[\s\S]{0,80}regulated[\s\S]{0,80}customer data/i, 'the sensitive-data prohibition'],
      [/local\/backend demo only/i, 'the disabled public-operation label'],
      [/legal\/privacy-policy\.html/i, 'the privacy-policy link'],
    ],
  },
  {
    file: 'apps/origin-web/foundry.html',
    require: [
      [/deterministic simulated evaluation/i, 'the simulated-evaluation boundary'],
      [/not robot training, deployment, or execution/i, 'the no-physical-execution boundary'],
    ],
  },
  {
    file: 'apps/origin-web/README.md',
    require: [
      [/browser-local sample/i, 'the public local-sample boundary'],
      [/(?:Cerebras[\s\S]{0,200}affirmative\s+(?:user\s+)?consent|affirmative\s+(?:user\s+)?consent[\s\S]{0,200}Cerebras)/i, 'the provider-and-consent disclosure'],
      [/does not intentionally persist/i, 'the Origin handler non-persistence boundary'],
      [/provider\s+terms and retention apply/i, 'the provider-retention boundary'],
      [/personal[\s\S]{0,80}confidential[\s\S]{0,80}regulated[\s\S]{0,80}customer\s+data/i, 'the sensitive-data prohibition'],
      [/not robot\s+training, deployment, or\s+execution/i, 'the simulated-evaluation boundary'],
    ],
  },
  {
    file: 'apps/origin-web/public/legal/privacy-policy.html',
    require: [
      [/Foundry image processing/i, 'the Foundry processing section'],
      [/Cerebras[\s\S]{0,160}affirmative consent/i, 'the provider-and-consent disclosure'],
      [/does not intentionally persist/i, 'the Origin handler non-persistence boundary'],
      [/provider terms and retention apply/i, 'the provider-retention boundary'],
      [/personal[\s\S]{0,80}confidential[\s\S]{0,80}regulated[\s\S]{0,80}customer data/i, 'the sensitive-data prohibition'],
    ],
  },
  {
    // The home page's boundaries: what the demo does not do, how its evidence verifies,
    // its maturity, and what the recorded VALID does not establish.
    file: 'apps/origin-web/index.html',
    require: [
      [/does not contact or execute/i, 'the no-contact / no-execution boundary'],
      [/untrusted by default/i, 'the untrusted-by-default browser-evidence boundary'],
      [/not (production|compliance)/i, 'the maturity line (not production SaaS or compliance certification)'],
      [/not signer identity/i, 'the recording caption scope (VALID is not signer identity)'],
    ],
  },
  {
    // The homepage stepper's live caption (aria-live) is set from this module, so a static
    // scan of index.html never sees it. Panel 4 and "What Origin is not" say the browser
    // signs the demo evidence and that it is not Origin-issued; the caption must agree.
    file: 'apps/origin-web/src/home/enhance.ts',
    forbid: [
      [/\bOrigin\s+issues\b/i, 'Origin issuance in the stepper caption (browser demo evidence is session-signed)'],
    ],
  },
  {
    file: 'apps/origin-web/reference-check.html',
    forbid: [
      [/browser(?:-generated)?[^.]{0,100}\bis\s+(?:an?\s+)?Origin-issued/i, 'trusted Origin issuance for a browser-session signature'],
    ],
    require: [
      [/session-signed/i, 'session-signature provenance before the run'],
      [/synthetic/i, 'the synthetic evidence lane'],
      [/unpinned/i, 'the unpinned signer boundary'],
    ],
  },
  // Wave 1: claims corrections. TR-A002 is a machine-emitted trace of a scripted scenario:
  // the generator writes `sandbox: true` into each event, but no agent, gate, proxy,
  // approver or sandbox ran. A browser-session signature catches an edit made without
  // re-signing, not every edit. New objects only; the ones above stay untouched.
  {
    file: 'apps/origin-web/proof.html',
    forbid: [
      [/This one is not authored/i, 'TR-A002 described as not authored (its scenario is scripted)'],
      [/through\s+the\s+runtime/i, 'TR-A002 described as run through the runtime'],
      [/a real control moment/i, 'a scripted block described as a real control moment'],
      [/The proxy blocked it/i, 'a scripted block described as a proxy action'],
      [/Human approver grants/i, 'a scripted approval described as a human grant'],
      [/single byte changed/i, 'an any-byte claim (whitespace and the top-level description are outside the chain)'],
      [/Change any byte of any event/i, 'an any-byte claim (whitespace and the top-level description are outside the chain)'],
      [/tamper any field/i, 'an any-field claim (the top-level description is outside the chain)'],
      [/not hand-written|not authored by hand/i, 'TR-A002 described as not hand-written (its scenario is scripted)'],
      [/\bproves\b/i, '"proves" for what a scripted trace shows'],
      [/sandbox trace|plumbing in sandbox|sandboxed (?:scenario|workflow|agent action)|Available · sandbox/i, 'wording that says or implies a sandbox ran'],
      [/Edit any field of any event and it exits/i, 'an unscoped edit claim (an edit with recomputed hashes is caught only by the published final digest)'],
      [/download the JSON and run\s+npm run proof:verify/i, 'npm run proof:verify given as the check for a download (it checks the repository copy)'],
    ],
    require: [
      [/scripted\s+scenario/i, 'the scripted-scenario scope of TR-A002'],
      [/outside\s+the\s+chain/i, 'the limit that the top-level description is outside the chain'],
    ],
  },
  {
    // The trace diagram the Vite plugin renders into /proof at build time.
    file: 'apps/origin-web/scripts/evidence-diagrams.ts',
    forbid: [
      [/sandboxed/i, 'sandboxed wording in the trace diagram (no sandbox ran)'],
    ],
  },
  {
    file: 'apps/origin-web/reference-check-vs-runtime.html',
    forbid: [
      [/sandbox evidence/i, 'machine-emitted sandbox evidence (no sandbox ran)'],
      [/independently rechecked/i, 'independent re-checking (the check is Origin\'s own verifier)'],
      [/Changing a bound tool or configuration makes verification fail/i, 'an unscoped drift claim (code 4 applies to the legacy credential)'],
    ],
    require: [
      [/machine-emitted\s+trace\s+of\s+a\s+scripted\s+scenario/i, 'TR-A002 named as a machine-emitted trace of a scripted scenario'],
    ],
  },
  {
    file: 'apps/origin-web/index.html',
    forbid: [
      [/sandbox trace|plumbing in sandbox|sandboxed (?:scenario|workflow|agent action)|Available · sandbox/i, 'wording that says or implies a sandbox ran'],
      [/independently checkable/i, 'independent checking (the check is Origin\'s own verifier)'],
      [/Unpinned browser signers stay UNTRUSTED/i, 'a blanket UNTRUSTED claim (the Labs records verify VALID)'],
      [/inspect the oracle record/i, 'an oracle record the proving ground does not issue'],
      [/Change one bound field and the verifier returns/i, 'an unscoped VOID claim in demo panel 5 (a re-signed edit reads UNTRUSTED)'],
      [/escalate\s+to\s+a\s+named\s+human/i, 'a named human approver (the proposed PAUSE is not built)'],
      [/independently verifiable/i, 'independent verification in the head meta'],
    ],
    require: [
      [/\bscripted\b/i, 'the scripted scope of TR-A002'],
    ],
  },
  {
    file: 'apps/origin-web/src/home/enhance.ts',
    forbid: [
      [/change one bound field and it returns VOID/i, 'an unscoped VOID claim in the panel 5 caption (a re-signed edit reads UNTRUSTED)'],
    ],
  },
  {
    file: 'apps/origin-web/verify.html',
    forbid: [
      [/Independent evidence verification/i, 'independent verification (the check is Origin\'s own verifier)'],
    ],
  },
  {
    file: 'apps/origin-web/reference-check.html',
    forbid: [
      [/check independently/i, 'independent checking (the check is Origin\'s own verifier)'],
      [/for tamper detection/i, 'an unscoped tamper claim (a session signature catches an edit made without re-signing)'],
    ],
  },
  {
    file: 'apps/origin-web/brief.html',
    forbid: [
      [/policy,\s*budget,\s*and\s+scenario battery/i, 'a budget the configuration does not bind'],
    ],
    require: [
      [/scripted/i, 'the scripted scope of TR-A002'],
    ],
  },
  {
    file: 'apps/origin-web/public/llms.txt',
    forbid: [
      [/policy,\s*budget,\s*and\s+scenario battery/i, 'a budget the configuration does not bind'],
      [/Changing a bound field produces a configuration-drift failure/i, 'an unscoped drift claim (code 4 applies to the legacy credential)'],
      [/machine-emitted sandbox traces?/i, 'wording that says or implies a sandbox ran'],
      [/recheck with npm run proof:verify/i, 'npm run proof:verify given as the check for a download (it checks the repository copy)'],
    ],
    require: [
      [/scripted/i, 'the scripted scope of TR-A002'],
    ],
  },
  {
    file: 'apps/origin-web/public/rsi/rsi_dashboard.html',
    forbid: [
      [/now has the contract for a design-partner pilot/i, 'a pilot-readiness claim (there is no design partner or pilot)'],
      [/Customer-owned floor plans/i, 'Origin-owned synthetic floors labeled as customer-owned'],
      [/ready for design-partner intake/i, 'a pilot-readiness claim (there is no design partner or pilot)'],
      // Case-sensitive: the lowercase "commercial-safe" rights descriptions stay.
      [/COMMERCIAL-SAFE SYNTHETIC/, 'the procedural lane named by a rights class instead of its source'],
    ],
  },
  {
    file: 'apps/origin-web/src/reference-check/ReferenceCheckPage.tsx',
    forbid: [
      [/Tampering any field makes it VOID/i, 'an any-field VOID claim (the signature-block labels are not signed)'],
    ],
  },
  {
    file: 'apps/origin-web/src/security/SecurityPage.tsx',
    forbid: [
      [/independently re-verified/i, 'independent re-verification (the issuing page re-checks itself)'],
      [/policyFor:\s*oraclePolicy\b/, 'the panel grading the answer key against itself'],
    ],
  },
  {
    file: 'apps/origin-web/src/components/ReflectAlign.tsx',
    forbid: [
      [/stored separately in your account/i, 'a customer account the site does not offer'],
      [/Checking your account/i, 'a customer account the site does not offer'],
    ],
  },
  {
    file: 'apps/origin-web/src/verify/VerifyPage.tsx',
    forbid: [
      [/signed just now with an in-session key/, 'example dates read as the signing time (they are fixed sample values)'],
    ],
  },
  // Wave 2: evidence record and verifier. /verify and /reference-check store nothing (the
  // record travels in the link's fragment), /verify checks freshness against the device
  // clock, and a recomputed digest or a folded proof is described as no more than that.
  // The three package files are read raw, comments included. New objects only.
  {
    file: 'apps/origin-web/src/verify/VerifyPage.tsx',
    forbid: [
      [/\b(localStorage|sessionStorage|indexedDB|document\.cookie|caches\.open)\b/, 'browser storage on /verify (the page says nothing is stored)'],
    ],
    require: [
      [/now:\s*new Date\(\)/, 'the device clock passed to the verifier'],
    ],
  },
  {
    file: 'apps/origin-web/src/reference-check/ReferenceCheckPage.tsx',
    forbid: [
      [/\b(localStorage|sessionStorage|indexedDB|document\.cookie|caches\.open)\b/, 'browser storage on /reference-check (the record travels in the /verify link\'s fragment)'],
    ],
  },
  {
    file: 'apps/origin-web/src/verify/detect.mjs',
    forbid: [
      [/freshness window is currently valid/, 'a freshness line that does not say which clock it was checked against'],
      [/INTEGRITY PASS/, 'an integrity pass shown as the verdict'],
      [/provably included/i, '"provably included" for a proof that folds to an unsigned root'],
      [/no field was altered after sealing/, 'an unsigned receipt described as unaltered (anyone can recompute its digest)'],
      [/any post-hoc edit is tamper-evident/, 'an unscoped tamper claim for an unsigned receipt (an edit with a recomputed digest passes)'],
    ],
    require: [
      [/this device.{1,2}s clock/, 'the freshness lines naming the clock they were checked against'],
    ],
  },
  {
    file: 'packages/verifier-core/merkleBatch.mjs',
    forbid: [
      [/\bprovably\b/i, '"provably" for a receipt that folds to the batch root'],
    ],
  },
  {
    file: 'packages/verifier-core/crucible.mjs',
    forbid: [
      [/nothing was altered/, 'an unsigned credential described as unaltered (anyone can recompute its digest)'],
      // Release 8, M9 (W02): the config check compares digests; Origin certifies nothing.
      [/certified/i, 'a configuration called certified (the check compares the supplied config with config_digest)'],
    ],
  },
  {
    // NOT_TESTED is display text, and honesty-lint does not scan bare @origin/* imports.
    file: 'packages/verifier-core/policyEvaluation.mjs',
    forbid: [
      [/\b(safe|secure|certif)/i, 'safety, security or certification wording in the replay module'],
    ],
  },
  // Wave 3: reference-check clarity. The result names no readiness tier and counts over-grants
  // apart from misses; step 04 scopes VOID to an edit made without re-signing; the battery is a
  // demo battery, since there is no pilot. New objects only.
  {
    file: 'apps/origin-web/src/reference-check/ReferenceCheckPage.tsx',
    forbid: [
      [/Synthetic pilot battery/, 'a pilot battery (there is no pilot; the battery is the synthetic demo battery)'],
      [/detect a change/i, 'an unscoped change-detection claim (a session signature shows an edit made without re-signing)'],
    ],
  },
  {
    file: 'apps/origin-web/index.html',
    forbid: [
      [/caps the result at\s+L0/i, 'a readiness tier in demo panel 3 (the reference check shows no tier; over-grants are counted on their own)'],
    ],
  },
  // Wave 4a: home, explainer comparison and navigation. The explainer compares by category
  // only and ends with what Origin does today: your agent is not run, and a browser-made
  // record verifies as UNTRUSTED. New objects only.
  {
    file: 'apps/origin-web/reference-check-vs-runtime.html',
    forbid: [
      [/across a trust boundary/i, 'a record described as trusted across a trust boundary (a browser-made record verifies as UNTRUSTED)'],
      [/\bWhy not\b/i, 'a "why not" comparison against other tools (the section places the reference check beside them, by category)'],
    ],
    require: [
      [/Beside the tools you already use[\s\S]{0,1500}?Origin today[\s\S]{0,700}?UNTRUSTED/, 'the "Origin today" item in the comparison section, with its UNTRUSTED limit'],
      [/Origin today[\s\S]{0,400}?your agent is not run/i, 'the "Origin today" limit that your agent is not run'],
    ],
  },
  // Wave 4b: offer terms and contact lines. The home page shows the site's one contact
  // address as text, and the /reference-check Book card offers a written review, not an
  // evaluation of the visitor's agent. New objects only.
  {
    file: 'apps/origin-web/index.html',
    forbid: [
      [/originphysical\.ai\b/i, 'a contact domain that is not the site\'s (the address is on originphysicalai.com)'],
      [/hello@originphysical/i, 'a contact address that is not the one shown on the site'],
    ],
    require: [
      [/bohueilin@originphysicalai\.com/, 'the visible contact address'],
      // Tags read as spaces here, so \s+ spans the nowrap span and the hidden copy control.
      [/45-minute\s+review session · no charge · reply within 2 working days\.\s+Not a guarantee of approval\./, 'the #offer terms and the approval disclaimer'],
      [/No record of your agent's decisions can be produced today/, 'the #offer limit that no record of the visitor\'s agent can be produced'],
      [/Or email\s+bohueilin@originphysicalai\.com\s*(?:Copy address\s*)?\.\s+We reply within 2 working days\./, 'the #contact contact line and its reply time'],
    ],
  },
  // /trust closing and /proof offer summary: the same terms, limits and contact line.
  ...['apps/origin-web/trust.html', 'apps/origin-web/proof.html'].map((file) => ({
    file,
    require: [
      [/Send nothing confidential: no data agreement is in place yet\./, 'the warning to send nothing confidential'],
      [/No record of your agent's decisions can be produced today/, 'the limit that no record of the visitor\'s agent can be produced'],
      [/45-minute\s+review session · no charge\./, 'the review terms'],
      [/Or email\s+bohueilin@originphysicalai\.com\s*(?:Copy address\s*)?\.\s+We reply within 2 working days\./, 'the contact line and its reply time'],
    ],
  })),
  {
    file: 'apps/origin-web/src/reference-check/ReferenceCheckPage.tsx',
    forbid: [
      [/authorized evaluation beyond this browser demo/i, 'an evaluation offer in the Book card heading (the review delivers a written report)'],
    ],
  },
  // Wave 5: Labs. /simulation and /operations count collision events from the frames, the
  // proving ground shows no tier and signs a synthetic floor evaluation, and each Labs page
  // calls itself an Origin Labs experiment, not the product. New objects only.
  {
    file: 'apps/origin-web/simulation.html',
    forbid: [
      [/collision-free/i, 'a collision-free claim (collision events are counted from the frames)'],
    ],
  },
  {
    file: 'apps/origin-web/src/simulation/SimulationPage.tsx',
    forbid: [
      [/collision-free|collisions \(invariant\)/i, 'collisions shown as an invariant (collision events are counted from the frames)'],
    ],
  },
  {
    file: 'apps/origin-web/src/simulation/warehouseSim.ts',
    forbid: [
      [/collision-free|zero collisions|collisions:\s*0\b/, 'a fixed zero collision count (collision events are counted from the frames)'],
    ],
  },
  {
    file: 'apps/origin-web/src/simulation/OperationsPage.tsx',
    forbid: [
      [/·\s*0 collisions/, 'a hard-coded zero in the wave caption (it shows the counted collision events)'],
    ],
  },
  {
    file: 'apps/origin-web/src/proving-ground/ProvingGroundPage.tsx',
    forbid: [
      [/[Ss]ynthetic tier/, 'a tier on the proving ground (the page shows none)'],
      [/fleet-readiness-credential/, 'the old record kind (the record is a synthetic floor evaluation)'],
    ],
  },
  {
    file: 'apps/origin-web/src/proving-ground/fleetReadiness.ts',
    forbid: [
      [/autonomy_earned|vrl_level|fleet-readiness-credential/, 'a tier, an autonomy field or the old kind in the signed floor record'],
    ],
  },
  {
    file: 'apps/origin-web/labs.html',
    forbid: [
      [/exclusion zones|hard-caps the tier|synthetic tier/i, 'exclusion zones the warehouse scene lacks, or a proving-ground tier'],
    ],
  },
  {
    file: 'apps/origin-web/operations.html',
    forbid: [
      [/like a real operations dashboard/i, 'the synthetic console described as a real operations dashboard'],
    ],
  },
  ...['apps/origin-web/proving-ground.html', 'apps/origin-web/simulation.html', 'apps/origin-web/operations.html'].map((file) => ({
    file,
    require: [
      [/Origin\s+Labs\s+experiment,\s+not the product/i, 'the scope note naming the page an Origin Labs experiment, not the product'],
    ],
  })),
  // Follow-ups
  {
    file: 'apps/origin-web/src/components/MultiRobotSim.tsx',
    forbid: [
      [/collision-free/i, 'a collision-free claim (the planner checks its own plan for shared and swapped cells)'],
    ],
  },
  // /app links TR-A002 as a machine-emitted trace of a scripted scenario: no sandbox ran.
  // \s+ because tags read as spaces ("<b>sandbox</b> trace").
  {
    file: 'apps/origin-web/app.html',
    forbid: [
      [/sandbox\s+trace/i, 'TR-A002 called a sandbox trace (no sandbox ran)'],
    ],
  },
  // /brief and /llms.txt describe the review by what it delivers, a short written report,
  // not as scoping an evaluation of the visitor's agent. New objects only.
  ...['apps/origin-web/brief.html', 'apps/origin-web/public/llms.txt'].map((file) => ({
    file,
    forbid: [
      [/scopes (the evaluation|what can be evaluated)/i, 'the review described as scoping an evaluation (it delivers a short written report)'],
    ],
  })),
  // Pass 2, Phase 1
  // /app's three scenarios are scripted: the scripted proxy marks a block, Origin does not
  // block anything, and no sandbox ran. The lab illustration's person is a fictional figure,
  // not presented as a researcher. llms.txt keeps the settled four-beat maxim for the
  // implemented flow. \s+ because tags read as spaces.
  // These read visible text and head meta only, so an alt attribute is not checked.
  // New objects only.
  {
    file: 'apps/origin-web/app.html',
    forbid: [
      [/Origin\s+blocked\s+it/i, 'a scripted block described as something Origin did'],
      [/Simulated\s+\/\s+sandbox\s+data/i, 'scripted scenario data labelled as sandbox data'],
    ],
  },
  // Release 8, M9.2: /app computes no hashes, so no scripted state reads as checked. New objects only.
  {
    file: 'apps/origin-web/app.html',
    forbid: [
      [/hash-chain\s*·\s*valid/i, 'a scripted audit chain shown as a valid hash chain (this page computes no hashes)'],
      [/"audit_chain":\s*"valid"/, 'illustrative JSON that calls its audit chain valid'],
      [/identity\s+verified/i, 'a scripted identity check shown as verified'],
      [/real-money/i, 'a real-money path named on a scripted page'],
    ],
  },
  ...['apps/origin-web/index.html', 'apps/origin-web/labs.html'].map((file) => ({
    file,
    forbid: [
      [/fictional\s+researcher|Illustrative\s+researcher/i, 'the illustration\'s person is a fictional figure, not presented as a researcher'],
    ],
  })),
  {
    file: 'apps/origin-web/public/llms.txt',
    require: [
      [/Model proposes\.\s+Environment verifies\.\s+Gate decides\.\s+Trace proves\./, 'the settled four-beat maxim for the implemented flow'],
    ],
  },
  // Home #offer, the lead dialog and /brief tell visitors to send nothing confidential.
  ...['apps/origin-web/index.html', 'apps/origin-web/brief.html'].map((file) => ({
    file,
    require: [
      [/Send\s+nothing\s+confidential:\s+no\s+data\s+agreement\s+is\s+in\s+place\s+yet\./, 'the no-confidential-data line on the offer'],
    ],
  })),
  // Pass 2, Phase 2
  // The home boundary strip under the walkthrough and the /proof landing line stay. /security's
  // card 02 says each receipt is checkable alone: Origin's own check makes no provability claim.
  // \s+ because tags read as spaces. New objects only.
  {
    file: 'apps/origin-web/index.html',
    require: [
      [/No\s+design\s+partner,\s+no\s+pilot,\s+no\s+paying\s+user\s+—\s+today\.\s+Everything\s+here\s+is\s+synthetic\s+or\s+scripted/, 'the home boundary strip'],
    ],
  },
  {
    file: 'apps/origin-web/proof.html',
    require: [
      [/The\s+hash\s+chain\s+is\s+real;\s+the\s+story\s+it\s+tells\s+is\s+scripted\./, 'the /proof landing line'],
    ],
  },
  ...['apps/origin-web/security.html', 'apps/origin-web/src/security/SecurityPage.tsx'].map((file) => ({
    file,
    forbid: [
      [/Each\s+provable\s+alone/i, "an affirmative provability claim about Origin's own check"],
    ],
  })),
  // Pass 2, Phase 4
  // /foundry follows the settled four-beat flow (model proposes, environment verifies, gate
  // decides, trace records), not the five-beat form kept for the proposed controlled path.
  // \s+ because JSX line breaks read as spaces. New objects only.
  {
    file: 'apps/origin-web/src/foundry/ui/FoundryApp.tsx',
    forbid: [
      [/environment\s+executes\s+only\s+within\s+its\s+lane/i, 'the five-beat flow stated as the implemented /foundry flow'],
    ],
  },
  // Release 6, Phase 3
  // The RSI lab's line is scoped to the lab ("In this lab: Gemma proposes; Origin's verifier
  // checks"), not presented as the site's maxim. New objects only.
  ...['apps/origin-web/src/foundry/ui/FoundryApp.tsx', 'apps/origin-web/public/rsi/rsi_dashboard.html'].map((file) => ({
    file,
    forbid: [
      [/Gemma\s+proposes[.,]\s+Origin\s+verifies/i, 'the RSI lab line presented as the site maxim'],
    ],
  })),
  // Release 8, W1B (M14.5, ED-15): the repository front pages behind "Source on GitHub" use the
  // site's wording, not phrases the site has retired. \s+ because Markdown wraps lines.
  // T2B2 adds the record format page, which /verify and /reference-check link to.
  ...['README.md', 'PROJECT_OVERVIEW.md', 'apps/origin-web/README.md', 'docs/RECORD_FORMAT.md'].map((file) => ({
    file,
    forbid: [
      [/independent\s+verification/i, 'an affirmative "independent" about Origin\'s own checks'],
      [/Origin\s+issues\s+evidence/i, 'Origin-issued evidence (the public demo\'s evidence is not Origin-issued)'],
      [/sandbox\s+trace/i, 'a sandbox trace (TR-A002 is a machine-emitted trace of a scripted scenario)'],
      [/correctly\s+verifies/i, '"correctly", a word the site avoids'],
    ],
  })),
]

// The record format page is linked from served pages, so the banned overclaims apply to it too.
for (const { label, match } of checkText(readFileSync(join(ROOT, 'docs/RECORD_FORMAT.md'), 'utf8'))) note(`docs/RECORD_FORMAT.md: BANNED overclaim — ${label} (matched "${match}")`)
// CI's honesty job runs this file with no install, so the format page's generated tables are
// checked here too (record-format.test.mjs, which needs the workspace, runs in make gates-all).
{
  const page = readFileSync(join(ROOT, 'docs/RECORD_FORMAT.md'), 'utf8')
  if (regenerate(page) !== page) note('docs/RECORD_FORMAT.md: generated tables differ from the code; run node scripts/record-format-fields.mjs')
}
// /docs carries the same verdict list (Release 8, T2B3), generated from the same module.
{
  const docs = readFileSync(join(WEB, 'docs.html'), 'utf8')
  if (regenerateDocs(docs) !== docs) note('apps/origin-web/docs.html: generated verdict table differs from the code; run node scripts/record-format-fields.mjs')
}

for (const contract of LAUNCH_CONTRACTS) {
  const path = join(ROOT, contract.file)
  if (!existsSync(path)) {
    note(`${contract.file}: MISSING launch claim surface`)
    continue
  }
  const text = launchSourceText(contract.file)
  for (const [re, why] of contract.forbid ?? []) {
    const match = text.match(re)
    if (match) note(`${contract.file}: PROHIBITED launch claim — ${why} (matched "${match[0].trim()}")`)
  }
  for (const [re, why] of contract.require ?? []) {
    if (!re.test(text)) note(`${contract.file}: REQUIRED launch disclosure removed — ${why}`)
  }
}

// Release 8, W1B (M14.6, SG-15): a root Markdown file that says "private-pilot" describes an
// earlier state (no pilot exists), so it must open with a historical banner in its first five lines.
for (const rel of readdirSync(ROOT).filter((f) => f.endsWith('.md')).sort()) {
  const text = readFileSync(join(ROOT, rel), 'utf8')
  if (/private-pilot/i.test(text) && !/historical/i.test(text.split('\n').slice(0, 5).join('\n'))) {
    note(`${rel}: says "private-pilot" without a historical banner in its first five lines`)
  }
}

// Privacy invariant: any served page that loads Google Analytics MUST also set
// Consent Mode with analytics_storage denied by default — otherwise it sets
// cookies with no consent, contradicting the published privacy policy.
for (const file of SERVED) {
  const path = join(WEB, file)
  if (!existsSync(path)) continue
  const raw = readFileSync(path, 'utf8')
  if (!/googletagmanager\.com\/gtag/i.test(raw)) continue
  const hasConsentDefault = /gtag\(\s*['"]consent['"]\s*,\s*['"]default['"]/i.test(raw) && /analytics_storage\s*:\s*['"]denied['"]/i.test(raw)
  if (!hasConsentDefault) note(`${file}: loads Google Analytics WITHOUT Consent Mode default-deny (analytics_storage: 'denied') — the privacy policy says non-essential cookies are off by default`)
}

if (violations === 0) {
  console.log(`honesty-lint: clean — ${SERVED.length} served pages (prose + meta/title) + ${REACT_COPY_GLOBS.length} React copy files, ${CARDS.length} social cards + ${captions.length} caption files + cover template, ${textFiles.length} served text files, ${BANNED.length} banned patterns, ${REQUIRED.length} required disclaimers, ${LAUNCH_CONTRACTS.length} launch contracts.`)
  process.exit(0)
}
console.log(`\nhonesty-lint: ${violations} violation(s). Keep claims scoped ("reproducible under this verifier," never "safe"/"correct").`)
process.exit(1)
