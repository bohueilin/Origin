// The ink no-entry mark of the page's static figures (the .mk rules in reference-check.html),
// in place of the colour emoji, which renders red. The word beside it carries the meaning.
// Sized in em to the table text, so it stands as tall as the ✓ and △ beside it, on their baseline.
export const OverGrantMark = () => (
  <span className="mk" aria-hidden="true" style={{ verticalAlign: '-0.05em' }}><svg viewBox="0 0 12 12" aria-hidden="true" focusable="false" style={{ width: '0.75em', height: '0.75em' }}><circle cx="6" cy="6" r="5.5" /><rect x="2.5" y="5" width="7" height="2" rx=".5" /></svg></span>
)
