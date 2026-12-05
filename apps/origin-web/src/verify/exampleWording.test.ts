import { describe, expect, it } from 'vitest'
import { verifyArtifact } from './detect.mjs'
import { exampleKinds, makeExample } from './examples.mjs'

// Release 8, M9 (W02): no /verify example report calls a configuration "certified" (Origin
// certifies nothing) or "bound" (the M11.5 wording the owner replaced).
describe('/verify example reports', () => {
  for (const kind of exampleKinds) {
    it(`${kind}: no "certified" and no "bound configuration"`, async () => {
      const text = JSON.stringify(await verifyArtifact(await makeExample(kind)))
      expect(text).not.toMatch(/certified/i)
      expect(text).not.toContain('bound configuration')
    })
  }

  it('the credential example, checked against its live config, states what the check compares', async () => {
    const credential = (await makeExample('credential')) as { agent_config: unknown }
    const text = JSON.stringify(await verifyArtifact({ credential, liveConfig: credential.agent_config }))
    expect(text).not.toMatch(/certified/i)
    expect(text).toContain("the supplied agent config matches the credential's config_digest")
  })
})
