#!/usr/bin/env node
// inference-lab verify: re-checks an evaluation bundle offline against the manifest hash the owner
// approved. It reads only the files named on its command line and this checkout's own code: it
// makes no network request, and never executes, imports or fetches anything a bundle names. It
// rebuilds every request from the trusted corpus, reparses every saved response, rescores it with
// the shipped oracle and recomputes every aggregate. Integrity (an optional attestation), score
// reproduction and provider provenance are reported separately.
import { closeSync, constants, fstatSync, openSync, readFileSync, realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { consoleText, parseOptions } from './lib/cli.mjs'
import { auditAttempts, runProblems, terminalProblems } from './lib/audit.mjs'
import { parseJsonStrict } from './lib/parse.mjs'
import { canonical, keyThumbprint, sha256, trustedSources, verifySigil } from './lib/oracle.mjs'
import { BUNDLE_FORMAT, FORMAT_VERSION, LIMITATIONS, MAX_ATTESTATION_BYTES, MAX_BUNDLE_BYTES, attestationPayload, bytesSha256, evaluate, livePlanProblems, manifestProblem, summaryLines } from './lib/record.mjs'

export const VERDICTS = {
  REPRODUCED_COMPLETE: { exit: 0, meaning: 'Every planned sample has a completed response, and every saved response reparses and rescores to the stated results under this checkout.' },
  REPRODUCED_INCOMPLETE: { exit: 3, meaning: 'The bundle is consistent and its results reproduce, but some planned samples have no completed response (infrastructure failure, uncertain or not attempted): incomplete evidence.' },
  MISMATCH: { exit: 1, meaning: 'Something stated does not match what the bundle, the approved manifest or this checkout reproduces; the first failed check names it.' },
  NOT_VERIFIABLE: { exit: 2, meaning: 'This verifier could not check it (not a bundle it reads, malformed, or a corpus or tool this checkout does not reproduce); nothing was verified.' },
}
const isDigest = (s) => typeof s === 'string' && /^[0-9a-f]{64}$/.test(s)
const validSignature = (s) => typeof s === 'string' && s.length === 88 &&
  Buffer.from(s, 'base64').length === 64 && Buffer.from(s, 'base64').toString('base64') === s
const SCHEMA = JSON.parse(readFileSync(new URL('./schemas/evaluation-bundle-v1.schema.json', import.meta.url), 'utf8'))
const isRecord = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

// The JSON Schema keywords the bundle schema uses, and only those. An unknown keyword is an error,
// so the schema can never ask for a check this validator silently skips.
const KEYWORDS = new Set(['$schema', '$id', 'title', 'description', '$defs', '$ref', 'type', 'const', 'enum', 'required', 'properties', 'additionalProperties', 'items', 'minimum', 'minItems', 'pattern'])
const TYPES = {
  object: isRecord, array: Array.isArray, string: (v) => typeof v === 'string', boolean: (v) => typeof v === 'boolean',
  null: (v) => v === null, integer: Number.isSafeInteger, number: (v) => typeof v === 'number' && Number.isFinite(v),
}

export function schemaErrors(schema, value, path = '$', errors = []) {
  for (const key of Object.keys(schema)) if (!KEYWORDS.has(key)) throw new Error(`schema keyword ${key} is not supported by this validator`)
  if (errors.length >= 10) return errors
  if (schema.$ref) return schemaErrors(SCHEMA.$defs[schema.$ref.replace('#/$defs/', '')], value, path, errors)
  if (schema.type && ![schema.type].flat().some((t) => TYPES[t](value))) {
    errors.push(`${path}: expected ${[schema.type].flat().join(' or ')}`)
    return errors
  }
  if ('const' in schema && canonical(value) !== canonical(schema.const)) errors.push(`${path}: must be ${JSON.stringify(schema.const)}`)
  if (schema.enum && !schema.enum.some((e) => canonical(e) === canonical(value))) errors.push(`${path}: not an allowed value`)
  if (typeof value === 'number' && schema.minimum !== undefined && value < schema.minimum) errors.push(`${path}: below ${schema.minimum}`)
  if (typeof value === 'string' && schema.pattern && !new RegExp(schema.pattern, 'u').test(value)) errors.push(`${path}: does not match ${schema.pattern}`)
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) errors.push(`${path}: fewer than ${schema.minItems} items`)
    if (schema.items) value.forEach((v, i) => schemaErrors(schema.items, v, `${path}[${i}]`, errors))
  }
  if (isRecord(value)) {
    for (const key of schema.required ?? []) if (!Object.hasOwn(value, key)) errors.push(`${path}.${key}: missing`)
    for (const [key, v] of Object.entries(value)) {
      if (schema.properties && Object.hasOwn(schema.properties, key)) schemaErrors(schema.properties[key], v, `${path}.${key}`, errors)
      else if (schema.additionalProperties === false) errors.push(`${path}.${key}: not allowed`)
      else if (isRecord(schema.additionalProperties)) schemaErrors(schema.additionalProperties, v, `${path}.${key}`, errors)
    }
  }
  return errors
}

