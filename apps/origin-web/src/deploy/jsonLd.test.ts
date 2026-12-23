import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

// Structured data says no more than the pages do: no served page's JSON-LD claims the
// product runs on any cloud or model provider.
const root = resolve(__dirname, '../..')
const pages = readdirSync(root).filter((name) => name.endsWith('.html'))

describe('served JSON-LD', () => {
  it('parses and makes no vendor-neutral claim', () => {
    let blocks = 0
    for (const page of pages) {
      const html = readFileSync(resolve(root, page), 'utf8')
      for (const [, body] of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
        blocks += 1
        expect(() => JSON.parse(body), page).not.toThrow()
        expect(body, page).not.toMatch(/vendor-neutral|any cloud|model provider/i)
      }
    }
    expect(blocks).toBeGreaterThan(0)
  })
})
