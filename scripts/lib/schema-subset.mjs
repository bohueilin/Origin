// A small JSON Schema 2020-12 checker for the keywords below and no others. The repository has no
// schema validator and adds no dependency for one; unsupportedKeywords() lets a gate refuse any
// schema that uses another keyword, so a rule can never be skipped in silence.
export const KEYWORDS = ['type', 'properties', 'required', 'additionalProperties', 'const', 'enum', 'pattern', 'minimum', 'maximum', 'items', 'oneOf']
// Annotations: they describe and never validate.
export const ANNOTATIONS = ['$schema', 'title', 'description']

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

const TYPES = {
  null: (v) => v === null,
  boolean: (v) => typeof v === 'boolean',
  string: (v) => typeof v === 'string',
  number: (v) => typeof v === 'number' && Number.isFinite(v),
  integer: (v) => Number.isInteger(v),
  object: isObject,
  array: Array.isArray,
}

/** Every keyword path in `schema` this checker does not implement (only `additionalProperties: false` counts). */
export function unsupportedKeywords(schema, path = '#') {
  if (!isObject(schema)) return [`${path}: a schema must be an object`]
  const out = []
  for (const [key, value] of Object.entries(schema)) {
    if (ANNOTATIONS.includes(key)) continue
    if (!KEYWORDS.includes(key)) out.push(`${path}/${key}`)
    else if (key === 'additionalProperties' && value !== false) out.push(`${path}/additionalProperties (only false is implemented)`)
    else if (key === 'type' && ![value].flat().every((t) => t in TYPES)) out.push(`${path}/type`)
  }
  for (const [name, child] of Object.entries(schema.properties ?? {})) out.push(...unsupportedKeywords(child, `${path}/properties/${name}`))
  if (schema.items !== undefined) out.push(...unsupportedKeywords(schema.items, `${path}/items`))
  for (const [i, child] of (schema.oneOf ?? []).entries()) out.push(...unsupportedKeywords(child, `${path}/oneOf/${i}`))
  return out
}

/** The failures of `value` against `schema`, each as "<path>: <reason>"; empty when it passes. */
export function validate(schema, value, path = '$') {
  const fail = (why) => [`${path}: ${why}`]
  if (schema.type !== undefined && ![schema.type].flat().some((t) => TYPES[t](value))) return fail(`expected ${[schema.type].flat().join(' or ')}`)
  if ('const' in schema && !same(schema.const, value)) return fail(`expected ${JSON.stringify(schema.const)}`)
  if (schema.enum && !schema.enum.some((v) => same(v, value))) return fail(`expected one of ${schema.enum.join(', ')}`)
  if (schema.oneOf) {
    const passing = schema.oneOf.filter((s) => validate(s, value, path).length === 0).length
    if (passing !== 1) return fail(`matches ${passing} of the oneOf alternatives, not exactly 1`)
  }
  const out = []
  if (typeof value === 'string' && schema.pattern !== undefined && !new RegExp(schema.pattern, 'u').test(value)) out.push(`${path}: does not match ${schema.pattern}`)
  if (typeof value === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum) out.push(`${path}: below ${schema.minimum}`)
    if (schema.maximum !== undefined && value > schema.maximum) out.push(`${path}: above ${schema.maximum}`)
  }
  if (Array.isArray(value) && schema.items) value.forEach((item, i) => out.push(...validate(schema.items, item, `${path}[${i}]`)))
  if (isObject(value)) {
    for (const key of schema.required ?? []) if (!Object.hasOwn(value, key)) out.push(`${path}.${key}: required`)
    for (const [key, child] of Object.entries(value)) {
      if (schema.properties && Object.hasOwn(schema.properties, key)) out.push(...validate(schema.properties[key], child, `${path}.${key}`))
      else if (schema.additionalProperties === false) out.push(`${path}.${key}: not allowed`)
    }
  }
  return out
}
