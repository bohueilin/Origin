import { Fragment } from 'react'

/** A command, or the line it prints, that wraps only at a space or right after a slash. Without
 * this a phone broke it inside a word or an option ("origin-" / "web", "-" / "-check"). The text
 * a reader selects and copies is unchanged: <wbr> adds no characters. */
export function CommandText({ text }: { text: string }) {
  return (
    <>
      {text.split(' ').map((word, w) => (
        <Fragment key={w}>
          {w > 0 && ' '}
          {word.split(/(?<=\/)/).map((part, p) => (
            <Fragment key={p}>
              {p > 0 && <wbr />}
              <span style={{ whiteSpace: 'nowrap' }}>{part}</span>
            </Fragment>
          ))}
        </Fragment>
      ))}
    </>
  )
}
