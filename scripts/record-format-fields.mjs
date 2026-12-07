// Writes the two generated tables in docs/RECORD_FORMAT.md, between their marker comments:
//   fields   — one row per field of an Action/Run Evidence 1.1.0 record, read from the exactKeys()
//              lists in packages/evidence/action-run-evidence.mjs (the validator), typed from the
//              1.1.0 JSON Schema, signed or not from signingStatement() in verifier-core;
//   verdicts — the verdicts and exit codes in apps/origin-web/scripts/lib/verdictTerms.mjs.
// It also writes the same verdict list as an HTML table into /docs (apps/origin-web/docs.html).
// scripts/record-format.test.mjs and honesty-lint re-run it and fail on any difference.
//
//   node scripts/record-format-fields.mjs           rewrite both pages
//   node scripts/record-format-fields.mjs --check   exit 1 if either page is not what this writes
import { readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { OTHER_EXITS, VERDICTS } from '../apps/origin-web/scripts/lib/verdictTerms.mjs'

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
export const PAGE = join(ROOT, 'docs/RECORD_FORMAT.md')
export const DOCS = join(ROOT, 'apps/origin-web/docs.html')
export const SCHEMA = join(ROOT, 'apps/origin-web/docs/schemas/action-run-evidence-1.1.0.schema.json')
const VALIDATOR = join(ROOT, 'packages/evidence/action-run-evidence.mjs')
const SIGNER = join(ROOT, 'packages/verifier-core/action-run-evidence.mjs')

const quoted = (text) => [...text.matchAll(/'([^']+)'/g)].map((m) => m[1])

/** [object path, keys] for every exactKeys() call in the validator, 1.1.0 branch where it forks. */
export function keyLists(source = readFileSync(VALIDATOR, 'utf8')) {
  const constants = Object.fromEntries([...source.matchAll(/^const ([A-Z_]+) = (\[[^\]]*\])/gm)].map((m) => [m[1], quoted(m[2])]))
  const lists = []
  for (const m of source.matchAll(/exactKeys\(\s*[\w.?]+,\s*'([^']+)',\s*(.+?),\s*failures\)/g)) {
    const arg = m[2].includes('?') ? m[2].slice(m[2].lastIndexOf(':') + 1) : m[2]
    const keys = [...[...arg.matchAll(/\b[A-Z_]{4,}\b/g)].flatMap((c) => constants[c[0]] ?? []), ...quoted(arg)]
    if (!keys.length) throw new Error(`cannot read the keys of exactKeys(…, '${m[1]}', …)`)
    lists.push([m[1] === 'evidence' ? '' : m[1], keys])
  }
  // The top level first, then each object by path; keys stay in the validator's order.
  return lists.sort(([a], [b]) => (a === '' ? -1 : b === '' ? 1 : a.localeCompare(b)))
}

/** The keys signingStatement() puts in the signed statement. */
export function statementKeys(source = readFileSync(SIGNER, 'utf8')) {
  const body = source.match(/function signingStatement\([^)]*\) \{\s*return \{([\s\S]*?)\}/)
  if (!body) throw new Error('cannot find signingStatement() in verifier-core')
  return [...body[1].matchAll(/(\w+):/g)].map((m) => m[1])
}

// The schema node at a field path such as "completeness.omissions[].reason".
function schemaAt(schema, path) {
  let node = schema
  for (const part of path.split('.')) {
    const [name, arrays] = [part.replace(/\[\]$/, ''), part.endsWith('[]')]
    node = node.properties?.[name] ?? node.oneOf?.find((s) => s.properties)?.properties?.[name]
    if (!node) throw new Error(`the schema has no field ${path}`)
    if (arrays) node = node.items
  }
  return node
}

