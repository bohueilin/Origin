import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CaptureItem, CaptureManifest } from './captureManifest'
import { parseFloorPlanWithFoundry } from './site-to-gym/parserIntegration'

// T2C6d: the floor-plan parse call is opt-in by build flag. Without the flag (the public build)
// nothing is sent; with it, the image goes to the parse endpoint as before.
const item = { id: 'f1', kind: 'local_file', name: 'floor-plan.png', type: 'image/png', size: 3, role: 'floor_plan', source: 'local_metadata' } satisfies CaptureItem
const file = new File([new Uint8Array([1, 2, 3])], 'floor-plan.png', { type: 'image/png' })
const manifest = { outcome: 'Move totes', description: 'Dock to shelf' } as CaptureManifest

class StubReader {
  result: string | null = null
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  readAsDataURL() { this.result = 'data:image/png;base64,AQID'; this.onload?.() }
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('parseFloorPlanWithFoundry', () => {
  it('sends nothing when the build flag is unset', async () => {
    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)
    vi.stubGlobal('FileReader', StubReader)
    vi.stubEnv('VITE_CAPTURE_BACKEND_CALLS', '')
    const result = await parseFloorPlanWithFoundry(item, file, manifest)
    expect(fetchSpy).not.toHaveBeenCalled()
    expect(result).toMatchObject({ ok: false, method: 'deterministic_fallback', error: 'The floor-plan parser is off on this build, so nothing was sent.' })
  })

  it('posts the image to the parse endpoint when the build flag is 1', async () => {
    const fetchSpy = vi.fn(async () => new Response('{}', { status: 503 }))
    vi.stubGlobal('fetch', fetchSpy)
    vi.stubGlobal('FileReader', StubReader)
    vi.stubEnv('VITE_CAPTURE_BACKEND_CALLS', '1')
    await parseFloorPlanWithFoundry(item, file, manifest)
    expect(fetchSpy).toHaveBeenCalledTimes(1)
    expect(fetchSpy.mock.calls[0]).toEqual(['/api/foundry/parse-floor', expect.objectContaining({ method: 'POST' })])
  })
})
