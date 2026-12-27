import { parseArgs } from 'node:util'

// Each option has one meaning and one value. In particular, an appended argument must never
// silently replace the hash, signer, output directory or limit the operator already supplied.
export function parseOptions(options) {
  const args = parseArgs({ options, allowPositionals: true, tokens: true })
  const seen = new Set()
  for (const token of args.tokens) {
    if (token.kind !== 'option') continue
    if (seen.has(token.name)) throw new Error(`--${token.name} was supplied more than once`)
    seen.add(token.name)
  }
  return args
}

// Retain line boundaries chosen by the reporter. Names and error details may come from a file.
export const consoleText = (text) => text.replace(/[\x00-\x1f\x7f-\x9f\u2028\u2029\u202a-\u202e\u2066-\u2069]/gu,
  (character) => '\\u' + character.charCodeAt(0).toString(16).padStart(4, '0'))