function duplicates(xs) {
  const seen = new Set()
  const repeated = new Set()
  for (const x of xs) {
    if (seen.has(x)) repeated.add(x)
    seen.add(x)
  }
  return [...repeated]
}
const firstDiff = (stated, recomputed, key) => {
  if (stated.length !== recomputed.length) return `${stated.length} stated, ${recomputed.length} recomputed`
  const i = recomputed.findIndex((r, n) => canonical(r) !== canonical(stated[n]))
  return i < 0 ? null : `${recomputed[i][key]}: stated ${canonical(stated[i]).slice(0, 160)} · recomputed ${canonical(recomputed[i]).slice(0, 160)}`
}

const CHECKOUT = fileURLToPath(new URL('../../', import.meta.url))

/**
 * Verifies bundle bytes against the approved manifest sha256 (a trusted input, never read from the
 * bundle). Returns the verdict, its exit code, the named checks and the recomputed evaluation.
 */
export async function verifyBundle(bytes, options) {
  const checks = []
  try {
    return await check(bytes, options, checks)
  } catch (e) {
    // Hostile input (a stack-deep nesting, an inconsistent attempt) gets a verdict, never a crash.
    // A message that names a file of this checkout keeps the repository-relative part only:
    // where the checkout sits is private.
    const message = (e instanceof Error ? e.message : String(e)).replaceAll(CHECKOUT, '')
    checks.push({ status: 'fail', name: 'processing', detail: `could not process the bundle (${message}); nothing further was checked` })
    return { verdict: 'NOT_VERIFIABLE', exit: VERDICTS.NOT_VERIFIABLE.exit, checks, evaluation: null }
  }
}

