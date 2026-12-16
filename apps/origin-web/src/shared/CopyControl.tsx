import { useEffect, useRef, useState } from 'react'
import { copyText } from './copy'

export const COPY_UNAVAILABLE = 'Copy unavailable: select the text'

interface CopyControlProps {
  label: string
  text: string
  /** Shown on the button, and said in the status region, for 2 s after a copy. */
  copiedLabel?: string
  disabled?: boolean
}

/**
 * A secondary button that copies `text`. It says it copied only when the clipboard write
 * succeeded; otherwise it shows the text in a selected, read-only field to copy by hand.
 */
export function CopyControl({ label, text, copiedLabel = 'Copied ✓', disabled }: CopyControlProps) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle')
  const [shown, setShown] = useState('')
  // Counts failed presses, so a second failure focuses and selects the field again.
  const [failures, setFailures] = useState(0)
  const field = useRef<HTMLTextAreaElement>(null)
  const timer = useRef(0)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  useEffect(() => {
    if (state !== 'failed') return
    field.current?.focus()
    field.current?.select()
  }, [state, shown, failures])

  const press = async () => {
    const result = await copyText(text)
    window.clearTimeout(timer.current)
    if (result === 'copied') {
      setState('copied')
      timer.current = window.setTimeout(() => setState('idle'), 2000)
    } else {
      setShown(text)
      setState('failed')
      setFailures((n) => n + 1)
    }
  }

  return (
    <>
      <button type="button" className="btn btn--ghost btn--sm copy-control" onClick={() => void press()} disabled={disabled}>
        {/* Both labels share one grid cell, so the button keeps the wider one's width. */}
        <span className={state === 'copied' ? 'is-off' : undefined}>{label}</span>
        <span className={state === 'copied' ? undefined : 'is-off'}>{copiedLabel}</span>
      </button>
      {/* A polite live region, not role="status": the result cards keep one status region each. */}
      <span className="sr-only" aria-live="polite" aria-atomic="true">{state === 'copied' ? copiedLabel : state === 'failed' ? COPY_UNAVAILABLE : ''}</span>
      {state === 'failed' ? (
        <label className="copy-fallback">
          {COPY_UNAVAILABLE}
          <textarea ref={field} readOnly rows={Math.min(6, shown.split('\n').length + 1)} spellCheck={false} value={shown} />
        </label>
      ) : null}
    </>
  )
}
