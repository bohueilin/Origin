// The /foundry single-cell check's parts (release 8, M3): its label, the buttons that act on the
// selected cell with a line naming that cell (under the drawing, so the selection stays in sight
// on a phone), and what checkFloor() returned for the floor as it stands. Nothing here computes
// a result; the numbers and the verdict word are read from `check`, which SampleFloorSchematic
// fills on load for the unblocked floor and in its press handlers for a blocked one.
import type { ReactNode } from 'react'
import type { GridPos } from '../../warehouse'
import type { DescriptiveSiteMap } from '../../workflowDraft'
import { CELL_KINDS, cellKind, cellLine, where, type FloorCheck } from '../sampleFloorFault'

const NONE = 'No cell selected. Tap a cell on the drawing, or press an arrow button.'

const cells = (n: number) => `${n} free cell${n === 1 ? '' : 's'}`
const routeText = (c: FloorCheck) => (c.verdict !== 'finish' ? 'no route' : `${c.moves} moves${c.blocked ? (c.routeChanged ? ', on a different path from the unblocked floor' : ', on the same path as the unblocked floor') : ''}`)
const verdictText = (c: FloorCheck) => (!c.blocked ? c.verdict : c.verdict === 'finish' ? 'finish, so this cell is not a chokepoint' : `${c.verdict}, so this cell is a chokepoint`)
const sweepText = (c: FloorCheck) => (c.margin.verdict !== 'finish' ? 'not swept: the verdict is not finish'
  : `${c.margin.criticalCells.length} of ${c.blocked ? `the other ${c.margin.sweptCells}` : c.margin.sweptCells} free cells flip the verdict when blocked ${c.blocked ? 'as well' : 'alone'}`)
const marginValue = (m: FloorCheck['margin']) => (m.disconnectionMargin === null ? 'no set of free cells can sever the route' : cells(m.disconnectionMargin))
const marginText = (c: FloorCheck, base: FloorCheck) => (c.blocked ? `${marginValue(c.margin)}; with no cell blocked, ${marginValue(base.margin)}` : marginValue(c.margin))

/** Holds its box at the tallest of `sizes`, so text that changes never moves what is below it.
 *  Each size is an empty element whose words CSS draws, unseen, from data-size in the same grid
 *  cell (as the buttons' data-longest does). The words are layout only: they are never text in
 *  the page, so nothing that reads the page finds a result the modules did not return. */
function Reserve({ sizes, className, children }: { sizes: string[]; className?: string; children: ReactNode }) {
  return (
    <span className={`fdy-reserve ${className ?? ''}`}>
      {sizes.map((s, i) => <span key={i} className="fdy-reserve__ghost" aria-hidden="true" data-size={s} />)}
      {children}
    </span>
  )
}

/** The check's name and what it is, ahead of the drawing. */
export function FaultIntro() {
  return (
    <div className="fdy-fault fdy-fault--intro">
      <h3 className="fdy-fault__label">Single-cell check</h3>
      <p className="fdy-fault__what">In-browser single-cell fault and disconnection-margin check on the fixed 10 × 10 sample floor. Select a cell, then block it: one candidate cell at a time. The unblocked floor is computed in this tab when the page loads; each blocked floor is computed when you press.</p>
    </div>
  )
}

/** The buttons, every one at least 44 × 44, and the line that names the selected cell.
 *  `quiet` is set while keyboard focus is inside the grid: there the moving active cell is
 *  announced by its own name (the same sentence), so the line must not announce it a second time. */
