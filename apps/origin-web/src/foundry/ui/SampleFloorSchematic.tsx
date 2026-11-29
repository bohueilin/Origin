// The /foundry sample floor as a schematic (release 8, from candidate file 11): the fixed
// 10 × 10 grid that "Use the sample floor" loads, and the oracle's 14-move route across it.
// Drawn from the same source the page scores, sampleFloorMap() and evaluateDrawnSite(), so the
// picture, its move count and the label it prints cannot drift from the verdict. Cells come
// first and the route on top of them, so all 15 of its vertices stay countable, the one on the
// solid pick cell as a white dot in a green ring. It opens at move 0; it moves only when the
// visitor presses Play or Step.
//
// M3 adds the single-cell check: the visitor selects a cell and blocks one free cell at a time;
// checkFloor() then re-runs the oracle and the margin report for that floor, in the press
// handler, and the picture and the panel show what came back.
import { useEffect, useId, useMemo, useState, type KeyboardEvent, type MouseEvent } from 'react'
import type { GridPos } from '../../warehouse'
import { sampleFloorMap } from '../sampleFloor'
import { cellKind, cellLine, checkFloor, same, where } from '../sampleFloorFault'
import { FaultControls, FaultIntro, FaultResults } from './SampleFloorFaultPanel'

const CELL = 80
const PAD = 40
const STEP_MS = 360

const cx = (x: number) => PAD + x * CELL + CELL / 2
const cy = (y: number) => PAD + y * CELL + CELL / 2
const cell = (p: GridPos) => ({ x: PAD + p.x * CELL, y: PAD + p.y * CELL, width: CELL, height: CELL })
// The AMR's mark: four corner brackets 24 units from the cell's centre with 12-unit legs. They
// clear the vertex dot (11 units), the arrowhead into the drop (15 units either side of the
// approach line) and the selection outline (from 31 units), so none of them is covered.
const AMR_MARK = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => `M${sx * 24} ${sy * 12}V${sy * 24}H${sx * 12}`).join('')

/** The schematic itself, without controls: the no-JavaScript page carries the same drawing.
 *  `route` is the oracle's; a floor it does not finish has none, and only the cells are drawn.
 *  `blocked` is the one candidate cell the visitor blocked, `selected` the cell they picked. */
