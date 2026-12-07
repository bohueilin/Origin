// A synchronous Node resolve hook (for module.registerHooks), so scripts/verify-record.mjs runs
// from a plain copy of the repository with no install: it maps @origin/evidence/<x> and
// @origin/verifier-core/<x> to packages/<pkg>/<x>.mjs, found from this file's own location (never
// the current directory). The packages and src/verify/detect.mjs stay byte-identical for the Vite
// build, which resolves them its own way.
const PACKAGES = new URL('../../../../packages/', import.meta.url)
const WORKSPACE = /^@origin\/(evidence|verifier-core)\/([^/]+)$/

export function resolve(specifier, context, next) {
  const match = WORKSPACE.exec(specifier)
  if (!match) return next(specifier, context)
  const url = new URL(`${match[1]}/${match[2]}.mjs`, PACKAGES)
  // A name such as ".." or an encoded slash must not reach a file outside packages/.
  if (!url.href.startsWith(`${PACKAGES.href}${match[1]}/`) || url.href.slice(PACKAGES.href.length + match[1].length + 1).includes('/')) {
    throw new Error(`refused ${specifier}: it resolves outside packages/${match[1]}/`)
  }
  return { url: url.href, shortCircuit: true }
}
