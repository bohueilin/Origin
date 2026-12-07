// Types for verdictTerms.mjs (plain ESM, shared with the Node CLI and the table generator).
import type { ArtifactKind } from '../../src/verify/detect.mjs'

export const VERDICTS: Array<{ verdict: string; exit: number; meaning: string }>
export const OTHER_EXITS: Array<{ exit: number; when: string }>
export const FORMATS: Array<{ kind: Exclude<ArtifactKind, 'unknown'>; unsigned?: true; what: string }>
