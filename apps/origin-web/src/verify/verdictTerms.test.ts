import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { supportBatteryInput } from '@origin/verifier-core/supportGym'
import { iamBatteryInput } from '@origin/verifier-core/iamGym'
import { VerifyPage } from './VerifyPage'
import { OTHER_EXITS, VERDICTS } from '../../scripts/lib/verdictTerms.mjs'

// One list of verdicts across the four surfaces scripts/lib/verdictTerms.mjs feeds: /verify's verdict guide (rendered),
// the format page and /docs (their generated tables, read) and the terminal help (run). Each must
// state the module's verdict words and meanings, the exit codes where it shows them, and no battery
// size other than the batteries' own.
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')
const text = (html: string) => html.replace(/<[^>]+>/g, '').replace(/&#x27;|&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').trim()

type Row = { verdict: string; exit?: string; meaning: string }
const MODULE: Row[] = [
  ...VERDICTS.map((v) => ({ verdict: v.verdict, exit: String(v.exit), meaning: v.meaning })),
  ...OTHER_EXITS.map((o) => ({ verdict: '', exit: String(o.exit), meaning: o.when })),
]

const page = renderToStaticMarkup(createElement(VerifyPage))
const formatPage = read('../../../../docs/RECORD_FORMAT.md')
const docs = read('../../docs.html')
const help = execFileSync(process.execPath, [fileURLToPath(new URL('../../scripts/verify-record.mjs', import.meta.url)), '--help'], { encoding: 'utf8' })

const surfaces: Record<string, { rows: Row[]; prose: string }> = {
  '/verify guide': {
    rows: [...(page.match(/<dl class="vfy-guide__verdicts">([\s\S]*?)<\/dl>/)?.[1] ?? '').matchAll(/<dt>([\s\S]*?)<\/dt><dd>([\s\S]*?)<\/dd>/g)]
      .map(([, verdict, meaning]) => ({ verdict: text(verdict), meaning: text(meaning) })),
    prose: text(page),
  },
  'format page': {
    rows: [...(formatPage.match(/<!-- generated:verdicts start[^>]*-->\n([\s\S]*?)\n<!-- generated:verdicts end -->/)?.[1] ?? '').split('\n').slice(2)]
      .map((line) => line.split(' | ').map((cell) => cell.replace(/^\| ?| ?\|$/g, '')))
      .map(([verdict, exit, meaning]) => ({ verdict, exit, meaning })),
    prose: formatPage,
  },
  '/docs': {
    rows: [...(docs.match(/<!-- generated:verdicts start[^>]*-->\n([\s\S]*?)<!-- generated:verdicts end -->/)?.[1] ?? '').matchAll(/<tr><td>(.*?)<\/td><td>(.*?)<\/td><td>(.*?)<\/td><\/tr>/g)]
      .map(([, verdict, exit, meaning]) => ({ verdict: text(verdict), exit: text(exit), meaning: text(meaning) })),
    prose: text(docs),
  },
  'terminal help': {
    rows: [...(help.split('Exit codes and verdicts (scripts/lib/verdictTerms.mjs):\n')[1] ?? '').split('\n\n')[0].split('\n')]
      .map((line) => line.match(/^ {2}(\d+) +(?:(VALID|UNTRUSTED|VOID|NOT VERIFIABLE|UNRECOGNIZED): )?(.*)$/))
      .map((m) => ({ verdict: m?.[2] ?? '', exit: m?.[1], meaning: m?.[3] ?? '' })),
    prose: help,
  },
}

describe('one list of verdicts, meanings and exit codes on every surface', () => {
  it('/verify\'s guide shows every verdict word and meaning from the module, in its order', () => {
    expect(surfaces['/verify guide'].rows).toEqual(VERDICTS.map((v) => ({ verdict: v.verdict, meaning: v.meaning })))
  })

  it.each(['format page', '/docs', 'terminal help'])('%s shows the module\'s verdicts, meanings and exit codes, row for row', (name) => {
    expect(surfaces[name].rows).toEqual(MODULE)
  })

  it('finds 0 differences between any two surfaces on a verdict\'s meaning or exit code', () => {
    const differences: string[] = []
    for (const { verdict, exit, meaning } of MODULE.filter((row) => row.verdict)) {
      for (const [name, { rows }] of Object.entries(surfaces)) {
        const row = rows.find((r) => r.verdict === verdict)
        if (!row) differences.push(`${name}: no ${verdict}`)
        else if (row.meaning !== meaning || (row.exit !== undefined && row.exit !== exit)) differences.push(`${name}: ${verdict}`)
      }
    }
    expect(differences).toEqual([])
  })

  it('names no battery size other than the batteries\' 12 requests', () => {
    const sizes = [supportBatteryInput().tasks.length, iamBatteryInput().tasks.length]
    expect(sizes).toEqual([12, 12])
    const stated = Object.entries(surfaces).flatMap(([name, { prose }]) =>
      [...prose.matchAll(/\b(\d+) (?:synthetic )?requests\b/g)].map(([phrase, n]) => ({ name, phrase, n: Number(n) })))
    expect(stated.length).toBeGreaterThan(0)
    expect(stated.filter(({ n }) => n !== 12)).toEqual([])
  })
})
