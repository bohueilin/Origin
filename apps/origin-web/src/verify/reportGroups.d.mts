// Types for reportGroups.mjs.
import type { ReportLine } from './detect.mjs'

export const GROUP_TITLES: { checked: string; notes: string }
export function groupReport(report: { lines: ReportLine[] }): { open: ReportLine[]; checked: ReportLine[]; notes: ReportLine[] }
