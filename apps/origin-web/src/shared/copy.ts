export type CopyResult = 'copied' | 'failed'

/**
 * Writes `text` to the clipboard and says whether it did. A missing Clipboard API, a synchronous
 * throw and a rejected write all return 'failed', so a caller never reports a copy that did not
 * happen.
 */
export async function copyText(text: string): Promise<CopyResult> {
  try {
    await navigator.clipboard.writeText(text)
    return 'copied'
  } catch {
    return 'failed'
  }
}
