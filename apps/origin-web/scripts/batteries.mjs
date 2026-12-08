// The two synthetic request batteries as files: for each, the exact canonical() bytes its
// environment digest hashes (UTF-8, no trailing newline), and an index.json describing them.
// Written to dist/batteries/ only when ORIGIN_PUBLISH_BATTERIES=1 (default off): where and whether
// they are served waits for the owner. Nothing here is written under public/.
//
//   ORIGIN_PUBLISH_BATTERIES=1 node scripts/batteries.mjs [outDir]   (default dist/batteries)
import { createHash } from 'node:crypto'
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { canonical } from '@origin/evidence/env-evidence'
import { SUPPORT_VERSIONS, supportBatteryInput } from '@origin/verifier-core/supportGym'
import { IAM_VERSIONS, iamBatteryInput } from '@origin/verifier-core/iamGym'

const BATTERIES = {
  'support-gym-v1': { input: supportBatteryInput, oracle_version: SUPPORT_VERSIONS.verifier_version, source: 'packages/verifier-core/supportGym.mjs' },
  'iam-gym-v1': { input: iamBatteryInput, oracle_version: IAM_VERSIONS.verifier_version, source: 'packages/verifier-core/iamGym.mjs' },
}
export const BATTERY_IDS = Object.keys(BATTERIES)

/** The battery's bytes: canonical() of the object its environment digest hashes. */
export const batteryBytes = (id) => Buffer.from(canonical(BATTERIES[id].input()), 'utf8')

/** The index entry for each battery. */
export function batteryIndex() {
  return BATTERY_IDS.map((id) => {
    const input = BATTERIES[id].input()
    const bytes = batteryBytes(id)
    return {
      id, version: input.version, oracle_version: BATTERIES[id].oracle_version, request_count: input.tasks.length,
      bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'), source: BATTERIES[id].source,
      label: 'synthetic; written by Origin; not customer data',
    }
  })
}

export function writeBatteries(dir) {
  mkdirSync(dir, { recursive: true })
  for (const id of BATTERY_IDS) writeFileSync(join(dir, `${id}.json`), batteryBytes(id))
  writeFileSync(join(dir, 'index.json'), JSON.stringify(batteryIndex(), null, 2) + '\n')
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url) && process.env.ORIGIN_PUBLISH_BATTERIES === '1') {
  writeBatteries(resolve(process.argv[2] ?? resolve(dirname(fileURLToPath(import.meta.url)), '../dist/batteries')))
}
