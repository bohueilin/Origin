import { describe, expect, it } from 'vitest'
import { analyzeFloorMargin } from '../floorMargin'
import { evaluateDrawnSite } from '../siteEval'
import type { DescriptiveSiteMap } from '../workflowDraft'
import { sampleFloorMap } from './sampleFloor'
import { cellKind, checkFloor, type CellKind } from './sampleFloorFault'

// Release 8, M3: the /foundry single-cell check. checkFloor adds no pathfinder and no cut
// routine of its own; every figure it returns is evaluateDrawnSite's or analyzeFloorMargin's
// for the floor with at most one extra wall. These tests hold it to direct calls of those two
// modules for the unblocked floor and for each of its free cells, and pin what the real sample
// floor gives (the milestone plan quoted cells from a different drawing).
const key = (p: { x: number; y: number }) => `${p.x},${p.y}`
const where = (p: { x: number; y: number }) => `(${p.x + 1},${p.y + 1})`
/** Every free cell, row by row: the cells the margin report sweeps. */
const freeCells = (map: DescriptiveSiteMap) => Array.from({ length: map.width * map.height }, (_, i) => ({ x: i % map.width, y: Math.floor(i / map.width) })).filter((p) => cellKind(map, p) === 'free')

describe('cellKind', () => {
  const map = sampleFloorMap()
  it.each<[CellKind, { x: number; y: number }]>([
    ['dock', map.start], ['pick', map.item], ['drop', map.drop],
    ['wall', map.obstacles[0]], ['wall', map.obstacles[1]],
    ['hazard', map.hazards[0]], ['hazard', map.hazards[1]], ['human-only', map.humanOnly[0]],
    ['free', { x: 0, y: 0 }],
  ])('names a %s cell', (kind, p) => expect(cellKind(map, p)).toBe(kind))

  it('finds 92 free cells on the 10 × 10 sample floor, the cells the margin report sweeps', () => {
    const free = freeCells(map)
    expect(free).toHaveLength(92)
    expect(free).toHaveLength(analyzeFloorMargin(map).sweptCells)
    expect(free.every((p) => cellKind(map, p) === 'free')).toBe(true)
    expect(map.width * map.height - free.length).toBe(3 + map.obstacles.length + map.hazards.length + map.humanOnly.length)
  })
})

describe('checkFloor on the sample floor', () => {
  const map = sampleFloorMap()
  const base = checkFloor(map, null)

  it('with no cell blocked returns the two modules\' own results', () => {
    const scored = evaluateDrawnSite(map, 'amr')
    expect(base.blocked).toBeNull()
    expect(base.verdict).toBe(scored.verdict)
    expect(base.route).toEqual(scored.pathCells)
    expect(base.moves).toBe(scored.pathCells.length - 1)
    expect(base.routeChanged).toBe(false)
    expect(base.margin).toEqual(analyzeFloorMargin(map))
    // Measured on the real floor.
    expect([base.verdict, base.moves, base.margin.sweptCells, base.margin.criticalCells.length, base.margin.disconnectionMargin]).toEqual(['finish', 14, 92, 0, 3])
  })

  it('for each of the 92 free cells returns the modules\' results for the floor with that cell walled', () => {
    for (const cell of freeCells(map)) {
      const walled: DescriptiveSiteMap = { ...map, obstacles: [...map.obstacles, cell] }
      const scored = evaluateDrawnSite(walled, 'amr')
      const got = checkFloor(map, cell)
      expect(got.blocked, where(cell)).toEqual(cell)
      expect(got.verdict, where(cell)).toBe(scored.verdict)
      expect(got.route, where(cell)).toEqual(scored.pathCells)
      expect(got.moves, where(cell)).toBe(Math.max(0, scored.pathCells.length - 1))
      expect(got.routeChanged, where(cell)).toBe(JSON.stringify(scored.pathCells) !== JSON.stringify(base.route))
      expect(got.margin, where(cell)).toEqual(analyzeFloorMargin(walled))
      expect(got.route.map(key), `${where(cell)}: the route avoids the blocked cell`).not.toContain(key(cell))
    }
  })

  // What the real floor gives, pinned so a change to the floor or the oracle shows up here. The
  // milestone plan expected a longer route for some cells and a margin that shrinks along a gap;
  // neither happens on this floor.
  it('measured: every single block still finishes in 14 moves; 12 change the path; 3 lower the margin to 2', () => {
    const all = freeCells(map).map((cell) => checkFloor(map, cell))
    expect(all.filter((c) => c.verdict === 'finish')).toHaveLength(92)
    expect(all.filter((c) => c.moves === 14)).toHaveLength(92)
    expect(all.filter((c) => c.margin.criticalCells.length === 0 && c.margin.sweptCells === 91)).toHaveLength(92)
    const onRoute = new Set(base.route.map(key))
    const changed = all.filter((c) => c.routeChanged)
    expect(changed).toHaveLength(12)
    expect(changed.every((c) => onRoute.has(key(c.blocked!)))).toBe(true)
    const lower = all.filter((c) => c.margin.disconnectionMargin !== 3)
    expect(lower.map((c) => [where(c.blocked!), c.margin.disconnectionMargin]).sort()).toEqual([['(5,10)', 2], ['(6,9)', 2], ['(7,10)', 2]])
  })

  it('refuses a cell that is not free, or not on the floor', () => {
    for (const p of [map.start, map.item, map.drop, ...map.obstacles, ...map.hazards, ...map.humanOnly, { x: -1, y: 0 }, { x: 10, y: 3 }]) {
      expect(() => checkFloor(map, p), where(p)).toThrow(/free cell/)
    }
  })
})

// The sample floor cannot leave finish with one block. A one-row corridor can: the branch the
// page would show then is the modules' own escalate, with no route and nothing swept.
describe('checkFloor on a floor one block does stop', () => {
  const corridor: DescriptiveSiteMap = {
    width: 7, height: 5, start: { x: 0, y: 2 }, item: { x: 3, y: 2 }, drop: { x: 6, y: 2 },
    obstacles: Array.from({ length: 35 }, (_, i) => ({ x: i % 7, y: Math.floor(i / 7) })).filter((p) => p.y !== 2),
    hazards: [], humanOnly: [], robots: [],
  }
  it('reports escalate, no route, and a margin report of 0 swept cells', () => {
    expect(checkFloor(corridor, null).margin.criticalCells.map(key)).toContain('1,2')
    const got = checkFloor(corridor, { x: 1, y: 2 })
    expect(got.verdict).toBe('escalate')
    expect(got.route).toEqual([])
    expect(got.moves).toBe(0)
    expect(got.routeChanged).toBe(true)
    expect([got.margin.verdict, got.margin.sweptCells, got.margin.disconnectionMargin]).toEqual(['escalate', 0, 0])
  })
})