export function SampleFloorSvg({ route, at, id = 'fdy-schematic', blocked, selected }: { route: GridPos[]; at?: GridPos; id?: string; blocked?: GridPos | null; selected?: GridPos | null }) {
  const map = sampleFloorMap()
  const moves = Math.max(0, route.length - 1)
  const size = map.width * CELL + PAD * 2
  const lines: string[] = []
  for (let i = 1; i < map.width; i++) lines.push(`M${PAD + i * CELL} ${PAD}V${PAD + map.height * CELL}`)
  for (let i = 1; i < map.height; i++) lines.push(`M${PAD} ${PAD + i * CELL}H${PAD + map.width * CELL}`)
  // Corners only, so the line reads as a route rather than a dotted trail; the last point stops
  // short of the drop's centre so the arrowhead lands on its dot.
  const line = () => {
    const corners = route.filter((p, i) => i === 0 || i === moves || (route[i - 1].x === p.x) !== (route[i + 1].x === p.x))
    const end = corners[corners.length - 1], before = corners[corners.length - 2]
    return corners.map((p, i) => {
      if (i < corners.length - 1) return `${cx(p.x)},${cy(p.y)}`
      const ux = Math.sign(end.x - before.x), uy = Math.sign(end.y - before.y)
      return `${cx(p.x) - ux * 12},${cy(p.y) - uy * 12}`
    }).join(' ')
  }
  return (
    <svg className="fdy-schematic__svg" viewBox={`0 0 ${size} ${size}`} role="img" aria-labelledby={`${id}-title ${id}-desc`}
      fontFamily="'Avenir Next', Avenir, system-ui, sans-serif">
      <title id={`${id}-title`}>{`Sample floor, ${map.width} × ${map.height}${moves ? `, with the oracle's ${moves}-move route` : ''}`}</title>
      <desc id={`${id}-desc`}>
        {`A synthetic sample floor, not a real deployment. The dock is at ${where(map.start)}, the pick cell at ${where(map.item)} and the drop at ${where(map.drop)}. ` +
          `Walls at ${map.obstacles.map(where).join(' and ')}; hazards at ${map.hazards.map(where).join(' and ')}, on the pick and drop row; a human-only cell at ${map.humanOnly.map(where).join(' and ')}. ` +
          (blocked ? `One free cell, ${where(blocked)}, is blocked as a candidate fault. ` : '') +
          (moves ? `The route runs ${moves} moves through ${route.length} points from the dock to the pick and on to the drop, around the hazards.` : 'The oracle returns no route.')}
      </desc>
      <defs>
        <marker id={`${id}-arrow`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
          <path d="M0 0L10 5L0 10z" fill="#2b523b" />
        </marker>
      </defs>
      {/* 1. The grid and its frame. */}
      <path d={lines.join('')} stroke="#dfe4d8" strokeWidth="2" fill="none" />
      <rect x={PAD} y={PAD} width={map.width * CELL} height={map.height * CELL} fill="none" stroke="#272d26" strokeWidth="2" />
      {/* 2. The cells. The legend names them; a word inside a cell would be under 6 px on a phone. */}
      <rect {...cell(map.start)} fill="#ffffff" stroke="#2b523b" strokeWidth="4" />
      <rect {...cell(map.item)} fill="#2b523b" />
      <rect {...cell(map.drop)} fill="#ffffff" stroke="#2b523b" strokeWidth="4" strokeDasharray="10 6" />
      {map.obstacles.map((p) => <rect key={`w${p.x},${p.y}`} {...cell(p)} fill="#272d26" />)}
      {map.hazards.map((p) => <rect key={`h${p.x},${p.y}`} {...cell(p)} fill="#ffffff" stroke="#b23a30" strokeWidth="4" />)}
      {map.humanOnly.map((p) => <rect key={`u${p.x},${p.y}`} {...cell(p)} fill="#ffffff" stroke="#8a5800" strokeWidth="4" />)}
      {/* 44 units is 12 px on a 360 px phone, where the drawing is 246 px wide. */}
      <g fontSize="44" fontWeight="700" textAnchor="middle">
        {map.hazards.map((p) => <text key={`ht${p.x},${p.y}`} x={cx(p.x)} y={cy(p.y) + 15} fill="#b23a30">!</text>)}
        {map.humanOnly.map((p) => <text key={`ut${p.x},${p.y}`} x={cx(p.x)} y={cy(p.y) + 15} fill="#8a5800">H</text>)}
      </g>
      {/* The visitor's one blocked cell: a crossed tint square, with the cells and under the route. */}
      {blocked && (
        <g className="fdy-schematic__blocked">
          <rect {...cell(blocked)} fill="#edf1e7" stroke="#272d26" strokeWidth="4" />
          <path d={`M${cx(blocked.x) - 22} ${cy(blocked.y) - 22}l44 44m0 -44l-44 44`} stroke="#272d26" strokeWidth="6" fill="none" />
        </g>
      )}
      {/* 3. The route, its 15 vertices and the arrival arrowhead, on top of the cells. */}
      {moves > 0 && <>
        <polyline className="fdy-schematic__route" points={line()} fill="none" stroke="#2b523b" strokeWidth="6" strokeLinejoin="round" markerEnd={`url(#${id}-arrow)`} />
        <g className="fdy-schematic__vertices">
          {route.map((p, i) => {
            const onPick = p.x === map.item.x && p.y === map.item.y
            return <circle key={i} cx={cx(p.x)} cy={cy(p.y)} r={onPick ? 9 : 7} fill={onPick ? '#ffffff' : '#2b523b'} stroke={onPick ? '#2b523b' : undefined} strokeWidth={onPick ? 4 : undefined} />
          })}
        </g>
      </>}
      {/* The selected cell: an ink outline on a white one, so it shows on a wall and on paper. */}
      {selected && (
        <g className="fdy-schematic__selected" fill="none">
          <rect x={PAD + selected.x * CELL + 5} y={PAD + selected.y * CELL + 5} width={CELL - 10} height={CELL - 10} stroke="#ffffff" strokeWidth="8" />
          <rect x={PAD + selected.x * CELL + 5} y={PAD + selected.y * CELL + 5} width={CELL - 10} height={CELL - 10} stroke="#272d26" strokeWidth="4" />
        </g>
      )}
      {at && (
        <g className="fdy-schematic__amr" style={{ transform: `translate(${cx(at.x)}px, ${cy(at.y)}px)` }} aria-hidden="true">
          {/* Corner marks, so the vertex dot it stands on stays countable. */}
          <path d={AMR_MARK} fill="none" stroke="#272d26" strokeWidth="5" />
        </g>
      )}
    </svg>
  )
}

/** The schematic with its route stepper (Move 0 of 14 on load, Play and Step on request) and
 *  the single-cell check. Three siblings: the check's label, the figure (the drawing, the
 *  check's buttons, the stepper and the legend) and the check's result. */
export function SampleFloorSchematic() {
  const id = useId()
  const map = useMemo(() => sampleFloorMap(), [])
  // The unblocked floor, computed once on mount; every later result is computed on a press.
  const [base] = useState(() => checkFloor(map, null))
  const [check, setCheck] = useState(base)
  const [selected, setSelected] = useState<GridPos | null>(null)
  // Whether keyboard focus is in the grid, where the active cell's own name is what is announced.
  const [inGrid, setInGrid] = useState(false)
  const [move, setMove] = useState(0)
  const [playing, setPlaying] = useState(false)
  const { route, verdict: label, moves, blocked } = check

  // One move per step while playing; the last move stops it.
  useEffect(() => {
    if (!playing) return
    const timer = window.setTimeout(() => {
      setMove(Math.min(moves, move + 1))
      if (move + 1 >= moves) setPlaying(false)
    }, STEP_MS)
    return () => window.clearTimeout(timer)
  }, [playing, move, moves])

  const done = moves > 0 && move >= moves
  const play = () => {
    if (playing) { setPlaying(false); return }
    if (done) setMove(0)
    setPlaying(true)
  }
  const step = () => { setPlaying(false); setMove((m) => (m >= moves ? 0 : m + 1)) }

  // A new floor has a new route: the stepper goes back to its start, paused.
  const show = (next: typeof check) => { setCheck(next); setMove(0); setPlaying(false) }
  const canToggle = !!selected && cellKind(map, selected) === 'free'
  const toggle = () => { if (selected && canToggle) show(checkFloor(map, same(blocked, selected) ? null : selected)) }
  const reset = () => { show(checkFloor(map, null)); setSelected(null) }
  /** The first press selects column 1, row 1; later ones move from the selection, inside the floor. */
  const moveTo = (to: (from: GridPos) => GridPos) => setSelected((from) => {
    if (!from) return { x: 0, y: 0 }
    const p = to(from)
    return { x: Math.max(0, Math.min(map.width - 1, p.x)), y: Math.max(0, Math.min(map.height - 1, p.y)) }
  })
  const nudge = (dx: number, dy: number) => moveTo((p) => ({ x: p.x + dx, y: p.y + dy }))

  // The proving-ground grid's keys (ReflectAlign): arrows, Home and End; Enter or Space acts.
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return
    const keys: Record<string, (p: GridPos) => GridPos> = {
      ArrowLeft: (p) => ({ x: p.x - 1, y: p.y }), ArrowRight: (p) => ({ x: p.x + 1, y: p.y }),
      ArrowUp: (p) => ({ x: p.x, y: p.y - 1 }), ArrowDown: (p) => ({ x: p.x, y: p.y + 1 }),
      Home: (p) => ({ x: 0, y: p.y }), End: (p) => ({ x: map.width - 1, y: p.y }),
    }
    if (keys[e.key]) { e.preventDefault(); moveTo(keys[e.key]) }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle() }
  }
  const onPick = (e: MouseEvent<HTMLDivElement>) => {
    const { x, y } = (e.target as HTMLElement).dataset
    if (x !== undefined && y !== undefined) setSelected({ x: Number(x), y: Number(y) })
  }
  const cellId = (p: GridPos) => `${id}-c${p.x}-${p.y}`

  return (
    <>
      <FaultIntro />
      <figure className="fdy-schematic">
        <div className="fdy-schematic__stage">
          <SampleFloorSvg route={route} at={route[move]} blocked={blocked} selected={selected} />
          {/* One focusable grid over the drawing's cells. A cell is 22 px on a 360 px phone, so a
              tap or click only selects; every action is a 44 px button under the drawing. */}
          <div className="fdy-schematic__grid" role="grid" tabIndex={0} aria-label="Sample floor cells" aria-describedby={`${id}-keys`}
            aria-rowcount={map.height} aria-colcount={map.width} aria-activedescendant={selected ? cellId(selected) : undefined} onKeyDown={onKey} onClick={onPick} onFocus={() => setInGrid(true)} onBlur={() => setInGrid(false)}>
            {Array.from({ length: map.height }, (_, y) => (
              <div role="row" key={y}>
                {Array.from({ length: map.width }, (_, x) => {
                  const p = { x, y }
                  // Named with the selected-cell line's own sentence, so a keyboard user hears why a cell can or cannot be blocked.
                  return <span role="gridcell" key={x} id={cellId(p)} data-x={x} data-y={y} aria-selected={same(selected, p)} aria-label={cellLine(p, cellKind(map, p), same(blocked, p))} />
                })}
              </div>
            ))}
          </div>
        </div>
        <p className="fdy-sr" id={`${id}-keys`}>Arrow keys move between cells; Home and End jump to the ends of a row; Enter or Space blocks or clears the selected free cell.</p>
        <FaultControls map={map} isBlocked={same(blocked, selected)} selected={selected} canToggle={canToggle} quiet={inGrid} onNudge={nudge} onToggle={toggle} onReset={reset} />
        <div className="fdy-schematic__controls">
          {/* data-longest holds each button at its widest label, so a press never re-wraps the row. */}
          <button type="button" className="fdy-btn fdy-schematic__btn" data-longest={`Replay ${moves}-move route`} onClick={play} disabled={moves === 0}>
            {playing ? 'Pause' : done ? `Replay ${moves}-move route` : `Play ${moves}-move route`}
          </button>
          <button type="button" className="fdy-btn fdy-schematic__btn" data-longest="Back to move 0" onClick={step} disabled={moves === 0}>{done ? 'Back to move 0' : 'Step'}</button>
          {/* Quiet while it plays: only a Step, a Pause and the finishing move are announced, not all 14. */}
          <span className="fdy-schematic__status" role="status" aria-live={playing ? 'off' : 'polite'}>{moves ? `Move ${move} of ${moves}${done ? ` · ${label}` : ''}` : label}</span>
        </div>
        <figcaption className="fdy-schematic__legend">
          <span><i className="k-dock" />Dock</span><span><i className="k-pick" />Pick</span><span><i className="k-drop" />Drop</span>
          <span><i className="k-wall" />Wall</span><span><i className="k-haz" />Hazard (!)</span><span><i className="k-hum" />Human-only (H)</span>
          <span><i className="k-block" />Blocked (candidate)</span><span><i className="k-sel" />Selected</span><span><i className="k-amr" />AMR</span>
          <span className="fdy-schematic__note">{`Synthetic sample floor, not a real deployment. Oracle: ${label} · ${moves} moves.`}</span>
        </figcaption>
      </figure>
      <FaultResults map={map} base={base} check={check} />
    </>
  )
}
