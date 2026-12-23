// A small model of how the static host applies a `_headers` file, shared by the build step that
// writes the script hashes, the route-matrix test and the local static server for the policy tests.
// Model: every rule whose path matches applies, in file order. A rule first removes the headers it
// detaches ("! Name"), then adds its own; a header set by two matching rules is joined with ", ".
// `*` matches any characters and `:name` one path segment. Paths are matched as the request spells
// them. The real host's matching is checked on a preview deployment, not here.

export function parseHeaders(text) {
  const rules = []
  for (const line of text.split('\n')) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    if (!/^\s/.test(line)) { rules.push({ path: trimmed, set: [], detach: [] }); continue }
    const rule = rules.at(-1)
    if (!rule) throw new Error(`_headers: header line before any path: ${trimmed}`)
    if (trimmed.startsWith('!')) { rule.detach.push(trimmed.slice(1).trim().toLowerCase()); continue }
    const colon = trimmed.indexOf(':')
    if (colon < 1) throw new Error(`_headers: not a header line: ${trimmed}`)
    rule.set.push([trimmed.slice(0, colon).trim().toLowerCase(), trimmed.slice(colon + 1).trim()])
  }
  return rules
}

const matcher = (path) => new RegExp(`^${path.split(/(\*|:[A-Za-z]\w*)/).map((part) =>
  part === '*' ? '.*' : part.startsWith(':') ? '[^/]+' : part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('')}$`)

// Every value each header gets on this path: name (lower case) -> list of values.
export function headersFor(rules, pathname) {
  const out = new Map()
  for (const rule of rules) {
    if (!matcher(rule.path).test(pathname)) continue
    for (const name of rule.detach) out.delete(name)
    for (const [name, value] of rule.set) out.set(name, [...(out.get(name) ?? []), value])
  }
  return out
}
