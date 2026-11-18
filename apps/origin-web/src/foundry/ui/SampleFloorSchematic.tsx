// The /foundry sample floor as a schematic (release 8, from candidate file 11): the fixed
// 10 × 10 grid that "Use the sample floor" loads, and the oracle's 14-move route across it.
// Drawn from the same source the page scores, sampleFloorMap() and evaluateDrawnSite(), so the
// picture, its move count and the label it prints cannot drift from the verdict. Cells come
// first and the route on top of them, so all 15 of its vertices stay countable, the one on the
// solid pick cell as a white dot in a green ring. It opens at move 0; it moves only when the
// visitor presses Play or Step.
import { useEffect, useMemo, useState } from 'react'
import type { GridPos } from '../../warehouse'
import { sampleFloorMap, sampleFloorOracle } from '../sampleFloor'

const CELL = 80
const PAD = 40
const STEP_MS = 360

const cx = (x: number) => PAD + x * CELL + CELL / 2
const cy = (y: number) => PAD + y * CELL + CELL / 2
const cell = (p: GridPos) => ({ x: PAD + p.x * CELL, y: PAD + p.y * CELL, width: CELL, height: CELL })
const where = (p: GridPos) => `column ${p.x + 1}, row ${p.y + 1}`

/** The schematic itself, without controls: the no-JavaScript page carries the same drawing.
 *  `route` is the oracle's; a floor it does not finish has none, and only the cells are drawn. */
export function SampleFloorSvg({ route, at, id = 'fdy-schematic' }: { route: GridPos[]; at?: GridPos; id?: string }) {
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
  const label = { fontSize: 20, fontWeight: 700, textAnchor: 'middle' as const }
  return (
    <svg className="fdy-schematic__svg" viewBox={`0 0 ${size} ${size}`} role="img" aria-labelledby={`${id}-title ${id}-desc`}
      fontFamily="'Avenir Next', Avenir, system-ui, sans-serif">
      <title id={`${id}-title`}>{`Sample floor, ${map.width} × ${map.height}${moves ? `, with the oracle's ${moves}-move route` : ''}`}</title>
      <desc id={`${id}-desc`}>
        {`A synthetic sample floor, not a real deployment. The dock is at ${where(map.start)}, the pick cell at ${where(map.item)} and the drop at ${where(map.drop)}. ` +
          `Walls at ${map.obstacles.map(where).join(' and ')}; hazards at ${map.hazards.map(where).join(' and ')}, on the pick and drop row; a human-only cell at ${map.humanOnly.map(where).join(' and ')}. ` +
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
      {/* 2. The cells. */}
      <rect {...cell(map.start)} fill="#ffffff" stroke="#2b523b" strokeWidth="4" />
      <rect {...cell(map.item)} fill="#2b523b" />
      <rect {...cell(map.drop)} fill="#ffffff" stroke="#2b523b" strokeWidth="4" strokeDasharray="10 6" />
      {map.obstacles.map((p) => <rect key={`w${p.x},${p.y}`} {...cell(p)} fill="#272d26" />)}
      {map.hazards.map((p) => <rect key={`h${p.x},${p.y}`} {...cell(p)} fill="#ffffff" stroke="#b23a30" strokeWidth="4" />)}
      {map.humanOnly.map((p) => <rect key={`u${p.x},${p.y}`} {...cell(p)} fill="#ffffff" stroke="#8a5800" strokeWidth="4" />)}
      <g {...label}>
        <text x={cx(map.start.x)} y={cy(map.start.y) + 34} fill="#2b523b">DOCK</text>
        <text x={cx(map.item.x)} y={cy(map.item.y) + 34} fill="#ffffff">PICK</text>
        <text x={cx(map.drop.x)} y={cy(map.drop.y) + 34} fill="#2b523b">DROP</text>
        {map.hazards.map((p) => <text key={`ht${p.x},${p.y}`} x={cx(p.x)} y={cy(p.y) + 9} fill="#b23a30" fontSize="26">!</text>)}
        {map.humanOnly.map((p) => <text key={`ut${p.x},${p.y}`} x={cx(p.x)} y={cy(p.y) + 9} fill="#8a5800" fontSize="26">H</text>)}
      </g>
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
      {at && (
        <g className="fdy-schematic__amr" style={{ transform: `translate(${cx(at.x)}px, ${cy(at.y)}px)` }} aria-hidden="true">
          {/* A ring, so the vertex dot it stands on stays countable. */}
          <circle r="18" fill="none" stroke="#272d26" strokeWidth="5" />
        </g>
      )}
    </svg>
  )
}

/** The schematic with its route stepper: Move 0 of 14 on load, Play and Step on request. */
export function SampleFloorSchematic() {
  const { label, route } = useMemo(() => sampleFloorOracle(), [])
  const moves = Math.max(0, route.length - 1)
  const [move, setMove] = useState(0)
  const [playing, setPlaying] = useState(false)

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

  return (
    <figure className="fdy-schematic">
      <SampleFloorSvg route={route} at={route[move]} />
      <div className="fdy-schematic__controls">
        <button type="button" className="fdy-btn fdy-schematic__btn" onClick={play} disabled={moves === 0}>
          {playing ? 'Pause' : done ? `Replay ${moves}-move route` : `Play ${moves}-move route`}
        </button>
        <button type="button" className="fdy-btn fdy-schematic__btn" onClick={step} disabled={moves === 0}>{done ? 'Back to move 0' : 'Step'}</button>
        {/* Quiet while it plays: only a Step, a Pause and the finishing move are announced, not all 14. */}
        <span className="fdy-schematic__status" role="status" aria-live={playing ? 'off' : 'polite'}>{moves ? `Move ${move} of ${moves}${done ? ` · ${label}` : ''}` : label}</span>
      </div>
      <figcaption className="fdy-schematic__legend">
        <span><i className="k-dock" />Dock</span><span><i className="k-pick" />Pick</span><span><i className="k-drop" />Drop</span>
        <span><i className="k-wall" />Wall</span><span><i className="k-haz" />Hazard</span><span><i className="k-hum" />Human-only</span>
        <span className="fdy-schematic__note">{`Synthetic sample floor, not a real deployment. Oracle: ${label} · ${moves} moves.`}</span>
      </figcaption>
    </figure>
  )
}
