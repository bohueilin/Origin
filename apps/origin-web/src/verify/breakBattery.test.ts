import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { NotVerifiable, parseArtifact, verifyArtifact, type VerifyReport } from './detect.mjs'
import { MAX_VERIFY_BYTES, tooLargeMessage } from './siteRecordSize.mjs'

// Release 8, T2B1.2: the break battery through the page logic, as /verify runs it (the size limit,
// then the intake, then the verifier). scripts/verify-record.test.mjs runs the same files through
// the CLI; both must match manifest.json.
const BREAK = join(__dirname, 'fixtures/break')
const manifest = JSON.parse(readFileSync(join(BREAK, 'manifest.json'), 'utf8')) as {
  fixtures: Array<{ file: string; now: string; strict?: boolean; accept_untrusted?: boolean; verdict: string; first_failed: string | null }>
}

async function pageVerdict(text: string, now: string): Promise<{ verdict: string; firstFailed: string | null; message?: string }> {
  const bytes = new TextEncoder().encode(text).length
  if (bytes > MAX_VERIFY_BYTES) return { verdict: 'NOT VERIFIABLE', firstFailed: null, message: tooLargeMessage(bytes) }
  const parsed = parseArtifact(text)
  if (!parsed.ok) return { verdict: 'NOT VERIFIABLE', firstFailed: null, message: parsed.error }
  try {
    const report: VerifyReport = await verifyArtifact(parsed.value, { now, clockName: 'the --now time' })
    return { verdict: report.verdict, firstFailed: report.failed?.check ?? report.lines.find((line) => line.tone === 'bad')?.label ?? null }
  } catch (e) {
    if (e instanceof NotVerifiable) return { verdict: 'NOT VERIFIABLE', firstFailed: null, message: e.message }
    throw e
  }
}

describe('the break battery through the page logic', () => {
  it.each(manifest.fixtures.filter((f) => !f.strict && !f.accept_untrusted).map((f) => [`${f.file} at ${f.now}`, f] as const))('%s', async (_, entry) => {
    const started = performance.now()
    const got = await pageVerdict(readFileSync(join(BREAK, entry.file), 'utf8'), entry.now)
    expect([got.verdict, got.firstFailed]).toEqual([entry.verdict, entry.first_failed])
    // Inputs made to break the verifier: never intact, never slow.
    if (/proto|deep|jwk|oversize|empty|not-json|array|unknown/.test(entry.file)) {
      expect(['VALID', 'UNTRUSTED']).not.toContain(got.verdict)
      expect(performance.now() - started).toBeLessThan(2000)
    }
  })

  it('refuses the 262,145-byte input with the page\'s size sentence', async () => {
    const got = await pageVerdict(readFileSync(join(BREAK, 'oversize-262145-bytes.json'), 'utf8'), manifest.fixtures[0].now)
    expect(got.message).toBe(tooLargeMessage(262145))
  })
})
