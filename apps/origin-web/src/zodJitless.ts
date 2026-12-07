// Imported before @insforge/sdk (see src/insforge.ts). The SDK's schema library probes for eval with
// Function('') when it loads; under the strict script policy that probe is blocked and reported as a
// policy violation. Jitless mode skips the probe and parses the same way, without compiled code.
const g = globalThis as { __zod_globalConfig?: { jitless?: boolean } }
g.__zod_globalConfig ??= {} // zod keeps this object when it loads: set the flag on it, never replace it
g.__zod_globalConfig.jitless = true