async function check(bytes, { approvedSha256, attestationBytes = null, pin = null, bundleSha256 = null }, checks) {
  const add = (status, name, detail) => checks.push({ status, name, detail })
  const done = (verdict, evaluation = null) => ({ verdict, exit: VERDICTS[verdict].exit, checks, evaluation })
  if (bytes.length > MAX_BUNDLE_BYTES || attestationBytes?.length > MAX_ATTESTATION_BYTES) return add('fail', 'size', 'bundle or attestation exceeds its byte limit'), done('NOT_VERIFIABLE')
  if (bundleSha256 !== null) {
    if (isDigest(bundleSha256) && bytesSha256(bytes) === bundleSha256) add('pass', 'bundle sha256', 'exact bytes match the separately recorded hash')
    else add('fail', 'bundle sha256', 'file bytes differ from the separately recorded hash or that hash is invalid')
  }
  let bundle
  try {
    bundle = parseJsonStrict(bytes)
  } catch (e) {
    return add('fail', 'json', `not JSON (${e.message})`), done('NOT_VERIFIABLE')
  }
  if (!isRecord(bundle) || bundle.format !== BUNDLE_FORMAT) return add('fail', 'format', `not an ${BUNDLE_FORMAT}`), done('NOT_VERIFIABLE')
  if (bundle.format_version !== FORMAT_VERSION) return add('fail', 'format', `format_version ${JSON.stringify(bundle.format_version)}; this verifier reads ${FORMAT_VERSION}`), done('NOT_VERIFIABLE')
  const shapeErrors = schemaErrors(SCHEMA, bundle)
  if (shapeErrors.length) return add('fail', 'structure', shapeErrors.join('; ')), done('NOT_VERIFIABLE')
  add('pass', 'structure', 'matches evaluation-bundle-v1.schema.json')

  const manifestSha = sha256(canonical(bundle.manifest))
  if (manifestSha !== approvedSha256) return add('fail', 'approved manifest', `the bundle's manifest hashes to ${manifestSha}, not the approved ${approvedSha256}`), done('MISMATCH')
  if (bundle.manifest_sha256 !== manifestSha) return add('fail', 'approved manifest', 'manifest_sha256 does not match the manifest'), done('MISMATCH')
  const problem = manifestProblem(bundle.manifest)
  if (problem) return add('fail', 'manifest re-derivation', `${problem}: this checkout cannot reproduce the approved experiment`), done('NOT_VERIFIABLE')
  add('pass', 'approved manifest', `the manifest is the approved one (${manifestSha.slice(0, 16)}…) and its corpus, planned samples and budget re-derive here`)
  const refusals = livePlanProblems(bundle.manifest)
  if (refusals.length) add('fail', 'run authorization', refusals.join('; '))

  const planned = bundle.manifest.derived.planned_samples.map((s) => s.sample_id)
  const stated = bundle.samples.map((s) => s.sample_id)
  const sampleProblems = [
    ...duplicates(stated).map((id) => `duplicate sample ${id}`),
    ...planned.filter((id) => !stated.includes(id)).map((id) => `missing planned sample ${id}`),
    ...stated.filter((id) => !planned.includes(id)).map((id) => `unplanned sample ${id}`),
  ]
  if (bundle.run.mode !== bundle.manifest.inputs.pilot.mode) sampleProblems.push(`a ${bundle.manifest.inputs.pilot.mode} manifest recorded as a ${bundle.run.mode} run`)
  if (sampleProblems.length) add('fail', 'planned samples', sampleProblems.slice(0, 8).join('; '))
  else add('pass', 'planned samples', `all ${planned.length} planned samples are present once`)

  const audit = auditAttempts(bundle.manifest, bundle.attempts)
  const attemptIssues = [...audit.problems, ...terminalProblems(audit, bundle.run.stops), ...runProblems(bundle)]
  if (attemptIssues.length) add('fail', 'attempts', attemptIssues.slice(0, 8).join('; '))
  else add('pass', 'attempts', `${bundle.attempts.length} attempts in plan order. Requests and digests match. Retry eligibility, admission, charges and stops agree with replay. Elapsed waits are unverified.`)

  const evaluation = evaluate(bundle.manifest, bundle.attempts)
  const resultDiffs = [
    ['samples', firstDiff(bundle.samples, evaluation.samples, 'sample_id')],
    ['models', firstDiff(bundle.models, evaluation.models, 'label')],
    ['overall', canonical(bundle.overall) === canonical(evaluation.overall) ? null : 'the overall tally differs'],
    ['limitations', canonical(bundle.limitations) === canonical(LIMITATIONS) ? null : 'the limitations differ from this tool\'s'],
  ].filter(([, diff]) => diff)
  if (resultDiffs.length) add('fail', 'rescoring', resultDiffs.map(([k, d]) => `${k}: ${d}`).join('; '))
  else add('pass', 'rescoring', 'every saved response reparses and rescores to the stated decision, oracle result and aggregate')

  const local = trustedSources()
  const differing = [...new Set([...Object.keys(local), ...Object.keys(bundle.trusted_sources)])].filter((k) => local[k] !== bundle.trusted_sources[k])
  add('note', 'scorer sources', differing.length ? `${differing.length} source entries differ or are missing (${differing.slice(0, 4).join(', ')}). Results are scoped to this checkout.` : 'every recorded source digest matches this checkout')

  if (pin !== null && !isDigest(pin)) add('fail', 'attestation', 'invalid signer pin, expected a 64-hex fingerprint')
  else if (pin !== null && !attestationBytes) add('fail', 'attestation', 'a signer was pinned but no attestation was given')
  else if (attestationBytes !== null) {
    let sigil = null
    try {
      sigil = parseJsonStrict(attestationBytes)
    } catch {
      sigil = null
    }
    if (!isRecord(sigil)) add('fail', 'attestation', 'not an attestation (not a JSON object)')
    else if (sigil.sigil_schema_version !== '1.0.0' || sigil.kind !== 'inference-evaluation-bundle' ||
      sigil.alg !== 'ES256' || !validSignature(sigil.signature)) {
      add('fail', 'attestation', 'VOID: unsupported attestation envelope or malformed ES256 signature')
    } else {
      const v = await verifySigil(sigil, pin ? { expectedThumbprint: pin } : {})
      // The signer shown is computed from the public key that verified, never the stated thumbprint field.
      const signer = v.ok ? await keyThumbprint(sigil.pubkey_jwk) : null
      if (!v.ok) add('fail', 'attestation', `VOID: ${v.reason}`)
      else if (canonical(sigil.payload) !== canonical(attestationPayload(bundle, sigil.payload?.signed_at))) add('fail', 'attestation', 'its signed payload does not describe this bundle')
      else add('pass', 'attestation', `intact and signed by key ${signer} (computed from the verified public key); ${pin ? 'it matches the pinned signer' : 'who holds that key is not established (no --pin)'}`)
    }
  }
  if (bundleSha256 === null && pin === null) add('note', 'integrity', 'no external bundle hash or signer pin supplied. A consistent rewrite can reproduce.')
  add('note', 'provider provenance', 'not established: responses, returned model IDs and headers are as recorded; neither this bundle nor a recorder signature shows which provider or weights produced them')
  for (const s of bundle.run.stops) add('note', 'run stopped', `${s.reason} at ${s.at}`)

  // The tally consumes the stored charges. Do not expose it as a result when validation fails.
  if (checks.some((c) => c.status === 'fail')) return done('MISMATCH')
  return done(evaluation.overall.completed === evaluation.overall.planned ? 'REPRODUCED_COMPLETE' : 'REPRODUCED_INCOMPLETE', evaluation)
}