function typeWords(node) {
  if (node.const === null) return 'null'
  if (node.const !== undefined) return `\`${JSON.stringify(node.const)}\``
  if (node.enum) return `one of ${node.enum.map((v) => `\`${v}\``).join(', ')}`
  if (node.oneOf) return node.oneOf.map(typeWords).join(' or ')
  const type = [node.type].flat().join(' or ')
  if (node.pattern === '^[0-9a-f]{64}$') return type.replace('string', 'SHA-256 hex')
  if (node.pattern === '\\S') return type.replace('string', 'non-blank string')
  if (node.pattern?.startsWith('^\\d{4}')) return type.replace('string', 'UTC time (ISO 8601, Z)')
  if (node.type === 'array') return `array of ${node.items.type === 'object' ? 'objects' : typeWords(node.items)}`
  return type
}

/** The field table's rows: field, type, used today or reserved, signed or not. */
export function fieldRows(schema = JSON.parse(readFileSync(SCHEMA, 'utf8'))) {
  const signed = statementKeys()
  return keyLists().flatMap(([parent, keys]) => keys.map((key) => {
    const field = parent ? `${parent}.${key}` : key
    const node = schemaAt(schema, field)
    const top = field.split(/[.[]/)[0]
    const coverage = field === 'signature' ? 'the signature block (section 7)'
      : top === 'signature' ? (signed.includes(key) ? 'signed: in the signed statement' : 'the signature itself; its labels are unsigned')
        : signed.includes(field) ? 'signed: in the signed statement'
          : 'signed through `evidence_digest`'
    return [field, typeWords(node), node.const === null ? 'reserved, always null today' : 'used today', coverage]
  }))
}

const table = (head, rows) => [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.join(' | ')} |`)].join('\n')

export const renderFields = () => table(['Field', 'Type', 'Today', 'Signed'], fieldRows().map(([f, ...rest]) => [`\`${f}\``, ...rest]))
export const renderVerdicts = () => table(['Verdict', 'verify-record exit', 'Meaning'], [
  ...VERDICTS.map((v) => [v.verdict, String(v.exit), v.meaning]),
  ...OTHER_EXITS.map((o) => ['', String(o.exit), o.when]),
])

/** `text` with each generated block rewritten. */
export function regenerate(text) {
  let out = text
  for (const [name, render] of [['fields', renderFields], ['verdicts', renderVerdicts]]) {
    const re = new RegExp(`(<!-- generated:${name} start[^>]*-->\\n)[\\s\\S]*?(\\n<!-- generated:${name} end -->)`)
    if (!re.test(out)) throw new Error(`docs/RECORD_FORMAT.md has no generated:${name} markers`)
    out = out.replace(re, (_, start, end) => `${start}${render()}${end}`)
  }
  return out
}

const escapeHtml = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
// A break opportunity after a dot or hyphen inside a word, so a long token such as
// module.registerHooks fits a 320 px screen without breaking the verdict words.
const breakable = (html) => html.replace(/(?<=[a-z][.-])(?=[a-zA-Z])/g, '<wbr>')

/** The verdict list as /docs shows it: one row per verdict, then the other exit codes. */
export const renderVerdictsHtml = () => [
  '<table class="dx-table"><thead><tr><th scope="col">Verdict</th><th scope="col">Exit</th><th scope="col">Meaning</th></tr></thead><tbody>',
  ...VERDICTS.map((v) => `<tr><td>${v.verdict}</td><td>${v.exit}</td><td>${breakable(escapeHtml(v.meaning))}</td></tr>`),
  ...OTHER_EXITS.map((o) => `<tr><td></td><td>${o.exit}</td><td>${breakable(escapeHtml(o.when))}</td></tr>`),
  '</tbody></table>',
].join('\n')

/** docs.html with its generated verdict table rewritten. */
export function regenerateDocs(html) {
  const re = /(<!-- generated:verdicts start[^>]*-->\n)[\s\S]*?(\n?<!-- generated:verdicts end -->)/
  if (!re.test(html)) throw new Error('apps/origin-web/docs.html has no generated:verdicts markers')
  return html.replace(re, (_, start) => `${start}${renderVerdictsHtml()}\n<!-- generated:verdicts end -->`)
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let stale = 0
  for (const [file, name, write] of [[PAGE, 'docs/RECORD_FORMAT.md', regenerate], [DOCS, 'apps/origin-web/docs.html', regenerateDocs]]) {
    const before = readFileSync(file, 'utf8')
    const after = write(before)
    if (process.argv.includes('--check')) {
      console.log(after === before ? `${name}: generated tables are current` : `${name}: generated tables differ; run node scripts/record-format-fields.mjs`)
      if (after !== before) stale++
    } else if (after !== before) writeFileSync(file, after)
  }
  if (stale) process.exit(1)
}
