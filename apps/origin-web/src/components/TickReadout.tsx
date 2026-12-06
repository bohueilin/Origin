// The proving-ground tick readout (release 8, M3): the state the view above it is drawing, as
// text that can be selected and copied. Each view renders this from its own plan and the tick
// it has drawn, so the words and the picture come from the same fields. Columns have fixed
// widths and tabular numerals, the table has one row per robot at every tick and no cell wraps,
// and the tick count is held at the width of its last tick, so stepping changes the characters
// and never the layout.
import { cellName, type TickState } from '../proving-ground/tickState'

export function TickReadout({ state, live }: { state: TickState; live: boolean }) {
  const { tick, lastTick, robots, itemsPicked, items } = state
  return (
    <div className="tick-readout" data-tick={tick}>
      {/* Only this line is announced, and only at rest: a playing view would queue one line a tick. */}
      {/* Two parts, so on a phone they stack by a media query and never by how wide the digits are. */}
      <p className="tick-readout__tick" role="status" aria-live={live ? 'polite' : 'off'}>
        <span data-longest={`Tick ${lastTick} of ${lastTick}`}>{`Tick ${tick} of ${lastTick}`}</span><span className="tick-readout__sep"> · </span><span>{`${itemsPicked} of ${items} ${items === 1 ? 'item' : 'items'} picked`}</span>
      </p>
      <table className="tick-readout__robots">
        <caption>Each robot at this tick</caption>
        <thead><tr><th scope="col">Fleet</th><th scope="col">Robot</th><th scope="col">Cell</th><th scope="col">Load</th></tr></thead>
        <tbody>
          {robots.length === 0 && <tr><td colSpan={4}>No robot is placed on this floor.</td></tr>}
          {robots.map((r, i) => (
            <tr key={i}>
              <td>{`F${r.fleet + 1}`}</td><td>{r.code || '—'}</td><td>{cellName(r.cell)}</td><td>{r.carrying ? 'carrying' : 'empty'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {/* A view's note on a robot has a line of its own under the table. It is the same at every
          tick, so nothing that changes with the tick shares a line with it. */}
      {robots.map((r, i) => r.note && <p key={i} className="tick-readout__note">{`F${r.fleet + 1}${r.code ? ` ${r.code}` : ''} · ${r.note}`}</p>)}
      <p className="tick-readout__plan">
        {state.fullyDeconflicted
          ? 'Planner check, whole plan: no two robots share a cell or swap cells at any step.'
          : 'Planner check, whole plan: not confirmed free of shared or swapped cells.'}
        {' '}The playback holds no per-tick collision count and no reward; the oracle scores each robot type once, under 03 · Inspect the result.
      </p>
    </div>
  )
}