export function FaultControls({ map, isBlocked, selected, canToggle, quiet, onNudge, onToggle, onReset }: {
  map: DescriptiveSiteMap; isBlocked: boolean; selected: GridPos | null; canToggle: boolean; quiet: boolean
  onNudge: (dx: number, dy: number) => void; onToggle: () => void; onReset: () => void
}) {
  // Layout only: every form of the line, with a two-digit column and row, so it keeps one height.
  const far = { x: map.width - 1, y: map.height - 1 }
  const readouts = [NONE, cellLine(far, 'free', true), ...CELL_KINDS.map((k) => cellLine(far, k, false))]
  const nudges: [string, string, number, number, boolean][] = [
    ['←', 'Select the cell to the left', -1, 0, !!selected && selected.x === 0],
    ['↑', 'Select the cell above', 0, -1, !!selected && selected.y === 0],
    ['↓', 'Select the cell below', 0, 1, !!selected && selected.y === map.height - 1],
    ['→', 'Select the cell to the right', 1, 0, !!selected && selected.x === map.width - 1],
  ]
  return (
    <>
      <div className="fdy-fault__controls" role="group" aria-label="Single-cell check">
        {/* aria-disabled, not disabled: a button keeps keyboard focus when it has nothing to do. */}
        <div className="fdy-fault__nudge" role="group" aria-label="Move the selection">
          {nudges.map(([glyph, name, dx, dy, edge]) => (
            <button type="button" key={name} className="fdy-btn fdy-schematic__btn" aria-label={name} aria-disabled={edge || undefined} onClick={() => { if (!edge) onNudge(dx, dy) }}>{glyph}</button>
          ))}
        </div>
        <button type="button" className="fdy-btn fdy-schematic__btn" data-longest="Clear this cell" data-also="Block this cell" aria-disabled={!canToggle || undefined} onClick={onToggle}>{isBlocked ? 'Clear this cell' : 'Block this cell'}</button>
        <button type="button" className="fdy-btn fdy-schematic__btn" onClick={onReset}>Reset floor</button>
      </div>
      {/* aria-atomic: the line is read whole, cell and reason together. */}
      <Reserve sizes={readouts} className="fdy-fault__readout">
        <span role="status" aria-live={quiet ? 'off' : 'polite'} aria-atomic="true">{selected ? cellLine(selected, cellKind(map, selected), isBlocked) : NONE}</span>
      </Reserve>
    </>
  )
}

/** What the modules returned for the floor as drawn. data-blocked names the floor the rows describe. */
export function FaultResults({ map, base, check }: { map: DescriptiveSiteMap; base: FloorCheck; check: FloorCheck }) {
  const { blocked } = check
  // Layout only: the widest form of each row on this floor (a two-digit column and row, a
  // blocked cell, a changed path), so the rows keep one height whatever is shown.
  const wide: FloorCheck = { ...base, blocked: { x: map.width - 1, y: map.height - 1 }, routeChanged: true }
  const rows: [string, (c: FloorCheck) => string][] = [
    ['Blocked cell', (c) => (c.blocked ? where(c.blocked) : 'none')],
    ['Oracle verdict', verdictText],
    ['Route', routeText],
    ['Single-cell sweep', sweepText],
    ['Disconnection margin', (c) => marginText(c, base)],
  ]
  return (
    <section className="fdy-fault fdy-fault--results" aria-label="Single-cell check result" data-blocked={blocked ? `${blocked.x},${blocked.y}` : 'none'}>
      <dl className="fdy-fault__results">
        {rows.map(([name, text]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd><Reserve sizes={[text(base), text(wide)]}><span>{text(check)}</span></Reserve></dd>
          </div>
        ))}
      </dl>
      {/* The rows' own words as one status line, off screen: a press changes the rows after the
          whole figure in reading order, and this is how a screen reader hears the result. */}
      <p className="fdy-sr" role="status">{`${blocked ? `Blocked ${where(blocked)}` : 'No cell blocked'}. ${rows.slice(1).map(([name, text]) => `${name}: ${text(check)}.`).join(' ')}`}</p>
      <p className="fdy-fault__scope">The sweep is exact for one blocked free cell and counts the route's budgets. The margin is the exact minimum cut, budget-blind: an upper bound, not the margin itself. Model: static 4-connected grid with declared budgets, not a claim about any physical site.</p>
    </section>
  )
}
