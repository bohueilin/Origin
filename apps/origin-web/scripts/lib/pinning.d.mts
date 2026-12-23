// Types for pinning.mjs, which vite.config.ts and the tests import.
export function releaseCommit(summary: { source?: string; commit?: string } | null | undefined): string | null
export function pinDocs(html: string, commit: string): string
export function unpinned(files: Array<{ name: string; text: string }>, commit: string): string[]