const USAGE = `Usage:
  node tools/inference-lab/verify.mjs BUNDLE --approved-sha256 HEX [--bundle-sha256 HEX] [--attestation FILE] [--pin THUMBPRINT] [--json]

HEX is the manifest sha256 approved out of band; the bundle's own hashes alone cannot show that
it is the approved experiment, or that it is complete. Supply --bundle-sha256 to compare exact
file bytes and --attestation with --pin to check the signer recorded at run end. No network.
Exit and verdicts:
${Object.entries(VERDICTS).map(([v, { exit, meaning }]) => `  ${exit}  ${v}: ${meaning}`).join('\n')}
  64 a usage error`

function readInput(path, limit) {
  const fd = openSync(path, constants.O_RDONLY | constants.O_NONBLOCK)
  try {
    const stat = fstatSync(fd)
    if (!stat.isFile()) throw new Error('expected a regular file')
    if (stat.size > limit) throw new Error(`input exceeds the ${limit} byte limit`)
    return readFileSync(fd)
  } finally {
    closeSync(fd)
  }
}

async function main() {
  let args
  try {
    args = parseOptions({ 'approved-sha256': { type: 'string' }, 'bundle-sha256': { type: 'string' }, attestation: { type: 'string' }, pin: { type: 'string' }, json: { type: 'boolean' }, help: { type: 'boolean', short: 'h' } })
  } catch (e) {
    console.error(`${e.message}\n\n${USAGE}`)
    process.exit(64)
  }
  const { values: o, positionals } = args
  if (o.help) return console.log(USAGE)
  if (positionals.length !== 1 || !isDigest(o['approved-sha256']) || o.attestation === '' ||
      [o.pin, o['bundle-sha256']].some((x) => x !== undefined && !isDigest(x))) {
    console.error(USAGE)
    process.exit(64)
  }
  let bytes, result
  try {
    bytes = readInput(positionals[0], MAX_BUNDLE_BYTES)
    const attestationBytes = o.attestation ? readInput(o.attestation, MAX_ATTESTATION_BYTES) : null
    result = await verifyBundle(bytes, { approvedSha256: o['approved-sha256'], bundleSha256: o['bundle-sha256'], attestationBytes, pin: o.pin })
  } catch (e) {
    const detail = `could not read ${bytes ? 'attestation' : 'bundle'} (${e.code ?? e.message})`
    result = { verdict: 'NOT_VERIFIABLE', exit: 2, evaluation: null, checks: [{ status: 'fail', name: 'input', detail }] }
  }
  const inputSha = bytes ? bytesSha256(bytes) : null
  if (o.json) {
    console.log(canonical({ verdict: result.verdict, exit: result.exit, input_sha256: inputSha, checks: result.checks, recomputed: result.evaluation && { models: result.evaluation.models, overall: result.evaluation.overall } }))
  } else {
    const tone = { pass: 'PASS', fail: 'FAIL', note: 'NOTE' }
    console.log([
      `inference-lab verify · bundle sha256 ${inputSha ?? 'unavailable'} · ${bytes?.length ?? 'unknown'} bytes · approved manifest ${o['approved-sha256']}`, '',
      ...result.checks.map((c) => `${tone[c.status]}  ${c.name} — ${c.detail}`), '',
      `${result.verdict} — ${VERDICTS[result.verdict].meaning}`,
      ...(result.evaluation ? ['', 'Recomputed from the saved responses:', ...summaryLines(result.evaluation)] : []),
    ].map(consoleText).join('\n'))
  }
  process.exitCode = result.exit
}

if (process.argv[1] && process.argv[1] !== '-' && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) await main()
