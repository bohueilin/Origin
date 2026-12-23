// Types for reportGroups.mjs.
import type { ArtifactKind, ReportLine } from './detect.mjs'

export const GROUP_TITLES: { checked: string; notes: string }
export function isDigestValue(line: ReportLine): boolean
export function groupReport(report: { lines: ReportLine[] }): { open: ReportLine[]; checked: ReportLine[]; notes: ReportLine[] }
export const FORMAT_NAMES: Record<Exclude<ArtifactKind, 'unknown'>, string>
export const VERDICT_CODES: Partial<Record<ArtifactKind, Array<[number, string]>>>
export function codeWord(kind: ArtifactKind, code: number): string | undefined
export function codeWords(kind: ArtifactKind, code: number): string
export function lineLabel(kind: ArtifactKind, label: string): string
